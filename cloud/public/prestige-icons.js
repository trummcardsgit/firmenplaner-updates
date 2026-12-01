// Rank graphics are separate from menu artwork and server-awarded progress.
export const prestigeKeys=Object.freeze(["recruit",...Array.from({length:10},(_,i)=>String(i+1)),"master"]);
export const prestigeLabel=key=>key==="recruit"?"Rekrut":key==="master"?"Prestige-Meister":"Prestige "+key;
export const validPrestigeArt=src=>typeof src==="string"&&src.length<=200000&&/^data:image\/webp;base64,UklGR[A-Za-z0-9+/]+={0,2}$/.test(src);
export function defaultPrestigeIcon(key){
 const k=String(key);
 return k==="recruit"||!prestigeKeys.includes(k)?"./icons/hd-career.svg":"./icons/prestige-"+k+".webp";
}
export function normalizePrestigeIcons(value){
 if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Ungültige Prestige-Konfiguration.");
 const out={};
 for(const [key,src] of Object.entries(value)){
  if(!prestigeKeys.includes(key)||!validPrestigeArt(src))throw Error("Ungültiges Prestige-Symbol.");
  out[key]=src;
 }
 return out;
}
export function prestigeConfig(data){
 if(!data||!Number.isSafeInteger(data.revision)||data.revision<1)throw Error("Ungültige Prestige-Version.");
 return {revision:data.revision,icons:normalizePrestigeIcons(data.icons)};
}
export function prestigeIconSource(key,icons={}){
 const k=String(key);
 return prestigeKeys.includes(k)&&validPrestigeArt(icons[k])?icons[k]:defaultPrestigeIcon(k);
}
export function rankIconMarkup(key,icons={},preview=false){
 const k=prestigeKeys.includes(String(key))?String(key):"recruit";
 return '<img class="tp-rank-art" data-prestige-icon="'+k+'"'+(preview?' data-prestige-preview':'')+' src="'+prestigeIconSource(k,icons)+'" alt="" width="'+(k==="recruit"?48:72)+'" height="'+(k==="recruit"?48:72)+'">';
}
export function applyPrestigeIcons(doc,icons={}){
 for(const img of doc.querySelectorAll("img[data-prestige-icon]:not([data-prestige-preview])")){
  const src=prestigeIconSource(img.dataset.prestigeIcon,icons);
  if(img.getAttribute("src")!==src)img.setAttribute("src",src);
 }
}
