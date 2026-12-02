import {inspectWebp} from "./bp-art.js";
export const BACKGROUND_BUCKET="tp-season-backgrounds",BACKGROUND_MAX=5000000;
export const backgroundKeys=["background","battlepass"];
export const backgroundKey=k=>backgroundKeys.includes(k);
const refPattern=/^storage:(background|battlepass)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/;
export function backgroundPath(ref,key){return typeof ref==="string"&&refPattern.test(ref)&&(!key||ref.startsWith("storage:"+key+"/"))?ref.slice(8):null;}
export function newBackgroundRef(key){if(!backgroundKey(key))throw Error("Ungültiger Hintergrundtyp.");return "storage:"+key+"/"+crypto.randomUUID()+".webp";}
const maxPixels=1920*1080;
function checkDimensions(w,h){if(!w||!h||w>1920||h>1920||w*h>maxPixels)throw Error("Animierter Hintergrund: maximal Full HD (1920 × 1080, auch Hochformat).");}
async function inspectBlob(blob){
 if(!blob||blob.size<24||blob.size>BACKGROUND_MAX)throw Error("Hintergrund darf maximal 5 MB groß sein.");
 const bytes=new Uint8Array(await blob.arrayBuffer()),info=inspectWebp(bytes);
 if(info.animated){checkDimensions(info.width,info.height);if(info.frames>600)throw Error("Maximal 600 Einzelbilder pro Animation.");}
 return info;
}
async function decode(url){const img=new Image();img.src=url;await img.decode();return img;}
async function previewBlob(ref,blob,info=null){
 info=info||await inspectBlob(blob);
 const url=URL.createObjectURL(new Blob([blob],{type:"image/webp"}));
 try{const img=await decode(url);checkDimensions(img.naturalWidth||img.width,img.naturalHeight||img.height);return {ref,url,info,blob:null,uploaded:true};}
 catch(err){URL.revokeObjectURL(url);throw err;}
}
// Keep original WebP bytes (including every animation frame). Other stills are converted once.
export async function prepareSeasonBackground(file,key,{isUnsupportedAnimation=()=>false}={}){
 if(!backgroundKey(key)||!file||file.size>BACKGROUND_MAX)throw Error("Hintergrund: maximal 5 MB pro Datei.");
 if(["image/gif","image/apng"].includes(file.type))throw Error("Bitte Animation als animiertes WebP (bis 5 MB) hochladen.");
 if(!["image/webp","image/png","image/jpeg","image/avif"].includes(file.type))throw Error("Bitte WebP, PNG, JPG oder AVIF wählen.");
 const ref=newBackgroundRef(key);
 if(file.type==="image/webp"){
  const info=await inspectBlob(file);
  if(info.animated){const result=await previewBlob(ref,file,info);return {...result,blob:file,uploaded:false};}
 }else if(["image/png","image/avif"].includes(file.type)&&isUnsupportedAnimation(await file.arrayBuffer(),file.type))throw Error("Bitte Animation als animiertes WebP (bis 5 MB) hochladen.");
 const url=URL.createObjectURL(file);
 try{
  const img=await decode(url),w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
  if(!w||!h||w*h>40000000)throw Error("Bildauflösung zu groß oder ungültig.");
  const scale=Math.min(1,1920/w,1920/h,Math.sqrt(maxPixels/(w*h)));
  let blob=file;
  if(file.type!=="image/webp"||scale<1){
   const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.floor(w*scale));canvas.height=Math.max(1,Math.floor(h*scale));
   const ctx=canvas.getContext("2d");if(!ctx)throw Error("Bildverarbeitung nicht verfügbar.");
   ctx.drawImage(img,0,0,canvas.width,canvas.height);
   blob=null;
   for(const q of [.95,.85,.7,.5]){const next=await new Promise(resolve=>canvas.toBlob(resolve,"image/webp",q));if(next?.type==="image/webp"&&next.size<=BACKGROUND_MAX){blob=next;break;}}
   if(!blob)throw Error("Bild konnte nicht als WebP gespeichert werden.");
  }
  const result=await previewBlob(ref,blob);return {...result,blob,uploaded:false};
 }finally{URL.revokeObjectURL(url);}
}
export function disposeSeasonBackgrounds(previews){for(const v of Object.values(previews||{}))if(v?.url)URL.revokeObjectURL(v.url);}
export function seasonDisplayAssets(assets={},previews={}){
 const out={...assets};
 for(const k of backgroundKeys){if(backgroundPath(assets[k],k)){if(previews[k]?.ref===assets[k]&&previews[k].url)out[k]=previews[k].url;else delete out[k];}}
 return out;
}
const cacheName=scope=>"tp-season-backgrounds:"+scope.pathname;
const cacheKey=(scope,path)=>new URL("./__season-background-cache/"+path,scope).href;
async function getCache(scope){try{return typeof caches!=="undefined"?await caches.open(cacheName(scope)):null;}catch{return null;}}
export async function loadSeasonBackgrounds(db,assets={}, {publicCache=false,scope=new URL("./",location.href)}={}){
 const cache=publicCache?await getCache(scope):null,previews={};
 try{
  const results=await Promise.allSettled(backgroundKeys.map(async k=>{
   const ref=assets[k],path=backgroundPath(ref,k);if(!path)return;
   const key=cacheKey(scope,path);
   if(cache){try{const hit=await cache.match(key);if(hit){previews[k]=await previewBlob(ref,await hit.blob());return;}}catch{await cache.delete(key).catch(()=>{});}}
   const {data,error}=await db.storage.from(BACKGROUND_BUCKET).download(path);if(error||!data)throw error||Error("Hintergrund konnte nicht geladen werden.");
   previews[k]=await previewBlob(ref,data);
   // Only the active design returned by the public branding RPC is cached persistently.
   if(cache)try{await cache.put(key,new Response(data,{headers:{"Content-Type":"image/webp"}}));}catch{}
  }));
  const failed=results.find(r=>r.status==="rejected");if(failed)throw failed.reason;
  return previews;
 }catch(err){disposeSeasonBackgrounds(previews);throw err;}
}
export async function pruneSeasonBackgroundCache(assets={},scope=new URL("./",location.href)){
 const cache=await getCache(scope);if(!cache)return;
 const keep=new Set(backgroundKeys.map(k=>backgroundPath(assets[k],k)).filter(Boolean).map(path=>cacheKey(scope,path)));
 try{for(const req of await cache.keys())if(req.url.startsWith(new URL("./__season-background-cache/",scope).href)&&!keep.has(req.url))await cache.delete(req);}catch{}
}
export async function uploadSeasonBackgrounds(db,assets,previews){
 for(const k of backgroundKeys){const preview=previews[k],path=backgroundPath(assets[k],k);if(!path||!preview||preview.ref!==assets[k]||!preview.blob||preview.uploaded)continue;
  const {error}=await db.storage.from(BACKGROUND_BUCKET).upload(path,preview.blob,{contentType:"image/webp",cacheControl:"86400",upsert:false});
  if(error)throw error;preview.uploaded=true;
 }
}
export async function removeSeasonBackgrounds(db,paths=[]){
 if(!db.storage)return [];
 const safe=[...new Set(paths.filter(p=>backgroundPath("storage:"+p)))];
 if(!safe.length)return [];
 const {data,error}=await db.storage.from(BACKGROUND_BUCKET).remove(safe);if(error)throw error;
 return Array.isArray(data)?[...new Set(data.map(o=>o?.name).filter(name=>safe.includes(name)))]:[];
}
