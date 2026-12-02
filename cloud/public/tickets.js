import {memberLabel} from "./profile-avatar.js";
import {validWorkCategory,workCategory,workCategoryField,workCategoryBadge} from "./work-categories.js";
import {timerMarkup,duration,secondsFor,analyticsMarkup} from "./rhtflow-21.js";
import {ticketTextHtml,canEditTicketDescription,ticketEditorMarkup,mountTicketEditor,syncTicketEditor,setTicketCheckState,hasTicketChecklist} from "./ticket-text-editor.js";
import {applyTicketOrder,normalizeTicketOrder,ticketMenuItems} from "./menu-preferences.js";
import {defaultTicketFilters,normalizeTicketFilters,readTicketFilters,ticketSortOptions,normalizeTicketSort} from "./ticket-filter-preferences.js";
import {attachmentAccept,validateAttachments,uploadAttachments,canAttach,mountTicketClipboard,isTicketImageName,verifyTicketImage,attachmentTypes} from "./ticket-attachments.js";
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const priorities={low:"Niedrig",normal:"Normal",high:"Hoch",urgent:"Dringend"},statuses={open:"Offen",accepted:"In Bearbeitung",rejected:"Abgelehnt",closed:"Erledigt"};
const commentDate=new Intl.DateTimeFormat("de-AT",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZone:"Europe/Vienna"});
function commentTime(value){
 const stamp=value?new Date(value):null;
 if(!stamp||!Number.isFinite(stamp.getTime()))return '<span class="tp-ticket-comment-time">Zeitpunkt unbekannt</span>';
 return '<time class="tp-ticket-comment-time" datetime="'+esc(stamp.toISOString())+'">'+esc(commentDate.format(stamp))+' Uhr</time>';
}
// Comments remain fully visible in each ticket. Only non-comment activity belongs to the collapsible history.
function ticketCommentsMarkup(events,person){
 const comments=events.filter(e=>e.kind==="comment").sort((a,b)=>(Date.parse(b.created_at)||0)-(Date.parse(a.created_at)||0)||Number(b.id||0)-Number(a.id||0));
 if(!comments.length)return "";
 return '<section class="tp-ticket-comments" aria-label="Kommentare"><h4>Kommentare <span class="tp-ticket-comment-count">('+comments.length+')</span></h4><ol class="tp-ticket-comment-list">'+comments.map(e=>'<li class="tp-ticket-comment"><div class="tp-ticket-comment-header"><strong class="tp-ticket-comment-author">'+(e.actor_id?person(e.actor_id):"System")+'</strong>'+commentTime(e.created_at)+'</div><div class="tp-ticket-comment-message tp-rich-content">'+ticketTextHtml(e.message)+'</div></li>').join("")+'</ol></section>';
}
export function filterTickets(tickets,candidates,uid,tab,firm="",status="",search=""){
 const pending=new Set(candidates.filter(c=>c.user_id===uid&&c.response==="pending").map(c=>String(c.ticket_id)));
 return tickets.filter(t=>(tab==="all"||tab==="my"&&t.assignee_id===uid||tab==="open"&&t.status==="open"&&pending.has(String(t.id)))&&(!firm||String(t.company_id)===firm)&&(!status||t.status===status)&&(!search||(t.title+" "+t.description+" "+t.id).toLowerCase().includes(search.toLowerCase())));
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
export function createTicketCenter({db,userId,isAdmin,notice,fail,refreshApp,ticketOrder=()=>[],customizeOrder=()=>{}}){
 let data=null,tab="all",firm="",status="open",search="",sort="newest",busy=false,epoch=0,focusId="",polling=false,menuVisible=false,stats={days:"30",company:"",scope:"mine"};
 let preferences=new Map(),prefsReady=false,prefsSaving=false,prefsGeneration=0,restorePending=true;
 let checkSave=null,clipboardDraft=null,attachmentPreview=null,mediaGeneration=0;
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
 const company=id=>data?.companies.find(c=>String(c.id)===String(id))?.name||"Unbekannt";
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
  menuVisible=visible;
  const menu=document.getElementById("tp-ticket-subnav");
  if(menu)menu.hidden=!visible;
  document.querySelector('#nav [data-view="tickets"]')?.setAttribute("aria-expanded",String(visible));
  syncMenu();
 }
 function selectCategory(key){
  if(!ticketCategories.some(([id])=>id===key)||!root()||busy||prefsSaving||hasOpenDialog())return;
  tab=key;restoreFilters();restorePending=!prefsReady;draw();syncMenu();
 }
 document.getElementById("tp-ticket-subnav")?.addEventListener("click",e=>{
  const button=e.target.closest("[data-ticket-category]");
  if(button)selectCategory(button.dataset.ticketCategory);
 });
 function reset(){clearTicketMedia();stats={days:"30",company:"",scope:"mine"};epoch++;prefsGeneration++;preferences=new Map();prefsReady=false;prefsSaving=false;restorePending=true;focusId="";data=null;tab="all";firm="";status="open";search="";sort="newest";busy=false;checkSave=null;setMenuVisible(false)}
 async function read(background=false){
  if(hasOpenDialog()||isChecklistSaving())return;
  const u=uid(),token=++epoch;if(!u)return;const filterRevision=prefsGeneration;
  const names=["tp_tickets","tp_ticket_candidates","tp_members","tp_companies","tp_ticket_events","tp_ticket_notifications","tp_ticket_task_links","tp_ticket_time_sessions","tp_solutions"];
  const keys=["tickets","candidates","members","companies","events","notifications","taskLinks","times","publishedSolutions"];
  const results=await Promise.all(names.map(async n=>{
   const all=[];let offset=0;
   for(;;){
    let q=db.from(n).select(n==="tp_solutions"?"id,source_ticket_id,source_entry_id":"*");
    if(n==="tp_ticket_notifications")q=q.eq("recipient_id",u);
    if(n==="tp_ticket_candidates")q=q.order("ticket_id").order("user_id");
    else if(n==="tp_ticket_task_links")q=q.order("ticket_id");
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
 function page(mode="tickets"){return '<section id="tp-ticket-root" data-mode="'+(mode==="statistics"?"statistics":"tickets")+'" class="tp-ticket-center"><p>Daten werden geladen …</p></section>'}
 function error(e){if(hasOpenDialog()||isChecklistSaving()){console.warn("Ticket refresh failed while dialog open",e);return;}if(root())root().innerHTML='<div class="tp-ticket-panel"><p>Ticket-Center nicht verfügbar. Die Enterprise-Datenbank muss eingerichtet sein.</p><button type="button" id="tp-ticket-retry">Erneut laden</button></div>';document.getElementById("tp-ticket-retry")?.addEventListener("click",()=>open());fail(e)}
 function open(id=""){if(hasOpenDialog()||isChecklistSaving())return Promise.resolve();if(id){restorePending=false;focusId=String(id);tab="all";firm="";status="";search=""}syncMenu();if(data)draw();return read().catch(error)}
 function draw(){
  const el=root();if(!el||!data||hasOpenDialog()||isChecklistSaving())return;
  if(el.dataset.mode==="statistics"){
   el.innerHTML=analyticsMarkup(data,uid(),isAdmin(),stats);
   for(const [id,key] of [["tp21-period","days"],["tp21-company","company"],["tp21-scope","scope"]])el.querySelector("#"+id).onchange=e=>{stats={...stats,[key]:e.target.value};draw();};
   el.querySelector("#tp21-stat-refresh").onclick=()=>open();return;
  }
  const list=sortTickets(filterTickets(data.tickets,data.candidates,uid(),tab,firm,status,search),sort);
  const categoryLabel=ticketCategories.find(([key])=>key===tab)?.[1]||"All Tickets";
  const running=(data.times||[]).find(r=>r.owner_id===uid()&&!r.ended_at);
  const activeTicket=running&&data.tickets.find(t=>String(t.id)===String(running.ticket_id));
  const activeTimer=activeTicket?'<div class="tp-ticket-panel"><small>Aktive Zeiterfassung · #'+esc(activeTicket.id)+' · '+esc(activeTicket.title)+'</small>'+timerMarkup(activeTicket,data.times||[],uid())+'</div>':"";
  el.innerHTML='<div class="tp-ticket-panel"><div class="tp-ticket-head"><div><small>RHTFLOW · ENTERPRISE</small><h2>'+esc(categoryLabel)+'</h2></div><button type="button" class="primary" data-tp-action="create">+ Neues Ticket</button></div><div class="tp-ticket-mobile-subnav" role="group" aria-label="Ticket-Kategorien">'+normalizeTicketOrder(ticketOrder()).map(k=>[k,ticketMenuItems[k]]).map(([k,n])=>'<button type="button" class="tp-ticket-subnav-button" data-ticket-category="'+k+'" aria-pressed="'+(tab===k)+'"><span>'+n+'</span><span class="tp-ticket-subnav-count">'+count(k)+'</span></button>').join("")+'</div><div class="tp-ticket-filters"><select id="tp-ticket-firm" aria-label="Firma">'+options({"":"Alle Firmen",...Object.fromEntries(data.companies.map(c=>[c.id,c.name]))},firm)+'</select><select id="tp-ticket-status" aria-label="Status">'+options({"":"Alle Status",...statuses},status)+'</select><select id="tp-ticket-sort" aria-label="Tickets sortieren" title="Sortierung">'+options(ticketSortOptions,sort)+'</select><input id="tp-ticket-search" placeholder="Tickets suchen" maxlength="200" value="'+esc(search)+'"><button type="button" data-tp-action="customize-order">☷ Reihenfolge anpassen</button><button type="button" data-tp-action="refresh">Aktualisieren</button><button type="button" data-tp-action="save-filter" '+(!prefsReady||prefsSaving?'disabled':'')+'>Filter speichern</button><button type="button" data-tp-action="reset-filter" '+(!prefsReady||prefsSaving?'disabled':'')+'>Standardfilter</button></div><small class="tp-filter-state" role="status">'+(!prefsReady?'Gespeicherte Filter konnten noch nicht geladen werden. Bitte aktualisieren.':prefsSaving?'Filter werden gespeichert …':JSON.stringify(currentFilters())===JSON.stringify(preferences.get(tab))?'Persönlicher Filter gespeichert':preferences.has(tab)?'Filter geändert · zum Übernehmen speichern':'Noch kein persönlicher Filter gespeichert')+'</small></div>'+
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
   return '<article data-ticket-id="'+esc(t.id)+'" class="tp-ticket-panel tp-ticket-card '+esc(t.priority)+'"><div class="tp-ticket-head"><div class="tp-ticket-identity"><small class="tp-ticket-number">#'+esc(t.id)+'</small><strong class="tp-ticket-company">'+esc(company(t.company_id))+'</strong></div><span class="tp-ticket-head-actions">'+(edit?'<button type="button" class="tp-ticket-edit-description" data-tp-action="edit-description" data-id="'+esc(t.id)+'" title="Ticket bearbeiten" aria-label="Ticket bearbeiten">✎</button>':'')+'<span class="tp-ticket-priority">'+esc(priorities[t.priority]||t.priority)+'</span></span></div><h3>'+esc(t.title)+'</h3>'+workCategoryBadge(t.work_category)+(t.recurring_series_id?'<span class="tp-recurring-badge">↻ Wiederkehrendes Ticket · '+esc(t.recurring_occurrence||"")+'</span>':"")+'<div class="tp-ticket-description tp-rich-content">'+ticketTextHtml(t.description,edit)+'</div>'+(edit&&hasTicketChecklist(t.description)?'<small class="tp-checklist-autosave" role="status">Checkliste · automatisch gespeichert</small>':'')+timerMarkup(t,data.times||[],uid())+'<div class="tp-ticket-meta"><b>'+esc(statuses[t.status]||t.status)+'</b><span>Erstellt von: '+person(t.creator_id)+'</span><span>'+esc(date(t.created_at))+'</span>'+(t.assignee_id?'<span>Bearbeiter: '+person(t.assignee_id)+'</span>':'')+'</div>'+ticketCommentsMarkup(events,person)+'<details><summary>Zuweisungen und Verlauf</summary>'+cs.map(c=>'<p>'+person(c.user_id)+' · '+esc(({pending:"Wartet",accepted:"Angenommen",declined:"Abgelehnt",withdrawn:"Anderweitig vergeben"})[c.response]||c.response)+'</p>').join("")+history.map(e=>'<div class="tp-ticket-event"><small>'+esc(date(e.created_at))+' · '+(e.actor_id?person(e.actor_id):"System")+' · '+esc(({created:"Erstellt",accepted:"Angenommen",declined:"Abgelehnt",closed:"Abgeschlossen",ticket_edited:"Ticketdaten bearbeitet",description_edited:"Beschreibung bearbeitet",five_day_reminder:"5-Tage-Erinnerung"})[e.kind]||e.kind)+'</small><div class="tp-rich-content">'+esc(e.message)+'</div></div>').join("")+'</details>'+(t.resolution?'<div class="tp-ticket-resolution"><b>Lösung</b><p>'+esc(t.resolution)+'</p></div>':'')+'<div class="tp-ticket-actions">'+(can?'<button type="button" data-tp-action="accept" data-id="'+esc(t.id)+'">✓ Annehmen</button><button type="button" data-tp-action="decline" data-id="'+esc(t.id)+'">× Ablehnen</button>':'')+(finish?'<button type="button" data-tp-action="close" data-id="'+esc(t.id)+'">Ticket abschließen</button>':'')+(t.status==="accepted"&&t.assignee_id===uid()?'<button type="button" data-tp-action="task" data-id="'+esc(t.id)+'" '+(imported?'disabled':'')+'>'+(imported?'Als Aufgabe übernommen':'Als Aufgabe übernehmen')+'</button>':'')+(t.status==="closed"&&(t.assignee_id===uid()||isAdmin())?(published?'<span class="pill green" role="status">✓ In Lösungsdatenbank übernommen</span>':'<button type="button" data-tp-action="publish" data-id="'+esc(t.id)+'">In Lösungsdatenbank übernehmen</button>'):'')+(comment?'<button type="button" data-tp-action="comment" data-id="'+esc(t.id)+'">Kommentar hinzufügen</button>':'')+((t.status!=="closed"&&(t.creator_id===uid()||t.assignee_id===uid()||isAdmin()))?'<button type="button" data-tp-action="reassign" data-id="'+esc(t.id)+'">Weiterleiten</button>':'')+(t.recurring_series_id&&t.creator_id===uid()?'<button type="button" data-tp-action="stop-recurring" data-id="'+esc(t.id)+'">Wiederholung beenden</button>':"")+'<button type="button" data-tp-action="files" data-id="'+esc(t.id)+'">📎 Anhänge</button>'+'</div></article>';
  }).join("")||'<p class="tp-ticket-panel">Keine Tickets in dieser Ansicht.</p>')+'</div><dialog id="tp-ticket-dialog" class="tp-ticket-dialog"></dialog>';
  if(focusId){const match=[...el.querySelectorAll("[data-ticket-id]")].find(x=>x.dataset.ticketId===focusId);if(match){match.scrollIntoView({block:"center"});focusId=""}}
  el.querySelectorAll("[data-ticket-category]").forEach(b=>b.onclick=()=>selectCategory(b.dataset.ticketCategory));
  syncMenu();
  el.querySelector("#tp-ticket-firm").onchange=e=>{firm=e.target.value;draw()};
  el.querySelector("#tp-ticket-status").onchange=e=>{status=e.target.value;draw()};
  el.querySelector("#tp-ticket-sort").onchange=e=>{sort=normalizeTicketSort(e.target.value);draw();root()?.querySelector("#tp-ticket-sort")?.focus({preventScroll:true});};
  el.querySelector("#tp-ticket-search").oninput=e=>{search=e.target.value;const p=e.target.selectionStart;draw();const input=root()?.querySelector("#tp-ticket-search");input?.focus();input?.setSelectionRange(p,p)};
  el.querySelectorAll("[data-tp-action]").forEach(b=>b.onclick=()=>action(b.dataset.tpAction,b.dataset.id,b));
  el.querySelectorAll(".tp-ticket-description input[data-check-line]").forEach(input=>input.onchange=()=>saveChecklist(input));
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
  const controls=[...root()?.querySelectorAll(".tp-ticket-description input[data-check-line]:not(:disabled)")||[]];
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
 async function call(fn,args,button,files=[]){
  if(busy)return;
  try{validateAttachments(files)}catch(e){fail(e);return}
  busy=true;const u=uid(),d=document.getElementById("tp-ticket-dialog"),cancel=d?.querySelector("#tp-ticket-cancel");if(button)button.disabled=true;if(cancel)cancel.disabled=true;
  try{const r=await db.rpc(fn,args);if(r.error)throw r.error;if(uid()!==u)return;
   let result={uploaded:[],failed:[]};
   if(files.length){
    try{result=await uploadAttachments(db.storage.from("tp-ticket-attachments"),args.p_ticket,u,files,()=>uid()===u);}
    catch(err){result.failed=files.map(file=>({file,error:err?.message||String(err)}));}
   }
   if(uid()!==u)return;
   clearTicketMedia();d?.close();
   if(files.length)notice(result.failed.length?"Tickettext gespeichert. Nicht hochgeladene Anhänge können erneut versucht werden.":result.uploaded.length+" Anhang/Anhänge gespeichert.");
   else notice(fn==="tp_publish_ticket_solution"?(r.data?.created===false?"Lösung ist bereits in der Lösungsdatenbank vorhanden.":"Lösung in der Lösungsdatenbank gespeichert."):fn==="tp_close_ticket"?(r.data?.solution_saved?"Ticket erledigt – Lösung in der Lösungsdatenbank gespeichert.":"Ticket erledigt. Ohne neuen Lösungseintrag."):"Ticket aktualisiert.");if(["tp_import_ticket_task","tp_close_ticket","tp_publish_ticket_solution","tp_reassign_ticket"].includes(fn)&&refreshApp){await refreshApp();if(uid()===u&&root())await read()}else await read();
   if(result.failed.length&&uid()===u&&root())await showFiles(args.p_ticket,result.failed.map(x=>x.file.name+": "+x.error),result.failed.map(x=>x.file));
  }
  catch(e){if(uid()===u){fail(e);if(fn==="tp_respond_ticket")await read().catch(error)}}
  finally{if(uid()===u){busy=false;if(button)button.disabled=false;if(cancel)cancel.disabled=false}}
 }
 function dialog(title,body,submit){
  const d=document.getElementById("tp-ticket-dialog");if(!d||d.open||busy)return;
  d.innerHTML='<form id="tp-ticket-local-form"><h2>'+esc(title)+'</h2>'+body+'<div class="tp-ticket-actions"><button type="button" id="tp-ticket-cancel">Abbrechen</button><button type="submit" class="primary">Speichern</button></div></form>';
  d.classList.toggle("tp-ticket-dialog-wide",!!d.querySelector("[data-ticket-editor]"));
  // Escape must not silently discard a form; the explicit Cancel button remains available.
  d.oncancel=e=>e.preventDefault();
  d.querySelector("#tp-ticket-cancel").onclick=()=>{if(!busy){clearTicketMedia();d.close();}};
  const form=d.querySelector("form"),u=uid();
  trackMedia(d,form.querySelector('[name="attachments"]')?mountTicketClipboard(form,{fail,canChange:()=>!busy&&uid()===u&&d.open}):null);
  form.onsubmit=e=>{e.preventDefault();e.stopPropagation();if(busy)return;if(clipboardDraft?.pending){notice("Die Bilder werden noch geprüft.");return;}if(![...form.querySelectorAll("[data-ticket-editor]")].every(syncTicketEditor))return;const values=new FormData(form);for(const file of clipboardDraft?.files()||[])values.append("attachments",file,file.name);submit(values,form.querySelector('[type="submit"]'))};
  d.querySelectorAll("[data-ticket-editor]").forEach(mountTicketEditor);
  const recurring=d.querySelector("[name=recurring]"),cycle=d.querySelector("[name=cycle]"),cycleField=d.querySelector("[data-recurring-cycle]"),staff=d.querySelector("[data-recurring-staff]");
  if(recurring&&cycle&&cycleField&&staff){const sync=()=>{cycleField.hidden=!recurring.checked;cycle.disabled=!recurring.checked;staff.hidden=recurring.checked;staff.disabled=recurring.checked;};recurring.addEventListener("change",sync);sync();}
  d.showModal();
 }
 const attachmentPicker='<label>Dateien anhängen (optional)<input name="attachments" type="file" multiple accept="'+attachmentAccept+'"><small>PDF, Bilder, Word, Excel, PowerPoint, CSV und Text · maximal 10 MB pro Datei</small></label>';
 async function createWithAttachments(f,btn){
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
   const r=recurring?await db.rpc("tp_create_recurring_ticket",{...args,p_cycle:cycle}):await db.rpc("tp_create_ticket",{...args,p_users:users});
   if(r.error)throw r.error;
   createdId=r.data;
   if(uid()!==u)return;
   if(createdId===null||createdId===undefined)throw new Error("Ticket-ID fehlt.");
   let result={uploaded:[],failed:[]};
   if(files.length){
    try{result=await uploadAttachments(db.storage.from("tp-ticket-attachments"),createdId,u,files,()=>uid()===u);}
    catch(err){result.failed=files.map(file=>({file,error:err?.message||String(err)}));}
   }
   if(uid()!==u)return;
   clearTicketMedia();d?.close();
   if(recurring){tab="my";firm="";status="accepted";search="";restorePending=false;focusId=String(createdId);}
   notice(result.failed.length?"Ticket #"+createdId+" erstellt. "+result.failed.length+" Anhang/Anhänge fehlgeschlagen. Bitte im Ticket erneut hinzufügen.":"Ticket erstellt"+(files.length?" · "+result.uploaded.length+" Anhänge gespeichert.":"."));
   await read();
   if(result.failed.length&&uid()===u&&root())await showFiles(createdId,result.failed.map(x=>x.file.name+": "+x.error),result.failed.map(x=>x.file));
  }catch(e){
   if(uid()===u){
    if(createdId!==null){clearTicketMedia();d?.close();notice("Ticket #"+createdId+" wurde erstellt. Anhänge bitte im Ticket prüfen.");}
    else fail(e);
   }
  }finally{d?.removeEventListener("cancel",preventClose);if(uid()===u){busy=false;btn.disabled=false;if(cancel)cancel.disabled=false;}}
 }
 function action(a,id,b){
  if(hasOpenDialog()||busy)return;
  if(a==="edit-description"){
   const t=data?.tickets.find(x=>String(x.id)===String(id));if(!canEditTicketDescription(t,uid(),isAdmin(),data?.candidates||[]))return;
   const expected=editExpected(t);
   const fields='<div class="tp-ticket-form-meta"><label>Titel<input name="title" required maxlength="200" value="'+esc(t.title)+'"></label><label>Firma<select name="company" required>'+options(Object.fromEntries(data.companies.map(c=>[c.id,c.name])),t.company_id)+'</select></label><label>Priorität<select name="priority" required>'+options(priorities,t.priority)+'</select></label>'+workCategoryField(workCategory(t.work_category))+'</div>';
   dialog("Ticket bearbeiten · #"+id,fields+ticketEditorMarkup("description","Problembeschreibung",20000,t.description)+(t.recurring_series_id?'<small>Änderungen gelten nur für dieses Ticket, nicht für die Wiederholungsserie.</small>':"")+(canAttach(t,uid(),isAdmin(),data.candidates)?attachmentPicker:""),(f,btn)=>call("tp_edit_ticket",{p_ticket:id,p_title:f.get("title"),p_company:f.get("company"),p_priority:f.get("priority"),p_description:f.get("description"),p_expected:expected,p_work_category:f.get("work_category")},btn,f.getAll("attachments").filter(file=>file.name)));return;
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
    '<p class="muted">'+esc(company(t.company_id))+' · '+esc(t.title)+'</p>'+workCategoryBadge(t.work_category)+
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
  if(a==="create"){
   if(!data.companies.length||!data.members.some(m=>m.active)){notice("Zuerst müssen Firmen und Mitarbeiter eingerichtet werden.");return}
   dialog("Neues Ticket",'<div class="tp-ticket-form-meta"><label>Titel<input name="title" required maxlength="200"></label><label>Firma<select name="company" required>'+options(Object.fromEntries(data.companies.map(c=>[c.id,c.name])),"")+'</select></label><label>Priorität<select name="priority">'+options(priorities,"normal")+'</select></label>'+workCategoryField()+'</div>'+ticketEditorMarkup("description","Problembeschreibung")+'<label class="tp-ticket-check"><input type="checkbox" name="recurring" value="yes"> Wiederkehrendes Ticket</label><div data-recurring-cycle hidden><label>Wiederholungszyklus<select name="cycle" disabled required><option value="daily">Täglich</option><option value="weekly">Wöchentlich</option><option value="monthly" selected>Monatlich</option><option value="quarterly">Quartalsweise</option><option value="yearly">Jährlich</option></select></label><small>Das erste Ticket wird sofort erstellt. Alle weiteren erscheinen automatisch unter My Tickets des Erstellers.</small></div><fieldset data-recurring-staff><legend>Zuständige Mitarbeiter</legend>'+memberOptions()+'</fieldset>'+attachmentPicker,createWithAttachments);
  }else if(a==="close"){
   const t=data?.tickets.find(x=>String(x.id)===String(id));
   if(!t||t.status!=="accepted"||!(t.assignee_id===uid()||isAdmin()))return;
   dialog("Ticket abschließen",'<p class="muted">'+esc(company(t.company_id))+' · '+esc(t.title)+'</p>'+workCategoryBadge(t.work_category)+
    '<label>Lösungsbeschreibung *<textarea name="message" required maxlength="20000" rows="6"></textarea></label>'+
    '<label class="tp-ticket-check"><input type="checkbox" name="save_solution" value="yes"><span>Problemlösung in der Lösungsdatenbank speichern</span></label>'+
    '<small data-ticket-close-hint>Das Ticket wird erledigt, ohne einen neuen Eintrag in der Lösungsdatenbank anzulegen.</small>',
    (f,btn)=>{
     const body=String(f.get("message")||"").trim(),save=f.get("save_solution")==="yes";
     if(!body||body.length>20000){notice("Bitte eine gültige Lösungsbeschreibung eingeben.");return;}
     if(save&&body.length<3){notice("Bitte mindestens drei Zeichen für die Lösung eingeben.");return;}
     call("tp_close_ticket",{p_ticket:id,p_resolution:body,p_save_solution:save},btn);
    });
   const form=document.querySelector("#tp-ticket-local-form"),check=form?.elements.save_solution;
   if(check){
    const submit=form.querySelector('button[type="submit"]'),message=form.elements.message,hint=form.querySelector("[data-ticket-close-hint]");
    const sync=()=>{message.minLength=check.checked?3:1;submit.textContent=check.checked?"Erledigen & Lösung speichern":"Nur erledigen";hint.textContent=check.checked?"Die Lösung und ihre Kategorie werden automatisch in der Lösungsdatenbank gespeichert.":"Das Ticket wird erledigt, ohne einen neuen Eintrag in der Lösungsdatenbank anzulegen.";};
    check.addEventListener("change",sync);sync();
   }
  }else if(a==="comment"){
   const t=data?.tickets.find(x=>String(x.id)===String(id));if(!t)return;
   dialog("Kommentar hinzufügen",ticketEditorMarkup("message","Kommentar",10000)+(canAttach(t,uid(),isAdmin(),data.candidates)?attachmentPicker:""),(f,btn)=>call("tp_ticket_comment",{p_ticket:id,p_message:f.get("message")},btn,f.getAll("attachments").filter(file=>file.name)));
  }
 }
 async function showFiles(id,errors=[],retryFiles=[]){
  const u=uid(),t=data.tickets.find(x=>String(x.id)===String(id));if(!t||!u)return;
  const bucket=db.storage.from("tp-ticket-attachments");
  const listAll=async path=>{const rows=[];for(let offset=0;;offset+=100){const r=await bucket.list(path,{limit:100,offset,sortBy:{column:"name",order:"asc"}});if(r.error)throw r.error;rows.push(...(r.data||[]));if((r.data||[]).length<100)return rows;}};
  const files=[];
  try{const dirs=await listAll(String(id));
   for(const dir of dirs){if(dir.id)continue;const path=id+"/"+dir.name;for(const f of await listAll(path))if(f.id)files.push({path:path+"/"+f.name,name:f.name.slice(37)})}
  }catch(err){if(!retryFiles.length)throw err;errors=[...errors,"Dateiliste konnte nicht geladen werden: "+(err?.message||String(err))];}
  if(uid()!==u||!root()||hasOpenDialog())return;
  const d=document.getElementById("tp-ticket-dialog");if(!d)return;d.classList.remove("tp-ticket-dialog-wide");d.oncancel=null;
  const can=canAttach(t,u,isAdmin(),data.candidates);
  d.innerHTML='<h2>Dateianhänge · Ticket #'+esc(id)+'</h2>'+ (errors.length?'<p role="alert">Nicht hochgeladen:</p><ul>'+errors.map(e=>'<li>'+esc(e)+'</li>').join("")+'</ul>':"") + (files.length?files.map((f,i)=>'<p class="tp-attachment-file"><button type="button" data-file-index="'+i+'">↓ '+esc(f.name)+'</button>'+(isTicketImageName(f.name)?'<button type="button" data-image-index="'+i+'">Bild ansehen</button>':"")+'</p>').join(""):'<p>Keine Anhänge vorhanden.</p>')+(can?'<form id="tp-attachment-form">'+attachmentPicker+'<button type="submit" class="primary">Dateien hochladen</button></form>':'<p>Für dieses Ticket können keine weiteren Anhänge hochgeladen werden.</p>')+'<div data-attachment-preview hidden class="tp-attachment-preview"></div><button type="button" id="tp-ticket-cancel">Schließen</button>';
  const form=d.querySelector("form");
  trackMedia(d,form&&retryFiles.length?mountTicketClipboard(form,{fail,initialFiles:retryFiles,canChange:()=>!busy&&uid()===u&&d.open}):null);
  const preview=d.querySelector("[data-attachment-preview]");
  let previewRequest=0;
  d.querySelectorAll("[data-image-index]").forEach(b=>b.onclick=async()=>{
   const request=++previewRequest;b.disabled=true;
   try{
    const f=files[Number(b.dataset.imageIndex)],mime=attachmentTypes[f.name.split(".").pop().toLowerCase()];
    const r=await bucket.download(f.path);if(r.error)throw r.error;await verifyTicketImage(r.data,mime);
    if(uid()!==u||!d.open||!preview.isConnected||request!==previewRequest)return;
    if(attachmentPreview)URL.revokeObjectURL(attachmentPreview);
    attachmentPreview=URL.createObjectURL(new Blob([r.data],{type:mime}));
    const img=document.createElement("img");img.alt=f.name;img.src=attachmentPreview;
    preview.replaceChildren(img);preview.hidden=false;preview.scrollIntoView({block:"nearest"});
   }catch(e){if(uid()===u&&d.open)fail(e)}finally{b.disabled=false}
  });
  d.querySelector("#tp-ticket-cancel").onclick=()=>{if(!busy){clearTicketMedia();d.close();}};
  d.querySelectorAll("[data-file-index]").forEach(b=>b.onclick=async()=>{try{const f=files[Number(b.dataset.fileIndex)];const r=await bucket.download(f.path);if(r.error)throw r.error;if(uid()!==u)return;const url=URL.createObjectURL(r.data),link=document.createElement("a");link.href=url;link.download=f.name;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000)}catch(e){fail(e)}});
  if(form)form.onsubmit=async e=>{
   e.preventDefault();e.stopPropagation();if(busy)return;
   const btn=form.querySelector('button[type="submit"]'),input=form.querySelector('input[type="file"]'),selected=[...Array.from(input.files),...(clipboardDraft?.files()||[])];
   if(!selected.length){notice("Bitte Dateien auswählen.");return}
   try{validateAttachments(selected)}catch(e){fail(e);return}
   const cancel=d.querySelector("#tp-ticket-cancel");const preventClose=e=>e.preventDefault();
   busy=true;btn.disabled=true;input.disabled=true;cancel.disabled=true;d.addEventListener("cancel",preventClose);
   try{
    const result=await uploadAttachments(bucket,id,u,selected,()=>uid()===u);
    if(uid()!==u)return;
    notice(result.uploaded.length+" Datei(en) hochgeladen"+(result.failed.length?" · "+result.failed.length+" fehlgeschlagen.":"."));
    clearTicketMedia();d.close();await showFiles(id,result.failed.map(x=>x.file.name+": "+x.error),result.failed.map(x=>x.file));
   }catch(e){if(uid()===u)fail(e)}
   finally{d.removeEventListener("cancel",preventClose);if(uid()===u){busy=false;btn.disabled=false;input.disabled=false;cancel.disabled=false;}}
  };
  d.showModal();
 }
 async function poll(){
  if(polling||busy||prefsSaving||!uid()||!root()||document.hidden||root().querySelector("dialog[open]"))return;
  if(root().contains(document.activeElement)&&document.activeElement?.matches("input,textarea,select,summary"))return;
  polling=true;try{await read(true)}catch(e){console.warn("Ticket refresh failed",e)}finally{polling=false}
 }
 setInterval(poll,15000);
 setInterval(()=>{if(!data||!root()||document.hidden)return;root().querySelectorAll("[data-timer-ticket]").forEach(b=>{b.textContent=duration(secondsFor((data.times||[]).filter(r=>r.owner_id===uid()&&String(r.ticket_id)===b.dataset.timerTicket)));});},1000);
 return {page,open,reset,poll,setMenuVisible,hasOpenDialog,isChecklistSaving};
}
