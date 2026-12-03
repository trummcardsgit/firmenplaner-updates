import {rewardArtwork,artSource} from "./bp-art.js";
import {callingCardMarkup,profileFrameLevel,applyFrameArt,battlePassRewardKindLabel} from "./bp-inventory.js";
import {battlePassMarkup} from "./battlepass.js";
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export const rewardKinds=["Visitenkarte","Titel","Trophäe","Profilbildrahmen"];
const rarity={common:"Gewöhnlich",rare:"Selten",epic:"Episch",legendary:"Legendär"};
const slots={Visitenkarte:"banner",Titel:"title",Trophäe:"showcase",Profilbildrahmen:"frame"};
export const freshStudio=()=>({level:1,category:"all",view:"battlepass",device:"desktop",unlocked:30,protect:true,json:"",message:""});
export const studioReward=(r,draft)=>({...r,season_id:r.season_id||draft.id||2,slot:slots[r.kind]});
const validArt=(art,level)=>art===null||typeof art==="string"&&(art==="./icons/bp-winter-"+level+".svg"||art.length<=220000&&/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(art));
export function exportRewardPatch(rewards,protect=true){return JSON.stringify({format:"rhtflow-bp-rewards-v1",rewards:rewards.filter(r=>!protect||r.kind!=="Visitenkarte").map(({level,name,kind,rarity})=>({level,name,kind,rarity}))},null,2);}
export function importRewardPatch(text,rewards,protect=true){
 if(typeof text!=="string"||text.length>3500000)throw Error("Importdatei zu groß.");
 const p=JSON.parse(text);if(!p||p.format!=="rhtflow-bp-rewards-v1"||!Array.isArray(p.rewards)||p.rewards.length<1||p.rewards.length>30)throw Error("Ungültiges Battle-Pass-Paket.");
 const next=rewards.map(r=>({...r})),seen=new Set();
 for(const x of p.rewards){
  if(!x||!Number.isInteger(x.level)||seen.has(x.level)||Object.keys(x).some(k=>!["level","name","kind","rarity","art"].includes(k)))throw Error("Ungültige oder doppelte Stufe.");
  seen.add(x.level);const i=next.findIndex(r=>r.level===x.level);if(i<0)throw Error("Unbekannte Stufe "+x.level);
  const old=next[i],r={...old,...x};
  if(typeof r.name!=="string"||!r.name.trim()||r.name.trim().length>80||!rewardKinds.includes(r.kind)||!Object.hasOwn(rarity,r.rarity)||!validArt(r.art??null,r.level))throw Error("Ungültige Belohnung auf Stufe "+x.level);
  if(protect&&(old.kind==="Visitenkarte"||r.kind==="Visitenkarte")&&["name","kind","rarity","art"].some(k=>(old[k]??null)!==(r[k]??null)))throw Error("Visitenkarte auf Stufe "+x.level+" ist geschützt.");
  next[i]=r;
 }
 return next;
}
export function resizeRewards(draft,template,count,protect=true){
 if(!Number.isInteger(count)||count<1||count>30)throw Error("Bitte 1 bis 30 Stufen auswählen.");
 if(protect&&draft.rewards.some(r=>r.kind==="Visitenkarte"&&r.level>count))throw Error("Die Stufenzahl würde geschützte Visitenkarten entfernen.");
 return Array.from({length:count},(_,i)=>draft.rewards.find(r=>r.level===i+1)||template[i]);
}
const tile=(r,draft,level)=>'<button type="button" class="tp-studio-tile '+(Object.hasOwn(rarity,r.rarity)?r.rarity:"common")+'" data-bps-pick="'+r.level+'" aria-pressed="'+(r.level===level)+'"><small>STUFE '+r.level+'</small>'+rewardArtwork(studioReward(r,draft),"tp-studio-thumb")+'<strong>'+esc(r.name)+'</strong><span>'+esc(battlePassRewardKindLabel(r.kind))+'</span></button>';
export function studioMarkup(draft,ui,rewardForm,locked){
 const selected=draft.rewards.find(r=>r.level===ui.level)||draft.rewards[0];
 const opts=[["all","Alle Belohnungen"],...rewardKinds.map(k=>[k,battlePassRewardKindLabel(k)])];
 return '<section class="tp-bp-studio" data-bps-studio><div class="tp-studio-heading"><div><small>RHTFLOW · SEASON WORKSHOP</small><h3>Battle Pass Studio</h3><p>Wähle eine Stufe und bearbeite ihre Belohnung. Die Vorschau reagiert sofort.</p></div><span class="tp-studio-counter" data-bps-budget></span></div><div class="tp-studio-tools"><label>Kategorie<select data-bps-filter>'+opts.map(([k,l])=>'<option value="'+esc(k)+'"'+(ui.category===k?' selected':'')+'>'+esc(l)+'</option>').join("")+'</select></label><label class="tp-studio-protect"><input type="checkbox" data-bps-protect '+(ui.protect?'checked':'')+(locked?' disabled':'')+'> Visitenkarten schützen</label><small>Schützt vor Sammeländerungen und Löschen. Einzelne Visitenkarten können mit Bestätigung ersetzt werden.</small></div><div class="tp-studio-track" data-bps-track>'+draft.rewards.filter(r=>ui.category==="all"||ui.category===r.kind).map(r=>tile(r,draft,selected?.level)).join("")+'</div><div class="tp-studio-editor-grid"><div class="tp-studio-detail"><h4>Belohnung bearbeiten</h4><div data-bps-editor-fields>'+draft.rewards.map((r,i)=>rewardForm(r,i,selected?.level,ui.protect)).join("")+'</div></div><div class="tp-studio-preview"><h4>Live-Vorschau</h4><div class="tp-studio-tabs">'+[["battlepass","Battle Pass"],["inventory","Inventar"],["profile","Profil"]].map(([k,l])=>'<button type="button" data-bps-view="'+k+'" aria-pressed="'+(ui.view===k)+'">'+l+'</button>').join("")+'</div><div class="tp-studio-controls"><label>Vorschau-Stufe <input type="range" min="0" max="'+draft.rewards.length+'" value="'+Math.min(ui.unlocked,draft.rewards.length)+'" data-bps-progress><output data-bps-progress-label></output></label><label>Darstellung<select data-bps-device><option value="desktop"'+(ui.device==="desktop"?' selected':'')+'>Desktop</option><option value="mobile"'+(ui.device==="mobile"?' selected':'')+'>Smartphone</option></select></label></div><div class="tp-studio-stage" data-bps-stage></div><small>Beispielansicht – keine echten Freischaltungen oder XP-Änderungen.</small></div></div><details class="tp-studio-import"><summary>JSON-Import / Export · mehrere Belohnungen gleichzeitig bearbeiten</summary><p>Export enthält Namen, Kategorien und Seltenheiten. Beim Import bleiben Grafiken ohne explizites art-Feld erhalten. Geschützte Visitenkarten werden nicht verändert.</p><textarea data-bps-json rows="6" aria-label="Battle-Pass-JSON" placeholder="JSON-Paket einfügen …">'+esc(ui.json)+'</textarea><div class="tp-studio-tabs"><button type="button" data-bps-export>Metadaten exportieren</button><button type="button" data-bps-import>JSON übernehmen</button></div><p data-bps-json-message role="status">'+esc(ui.message)+'</p></details></section>';
}
export function updateStudio(el,draft,ui,{track=true}={}){
 const studio=el.querySelector("[data-bps-studio]");if(!studio)return;
 const visible=draft.rewards.filter(r=>ui.category==="all"||ui.category===r.kind);
 if(!visible.some(r=>r.level===ui.level))ui.level=visible[0]?.level||null;
 const selected=draft.rewards.find(r=>r.level===ui.level);
 if(track)studio.querySelector("[data-bps-track]").innerHTML=visible.length?visible.map(r=>tile(r,draft,ui.level)).join(""):'<p>Keine Belohnungen in dieser Kategorie.</p>';
 for(const row of studio.querySelectorAll("[data-bps-reward-row]"))row.hidden=Number(row.dataset.bpsRewardRow)!==ui.level;
 const bytes=new TextEncoder().encode(JSON.stringify(draft)).length;
 studio.querySelector("[data-bps-budget]").textContent=(bytes/1000000).toFixed(2)+" / 3,50 MB";
 studio.querySelector("[data-bps-budget]").classList.toggle("tp-studio-over",bytes>3500000);
 const max=draft.rewards.length,level=Math.max(0,Math.min(max,Number(ui.unlocked)||0));
 studio.querySelector("[data-bps-progress]").max=String(max);
 studio.querySelector("[data-bps-progress-label]").textContent=level+" / "+max;
 for(const b of studio.querySelectorAll("[data-bps-view]"))b.setAttribute("aria-pressed",String(b.dataset.bpsView===ui.view));
 const stage=studio.querySelector("[data-bps-stage]");stage.classList.toggle("tp-studio-mobile",ui.device==="mobile");
 const rewards=draft.rewards.map(r=>({...studioReward(r,draft),unlocked:r.level<=level,equipped:false}));
 if(ui.view==="battlepass"){
  const xp=Math.max(100,Math.min(5000,Number(draft.xp_per_level)||1000));
  const html=battlePassMarkup({available:true,active:true,days_left:30,season_id:draft.id||2,name:draft.name,starts:draft.starts,ends:draft.ends,level_count:max,xp_per_level:xp,xp:level*xp,level,daily_bonus:draft.daily_bonus,weekly_bonus:draft.weekly_bonus,rewards,challenges:draft.missions.map(m=>({...m,period:m.period_kind,progress:0,earned:false}))},true,"Testprofil",true);
  stage.innerHTML=html.replace('id="tp-battlepass"','data-studio-preview-pass').replaceAll("data-open-inventory","disabled aria-disabled=\"true\"");
  stage.querySelectorAll("button").forEach(b=>b.disabled=true);
  const chosen=stage.querySelectorAll(".tp-bp-track .tp-bp-reward")[Math.max(0,(selected?.level||1)-1)];if(chosen)chosen.classList.add("tp-studio-highlight");
 }else if(ui.view==="inventory"){
  const list=rewards.filter(r=>r.unlocked&&(ui.category==="all"||r.kind===ui.category));
  stage.innerHTML='<div class="tp-bp"><div class="tp-bp-hero"><h3>Mein Inventar</h3><small>'+list.length+' freigeschaltete Belohnungen</small></div><div class="tp-studio-inventory">'+list.map(r=>'<article class="tp-bp-reward '+(Object.hasOwn(rarity,r.rarity)?r.rarity:"common")+' unlocked"><small>STUFE '+r.level+'</small>'+(r.kind==="Visitenkarte"?callingCardMarkup("Testprofil",{banner:r}):rewardArtwork(r))+'<strong>'+esc(r.name)+'</strong><small>'+esc(battlePassRewardKindLabel(r.kind))+'</small></article>').join("")+'</div>'+(list.length?"":"<p>Bei dieser Vorschau-Stufe noch nichts freigeschaltet.</p>")+'</div>';
 }else{
  const equipped={};for(const r of rewards.filter(r=>r.unlocked))equipped[r.slot]=r;
  if(selected){const r=studioReward(selected,draft);equipped[r.slot]=r;}
  stage.innerHTML='<div class="tp-studio-profile"><small>VISITENKARTE · TESTPROFIL</small>'+callingCardMarkup("Testprofil",equipped)+'<div class="tp-studio-profile-cosmetics"><div class="tp-studio-avatar tp-profile-picture" role="img" aria-label="Beispielprofilbild">TP</div><div><strong>Testprofil</strong><small>Prestige 4 · Level 42</small><small>'+esc(equipped.title?.name||"Kein Titel")+'</small></div></div><div class="tp-studio-profile-items">'+Object.entries(equipped).map(([slot,r])=>'<article class="tp-bp-reward '+(Object.hasOwn(rarity,r.rarity)?r.rarity:"common")+' unlocked"><small>'+esc(battlePassRewardKindLabel(r.kind))+'</small>'+rewardArtwork(r)+'<strong>'+esc(r.name)+'</strong></article>').join("")+'</div></div>';
  const avatar=stage.querySelector(".tp-studio-avatar");applyFrameArt(avatar,equipped);
 }
}
