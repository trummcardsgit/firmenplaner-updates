import { createClient } from "npm:@supabase/supabase-js@2.95.3";
import * as webpush from "jsr:@negrel/webpush@0.5.0";
import {loadTicketPush,loadLinkedTicketPush} from "./ticket-push-payload.js";
import {dispatchRewardPush} from "./reward-push.js";

const allowedOrigin = "https://trummcardsgit.github.io";
const appUrl = "https://trummcardsgit.github.io/__APP_PATH__/";
const maxPushSubscriptions = 10;
const maxPushConcurrency = 3;
const headers = {
  "Access-Control-Allow-Origin": allowedOrigin,
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "authorization,apikey,content-type,x-client-info,x-tp-cron",
  "Vary": "Origin",
};
function response(data: unknown, status=200): Response {
  return Response.json(data, {status, headers: {...headers, "Cache-Control":"no-store"}});
}
function sameSecret(given: string, expected: string): boolean {
  if (given.length === 0 || given.length !== expected.length) return false;
  let difference=0;
  for(let n=0;n<given.length;n++) difference |= given.charCodeAt(n)^expected.charCodeAt(n);
  return difference===0;
}
function randomToken(): string {
  const b=crypto.getRandomValues(new Uint8Array(48));
  return btoa(String.fromCharCode(...b)).replaceAll("+","-").replaceAll("/","_").replaceAll("=","");
}
async function sendToUser(server: webpush.ApplicationServer, admin: ReturnType<typeof createClient>, ownerId: string, payload: Record<string,unknown>) {
  const {data:subs,error}=await admin.from("tp_push_subscriptions").select("id,endpoint,p256dh,auth_secret").eq("owner_id",ownerId).order("updated_at",{ascending:false}).order("id",{ascending:true}).limit(maxPushSubscriptions+1);
  if(error) throw error;
  const capped=(subs?.length||0)>maxPushSubscriptions;
  const targets=(subs||[]).slice(0,maxPushSubscriptions);
  if(capped)console.error("Push subscription collection exceeded the delivery cap",ownerId);
  let sent=0,failed=0,removed=0;
  for(let offset=0;offset<targets.length;offset+=maxPushConcurrency){
    await Promise.all(targets.slice(offset,offset+maxPushConcurrency).map(async sub=>{
      try {
        const host=new URL(sub.endpoint).hostname;
        if(!(host==="fcm.googleapis.com"||host==="fcm-xm.googleapis.com"||host==="android.googleapis.com"||host.endsWith(".push.apple.com")||host==="updates.push.services.mozilla.com"||host.endsWith(".notify.windows.com")))throw new Error("Push service not allowed");
        await server.subscribe({endpoint:sub.endpoint, keys:{p256dh:sub.p256dh,auth:sub.auth_secret}}).pushTextMessage(JSON.stringify(payload),{ttl:3600});
        sent++;
      }catch(err){
        failed++;
        if(err instanceof webpush.PushMessageError && err.isGone()){
          const {error:delError}=await admin.from("tp_push_subscriptions").delete().eq("id",sub.id).eq("owner_id",ownerId);
          if(!delError)removed++;
        }
        console.error("Push provider rejected notification",String(err).slice(0,200));
      }
    }));
  }
  return {sent,failed,removed,subscribers:targets.length,capped};
}
Deno.serve(async req=>{
  try{
    if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
    const origin=req.headers.get("origin");
    if(origin&&origin!==allowedOrigin) return response({error:"Origin not allowed"},403);
    if(!["GET","POST"].includes(req.method))return response({error:"Method not allowed"},405);
    const url=Deno.env.get("SUPABASE_URL")||"";
    const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
    if(!url||!key)return response({error:"Server configuration missing"},503);
    const admin=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
    const {data:cfg,error:cfgError}=await admin.from("tp_push_config").select("*").eq("only_row",true).maybeSingle();
    if(cfgError)return response({error:"Push configuration unavailable"},503);
    if(req.method==="GET"){
      if(cfg)return response({ready:true,publicKey:cfg.vapid_public_key});
      // Generate credentials only on Supabase's server and store them in RLS-protected config.
      const keys=await webpush.generateVapidKeys({extractable:true});
      const exported=await webpush.exportVapidKeys(keys);
      const publicKey=await webpush.exportApplicationServerKey(keys);
      const {error:createError}=await admin.from("tp_push_config").insert({
        only_row:true,vapid_public_key:publicKey,vapid_jwk:exported,cron_token:randomToken()
      });
      if(createError){
        const {data:existing,error:readError}=await admin.from("tp_push_config").select("vapid_public_key").eq("only_row",true).maybeSingle();
        if(readError||!existing)return response({error:"Could not initialize the push service"},503);
        return response({ready:true,publicKey:existing.vapid_public_key});
      }
      return response({ready:true,publicKey});
    }
    let body: Record<string,unknown>={};
    try{body=await req.json() as Record<string,unknown>;}catch{return response({error:"Invalid JSON"},400);}
    const action=body.action;
    let userId:string|null=null;
    if(action==="dispatch"){
      if(!cfg||!sameSecret(req.headers.get("x-tp-cron")||"",cfg.cron_token))return response({error:"Unauthorized cron request"},401);
    }else{
      const jwt=(req.headers.get("authorization")||"").replace(/^Bearer\s+/i,"").trim();
      if(!jwt)return response({error:"Authentication required"},401);
      const res=await admin.auth.getUser(jwt);
      if(res.error||!res.data.user)return response({error:"Session invalid"},401);
      userId=res.data.user.id;
      const scoped=createClient(url,Deno.env.get("SUPABASE_ANON_KEY")!,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:"Bearer "+jwt}}});
 const {data:security,error:securityError}=await scoped.rpc("tp_mfa_status");
 if(securityError||security?.active!==true||security?.fresh!==true)return response({error:"Zwei-Faktor-Bestätigung erforderlich."},403);
      const member=await admin.from("tp_members").select("active").eq("user_id",userId).maybeSingle();
      if(member.error||!member.data?.active)return response({error:"Konto nicht freigeschaltet"},403);
    }
    if(action==="setup"){
      const {data:isAdmin,error}=await admin.from("tp_app_admins").select("user_id").eq("user_id",userId).maybeSingle();
      if(error||!isAdmin)return response({error:"Nur Administratoren koennen den Push-Dienst aktivieren."},403);
      if(cfg)return response({ok:true,publicKey:cfg.vapid_public_key});
      const keys=await webpush.generateVapidKeys({extractable:true});
      const exported=await webpush.exportVapidKeys(keys);
      const publicKey=await webpush.exportApplicationServerKey(keys);
      const {error:insertErr}=await admin.from("tp_push_config").insert({only_row:true,vapid_public_key:publicKey,vapid_jwk:exported,cron_token:randomToken()});
      if(insertErr){
        const {data:prev}=await admin.from("tp_push_config").select("vapid_public_key").eq("only_row",true).maybeSingle();
        if(prev)return response({ok:true,publicKey:prev.vapid_public_key});
        return response({error:"Push setup failed"},503);
      }
      return response({ok:true,publicKey});
    }
    if(!cfg)return response({error:"Bitte den Push-Dienst zuerst als Administrator aktivieren."},409);
    if(action==="test"){
      const claim=await admin.rpc("tp_claim_push_test",{p_owner:userId});
      if(claim.error){console.error("Push test rate-limit claim failed",claim.error.message);return response({error:"Push-Test derzeit nicht verfügbar."},503);}
      if(claim.data!==true)return response({error:"Bitte vor dem nächsten Push-Test eine Minute warten."},429);
    }
    const vapidKeys=await webpush.importVapidKeys(cfg.vapid_jwk);
    const pushServer=await webpush.ApplicationServer.new({contactInformation:appUrl,vapidKeys});
    if(action==="test"){
      const result=await sendToUser(pushServer,admin,userId!,{
        title:"RHTFLOW – Test-Push",body:"Die Hintergrund-Push-Benachrichtigung ist eingerichtet.",url:appUrl,tag:"tp-test-"+Date.now()
      });
      return response({ok:result.sent>0,...result},result.sent>0?200:422);
    }
    if(action==="dispatch"){
      const rewardStats=await dispatchRewardPush(url,appUrl,admin,pushServer,sendToUser);
      const {data:tasks,error}=await admin.rpc("tp_claim_due_reminders",{p_limit:50});
      if(error){console.error("Claim reminders failed",error.message);return response({error:"Could not claim reminders"},503);}
      const stats={tasks:tasks?.length||0,delivered:0,failed:0};
      for(const task of tasks||[]){
        try{
          const linked=await loadLinkedTicketPush(admin,task,appUrl);
          if(linked){
            const member=await admin.from("tp_members").select("active").eq("user_id",task.owner_id).maybeSingle();
            if(member.error)throw member.error;
            if(!member.data?.active)continue;
          }
          const sent=await sendToUser(pushServer,admin,task.owner_id,linked||{
            title:"RHTFLOW: Erinnerung",body:task.title,tag:"tp-task-"+task.entry_id,
            url:appUrl+"?task="+encodeURIComponent(task.entry_id),
            dueAt:task.due_at
          });
          stats.delivered+=sent.sent;
          stats.failed+=sent.failed;
          if(sent.sent===0&&sent.failed>0){
            await admin.from("tp_entries").update({reminder_sent_at:null}).eq("id",task.entry_id).eq("status","open");
          }
        }catch(err){
          stats.failed++;
          await admin.from("tp_entries").update({reminder_sent_at:null}).eq("id",task.entry_id).eq("status","open");
          console.error("Reminder metadata or delivery failed",String(err).slice(0,180));
        }
      }
      // The existing server-side cron also dispatches ticket events.
      const reminder=await admin.rpc("tp_ticket_remind");
      if(reminder.error)throw reminder.error;
      const queue=await admin.rpc("tp_ticket_claim_notifications",{p_limit:50});
      if(queue.error)throw queue.error;
      const ticketStats={reminders:reminder.data||0,delivered:0,failed:0};
      for(const item of queue.data||[]){
        try{
          const member=await admin.from("tp_members").select("active").eq("user_id",item.recipient_id).maybeSingle();
          if(member.error)throw member.error;
          const sent=member.data?.active?await sendToUser(pushServer,admin,item.recipient_id,
            await loadTicketPush(admin,item.ticket_id,appUrl,"tp-ticket-event-"+item.id)
          ):{sent:0,failed:0,subscribers:0,removed:0,capped:false};
          ticketStats.delivered+=sent.sent;ticketStats.failed+=sent.failed;
          // Keep the in-app notification even when the user has no subscribed device.
          if(sent.sent>0||sent.subscribers===0||(!sent.capped&&sent.removed===sent.subscribers)){
            const done=await admin.from("tp_ticket_notifications").update({delivered_at:new Date().toISOString(),lease_until:null}).eq("id",item.id);
            if(done.error)throw done.error;
          }
        }catch(e){ticketStats.failed++;console.error("Ticket push failed",String(e).slice(0,180));}
      }
      return response({ok:true,...stats,tickets:ticketStats,rewards:rewardStats});
    }
    return response({error:"Unknown action"},400);
  }catch(err){
    console.error("Push handler failed",String(err).slice(0,280));
    return response({error:"Push server failed; check Edge Function logs"},503);
  }
});
