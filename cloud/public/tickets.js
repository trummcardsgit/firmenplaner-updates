import {companyById,companyLabel} from "./company-color.js";
import {mountTicketSla,ticketSlaMarkup} from "./sla.js";
import {memberLabel} from "./profile-avatar.js";
import {validWorkCategory,workCategory,workCategoryField,workCategoryBadge} from "./work-categories.js";
import {timerMarkup,duration,secondsFor,analyticsMarkup} from "./rhtflow-21.js";
import {ticketTextHtml,canEditTicketDescription,ticketEditorMarkup,mountTicketEditor,syncTicketEditor,setTicketCheckState,hasTicketChecklist} from "./ticket-text-editor.js";
import {applyTicketOrder,normalizeTicketOrder,ticketMenuItems} from "./menu-preferences.js";
import {defaultTicketFilters,normalizeTicketFilters,readTicketFilters,ticketSortOptions,normalizeTicketSort} from "./ticket-filter-preferences.js";
import {attachmentAccept,validateAttachments,uploadAttachments,canAttach,mountTicketClipboard,isTicketImageName,verifyTicketImage,attachmentTypes,attachmentIcon,attachmentSize,verifyAttachmentContent,ticketUploadTransport} from "./ticket-attachments.js";
import {devicePickerMarkup,mountDevicePicker,deviceLabel} from "./it-devices.js";
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const priorities={low:"Niedrig",normal:"Normal",high:"Hoch",urgent:"Dringend"},statuses={open:"Offen",accepted:"In Bearbeitung",rejected:"Abgelehnt",closed:"Erledigt"};
const commentDate=new Intl.DateTimeFormat("de-AT",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZone:"Europe/Vienna"});
function commentTime(value){
 const stamp=value?new Date(value):null;
 if(!stamp||!Number.isFinite(stamp.getTime()))return '<span class="tp-ticket-comment-time">Zeitpunkt unbekannt</span>';
 return '<time class="tp-ticket-comment-time" datetime="'+esc(stamp.toISOString())+'">'+esc(commentDate.format(stamp))+' Uhr</time>';
}
// Preview only tickets the current user already received for the ticket center.
function mountRecentCompanyTickets(form,tickets,openExisting){
 const select=form.elements.company,section=form.querySelector("[data-recent-company-tickets]");
 if(!select||!section)return;
 const list=section.querySelector("[data-recent-first]"),more=section.querySelector("[data-recent-more]"),toggle=section.querySelector("button"),empty=section.querySelector("[data-recent-empty]");
 const setExpanded=open=>{more.hidden=!open;toggle.setAttribute("aria-expanded",String(open));toggle.textContent=open?"Weniger anzeigen":"＋ "+more.children.length+(more.children.length===1?" weiteres Ticket":" weitere Tickets");};
 const row=t=>{
  const plain=String(t.description??"").replace(/\[\[\/?[bius]\]\]/gi,"").replace(/^[ \t]*(?:[-•]\s+\[[ xX]\]|#{1,3}|[-•]|\d+\.)[ \t]+/gm,"").replace(/\s+/g," ").trim();
  const excerpt=plain.length>160?plain.slice(0,157).trimEnd()+"…":plain;
  const stamp=t.created_at?new Date(t.created_at):null;
  const time=stamp&&Number.isFinite(stamp.getTime())?'<time datetime="'+esc(stamp.toISOString())+'">'+esc(commentDate.format(stamp))+'</time>':"";
  return '<li><button type="button" class="tp-recent-ticket-open" data-recent-ticket-id="'+esc(t.id)+'" aria-label="Ticket #'+esc(t.id)+' öffnen: '+esc(t.title)+'"><span class="tp-recent-ticket-icon" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 2h7l4 4v12H5zM12 2v5h4M8 10h5m-5 3h5"/></svg></span><span class="tp-recent-ticket-copy"><strong>'+esc(t.title)+'</strong>'+(excerpt?'<span>'+esc(excerpt)+'</span>':"")+'</span><span class="tp-recent-ticket-meta"><span>#'+esc(t.id)+'</span>'+time+'</span></button></li>';
 };
 const render=()=>{
  const id=select.value;
  const newest=id?tickets.filter(t=>String(t.company_id)===id).sort((a,b)=>(Date.parse(b.created_at)||0)-(Date.parse(a.created_at)||0)||String(b.id).localeCompare(String(a.id),"de",{numeric:true})).slice(0,6):[];
  list.innerHTML=newest.slice(0,3).map(row).join("");more.innerHTML=newest.slice(3).map(row).join("");
  toggle.hidden=newest.length<=3;setExpanded(false);
  empty.hidden=newest.length>0;
  section.hidden=!id;
 };
 section.addEventListener("click",event=>{
  const button=event.target.closest("[data-recent-ticket-id]");
  if(button)openExisting(button.dataset.recentTicketId);
 });
 select.addEventListener("change",render);
 toggle.addEventListener("click",()=>setExpanded(more.hidden));
 render();
}
const recentCompanyTicketsMarkup='<section class="tp-recent-tickets" data-recent-company-tickets aria-labelledby="tp-recent-ticket-heading" hidden><h3 id="tp-recent-ticket-heading">Letzte Tickets dieser Firma</h3><p data-recent-empty role="status" hidden>Für diese Firma sind keine Tickets sichtbar.</p><ol data-recent-first></ol><ol id="tp-recent-ticket-more" start="4" data-recent-more hidden></ol><button type="button" class="tp-recent-ticket-toggle" aria-controls="tp-recent-ticket-more" aria-expanded="false" hidden></button></section>';
// Comments remain fully visible in each ticket. Only non-comment activity belongs to the collapsible history.
function fileButton(f){return '<button type="button" class="tp-file-chip" data-tp-action="open-file" data-file-path="'+esc(f.path)+'" title="Datei öffnen oder herunterladen"><span aria-hidden="true">'+attachmentIcon(f.filename)+'</span><span>'+esc(f.filename)+'<small>'+attachmentSize(f.bytes)+'</small></span></button>';}
function removalFields(files){return files.length?'<fieldset><legend>Vorhandene Anhänge</legend>'+files.map(f=>'<label class="tp-ticket-check"><input type="checkbox" name="remove_paths" value="'+esc(f.path)+'"> '+attachmentIcon(f.filename)+' '+esc(f.filename)+' · '+attachmentSize(f.bytes)+' – entfernen</label>').join("")+'</fieldset>':"";}
function ticketCommentsMarkup(events,person,files,uid,admin,interactive){
 const comments=events.filter(e=>e.kind==="comment"&&!e.deleted_at).sort((a,b)=>(Date.parse(b.created_at)||0)-(Date.parse(a.created_at)||0)||Number(b.id||0)-Number(a.id||0));
 if(!comments.length)return "";
 return '<section class="tp-ticket-comments" aria-label="Kommentare"><h4>Kommentare <span class="tp-ticket-comment-count">('+comments.length+')</span></h4><ol class="tp-ticket-comment-list">'+comments.map(e=>{
  const own=e.actor_id===uid||admin,attachments=files.filter(f=>String(f.comment_id)===String(e.id));
  return '<li class="tp-ticket-comment" data-comment-id="'+esc(e.id)+'"><div class="tp-ticket-comment-header"><strong class="tp-ticket-comment-author">'+(e.actor_id?person(e.actor_id):"System")+'</strong>'+commentTime(e.created_at)+(e.edited_at?'<small class="muted">Bearbeitet</small>':'')+(own?'<span class="tp-comment-actions"><button type="button" data-tp-action="edit-comment" data-id="'+esc(e.id)+'" title="Kommentar bearbeiten" aria-label="Kommentar bearbeiten"><svg class="tp-season-control-icon" aria-hidden="true" focusable="false" width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="m3 17 1-4L15 2l4 4L8 17l-5 1Z"/><path d="m12 5 4 4"/></svg></button><button type="button" data-tp-action="delete-comment" data-id="'+esc(e.id)+'" title="Kommentar löschen" aria-label="Kommentar löschen"><svg class="tp-season-control-icon" aria-hidden="true" focusable="false" width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5h14m-12 0 1 13h8l1-13M7 5V2h6v3m-4 3v7m2-7v7"/></svg></button></span>':'')+'</div><div class="tp-ticket-comment-message tp-rich-content">'+ticketTextHtml(e.message,interactive)+'</div>'+(attachments.length?'<div class="tp-file-chips">'+attachments.map(fileButton).join("")+'</div>':'')+'</li>';
 }).join("")+'</ol></section>';
}
function openTicketResponseMarkup(candidates,uid,name){
 const assigned=candidates.filter(c=>c.response==="pending"||c.response==="declined");
 if(!assigned.length)return "";
 const pending=assigned.filter(c=>c.response==="pending");
 const last=pending.length===1&&pending[0].user_id===uid&&assigned.length>1;
 return '<div class="tp-open-ticket-responses"><strong>Zugeteilt</strong><ul class="tp-open-ticket-assignees" role="list">'+
  assigned.map(c=>{
   const declined=c.response==="declined";
   return '<li><span class="tp-open-ticket-symbol'+(declined?' tp-open-ticket-declined':'')+'" aria-hidden="true" title="'+(declined?'Abgelehnt':'Noch offen')+'">'+(declined?'×':'?')+'</span>'+
    '<span class="tp-open-ticket-name">'+esc(name(c.user_id))+'</span><span class="tp-open-ticket-sr">: '+(declined?'Abgelehnt':'Noch offen')+'</span></li>';
  }).join("")+'</ul>'+(last?'<strong class="tp-open-ticket-last">Nur du bist noch übrig</strong>':'')+'</div>';
}
export function filterTickets(tickets,candidates,uid,tab,firm="",status="",search=""){
 const pending=new Set(candidates.filter(c=>c.user_id===uid&&c.response==="pending").map(c=>String(c.ticket_id)));
 return tickets.filter(t=>(tab==="all"||tab==="my"&&t.assignee_id===uid||tab==="open"&&t.status==="open"&&pending.has(String(t.id)))&&(!firm||String(t.company_id)===firm)&&(!status||t.status===status)&&(!search||(t.title+" "+t.description+" "+t.id+" "+(t.device_search||"")).toLowerCase().includes(search.toLowerCase())));
}
const priorityRanks=Object.freeze({low:1,normal:2,high:3,urgent:4});
function compareTicketId(a,b){
 const left=String(a.id??""),right=String(b.id??"");
 if(/^\d+$/.test(left)&&/^\d+$/.test(right)){const x=BigInt(left),y=BigInt(right);return x<y?-1:x>y?1:0;}
 return left.localeCompare(right,"de");
}
export function sortTickets(tickets,mode="newest"){
 const sort=normalizeTicketSort(mode);
 const time=t=>Date.parse(t.created_at)||0;
 const newer=(a,b)=>time(b)-time(a)||compareTicketId(b,a);
 return [...tickets].sort((a,b)=>{
  if(sort==="oldest")return -newer(a,b);
  if(sort==="priority-high"||sort==="priority-low"){
   const delta=(priorityRanks[b.priority]??2)-(priorityRanks[a.priority]??2);
   if(delta)return sort==="priority-high"?delta:-delta;
  }
  return newer(a,b);
 });
}
// Navigation counters represent outstanding work, not the historical list.
export function countActiveTickets(tickets,candidates,uid,category){
 return filterTickets(tickets,candidates,uid,category).filter(t=>t.status==="open"||t.status==="accepted").length;
}
export const ticketCategories=[["all","All Tickets"],["open","Open Tickets"],["my","My Tickets"]];
export function createTicketCenter({db,userId,isAdmin,notice,fail,refreshApp,ticketOrder=()=>[],customizeOrder=()=>{},openDevice=()=>{},uploadConfig=null,openExistingFromMail=()=>{},canOpenMailDraft=()=>false}){
 let data=null,tab="all",firm="",status="open",search="",sort="newest",busy=false,epoch=0,focusId="",polling=false,menuVisible=false,stats={days:"30",company:"",scope:"mine"};
 let preferences=new Map(),prefsReady=false,prefsSaving=false,prefsGeneration=0,restorePending=true;
 const expandedTickets=new Set();
 // Use independent open states; only My Tickets survives a reload.
 let myOpen=null;
 const validFoldId=id=>/^[1-9]\d{0,18}$/.test(id);
 const myFoldKey=view=>"rhtflow:my-ticket-folds:v1:"+new URL(".",view.location.href).pathname+":"+uid();
 function expandedInMy(){
  if(!myOpen){
   myOpen=new Set();
   const view=document.defaultView;
   try{
    const stored=uid()?JSON.parse(view.localStorage.getItem(myFoldKey(view))||"[]"):[];
    if(Array.isArray(stored))myOpen=new Set(stored.filter(id=>typeof id==="string"&&validFoldId(id)));
   }catch{}
  }
  return myOpen;
 }
 function keepMyFoldState(){
  const view=document.defaultView;
  if(!view||!uid())return;
  try{
   const key=myFoldKey(view),ids=[...expandedInMy()].filter(validFoldId);
   if(ids.length)view.localStorage.setItem(key,JSON.stringify(ids));else view.localStorage.removeItem(key);
  }catch{}
 }
 function rememberReloadView(open){
  const view=document.defaultView;
  if(!view||!uid())return;
  try{
   const h=view.history,current=h.state;
   if(open&&current?.rhtflowMyFoldOwner!==uid())h.replaceState({...current,rhtflowMyFoldOwner:uid()},"");
   if(!open&&Object.hasOwn(current||{},"rhtflowMyFoldOwner")){
    const next={...current};delete next.rhtflowMyFoldOwner;h.replaceState(next,"");
   }
  }catch{}
 }
 function restoreMyOnReload(){
  const view=document.defaultView;
  if(!view||!uid())return false;
  try{
   if(view.history.state?.rhtflowMyFoldOwner!==uid()||new URLSearchParams(view.location.search).has("ticket")||!expandedInMy().size)return false;
   tab="my";restoreFilters();restorePending=true;return true;
  }catch{return false;}
 }

 let checkSave=null,clipboardDraft=null,attachmentPreview=null,mediaGeneration=0;
 const transport=ticketUploadTransport(db,uploadConfig),uploadOptions=commentId=>({commentId,transport,onProgress:p=>clipboardDraft?.progress(p)});
 const ticketDevices=id=>(data?.deviceLinks||[]).filter(l=>String(l.ticket_id)===String(id)).map(l=>(data?.devices||[]).find(d=>d.id===l.device_id)).filter(Boolean);
 const ticketFiles=(id,commentId=null)=>(data?.files||[]).filter(f=>String(f.ticket_id)===String(id)&&(commentId===null?f.comment_id==null:String(f.comment_id)===String(commentId)));
 const canRemoveFile=f=>f.uploader===uid()||isAdmin();
 function clearTicketMedia(){
  mediaGeneration++;clipboardDraft?.dispose();clipboardDraft=null;
  if(attachmentPreview){URL.revokeObjectURL(attachmentPreview);attachmentPreview=null;}
 }
 function trackMedia(d,draft=null){
  clearTicketMedia();clipboardDraft=draft;const generation=mediaGeneration;
  // Also dispose when the dialog is cancelled, closed after save or replaced on sign-out.
  d.addEventListener("close",()=>{if(mediaGeneration===generation)clearTicketMedia();},{once:true});
 }
 const isChecklistSaving=()=>checkSave!==null;
 const editExpected=t=>({title:t.title,company_id:t.company_id,priority:t.priority,description:t.description,work_category:workCategory(t.work_category)});
 const pageSize=500;
 function currentFilters(){return normalizeTicketFilters({company_filter:firm,status_filter:status,search_filter:search,sort_filter:sort},data?.companies||[]);}
 function restoreFilters(){const p=normalizeTicketFilters(preferences.get(tab)||(tab==="my"?{...defaultTicketFilters(),status_filter:"accepted"}:defaultTicketFilters()),data?.companies||[]);firm=p.company_filter;status=p.status_filter;search=p.search_filter;sort=p.sort_filter;focusId="";}
 async function saveFilters(reset=false){
  if(prefsSaving||!prefsReady||!uid())return;
  const u=uid(),category=tab,generation=prefsGeneration;
  const p=reset?(tab==="my"?{...defaultTicketFilters(),status_filter:"accepted"}:defaultTicketFilters()):currentFilters();
  prefsSaving=true;draw();
  try{
   const q=db.from("tp_ticket_filter_preferences");
   const r=reset?await q.delete().eq("owner_id",u).eq("category",category).select("category"):await q.upsert({owner_id:u,category,...p},{onConflict:"owner_id,category"}).select("category").single();
   if(r.error||(!reset&&r.data?.category!==category))throw r.error||new Error("Speicherung nicht bestätigt");
   if(uid()!==u||generation!==prefsGeneration)return;
   if(reset){preferences.delete(category);if(tab===category)restoreFilters();}
   else preferences.set(category,p);
   notice(reset?"Standardfilter wiederhergestellt.":"Filter für "+ticketCategories.find(([k])=>k===category)[1]+" gespeichert.");
  }catch(e){if(uid()===u&&generation===prefsGeneration)fail(e);}
  finally{if(uid()===u&&generation===prefsGeneration){prefsSaving=false;draw();}}
 }
 const root=()=>document.getElementById("tp-ticket-root");
 const hasOpenDialog=()=>!!root()?.querySelector("dialog[open]");
 const uid=()=>userId();
 const name=id=>data?.members.find(m=>m.user_id===id)?.display_name||"Unbekannt";
 const person=id=>memberLabel(id,name(id));
 const companyMarkup=id=>companyLabel(companyById(data?.companies,id),"Unbekannt");
 const date=s=>s?new Date(s).toLocaleString("de-AT"):"";
 const options=(o,val)=>Object.entries(o).map(([k,v])=>'<option value="'+esc(k)+'"'+(String(val)===k?" selected":"")+'>'+esc(v)+'</option>').join("");
 const memberOptions=()=>data.members.filter(m=>m.active).map(m=>'<label class="tp-ticket-check"><input type="checkbox" name="candidate" value="'+esc(m.user_id)+'"> '+memberLabel(m.user_id,m.display_name)+'</label>').join("");
 function count(category){return data?countActiveTickets(data.tickets,data.candidates,uid(),category):null}
 function syncMenu(){
  applyTicketOrder(document,ticketOrder());
  document.querySelectorAll("[data-ticket-category]").forEach(button=>{
   const key=button.dataset.ticketCategory;
   button.setAttribute("aria-pressed",String(tab===key));
   button.classList.toggle("active",tab===key);
   const n=button.querySelector(".tp-ticket-subnav-count");
   if(n)n.textContent=String(count(key)??"–");
  });
 }
 function setMenuVisible(visible){
  if(visible&&!menuVisible){restoreFilters();restorePending=true;}
  if(!visible&&menuVisible)rememberReloadView(false);
  menuVisible=visible;
  const menu=document.getElementById("tp-ticket-subnav");
  if(menu)menu.hidden=!visible;
  document.querySelector('#nav [data-view="tickets"]')?.setAttribute("aria-expanded",String(visible));
  syncMenu();
 }
 function selectCategory(key){
  if(!ticketCategories.some(([id])=>id===key)||!root()||busy||prefsSaving||hasOpenDialog())return;
  expandedTickets.clear();tab=key;restoreFilters();restorePending=!prefsReady;draw();syncMenu();
 }
 document.getElementById("tp-ticket-subnav")?.addEventListener("click",e=>{
  const button=e.target.closest("[data-ticket-category]");
  if(button)selectCategory(button.dataset.ticketCategory);
 });
 function reset(){expandedTickets.clear();myOpen=null;clearTicketMedia();stats={days:"30",company:"",scope:"mine"};epoch++;prefsGeneration++;preferences=new Map();prefsReady=false;prefsSaving=false;restorePending=true;focusId="";data=null;tab="all";firm="";status="open";search="";sort="newest";busy=false;checkSave=null;setMenuVisible(false)}
 async function read(background=false){
  if(hasOpenDialog()||isChecklistSaving())return;
  const u=uid(),token=++epoch;if(!u)return;const filterRevision=prefsGeneration;
  const names=["tp_tickets","tp_ticket_candidates","tp_members","tp_companies","tp_ticket_events","tp_ticket_notifications","tp_ticket_task_links","tp_ticket_time_sessions","tp_solutions","tp_it_devices","tp_ticket_devices","tp_ticket_attachment_index"];
  const keys=["tickets","candidates","members","companies","events","notifications","taskLinks","times","publishedSolutions","devices","deviceLinks","files"];
  const results=await Promise.all(names.map(async n=>{
   const all=[];let offset=0;
   for(;;){
    let q=db.from(n).select(n==="tp_solutions"?"id,source_ticket_id,source_entry_id":"*");
    if(n==="tp_ticket_notifications")q=q.eq("recipient_id",u);
    if(n==="tp_ticket_candidates")q=q.order("ticket_id").order("user_id");
    else if(n==="tp_ticket_task_links")q=q.order("ticket_id");
    else if(n==="tp_ticket_devices")q=q.order("ticket_id").order("device_id");
    else if(n==="tp_ticket_attachment_index")q=q.order("path");
    else if(n==="tp_members")q=q.order("user_id");
    else if(n==="tp_companies")q=q.order("name").order("id");
    else q=q.order("id",{ascending:false});
    const r=await q.range(offset,offset+pageSize-1);
    if(r.error)throw r.error;
    if(token!==epoch||uid()!==u)return [];
    all.push(...(r.data||[]));
    if((r.data||[]).length<pageSize)break;
    offset+=pageSize;
   }
   return all;
  }));
  if(token!==epoch||uid()!==u||hasOpenDialog())return;
  const next=Object.fromEntries(results.map((r,i)=>[keys[i],r]));
  if(!background&&(!prefsReady||restorePending)&&!prefsSaving){
   try{
    const p=await db.from("tp_ticket_filter_preferences").select("category,company_filter,status_filter,search_filter,sort_filter").eq("owner_id",u).range(0,2);
    if(token!==epoch||uid()!==u||hasOpenDialog())return;
    if(filterRevision!==prefsGeneration||prefsSaving)return;
    if(p.error)throw p.error;
    preferences=readTicketFilters(p.data,next.companies);prefsReady=true;
   }catch(e){if(token!==epoch||uid()!==u||hasOpenDialog())return;prefsReady=false;console.warn("Ticketfilter konnten nicht geladen werden",e);}
  }
  const changed=JSON.stringify(data)!==JSON.stringify(next);
  if(hasOpenDialog()||background&&(busy||root()?.contains(document.activeElement)&&document.activeElement?.matches('input,textarea,select,summary')))return;
  data=next;if(restorePending){restoreFilters();restorePending=!prefsReady;}syncMenu();
  if(!background||changed){
   if(hasOpenDialog()||background&&(busy||root()?.contains(document.activeElement)&&document.activeElement?.matches("input,textarea,select,summary")))return;
   const expanded=[...root()?.querySelectorAll("article details[open]")||[]].map(d=>d.closest("article")?.dataset.ticketId);
   draw();
   root()?.querySelectorAll("article details").forEach(d=>{if(expanded.includes(d.closest("article")?.dataset.ticketId))d.open=true});
  }
 }
 function page(mode="tickets"){if(mode==="mail-inbox")return '<section id="tp-ticket-root" data-mode="mail-inbox"><dialog id="tp-ticket-dialog" class="tp-ticket-dialog"></dialog></section>';return '<section id="tp-ticket-root" data-mode="'+(mode==="statistics"?"statistics":"tickets")+'" class="tp-ticket-center"><p>Daten werden geladen …</p></section>'}
 function error(e){if(hasOpenDialog()||isChecklistSaving()){console.warn("Ticket refresh failed while dialog open",e);return;}if(root())root().innerHTML='<div class="tp-ticket-panel"><p>Ticket-Center nicht verfügbar. Die Enterprise-Datenbank muss eingerichtet sein.</p><button type="button" id="tp-ticket-retry">Erneut laden</button></div>';document.getElementById("tp-ticket-retry")?.addEventListener("click",()=>open());fail(e)}
 function open(id="",{useLoaded=false}={}){if(hasOpenDialog()||isChecklistSaving())return Promise.resolve();expandedTickets.clear();if(id){expandedTickets.add(String(id));restorePending=false;focusId=String(id);tab="all";firm="";status="";search=""}syncMenu();if(data){draw();if(useLoaded)return Promise.resolve();}return read().catch(error)}
 function draw(){
  const el=root();if(!el||!data||hasOpenDialog()||isChecklistSaving())return;
  if(el.dataset.mode==="mail-inbox")return;
  if(el.dataset.mode==="statistics"){
   el.innerHTML=analyticsMarkup(data,uid(),isAdmin(),stats);
   for(const [id,key] of [["tp21-period","days"],["tp21-company","company"],["tp21-scope","scope"]])el.querySelector("#"+id).onchange=e=>{stats={...stats,[key]:e.target.value};draw();};
   el.querySelector("#tp21-stat-refresh").onclick=()=>open();return;
  }
  const list=sortTickets(filterTickets(data.tickets.map(t=>({...t,device_search:ticketDevices(t.id).map(d=>d.inventory_number).join(" ")})),data.candidates,uid(),tab,firm,status,search),sort);
  const personal=tab==="my",folds=personal?expandedInMy():expandedTickets;
  if(menuVisible)rememberReloadView(personal&&list.some(t=>folds.has(String(t.id))));
  const categoryLabel=ticketCategories.find(([key])=>key===tab)?.[1]||"All Tickets";
  const running=(data.times||[]).find(r=>r.owner_id===uid()&&!r.ended_at);
  const activeTicket=running&&data.tickets.find(t=>String(t.id)===String(running.ticket_id));
  const activeTimer=activeTicket?'<div class="tp-ticket-panel"><small>Aktive Zeiterfassung · #'+esc(activeTicket.id)+' · '+esc(activeTicket.title)+'</small>'+timerMarkup(activeTicket,data.times||[],uid())+'</div>':"";
  el.innerHTML='<div class="tp-ticket-panel"><div class="tp-ticket-head"><div><small>RHTFLOW · ENTERPRISE</small><h2>'+esc(categoryLabel)+'</h2></div><button type="button" class="primary" data-tp-action="create">+ Neues Ticket</button></div><div class="tp-ticket-mobile-subnav" role="group" aria-label="Ticket-Kategorien">'+normalizeTicketOrder(ticketOrder()).map(k=>[k,ticketMenuItems[k]]).map(([k,n])=>'<button type="button" class="tp-ticket-subnav-button" data-ticket-category="'+k+'" aria-pressed="'+(tab===k)+'"><span>'+n+'</span><span class="tp-ticket-subnav-count">'+count(k)+'</span></button>').join("")+'</div><div class="tp-ticket-filters"><select id="tp-ticket-firm" aria-label="Firma">'+options({"":"Alle Firmen",...Object.fromEntries(data.companies.map(c=>[c.id,c.name]))},firm)+'</select><select id="tp-ticket-status" aria-label="Status">'+options({"":"Alle Status",...statuses},status)+'</select><select id="tp-ticket-sort" aria-label="Tickets sortieren" title="Sortierung">'+options(ticketSortOptions,sort)+'</select><input id="tp-ticket-search" placeholder="Tickets / Inventarnummer suchen" maxlength="200" value="'+esc(search)+'"><button type="button" data-tp-action="customize-order">☷ Reihenfolge anpassen</button><button type="button" data-tp-action="refresh">Aktualisieren</button><button type="button" data-tp-action="save-filter" '+(!prefsReady||prefsSaving?'disabled':'')+'>Filter speichern</button><button type="button" data-tp-action="reset-filter" '+(!prefsReady||prefsSaving?'disabled':'')+'>Standardfilter</button></div><small class="tp-filter-state" role="status">'+(!prefsReady?'Gespeicherte Filter konnten noch nicht geladen werden. Bitte aktualisieren.':prefsSaving?'Filter werden gespeichert …':JSON.stringify(currentFilters())===JSON.stringify(preferences.get(tab))?'Persönlicher Filter gespeichert':preferences.has(tab)?'Filter geändert · zum Übernehmen speichern':'Noch kein persönlicher Filter gespeichert')+'</small></div>'+
  activeTimer+
  '<div class="tp-ticket-list">'+(list.map(t=>{
   const cs=data.candidates.filter(c=>String(c.ticket_id)===String(t.id));
   const can=t.status==="open"&&cs.some(c=>c.user_id===uid()&&c.response==="pending");
   const finish=t.status==="accepted"&&(t.assignee_id===uid()||isAdmin());
   const imported=data.taskLinks?.some(l=>String(l.ticket_id)===String(t.id));
   const published=(data.publishedSolutions||[]).some(s=>s.source_ticket_id!=null&&String(s.source_ticket_id)===String(t.id));
   const comment=t.creator_id===uid()||t.assignee_id===uid()||can||isAdmin();
   const edit=canEditTicketDescription(t,uid(),isAdmin(),cs);
   const events=data.events.filter(e=>String(e.ticket_id)===String(t.id));
   const history=events.filter(e=>e.kind!=="comment");
   const directFiles=ticketFiles(t.id),linked=ticketDevices(t.id);
   const folded=!folds.has(String(t.id)),foldLabel=folded?"Ticket aufklappen":"Ticket einklappen";
   const captured=t.created_at?'<time datetime="'+esc(t.created_at)+'">'+esc(date(t.created_at))+'</time>':"–";
   return '<article data-ticket-folded="'+folded+'" data-ticket-id="'+esc(t.id)+'" class="tp-ticket-panel tp-ticket-card '+esc(t.priority)+'"><div class="tp-ticket-head"><div class="tp-ticket-identity"><small class="tp-ticket-number">#'+esc(t.id)+'</small><strong class="tp-ticket-company">'+companyMarkup(t.company_id)+'</strong></div><span class="tp-ticket-head-actions">'+(edit?'<button type="button" class="tp-ticket-edit-description" data-tp-action="edit-description" data-id="'+esc(t.id)+'" title="Ticket bearbeiten" aria-label="Ticket bearbeiten">✎</button>':'')+'<span class="tp-ticket-priority">'+esc(priorities[t.priority]||t.priority)+'</span><button type="button" class="tp-ticket-fold" aria-expanded="'+!folded+'" aria-label="'+foldLabel+'" title="'+foldLabel+'"><svg aria-hidden="true" focusable="false" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m3 10 5-5 5 5"/></svg></button></span></div><h3>'+esc(t.title)+'</h3><div class="tp-ticket-captured">Erfasst: '+captured+'</div>'+workCategoryBadge(t.work_category)+(t.recurring_series_id?'<span class="tp-recurring-badge">↻ Wiederkehrendes Ticket · '+esc(t.recurring_occurrence||"")+'</span>':"")+'<div class="tp-ticket-description tp-rich-content">'+ticketTextHtml(t.description,edit)+'</div>'+(edit&&hasTicketChecklist(t.description)?'<small class="tp-checklist-autosave" role="status">Checkliste · automatisch gespeichert</small>':'')+timerMarkup(t,data.times||[],uid())+'<div class="tp-ticket-meta"><b>'+esc(statuses[t.status]||t.status)+'</b><span>Erstellt von: '+person(t.creator_id)+'</span><span>'+esc(date(t.created_at))+'</span>'+(t.assignee_id?'<span>Bearbeiter: '+person(t.assignee_id)+'</span>':'')+'</div>'+(tab==="open"?openTicketResponseMarkup(cs,uid(),name):"")+(linked.length?'<div class="tp-device-links"><small>IT-Geräte:</small>'+linked.map(d=>'<button type="button" class="subtle" data-tp-action="device" data-id="'+esc(d.id)+'" title="'+esc(d.name)+'"><svg class="tp-season-device-icon" width="13" height="13" viewBox="0 0 16 16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><rect x="1.5" y="2.5" width="13" height="9" rx="1.7"/><path d="M8 11.5v2m-3 0h6"/></svg><span>'+esc(deviceLabel(d))+'</span></button>').join("")+'</div>':'')+ticketCommentsMarkup(events,person,data.files||[],uid(),isAdmin(),edit)+'<details><summary>Zuweisungen und Verlauf</summary>'+cs.map(c=>'<p>'+person(c.user_id)+' · '+esc(({pending:"Wartet",accepted:"Angenommen",declined:"Abgelehnt",withdrawn:"Anderweitig vergeben"})[c.response]||c.response)+'</p>').join("")+history.map(e=>'<div class="tp-ticket-event"><small>'+esc(date(e.created_at))+' · '+(e.actor_id?person(e.actor_id):"System")+' · '+esc(({created:"Erstellt",accepted:"Angenommen",declined:"Abgelehnt",closed:"Abgeschlossen",ticket_edited:"Ticketdaten bearbeitet",description_edited:"Beschreibung bearbeitet",five_day_reminder:"5-Tage-Erinnerung"})[e.kind]||e.kind)+'</small><div class="tp-rich-content">'+esc(e.message)+'</div></div>').join("")+'</details>'+(t.resolution?'<div class="tp-ticket-resolution"><b>Lösung</b><p>'+esc(t.resolution)+'</p></div>':'')+'<div class="tp-ticket-actions">'+(can?'<button type="button" data-tp-action="accept" data-id="'+esc(t.id)+'">✓ Annehmen</button><button type="button" data-tp-action="decline" data-id="'+esc(t.id)+'">× Ablehnen</button>':'')+(finish?'<button type="button" data-tp-action="close" data-id="'+esc(t.id)+'">Ticket abschließen</button>':'')+(t.status==="accepted"&&t.assignee_id===uid()?'<button type="button" data-tp-action="task" data-id="'+esc(t.id)+'" '+(imported?'disabled':'')+'>'+(imported?'Als Aufgabe übernommen':'Als Aufgabe übernehmen')+'</button>':'')+(t.status==="closed"&&(t.assignee_id===uid()||isAdmin())?(published?'<span class="pill green" role="status">✓ In Lösungsdatenbank übernommen</span>':'<button type="button" data-tp-action="publish" data-id="'+esc(t.id)+'">In Lösungsdatenbank übernehmen</button>'):'')+(comment?'<button type="button" data-tp-action="comment" data-id="'+esc(t.id)+'">Kommentar hinzufügen</button>':'')+((t.status!=="closed"&&(t.creator_id===uid()||t.assignee_id===uid()||isAdmin()))?'<button type="button" data-tp-action="reassign" data-id="'+esc(t.id)+'">Weiterleiten</button>':'')+(t.recurring_series_id&&t.creator_id===uid()?'<button type="button" data-tp-action="stop-recurring" data-id="'+esc(t.id)+'">Wiederholung beenden</button>':"")+'<button type="button" data-tp-action="files" data-id="'+esc(t.id)+'">📎 Anhänge'+(directFiles.length?' ('+directFiles.length+')':'')+'</button>'+'</div></article>';
  }).join("")||'<p class="tp-ticket-panel">Keine Tickets in dieser Ansicht.</p>')+'</div><dialog id="tp-ticket-dialog" class="tp-ticket-dialog"></dialog>';
  if(focusId){const match=[...el.querySelectorAll("[data-ticket-id]")].find(x=>x.dataset.ticketId===focusId);if(match){match.tabIndex=-1;match.focus({preventScroll:true});match.scrollIntoView?.({block:"center"});focusId=""}}
  el.querySelectorAll(".tp-ticket-fold").forEach(button=>button.onclick=()=>{
   const card=button.closest("[data-ticket-id]"),id=card.dataset.ticketId;
   const folded=folds.has(id),label=folded?"Ticket aufklappen":"Ticket einklappen";
   if(folded)folds.delete(id);else folds.add(id);
   if(personal){keepMyFoldState();if(menuVisible)rememberReloadView(list.some(t=>folds.has(String(t.id))));}
   card.dataset.ticketFolded=String(folded);
   button.setAttribute("aria-expanded",String(!folded));button.setAttribute("aria-label",label);button.title=label;
  });
  el.querySelectorAll("[data-ticket-category]").forEach(b=>b.onclick=()=>selectCategory(b.dataset.ticketCategory));
  syncMenu();
  el.querySelector("#tp-ticket-firm").onchange=e=>{firm=e.target.value;draw()};
  el.querySelector("#tp-ticket-status").onchange=e=>{status=e.target.value;draw()};
  el.querySelector("#tp-ticket-sort").onchange=e=>{sort=normalizeTicketSort(e.target.value);draw();root()?.querySelector("#tp-ticket-sort")?.focus({preventScroll:true});};
  el.querySelector("#tp-ticket-search").oninput=e=>{search=e.target.value;const p=e.target.selectionStart;draw();const input=root()?.querySelector("#tp-ticket-search");input?.focus();input?.setSelectionRange(p,p)};
  el.querySelectorAll("[data-tp-action]").forEach(b=>b.onclick=()=>action(b.dataset.tpAction,b.dataset.id,b));
  el.querySelectorAll(".tp-ticket-description input[data-check-line]").forEach(input=>input.onchange=()=>saveChecklist(input));
  el.querySelectorAll(".tp-ticket-comment input[data-check-line]").forEach(input=>input.onchange=()=>saveCommentChecklist(input));
 }
 // Reuse the existing server-validated, optimistic-concurrency ticket edit RPC.
 async function saveChecklist(input){
  const card=input.closest("[data-ticket-id]"),id=card?.dataset.ticketId;
  const t=data?.tickets.find(x=>String(x.id)===id),line=Number(input.dataset.checkLine),checked=input.checked;
  if(!t)return;
  const before=String(t.description??""),next=setTicketCheckState(before,line,checked);
  const oldChecked=setTicketCheckState(before,line,true)===before;
  if(busy||prefsSaving||hasOpenDialog()||!canEditTicketDescription(t,uid(),isAdmin(),data?.candidates||[])||next===null){input.checked=oldChecked;return;}
  if(next===before)return;
  const u=uid(),request={id};checkSave=request;busy=true;epoch++;
  const current=()=>uid()===u&&checkSave===request;
  const controls=[...root()?.querySelectorAll("input[data-check-line]:not(:disabled)")||[]];
  const hadFocus=document.activeElement===input;
  controls.forEach(c=>c.disabled=true);
  const status=card.querySelector(".tp-checklist-autosave");
  if(status)status.textContent="Checkliste wird gespeichert …";
  let saved=false;
  try{
   const r=await db.rpc("tp_edit_ticket",{p_ticket:id,p_title:t.title,p_company:t.company_id,p_priority:t.priority,p_description:next,p_expected:editExpected(t),p_work_category:workCategory(t.work_category)});
   if(r.error)throw r.error;
   if(!current())return;
   data.tickets=data.tickets.map(row=>String(row.id)===id?{...row,description:next}:row);
   saved=true;if(status)status.textContent="Checkliste gespeichert ✓";
  }catch(err){
   if(current()){input.checked=oldChecked;if(status)status.textContent="Nicht gespeichert – bitte erneut versuchen.";fail(err);}
  }finally{
   if(current()){
    checkSave=null;busy=false;
    controls.forEach(c=>{if(c.isConnected)c.disabled=false;});
    // Fetch the authoritative description and history after success or a version conflict.
    if(root()){
     try{await read();}catch(err){console.warn("Checkliste: Aktualisierung fehlgeschlagen",err);if(!saved&&uid()===u)notice("Checkliste nicht bestätigt. Bitte Ticket aktualisieren.");}
     if(uid()===u&&hadFocus&&!busy&&(document.activeElement===document.body||document.activeElement===input)){
      const fresh=[...root()?.querySelectorAll("[data-ticket-id]")||[]].find(c=>c.dataset.ticketId===id)?.querySelector('input[data-check-line="'+line+'"]');
      if(fresh&&!fresh.disabled)fresh.focus({preventScroll:true});
     }
    }
   }
  }
 }
 async function saveCommentChecklist(input){
  const id=input.closest("[data-comment-id]")?.dataset.commentId,c=data?.events.find(e=>String(e.id)===id),ticket=c&&data.tickets.find(t=>String(t.id)===String(c.ticket_id)),line=Number(input.dataset.checkLine),checked=input.checked;
  if(!c||!ticket)return;const next=setTicketCheckState(c.message,line,checked),oldChecked=setTicketCheckState(c.message,line,true)===c.message;
  if(busy||prefsSaving||hasOpenDialog()||!canEditTicketDescription(ticket,uid(),isAdmin(),data.candidates)||next===null){input.checked=oldChecked;return;}if(next===c.message)return;
  const u=uid(),request={id};checkSave=request;busy=true;epoch++;
  const current=()=>uid()===u&&checkSave===request,controls=[...root()?.querySelectorAll('input[data-check-line]:not(:disabled)')||[]];controls.forEach(x=>x.disabled=true);
  try{const r=await db.rpc("tp_set_comment_checkbox",{p_comment:id,p_line:line,p_checked:checked,p_expected:c.message});if(r.error)throw r.error;if(current()){c.message=r.data;notice("Kommentar-Checkliste gespeichert.");}}
  catch(err){if(current()){input.checked=oldChecked;fail(err);}}
  finally{if(current()){checkSave=null;busy=false;controls.forEach(x=>{if(x.isConnected)x.disabled=false;});try{await read();}catch(err){fail(err);}}}
 }
 async function removePaths(paths){
  if(!paths.length)return;
  const r=await db.storage.from("tp-ticket-attachments").remove(paths);if(r.error)throw r.error;if(Array.isArray(r.data)&&r.data.length!==paths.length)throw Error("Nicht alle Dateien wurden entfernt. Bitte aktualisieren.");
 }
 async function call(fn,args,button,files=[],opts={}){
  if(busy)return;
  try{validateAttachments(files)}catch(e){fail(e);return}
  busy=true;const u=uid(),d=document.getElementById("tp-ticket-dialog"),cancel=d?.querySelector("#tp-ticket-cancel");if(button)button.disabled=true;if(cancel)cancel.disabled=true;
  try{const r=await db.rpc(fn,args);if(r.error)throw r.error;if(uid()!==u)return;
   const ticketId=opts.ticketId??args.p_ticket,commentId=fn==="tp_add_ticket_comment"?r.data:opts.commentId??null;
   if(fn==="tp_add_ticket_comment"&&commentId==null)throw Error("Kommentar-ID nicht bestätigt; Anhänge wurden nicht zugeordnet.");
   if(opts.removePaths?.length){try{await removePaths(opts.removePaths);}catch(err){notice("Text gespeichert, aber Anhänge konnten nicht vollständig entfernt werden.");}}
   let result={uploaded:[],failed:[]};
   if(files.length){
    try{result=await uploadAttachments(db.storage.from("tp-ticket-attachments"),ticketId,u,files,()=>uid()===u,uploadOptions(commentId));}
    catch(err){result.failed=files.map(file=>({file,error:err?.message||String(err)}));}
   }
   if(uid()!==u)return;
   clearTicketMedia();d?.close();
   if(files.length)notice(result.failed.length?"Tickettext gespeichert. Nicht hochgeladene Anhänge können erneut versucht werden.":result.uploaded.length+" Anhang/Anhänge gespeichert.");
   else notice(fn==="tp_publish_ticket_solution"?(r.data?.created===false?"Lösung ist bereits in der Lösungsdatenbank vorhanden.":"Lösung in der Lösungsdatenbank gespeichert."):fn==="tp_close_ticket"?(r.data?.solution_saved?"Ticket erledigt – Lösung in der Lösungsdatenbank gespeichert.":"Ticket erledigt. Ohne neuen Lösungseintrag."):"Ticket aktualisiert.");if(["tp_import_ticket_task","tp_close_ticket","tp_publish_ticket_solution","tp_reassign_ticket"].includes(fn)&&refreshApp){await refreshApp();if(uid()===u&&root())await read()}else await read();
   if(result.failed.length&&uid()===u&&root())await showFiles(ticketId,result.failed.map(x=>x.file.name+": "+x.error),result.failed.map(x=>x.file),commentId);
  }
  catch(e){if(uid()===u){fail(e);if(fn==="tp_respond_ticket")await read().catch(error)}}
  finally{if(uid()===u){busy=false;if(button)button.disabled=false;if(cancel)cancel.disabled=false}}
 }
 function dialog(title,body,submit,initialDevices=[],compactHeader=false){
  const d=document.getElementById("tp-ticket-dialog");if(!d||d.open||busy)return;
  d.innerHTML='<form id="tp-ticket-local-form"><h2 id="tp-ticket-dialog-heading"'+(compactHeader?' class="tp-ticket-heading-sr"':"")+'>'+esc(title)+'</h2>'+body+'<div class="tp-ticket-actions"><button type="button" id="tp-ticket-cancel">Abbrechen</button><button type="submit" class="primary">Speichern</button></div></form>';
  d.setAttribute("aria-labelledby","tp-ticket-dialog-heading");
  d.addEventListener("close",()=>d.removeAttribute("aria-labelledby"),{once:true});
  d.classList.toggle("tp-ticket-dialog-wide",!!d.querySelector("[data-ticket-editor]"));
  // Escape must not silently discard a form; the explicit Cancel button remains available.
  d.oncancel=e=>e.preventDefault();
  d.querySelector("#tp-ticket-cancel").onclick=()=>{if(!busy){clearTicketMedia();d.close();}};
  const form=d.querySelector("form"),u=uid();
  trackMedia(d,form.querySelector('[name="attachments"]')?mountTicketClipboard(form,{fail,canChange:()=>!busy&&uid()===u&&d.open}):null);
  form.onsubmit=e=>{e.preventDefault();e.stopPropagation();if(busy)return;if(clipboardDraft?.pending){notice("Die Bilder werden noch geprüft.");return;}if(![...form.querySelectorAll("[data-ticket-editor]")].every(syncTicketEditor))return;const values=new FormData(form);for(const file of clipboardDraft?.files()||[])values.append("attachments",file,file.name);submit(values,form.querySelector('[type="submit"]'))};
  d.querySelectorAll("[data-ticket-editor]").forEach(mountTicketEditor);
  mountDevicePicker(form,data?.devices||[],initialDevices);
  const recurring=d.querySelector("[name=recurring]"),cycle=d.querySelector("[name=cycle]"),cycleField=d.querySelector("[data-recurring-cycle]"),staff=d.querySelector("[data-recurring-staff]");
  if(recurring&&cycle&&cycleField&&staff){const sync=()=>{cycleField.hidden=!recurring.checked;cycle.disabled=!recurring.checked;staff.hidden=recurring.checked;staff.disabled=recurring.checked;};recurring.addEventListener("change",sync);sync();}
  if(compactHeader){
   mountTicketSla(form,db);
   // Choosing a company is how users reach the preview, not a draft edit on its own.
   const draftState=()=>JSON.stringify([...new FormData(form)].filter(([key,value])=>key!=="company"&&(typeof value==="string"||value.name)).map(([key,value])=>[key,typeof value==="string"?value:value.name]));
   const initialDraft=draftState();
   mountRecentCompanyTickets(form,data?.tickets||[],id=>{
    if(!d.open||busy||isChecklistSaving()||uid()!==u||!data?.tickets.some(t=>String(t.id)===id&&String(t.company_id)===form.elements.company.value))return;
    if((draftState()!==initialDraft||clipboardDraft?.pending||clipboardDraft?.files().length)&&!confirm("Dein neues Ticket wurde noch nicht gespeichert. Entwurf verwerfen und das bestehende Ticket öffnen?"))return;
    clearTicketMedia();d.close();if(root()?.dataset.mode==="mail-inbox")openExistingFromMail(id);else void open(id,{useLoaded:true});
   });
  }
  d.showModal();
 }
 const attachmentPicker='<label>Dateien anhängen (optional)<input name="attachments" type="file" multiple accept="'+attachmentAccept+'"><small>PDF, Bilder, Word, Excel, PowerPoint, CSV, Text und ZIP · maximal 10 MB pro Datei</small></label>';
 async function createWithAttachments(f,btn,mail=null,onAdopt=()=>{}){
  if(busy)return;
  const recurring=f.get("recurring")==="yes",cycle=f.get("cycle"),users=f.getAll("candidate"),files=f.getAll("attachments").filter(file=>file.name),category=f.get("work_category");
  if(!validWorkCategory(category)){notice("Bitte eine Kategorie auswählen.");return;}
  if(recurring&&!["daily","weekly","monthly","quarterly","yearly"].includes(cycle)){notice("Bitte einen Wiederholungszyklus auswählen.");return}
  if(!recurring&&!users.length){notice("Bitte mindestens einen Mitarbeiter auswählen.");return}
  try{validateAttachments(files)}catch(e){fail(e);return}
  const u=uid();if(!u)return;
  busy=true;btn.disabled=true;
  const d=document.getElementById("tp-ticket-dialog"),cancel=d?.querySelector("#tp-ticket-cancel");
  if(cancel)cancel.disabled=true;
  const preventClose=e=>e.preventDefault();d?.addEventListener("cancel",preventClose);
  let createdId=null;
  try{
   const args={p_company:f.get("company"),p_title:f.get("title"),p_description:f.get("description"),p_priority:f.get("priority"),p_work_category:category};
   const selectedDevices=f.getAll("device_ids");
   const r=mail?await db.rpc("tp_exchange_inbox_adopt",{...args,p_id:mail.id,p_users:users,p_devices:selectedDevices}):recurring?await db.rpc(selectedDevices.length?"tp_create_recurring_ticket_with_devices":"tp_create_recurring_ticket",{...args,p_cycle:cycle,...(selectedDevices.length?{p_devices:selectedDevices}:{})}):await db.rpc(selectedDevices.length?"tp_create_ticket_with_devices":"tp_create_ticket",{...args,p_users:users,...(selectedDevices.length?{p_devices:selectedDevices}:{})});
   if(r.error)throw r.error;
   createdId=r.data;
   if(uid()!==u)return;
   if(createdId===null||createdId===undefined)throw new Error("Ticket-ID fehlt.");
   let result={uploaded:[],failed:[]};
   if(files.length){
    try{result=await uploadAttachments(db.storage.from("tp-ticket-attachments"),createdId,u,files,()=>uid()===u,uploadOptions(null));}
    catch(err){result.failed=files.map(file=>({file,error:err?.message||String(err)}));}
   }
   if(uid()!==u)return;
   clearTicketMedia();d?.close();
   if(recurring){tab="my";firm="";status="accepted";search="";restorePending=false;focusId=String(createdId);}
   notice(result.failed.length?"Ticket #"+createdId+" erstellt. "+result.failed.length+" Anhang/Anhänge fehlgeschlagen. Bitte im Ticket erneut hinzufügen.":"Ticket erstellt"+(files.length?" · "+result.uploaded.length+" Anhänge gespeichert.":"."));
   if(mail)onAdopt();else await read();
   if(result.failed.length&&uid()===u&&root())await showFiles(createdId,result.failed.map(x=>x.file.name+": "+x.error),result.failed.map(x=>x.file));
  }catch(e){
   if(uid()===u){
    if(createdId!==null){clearTicketMedia();d?.close();notice("Ticket #"+createdId+" wurde erstellt. Anhänge bitte im Ticket prüfen.");}
    else fail(e);
   }
  }finally{d?.removeEventListener("cancel",preventClose);if(uid()===u){busy=false;btn.disabled=false;if(cancel)cancel.disabled=false;}}
 }
 function createDraft(mail=null,onAdopt=()=>{}){
  if(!data?.companies.length||!data?.members.some(m=>m.active)){notice("Zuerst müssen Firmen und Mitarbeiter eingerichtet werden.");return;}
   dialog("Neues Ticket",'<div class="tp-ticket-form-meta"><label>Titel<input name="title" required maxlength="200" value="'+esc(mail?.subject||"")+'"></label><label>Firma<select name="company" required><option value="">Firma auswählen</option>'+options(Object.fromEntries(data.companies.map(c=>[c.id,c.name])),mail?.company_id||"")+'</select></label><label>Priorität<select name="priority">'+options(priorities,"normal")+'</select></label>'+workCategoryField()+'</div>'+ticketSlaMarkup+recentCompanyTicketsMarkup+ticketEditorMarkup("description","Problembeschreibung",20000,mail?.body||"")+(mail?"":'<label class="tp-ticket-check"><input type="checkbox" name="recurring" value="yes"> Wiederkehrendes Ticket</label><div data-recurring-cycle hidden><label>Wiederholungszyklus<select name="cycle" disabled required><option value="daily">Täglich</option><option value="weekly">Wöchentlich</option><option value="monthly" selected>Monatlich</option><option value="quarterly">Quartalsweise</option><option value="yearly">Jährlich</option></select></label><small>Das erste Ticket wird sofort erstellt. Alle weiteren erscheinen automatisch unter My Tickets des Erstellers.</small></div>')+'<fieldset data-recurring-staff><legend>Zuständige Mitarbeiter</legend>'+memberOptions()+'</fieldset>'+devicePickerMarkup()+attachmentPicker,(f,btn)=>createWithAttachments(f,btn,mail,onAdopt),[],true);
 }
 async function openMailDraft(mail,onAdopt){
  const u=uid(),el=root();
  if(!u||!canOpenMailDraft()||el?.dataset.mode!=="mail-inbox"||hasOpenDialog()||busy)return;
  // Refresh only the data used by the shared ticket editor.
  await read();
  if(uid()===u&&canOpenMailDraft()&&root()===el&&!hasOpenDialog())createDraft(mail,onAdopt);
 }
 function action(a,id,b){
  if(hasOpenDialog()||busy)return;
  if(a==="device"){openDevice(id);return;}
  if(a==="open-file"){const f=(data?.files||[]).find(f=>f.path===b.dataset.filePath);if(f)void showFiles(f.ticket_id,[],[],f.comment_id??null,f.path).catch(fail);return;}
  if(a==="edit-comment"||a==="delete-comment"){
   const c=data?.events.find(e=>String(e.id)===String(id)&&e.kind==="comment"&&!e.deleted_at);if(!c||!(c.actor_id===uid()||isAdmin()))return;
   const files=ticketFiles(c.ticket_id,c.id);
   if(a==="delete-comment"){if(!confirm("Diesen Kommentar und seine Anhänge wirklich löschen?"))return;void deleteComment(c,files,b);return;}
   dialog("Kommentar bearbeiten",ticketEditorMarkup("message","Kommentar",10000,c.message)+removalFields(files)+attachmentPicker,(f,btn)=>call("tp_edit_ticket_comment",{p_comment:String(c.id),p_message:f.get("message"),p_expected:c.message},btn,f.getAll("attachments").filter(file=>file.name),{ticketId:c.ticket_id,commentId:c.id,removePaths:f.getAll("remove_paths")}));return;
  }
  if(a==="edit-description"){
   const t=data?.tickets.find(x=>String(x.id)===String(id));if(!canEditTicketDescription(t,uid(),isAdmin(),data?.candidates||[]))return;
   const expected=editExpected(t);
   const fields='<div class="tp-ticket-form-meta"><label>Titel<input name="title" required maxlength="200" value="'+esc(t.title)+'"></label><label>Firma<select name="company" required>'+options(Object.fromEntries(data.companies.map(c=>[c.id,c.name])),t.company_id)+'</select></label><label>Priorität<select name="priority" required>'+options(priorities,t.priority)+'</select></label>'+workCategoryField(workCategory(t.work_category))+'</div>';
   const initial=ticketDevices(id).map(d=>d.id);
   dialog("Ticket bearbeiten · #"+id,fields+ticketEditorMarkup("description","Problembeschreibung",20000,t.description)+(t.recurring_series_id?'<small>Änderungen gelten nur für dieses Ticket, nicht für die Wiederholungsserie.</small>':"")+devicePickerMarkup()+removalFields(ticketFiles(id).filter(canRemoveFile))+(canAttach(t,uid(),isAdmin(),data.candidates)?attachmentPicker:""),(f,btn)=>{
    const selected=f.getAll("device_ids"),changed=JSON.stringify([...selected].sort())!==JSON.stringify([...initial].sort());
    const args={p_ticket:id,p_title:f.get("title"),p_company:f.get("company"),p_priority:f.get("priority"),p_description:f.get("description"),p_expected:expected,p_work_category:f.get("work_category")};
    call(changed?"tp_edit_ticket_with_devices":"tp_edit_ticket",{...args,...(changed?{p_devices:selected,p_expected_devices:initial}:{})},btn,f.getAll("attachments").filter(file=>file.name),{removePaths:f.getAll("remove_paths")});
   },initial);return;
  }
  if(["timer-start","timer-pause","timer-stop"].includes(a)){call("tp_ticket_timer",{p_ticket:id,p_action:a.slice(6)},b);return;}
  if(a==="customize-order"){customizeOrder();return}
  if(a==="save-filter"){return saveFilters()}
  if(a==="reset-filter"){return saveFilters(true)}
  if(a==="refresh"){open();return}
  if(a==="read-notifications"){call("tp_read_ticket_notifications",{},b);return}
  if(a==="task"){call("tp_import_ticket_task",{p_ticket:id},b);return}
  if(a==="publish"){
   const t=data?.tickets.find(x=>String(x.id)===String(id));
   if(!t||t.status!=="closed"||!(t.assignee_id===uid()||isAdmin()))return;
   dialog("Ticket #"+id+" in Lösungsdatenbank übernehmen",
    '<p class="muted">'+companyMarkup(t.company_id)+' · '+esc(t.title)+'</p>'+workCategoryBadge(t.work_category)+
    '<label>Lösungsbeschreibung *<textarea name="publish_solution" required minlength="3" maxlength="20000" rows="7">'+esc(t.resolution||"")+'</textarea></label><small>Du kannst den Lösungstext ergänzen oder korrigieren. Die Kategorie wird aus dem Ticket übernommen. Das abgeschlossene Ticket bleibt unverändert.</small>',
    (f,btn)=>{const solution=String(f.get("publish_solution")||"").trim();if(solution.length<3||solution.length>20000){notice("Bitte eine Lösungsbeschreibung mit mindestens drei Zeichen eingeben.");return;}call("tp_publish_ticket_solution",{p_ticket:id,p_solution:solution},btn);});
   const submit=document.querySelector("#tp-ticket-local-form button[type=submit]");
   if(submit)submit.textContent="Lösung übernehmen";
   return;
  }
  if(a==="reassign"){dialog("Ticket weiterleiten",'<fieldset><legend>Neue zuständige Mitarbeiter</legend>'+memberOptions()+'</fieldset>',(f,btn)=>{const users=f.getAll("candidate");if(!users.length){notice("Bitte Mitarbeiter auswählen.");return}call("tp_reassign_ticket",{p_ticket:id,p_users:users},btn)});return}
  if(a==="stop-recurring"){if(confirm("Wiederholung beenden? Bereits erstellte Tickets bleiben erhalten."))call("tp_stop_recurring_ticket",{p_ticket:id},b);return;}
  if(a==="files"){showFiles(id).catch(fail);return}
  if(a==="accept"||a==="decline"){call("tp_respond_ticket",{p_ticket:id,p_accept:a==="accept"},b);return}
  if(a==="create"){createDraft();return;
  }else if(a==="close"){
   const t=data?.tickets.find(x=>String(x.id)===String(id));
   if(!t||t.status!=="accepted"||!(t.assignee_id===uid()||isAdmin()))return;
   dialog("Ticket abschließen",'<p class="muted">'+companyMarkup(t.company_id)+' · '+esc(t.title)+'</p>'+workCategoryBadge(t.work_category)+
    '<label><span data-ticket-close-label>Lösungsbeschreibung (optional)</span><textarea name="message" maxlength="20000" rows="6" aria-describedby="tp-ticket-close-hint"></textarea></label>'+
    '<label class="tp-ticket-check"><input type="checkbox" name="save_solution" value="yes"><span>Problemlösung in der Lösungsdatenbank speichern</span></label>'+
    '<small id="tp-ticket-close-hint" data-ticket-close-hint>Das Ticket wird erledigt, ohne einen neuen Eintrag in der Lösungsdatenbank anzulegen.</small>',
    (f,btn)=>{
     const body=String(f.get("message")||"").trim(),save=f.get("save_solution")==="yes";
     if(body.length>20000){notice("Die Lösungsbeschreibung darf höchstens 20.000 Zeichen haben.");return;}
     if(save&&body.length<3){notice("Bitte mindestens drei Zeichen für die Lösung eingeben.");return;}
     call("tp_close_ticket",{p_ticket:id,p_resolution:body||null,p_save_solution:save},btn);
    });
   const form=document.querySelector("#tp-ticket-local-form"),check=form?.elements.save_solution;
   if(check){
    const submit=form.querySelector('button[type="submit"]'),message=form.elements.message,hint=form.querySelector("[data-ticket-close-hint]"),label=form.querySelector("[data-ticket-close-label]");
    const sync=()=>{message.required=check.checked;message.minLength=check.checked?3:0;label.textContent=check.checked?"Lösungsbeschreibung (Pflichtfeld)":"Lösungsbeschreibung (optional)";submit.textContent=check.checked?"Erledigen & Lösung speichern":"Nur erledigen";hint.textContent=check.checked?"Die Lösung und ihre Kategorie werden automatisch in der Lösungsdatenbank gespeichert.":"Das Ticket wird erledigt, ohne einen neuen Eintrag in der Lösungsdatenbank anzulegen.";};
    check.addEventListener("change",sync);sync();
   }
  }else if(a==="comment"){
   const t=data?.tickets.find(x=>String(x.id)===String(id));if(!t)return;
   dialog("Kommentar hinzufügen",ticketEditorMarkup("message","Kommentar",10000)+attachmentPicker,(f,btn)=>call("tp_add_ticket_comment",{p_ticket:id,p_message:f.get("message")},btn,f.getAll("attachments").filter(file=>file.name)));
  }
 }
 async function deleteComment(c,files,b){
  if(busy)return;busy=true;b.disabled=true;const u=uid();
  try{await removePaths(files.map(f=>f.path));if(uid()!==u)return;const r=await db.rpc("tp_delete_ticket_comment",{p_comment:String(c.id),p_expected:c.message});if(r.error)throw r.error;if(uid()!==u)return;notice("Kommentar gelöscht.");}
  catch(err){if(uid()===u)fail(err);}
  finally{if(uid()===u){busy=false;b.disabled=false;await read().catch(error);}}
 }
 async function showFiles(id,errors=[],retryFiles=[],commentId=null,previewPath=null){
  const u=uid(),t=data.tickets.find(x=>String(x.id)===String(id));if(!t||!u)return;
  const bucket=db.storage.from("tp-ticket-attachments");
  const files=ticketFiles(id,commentId),c=commentId==null?null:data.events.find(e=>String(e.id)===String(commentId)&&!e.deleted_at);
  if(commentId!=null&&!c)return;
  if(uid()!==u||!root()||hasOpenDialog())return;
  const d=document.getElementById("tp-ticket-dialog");if(!d)return;d.classList.remove("tp-ticket-dialog-wide");d.oncancel=null;
  const can=c?(c.actor_id===u||isAdmin()):canAttach(t,u,isAdmin(),data.candidates),removable=f=>c?can:canRemoveFile(f);
  d.innerHTML='<h2>'+(c?"Kommentar-Anhänge":"Dateianhänge · Ticket #"+esc(id))+'</h2>'+ (errors.length?'<p role="alert">Nicht hochgeladen:</p><ul>'+errors.map(e=>'<li>'+esc(e)+'</li>').join("")+'</ul>':"")+(files.length?files.map((f,i)=>'<p class="tp-attachment-file"><button type="button" data-file-index="'+i+'">'+attachmentIcon(f.filename)+' '+esc(f.filename)+' · '+attachmentSize(f.bytes)+'</button>'+(isTicketImageName(f.filename)?'<button type="button" data-image-index="'+i+'">Bild ansehen</button>':'')+(removable(f)?'<button type="button" data-remove-file="'+i+'" title="Datei löschen" aria-label="Datei löschen"><svg class="tp-season-control-icon" aria-hidden="true" focusable="false" width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5h14m-12 0 1 13h8l1-13M7 5V2h6v3m-4 3v7m2-7v7"/></svg></button>':'')+'</p>').join(""):'<p>Keine Anhänge vorhanden.</p>')+(can?'<form id="tp-attachment-form">'+attachmentPicker+'<button type="submit" class="primary">Dateien hochladen</button></form>':'<p>Für diesen Bereich können keine weiteren Anhänge hochgeladen werden.</p>')+'<div data-attachment-preview hidden class="tp-attachment-preview"></div><button type="button" id="tp-ticket-cancel">Schließen</button>';
  const form=d.querySelector("form");
  trackMedia(d,form?mountTicketClipboard(form,{fail,initialFiles:retryFiles,canChange:()=>!busy&&uid()===u&&d.open}):null);
  const preview=d.querySelector("[data-attachment-preview]");let previewRequest=0;
  async function openFile(f,b,downloadOnly=false){
   const request=++previewRequest;if(b)b.disabled=true;
   try{
    const mime=attachmentTypes[f.filename.split(".").pop().toLowerCase()]||"application/octet-stream";
    const r=await bucket.download(f.path);if(r.error)throw r.error;
    if(uid()!==u||!d.open||!preview.isConnected||request!==previewRequest)return;
    if(attachmentPreview){URL.revokeObjectURL(attachmentPreview);attachmentPreview=null;}
    if(!downloadOnly&&isTicketImageName(f.filename)){
     await verifyTicketImage(r.data,mime);if(uid()!==u||!d.open||request!==previewRequest)return;
     attachmentPreview=URL.createObjectURL(new Blob([r.data],{type:mime}));const img=document.createElement("img");img.alt=f.filename;img.src=attachmentPreview;preview.replaceChildren(img);preview.hidden=false;preview.scrollIntoView?.({block:"nearest"});return;
    }
    if(!downloadOnly&&mime.startsWith("text/")&&r.data.size<=1048576){
     const text=await r.data.text();if(uid()!==u||!d.open||request!==previewRequest)return;const pre=document.createElement("pre");pre.textContent=text;preview.replaceChildren(pre);preview.hidden=false;return;
    }
    if(!downloadOnly&&mime==="application/pdf"){
     await verifyAttachmentContent(r.data,mime);if(uid()!==u||!d.open||request!==previewRequest)return;
     attachmentPreview=URL.createObjectURL(new Blob([r.data],{type:mime}));const link=document.createElement("a");link.href=attachmentPreview;link.target="_blank";link.rel="noopener noreferrer";link.textContent="PDF öffnen: "+f.filename;preview.replaceChildren(link);preview.hidden=false;link.click();return;
    }
    const url=URL.createObjectURL(new Blob([r.data],{type:"application/octet-stream"})),link=document.createElement("a");link.href=url;link.download=f.filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
   }catch(err){if(uid()===u&&d.open)fail(err);}finally{if(b)b.disabled=false;}
  }
  d.querySelectorAll("[data-image-index]").forEach(b=>b.onclick=()=>openFile(files[Number(b.dataset.imageIndex)],b));
  d.querySelectorAll("[data-file-index]").forEach(b=>b.onclick=()=>openFile(files[Number(b.dataset.fileIndex)],b));
  d.querySelectorAll("[data-remove-file]").forEach(b=>b.onclick=async()=>{
   if(busy||!confirm("Diese Datei endgültig entfernen?"))return;const f=files[Number(b.dataset.removeFile)];if(!removable(f))return;busy=true;b.disabled=true;
   try{await removePaths([f.path]);if(uid()!==u)return;clearTicketMedia();d.close();await read();await showFiles(id,[],[],commentId);notice("Datei entfernt.");}catch(err){if(uid()===u)fail(err);}finally{if(uid()===u){busy=false;b.disabled=false;}}
  });
  d.querySelector("#tp-ticket-cancel").onclick=()=>{if(!busy){clearTicketMedia();d.close();}};
  if(form)form.onsubmit=async e=>{
   e.preventDefault();e.stopPropagation();if(busy)return;
   const btn=form.querySelector('button[type="submit"]'),input=form.querySelector('input[type="file"]'),selected=[...Array.from(input.files),...(clipboardDraft?.files()||[])];
   if(!selected.length){notice("Bitte Dateien auswählen.");return;}try{validateAttachments(selected)}catch(err){fail(err);return;}
   const cancel=d.querySelector("#tp-ticket-cancel"),preventClose=e=>e.preventDefault();busy=true;btn.disabled=true;input.disabled=true;cancel.disabled=true;d.addEventListener("cancel",preventClose);
   try{const result=await uploadAttachments(bucket,id,u,selected,()=>uid()===u,uploadOptions(commentId));if(uid()!==u)return;notice(result.uploaded.length+" Datei(en) hochgeladen"+(result.failed.length?" · "+result.failed.length+" fehlgeschlagen.":"."));clearTicketMedia();d.close();await read();await showFiles(id,result.failed.map(x=>x.file.name+": "+x.error),result.failed.map(x=>x.file),commentId);}
   catch(err){if(uid()===u)fail(err);}finally{d.removeEventListener("cancel",preventClose);if(uid()===u){busy=false;btn.disabled=false;input.disabled=false;cancel.disabled=false;}}
  };
  d.showModal();
  if(previewPath){const f=files.find(f=>f.path===previewPath);if(f)void openFile(f,null);}
 }
 async function poll(){
  if(polling||busy||prefsSaving||!uid()||!root()||document.hidden||root().querySelector("dialog[open]"))return;
  if(root().contains(document.activeElement)&&document.activeElement?.matches("input,textarea,select,summary"))return;
  polling=true;try{await read(true)}catch(e){console.warn("Ticket refresh failed",e)}finally{polling=false}
 }
 setInterval(poll,15000);
 setInterval(()=>{if(!data||!root()||document.hidden)return;root().querySelectorAll("[data-timer-ticket]").forEach(b=>{b.textContent=duration(secondsFor((data.times||[]).filter(r=>r.owner_id===uid()&&String(r.ticket_id)===b.dataset.timerTicket)));});},1000);
 return {page,open,openMailDraft,reset,poll,setMenuVisible,restoreMyOnReload,hasOpenDialog,isChecklistSaving};
}
