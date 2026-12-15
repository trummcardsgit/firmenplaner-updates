import {companyById,companyLabel} from "./company-color.js";
import {deviceAttachmentMarkup,isSmartphonePwa,mountDeviceAttachments} from "./device-attachments.js";
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export const deviceStatuses=Object.freeze({in_use:"In Verwendung",stock:"Auf Lager",repair:"In Reparatur",defective:"Defekt",retired:"Ausgemustert"});
const priorities={low:"Niedrig",normal:"Normal",high:"Hoch",urgent:"Dringend"},ticketStatuses={open:"Offen",accepted:"In Bearbeitung",rejected:"Abgelehnt",closed:"Abgeschlossen"};
const lower=x=>String(x??"").toLocaleLowerCase("de-AT");
const day=x=>x?new Date(x).toLocaleDateString("de-AT"):"–";
const options=(rows,value)=>rows.map(([k,n])=>'<option value="'+esc(k)+'"'+(String(value??"")===String(k)?' selected':'')+'>'+esc(n)+'</option>').join("");
const company=(d,companies)=>companies.find(c=>c.id===d.company_id)?.name||"";
const employee=(d,members)=>members.find(m=>m.user_id===d.employee_id)?.display_name||"";
export function filterDevices(rows,{search="",firm="",category="",status="",sort="inventory"}={},companies=[],members=[]){
 const q=lower(search).trim();
 return rows.filter(d=>(!firm||d.company_id===firm)&&(!category||d.category===category)&&(!status||d.status===status)&&(!q||[d.inventory_number,d.name,d.serial_number,company(d,companies),d.location,employee(d,members),d.manufacturer,d.model].some(v=>lower(v).includes(q))))
 .sort((a,b)=>sort==="name"?a.name.localeCompare(b.name,"de"):sort==="newest"?Number(b.inventory_number)-Number(a.inventory_number):Number(a.inventory_number)-Number(b.inventory_number));
}
function deviceCard(d,companies,members){
 const firm=companyById(companies,d.company_id),meta=[firm?companyLabel(firm):"",...[d.location,d.manufacturer,d.model,employee(d,members)].filter(Boolean).map(esc)].filter(Boolean).join(" · ");
 return '<article class="tp-ticket-panel tp-device-card"><header class="tp-device-card-header"><div><small class="tp-device-card-inventory">INVENTAR #'+esc(d.inventory_number)+'</small><h3>'+esc(d.name)+'</h3></div><span class="tp-device-status">'+esc(deviceStatuses[d.status]||d.status)+'</span></header><div class="tp-device-card-info"><p class="tp-device-card-serial">Seriennummer: <b>'+esc(d.serial_number)+'</b></p>'+(meta?'<p class="tp-device-card-meta">'+meta+'</p>':'')+'</div><div class="tp-ticket-actions"><button type="button" data-device-detail="'+esc(d.id)+'">Details / Tickethistorie</button><button type="button" data-device-edit="'+esc(d.id)+'">✎ Bearbeiten</button></div></article>';
}
export function deviceLabel(d){return String(d.inventory_number)+" – "+d.name;}
export function devicePickerMarkup(){return '<fieldset class="tp-device-picker" data-device-picker><legend>IT-Geräte / Inventarnummern</legend><label>Geräte suchen<input type="search" data-device-search placeholder="Inventarnummer, Seriennummer oder Gerätename"></label><div data-device-selected></div><div class="tp-device-results" data-device-results></div><small>Optional · mehrere Geräte auswählbar</small></fieldset>';}
export function mountDevicePicker(form,devices,initial=[]){
 const root=form.querySelector("[data-device-picker]");if(!root)return;
 const chosen=new Set(initial.map(String)),lookup=new Map(devices.map(d=>[String(d.id),d]));
 const search=root.querySelector("[data-device-search]"),selected=root.querySelector("[data-device-selected]"),results=root.querySelector("[data-device-results]");
 function draw(){
  selected.innerHTML=[...chosen].filter(id=>lookup.has(id)).map(id=>'<span class="pill"><input type="hidden" name="device_ids" value="'+esc(id)+'">'+esc(deviceLabel(lookup.get(id)))+' <button type="button" data-device-remove="'+esc(id)+'" aria-label="Gerät entfernen">×</button></span>').join("")||'<small>Keine Geräte verknüpft</small>';
  const q=lower(search.value).trim(),matches=devices.filter(d=>!chosen.has(String(d.id))&&(!q||[d.inventory_number,d.serial_number,d.name].some(v=>lower(v).includes(q)))).slice(0,30);
  results.innerHTML=matches.map(d=>'<button type="button" data-device-add="'+esc(d.id)+'"><b>'+esc(deviceLabel(d))+'</b><small>'+esc(d.serial_number)+'</small></button>').join("")||'<small>Keine passenden Geräte</small>';
 }
 search.addEventListener("input",draw);root.addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;if(b.dataset.deviceAdd&&lookup.has(b.dataset.deviceAdd)){if(chosen.size>=100)return;chosen.add(b.dataset.deviceAdd);draw();}else if(b.dataset.deviceRemove){chosen.delete(b.dataset.deviceRemove);draw();}});
 draw();
}
export async function fetchAll(db,table,configure=q=>q){
 const list=[];for(let from=0;;from+=500){const r=await configure(db.from(table).select("*")).range(from,from+499);if(r.error)throw r.error;list.push(...(r.data||[]));if((r.data||[]).length<500)return list;}
}
export function createDeviceCenter({db,config,userId,isAdmin=()=>false,companies,members,openTicket,notice,fail}){
 let rows=[],filters={search:"",firm:"",category:"",status:"",sort:"inventory"},epoch=0,selected=null,attachmentPanel=null,detailEpoch=0;
 const disposeAttachments=()=>{attachmentPanel?.dispose();attachmentPanel=null;detailEpoch++;};
 const root=()=>document.getElementById("tp-device-root");
 const page=()=>'<section id="tp-device-root" class="tp-ticket-center"><p role="status">IT-Geräte werden geladen …</p></section>';
 const alive=(u,e,el)=>userId()===u&&epoch===e&&root()===el;
 function reset(){disposeAttachments();epoch++;rows=[];selected=null;filters={search:"",firm:"",category:"",status:"",sort:"inventory"};}
 function hasOpenDialog(){return !!root()?.querySelector("dialog[open]");}
 async function open(id=null){
  const u=userId(),el=root(),e=++epoch;if(!u||!el)return;selected=id;
  try{const data=await fetchAll(db,"tp_it_devices",q=>q.order("inventory_number"));if(!alive(u,e,el))return;rows=data;draw();if(selected)await detail(selected);}
  catch(err){if(alive(u,e,el)){el.textContent="Geräteverwaltung konnte nicht geladen werden.";fail(err);}}
 }
 function draw(){
  const el=root();if(!el||hasOpenDialog())return;
  const cs=companies(),ms=members(),list=filterDevices(rows,filters,cs,ms);
  const cats=[...new Set(rows.map(d=>d.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"de"));
  el.innerHTML='<section class="tp-ticket-panel"><div class="tp-ticket-head"><div><small>RHTFLOW · IT-ASSETS</small><h2>IT-Geräteverwaltung</h2></div><button type="button" class="primary" data-device-new>+ Gerät anlegen</button></div><div class="tp-device-filters"><label>Geräte suchen<input type="search" data-device-filter="search" value="'+esc(filters.search)+'" placeholder="Inventarnummer, Seriennummer, Name, Standort …"></label><label>Firma<select data-device-filter="firm">'+options([["","Alle Firmen"],...cs.map(c=>[c.id,c.name])],filters.firm)+'</select></label><label>Kategorie<select data-device-filter="category">'+options([["","Alle Kategorien"],...cats.map(c=>[c,c])],filters.category)+'</select></label><label>Status<select data-device-filter="status">'+options([["","Alle Status"],...Object.entries(deviceStatuses)],filters.status)+'</select></label><label>Sortierung<select data-device-filter="sort">'+options([["inventory","Inventarnummer aufsteigend"],["newest","Inventarnummer absteigend"],["name","Gerätename A–Z"]],filters.sort)+'</select></label></div><p class="muted" role="status">'+list.length+' von '+rows.length+' Geräten</p></section><div class="tp-device-grid">'+(list.map(d=>deviceCard(d,cs,ms)).join("")||'<p class="tp-ticket-panel">Keine Geräte gefunden.</p>')+'</div><dialog class="tp-ticket-dialog" id="tp-device-dialog" aria-labelledby="tp-device-dialog-title"></dialog>';
  el.querySelectorAll("[data-device-filter]").forEach(input=>input.oninput=()=>{const key=input.dataset.deviceFilter,pos=input.selectionStart;filters[key]=input.value;draw();const n=root()?.querySelector('[data-device-filter="'+key+'"]');n?.focus({preventScroll:true});if(key==="search")n?.setSelectionRange(pos,pos);});
  el.querySelector("[data-device-new]").onclick=()=>editor();
  el.querySelectorAll("[data-device-detail]").forEach(b=>b.onclick=()=>detail(b.dataset.deviceDetail));
  el.querySelectorAll("[data-device-edit]").forEach(b=>b.onclick=()=>editor(rows.find(d=>d.id===b.dataset.deviceEdit)));
 }
 function editor(d=null){
  disposeAttachments();
  const dlg=root()?.querySelector("dialog"),u=userId();if(!dlg||!u)return;if(dlg.open)dlg.close();
  const field=(k,label,max,required=false)=>'<label>'+label+'<input name="'+k+'" maxlength="'+max+'" '+(required?'required ':'')+'value="'+esc(d?.[k]||"")+'"></label>';
  dlg.innerHTML='<form class="tp-device-editor-form"><div class="tp-device-dialog-heading"><h2 id="tp-device-dialog-title">'+esc(d?"Gerät #"+d.inventory_number+" bearbeiten":"Neues IT-Gerät")+'</h2><p class="muted">'+(d?"Inventarnummer ist unveränderlich.":"Inventarnummer wird automatisch vergeben.")+'</p></div><div class="tp-device-fields tp-device-required">'+field("name","Gerätename *",200,true)+field("serial_number","Seriennummer *",200,true)+'</div><details class="tp-device-extra" open><summary>Weitere Angaben (optional)</summary><div class="tp-device-fields"><label>Firma<select name="company_id">'+options([["","Keine Firma"],...companies().map(c=>[c.id,c.name])],d?.company_id)+'</select></label>'+field("location","Standort",200)+field("category","Gerätekategorie",100)+field("manufacturer","Hersteller",100)+field("model","Modell",100)+'<label>Mitarbeiter<select name="employee_id">'+options([["","Niemand"],...members().filter(m=>m.active||m.user_id===d?.employee_id).map(m=>[m.user_id,m.display_name])],d?.employee_id)+'</select></label><label>Anschaffungsdatum<input type="date" name="purchased_on" value="'+esc(d?.purchased_on||"")+'"></label><label>Gerätestatus<select name="status">'+options(Object.entries(deviceStatuses),d?.status||"in_use")+'</select></label></div><label class="tp-device-notes">Beschreibung / Notizen<textarea name="notes" rows="3" maxlength="10000">'+esc(d?.notes||"")+'</textarea></label></details><div class="tp-ticket-actions"><button type="button" data-cancel>Abbrechen</button><button type="submit" class="primary">Speichern</button></div></form>';
  const form=dlg.querySelector("form"),btn=form.querySelector('[type="submit"]');dlg.querySelector("[data-cancel]").onclick=()=>dlg.close();
  dlg.oncancel=e=>{if(btn.disabled)e.preventDefault();};
  form.onsubmit=async e=>{e.preventDefault();if(btn.disabled||userId()!==u)return;const f=new FormData(form),values=Object.fromEntries(["name","serial_number","location","category","manufacturer","model","notes","status"].map(k=>[k,String(f.get(k)||"").trim()]));for(const k of ["company_id","employee_id","purchased_on"])values[k]=f.get(k)||null;
   if(!values.name||!values.serial_number){notice("Gerätename und Seriennummer sind Pflichtfelder.");return;}
   btn.disabled=true;const cancel=form.querySelector("[data-cancel]");cancel.disabled=true;
   try{const q=db.from("tp_it_devices"),r=await(d?q.update(values).eq("id",d.id):q.insert(values)).select("id,inventory_number").single();if(r.error||!r.data)throw r.error||Error("Speichern nicht bestätigt");if(userId()!==u||!dlg.isConnected)return;dlg.close();notice("Gerät #"+r.data.inventory_number+" gespeichert.");await open(r.data.id);}
   catch(err){if(userId()===u)fail(err);}finally{btn.disabled=false;cancel.disabled=false;}
  };
  dlg.showModal();
 }
 async function detail(id){
  const el=root(),d=rows.find(x=>x.id===id),dlg=el?.querySelector("dialog"),u=userId(),e=epoch;if(!d||!dlg||!u)return;
  disposeAttachments();const rev=detailEpoch;selected=id;if(dlg.open)dlg.close();dlg.oncancel=e=>{if(e.target===dlg)disposeAttachments();};dlg.innerHTML='<h2 id="tp-device-dialog-title">#'+esc(d.inventory_number)+' · '+esc(d.name)+'</h2><p role="status">Tickethistorie wird geladen …</p><button type="button" data-close-detail>Schließen</button>';dlg.querySelector("[data-close-detail]").onclick=()=>dlg.close();dlg.showModal();
  const current=()=>alive(u,e,el)&&dlg.open&&selected===id&&detailEpoch===rev;
  try{
   const links=await fetchAll(db,"tp_ticket_devices",q=>q.eq("device_id",id).order("ticket_id"));
   const tickets=[],closed=new Map(),ids=links.map(x=>x.ticket_id);
   for(let i=0;i<ids.length;i+=100){
    const chunk=ids.slice(i,i+100),[ts,events]=await Promise.all([fetchAll(db,"tp_tickets",q=>q.in("id",chunk).order("id")),fetchAll(db,"tp_ticket_events",q=>q.in("ticket_id",chunk).eq("kind","closed").order("id",{ascending:false}))]);tickets.push(...ts);
    for(const ev of events)if(!closed.has(String(ev.ticket_id)))closed.set(String(ev.ticket_id),ev.created_at);
   }
   if(!current())return;
   tickets.sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
   const done=tickets.filter(t=>t.status==="closed").length,open=tickets.filter(t=>["open","accepted"].includes(t.status)).length;
   const facts=[["Seriennummer",d.serial_number],["Firma",company(d,companies())],["Standort",d.location],["Kategorie",d.category],["Hersteller",d.manufacturer],["Modell",d.model],["Mitarbeiter",employee(d,members())],["Anschaffung",day(d.purchased_on)],["Status",deviceStatuses[d.status]],["Notizen",d.notes]];
   dlg.innerHTML='<div class="tp-ticket-head"><h2 id="tp-device-dialog-title">#'+esc(d.inventory_number)+' · '+esc(d.name)+'</h2><button type="button" data-edit-detail>✎ Bearbeiten</button></div><div class="tp-device-fields">'+facts.map(([k,v])=>'<div><small class="muted">'+esc(k)+'</small><p class="tp-device-value">'+(k==="Firma"?companyLabel(companyById(companies(),d.company_id),"–"):esc(v||"–"))+'</p></div>').join("")+'</div>'+deviceAttachmentMarkup(isSmartphonePwa(dlg.ownerDocument.defaultView))+'<h3>Tickethistorie</h3><div class="tp-device-stats">'+[["Alle Tickets",tickets.length],["Offen / in Bearbeitung",open],["Abgeschlossen",done],["Letztes Ticket",day(tickets[0]?.created_at)]].map(([label,n])=>'<div class="metric"><strong>'+esc(n)+'</strong><span>'+esc(label)+'</span></div>').join("")+'</div><div class="tp-device-history">'+(tickets.map(t=>'<article class="item"><strong>'+companyLabel(companyById(companies(),t.company_id),"Unbekannt")+'</strong><h4>'+esc(t.title)+'</h4><p>'+esc(day(t.created_at))+' · '+esc(priorities[t.priority]||t.priority)+' · '+esc(ticketStatuses[t.status]||t.status)+'</p><p>Bearbeiter: '+esc(members().find(m=>m.user_id===t.assignee_id)?.display_name||"–")+' · Abschluss: '+esc(day(closed.get(String(t.id))))+'</p><button type="button" data-open-ticket="'+esc(t.id)+'">Ticket öffnen</button></article>').join("")||'<p>Keine verknüpften Tickets.</p>')+'</div><button type="button" data-close-detail>Schließen</button>';
   if(db.storage)attachmentPanel=mountDeviceAttachments(dlg.querySelector(".tp-device-attachments"),{db,config,device:id,user:u,admin:isAdmin(),active:current});
   dlg.querySelector("[data-close-detail]").onclick=()=>{disposeAttachments();dlg.close();};dlg.querySelector("[data-edit-detail]").onclick=()=>editor(d);
   dlg.querySelectorAll("[data-open-ticket]").forEach(b=>b.onclick=()=>{disposeAttachments();dlg.close();openTicket(b.dataset.openTicket);});
  }catch(err){if(current()){dlg.querySelector('[role="status"]').textContent="Tickethistorie konnte nicht geladen werden.";fail(err);}}
 }
 return {page,open,reset,hasOpenDialog};
}
