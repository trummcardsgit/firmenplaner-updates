import {companyById,companyLabel,uniqueCompanyByName} from "./company-color.js";
import {createSlaCenter} from "./sla.js";
import {createExchangeInbox} from "./exchange-inbox.js";
import {createEntryTextEditor,entryPlainText,entryTextHtml} from "./entry-text-editor.js";
import {startupScreen,preloadSeasonArtwork} from "./startup-screen.js";
import {validWorkCategory,workCategory,workCategoryOptions,workCategoryBadge,syncEntryCategory,filterSolutions} from "./work-categories.js";
import {installCompanySearch} from "./company-search.js";
import {createProfile,profileInfo,memberLabel,createMemberAvatars} from "./profile-avatar.js";
import {normalizeMenu,applyMenu,createMenuEditor,allowedMenu,bindMenuGroups,resetMenuGroups} from "./menu-preferences.js";
import {createMfa,mfaStatus} from "./mfa.js";
import {validFavorites,showcasePanel,readAllShowcases} from "./trophy-showcases.js";
import {createActivation} from "./activation.js";
import {solutionDeleteButton,deleteSolution} from "./solution-admin.js";
import {createRecovery} from "./recovery.js";

import {createFeatures} from "./extended.js";
import {installDictation} from "./dictation.js";
import {createTaskProjectSelector} from "./task-projects.js";
import {installDueDatePresets} from "./due-presets.js";
import {careerCard,careerPage,playerRank} from "./game-progression.js";
import {applyPrestigeIcons,prestigeConfig} from "./prestige-icons.js";
import {createPrestigeAdmin} from "./prestige-admin.js";
import {battlePassMarkup,readBattlePass,replaceBattlePassTile,updateBpCountdown} from "./battlepass.js";
import {inventoryMarkup,inventoryRewardsMarkup,normalizeInventoryCategory,readInventory,equipReward,applyEquipment} from "./bp-inventory.js";
let inventoryCategory="auto",inventorySeason="all";
import {createMemberCosmetics} from "./bp-member-cosmetics.js";
import {createCardViewer} from "./profile-card-viewer.js";
import {createCompanyEditor,companyContactsMarkup,companyEditButton,showsEntryAction} from "./company-editor.js";
import {createDeviceCenter} from "./it-devices.js";
import {isTestBuild,parseArtPack,applyPremiumArt,getTestArt,installTestArt,testPreset,testToolsMarkup} from "./bp-test-art.js";
let testArt=null,testArtLoaded=false,testArtBusy=false;
import {trophyCabinet,toggleFavorite,announceTrophies} from "./trophies.js";
import {createTicketCenter} from "./tickets.js";
import {createBpXpAdmin,createBpXpDelivery} from "./bp-xp-rewards.js";
import {createAdminCenter} from "./admin.js";
import {createSeasonAdmin,cleanDesign,applySeasonDesign,syncSeasonPwa} from "./season-design.js";
import {loadSeasonBackgrounds,disposeSeasonBackgrounds,seasonDisplayAssets,pruneSeasonBackgroundCache} from "./season-backgrounds.js";
import {createBpSeasonAdmin} from "./bp-season-admin.js";
let seasonDesign=null,seasonBackgrounds={},seasonRevision="",seasonRequest=0,seasonPwaRevision="",seasonPwaQueue=Promise.resolve();
import {ticketAwardsPanel,syncTicketAchievements} from "./ticket-awards.js";
let ticketAchievementItems=null;

let trophyItems=[],trophyFilter="all",trophyCategory="all",trophyFavorites=[],trophyError=false,trophySound=false;
const trophyKey=()=> (cfg.staging?"rhtflow-test-trophy-prefs-":"tp-trophy-prefs-")+state.user?.id;
function readTrophyPrefs(){try{const p=JSON.parse(localStorage.getItem(trophyKey())||"{}");trophyFavorites=Array.isArray(p.favorites)?p.favorites.filter(Number.isInteger).slice(0,3):[];trophySound=p.sound===true}catch{trophyFavorites=[];trophySound=false}}
function saveTrophyPrefs(){try{localStorage.setItem(trophyKey(),JSON.stringify({favorites:trophyFavorites,sound:trophySound}))}catch{}}
async function syncTrophies(){const uid=state.user?.id;if(!uid)return;try{const {data,error}=await db.rpc("tp_sync_trophies");if(state.user?.id!==uid)return;if(error)throw error;trophyItems=Array.isArray(data?.trophies)?data.trophies:[];if(data?.profile)state.gameProfile=data.profile;trophyError=false;announceTrophies(trophyItems,data?.new||[],trophySound)}catch(e){if(state.user?.id===uid){trophyError=true;console.warn("Trophäen-Sync",e)}}}
let showcaseRows=[],showcaseCatalog=[],showcaseReady=false,showcaseBusy=false,showcaseError=false,showcaseEpoch=0;
function resetShowcases(){showcaseEpoch++;showcaseRows=[];showcaseCatalog=[];showcaseReady=false;showcaseBusy=false;showcaseError=false;}
function showcaseMarkup(){return showcasePanel(state.members||[],showcaseRows,showcaseCatalog,state.user?.id,showcaseError,!showcaseReady&&!showcaseError);}
function redrawShowcases(){
 const panel=$("tp-colleague-showcases");if(panel){panel.outerHTML=showcaseMarkup();bindShowcases();}
 const cabinet=$("tp-trophy-cabinet");if(cabinet){cabinet.outerHTML=trophyCabinet(trophyItems,trophyFilter,trophyCategory,trophyFavorites,trophyError,trophySound);bindTrophies();}
}
function bindShowcases(){const button=$("tp-showcase-refresh");if(button){button.disabled=showcaseBusy;button.onclick=()=>syncShowcases();}}
async function syncShowcases(){
 const uid=state.user?.id,epoch=showcaseEpoch;if(!uid||showcaseBusy)return;
 const current=()=>state.user?.id===uid&&showcaseEpoch===epoch;
 showcaseBusy=true;bindShowcases();
 try{
  let rows=await readAllShowcases(db);if(!current())return;
  let own=rows.find(r=>r.owner_id===uid);
  if(!own&&trophyItems.length&&!trophyError){
   const ids=validFavorites(trophyFavorites,trophyItems);
   const {error}=await db.from("tp_trophy_showcases").insert({owner_id:uid,trophy_ids:ids});
   if(error&&error.code!=="23505")throw error;
   rows=await readAllShowcases(db);if(!current())return;
   own=rows.find(r=>r.owner_id===uid);
  }
  if(!own&&(!trophyItems.length||trophyError)){showcaseReady=false;showcaseError=!!trophyError;return;}
  if(own&&trophyItems.length&&!trophyError){trophyFavorites=validFavorites(own.trophy_ids,trophyItems);saveTrophyPrefs();}
  const ids=[...new Set(rows.flatMap(r=>r.trophy_ids||[]))].filter(id=>Number.isInteger(id)&&id>=1&&id<=50);
  let catalog=[];
  if(ids.length){const {data,error}=await db.from("tp_trophy_definitions").select("id,title,rarity").in("id",ids);if(error)throw error;catalog=data||[];}
  if(!current())return;
  showcaseRows=rows;showcaseCatalog=catalog;showcaseReady=!!own&&trophyItems.length>0&&!trophyError;showcaseError=!!trophyError;
 }catch(e){if(current()){showcaseError=true;showcaseReady=false;console.warn("Vitrinen-Sync",e)}}
 finally{if(current()){showcaseBusy=false;if(state.view==="career")redrawShowcases();}}
}
async function changeShowcase(id){
 if(showcaseBusy||!showcaseReady){notice("Vitrine wird noch geladen. Bitte aktualisieren.");return;}
 const next=toggleFavorite(trophyFavorites,id,trophyItems);
 if(next===trophyFavorites){notice("Deine Vitrine hat Platz für drei freigeschaltete Trophäen.");return;}
 const uid=state.user?.id,epoch=showcaseEpoch;if(!uid)return;
 showcaseBusy=true;bindShowcases();document.querySelectorAll("[data-trophy-favorite]").forEach(b=>b.disabled=true);
 try{
  const {error}=await db.from("tp_trophy_showcases").upsert({owner_id:uid,trophy_ids:next},{onConflict:"owner_id"});
  if(error)throw error;
  if(uid!==state.user?.id||epoch!==showcaseEpoch)return;
  trophyFavorites=next;saveTrophyPrefs();
  notice("Vitrine gespeichert und für Kollegen sichtbar.");
 }catch(e){if(uid===state.user?.id&&epoch===showcaseEpoch)fail(e)}
 finally{if(uid===state.user?.id&&epoch===showcaseEpoch){showcaseBusy=false;if(state.view==="career")redrawShowcases();}}
 if(uid===state.user?.id&&epoch===showcaseEpoch)await syncShowcases();
}
function bindTrophies(){const root=$("tp-trophy-cabinet");if(!root)return;const redraw=()=>{root.outerHTML=trophyCabinet(trophyItems,trophyFilter,trophyCategory,trophyFavorites,trophyError,trophySound);bindTrophies()};$("tp-trophy-filter").onchange=e=>{trophyFilter=e.target.value;redraw()};$("tp-trophy-category").onchange=e=>{trophyCategory=e.target.value;redraw()};$("tp-trophy-sound").onchange=e=>{trophySound=e.target.checked;saveTrophyPrefs()};root.querySelectorAll("[data-trophy-favorite]").forEach(b=>{b.disabled=showcaseBusy||!showcaseReady;b.onclick=()=>changeShowcase(Number(b.dataset.trophyFavorite))});const retry=$("tp-trophy-retry");if(retry)retry.onclick=async()=>{retry.disabled=true;await syncTrophies();render()}}
const {createClient}=globalThis.supabase;
const cfg=window.TRUMMPLANER_CONFIG||{};
if(!cfg.supabaseUrl||!cfg.supabasePublishableKey||(cfg.staging&&cfg.supabaseUrl.includes("ilmwoapvcluoravpsrjv"))){
 document.getElementById("setup-warning")?.classList.remove("hidden");
 document.querySelectorAll("#auth-form input,#auth-form button").forEach(el=>el.disabled=true);
 startupScreen?.markThemeReady();startupScreen?.markSessionReady();
 throw new Error("Supabase connection is not configured for this build");
}
const projectRef=new URL(cfg.supabaseUrl).hostname.split(".")[0];
// Preserve the Supabase project-specific production session key; TEST uses its own ref.
const db=createClient(cfg.supabaseUrl,cfg.supabasePublishableKey,{auth:{storageKey:"sb-"+projectRef+"-auth-token",persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
let menuPrefs=normalizeMenu(),menuRevision=0,menuReady=false;
let battlePass=null,challengeReady=false,challengeRequest=0,inventory=[],inventoryReady=false,inventoryBusy=false;
const menuEditor=createMenuEditor({document,db,userId:()=>state.user?.id,isAdmin:()=>state.isAdmin,onSaved:p=>{menuRevision++;menuPrefs=p;applyMenu(document,menuPrefs,state.isAdmin,state.view);notice("Dein Menü wurde gespeichert.");},onError:fail});
function openMenuEditor(onlyTickets=false){if(!state.user)return;if(!menuReady){notice("Menüeinstellungen konnten noch nicht geladen werden. Bitte aktualisieren.");load().catch(fail);return;}menuEditor.open(menuPrefs,onlyTickets);}
document.querySelectorAll("[data-menu-customize]").forEach(b=>b.onclick=()=>openMenuEditor());
async function loadMenuPreferences(uid){
 const revision=menuRevision;
 try{
  const {data,error}=await db.from("tp_menu_preferences").select("menu_order,hidden_items,ticket_order").eq("owner_id",uid).maybeSingle();
  if(state.user?.id!==uid||revision!==menuRevision)return;
  if(error)throw error;
  if(!menuEditor.isOpen())menuPrefs=normalizeMenu(data);
  menuReady=true;
 }catch(e){if(state.user?.id===uid&&revision===menuRevision){menuReady=false;console.warn("Menüeinstellungen konnten nicht geladen werden",e);}}
}
const ticketCenter=createTicketCenter({db,userId:()=>state.user?.id,isAdmin:()=>state.isAdmin,notice,fail,refreshApp:load,ticketOrder:()=>menuPrefs.ticket_order,customizeOrder:()=>openMenuEditor(true),uploadConfig:cfg,canOpenMailDraft:()=>allowedMenu("mailinbox",state.isAdmin),openExistingFromMail:id=>{const url=new URL(location.href);url.searchParams.set("ticket",id);history.replaceState(null,"",url);nav("tickets");},openDevice:id=>{nav("devices");void devices.open(id);}});
const slaCenter=createSlaCenter({document,db,userId:()=>state.user?.id,companies:()=>state.companies,notice,fail});
const mailInbox=createExchangeInbox({document,db,allowed:()=>!!state.user&&allowedMenu("mailinbox",state.isAdmin),openDraft:ticketCenter.openMailDraft,companies:()=>state.companies,notice});
const devices=createDeviceCenter({db,config:cfg,userId:()=>state.user?.id,isAdmin:()=>state.isAdmin,companies:()=>state.companies,members:()=>state.members,openTicket:id=>{const url=new URL(location.href);url.searchParams.set("ticket",id);history.replaceState(null,"",url);nav("tickets");},notice,fail});
const bpXpDelivery=createBpXpDelivery({document,db,userId:()=>state.user?.id});
const bpXpAdmin=createBpXpAdmin({db,userId:()=>state.user?.id,isAdmin:()=>state.isAdmin,getPass:()=>battlePass,notice,fail,onGrant:refreshCareerChallenges});
const adminCenter=createAdminCenter({bpXpAdmin,db,userId:()=>state.user?.id,isAdmin:()=>state.isAdmin,notice,fail,settingsPanel:()=>invitePanel(),cancelInvitation:async row=>{
 const {data:{session}}=await db.auth.getSession();
 if(!session?.access_token)throw new Error("Bitte neu anmelden.");
 const res=await fetch(cfg.supabaseUrl+"/functions/v1/tp-activation-invite",{method:"POST",headers:{"content-type":"application/json","apikey":cfg.supabasePublishableKey,"authorization":"Bearer "+session.access_token},body:JSON.stringify({action:"cancel",user_id:row.user_id,email:row.email})});
 const body=await res.json().catch(()=>({}));
 if(!res.ok||!body.ok)throw new Error(body.error||"Einladung konnte nicht gelöscht werden.");
 state.inviteLink=null;await load();
},resetPassword:async email=>{const {error}=await db.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});if(error)throw error}});
const $=id=>document.getElementById(id);
let inviteFlow=["invite","recovery"].includes(new URLSearchParams(location.hash.slice(1)).get("type"));
const state={user:null,companies:[],entries:[],view:"dashboard",search:"",filter:"all",solutionCategory:"",isAdmin:false,invites:[],inviteLink:null,solutions:[],pushSubs:[],gameProfile:null,gameEvents:[]};
async function refreshSeason(){
 const request=++seasonRequest;
 try{const {data,error}=await db.rpc("tp_season_branding",{p_revision:seasonRevision});if(request!==seasonRequest)return;if(error)throw error;
 if(!data?.unchanged){
  const nextDesign=cleanDesign(data?.design),nextRevision=String(data?.revision||"default");
  // Hydrate only the active branding returned by the server, with per-app byte caching.
  const nextBackgrounds=await loadSeasonBackgrounds(db,nextDesign?.assets||{},{publicCache:true});
  if(startupScreen?.pending&&!startupScreen.themeReady)await preloadSeasonArtwork(nextDesign?{...nextDesign,assets:seasonDisplayAssets(nextDesign.assets,nextBackgrounds)}:null);
  if(request!==seasonRequest){disposeSeasonBackgrounds(nextBackgrounds);return;}
  const oldBackgrounds=seasonBackgrounds;seasonBackgrounds=nextBackgrounds;seasonDesign=nextDesign;seasonRevision=nextRevision;
  applySeasonDesign(document,seasonDesign,state.view,seasonBackgrounds);disposeSeasonBackgrounds(oldBackgrounds);
  pruneSeasonBackgroundCache(seasonDesign?.assets||{}).catch(()=>{});
 }
 applySeasonDesign(document,seasonDesign,state.view,seasonBackgrounds);
 startupScreen?.markThemeReady();
 if(seasonRevision!==seasonPwaRevision){const revision=seasonRevision,design=seasonDesign;seasonPwaQueue=seasonPwaQueue.catch(()=>{}).then(async()=>{if(revision!==seasonRevision)return;await syncSeasonPwa(design,revision,!!cfg.staging);if(revision===seasonRevision)seasonPwaRevision=revision;});await seasonPwaQueue;}
 }catch(e){if(request===seasonRequest)startupScreen?.markThemeFailed();console.warn("Season-Design",e);}
}
const seasonAdmin=createSeasonAdmin({document,db,userId:()=>state.user?.id,isAdmin:()=>state.isAdmin,notice,fail,onChange:refreshSeason});
let prestigeState={revision:null,icons:{}},prestigeRequest=0;
async function refreshPrestigeIcons(uid){
 const req=++prestigeRequest;
 try{
  const {data,error}=await db.rpc("tp_prestige_icons_get",{p_revision:prestigeState.revision});
  if(state.user?.id!==uid||req!==prestigeRequest)return;
  if(error)throw error;
  if(data?.unchanged===true&&data.revision===prestigeState.revision)return;
  const next=prestigeConfig(data);
  if(prestigeState.revision===null||next.revision>=prestigeState.revision){prestigeState=next;applyPrestigeIcons(document,next.icons);}
 }catch(e){if(state.user?.id===uid&&req===prestigeRequest)console.warn("Prestige-Symbole",e);}
}
const prestigeAdmin=createPrestigeAdmin({document,db,userId:()=>state.user?.id,isAdmin:()=>state.isAdmin,notice,fail,onSaved:data=>{prestigeRequest++;prestigeState=data;applyPrestigeIcons(document,data.icons);}});

const bpSeasonAdmin=createBpSeasonAdmin({document,db,userId:()=>state.user?.id,isAdmin:()=>state.isAdmin,staging:isTestBuild(cfg),notice,fail,onChange:async()=>{await refreshSeason();if(state.user)await refreshCareerChallenges(state.user.id);}});

let profileRankReady=false;
const memberAvatars=createMemberAvatars({document,db,userId:()=>state.user?.id});
const memberCosmetics=createMemberCosmetics({document,db,userId:()=>state.user?.id});
const profile=createProfile({document,db,userId:()=>state.user?.id,info:()=>profileInfo(state.user,state.members,profileRankReady?state.gameProfile:undefined),notice,onAvatarChange:()=>memberAvatars.refresh()});
const companyEditor=createCompanyEditor({document,db,userId:()=>state.user?.id,notice,fail,refresh:load});
const cardViewer=createCardViewer({document,db,userId:()=>state.user?.id,staging:isTestBuild(cfg),editAvatar:()=>profile.open()});
const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt=x=>x?new Date(x).toLocaleString("de-AT",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"}):"–";
const inDate=x=>{if(!x)return "";const d=new Date(x),p=x=>String(x).padStart(2,"0");return d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate())+"T"+p(d.getHours())+":"+p(d.getMinutes());};
const iso=x=>x?new Date(x).toISOString():null;
const companyRow=id=>companyById(state.companies,id);
const company=id=>companyRow(id)?.name||"Unbekannte Firma";
const active=()=>state.entries.filter(x=>x.kind==="task"&&x.status==="open");
const overdue=e=>e.kind==="task"&&e.status==="open"&&e.due_at&&Date.parse(e.due_at)<Date.now();
const today=e=>e.due_at&&new Date(e.due_at).toDateString()===new Date().toDateString();
let toastTimer,installPrompt;
let xpToastTimer;
function showTaskXp(entryId,previousEventId){
 const gained=(state.gameEvents||[]).find(ev=>ev.entry_id===entryId&&Number(ev.id)>Number(previousEventId||0));
 if(!gained)return;
 const reward=$("tp-xp-reward");
 const levelUp=Number(gained.rank_after)>Number(gained.rank_before);
 const rank=playerRank(state.gameProfile);
 reward.innerHTML='<strong>+'+Number(gained.xp)+' XP</strong>'+
  '<span>Mission abgeschlossen!</span>'+
  (levelUp?'<em>★ LEVELAUFSTIEG! Level '+rank.level+'</em>':'')+
  (rank.ready?'<em>✦ Prestige bereit!</em>':'');
 reward.classList.remove("hidden");
 clearTimeout(xpToastTimer);
 xpToastTimer=setTimeout(()=>reward.classList.add("hidden"),6500);
}
function openPrestigeDialog(){
 const p=playerRank(state.gameProfile);
 if(!p.ready)return notice("Prestige wird erst ab Level 55 freigeschaltet.");
 $("tp-prestige-dialog-title").textContent=p.next+"?";
 $("tp-prestige-dialog-message").textContent=p.prestige===10
  ?"Du hast Prestige 10 auf Level 55 geschafft! Jetzt wird Prestige-Meister freigeschaltet. Dein Level bleibt bei 55 und wächst danach ohne weiteren Prestige-Reset bis Level 1000. Gesamt-XP, Abzeichen und Aufgaben bleiben erhalten."
  :"Du startest Prestige "+(p.prestige+1)+" wieder auf Level 1. Gesammelte Gesamt-XP, abgeschlossene Aufgaben und bisherige Prestige-Abzeichen bleiben erhalten. Diesen Schritt kannst du nicht rückgängig machen.";
 $("tp-prestige-dialog").showModal();
}
function closePrestigeDialog(){if($("tp-prestige-dialog").open)$("tp-prestige-dialog").close();}

function notice(msg){$("toast").textContent=msg;$("toast").classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>$("toast").classList.remove("show"),6000);}
function fail(e){console.error(e);notice("Fehler: "+(e?.message||String(e)));}
const features=createFeatures({
 db,state,esc,fmt,notice,fail,refresh:load,company,
 openTask:({entryId,projectId,companyId})=>{
  if(entryId)return openEntry(state.entries.find(e=>e.id===entryId));
  return openEntry({kind:"task",company_id:companyId,project_id:projectId});
 },
 showProjectTasks:({companyId,projectId})=>{
  features.taskCompany=companyId;
  features.taskProject=projectId;
  nav("tasks");
 }
});
async function load(){
 if(!state.user)return;
 const loadingUser=state.user.id;
 try{const status=await mfaStatus(db);if(state.user?.id!==loadingUser)return;if(!status.active||!status.fresh){await checkMfaAccess();return;}}catch{if(state.user?.id===loadingUser){showApp(null);displayMfa("Sicherheitsprüfung derzeit nicht verfügbar. Bitte erneut prüfen.");}return;}
 const membership=await db.from("tp_members").select("active").eq("user_id",state.user.id).maybeSingle();
 if(state.user?.id!==loadingUser)return;
 if(membership.error)throw membership.error;
 if(!membership.data?.active){await db.auth.signOut();showApp(null);notice("Konto noch nicht freigeschaltet oder gesperrt.");return;}
 const bpXpStartup=bpXpDelivery.start(loadingUser).catch(e=>console.warn("Battle-Pass-Rewards",e));
 const [a,b,adminStatus,sol,pushDevices,gameProfile,xpEvents,members,awardRows,closedTickets]=await Promise.all([
  db.from("tp_companies").select("*").order("name"),
  db.from("tp_entries").select("*").order("created_at",{ascending:false}),
  db.from("tp_app_admins").select("user_id").eq("user_id",state.user.id).maybeSingle(),
  db.from("tp_solutions").select("*").order("updated_at",{ascending:false}),
  db.from("tp_push_subscriptions").select("id,endpoint,device_name").eq("owner_id",state.user.id),
  db.from("tp_game_profiles").select("*").eq("owner_id",state.user.id).maybeSingle(),
  db.from("tp_game_xp_events").select("id,entry_id,entry_title,xp,rank_before,rank_after,prestige,stage,awarded_at").eq("owner_id",state.user.id).order("id",{ascending:false}).limit(30),
  db.from("tp_members").select("user_id,display_name,active"),
  db.from("tp_ticket_awards").select("threshold,awarded_at").eq("owner_id",state.user.id),
  db.from("tp_tickets").select("id",{count:"exact",head:true}).eq("assignee_id",state.user.id).eq("status","closed")
 ]);
 if(state.user?.id!==loadingUser)return;
 if(a.error)throw a.error;
 if(b.error)throw b.error;
 if(adminStatus.error)throw adminStatus.error;
 if(sol.error)throw sol.error;
 if(pushDevices.error)throw pushDevices.error;
 if(gameProfile.error)throw gameProfile.error;
 if(xpEvents.error)throw xpEvents.error;
 if(members.error)throw members.error;
 state.members=members.data||[];
 if(awardRows.error)throw awardRows.error;if(closedTickets.error)throw closedTickets.error;
 state.ticketAwards=awardRows.data||[];state.closedTickets=closedTickets.count||0;
 state.solutions=sol.data||[];
 state.pushSubs=pushDevices.data||[];
 state.gameProfile=gameProfile.data||null;profileRankReady=true;profile.render();
 state.gameEvents=xpEvents.data||[];
 state.companies=a.data||[];
 state.entries=b.data||[];
 const nextAdmin=!adminStatus.error&&adminStatus.data?.user_id===loadingUser;
 if(state.isAdmin!==nextAdmin){testArtLoaded=false;if(!nextAdmin){document.querySelectorAll('.tp-bp-test-tools,#tp-season-admin,#tp-bps-admin,#tp-prestige-admin').forEach(el=>el.remove());seasonAdmin.reset();bpSeasonAdmin.reset();prestigeAdmin.reset();}}
 state.isAdmin=nextAdmin;
 await Promise.all([loadMenuPreferences(loadingUser),profile.load(loadingUser),refreshPrestigeIcons(loadingUser)]);
 if(state.user?.id!==loadingUser)return;
 if(new URLSearchParams(location.search).has("ticket"))state.view="tickets";
 if(state.isAdmin){
  const invites=await db.from("tp_invites").select("email,status,created_at").order("created_at",{ascending:false}).limit(40);
  if(state.user?.id!==loadingUser)return;
  if(invites.error)throw invites.error;
  state.invites=invites.data||[];
 }else state.invites=[];
 await features.load();
 if(state.user?.id!==loadingUser)return;
 await syncTrophies();
 if(state.user?.id!==loadingUser)return;
 try{const a=await syncTicketAchievements(db);if(state.user?.id!==loadingUser)return;ticketAchievementItems=Array.isArray(a?.items)?a.items:[];if(a?.profile)state.gameProfile=a.profile;if(a?.new?.length)notice(a.new.length+" neue Ticket-Trophäen · +"+a.xp+" XP");}catch(e){if(state.user?.id===loadingUser)console.warn("Ticket-Trophäen",e);}
 if(state.user?.id!==loadingUser)return;
 await refreshCareerChallenges(loadingUser);
 if(state.user?.id!==loadingUser)return;
 render();memberAvatars.refresh();await bpXpStartup;
}
function showApp(user){if(state.user?.id!==user?.id){$("content").replaceChildren();mailInbox.reset();slaCenter.reset();state.view="dashboard";state.search="";state.filter="all";state.solutionCategory="";state.isAdmin=false;state.entries=[];state.companies=[];state.solutions=[];state.members=[];state.invites=[];state.inviteLink=null;state.gameProfile=null;state.gameEvents=[];state.ticketAwards=[];ticketAchievementItems=null;state.closedTickets=0;state.pushSubs=[];document.querySelectorAll('[data-view="admin"]').forEach(b=>b.hidden=true);ticketCenter.reset();devices.reset();companyEditor.reset();features.reset();challengeRequest++;battlePass=null;challengeReady=false;inventory=[];inventoryReady=false;inventoryBusy=false;inventoryCategory="auto";inventorySeason="all";testArt=null;testArtLoaded=false;testArtBusy=false;applyPremiumArt(document,null);applyEquipment(document,[]);adminCenter.reset();bpXpDelivery.reset();seasonAdmin.reset();bpSeasonAdmin.reset();prestigeAdmin.reset();prestigeRequest++;prestigeState={revision:null,icons:{}};resetShowcases();menuEditor.reset();cardViewer.reset();profile.reset();memberAvatars.reset();memberCosmetics.reset();profileRankReady=false;menuRevision++;menuPrefs=normalizeMenu();menuReady=false;resetMenuGroups(document);applyMenu(document,menuPrefs,false,"dashboard");trophyItems=[];trophyError=false;trophyFilter="all";trophyCategory="all";document.getElementById("tp-trophy-popup")?.remove()}state.user=user||null;readTrophyPrefs();$("auth").classList.toggle("hidden",!!user);$("app").classList.toggle("hidden",!user);if(user){if(ticketCenter.restoreMyOnReload())state.view="tickets";profile.render();const initialLoad=load().catch(fail);startupScreen?.waitForView(initialLoad);}else{startupScreen?.clearView();state.companies=[];state.entries=[];state.isAdmin=false;state.invites=[];state.inviteLink=null;state.solutions=[];state.members=[];state.ticketAwards=[];ticketAchievementItems=null;state.closedTickets=0;state.pushSubs=[];state.gameProfile=null;state.gameEvents=[];}}
async function login(){
 const emailField=$("login-email"),passwordField=$("login-password");
 if(!emailField.reportValidity()||!passwordField.reportValidity())return;
 $("login-submit").disabled=true;
 try{
  const {data,error}=await db.auth.signInWithPassword({email:emailField.value.trim(),password:passwordField.value});
  if(error)throw error;
  if(data.session?.user){passwordField.value="";await checkMfaAccess();}
 }catch(e){fail(e)}
 finally{$("login-submit").disabled=false;}
}
$("auth-form").addEventListener("submit",e=>{e.preventDefault();login()});
const recoveryClient=createClient(cfg.supabaseUrl,cfg.supabasePublishableKey,{auth:{storageKey:"sb-"+projectRef+"-recovery-only",persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const recoveryUI={
 message:m=>{$("recovery-message").textContent=m},
 busy:v=>document.querySelectorAll("#recovery-panel button,#recovery-panel input").forEach(el=>el.disabled=v),
 open:value=>{$("activation-open").classList.add("hidden");$("auth-form").classList.add("hidden");$("recovery-open").classList.add("hidden");$("recovery-panel").classList.remove("hidden");$("recovery-request").classList.remove("hidden");$("recovery-code-form").classList.add("hidden");$("recovery-password-form").classList.add("hidden");$("recovery-email").value=value;$("recovery-code").value="";$("recovery-password").value="";$("recovery-repeat").value="";$("recovery-message").textContent="";},
 code:()=>{$("recovery-code-form").classList.remove("hidden");$("recovery-code").value="";$("recovery-code").focus()},
 password:()=>{$("recovery-request").classList.add("hidden");$("recovery-code-form").classList.add("hidden");$("recovery-code").value="";$("recovery-password-form").classList.remove("hidden");$("recovery-password").focus()},
 done:()=>{$("activation-open").classList.remove("hidden");$("recovery-panel").classList.add("hidden");$("auth-form").classList.remove("hidden");$("recovery-open").classList.remove("hidden");$("recovery-code").value="";$("recovery-password").value="";$("recovery-repeat").value=""}
};
const recovery=createRecovery(recoveryClient.auth,recoveryUI,new URL("./",location.href).href);
$("recovery-open").onclick=()=>recovery.open($("login-email").value);
$("recovery-request").onsubmit=e=>{e.preventDefault();recovery.request($("recovery-email").value)};
$("recovery-code-form").onsubmit=e=>{e.preventDefault();recovery.verify($("recovery-code").value.trim())};
$("recovery-password-form").onsubmit=e=>{e.preventDefault();recovery.save($("recovery-password").value,$("recovery-repeat").value)};
$("recovery-cancel").onclick=()=>recovery.cancel();
const activationClient=createClient(cfg.supabaseUrl,cfg.supabasePublishableKey,{auth:{storageKey:"sb-"+projectRef+"-activation-only",persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const activation=createActivation(activationClient.auth,async()=>{
 const {data:who,error}=await activationClient.auth.getUser();
 if(error||!who.user)return false;
 const status=await mfaStatus(activationClient);
 return status.active===true;
});
function activationScreen(open){
 $("activation-panel").classList.toggle("hidden",!open);
 $("auth-form").classList.toggle("hidden",open);
 $("activation-open").classList.toggle("hidden",open);
 $("recovery-open").classList.toggle("hidden",open);
 if(!open){$("activation-code").value="";$("activation-password").value="";$("activation-repeat").value="";}
}
$("activation-open").onclick=()=>{$("activation-email").value=$("login-email").value;$("activation-message").textContent="";activationScreen(true)};
$("activation-cancel").onclick=async()=>{await activation.cancel();activationScreen(false)};
$("activation-form").onsubmit=async e=>{
 e.preventDefault();const fields=[...e.currentTarget.querySelectorAll("input,button")];fields.forEach(x=>x.disabled=true);
 try{const email=$("activation-email").value;const ok=await activation.activate({email,code:$("activation-code").value.trim(),password:$("activation-password").value,repeat:$("activation-repeat").value});if(ok){activationScreen(false);$("login-email").value=email;notice("Konto aktiviert. Bitte mit deinem neuen Passwort anmelden.");}}
 catch(err){$("activation-message").textContent=err.message||"Aktivierung fehlgeschlagen.";}
 finally{fields.forEach(x=>x.disabled=false);}
};


const mfa=createMfa(db.auth);
let mfaJob=null,mfaEpoch=0,mfaDeadline=null,mfaBusy=false,mfaFactorUser=null;
function clearMfaScreen(){
 clearTimeout(mfaDeadline);mfaDeadline=null;mfa.clear();mfaFactorUser=null;
 $("mfa-qr").removeAttribute("src");$("mfa-secret").textContent="";$("mfa-code").value="";$("mfa-factor").replaceChildren();
 $("mfa-enrollment").classList.add("hidden");$("mfa-panel").classList.add("hidden");$("mfa-enroll").classList.add("hidden");$("mfa-verify-form").classList.add("hidden");
}
function displayMfa(message=""){
 $("auth").classList.remove("hidden");$("app").classList.add("hidden");
 for(const id of ["auth-form","activation-open","activation-panel","recovery-open","recovery-panel"])$(id).classList.add("hidden");
 $("mfa-panel").classList.remove("hidden");$("mfa-message").textContent=message;
}
function mfaLoginScreen(){
 clearMfaScreen();$("auth-form").classList.remove("hidden");$("activation-open").classList.remove("hidden");$("recovery-open").classList.remove("hidden");
}
function setMfaBusy(value){
 mfaBusy=value;for(const e of $("mfa-panel").querySelectorAll("input,button,select"))e.disabled=value;
}
function setMfaFactors(factors){
 const select=$("mfa-factor");select.replaceChildren();
 for(const f of factors){const opt=document.createElement("option");opt.value=f.id;opt.textContent=f.friendly_name||"Authenticator";select.append(opt);}
 $("mfa-verify-form").classList.toggle("hidden",!factors.length);
 $("mfa-enroll").classList.toggle("hidden",!!factors.length);
}
async function checkMfaAccess(){
 if(mfaJob)return mfaJob;
 const epoch=mfaEpoch;
 mfaJob=(async()=>{
  try{
   const {data:{session},error}=await db.auth.getSession();if(error)throw error;
   if(epoch!==mfaEpoch)return;
   if(!session?.user){if(state.user)showApp(null);if(!$("mfa-panel").classList.contains("hidden"))mfaLoginScreen();return;}
   const status=await mfaStatus(db);if(epoch!==mfaEpoch)return;
   if(!status.active){await db.auth.signOut({scope:"local"});if(epoch===mfaEpoch){showApp(null);mfaLoginScreen();notice("Konto noch nicht freigeschaltet oder gesperrt.");}return;}
   if(status.fresh){
    clearMfaScreen();
    if(state.user?.id!==session.user.id)showApp(session.user);
    const seconds=Number(status.remaining_seconds);
    mfaDeadline=setTimeout(()=>checkMfaAccess(),Math.max(1,seconds+1)*1000);
    return;
   }
   if(state.user)showApp(null);
   displayMfa();
   if(mfaBusy)return;
   // Preserve an in-progress enrollment on refresh/auth events in the same session.
   if(mfaFactorUser===session.user.id&&!$("mfa-enrollment").classList.contains("hidden"))return;
   if(mfaFactorUser!==session.user.id){mfa.clear();mfaFactorUser=session.user.id;$("mfa-qr").removeAttribute("src");$("mfa-secret").textContent="";$("mfa-enrollment").classList.add("hidden");}
   const factors=await mfa.factors();if(epoch!==mfaEpoch)return;
   setMfaFactors(factors.verified);
   $("mfa-intro").textContent=factors.verified.length?"Bitte bestätige deine Anmeldung mit dem aktuellen Code aus deiner Authenticator-App.":"Richte deine Authenticator-App einmalig ein. Danach wird die Prüfung spätestens alle fünf Tage fällig.";
  }catch{
   if(epoch===mfaEpoch){if(state.user)showApp(null);displayMfa("Sicherheitsprüfung derzeit nicht verfügbar. Bitte erneut prüfen.");}
  }
 })();
 try{await mfaJob;}finally{mfaJob=null;}
}
$("mfa-enroll").onclick=async()=>{
 if(mfaBusy)return;setMfaBusy(true);const epoch=mfaEpoch;
 try{
  const factor=await mfa.enroll();if(epoch!==mfaEpoch)return;
  const qr=String(factor.qr||"");
  if(qr.startsWith("data:image/svg+xml")||qr.startsWith("data:image/png;base64,"))$("mfa-qr").src=qr;
  else if(qr.startsWith("<svg"))$("mfa-qr").src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(qr);
  else $("mfa-qr").removeAttribute("src");
  $("mfa-secret").textContent=factor.secret;$("mfa-enrollment").classList.remove("hidden");
  setMfaFactors([{id:factor.id,friendly_name:"RHTFLOW"}]);$("mfa-message").textContent="Nach dem Scannen bitte den aktuellen Code eingeben.";
 }catch(e){if(epoch===mfaEpoch)$("mfa-message").textContent=e.message;}
 finally{if(epoch===mfaEpoch)setMfaBusy(false);}
};
$("mfa-verify-form").onsubmit=async e=>{
 e.preventDefault();if(mfaBusy)return;setMfaBusy(true);const epoch=mfaEpoch;
 try{
  await mfa.verify($("mfa-factor").value,$("mfa-code").value.trim());if(epoch!==mfaEpoch)return;
  $("mfa-code").value="";$("mfa-qr").removeAttribute("src");$("mfa-secret").textContent="";$("mfa-enrollment").classList.add("hidden");
  if(mfaJob)await mfaJob;
  await checkMfaAccess();
  if(epoch===mfaEpoch&&!state.user)$("mfa-message").textContent="Code bestätigt, aber Sitzung noch nicht freigegeben. Bitte abmelden und neu anmelden.";
 }catch(e){if(epoch===mfaEpoch)$("mfa-message").textContent=e.message;}
 finally{if(epoch===mfaEpoch)setMfaBusy(false);}
};
$("mfa-retry").onclick=()=>checkMfaAccess();
$("mfa-signout").onclick=async()=>{if(mfaBusy)return;try{const {error}=await db.auth.signOut({scope:"local"});if(error)throw error;}catch{ $("mfa-message").textContent="Abmelden fehlgeschlagen. Bitte erneut versuchen."; }};
const authError=new URLSearchParams(location.hash.slice(1)).get("error_code");
if(authError){recovery.open();recoveryUI.message("Der Link ist ungültig oder abgelaufen. Fordere einen E-Mail-Code an.");history.replaceState(null,"",location.pathname+location.search);}

for(const b of document.querySelectorAll("#signout,[data-account-signout]"))b.addEventListener("click",async()=>{try{const {error}=await db.auth.signOut();if(error)throw error;showApp(null);}catch(e){fail(e)}});
for(const b of document.querySelectorAll("[data-open-account]"))b.addEventListener("click",()=>nav("account"));
function nav(view){if(!state.user||(view!=="account"&&!allowedMenu(view,state.isAdmin)))return;state.view=view;state.filter=view==="tasks"?"open":"all";state.search="";document.querySelectorAll("[data-view]").forEach(b=>b.classList.toggle("active",b.dataset.view===view));render();if(["dashboard","inventory"].includes(view)&&state.user)refreshCareerChallenges(state.user.id);}
bindMenuGroups(document);
document.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>nav(b.dataset.view)));
function chip(value,extra){return '<span class="pill '+(extra||"")+'">'+esc(value)+"</span>";}
function row(e){let meta='<span class="pill gold">'+companyLabel(companyRow(e.company_id))+'</span>'+chip(e.kind==="note"?"Notiz":"Aufgabe")+(e.kind==="task"?workCategoryBadge(e.work_category):"");
if(e.kind==="task"&&e.project_id)meta+=chip("📁 "+features.projectName(e.project_id),"");
if(e.kind==="task")meta+=chip(e.status==="done"?"Erledigt":overdue(e)?"Überfällig":"Offen",e.status==="done"?"green":overdue(e)?"red":"");
if(e.priority==="high")meta+=chip("Dringend","red");
return '<article class="item"><div class="meta">'+meta+"</div><h3>"+esc(e.title)+"</h3>"+(e.description?'<div class="tp-rich-content tp-entry-description">'+entryTextHtml(e.description)+"</div>":"")+'<div class="meta">'+(e.due_at?"<span>📅 Fällig: "+esc(fmt(e.due_at))+"</span>":"")+(e.remind_at?"<span>🔔 Erinnerung: "+esc(fmt(e.remind_at))+"</span>":"")+'</div><div class="actions"><button data-edit="'+e.id+'">Bearbeiten / Dateien</button>'+(e.kind==="note"?'<button data-convert="'+e.id+'">Als Aufgabe</button>':'<button data-status="'+e.id+'">'+(e.status==="done"?"Wieder öffnen":"Erledigen")+"</button>")+(!isColleagueTask(e)?'<button class="danger" data-delete="'+e.id+'">Löschen</button>':"")+'</div></article>';}
function list(items,empty){return items.length?items.map(row).join(""):'<div class="empty">'+esc(empty||"Keine Einträge vorhanden.")+"</div>";}
function metric(t,n,h){return '<div class="metric '+(h||"")+'"><strong>'+n+"</strong><span>"+esc(t)+"</span></div>";}
async function refreshCareerChallenges(uid){
 const request=++challengeRequest;
 try{const result=await readBattlePass(db);if(state.user?.id!==uid||request!==challengeRequest)return;battlePass=result;challengeReady=true;}catch(e){if(state.user?.id!==uid||request!==challengeRequest)return;battlePass=null;challengeReady=false;console.warn("Battle Pass",e);}
 if(!inventoryBusy){try{const rows=await readInventory(db);if(state.user?.id!==uid||request!==challengeRequest)return;inventory=rows;inventoryReady=true;}catch(e){if(state.user?.id!==uid||request!==challengeRequest)return;inventoryReady=false;console.warn("Inventar",e);}}
 if(!testArtLoaded&&!testArtBusy){try{const art=await getTestArt(db,isTestBuild(cfg));if(state.user?.id!==uid||request!==challengeRequest)return;testArt=art;testArtLoaded=true;applyPremiumArt(document,art);}catch(e){if(state.user?.id!==uid||request!==challengeRequest)return;console.warn("TEST-Grafiken",e);}}
 applyEquipment(document,inventory);
 await memberCosmetics.refresh();
 if(state.user?.id!==uid||request!==challengeRequest)return;
 if(inventoryReady)memberCosmetics.own(uid,inventory);
 if(state.view==="dashboard")replaceBattlePassTile(document,battlePass,challengeReady,profileInfo(state.user,state.members,state.gameProfile).name);
 if(state.view==="inventory"&&!inventoryBusy) $("content").innerHTML=inventoryMarkup(inventory,inventoryReady,profileInfo(state.user,state.members,state.gameProfile).name,inventoryCategory,inventorySeason)+memberCosmetics.gallery(state.members,state.user.id)+testToolsMarkup(testArt,state.isAdmin,isTestBuild(cfg));
}
function bpOpenKey(){return (cfg.staging?"rhtflow-test-":"rhtflow-")+"bp-expanded-"+state.user?.id;}
function bpExpanded(){try{return localStorage.getItem(bpOpenKey())==="true";}catch{return false;}}
function dashboard(){const a=active(),next=[...a].sort((a,b)=>(a.due_at||"9999").localeCompare(b.due_at||"9999"));return careerCard(state.gameProfile)+battlePassMarkup(battlePass,challengeReady,profileInfo(state.user,state.members,state.gameProfile).name,bpExpanded())+'<div class="cards">'+metric("Offene Aufgaben",a.length)+metric("Heute fällig",a.filter(today).length,"highlight")+metric("Überfällig",a.filter(overdue).length)+metric("Firmen",state.companies.length)+'</div><div class="panel"><h2>Deine nächsten Aufgaben</h2>'+list(next.slice(0,10),"Alles erledigt! Erstelle deine erste Aufgabe.")+"</div>";}
function entries(kind){let data=state.entries.filter(e=>e.kind===kind);
if(kind==="task"&&features.taskCompany)data=data.filter(e=>e.company_id===features.taskCompany);
if(kind==="task"&&features.taskProject)data=data.filter(e=>
 features.taskProject==="__none__"?!e.project_id:e.project_id===features.taskProject
);
data=data.filter(e=>(e.title+" "+e.description+" "+company(e.company_id)+" "+(e.project_id?features.projectName(e.project_id):"")).toLowerCase().includes(state.search.toLowerCase()));
if(kind==="task"&&state.filter!=="all")data=data.filter(e=>state.filter==="overdue"?overdue(e):e.status===state.filter);
data.sort((a,b)=>(a.due_at||"9999").localeCompare(b.due_at||"9999"));
return '<div class="toolbar tp-task-filter-toolbar">'+(kind==="task"?'<select id="task-company-filter" aria-label="Firma auswählen">'+features.optionCompanies(features.taskCompany,"Alle Firmen")+'</select><select id="task-project-filter" aria-label="Projekt auswählen">'+features.projectOptions(features.taskCompany,features.taskProject)+'</select>':'')+'<input id="search" placeholder="Titel, Firma oder Beschreibung suchen" value="'+esc(state.search)+'">'+(kind==="task"?'<select id="status-filter"><option value="all">Alle Status</option><option value="open">Offen</option><option value="done">Erledigt</option><option value="overdue">Überfällig</option></select>':"")+'<span class="counter">'+data.length+" Einträge</span></div>"+list(data);}
function solutionResults(){
 const filtered=filterSolutions(state.solutions,state.search,state.solutionCategory);
 return '<div class="panel"><h2>📖 Lösungsdatenbank</h2><p>Hier findest du dokumentierte Problemlösungen aus erledigten Aufgaben und Tickets.</p>'+
 '<div class="toolbar"><input id="search" type="search" aria-label="Lösungen durchsuchen" placeholder="Problem, Fehlermeldung oder Lösungsbegriff suchen …" value="'+esc(state.search)+'"><select id="solution-category-filter" aria-label="Lösungen nach Kategorie filtern">'+workCategoryOptions(state.solutionCategory,true)+'</select></div>'+
 '<p class="counter" style="margin-top:10px">'+filtered.length+' Lösungen gefunden</p></div>'+
 (filtered.length?filtered.map(s=>'<article class="item"><div class="meta"><span class="pill gold">'+companyLabel(uniqueCompanyByName(state.companies,s.company_name),s.company_name||"Ohne Firma")+'</span>'+workCategoryBadge(s.work_category)+(s.source_ticket_id!=null?'<span class="pill">Ticket #'+esc(s.source_ticket_id)+'</span>':'')+'<span>'+esc(fmt(s.updated_at))+'</span></div>'+
 '<h3>'+esc(s.problem_title)+'</h3><p class="muted">Erstellt von: '+memberLabel(s.owner_id,state.members?.find(m=>m.user_id===s.owner_id)?.display_name||"Ehemaliger Mitarbeiter")+'</p>'+
 (s.problem_description?'<p><strong>Problembeschreibung:</strong> '+esc(s.problem_description)+'</p>':'')+
 '<div style="border-left:3px solid var(--season-success,#e2af48);padding:12px;background:var(--season-raised,#242630);border-radius:9px"><strong>✔ Lösung</strong><p style="margin:8px 0 0;white-space:pre-wrap">'+esc(s.solution_text)+'</p></div>'+
 ((state.isAdmin||s.owner_id===state.user?.id)?'<div class="actions"><label>Kategorie ändern<select data-solution-category="'+esc(s.id)+'" aria-label="Kategorie der Lösung ändern">'+workCategoryOptions(workCategory(s.work_category))+'</select></label></div>':'')+solutionDeleteButton(s,state.isAdmin,esc)+'</article>').join(""):'<div class="empty">Noch keine passende Lösung gefunden. Erledige eine Aufgabe und dokumentiere ihre Lösung.</div>');
}
function toggleSolutionFields(){
 const enabled=$("solution-save-to-library").checked;
 $("solution-fields").classList.toggle("hidden",!enabled);
 $("solution-skip-note").classList.toggle("hidden",enabled);
 $("solution-text").required=enabled;
 $("solution-confirm").textContent=enabled?"Erledigen & Lösung speichern":"Nur erledigen";
}
$("solution-save-to-library").addEventListener("change",()=>{
 toggleSolutionFields();
 if($("solution-save-to-library").checked)$("solution-text").focus();
});
function openResolution(entry){
 if(!entry)return;
 $("solution-entry-id").value=entry.id;
 $("solution-problem-title").textContent=entry.title;
 $("solution-problem-category").textContent=workCategory(entry.work_category);
 $("solution-problem-description").textContent=entryPlainText(entry.description);
 const previousSolution=state.solutions.find(s=>s.source_entry_id===entry.id);
 $("solution-text").value=previousSolution?.solution_text||"";
 $("solution-save-to-library").checked=!!previousSolution;
 toggleSolutionFields();
 $("solution-dialog").showModal();
}
function companies(){return '<div class="toolbar"><button id="new-company" class="primary">+ Firma anlegen</button><span class="counter">'+state.companies.length+' gemeinsame Firmen</span></div><div class="grid2">'+(state.companies.map(c=>'<article class="item"><h3 class="company-badge">'+companyLabel(c)+'</h3>'+companyContactsMarkup(c)+'<span class="counter">'+state.entries.filter(e=>e.company_id===c.id&&e.kind==="task"&&e.status==="open").length+' eigene offene Aufgaben</span><div class="actions">'+companyEditButton(c)+(state.isAdmin?'<button data-company-delete="'+esc(c.id)+'" class="danger">Löschen</button>':'')+'</div></article>').join("")||'<div class="empty">Noch keine Firma angelegt.</div>')+"</div>";}
function invitePanel(){
 const admin=state.isAdmin?
 '<div class="panel"><h2>Benutzer einladen</h2><p>Nur du als Administrator kannst weitere Personen freischalten. Erstelle einen persönlichen Aktivierungscode und übergib ihn vertraulich. Neue Konten erhalten die Mitarbeiterrolle.</p>'+
 '<form id="invite-form"><label>Vor- und Nachname<input id="invite-name" required maxlength="120" autocomplete="off"></label><label>E-Mail-Adresse des neuen Benutzers<input type="email" id="invite-email" required autocomplete="off" placeholder="person@firma.at"></label><button class="primary" type="submit">Aktivierungscode erstellen</button></form>'+
 (state.inviteLink?'<div class="warning" style="margin-top:18px"><strong>Aktivierungscode erstellt</strong><p>Nur privat an die eingeladene Person übergeben. Der Code ist einmalig gültig.</p><input type="text" id="invite-share-link" readonly value="'+esc(state.inviteLink)+'"><button type="button" class="subtle" id="copy-invite-link" style="margin-top:10px">Aktivierungscode kopieren</button><button type="button" id="clear-invite-code">Code ausblenden</button></div>':'')+
 '<h3 style="margin-top:24px">Bisherige Einladungen</h3>'+
 (state.invites.length?state.invites.map(i=>'<p class="muted">'+esc(i.email)+' · '+esc(i.status==="sent"?"Gesendet":i.status==="pending"?"In Bearbeitung":"Fehlgeschlagen")+' · '+esc(fmt(i.created_at))+'</p>').join(""):'<p class="muted">Noch keine Einladungen</p>')+
 '</div>':"";

 return admin;
}
function settings(personalOnly=false){
 const own='<div class="panel"><h2>Dein Konto</h2><p class="muted">'+esc(state.user?.email||"")+
 '</p><p>Deine Firmen und Aufgaben sind durch Benutzerrechte geschützt. Neue Konten erhalten nur eingeladene Personen.</p></div>';
 const password='<div class="panel"><h2>Passwort festlegen oder ändern</h2><p>Nach der ersten Einladung hier dein Passwort erstellen. Das geht nur nach erfolgreicher Anmeldung über den Einladungslink.</p><form id="password-form"><label>Neues Passwort<input id="new-password" type="password" autocomplete="new-password" minlength="8" required></label><button class="subtle" type="submit">Passwort speichern</button></form></div>';
 const permission=typeof Notification==="undefined"?"Nicht unterstützt":Notification.permission==="granted"?"Erlaubt":Notification.permission==="denied"?"Blockiert":"Noch nicht erlaubt";
 const reminder='<div class="panel"><h2>🔔 Hintergrund-Push-Benachrichtigungen</h2>'+
 '<p>Erinnerungen werden im Hintergrund über Supabase versendet – auch wenn RHTFLOW geschlossen ist. Die Prüfung erfolgt ungefähr einmal pro Minute.</p>'+
 '<p class="muted">Browserberechtigung: <strong>'+esc(permission)+'</strong> · Hinterlegte Geräte: '+state.pushSubs.length+'</p>'+
 '<div class="settings-actions"><button class="primary" id="enable-notifications">Push auf diesem Gerät aktivieren</button>'+
 '<button class="subtle" id="test-notification">Echten Push testen</button><button class="subtle" id="disable-push">Auf diesem Gerät deaktivieren</button></div>'+
 '<p class="install-tip">iPhone: zuerst RHTFLOW über Safari zum Home-Bildschirm hinzufügen und die installierte App öffnen. Danach hier Push aktivieren.</p></div>';
 const install='<div class="panel"><h2>Als App installieren</h2><p>Auf iPhone: Safari → Teilen → Zum Home-Bildschirm. Auf Android: Chrome → App installieren.</p><button class="primary" id="install-app">App installieren</button><p class="install-tip">RHTFLOW – Zugang nur per Einladung</p></div>';
 const backup='<div class="panel"><h2>Datensicherung</h2><p>Firmen und Aufgaben als JSON sichern.</p><button class="subtle" id="export-json">Daten exportieren</button></div>';
 return own+'<div class="panel"><h2>Persönliches Menü</h2><p>Reihenfolge ändern und erlaubte Menüpunkte persönlich ein- oder ausblenden.</p><button type="button" id="tp-settings-menu" class="primary">Menü anpassen</button></div>'+password+reminder+install+(personalOnly?"":backup);
}
function render(){if(!state.user)return;profile.render();applyEquipment(document,inventory);if(state.view!=="account"&&!allowedMenu(state.view,state.isAdmin))state.view="dashboard";ticketCenter.setMenuVisible(state.view==="tickets");document.querySelectorAll("[data-view]").forEach(b=>b.classList.toggle("active",b.dataset.view===state.view));const names={dashboard:"Übersicht",career:"Karriere",tickets:"Tickets",mailinbox:"E-Mail-Eingang",sla:"SLA",statistics:"Statistikcenter",devices:"IT-Geräteverwaltung",inventory:"Inventar",admin:"Benutzerverwaltung",tasks:"Aufgaben",notes:"Notizen",solutions:"Lösungen",projects:"Projekte",documents:"Word-Dokumente",companies:"Firmen",settings:"Einstellungen",account:"Mein Konto"};
$("page-title").textContent=names[state.view];const menuArt=$("page-menu-art");if(menuArt&&Object.hasOwn(names,state.view)){const src="./icons/hd-"+state.view+".svg";const actualSrc=state.view==="account"?"./icons/hd-settings.svg":["inventory","statistics"].includes(state.view)?"./icons/hd-"+state.view+".avif":src;menuArt.dataset.seasonOriginal=actualSrc;if(menuArt.getAttribute("src")!==actualSrc)menuArt.src=actualSrc;}applySeasonDesign(document,seasonDesign,state.view,seasonBackgrounds);$("new-entry").style.display=state.view!=="mailinbox"&&showsEntryAction(state.view)?"block":"none";
// Preserve the admin season editor while background refreshes run.
if(state.view==="admin"&&state.isAdmin&&(seasonAdmin.editing()||bpSeasonAdmin.editing()||prestigeAdmin.editing())&&$("tp-season-admin")){applyMenu(document,menuPrefs,state.isAdmin,state.view);return;}
if(state.view==="sla"&&slaCenter.hasOpenDialog()){applyMenu(document,menuPrefs,state.isAdmin,state.view);return;}
if(state.view==="devices"&&devices.hasOpenDialog()){applyMenu(document,menuPrefs,state.isAdmin,state.view);return;}
// Keep the actual dialog DOM, including editor selection and FileList, during background refresh.
if(state.view==="tickets"&&ticketCenter.hasOpenDialog()){applyMenu(document,menuPrefs,state.isAdmin,state.view);return;}
if(state.view==="mailinbox"&&ticketCenter.hasOpenDialog()){applyMenu(document,menuPrefs,state.isAdmin,state.view);return;}
if(state.view==="tickets"&&ticketCenter.isChecklistSaving()&&$("tp-ticket-root")?.dataset.mode==="tickets"){applyMenu(document,menuPrefs,state.isAdmin,state.view);return;}
$("content").innerHTML=state.view==="dashboard"?dashboard():state.view==="career"?careerPage(state.gameProfile,state.gameEvents,esc,fmt,trophyCabinet(trophyItems,trophyFilter,trophyCategory,trophyFavorites,trophyError,trophySound)+ticketAwardsPanel(state.ticketAwards,state.closedTickets,ticketAchievementItems)+showcaseMarkup()):state.view==="inventory"?inventoryMarkup(inventory,inventoryReady,profileInfo(state.user,state.members,state.gameProfile).name,inventoryCategory,inventorySeason)+memberCosmetics.gallery(state.members,state.user.id)+testToolsMarkup(testArt,state.isAdmin,isTestBuild(cfg)):state.view==="devices"?devices.page():state.view==="sla"?slaCenter.page():state.view==="mailinbox"?mailInbox.page()+ticketCenter.page("mail-inbox"):state.view==="admin"?seasonAdmin.page()+adminCenter.page()+prestigeAdmin.page()+bpSeasonAdmin.page():["tickets","statistics"].includes(state.view)?ticketCenter.page(state.view):state.view==="tasks"?entries("task"):state.view==="notes"?entries("note"):state.view==="solutions"?solutionResults():state.view==="projects"?features.projectsPage():state.view==="documents"?features.documentsPage():state.view==="companies"?companies():settings(state.view==="account");
applyPrestigeIcons(document,prestigeState.icons);
if(state.view==="career"){bindTrophies();bindShowcases();syncShowcases();}
if(state.view==="tickets"){const deep=new URLSearchParams(location.search).get("ticket");ticketCenter.open(deep||"");if(deep){const url=new URL(location.href);url.searchParams.delete("ticket");history.replaceState(null,"",url)}}
if(state.view==="statistics")ticketCenter.open();
if(state.view==="devices")void devices.open();
if(state.view==="mailinbox")void mailInbox.open();
if(state.view==="sla")void slaCenter.open();
if(state.view==="admin"){adminCenter.open();seasonAdmin.open();prestigeAdmin.open();bpSeasonAdmin.open();}
applyMenu(document,menuPrefs,state.isAdmin,state.view);
if($("tp-settings-menu"))$("tp-settings-menu").onclick=()=>{if(menuReady)menuEditor.open(menuPrefs);else {notice("Menüeinstellungen konnten noch nicht geladen werden.");load().catch(fail);}};
const search=$("search");if(search)search.addEventListener("input",e=>{state.search=e.target.value;const pos=e.target.selectionStart;render();const n=$("search");n?.focus();n?.setSelectionRange(pos,pos);});
const solutionFilter=$("solution-category-filter");if(solutionFilter)solutionFilter.addEventListener("change",e=>{state.solutionCategory=validWorkCategory(e.target.value)?e.target.value:"";render();});
for(const select of document.querySelectorAll("[data-solution-category]"))select.addEventListener("change",async()=>{
 const row=state.solutions.find(s=>s.id===select.dataset.solutionCategory),value=select.value,u=state.user?.id;
 if(!row||!validWorkCategory(value)||!(state.isAdmin||row.owner_id===u)){select.value=workCategory(row?.work_category);return;}
 select.disabled=true;
 try{const {data,error}=await db.from("tp_solutions").update({work_category:value,updated_at:new Date().toISOString()}).eq("id",row.id).select("id");if(error)throw error;if(!data?.length)throw Error("Kategorie konnte nicht geändert werden.");if(state.user?.id===u){await load();notice("Kategorie der Lösung gespeichert.");}}
 catch(err){if(state.user?.id===u){select.value=workCategory(row.work_category);fail(err);}}finally{select.disabled=false;}
});
const filter=$("status-filter");if(filter){filter.value=state.filter;filter.addEventListener("change",e=>{state.filter=e.target.value;render()})}
const firmFilter=$("task-company-filter");if(firmFilter){firmFilter.value=features.taskCompany;firmFilter.addEventListener("change",e=>{
 features.taskCompany=e.target.value;
 if(features.taskProject!=="__none__"&&features.taskProject&&!state.projects.some(p=>p.id===features.taskProject&&(!features.taskCompany||p.company_id===features.taskCompany)))features.taskProject="";
 state.filter="open";render();
 });}
const projectFilter=$("task-project-filter");if(projectFilter){projectFilter.value=features.taskProject;projectFilter.addEventListener("change",e=>{
 features.taskProject=e.target.value;render();
 });}
}
function openCompany(c){companyEditor.open(c);}
const taskProjectSelector=createTaskProjectSelector({
 db,
 companySelect:$("entry-company"),
 kindSelect:$("entry-kind"),
 projectSelect:$("entry-project"),
 projectField:$("entry-project-field"),
 hint:$("entry-project-hint"),
 submitButton:$("entry-form").querySelector('button.primary'),
 onError:fail
});
const duePresets=installDueDatePresets(document);
const entryTextEditor=createEntryTextEditor($("entry-rich-editor"),$("entry-description"));
let taskEditorVersion=null;
const isColleagueTask=e=>!!e?.project_id&&e.kind==="task"&&e.owner_id!==state.user?.id;
async function saveColleagueTask(e,values){
 const r=await db.rpc("tp_project_edit_task",{p_entry:e.id,p_expected:e.updated_at,p_title:values.title,p_description:values.description,p_priority:values.priority,p_status:values.status,p_work_category:values.work_category,p_due_at:values.due_at});
 if(r.error)throw r.error;
 if(r.data!==e.id)throw Error("Aufgabe konnte nicht gespeichert werden.");
}
function openEntry(e){
 if(!state.companies.length){nav("companies");notice("Bitte zuerst eine Firma anlegen.");return;}
 const x=e||{};
 taskEditorVersion=x.id?{id:x.id,updatedAt:x.updated_at}:null;
 $("entry-id").value=x.id||"";
 $("entry-kind").value=x.kind||(state.view==="notes"?"note":"task");
 $("entry-category").value=validWorkCategory(x.work_category)?x.work_category:"";
 syncEntryCategory($("entry-kind").value,$("entry-category-field"),$("entry-category"));
 $("entry-title").value=x.title||"";
 entryTextEditor.open(x.description);
 $("entry-company").innerHTML=state.companies.map(c=>'<option value="'+c.id+'">'+esc(c.name)+"</option>").join("");
 $("entry-company").value=x.company_id||state.companies[0].id;
 const teammate=isColleagueTask(x)&&!!x.id;
 for(const key of ["entry-company","entry-kind","entry-remind"])$(key).disabled=teammate;
 if($("entry-remind").closest("label"))$("entry-remind").closest("label").hidden=teammate;
 taskProjectSelector.refresh(x.project_id||"",teammate);
 $("entry-priority").value=x.priority||"normal";
 $("entry-status").value=x.status||"open";
 $("entry-due").value=inDate(x.due_at);
 $("entry-remind").value=inDate(x.remind_at);
 duePresets.sync();
 $("entry-heading").textContent=x.id?"Eintrag bearbeiten":"Neuen Eintrag erstellen";
 features.setEntryAttachments(x.id||null);
 $("editor").showModal();
}
$(`entry-company`).addEventListener("change",()=>taskProjectSelector.refresh());
$(`entry-kind`).addEventListener("change",()=>{syncEntryCategory($("entry-kind").value,$("entry-category-field"),$("entry-category"));taskProjectSelector.refresh($("entry-project").value);});
$("new-entry").addEventListener("click",()=>openEntry());
document.querySelectorAll("[data-close]").forEach(b=>b.addEventListener("click",()=>b.closest("dialog").close()));
$("content").addEventListener("toggle",event=>{const target=event.target;if(target.id!=="tp-battlepass"||!target.isConnected||!state.user)return;try{localStorage.setItem(bpOpenKey(),String(target.open));}catch{}},true);
$("content").addEventListener("change",async event=>{
 if(event.target.matches?.("[data-inventory-season]")&&state.view==="inventory"&&state.user){inventorySeason=event.target.value;const section=$("tp-inventory-rewards");if(section){section.outerHTML=inventoryRewardsMarkup(inventory,profileInfo(state.user,state.members,state.gameProfile).name,inventoryCategory,inventorySeason);$("tp-inventory-season")?.focus();}return;}
 if(event.target.matches?.("[data-inventory-category]")&&state.view==="inventory"&&state.user){inventoryCategory=normalizeInventoryCategory(event.target.value,inventory);const section=$("tp-inventory-rewards");if(section){section.outerHTML=inventoryRewardsMarkup(inventory,profileInfo(state.user,state.members,state.gameProfile).name,inventoryCategory,inventorySeason);$("tp-inventory-category")?.focus();}return;}
 const input=event.target;if(!input.matches?.("[data-test-bp-art]"))return;
 const file=input.files?.[0];if(!file||!state.isAdmin||!testArt?.can_install||!state.user||state.view!=="inventory"||inventoryBusy||testArtBusy)return;
 const uid=state.user.id;testArtBusy=true;challengeRequest++;input.disabled=true;
 try{if(file.size>1200000)throw Error("Grafikpaket zu groß.");const cards=parseArtPack(await file.text());if(state.user?.id!==uid||!state.isAdmin)return;const art=await installTestArt(db,cards,isTestBuild(cfg));if(state.user?.id!==uid)return;testArt=art;testArtLoaded=true;applyPremiumArt(document,art);applyEquipment(document,inventory);if(state.view==="inventory")$("content").innerHTML=inventoryMarkup(inventory,inventoryReady,profileInfo(state.user,state.members,state.gameProfile).name,inventoryCategory,inventorySeason)+memberCosmetics.gallery(state.members,state.user.id)+testToolsMarkup(testArt,state.isAdmin,isTestBuild(cfg));notice("Premium-Visitenkarten installiert.");}
 catch(e){if(state.user?.id===uid)fail(e);}
 finally{if(state.user?.id===uid){testArtBusy=false;input.disabled=false;input.value="";}}
});
$("content").addEventListener("click",async event=>{const b=event.target.closest("button");if(!b)return;try{
 if(b.hasAttribute("data-open-inventory")){nav("inventory");return;}
 if(b.hasAttribute("data-inventory-refresh")){if(!inventoryBusy&&!testArtBusy&&state.user){testArtLoaded=false;await refreshCareerChallenges(state.user.id);}return;}
 if(b.hasAttribute("data-test-bp-preset")){
  if(!isTestBuild(cfg)||!state.isAdmin||!testArt?.can_install||!testArt?.test_unlocked||!state.user||inventoryBusy||testArtBusy||state.view!=="inventory")return;
  const uid=state.user.id;inventoryBusy=true;challengeRequest++;b.disabled=true;
  try{const rows=await testPreset(db,b.dataset.testBpPreset);if(state.user?.id!==uid)return;inventory=rows;inventoryReady=true;memberCosmetics.own(uid,inventory);applyEquipment(document,inventory);if(state.view==="inventory")$("content").innerHTML=inventoryMarkup(inventory,true,profileInfo(state.user,state.members,state.gameProfile).name,inventoryCategory,inventorySeason)+memberCosmetics.gallery(state.members,state.user.id)+testToolsMarkup(testArt,state.isAdmin,isTestBuild(cfg));notice("TEST-Ausrüstungsset aktiviert.");}
  finally{if(state.user?.id===uid){inventoryBusy=false;b.disabled=false;}}
  return;
 }
 if(b.hasAttribute("data-bp-equip")){
  if(inventoryBusy||testArtBusy||!state.user||state.view!=="inventory")return;
  const uid=state.user.id,[season,level]=b.dataset.bpEquip.split(":").map(Number),equip=b.dataset.bpActive!=="true";
  if(!Number.isInteger(season)||!Number.isInteger(level))return;
  inventoryBusy=true;challengeRequest++;b.disabled=true;
  try{const rows=await equipReward(db,season,level,equip);if(state.user?.id!==uid)return;inventory=rows;inventoryReady=true;memberCosmetics.own(uid,inventory);applyEquipment(document,inventory);if(state.view==="inventory")$("content").innerHTML=inventoryMarkup(inventory,true,profileInfo(state.user,state.members,state.gameProfile).name,inventoryCategory,inventorySeason)+memberCosmetics.gallery(state.members,state.user.id)+testToolsMarkup(testArt,state.isAdmin,isTestBuild(cfg));notice(equip?"Belohnung ausgerüstet.":"Belohnung abgelegt.");}
  finally{if(state.user?.id===uid){inventoryBusy=false;b.disabled=false;}}
  return;
 }
if("openCareer" in b.dataset){nav("career");return;}
if(b.id==="tp-enter-prestige"){openPrestigeDialog();return;}
if(b.id==="new-company")return openCompany();
if(b.dataset.edit)return openEntry(state.entries.find(e=>e.id===b.dataset.edit));
if(b.dataset.convert)return openEntry({...state.entries.find(e=>e.id===b.dataset.convert),kind:"task"});
if(b.dataset.companyEdit)return openCompany(state.companies.find(c=>c.id===b.dataset.companyEdit));
if(b.dataset.solutionDelete){
 const solution=state.solutions.find(s=>s.id===b.dataset.solutionDelete);
 if(!state.isAdmin||!solution||b.disabled)return;
 b.disabled=true;
 try{
  const removed=await deleteSolution({db,solution,isAdmin:state.isAdmin,confirmDelete:message=>confirm(message)});
  if(removed){notice("Lösung wurde gelöscht.");await load();}
 }finally{b.disabled=false;}
 return;
}
if(b.dataset.companyDelete){const c=state.companies.find(x=>x.id===b.dataset.companyDelete);if(!state.isAdmin||!c||!confirm("Gemeinsame Firma "+c.name+" löschen? Nur unbenutzte Firmen können gelöscht werden."))return;const {data,error}=await db.from("tp_companies").delete().eq("id",c.id).select("id");if(error?.code==="23503")return notice("Firma wird noch in Aufgaben, Projekten oder Tickets verwendet und kann nicht gelöscht werden.");if(error)throw error;if(!data?.length)return notice("Firma konnte nicht gelöscht werden.");return await load();}
if(b.dataset.delete){if(!state.entries.some(e=>e.id===b.dataset.delete&&e.owner_id===state.user?.id))return;if(!confirm("Diesen Eintrag endgültig löschen?"))return;const {error}=await db.from("tp_entries").delete().eq("id",b.dataset.delete);if(error)throw error;return await load();}
if(b.dataset.status){
 const x=state.entries.find(e=>e.id===b.dataset.status);
 if(!x)return;
 if(isColleagueTask(x)){await saveColleagueTask(x,{...x,status:x.status==="done"?"open":"done"});await load();notice("Projektaufgabe aktualisiert.");return;}
 if(x.status!=="done")return openResolution(x);
 const {error}=await db.from("tp_entries").update({status:"open",updated_at:new Date().toISOString()}).eq("id",x.id);
 if(error)throw error;
 notice("Aufgabe wurde wieder geöffnet. Die Lösung bleibt in der Wissensdatenbank.");
 return await load();
}
if(b.id==="clear-invite-code"){state.inviteLink=null;render();return;}
if(b.id==="copy-invite-link"){
 if(!state.isAdmin||!state.inviteLink)return;
 await navigator.clipboard.writeText(state.inviteLink);
 notice("Aktivierungscode kopiert. Nur privat weitergeben.");
 return;
}
if(b.id==="enable-notifications")return await enablePush();
if(b.id==="test-notification")return await testPush();
if(b.id==="disable-push")return await disablePush();
if(b.id==="install-app"){if(installPrompt){installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;}else notice("Im Browsermenü App installieren / Zum Home-Bildschirm wählen.");}
if(b.id==="export-json"&&state.isAdmin){const json=JSON.stringify({exported_at:new Date().toISOString(),companies:state.companies,entries:state.entries},null,2),url=URL.createObjectURL(new Blob([json],{type:"application/json"})),a=document.createElement("a");a.href=url;a.download="trummplaner-backup-"+new Date().toISOString().slice(0,10)+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
}catch(e){fail(e)}});
$("content").addEventListener("submit",async event=>{
 if(event.target.id==="invite-form"){
  event.preventDefault();
  if(!state.isAdmin)return notice("Keine Administratorberechtigung.");
  const name=$("invite-name").value.trim(),email=$("invite-email").value.trim().toLowerCase(),btn=event.target.querySelector('button[type="submit"]');
  btn.disabled=true;
  try{
   const {data:{session}}=await db.auth.getSession();
   if(!session?.access_token)throw new Error("Bitte neu anmelden.");
   const res=await fetch(cfg.supabaseUrl+"/functions/v1/tp-activation-invite",{
    method:"POST",
    headers:{"content-type":"application/json","apikey":cfg.supabasePublishableKey,"authorization":"Bearer "+session.access_token},
    body:JSON.stringify({email,name})
   });
   const body=await res.json().catch(()=>({error:"Ungültige Serverantwort"}));
   if(!res.ok)throw new Error(body.error||"Einladung fehlgeschlagen (HTTP "+res.status+")");
   state.inviteLink=typeof body.code==="string"?body.code:null;
   notice("Aktivierungscode für "+email+" erstellt. Bitte vertraulich weitergeben.");
   await load();
  }catch(err){fail(err)}
  finally{btn.disabled=false;}
 }
 if(event.target.id==="password-form"){
  event.preventDefault();
  const btn=event.target.querySelector('button[type="submit"]');
  btn.disabled=true;
  try{
   const pwd=$("new-password").value;
   if(pwd.length<8)throw new Error("Mindestens acht Zeichen verwenden.");
   const {error}=await db.auth.updateUser({password:pwd});
   if(error)throw error;
   $("new-password").value="";
   notice("Dein Passwort wurde gespeichert.");
  }catch(err){fail(err)}
  finally{btn.disabled=false;}
 }
});
$("tp-prestige-cancel").addEventListener("click",closePrestigeDialog);
$("tp-prestige-dialog").addEventListener("cancel",event=>{event.preventDefault();closePrestigeDialog();});
$("tp-prestige-confirm").addEventListener("click",async()=>{
 const button=$("tp-prestige-confirm");
 button.disabled=true;
 try{
  const before=playerRank(state.gameProfile);
  if(!before.ready)throw new Error("Prestige ist noch nicht freigeschaltet.");
  const {error}=await db.rpc("tp_game_enter_prestige");
  if(error)throw error;
  closePrestigeDialog();
  await load();
  const after=playerRank(state.gameProfile);
  notice(after.stage==="master"?
   "👑 Prestige-Meister freigeschaltet! Dein Weg bis Level 1000 beginnt.":
   "✦ Prestige "+after.prestige+" erreicht! Du startest wieder bei Level 1.");
 }catch(e){fail(e)}
 finally{button.disabled=false;}
});
$("solution-form").addEventListener("submit",async event=>{
 event.preventDefault();
 const entryId=$("solution-entry-id").value;
 const saveSolution=$("solution-save-to-library").checked;
 const solution=$("solution-text").value.trim();
 if(saveSolution&&solution.length<3)return notice("Bitte mindestens drei Zeichen für die Lösung eingeben.");
 const lastXpEventId=state.gameEvents[0]?.id||0;
 const submit=event.target.querySelector('button[type="submit"]');
 submit.disabled=true;
 try{
  if(saveSolution){
   const {error}=await db.rpc("tp_complete_task",{p_entry_id:entryId,p_solution:solution});
   if(error)throw error;
  }else{
   const {data,error}=await db.from("tp_entries")
    .update({status:"done",updated_at:new Date().toISOString()})
    .eq("id",entryId).eq("owner_id",state.user.id).eq("kind","task")
    .select("id").single();
   if(error)throw error;
   if(!data)throw new Error("Aufgabe wurde nicht gefunden.");
  }
  $("solution-dialog").close();
  await load();
  showTaskXp(entryId,lastXpEventId);
  notice(saveSolution
   ?"Aufgabe erledigt. Die Lösung ist jetzt in der Lösungsdatenbank durchsuchbar."
   :"Aufgabe erledigt – keine neue Lösung gespeichert.");
 }catch(err){fail(err)}
 finally{submit.disabled=false;}
});
// Company form is handled by createCompanyEditor.
$("entry-form").addEventListener("submit",async event=>{event.preventDefault();const description=entryTextEditor.read();if(description===null||taskProjectSelector.pending)return;const lastXpEventId=state.gameEvents[0]?.id||0;const id=$("entry-id").value,kind=$("entry-kind").value,values={owner_id:state.user.id,company_id:$("entry-company").value,title:$("entry-title").value.trim(),description,priority:$("entry-priority").value,status:$("entry-status").value,kind,work_category:kind==="task"?$("entry-category").value:null,project_id:kind==="task"?($("entry-project").value||null):null,due_at:kind==="note"?null:iso($("entry-due").value),remind_at:kind==="note"?null:iso($("entry-remind").value),reminder_sent_at:null,updated_at:new Date().toISOString()};if(kind==="task"&&!validWorkCategory(values.work_category))return notice("Bitte eine Kategorie auswählen.");if(values.remind_at&&!values.due_at)return notice("Bitte einen Fälligkeitstermin auswählen.");try{const current=id?state.entries.find(e=>e.id===id):null;if(id&&!current)throw Error("Der Eintrag ist nicht mehr verfügbar.");const teammate=isColleagueTask(current);if(teammate){if(taskEditorVersion?.id!==id)throw Error("Bitte Aufgabe erneut öffnen.");await saveColleagueTask({...current,updated_at:taskEditorVersion.updatedAt},values);}else{const r=id?await db.from("tp_entries").update(values).eq("id",id).select("id").single():await db.from("tp_entries").insert(values);if(r.error)throw r.error;}$("editor").close();await load();if(!teammate&&kind==="task"&&values.status==="done")showTaskXp(id||state.gameEvents[0]?.entry_id,lastXpEventId);notice("Eintrag gespeichert.");}catch(e){fail(e)}});
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();installPrompt=e;});
window.addEventListener("appinstalled",()=>{installPrompt=null;notice("RHTFLOW installiert.");});
const pushEndpoint=cfg.supabaseUrl+"/functions/v1/tp-background-push";
function decodeBase64Url(input){
 const value=input.replace(/-/g,"+").replace(/_/g,"/");
 const raw=atob(value+"=".repeat((4-value.length%4)%4));
 return Uint8Array.from(raw,c=>c.charCodeAt(0));
}
async function callPushApi(action){
 const {data:{session},error}=await db.auth.getSession();
 if(error||!session?.access_token)throw new Error("Bitte erneut anmelden.");
 const res=await fetch(pushEndpoint,{method:"POST",headers:{"Content-Type":"application/json","apikey":cfg.supabasePublishableKey,"Authorization":"Bearer "+session.access_token},body:JSON.stringify({action})});
 const result=await res.json().catch(()=>({error:"Keine gültige Serverantwort"}));
 if(!res.ok)throw new Error(result.error||"Push-Dienst meldet HTTP "+res.status);
 return result;
}
async function enablePush(){
 if(!("serviceWorker" in navigator)||!("PushManager" in window)||!("Notification" in window))throw new Error("Dein Browser unterstützt Web Push nicht.");
 const ios=/iPhone|iPad|iPod/.test(navigator.userAgent);
 const installed=window.matchMedia?.("(display-mode: standalone)").matches||navigator.standalone===true;
 if(ios&&!installed)throw new Error("Auf dem iPhone zuerst über Safari zum Home-Bildschirm hinzufügen und die installierte RHTFLOW-App öffnen.");
 const perm=await Notification.requestPermission();
 if(perm!=="granted")throw new Error("Benachrichtigungen sind nicht erlaubt. Bitte in den Browser-/Systemeinstellungen freigeben.");
 const reg=await navigator.serviceWorker.ready;
 const info=await fetch(pushEndpoint,{headers:{"apikey":cfg.supabasePublishableKey}}).then(r=>r.json());
 const configured=info.ready?info:await callPushApi("setup");
 const publicKey=configured.publicKey;
 if(!publicKey)throw new Error("Kein öffentlicher Push-Schlüssel verfügbar.");
 let subscription=await reg.pushManager.getSubscription();
 if(subscription){
  const key=subscription.options?.applicationServerKey;
  const existingKey=key?Array.from(new Uint8Array(key)):[];
  const wantedKey=Array.from(decodeBase64Url(publicKey));
  if(existingKey.length!==wantedKey.length||existingKey.some((x,i)=>x!==wantedKey[i])){
   await subscription.unsubscribe();
   subscription=null;
  }
 }
 if(!subscription)subscription=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:decodeBase64Url(publicKey)});
 const obj=subscription.toJSON();
 if(!obj.endpoint||!obj.keys?.auth||!obj.keys?.p256dh)throw new Error("Push-Gerätedaten sind unvollständig.");
 const infoDevice=(navigator.userAgent||"Browser").slice(0,220);
 const {error}=await db.from("tp_push_subscriptions").upsert({
  owner_id:state.user.id,endpoint:obj.endpoint,p256dh:obj.keys.p256dh,auth_secret:obj.keys.auth,device_name:infoDevice,updated_at:new Date().toISOString()
 },{onConflict:"endpoint"});
 if(error)throw error;
 await load();
 notice("Push für dieses Gerät aktiviert. Teste die Zustellung mit „Echten Push testen“.");
}
async function testPush(){
 if(!("Notification" in window)||Notification.permission!=="granted")throw new Error("Bitte Push auf diesem Gerät zuerst aktivieren.");
 const result=await callPushApi("test");
 notice(result.sent+" Push-Nachricht(en) an deine angemeldeten Geräte geschickt.");
}
async function disablePush(){
 if(!("serviceWorker" in navigator))throw new Error("Service Worker nicht verfügbar.");
 const reg=await navigator.serviceWorker.ready;
 const subscription=await reg.pushManager.getSubscription();
 if(!subscription)return notice("Auf diesem Gerät ist kein Push aktiviert.");
 const {error}=await db.from("tp_push_subscriptions").delete().eq("endpoint",subscription.endpoint);
 if(error)throw error;
 await subscription.unsubscribe();
 await load();
 notice("Hintergrund-Push auf diesem Gerät deaktiviert.");
}
setInterval(()=>{if(state.user&&!document.hidden&&navigator.onLine)load().catch(console.warn)},90000);
setInterval(()=>{if(!document.hidden)updateBpCountdown(document);},15000);
function resumeRewardInbox(){if(!state.user)return;bpXpDelivery.invalidate();load().catch(console.warn);}
window.addEventListener("online",resumeRewardInbox);
navigator.serviceWorker?.addEventListener("message",e=>{if(e.data?.type==="rhtflow-bp-reward-open"&&e.source===navigator.serviceWorker.controller)resumeRewardInbox();});
document.addEventListener("visibilitychange",()=>{if(!document.hidden)resumeRewardInbox();});
db.auth.onAuthStateChange((event,session)=>{
 if(event==="SIGNED_OUT"){mfaEpoch++;showApp(null);mfaLoginScreen();setMfaBusy(false);}
 else if(session?.user){setTimeout(()=>checkMfaAccess(),0);}
});
features.init();
installDictation(document,window);
window.addEventListener("tp-refresh-view",()=>render());
checkMfaAccess().finally(()=>startupScreen?.markSessionReady());
setInterval(()=>{if(state.user&&!document.hidden)checkMfaAccess();},30000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&state.user)checkMfaAccess();});
refreshSeason();
setInterval(()=>{if(!document.hidden&&navigator.onLine)refreshSeason();},90000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&navigator.onLine)refreshSeason();});
window.addEventListener("online",refreshSeason);
if("serviceWorker" in navigator)navigator.serviceWorker.addEventListener("controllerchange",()=>{seasonPwaRevision="";refreshSeason();});

installCompanySearch(document,id=>companyById(state.companies,id));
