import {callingCardMarkup,equippedRewards,profileFrameLevel,applyFrameArt} from "./bp-inventory.js";
import {validAvatar} from "./profile-avatar.js";
import {playerRank} from "./game-progression.js";
import {rewardArtwork} from "./bp-art.js";
const demoId="00000000-0000-4000-8000-000000000042";
const escape=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const initials=name=>String(name||"?").trim().split(/\s+/).slice(0,2).map(s=>Array.from(s)[0]||"").join("").toLocaleUpperCase("de-AT")||"?";
export function normalizeCardDirectory(rows,staging=false){
 const map=new Map();
 for(const r of Array.isArray(rows)?rows:[]){
  if(!r||typeof r.user_id!=="string"||!r.user_id||typeof r.display_name!=="string")continue;
  const demo=r.demo===true||r.user_id===demoId;
  if(demo&&(!staging||r.user_id!==demoId||r.demo!==true))continue;
  const active=equippedRewards((Array.isArray(r.cosmetics)?r.cosmetics:[]).filter(x=>x?.owner_id===r.user_id&&x.equipped===true&&typeof x.name==="string"&&typeof x.glyph==="string"));
  map.set(r.user_id,{id:r.user_id,name:r.display_name.slice(0,160),rank:playerRank(r.rank),active,demo});
 }
 return map;
}
const rankLabel=p=>p.title+" · Level "+p.level;
const equippedName=(r,empty)=>r?.name||empty;
export function createCardViewer({document,db,userId,staging=false,editAvatar=()=>{},getOwn=()=>null}){
 const dialog=document.getElementById("tp-card-dialog"),body=document.getElementById("tp-card-dialog-body"),tabs=document.getElementById("tp-card-dialog-tabs");
 const close=document.getElementById("tp-card-close");
 let people=new Map(),mode="own",selected=null,uid=null,epoch=0,avatarCache=new Map(),loading=false,error=false,search="";
 function current(e,u){return epoch===e&&uid===u&&userId()===u&&dialog.open;}
 function paintAvatar(node,p,src){
  node.replaceChildren();
  if(p.demo)src="./icons/profile-card-demo.svg";
  if(src){const img=document.createElement("img");img.src=src;img.alt="Profilbild von "+p.name;img.onerror=()=>{if(node.contains(img))node.textContent=initials(p.name)};node.append(img);}
  else node.textContent=initials(p.name);
 }
 async function loadAvatar(p,node){
  if(p.demo){paintAvatar(node,p,null);return;}
  if(avatarCache.has(p.id)){paintAvatar(node,p,avatarCache.get(p.id));return;}
  const e=epoch,u=uid;
  try{const {data,error}=await db.from("tp_profile_avatars").select("avatar").eq("owner_id",p.id).maybeSingle();if(!current(e,u)||error)return;const value=validAvatar(data?.avatar);avatarCache.set(p.id,value);if(node.isConnected)paintAvatar(node,p,value);}
  catch{/* Initials remain as safe fallback. */}
 }
 function detail(p){
  const active=p.active;
  body.innerHTML='<div class="tp-card-view-heading"><div><small>'+(p.demo?'TEST · SIMULIERTER MITARBEITER':p.id===uid?'DEIN PROFIL':'MITARBEITERPROFIL')+'</small><h3>'+escape(p.name)+'</h3></div>'+(mode==="colleagues"?'<button type="button" class="subtle" data-card-action="list">‹ Alle Mitarbeiter</button>':'')+'</div><div class="tp-card-full-art">'+callingCardMarkup(p.name,active)+'</div><div class="tp-card-equipment"><div><small>Visitenkarte</small><strong>'+escape(equippedName(active.banner,"Standard"))+'</strong></div><div><small>Titel</small><strong>'+escape(equippedName(active.title,"Kein Titel ausgerüstet"))+'</strong></div><div><small>Profilbildrahmen</small><strong>'+escape(equippedName(active.frame,"Standardrahmen"))+'</strong></div><div><small>Karriere</small><strong>'+escape(rankLabel(p.rank))+'</strong></div><div><small>Ausgestellte Trophäe</small><strong>'+(active.showcase?rewardArtwork(active.showcase,"tp-card-trophy-art")+escape(active.showcase.name):"Keine Trophäe ausgerüstet")+'</strong></div><div><small>Profilbild</small><strong>'+(p.demo?"Fiktives Testbild":p.id===uid?"Dein Profilbild":"Profilbild des Mitarbeiters")+'</strong></div></div>'+(p.id===uid?'<div class="tp-card-detail-actions"><button type="button" data-card-action="avatar" class="primary">Profilbild ändern</button><button type="button" data-card-action="refresh">Aktualisieren</button></div>':'');
  const card=body.querySelector(".tp-card-full-art .tp-calling-card"),text=card.querySelector(".tp-calling-text"),avatar=document.createElement("span");
  avatar.className="tp-card-large-avatar tp-profile-picture";
  avatar.setAttribute("role","img");avatar.setAttribute("aria-label","Profilbild von "+p.name);
  const frame=profileFrameLevel(active);if(frame)avatar.dataset.memberFrame=String(frame);applyFrameArt(avatar,active);
  card.prepend(avatar);const level=document.createElement("span");level.className="tp-card-level";level.textContent=rankLabel(p.rank);text.append(level);
  if(active.showcase){const trophy=document.createElement("span");trophy.className="tp-card-inline-trophy";trophy.innerHTML=rewardArtwork(active.showcase,"tp-card-trophy-art")+escape(active.showcase.name);text.append(trophy);}
  paintAvatar(avatar,p,null);void loadAvatar(p,avatar);
 }
 function list(){
  const q=search.toLocaleLowerCase("de").trim();
  const others=[...people.values()].filter(p=>p.id!==uid&&(!q||p.name.toLocaleLowerCase("de").includes(q))).sort((a,b)=>a.name.localeCompare(b.name,"de"));
  body.innerHTML='<div class="tp-card-view-heading"><div><small>TEAM · VISITENKARTEN</small><h3>Andere Mitarbeiter</h3></div><button type="button" data-card-action="refresh">Aktualisieren</button></div><label class="tp-card-search">Mitarbeiter suchen<input type="search" data-card-search placeholder="Name eingeben …" value="'+escape(search)+'"></label>'+(others.length?'<div class="tp-card-directory">'+others.map(p=>'<button type="button" class="tp-card-directory-item" data-card-select="'+escape(p.id)+'"><span class="tp-card-directory-info"><strong>'+escape(p.name)+'</strong><small>'+escape(rankLabel(p.rank))+(p.demo?' · TEST':'')+'</small></span>'+callingCardMarkup(p.name,p.active)+'<span class="tp-card-directory-open">Visitenkarte ansehen ›</span></button>').join("")+'</div>':'<p class="tp-card-empty">'+(q?"Keine passenden Mitarbeiter gefunden.":"Keine weiteren aktiven Mitarbeiter vorhanden.")+'</p>');
 }
 function render(){
  tabs.querySelectorAll("[data-card-tab]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.cardTab===mode)));
  if(loading){body.innerHTML='<p role="status">Visitenkarten werden geladen …</p>';return;}
  if(error){body.innerHTML='<p role="status">Visitenkarten konnten nicht vollständig geladen werden.</p><button type="button" data-card-action="refresh">Erneut versuchen</button>';return;}
  if(mode==="own"){
   const p=people.get(uid)||getOwn();
   if(p)detail(p);else body.innerHTML='<p>Deine Visitenkarte ist noch nicht verfügbar.</p>';
  }else if(selected&&people.has(selected)&&selected!==uid)detail(people.get(selected));else list();
 }
 async function refresh(){
  if(!uid||!dialog.open)return;
  const e=++epoch,u=uid;loading=true;error=false;avatarCache.clear();render();
  try{const {data,error:err}=await db.rpc("tp_profile_card_directory");if(!current(e,u))return;if(err||!Array.isArray(data))throw err||Error("Invalid directory");people=normalizeCardDirectory(data,staging);if(selected&&!people.has(selected))selected=null;}
  catch{if(current(e,u)){people=new Map();error=true;}}
  finally{if(current(e,u)){loading=false;render();}}
 }
 function reset(){epoch++;uid=null;people.clear();avatarCache.clear();selected=null;search="";loading=false;error=false;mode="own";body.replaceChildren();if(dialog.open)dialog.close();}
 function open(){
  const u=userId();if(!u)return;if(dialog.open)return;
  uid=u;selected=null;search="";mode="own";people=new Map();avatarCache.clear();error=false;dialog.showModal();void refresh();
 }
 tabs.addEventListener("click",ev=>{const b=ev.target.closest("[data-card-tab]");if(!b)return;mode=b.dataset.cardTab==="colleagues"?"colleagues":"own";selected=null;search="";render();});
 body.addEventListener("click",ev=>{const b=ev.target.closest("button");if(!b||!dialog.open||!uid)return;if(b.dataset.cardSelect&&people.has(b.dataset.cardSelect)&&b.dataset.cardSelect!==uid){mode="colleagues";selected=b.dataset.cardSelect;render();return;}
  if(b.dataset.cardAction==="list"){selected=null;render();}
  if(b.dataset.cardAction==="refresh")void refresh();
  if(b.dataset.cardAction==="avatar"&&mode==="own"){reset();editAvatar();}
 });
 body.addEventListener("input",ev=>{if(!ev.target.matches("[data-card-search]"))return;search=ev.target.value;const cursor=ev.target.selectionStart;list();const input=body.querySelector("[data-card-search]");input.focus();try{input.setSelectionRange(cursor,cursor);}catch{}});
 close.addEventListener("click",reset);dialog.addEventListener("cancel",ev=>{ev.preventDefault();reset();});dialog.addEventListener("close",()=>{if(!dialog.open&&uid){epoch++;uid=null;people.clear();avatarCache.clear();body.replaceChildren();}});
 for(const card of document.querySelectorAll(".tp-user-profile")){
  const pic=card.querySelector("[data-profile-picture]");
  // Existing keyboard-operable photo button opens the full card instead of editing.
  if(pic){pic.onclick=open;pic.setAttribute("aria-label","Visitenkarte öffnen");pic.title="Visitenkarte öffnen";}
  const info=card.querySelector(".tp-profile-info");
  if(info){info.setAttribute("role","button");info.setAttribute("tabindex","0");info.setAttribute("aria-label","Visitenkarte öffnen");info.addEventListener("keydown",ev=>{if(ev.key==="Enter"||ev.key===" "){ev.preventDefault();open();}});}
  card.addEventListener("click",ev=>{if(ev.target.closest("[data-profile-picture]"))return;open();});
 }
 return {open,reset,refresh};
}
