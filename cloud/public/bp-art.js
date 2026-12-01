const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export function rewardArtPath(level){const n=Number(level);return Number.isInteger(n)&&n>=1&&n<=30?"./icons/bp-reward-"+n+".svg":null;}
export function artSource(r){const a=r?.art;if(typeof a==="string"&&( /^\.\/icons\/bp-winter-(?:[1-9]|[12][0-9]|30)\.svg$/.test(a)|| (a.length<=220000&&/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(a))))return a;return !r?.season_id||r.season_id===1?rewardArtPath(r?.level):null;}
export function isWinterCallingCard(src,r){return /^\.\/icons\/bp-winter-(?:3|11|21|30)\.svg$/.test(src||"")||((r?.kind==="Visitenkarte"||r?.slot==="banner")&&typeof src==="string"&&src.length<=220000&&/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(src));}
export function rewardArtwork(r,className="tp-bp-art"){if(Number(r?.level)===30&&(r?.kind==="Visitenkarte"||r?.slot==="banner")&&(r?.season_id===1||(!r?.season_id&&r?.name==="Vice City Master"&&!r?.art)))return '<span class="'+esc(className)+' tp-vice-master-preview" role="img" aria-label="'+esc(r?.name||"Vice City Master")+'"></span>';const src=artSource(r),winter=isWinterCallingCard(src,r);return src?'<img class="'+esc(className)+(winter?' tp-winter-art':'')+'" src="'+src+'" alt="'+esc(r?.name||"Battle Pass")+'" width="'+(winter?1200:256)+'" height="'+(winter?300:256)+'" decoding="async">':'<span class="tp-bp-glyph" aria-hidden="true">'+esc(r?.glyph)+'</span>';}

export function isAnimatedWebp(bytes){
 const b=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);
 if(b.length<30)return false;
 const view=new DataView(b.buffer,b.byteOffset,b.byteLength),tag=i=>String.fromCharCode(...b.subarray(i,i+4));
 if(tag(0)!=="RIFF"||tag(8)!=="WEBP"||view.getUint32(4,true)!==b.length-8)return false;
 let animated=false,anim=false,frames=0;
 for(let p=12;p+8<=b.length;){
  const k=tag(p),size=view.getUint32(p+4,true),end=p+8+size;
  if(end>b.length)return false;
  if(k==="VP8X"&&size===10)animated=(b[p+8]&2)!==0;
  if(k==="ANIM"&&size===6)anim=true;
  if(k==="ANMF"&&size>=16)frames++;
  p=end+(size&1);
 }
 return animated&&anim&&frames>=2;
}
export async function preserveAnimatedBanner(file,kind){
 if(kind!=="Visitenkarte"||!(file.type==="image/webp"||/\.webp$/i.test(file.name||"")))return null;
 if(file.size>10000000)throw Error("Bild ist zu groß.");
 const bytes=new Uint8Array(await file.arrayBuffer());
 if(!isAnimatedWebp(bytes))return null;
 if(Math.ceil(bytes.length/3)*4+22>220000)throw Error("Animierte Visitenkarte ist zu groß. Bitte WebP auf höchstens 164 KB optimieren.");
 let binary="";for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return "data:image/webp;base64,"+btoa(binary);
}
