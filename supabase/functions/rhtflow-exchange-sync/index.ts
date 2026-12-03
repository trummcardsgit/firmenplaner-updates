// Production read-only Exchange import. No mail write/send endpoints are used.
const project = "https://ilmwoapvcluoravpsrjv.supabase.co";
const graph = "https://graph.microsoft.com";
const cors = {
  "Access-Control-Allow-Origin":"https://trummcardsgit.github.io",
  "Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods":"POST, OPTIONS",
  "Vary":"Origin",
};
const secret = (key: string) => Deno.env.get(key) ?? "";
const guid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function response(status: number, body: object, headers = {}) {
  return Response.json(body, { status, headers:{...cors,...headers} });
}
Deno.serve(async req => {
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
  if (req.method !== "POST") return response(405,{error:"Method not allowed"});
  if (secret("SUPABASE_URL").replace(/\/$/,"") !== project) return response(503,{error:"Nur im Produktivsystem verfügbar"});
  {
    const jwt=req.headers.get("Authorization");
    if(!jwt?.startsWith("Bearer ")||jwt.length>8192)return response(401,{error:"Nicht autorisiert"});
    try{
      const permission=await fetch(project+"/rest/v1/rpc/tp_exchange_inbox_can_sync",{
        method:"POST",headers:{apikey:secret("SUPABASE_ANON_KEY"),Authorization:jwt,"Content-Type":"application/json"},
        body:"{}",signal:AbortSignal.timeout(6000),redirect:"error"
      });
      if(!permission.ok||await permission.json()!==true)return response(403,{error:"Nur aktive Benutzer mit bestätigter Zwei-Faktor-Anmeldung dürfen den Abruf starten"});
    }catch{return response(503,{error:"Berechtigung konnte nicht geprüft werden"});}
  }
  const tenant=secret("EXCHANGE_TENANT_ID"),client=secret("EXCHANGE_CLIENT_ID"),credential=secret("EXCHANGE_CLIENT_SECRET");
  // The mailbox and Inbox are fixed here, never supplied by a caller.
  const mailbox="ticket@rht.tirol";
  const validFolder=(value: string)=>/^[A-Za-z0-9_=+\/-]{8,1024}$/.test(value);
  let folder="";
  const serverKey=secret("SUPABASE_SERVICE_ROLE_KEY");
  if (!guid.test(tenant)||!guid.test(client)||!credential||!serverKey) {
    return response(503,{error:"E-Mail-Import ist nicht eingerichtet"});
  }
  const lease=crypto.randomUUID();
  const account=graph+"/v1.0/users/"+encodeURIComponent(mailbox);
  let source="",base="",select="";
  function safeCursor(raw: string): string {
    const u=new URL(raw);
    if(u.origin!==graph||u.username||u.password||u.hash)throw Error("Invalid Graph cursor");
    // Graph emits both slash paths and canonical OData paths such as mailfolders('ID').
    const path=decodeURIComponent(u.pathname).replace(/\/(users|mailfolders)\('([^']+)'\)/gi,"/$1/$2");
    const route=/^\/v1\.0\/users\/([^/]+)\/mailfolders\/(.+)\/messages\/delta$/i.exec(path);
    if(!route||route[2]!==folder||(!u.searchParams.get("$skiptoken")&&!u.searchParams.get("$deltatoken")))throw Error("Invalid Graph cursor");
    // Keep the opaque query intact, but pin every request to the configured mailbox and folder.
    return graph+base+"/delta"+u.search;
  }
  async function rpc(name: string,args: object){
    const res=await fetch(project+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:serverKey,Authorization:"Bearer "+serverKey,"Content-Type":"application/json"},body:JSON.stringify(args),signal:AbortSignal.timeout(8000),redirect:"error"});
    if(!res.ok)throw Error("Production database request failed");return await res.json();
  }
  let locked=false,cursor:string|null=null,imported=0,retrySeconds=0,stage="Datenbank",upstream=0,oauthCode=0,reason="unbekannt";
  const save=(rows:object[],next:string|null,release:boolean)=>rpc("tp_exchange_sync_page",{p_source:source,p_lease:lease,p_mailbox:mailbox,p_messages:rows,p_cursor:next,p_release:release});
  try{
    const launch=await rpc("tp_exchange_worker_launch",{});
    const since=typeof launch?.import_from==="string"?Date.parse(launch.import_from):NaN;
    if(launch?.enabled!==true||!Number.isFinite(since))return response(503,{error:"Der E-Mail-Import ist noch nicht freigeschaltet"});
    stage="Microsoft-Anmeldung";
    const token=await fetch("https://login.microsoftonline.com/"+tenant+"/oauth2/v2.0/token",{method:"POST",body:new URLSearchParams({client_id:client,client_secret:credential,grant_type:"client_credentials",scope:graph+"/.default"}),signal:AbortSignal.timeout(8000),redirect:"error"});
    if(!token.ok){
      upstream=token.status;reason="oauth";
      try{const item=(await token.json()).error_codes?.[0];if(Number.isInteger(item)&&item>0&&item<100000000)oauthCode=item;}catch{}
      throw Error("Token request failed");
    }
    const {access_token}=await token.json();
    if(typeof access_token!=="string"||!access_token)throw Error("Missing token");
    // Reject visible Entra-wide mail grants before calling Graph. The Exchange-side scope remains authoritative.
    try{
      const encoded=access_token.split(".")[1];
      if(encoded){
        const claims=JSON.parse(atob(encoded.replace(/-/g,"+").replace(/_/g,"/")));
        if(Array.isArray(claims.roles)&&claims.roles.some((role:unknown)=>typeof role==="string"&&/^(mail[.-]|exchange\.manageasapp|full_access_as_app)/i.test(role))){
          return response(412,{error:"Mandantenweite Mailrechte erkannt. Bitte nur Exchange Application RBAC verwenden."});
        }
      }
    }catch{/* Graph credentials may be opaque; the tenant's actual resource scope is still required. */}
    const headers={Authorization:"Bearer "+access_token,Prefer:'IdType="ImmutableId", outlook.body-content-type="text", odata.maxpagesize=8'};
    async function readGraph(url:string) {
      const r=await fetch(url,{headers,signal:AbortSignal.timeout(8000),redirect:"error"});
      upstream=r.status;
      if(r.status===429||r.status===503){
        const val=r.headers.get("Retry-After")??"";
        retrySeconds=Math.max(60,Number(val)||Math.ceil((Date.parse(val)-Date.now())/1000)||60);
      }
      return r;
    }
    stage="Posteingang finden";
    const inboxId=await readGraph(graph+"/v1.0/users/"+encodeURIComponent(mailbox)+"/mailFolders/inbox?$select=id");
    if(!inboxId.ok){reason="folder_http";throw Error("Inbox lookup failed");}
    const inbox=await inboxId.json();
    if(typeof inbox.id!=="string"||!validFolder(inbox.id))throw Error("Invalid Inbox ID");
    folder=inbox.id;
    source=mailbox+":"+folder;
    base="/v1.0/users/"+encodeURIComponent(mailbox)+"/mailFolders/"+encodeURIComponent(folder)+"/messages";
    const initial=new URL(graph+base+"/delta");
    initial.searchParams.set("$select","id,receivedDateTime");
    select=initial.href;
    stage="Datenbank";
    const claim=await rpc("tp_exchange_sync_begin",{p_source:source,p_lease:lease});
    if(!claim.locked)return response(200,{imported:0,busy:true});
    locked=true;cursor=claim.cursor;
    const started=Date.now();
    for(let i=0;i<3;i++){
      stage="Exchange-Posteingang";
      reason="stored_cursor";
      const r=await readGraph(cursor?safeCursor(cursor):select);
      reason="delta_response";
      if(r.status===410&&cursor){cursor=null;await save([],null,true);locked=false;return response(200,{imported,reset:true});}
      if(!r.ok){reason="delta_http";throw Error("Folder request failed");}
      const data=await r.json();
      const raw=data["@odata.nextLink"]||data["@odata.deltaLink"];
      if(!Array.isArray(data.value)||data.value.length>50||typeof raw!=="string")throw Error("Invalid Graph result");
      reason="returned_cursor";
      const next=safeCursor(raw),rows=[];
      reason="message_body";
      for(const row of data.value){
        if(row["@removed"]||typeof row.id!=="string"||!row.id||row.id.length>2048)continue;
        const received=Date.parse(row.receivedDateTime);
        if(!Number.isFinite(received)||received<since)continue;
        const details=await readGraph(graph+base+"/"+encodeURIComponent(row.id)+"?$select=body,from,subject,receivedDateTime");
        if(details.status===404)continue; // Item left the designated folder.
        if(!details.ok)throw Error("Message request failed");
        const message=await details.json();
        if(message.body?.contentType?.toLowerCase()!=="text")throw Error("No plaintext available");
        rows.push({id:row.id,sender:String(message.from?.emailAddress?.address??"").slice(0,320),subject:String(message.subject??"").slice(0,200),body:String(message.body.content??"").slice(0,20000),received_at:new Date(received).toISOString()});
      }
      const done=!data["@odata.nextLink"]||i===2||Date.now()-started>14000;
      stage="Datenbank";
      imported+=Number(await save(rows,next,done))||0;cursor=next;
      if(done){locked=false;break;}
    }
    return response(200,{imported});
  }catch{
    console.warn("Exchange production import: "+JSON.stringify({stage,upstream,oauthCode,reason}));
    if(locked)try{await save([],cursor,true);}catch{/* Lease expires without advancing the cursor. */}
    if(retrySeconds)return response(429,{error:"Exchange drosselt den Abruf"},{"Retry-After":String(retrySeconds)});
    return response(502,{error:"E-Mail-Import fehlgeschlagen",stage,upstream,oauthCode,reason});
  }
});
