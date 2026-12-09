export const menuItems=Object.freeze({dashboard:"Übersicht",career:"Karriere",tickets:"Tickets",mailinbox:"E-Mail-Eingang",sla:"SLA",statistics:"Statistikcenter",inventory:"Inventar",tasks:"Aufgaben",notes:"Notizen",solutions:"Lösungen",projects:"Projekte",documents:"Word-Dokumente",companies:"Firmen",devices:"IT-Geräteverwaltung",admin:"Benutzerverwaltung",settings:"Einstellungen"});
export const memberMenu=Object.freeze(['tickets','dashboard','tasks','notes','solutions','projects','companies','sla','devices','career','inventory']);
const defaults=[...memberMenu,...Object.keys(menuItems).filter(k=>!memberMenu.includes(k))];
export const ticketMenuItems=Object.freeze({all:"All Tickets",open:"Open Tickets",my:"My Tickets"});
export function normalizeTicketOrder(value){
 return [...new Set([...(Array.isArray(value)?value:[]).filter(k=>typeof k==="string"&&Object.hasOwn(ticketMenuItems,k)),...Object.keys(ticketMenuItems)])];
}
export function applyTicketOrder(document,order){
 for(const root of document.querySelectorAll("#tp-ticket-subnav,.tp-ticket-mobile-subnav")){
  const buttons=new Map([...root.querySelectorAll(":scope > [data-ticket-category]")].map(b=>[b.dataset.ticketCategory,b]));
  for(const key of normalizeTicketOrder(order)){const b=buttons.get(key);if(b)root.append(b);}
 }
}
const clean=a=>[...new Set((Array.isArray(a)?a:[]).filter(k=>typeof k==="string"&&Object.hasOwn(menuItems,k)))];
export function normalizeMenu(value={}){
 const order=clean(value?.menu_order);
 // Put a newly enabled Inbox beside Tickets without changing a saved Inbox position.
 if(!order.includes("mailinbox")){const tickets=order.indexOf("tickets");if(tickets>=0)order.splice(tickets+1,0,"mailinbox");else order.push(...(order.length?[]:["tickets"]),"mailinbox");}
 return {menu_order:[...new Set([...order,...defaults])],hidden_items:clean(value?.hidden_items),ticket_order:normalizeTicketOrder(value?.ticket_order)};
}
export function allowedMenu(key,isAdmin){
 if(key==="mailinbox"){
  const cfg=globalThis.TRUMMPLANER_CONFIG;
  return cfg?.staging===true
   ?cfg.supabaseUrl==="https://cpycfxolqpidfjbhhsmr.supabase.co"
   :cfg?.supabaseUrl==="https://ilmwoapvcluoravpsrjv.supabase.co";
 }
 return Object.hasOwn(menuItems,key)&&(isAdmin===true||memberMenu.includes(key));
}
// Hiding affects the user’s menu only, never the permissions of their role.
export function visibleMenu(value,isAdmin){const p=normalizeMenu(value),hidden=new Set(p.hidden_items);return p.menu_order.filter(k=>allowedMenu(k,isAdmin)&&!hidden.has(k));}
export function moveMenu(value,key,direction,isAdmin){
 const p=normalizeMenu(value),allowed=p.menu_order.filter(k=>allowedMenu(k,isAdmin)),i=allowed.indexOf(key),j=i+direction;
 if(i<0||j<0||j>=allowed.length||![-1,1].includes(direction))return p;
 const a=p.menu_order.indexOf(key),b=p.menu_order.indexOf(allowed[j]);[p.menu_order[a],p.menu_order[b]]=[p.menu_order[b],p.menu_order[a]];return p;
}
export const menuGroups=Object.freeze({space:{label:"My Space",views:["tasks","notes"]},careercenter:{label:"Karrierecenter",views:["career","inventory"]},management:{label:"Verwaltung",views:["settings","admin"]}});
const groupFor=view=>Object.keys(menuGroups).find(k=>menuGroups[k].views.includes(view));
const topKey=view=>groupFor(view)||view;
const groupViews=key=>menuGroups[key]?.views||[key];
const topLabel=key=>menuGroups[key]?.label||menuItems[key];
// Keep hidden entries in the editor and order model so they can always be restored.
export function topMenu(value,isAdmin){return [...new Set(normalizeMenu(value).menu_order.filter(k=>allowedMenu(k,isAdmin)).map(topKey))];}
function orderedGroups(p,keys){
 const remaining=[...new Set(p.menu_order.map(topKey))].filter(k=>!keys.includes(k));
 return normalizeMenu({...p,menu_order:[...keys,...remaining].flatMap(groupViews)});
}
function moveGroup(value,key,direction,isAdmin){
 const p=normalizeMenu(value),order=topMenu(p,isAdmin),i=order.indexOf(key),j=i+direction;
 if(i<0||j<0||j>=order.length||![-1,1].includes(direction))return p;
 [order[i],order[j]]=[order[j],order[i]];return orderedGroups(p,order);
}
const groupState=new WeakMap();
function groupContext(doc){if(!groupState.has(doc))groupState.set(doc,{view:null,desktop:null,mobile:null});return groupState.get(doc);}
function drawGroups(doc){
 const s=groupContext(doc),active=groupFor(s.view);
 for(const b of doc.querySelectorAll("button[data-menu-group]")){
  const key=b.dataset.menuGroup,mobile=b.closest(".bottom-nav")!==null,slot=mobile?"mobile":"desktop";
  if(b.hidden&&s[slot]===key)s[slot]=null;
  const open=!b.hidden&&s[slot]===key;
  b.setAttribute("aria-expanded",String(open));b.classList.toggle("active",!b.hidden&&active===key);
  const panel=doc.getElementById(b.getAttribute("aria-controls"));if(panel)panel.hidden=!open;
 }
 for(const b of doc.querySelectorAll("[data-group-panel] button[data-view]")){
  const selected=!b.hidden&&b.dataset.view===s.view;b.classList.toggle("active",selected);b.setAttribute("aria-pressed",String(selected));
 }
}
export function resetMenuGroups(doc){groupState.delete(doc);drawGroups(doc);}
export function bindMenuGroups(doc){
 for(const b of doc.querySelectorAll("button[data-menu-group]")){
  b.addEventListener("click",()=>{const s=groupContext(doc),slot=b.closest(".bottom-nav")?"mobile":"desktop",key=b.dataset.menuGroup;if(b.hidden||!Object.hasOwn(menuGroups,key))return;s[slot]=s[slot]===key?null:key;drawGroups(doc);});
 }
 const close=()=>{const s=groupContext(doc);if(s.mobile!==null){s.mobile=null;drawGroups(doc);}};
 doc.addEventListener("click",e=>{if(!e.target.closest?.("[data-menu-group],#tp-mobile-menu-groups"))close();});
 for(const b of doc.querySelectorAll("#tp-mobile-menu-groups button[data-view]"))b.addEventListener("click",close);
 doc.addEventListener("keydown",e=>{if(e.key!=="Escape")return;const s=groupContext(doc);if(s.mobile){const key=s.mobile;close();doc.querySelector('.bottom-nav [data-menu-group="'+key+'"]')?.focus();}});
}
export function applyMenu(document,value,isAdmin,activeView){
 const p=normalizeMenu(value),s=groupContext(document),visible=new Set(visibleMenu(p,isAdmin));applyTicketOrder(document,p.ticket_order);
 // The desktop recovery control is in .side-bottom, not inside #nav.
 for(const adjust of document.querySelectorAll("[data-menu-customize]"))adjust.hidden=false;
 if(s.view!==activeView){s.view=activeView;s.desktop=groupFor(activeView)||null;s.mobile=null;}
 for(const root of document.querySelectorAll("#nav,.bottom-nav")){
  const buttons=new Map([...root.querySelectorAll(":scope > button[data-view]")].map(b=>[b.dataset.view,b]));
  const groups=new Map([...root.querySelectorAll(":scope > button[data-menu-group]")].map(b=>[b.dataset.menuGroup,b]));
  const adjust=root.querySelector(":scope > [data-menu-customize]"),submenu=root.querySelector("#tp-ticket-subnav");
  for(const key of [...new Set(p.menu_order.map(topKey))]){
   const g=groups.get(key);
   if(g){g.hidden=!groupViews(key).some(v=>visible.has(v));root.insertBefore(g,adjust||null);const panel=document.getElementById(g.getAttribute("aria-controls"));if(panel&&panel.parentElement===root)root.insertBefore(panel,adjust||null);continue;}
   const b=buttons.get(key);if(!b)continue;b.hidden=!visible.has(key);root.insertBefore(b,adjust||null);
   if(key==="tickets"&&submenu){root.insertBefore(submenu,adjust||null);submenu.hidden=b.hidden||activeView!=="tickets";b.setAttribute("aria-expanded",String(!submenu.hidden));}
  }
 }
 for(const b of document.querySelectorAll("[data-group-panel] button[data-view]"))b.hidden=!visible.has(b.dataset.view);
 drawGroups(document);
}
export function createMenuEditor({document,db,userId,isAdmin,onSaved,onError}){
 const dialog=document.getElementById("tp-menu-dialog"),rows=document.getElementById("tp-menu-rows"),message=document.getElementById("tp-menu-message"),save=document.getElementById("tp-menu-save");
 const ticketRows=document.getElementById("tp-menu-ticket-rows"),mainSection=document.getElementById("tp-menu-main-section");
 let draft=normalizeMenu(),owner=null,busy=false,epoch=0,ticketOnly=false;
 function draw(){
  rows.replaceChildren();
  const admin=isAdmin()===true,allowed=topMenu(draft,admin),hidden=new Set(draft.hidden_items);
  const help=document.getElementById("tp-menu-help");if(help)help.textContent="Sortiere dein Menü per Pfeiltasten oder Drag & Drop. Entferne Häkchen, um erlaubte Menüpunkte auszublenden. Über „Menü anpassen“ kannst du sie jederzeit wieder einblenden. Die Auswahl gilt auf allen Geräten.";
  function toggle(keys,show,selector){if(busy||!owner||owner!==userId())return;const next=new Set(draft.hidden_items);for(const k of keys){if(!allowedMenu(k,isAdmin()))continue;if(show)next.delete(k);else next.add(k);}draft.hidden_items=[...next];draw();rows.querySelector(selector)?.focus();}
  for(const [i,key] of allowed.entries()){
   const row=document.createElement("div");row.className="tp-menu-row";row.dataset.menuKey=key;
   const label=document.createElement("span");label.textContent=topLabel(key);
   const views=groupViews(key).filter(v=>allowedMenu(v,admin)),count=views.filter(v=>!hidden.has(v)).length;
   const checkLabel=document.createElement("label"),check=document.createElement("input");check.type="checkbox";check.checked=count===views.length;check.indeterminate=count>0&&count<views.length;check.disabled=busy;check.dataset.menuVisibility=key;check.setAttribute("aria-label",topLabel(key)+" anzeigen");
   check.onchange=()=>toggle(views,check.checked,'[data-menu-visibility="'+key+'"]');
   checkLabel.append(check,document.createTextNode(check.indeterminate?"Teilweise":"Anzeigen"));
   row.classList.toggle("tp-menu-row-hidden",count===0);
   const controls=document.createElement("div");controls.className="tp-menu-move";
   for(const [dir,symbol,word] of [[-1,"↑","nach oben"],[1,"↓","nach unten"]]){
    const b=document.createElement("button");b.type="button";b.textContent=symbol;b.setAttribute("aria-label",topLabel(key)+" "+word);b.disabled=busy||(dir===-1?i===0:i===allowed.length-1);
    b.onclick=()=>{draft=moveGroup(draft,key,dir,isAdmin());draw();rows.querySelector('[data-menu-key="'+key+'"] button[aria-label="'+topLabel(key)+' '+word+'"]')?.focus();};controls.append(b);
   }
   row.draggable=!busy;
   row.ondragstart=e=>{e.dataTransfer.setData("text/plain",key);e.dataTransfer.effectAllowed="move";};
   row.ondragover=e=>{if(!busy)e.preventDefault();};
   row.ondrop=e=>{e.preventDefault();if(busy)return;const from=e.dataTransfer.getData("text/plain");const visible=topMenu(draft,isAdmin());if(from===key||!visible.includes(from))return;const order=visible.filter(k=>k!==from);const rect=row.getBoundingClientRect();order.splice(order.indexOf(key)+(e.clientY>rect.top+rect.height/2?1:0),0,from);draft=orderedGroups(draft,order);draw();};
   row.append(label,checkLabel,controls);
   if(menuGroups[key]){
    const children=document.createElement("div");children.className="tp-menu-children";
    for(const view of views){
     const child=document.createElement("label"),input=document.createElement("input");
     input.type="checkbox";input.checked=!hidden.has(view);input.disabled=busy;input.dataset.menuChild=view;input.setAttribute("aria-label",menuItems[view]+" anzeigen");
     input.onchange=()=>toggle([view],input.checked,'[data-menu-child="'+view+'"]');
     child.append(input,document.createTextNode(menuItems[view]));children.append(child);
    }
    row.append(children);
   }
   rows.append(row);
  }
  ticketRows.replaceChildren();
  for(const [i,key] of draft.ticket_order.entries()){
   const row=document.createElement("div");row.className="tp-menu-row tp-menu-ticket-row";row.dataset.ticketMenuKey=key;
   const label=document.createElement("span");label.textContent=ticketMenuItems[key];
   const controls=document.createElement("div");controls.className="tp-menu-move";
   for(const [dir,symbol,word] of [[-1,"↑","nach oben"],[1,"↓","nach unten"]]){
    const b=document.createElement("button");b.type="button";b.textContent=symbol;b.setAttribute("aria-label",ticketMenuItems[key]+" "+word);b.disabled=busy||i+dir<0||i+dir>=draft.ticket_order.length;
    b.onclick=()=>{if(b.disabled)return;[draft.ticket_order[i],draft.ticket_order[i+dir]]=[draft.ticket_order[i+dir],draft.ticket_order[i]];draw();ticketRows.querySelector('[data-ticket-menu-key="'+key+'"] button[aria-label="'+ticketMenuItems[key]+' '+word+'"]')?.focus();};controls.append(b);
   }
   row.draggable=!busy;row.ondragstart=e=>{e.dataTransfer.setData("text/plain",key);e.dataTransfer.effectAllowed="move";};
   row.ondragover=e=>{if(!busy)e.preventDefault();};
   row.ondrop=e=>{e.preventDefault();const from=e.dataTransfer.getData("text/plain");if(busy||from===key||!Object.hasOwn(ticketMenuItems,from))return;const order=draft.ticket_order.filter(k=>k!==from);const rect=row.getBoundingClientRect();order.splice(order.indexOf(key)+(e.clientY>rect.top+rect.height/2?1:0),0,from);draft.ticket_order=order;draw();};
   row.append(label,controls);ticketRows.append(row);
  }
  save.disabled=busy;document.getElementById("tp-menu-reset").disabled=busy;document.getElementById("tp-menu-cancel").disabled=busy;
 }
 function open(p,onlyTickets=false){if(!userId()||busy)return;owner=userId();epoch++;ticketOnly=onlyTickets;mainSection.hidden=ticketOnly;document.getElementById("tp-menu-heading").textContent=ticketOnly?"Ticket-Reihenfolge anpassen":"Mein Menü anpassen";draft=normalizeMenu(p);message.textContent="";draw();if(!dialog.open)dialog.showModal();}
 function reset(){epoch++;owner=null;busy=false;if(dialog.open)dialog.close();rows.replaceChildren();ticketRows.replaceChildren();message.textContent="";}
 document.getElementById("tp-menu-reset").onclick=()=>{if(!busy){if(ticketOnly)draft.ticket_order=normalizeTicketOrder();else draft=normalizeMenu();draw();}};
 document.getElementById("tp-menu-cancel").onclick=()=>{if(!busy)dialog.close();};
 dialog.addEventListener("cancel",e=>{if(busy)e.preventDefault();});
 document.getElementById("tp-menu-form").onsubmit=async e=>{
  e.preventDefault();if(busy||!owner||owner!==userId())return;
  const uid=owner,gen=epoch,p=normalizeMenu(draft);busy=true;message.textContent="Wird gespeichert …";draw();
  try{
   const {data,error}=await db.from("tp_menu_preferences").upsert({owner_id:uid,...p},{onConflict:"owner_id"}).select("menu_order,hidden_items,ticket_order").single();
   if(error||!data)throw error||new Error("Speicherung nicht bestätigt");
   if(gen!==epoch||uid!==userId())return;
   dialog.close();onSaved(normalizeMenu(data));
  }catch(e){if(gen===epoch&&uid===userId()){message.textContent="Menü konnte nicht gespeichert werden. Bitte erneut versuchen.";onError(e);}}
  finally{if(gen===epoch&&uid===userId()){busy=false;draw();}}
 };
 return {open,reset,isOpen:()=>dialog.open};
}
