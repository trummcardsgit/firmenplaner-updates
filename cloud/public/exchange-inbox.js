import {companyById,companyLabel} from "./company-color.js";
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const stamp=new Intl.DateTimeFormat("de-AT",{dateStyle:"medium",timeStyle:"short",timeZone:"Europe/Vienna"});
export function createExchangeInbox({document,db,allowed,openDraft,notice,companies=()=>[]}){
 let archived=false,version=0,syncing=false,syncResult=null;
 const root=()=>document.getElementById("tp-exchange-inbox");
 function page(){return '<section id="tp-exchange-inbox" class="tp-ticket-panel"><p role="status">E-Mail-Vorschläge werden geladen …</p></section>';}
 async function open(){
  const el=root(),token=++version;if(!el||!allowed())return;
  const live=()=>root()===el&&allowed()&&token===version;
  const controls='<div class="tp-ticket-head"><div><small>RHTFLOW</small><h2>E-Mail-Eingang</h2></div><div class="tp-ticket-actions"><button type="button" class="primary" data-mail-sync'+(syncing?" disabled":"")+'>Posteingang abrufen</button><button type="button" class="subtle" data-mail-refresh>Aktualisieren</button><button type="button" class="subtle" data-mail-archive>'+ (archived?"Offene Vorschläge":"Verworfene Vorschläge")+'</button></div></div>';
  const resultMarkup=()=>'<p class="tp-mail-sync-result" data-mail-sync-result role="status"'+(syncResult?"":" hidden")+'>'+esc(syncResult||"")+'</p>';
  const report=msg=>{syncResult=msg;const result=el.querySelector("[data-mail-sync-result]");if(result){result.hidden=false;result.textContent=msg;}};
  function bind(){
   el.querySelector("[data-mail-refresh]").onclick=()=>void open();
   el.querySelector("[data-mail-archive]").onclick=()=>{archived=!archived;void open();};
   el.querySelector("[data-mail-sync]").onclick=async()=>{
    if(!live()||syncing)return;
    const button=el.querySelector("[data-mail-sync]");
    syncing=true;button.disabled=true;button.textContent="Posteingang wird abgerufen …";report("Posteingang wird abgerufen …");
    try{
     const r=await db.functions.invoke("rhtflow-exchange-sync",{body:{}});
     if(!allowed()||root()!==el)return;
     if(r.error){
      let detail=null;try{detail=await r.error.context?.json();}catch{}
      const known=["Microsoft-Anmeldung","Posteingang finden","Exchange-Posteingang","Datenbank"];
      const hints={7000215:"Microsoft lehnt den Client-Secret-Wert ab. Bitte den Wert, nicht die Secret-ID, in Supabase hinterlegen.",7000222:"Das Client Secret ist abgelaufen.",700016:"Microsoft findet die App in diesem Tenant nicht."};
      const hint=hints[Number(detail?.oauthCode)]||(detail?.reason==="folder_http"&&detail.upstream===404?"Der Posteingang wurde nicht gefunden.":detail?.upstream===403?"Exchange verweigert den Lesezugriff auf das Ticketpostfach.":null);
      const msg=hint||(r.error.context?.status===412?"Bitte mandantenweite Mailrechte aus Entra entfernen und nur Exchange Application RBAC verwenden.":known.includes(detail?.stage)?"Abruf fehlgeschlagen: "+detail.stage+".":r.error.context?.status===503?"Die Postfachkonfiguration oder der Dienst ist noch nicht verfügbar.":"Posteingang konnte nicht abgerufen werden.");
      report(msg);return;
     }
     if(r.data?.busy)report("Ein Abruf läuft bereits.");
     else if(r.data?.reset)report("Der Ordnerabgleich wurde zurückgesetzt. Bitte noch einmal abrufen.");
     else if(Number.isInteger(r.data?.imported))report(r.data.imported===0?"Keine neuen E-Mails.":r.data.imported+" neue E-Mail(s) als Vorschläge übernommen.");
     else report("Der Abruf konnte nicht bestätigt werden.");
    }catch{if(allowed()&&root()===el)report("Posteingang konnte nicht abgerufen werden.");}
    finally{syncing=false;if(allowed()&&root()===el)await open();}
   };
  }
  try{
   const r=await db.rpc("tp_exchange_inbox_list",{p_archived:archived});
   if(!live())return;if(r.error)throw r.error;
   const rows=Array.isArray(r.data)?r.data:[];
   el.innerHTML=controls+resultMarkup()+'<p class="muted">Nur Vorschläge. Es werden keine E-Mails verschickt, verschoben oder gelöscht.</p>'+
    (rows.length?'<div class="tp-mail-list">'+rows.map((m,i)=>{
     const time=new Date(m.received_at);
     return '<article class="tp-ticket-card tp-ticket-panel"><div class="tp-ticket-head"><div><h3>'+esc(m.subject)+'</h3><small>'+esc(m.sender||"Unbekannter Absender")+' · '+esc(Number.isFinite(time.getTime())?stamp.format(time):"")+'</small></div><span class="tp-ticket-company">'+companyLabel(companyById(companies(),m.company_id),m.company_name||"Firma manuell zuordnen")+'</span></div>'+
     '<details class="tp-mail-text"><summary>E-Mail-Text anzeigen</summary><p>'+esc(m.body||"Kein Nachrichtentext.")+'</p></details><div class="tp-ticket-actions">'+(archived?'<button type="button" class="subtle tp-mail-action" data-mail-action="restore" data-mail-row="'+i+'">Wiederherstellen</button>':'<button type="button" class="primary tp-mail-action" data-mail-action="adopt" data-mail-row="'+i+'">Als Ticket übernehmen</button><button type="button" class="subtle tp-mail-action" data-mail-action="discard" data-mail-row="'+i+'">Ticket verwerfen</button>')+'</div></article>';
    }).join("")+'</div>':'<p role="status">'+(archived?"Keine verworfenen Vorschläge.":"Keine offenen E-Mail-Vorschläge. Neue Einträge erscheinen nach dem Postfachimport.")+'</p>');
   bind();
   el.querySelectorAll("[data-mail-action]").forEach(b=>b.onclick=async()=>{
    if(!live())return;const m=rows[Number(b.dataset.mailRow)];if(!m)return;
    const action=b.dataset.mailAction,adopt=action==="adopt";
    const buttons=[...b.closest("article").querySelectorAll("[data-mail-action]")];buttons.forEach(x=>x.disabled=true);
    try{
     if(adopt){await openDraft(m,()=>void open());return;}
     const res=await db.rpc("tp_exchange_inbox_discard",{p_id:m.id,p_restore:action==="restore"});
     if(!live())return;if(res.error)throw res.error;
     notice(res.data?(action==="restore"?"Vorschlag wiederhergestellt.":"Vorschlag verworfen. Die E-Mail bleibt im Postfach."):"Der Vorschlag wurde bereits bearbeitet.");
     await open();
    }catch{if(live())notice("Der E-Mail-Vorschlag konnte nicht bearbeitet werden. Bitte aktualisieren.");}
    finally{buttons.forEach(x=>x.disabled=false);}
   });
  }catch{if(live()){el.innerHTML=controls+resultMarkup()+'<p role="alert">E-Mail-Eingang konnte nicht geladen werden. Bitte aktualisieren.</p>';bind();}}
 }
 return {page,open,reset:()=>{archived=false;syncResult=null;version++;}};
}
