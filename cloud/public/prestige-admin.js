import {prestigeKeys,prestigeLabel,rankIconMarkup,prestigeConfig,validPrestigeArt} from "./prestige-icons.js";
import {convertSeasonImage} from "./season-design.js";
const rootId="tp-prestige-admin";
const changed=(a,b)=>prestigeKeys.some(k=>(a[k]||null)!==(b[k]||null));
const rankInfo=k=>k==="recruit"?"Level 1–55 · Karrierebeginn":k==="master"?"Nach Prestige 10 · Level 55–1000":"Level 1–55 · Prestige "+k;
export function prestigeAdminMarkup({draft=null,selected="recruit",busy=false,error=""}={}){
 const heading='<div class="tp-prestige-studio-header"><div><small>RHTFLOW · KARRIERE-DESIGN</small><h2>Prestige-Verwaltung</h2><p>Rekrut, Prestige 1–10 und Prestige-Meister unabhängig vom Season-Design gestalten.</p></div></div>';
 if(!draft)return heading+'<button type="button" class="primary" data-pi-open'+(busy?' disabled':'')+'>'+(busy?'Symbole werden geladen …':'Prestige-Editor öffnen')+'</button>'+(error?'<p role="status">Die Prestige-Konfiguration konnte nicht geladen werden. Bitte erneut versuchen.</p>':'');
 const custom=prestigeKeys.filter(k=>draft.icons[k]).length;
 const cells=prestigeKeys.map(k=>'<button type="button" class="tp-pi-tile" data-pi-select="'+k+'" aria-pressed="'+(k===selected)+'"><span class="tp-pi-tile-art">'+rankIconMarkup(k,draft.icons,true)+'</span><strong>'+prestigeLabel(k)+'</strong><small>'+(draft.icons[k]?'Eigenes Symbol':'Standard')+'</small></button>').join("");
 const selectedArt=rankIconMarkup(selected,draft.icons,true);
 return heading+'<fieldset class="tp-pi-fields"'+(busy?' disabled':'')+'><div class="tp-pi-toolbar"><span>'+custom+' / 12 eigene Symbole</span><button type="button" data-pi-reset-all'+(!custom?' disabled':'')+'>Alle Standard-Icons wiederherstellen</button></div><div class="tp-pi-grid">'+cells+'</div><div class="tp-pi-workspace"><div class="tp-pi-edit"><h3>'+prestigeLabel(selected)+'</h3><div class="tp-pi-large">'+selectedArt+'</div><label class="tp-pi-upload">Symbol hochladen<input type="file" data-pi-file accept="image/png,image/jpeg,image/webp,image/avif"></label><small>Empfohlen: quadratisches Bild, 512 × 512 Pixel, transparenter Hintergrund. PNG, JPG, WebP oder AVIF bis 10 MB. Die Grafik wird auf maximal 512 Pixel und 200.000 Zeichen optimiert.</small><button type="button" data-pi-reset-one'+(!draft.icons[selected]?' disabled':'')+'>Originalsymbol wiederherstellen</button></div><div class="tp-pi-previews"><h3>Live-Vorschau</h3><div class="tp-game-hero tp-pi-hero"><div class="tp-game-hero-main"><span class="tp-game-kicker">KARRIERE · VORSCHAU</span><div class="tp-game-rank-seal">'+selectedArt+'</div><div><h2>'+prestigeLabel(selected)+'</h2><small>'+rankInfo(selected)+'</small></div></div></div><div class="tp-game-mini tp-pi-mini"><span class="tp-game-mini-seal">'+selectedArt+'</span><span class="tp-game-mini-body"><span class="tp-game-kicker">DEINE KARRIERE</span><strong>'+prestigeLabel(selected)+' · Level 12</strong><small>Vorschau der Übersicht</small></span></div><div class="tp-pi-lock-preview"><div class="tp-prestige-badge unlocked">'+selectedArt+'<b>Freigeschaltet</b></div><div class="tp-prestige-badge">'+selectedArt+'<b>Gesperrt</b></div></div><small>Die Vorschau verändert weder Level noch XP. Menü-Icons und Season-Designs bleiben unverändert.</small></div></div><div class="tp-pi-actions"><button type="button" class="primary" data-pi-save>Symbole speichern</button><button type="button" data-pi-cancel>Schließen</button></div></fieldset>';
}
export function createPrestigeAdmin({document,db,userId,isAdmin,notice=()=>{},fail=()=>{},onSaved=()=>{},convert=convertSeasonImage}){
 let draft=null,baseline={},selected="recruit",busy=false,error="",generation=0;
 const root=()=>document.getElementById(rootId);
 const current=(u,g)=>u&&u===userId()&&g===generation&&isAdmin();
 const markup=()=>prestigeAdminMarkup({draft,selected,busy,error});
 const draw=()=>{const el=root();if(el&&isAdmin())el.innerHTML=markup();};
 const rpc=async(name,args)=>{const {data,error}=await db.rpc(name,args);if(error)throw error;return prestigeConfig(data);};
 const reset=()=>{generation++;draft=null;baseline={};selected="recruit";busy=false;error="";};
 async function start(){
  if(!isAdmin()||!userId()||busy||draft)return;
  const u=userId(),g=++generation;busy=true;error="";draw();
  try{const data=await rpc("tp_prestige_icons_get",{p_revision:null});if(current(u,g)){draft=data;baseline={...data.icons};selected="recruit";}}
  catch(e){if(current(u,g)){error="load";fail(e);}}
  finally{if(current(u,g)){busy=false;draw();}}
 }
 async function save(){
  if(!draft||busy||!isAdmin())return;
  if(!changed(draft.icons,baseline)){notice("Keine Änderungen vorhanden.");return;}
  if(!document.defaultView.confirm("Neue Rang-Icons für alle Mitarbeiter übernehmen?"))return;
  const u=userId(),g=generation,target=draft;busy=true;draw();
  try{const data=await rpc("tp_admin_prestige_icons",{p_revision:target.revision,p_icons:target.icons});if(current(u,g)&&draft===target){draft=data;baseline={...data.icons};onSaved(data);notice("Prestige-Symbole gespeichert.");}}
  catch(e){if(current(u,g))fail(e);}
  finally{if(current(u,g)){busy=false;draw();}}
 }
 function open(){
  const el=root();if(!el||!isAdmin())return;
  el.onclick=ev=>{
   const b=ev.target.closest("button");if(!b||busy||!isAdmin()||!userId())return;
   if(b.hasAttribute("data-pi-open")){void start();return;}
   if(!draft)return;
   if(b.hasAttribute("data-pi-select")&&prestigeKeys.includes(b.dataset.piSelect)){selected=b.dataset.piSelect;draw();}
   else if(b.hasAttribute("data-pi-reset-one")){delete draft.icons[selected];draw();}
   else if(b.hasAttribute("data-pi-reset-all")){if(document.defaultView.confirm("Alle 12 Originalsymbole wiederherstellen?")){draft.icons={};draw();}}
   else if(b.hasAttribute("data-pi-cancel")){if(!changed(draft.icons,baseline)||document.defaultView.confirm("Ungespeicherte Änderungen verwerfen?")){reset();draw();}}
   else if(b.hasAttribute("data-pi-save"))void save();
  };
  el.onchange=async ev=>{
   const input=ev.target;if(!input.matches("[data-pi-file]")||!input.files?.[0]||busy||!draft||!isAdmin())return;
   const file=input.files[0],k=selected,u=userId(),g=generation,target=draft;busy=true;draw();
   try{const src=await convert(file,"prestige");if(!validPrestigeArt(src))throw Error("Das Symbol konnte nicht als gültiges WebP gespeichert werden.");if(current(u,g)&&draft===target)draft.icons[k]=src;}
   catch(e){if(current(u,g))fail(e);}
   finally{if(current(u,g)){busy=false;draw();}}
  };
 }
 return {page:()=>'<section id="'+rootId+'" class="tp-ticket-panel">'+markup()+'</section>',open,reset,editing:()=>!!draft||busy};
}
