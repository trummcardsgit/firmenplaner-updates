import {colorLabels,defaults,colorKeys,cleanPalette,resolvePalette,applyPalette,presets,parsePalette,paletteJSON,isColor} from "./season-palette.js";
import {paletteEditorMarkup,renderThemePreview} from "./season-preview.js";
import {inspectWebp} from "./bp-art.js";
import {backgroundKey,backgroundKeys,backgroundPath,prepareSeasonBackground,seasonDisplayAssets,loadSeasonBackgrounds,disposeSeasonBackgrounds,uploadSeasonBackgrounds,removeSeasonBackgrounds} from "./season-backgrounds.js";
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export const views={dashboard:"Übersicht",career:"Karriere",tickets:"Tickets",statistics:"Statistikcenter",inventory:"Inventar",tasks:"Aufgaben",notes:"Notizen",solutions:"Lösungen",projects:"Projekte",documents:"Word-Dokumente",companies:"Firmen",devices:"IT-Geräteverwaltung",admin:"Benutzerverwaltung",settings:"Einstellungen"};
export const assetLabels={logo:"RHTFLOW-Logo (Login und Seitenleiste)",appIcon:"App-Icon (PWA, Browser, Taskleiste)",background:"Oberflächen-Hintergrund",battlepass:"Battle-Pass-Hintergrund",space:"My Space – Menü-Icon",careercenter:"Karrierecenter – Menü-Icon",...views,settings:"Einstellungen / Verwaltung – Menü-Icon"};
const isImage=v=>typeof v==="string"&&v.length<=260000&&/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(v);
// Keep the established server-side 260,000-character asset and 4 MB package limits.
const animatedBackgroundMax=190000,webpPrefix="data:image/webp;base64,";
export function seasonBackgroundInfo(src){
 if(!isImage(src))return null;
 try{const bytes=Uint8Array.from(atob(src.slice(webpPrefix.length)),c=>c.charCodeAt(0));const info=inspectWebp(bytes);return info.animated?info:null;}catch{return null;}
}
export async function preserveAnimatedSeasonBackground(file,key){
 if(!backgroundKey(key)||file?.type!=="image/webp")return null;
 if(file.size>10000000)throw Error("Bilddatei ist zu groß.");
 const bytes=new Uint8Array(await file.arrayBuffer()),info=inspectWebp(bytes);
 if(!info.animated)return null;
 if(bytes.length>animatedBackgroundMax)throw Error("Animierter Hintergrund ist zu groß. Bitte als animiertes WebP mit höchstens 190 KB optimieren. Die Animation wird nicht in ein Standbild umgewandelt.");
 if(info.width>1920||info.height>1920||info.width*info.height>1920*1080||info.frames>600)throw Error("Animierter Hintergrund: maximal 1920 × 1080 Pixel (auch Hochformat), 600 Einzelbilder. Bitte extern optimieren.");
 let binary="";for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
 const result=webpPrefix+btoa(binary);
 if(!isImage(result))throw Error("Animierter Hintergrund überschreitet das Speicherlimit.");
 return result;
}
// PNG and AVIF are supported as stills, not silently flattened animations.
export function isUnsupportedAnimatedBackground(bytes,type){
 const b=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes),v=new DataView(b.buffer,b.byteOffset,b.byteLength);
 const tag=i=>String.fromCharCode(...b.subarray(i,i+4));
 if(type==="image/apng"||type==="image/gif")return true;
 if(type==="image/png"&&b.length>=8&&b[0]===137&&tag(1)==="PNG\r"&&b[5]===10&&b[6]===26&&b[7]===10){
  for(let p=8;p+12<=b.length;){const n=v.getUint32(p),end=p+12+n;if(end>b.length)break;if(tag(p+4)==="acTL")return true;if(tag(p+4)==="IEND")break;p=end;}
 }
 if(type==="image/avif"&&b.length>=16&&tag(4)==="ftyp"){
  const end=Math.min(v.getUint32(0),b.length);
  for(let p=8;p+4<=end;p+=4)if(p!==12&&tag(p)==="avis")return true;
 }
 return false;
}
function backgroundInfoMarkup(src,info=null){
 const i=info?.animated?info:seasonBackgroundInfo(src);return i?'<small class="tp-season-animation-info">▶ Animation erhalten · '+i.frames+' Einzelbilder · '+(i.duration/1000).toLocaleString("de-AT",{maximumFractionDigits:2})+' s · '+(i.loop===0?"Endlosschleife":"Wiederholungen: "+i.loop)+' · '+(i.bytes/1000).toLocaleString("de-AT",{maximumFractionDigits:1})+' KB</small>':'';
}
export function cleanDesign(d){
 if(!d||typeof d!=="object")return null;
 return {name:String(d.name||"").slice(0,80),assets:Object.fromEntries(Object.keys(assetLabels).filter(k=>isImage(d.assets?.[k])||(backgroundKey(k)&&backgroundPath(d.assets?.[k],k))).map(k=>[k,d.assets[k]])),palette:cleanPalette(d.palette)};
}
export function applySeasonDesign(doc,design,view,backgrounds={}){
 const d=cleanDesign(design),a=seasonDisplayAssets(d?.assets||{},backgrounds),p=d?.palette||{},root=doc.documentElement;
 root.classList.toggle("tp-season-active",!!d);
 applyPalette(root,d?p:null);
 // Expose the same validated inventory menu asset to all current/future Battle Pass buttons.
 for(const k of ["background","battlepass","inventory"]){const property="--season-art-"+k,src=a[k]?'url("'+a[k]+'")':"";if(root.style.getPropertyValue(property)!==src){if(src)root.style.setProperty(property,src);else root.style.removeProperty(property);}}
 root.classList.toggle("tp-season-background",!!a.background);root.classList.toggle("tp-season-battlepass",!!a.battlepass);
 for(const el of doc.querySelectorAll("img.brand,img.auth-logo")){
  if(!el.dataset.seasonDefault)el.dataset.seasonDefault=el.getAttribute("src");
  const src=a.logo||el.dataset.seasonDefault;if(el.getAttribute("src")!==src)el.src=src;
 }
 for(const b of doc.querySelectorAll("#nav button[data-view],.bottom-nav button[data-view],#tp-mobile-menu-groups button[data-view],#nav button[data-menu-group=\"space\"],.bottom-nav button[data-menu-group=\"space\"],#nav button[data-menu-group=\"careercenter\"],.bottom-nav button[data-menu-group=\"careercenter\"],#nav button[data-menu-group=\"management\"],.bottom-nav button[data-menu-group=\"management\"]")){
  let icon=b.querySelector(".tp-season-nav-icon"),original=b.firstElementChild;const src=a[b.dataset.view||(b.dataset.menuGroup==="management"?"settings":b.dataset.menuGroup)];
  if(src){if(!icon){icon=doc.createElement("img");icon.className="tp-season-nav-icon";icon.alt="";icon.setAttribute("aria-hidden","true");original?.classList.add("tp-season-original-hidden");b.prepend(icon);}if(icon.getAttribute("src")!==src)icon.src=src;}
  else{icon?.remove();b.querySelector(".tp-season-original-hidden")?.classList.remove("tp-season-original-hidden");}
 }
 const header=doc.getElementById("page-menu-art");if(header&&view&&Object.hasOwn(views,view)){const src=a[view]||"./icons/hd-"+view+(["inventory","statistics"].includes(view)?".avif":".svg");const target=a[view]||header.dataset.seasonOriginal||src;if(header.getAttribute("src")!==target)header.src=target;}
 const meta=doc.querySelector('meta[name="theme-color"]');if(meta)meta.content=p.background||"#201735";
 const favicon=doc.querySelector('link[rel="icon"]');if(favicon){if(!favicon.dataset.seasonDefault)favicon.dataset.seasonDefault=favicon.getAttribute("href");favicon.href=a.appIcon||favicon.dataset.seasonDefault;}
}
async function decodeImage(src){const img=new Image();img.src=src;await img.decode();return img;}
// Leave headroom for base64 and the full 19-image design package.
const importTarget=200000;
export function encodeSeasonImage(img,key,canvas,target=importTarget){
 const limit=key==="logo"?1000:["background","battlepass"].includes(key)?1200:512;
 const width=img.naturalWidth||img.width,height=img.naturalHeight||img.height;
 if(!width||!height||width*height>40000000)throw Error("Bildauflösung zu groß oder ungültig.");
 let edge=Math.min(limit,Math.max(width,height));
 const ctx=canvas.getContext("2d");if(!ctx)throw Error("Bildverarbeitung im Browser nicht verfügbar.");
 while(true){
  const scale=edge/Math.max(width,height);
  canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
  ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
  for(const q of [.9,.8,.7,.55,.4]){
   const src=canvas.toDataURL("image/webp",q);
   if(!src.startsWith("data:image/webp;base64,"))throw Error("Dieser Browser unterstützt den WebP-Export nicht.");
   if(src.length<=target&&isImage(src))return src;
  }
  if(edge<=96)break;
  edge=Math.max(96,Math.floor(edge*.78));
 }
 throw Error("Grafik kann auch bei reduzierter Auflösung nicht ausreichend komprimiert werden.");
}
function readImageFile(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error("Bilddatei konnte nicht gelesen werden."));r.readAsDataURL(file);});}
export async function convertSeasonImage(file,key){
 if(backgroundKey(key)&&["image/gif","image/apng"].includes(file?.type))throw Error("Bitte Animation als animiertes WebP hochladen (max. 190 KB). GIF/APNG werden nicht in Standbilder umgewandelt.");
 if(!file||file.size>10000000||!["image/png","image/jpeg","image/webp","image/avif"].includes(file.type))throw Error("Bitte PNG, JPG, WebP oder AVIF bis 10 MB wählen.");
 if(backgroundKey(key)){
  const animated=await preserveAnimatedSeasonBackground(file,key);
  if(animated){await decodeImage(animated);return animated;}
  if(["image/png","image/avif"].includes(file.type)&&isUnsupportedAnimatedBackground(await file.arrayBuffer(),file.type))throw Error("Bitte Animation als animiertes WebP hochladen (max. 190 KB). Die Originaldatei wurde nicht verändert.");
 }
 const url=URL.createObjectURL(file);
 try{
  const img=await decodeImage(url);
  const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
  if(!w||!h||w*h>40000000)throw Error("Bildauflösung zu groß oder ungültig.");
  const limit=key==="logo"?1000:["background","battlepass"].includes(key)?1200:512;
  // Already optimized WebP: retain the exact artwork and transparency.
  if(file.type==="image/webp"&&Math.max(w,h)<=limit&&file.size<=164000){
   const src=await readImageFile(file);if(isImage(src)&&src.length<=importTarget)return src;
  }
  return encodeSeasonImage(img,key,document.createElement("canvas"));
 }finally{URL.revokeObjectURL(url);}
}
const today=()=>{const p=Object.fromEntries(new Intl.DateTimeFormat("en",{timeZone:"Europe/Vienna",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()).map(x=>[x.type,x.value]));return p.year+"-"+p.month+"-"+p.day;};
const endMonth=d=>{const x=new Date(d+"T12:00:00Z");x.setUTCDate(x.getUTCDate()+30);return x.toISOString().slice(0,10);};
export function seasonAdminMarkup(rows,draft=null,busy=false,backgrounds={},usage=null){
 const art=seasonDisplayAssets(cleanDesign(draft)?.assets||{},backgrounds);
 const size=n=>(Math.max(0,Number(n)||0)/1000000).toLocaleString("de-AT",{maximumFractionDigits:2})+" MB";
 const storageInfo='<div class="tp-season-storage-status" role="status"><span>'+(usage?'Hintergrundspeicher: <b>'+size(usage.bytes)+'</b> · '+(Number(usage.files)||0)+' Dateien · '+(Number(usage.reclaimable)||0)+' nicht mehr benötigt':'Hintergrundspeicher: Auslastung noch nicht verfügbar')+'</span><button type="button" class="subtle" data-season-cleanup>Speicher aufräumen</button><span>'+(usage?.tickets?'Ticket-Anhänge: <b>'+size(usage.tickets.bytes)+'</b> · '+(Number(usage.tickets.files)||0)+' Dateien':'Ticket-Anhänge: Auslastung noch nicht verfügbar')+'</span></div>';
 const both=draft&&backgroundKeys.some(k=>draft.assets[k])?'<button type="button" class="danger" data-season-delete-background="both">Beide Hintergründe löschen</button>':'';
 const list=rows.map(r=>'<div class="tp-season-row"><div><b>'+esc(r.name)+'</b><small>'+esc(r.starts)+' bis '+esc(r.ends)+' (Ende exklusiv) · '+(r.published?"Veröffentlicht":"Entwurf")+'</small></div><button type="button" data-season-edit="'+Number(r.id)+'">Bearbeiten</button>'+(r.published?'<button type="button" data-season-disable="'+Number(r.id)+'">Deaktivieren</button>':'')+'</div>').join("");
 const editor=draft?'<form id="tp-season-form"><h3>'+esc(draft.id?"Design bearbeiten":"Neue Season")+'</h3><label>Name<input name="name" required maxlength="80" value="'+esc(draft.name)+'"></label><div class="tp-season-dates"><label>Start<input type="date" name="starts" required value="'+esc(draft.starts)+'"></label><label>Ende (00:00 Uhr)<input type="date" name="ends" required value="'+esc(draft.ends)+'"></label></div>'+paletteEditorMarkup(draft.palette)+'<h3>Grafiken</h3><p>Fehlende Grafiken verwenden das Originaldesign. Oberflächen- und Battle-Pass-Hintergründe: statische oder animierte WebP-Dateien bis 5 MB, separat im Dateispeicher. Animation, Einzelbilder, Dauer und Schleife bleiben unverändert. Andere statische Bilder werden bei Bedarf in WebP umgewandelt. Keine externen URLs.</p><div class="tp-season-assets">'+Object.entries(assetLabels).map(([k,label])=>'<div><b>'+esc(label)+'</b><div class="tp-season-thumb" data-season-thumb="'+k+'">'+(art[k]?'<img alt="" src="'+esc(art[k])+'">':draft.assets[k]?'Vorschau nicht verfügbar':'Standard')+'</div>'+(backgroundKey(k)?'<small>Hintergrund: max. 5 MB, Full HD (1920 × 1080, auch Hochformat), 600 Einzelbilder.</small>'+backgroundInfoMarkup(draft.assets[k],backgrounds[k]?.info):'')+'<input type="file" data-season-file="'+k+'" accept="image/png,image/jpeg,image/webp,image/avif" aria-label="'+esc(label)+'">'+(backgroundKey(k)?(draft.assets[k]?'<button type="button" class="danger" data-season-delete-background="'+k+'">Hintergrund dauerhaft löschen</button>':''):'<button type="button" data-season-clear="'+k+'">Standard verwenden</button>')+'</div>').join("")+'</div>'+both+'<label class="tp-ticket-check"><input type="checkbox" name="published"'+(draft.published?" checked":"")+'> Veröffentlichung für Zeitraum freigeben</label><div class="tp-season-actions"><button type="submit" class="primary">Speichern</button><button type="button" data-season-now>Jetzt aktivieren</button><button type="button" data-season-cancel>Abbrechen</button></div></form>':"";
 return '<div class="tp-ticket-panel"><h2>Season-Verwaltung</h2><p>Designwechsel automatisch um 00:00 Uhr (Österreich). Bei Überschneidungen gilt der neueste Start, danach die zuletzt gespeicherte Version. Ohne aktive Season gilt Vice City. Battle-Pass-XP und Belohnungen bleiben unverändert.</p><button type="button" data-season-new>+ Neue Season</button>'+storageInfo+list+editor+(busy?'<p>Wird verarbeitet …</p>':'')+'</div>';
}
export function createSeasonAdmin({document,db,userId,isAdmin,notice,fail,onChange}){
 let rows=[],draft=null,busy=false,epoch=0,previewView="dashboard",previewDevice="desktop",backgrounds={},originalAssets={},usage=null;
 const root=()=>document.getElementById("tp-season-admin");
 const rpc=async(action,id=null,rev=null,payload=null)=>{const {data,error}=await db.rpc("tp_admin_season_design",{p_action:action,p_id:id,p_revision:rev,p_payload:payload});if(error)throw error;return data;};
 function clearDraft(){disposeSeasonBackgrounds(backgrounds);backgrounds={};originalAssets={};draft=null;}
 function reset(){epoch++;rows=[];clearDraft();usage=null;busy=false;}
 async function refreshUsage(){if(!db.storage)return;const u=userId(),e=epoch;try{const next=await rpc("background_usage");if(current(u,e)&&next&&typeof next==="object"){usage=next;try{const t=await db.rpc("tp_ticket_storage_usage");if(current(u,e)&&!t.error&&t.data)usage={...next,tickets:t.data};}catch{/* Background overview remains usable. */}}}catch(err){console.warn("Hintergrundspeicher",err);}}
 async function cleanup(paths=[]){
  if(!db.storage)return {removed:0,remaining:0};
  const u=userId(),e=epoch,old=await rpc("background_cleanup");
  if(!current(u,e))return {removed:0,remaining:0};
  const removed=await removeSeasonBackgrounds(db,[...paths,...(Array.isArray(old)?old:[])]);
  await refreshUsage();
  return {removed:removed.length,remaining:Number(usage?.reclaimable)||0};
 }
 async function automaticCleanup(paths=[]){try{await cleanup(paths);}catch(err){console.warn("Season-Hintergründe aufräumen",err);await refreshUsage();}}
 const page=()=>'<section id="tp-season-admin">'+seasonAdminMarkup(rows,draft,busy,backgrounds,usage)+'</section>';
 const current=(u,e)=>u===userId()&&e===epoch&&isAdmin();
 function preview(){renderThemePreview(document.getElementById("tp-season-preview"),draft?{...draft,assets:seasonDisplayAssets(draft.assets,backgrounds)}:null,previewView,previewDevice);}
 function fields(){const form=document.getElementById("tp-season-form");if(!form||!draft)return;for(const k of ["name","starts","ends"])draft[k]=form.elements[k].value;draft.published=form.elements.published.checked;for(const x of form.querySelectorAll("[data-season-color]"))draft.palette[x.dataset.seasonColor]=x.value;}
 function draw(){const el=root();if(!el||!isAdmin())return;el.innerHTML=seasonAdminMarkup(rows,draft,busy,backgrounds,usage);el.querySelectorAll("button,input,textarea").forEach(x=>x.disabled=busy);preview();
 el.onclick=async ev=>{const b=ev.target.closest("button");if(!b||busy||!isAdmin())return;
 if(b.hasAttribute("data-season-delete-background")){await deleteBackground(b.dataset.seasonDeleteBackground);return;}
 if(b.hasAttribute("data-season-cleanup")){
  if(!document.defaultView.confirm("Nicht mehr verwendete Hintergrunddateien dauerhaft aus dem Speicher entfernen?"))return;
  const u=userId(),e=epoch;fields();busy=true;draw();
  try{const result=await cleanup();if(current(u,e))notice(result.removed+" Hintergrunddatei(en) gelöscht."+(result.remaining?" Weitere Dateien können erneut aufgeräumt werden.":" Keine weiteren freigegebenen Dateien."));}
  catch(err){if(current(u,e))fail(Error("Speicher konnte nicht vollständig aufgeräumt werden. Bitte erneut versuchen."));}
  finally{if(current(u,e)){busy=false;draw();}}return;
 }
 if(b.hasAttribute("data-season-preview")){previewView=b.dataset.seasonPreview;preview();return;}
 if(b.hasAttribute("data-season-device")){previewDevice=b.dataset.seasonDevice;preview();return;}
 if(b.hasAttribute("data-season-preset")&&draft){fields();draft.palette=resolvePalette(presets[b.dataset.seasonPreset]);draw();return;}
 if(b.hasAttribute("data-season-auto")&&draft){fields();draft.palette=resolvePalette(Object.fromEntries(Object.keys(defaults).map(k=>[k,draft.palette[k]])));draw();return;}
 if(b.hasAttribute("data-season-export")&&draft){fields();el.querySelector("[data-season-json]").value=paletteJSON(draft.palette);return;}
 if(b.hasAttribute("data-season-import")&&draft){try{const p=parsePalette(el.querySelector("[data-season-json]").value);fields();draft.palette=resolvePalette(p);draw();notice("Farbpaket übernommen. Bitte speichern.");}catch(err){fail(err);}return;}
 if(b.hasAttribute("data-season-new")){clearDraft();draft={name:"",starts:today(),ends:endMonth(today()),published:false,palette:{...defaults},assets:{}};draw();return;}
 if(b.hasAttribute("data-season-cancel")){clearDraft();draw();return;}
 if(b.hasAttribute("data-season-clear")){fields();const key=b.dataset.seasonClear;if(backgrounds[key]){disposeSeasonBackgrounds({[key]:backgrounds[key]});delete backgrounds[key];}delete draft.assets[key];draw();return;}
 if(b.hasAttribute("data-season-now")){const f=document.getElementById("tp-season-form");fields();draft.starts=today();if(draft.ends<=draft.starts)draft.ends=endMonth(draft.starts);draft.published=true;draw();if(document.getElementById("tp-season-form").reportValidity())await save();return;}
 const id=Number(b.dataset.seasonEdit||b.dataset.seasonDisable),row=rows.find(r=>r.id===id);if(!row)return;
 const u=userId(),e=epoch;busy=true;draw();try{if(b.hasAttribute("data-season-edit")){const r=await rpc("get",id);if(current(u,e)){const next={...r,...cleanDesign(r)};let loaded={};try{loaded=await loadSeasonBackgrounds(db,next.assets);}catch(err){console.warn("Hintergrund-Vorschau",err);}if(current(u,e)){clearDraft();draft=next;originalAssets={...next.assets};backgrounds=loaded;}else disposeSeasonBackgrounds(loaded);}}
 else{await rpc("disable",id,row.revision);if(current(u,e)){clearDraft();rows=await rpc("list");await onChange();notice("Design deaktiviert.");}}}catch(err){if(current(u,e))fail(err);}finally{if(current(u,e)){busy=false;draw();}}
 };
 el.oninput=ev=>{const x=ev.target;if(!draft||busy||!x.closest("#tp-season-form")||x.matches("[type=file],[data-season-json]"))return;if(x.dataset.seasonHex){const k=x.dataset.seasonHex;if(!isColor(x.value)){x.setAttribute("aria-invalid","true");return;}x.removeAttribute("aria-invalid");el.querySelector('[data-season-color="'+k+'"]').value=x.value;}else if(x.dataset.seasonColor){const y=el.querySelector('[data-season-hex="'+x.dataset.seasonColor+'"]');y.value=x.value;y.removeAttribute("aria-invalid");}fields();preview();};
 el.onchange=async ev=>{const input=ev.target,key=input.dataset.seasonFile;if(!key||!input.files?.[0]||busy||!draft||!isAdmin())return;fields();const u=userId(),e=epoch,target=draft,file=input.files[0];busy=true;draw();try{if(backgroundKey(key)){const staged=await prepareSeasonBackground(file,key,{isUnsupportedAnimation:isUnsupportedAnimatedBackground});if(current(u,e)&&draft===target){if(backgrounds[key])disposeSeasonBackgrounds({[key]:backgrounds[key]});backgrounds[key]=staged;draft.assets[key]=staged.ref;notice(staged.info.animated?"Animierter Hintergrund unverändert übernommen. Bitte speichern.":"Hintergrund vorbereitet. Bitte speichern.");}else disposeSeasonBackgrounds({[key]:staged});}else{const src=await convertSeasonImage(file,key);if(current(u,e)&&draft===target)draft.assets[key]=src;}}catch(err){if(current(u,e))fail(err);}finally{if(current(u,e)){busy=false;draw();}}};
 el.onsubmit=ev=>{if(ev.target.id!=="tp-season-form")return;ev.preventDefault();ev.stopPropagation();if(ev.target.querySelector("[data-season-hex][aria-invalid=true]")){fail(Error("Bitte alle HEX-Farben korrigieren."));return;}fields();save();};
 }
 async function deleteBackground(key){
  if(!draft||busy||!isAdmin()||(key!=="both"&&!backgroundKey(key)))return;
  const keys=(key==="both"?backgroundKeys:[key]).filter(k=>draft.assets[k]||originalAssets[k]);
  if(!keys.length)return;
  if(!document.defaultView.confirm((keys.length===2?"Beide Hintergründe":"Diesen Hintergrund")+" dauerhaft löschen? Die Season und ihre übrigen Einstellungen bleiben erhalten."))return;
  fields();const u=userId(),e=epoch,target=draft;busy=true;draw();
  let detached=false;
  try{
   const obsolete=keys.flatMap(k=>[backgroundPath(originalAssets[k],k),backgrounds[k]?.uploaded?backgroundPath(draft.assets[k],k):null]).filter(Boolean);
   // Remove only the saved background fields, without saving any unrelated editor changes.
   if(target.id&&keys.some(k=>originalAssets[k])){
    const result=await rpc("background_remove",target.id,target.revision,{key:key==="both"?"both":keys[0]});
    if(!current(u,e)||draft!==target)return;
    target.revision=result.revision;originalAssets={...cleanDesign(result).assets};detached=true;
   }
   for(const k of keys){if(backgrounds[k]){disposeSeasonBackgrounds({[k]:backgrounds[k]});delete backgrounds[k];}delete target.assets[k];}
   detached=true;
   // Storage API removes the actual bytes. Failed deletions remain in the durable cleanup queue.
   const result=await cleanup(obsolete);
   if(!current(u,e))return;
   if(target.id){rows=await rpc("list");if(!current(u,e))return;await onChange();}
   if(current(u,e))notice((keys.length===2?"Hintergründe gelöscht.":"Hintergrund gelöscht.")+(result.remaining?" Noch nicht entfernte Dateien: Speicher aufräumen verwenden.":""));
  }catch(err){
   if(current(u,e)){
    if(detached){await refreshUsage();try{await onChange();}catch{}if(current(u,e))fail(Error("Hintergrund entfernt, Dateilöschung nicht vollständig bestätigt. Bitte Speicher aufräumen verwenden."));}
    else fail(err);
   }
  }finally{if(current(u,e)){busy=false;draw();}}
 }
 async function save(){if(!draft||busy||!isAdmin())return;const u=userId(),e=epoch;busy=true;draw();try{const {id,revision,name,starts,ends,published,assets,palette}=draft;await uploadSeasonBackgrounds(db,assets,backgrounds);if(!current(u,e))return;await rpc("save",id??null,revision??null,{name,starts,ends,published,assets,palette});if(!current(u,e))return;const obsolete=backgroundKeys.filter(k=>originalAssets[k]!==assets[k]).map(k=>backgroundPath(originalAssets[k],k)).filter(Boolean);clearDraft();rows=await rpc("list");if(!current(u,e))return;await onChange();notice("Season gespeichert.");await automaticCleanup(obsolete);}catch(err){if(current(u,e))fail(err);}finally{if(current(u,e)){busy=false;draw();}}}
 async function open(){if(!isAdmin()||!userId())return;if(busy||draft){draw();return;}const u=userId(),e=epoch;try{const list=await rpc("list");if(current(u,e)&&!draft){rows=Array.isArray(list)?list:[];await refreshUsage();if(current(u,e)&&!draft)draw();}}catch(err){if(current(u,e)&&root())root().textContent="Season-Verwaltung nicht verfügbar.";}}
 return {page,open,reset,editing:()=>!!draft||busy};
}
export async function syncSeasonPwa(design,revision,staging=false){
 if(!("caches" in window)||!("serviceWorker" in navigator))return;
 const scope=new URL("./",location.href),cacheName="tp-season-public:"+scope.pathname;
 const apple=document.querySelector('link[rel="apple-touch-icon"]');if(apple&&!apple.dataset.seasonDefault)apple.dataset.seasonDefault=apple.getAttribute("href");
 if(!design){await caches.delete(cacheName);if(apple)apple.href=apple.dataset.seasonDefault;return;}
 const icon=design.assets.appIcon?await decodeImage(design.assets.appIcon):null,cache=await caches.open(cacheName),icons=[];const version=String(revision).replace(/[^0-9]/g,"-");
 if(icon)for(const size of [192,512]){const canvas=document.createElement("canvas");canvas.width=canvas.height=size;const ctx=canvas.getContext("2d");ctx.fillStyle=design.palette?.background||"#13142e";ctx.fillRect(0,0,size,size);const ratio=Math.min(size/icon.width,size/icon.height),w=icon.width*ratio,h=icon.height*ratio;ctx.drawImage(icon,(size-w)/2,(size-h)/2,w,h);const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));if(!blob)throw Error("PWA-Icon konnte nicht erzeugt werden.");const path="./season-icon-"+version+"-"+size+".png";await cache.put(new URL(path,scope),new Response(blob,{headers:{"Content-Type":"image/png"}}));icons.push({src:path,sizes:size+"x"+size,type:"image/png",purpose:"any"});}
 if(!icon)icons.push({src:"./icons/icon-192.png",sizes:"192x192",type:"image/png",purpose:"any"},{src:"./icons/icon-512.png",sizes:"512x512",type:"image/png",purpose:"any"},{src:"./icons/icon-maskable-512.png",sizes:"512x512",type:"image/png",purpose:"maskable"});
 const appPath=staging?"/rhtflow-test/":"./";
 const manifest={id:appPath,name:staging?"RHTFLOW TEST":"RHTFLOW",short_name:staging?"RHTFLOW TEST":"RHTFLOW",description:"Firmen, Notizen, Aufgaben und Erinnerungen",start_url:appPath,scope:appPath,display:"standalone",background_color:design.palette?.background||"#13142e",theme_color:design.palette?.background||"#201735",icons};
 await cache.put(new URL("./manifest.webmanifest",scope),new Response(JSON.stringify(manifest),{headers:{"Content-Type":"application/manifest+json","Cache-Control":"no-cache"}}));
 if(apple)apple.href=icon?icons[0].src:apple.dataset.seasonDefault;
 const link=document.querySelector('link[rel="manifest"]');if(link){const original=link.getAttribute("href");link.removeAttribute("href");link.setAttribute("href",original||"./manifest.webmanifest");}
 const keep=new Set(icons.map(i=>new URL(i.src,scope).href));for(const req of await cache.keys())if(req.url.includes("/season-icon-")&&!keep.has(req.url))await cache.delete(req);
}
