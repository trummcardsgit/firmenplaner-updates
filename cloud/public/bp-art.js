const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export function rewardArtPath(level){const n=Number(level);return Number.isInteger(n)&&n>=1&&n<=30?"./icons/bp-reward-"+n+".svg":null;}
export function artSource(r){const a=r?.art;if(typeof a==="string"&&( /^\.\/icons\/bp-winter-(?:[1-9]|[12][0-9]|30)\.svg$/.test(a)|| (a.length<=220000&&/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(a))))return a;return !r?.season_id||r.season_id===1?rewardArtPath(r?.level):null;}
export function isWinterCallingCard(src,r){return /^\.\/icons\/bp-winter-(?:3|11|21|30)\.svg$/.test(src||"")||((r?.kind==="Visitenkarte"||r?.slot==="banner")&&typeof src==="string"&&src.length<=220000&&/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(src));}
export function rewardArtwork(r,className="tp-bp-art"){if(Number(r?.level)===30&&(r?.kind==="Visitenkarte"||r?.slot==="banner")&&((r?.season_id===1&&!r?.art)||(!r?.season_id&&r?.name==="Vice City Master"&&!r?.art)))return '<span class="'+esc(className)+' tp-vice-master-preview" role="img" aria-label="'+esc(r?.name||"Vice City Master")+'"></span>';const src=artSource(r),winter=isWinterCallingCard(src,r);return src?'<img class="'+esc(className)+(winter?' tp-winter-art':'')+'" src="'+src+'" alt="'+esc(r?.name||"Battle Pass")+'" width="'+(winter?1200:256)+'" height="'+(winter?300:256)+'" decoding="async">':'<span class="tp-bp-glyph" aria-hidden="true">'+esc(r?.glyph)+'</span>';}

// Read the container without decoding, drawing or re-encoding any frame.
export function inspectWebp(bytes){
 const b=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);
 if(b.length<20)throw Error("Ungültige WebP-Datei.");
 const view=new DataView(b.buffer,b.byteOffset,b.byteLength),tag=i=>String.fromCharCode(...b.subarray(i,i+4));
 const u24=i=>b[i]+b[i+1]*256+b[i+2]*65536;
 if(tag(0)!=="RIFF"||tag(8)!=="WEBP"||view.getUint32(4,true)!==b.length-8)throw Error("Ungültiger oder unvollständiger WebP-Container.");
 let animated=false,anim=false,frames=0,duration=0,loop=null,width=0,height=0,extended=false,still=false;
 let p=12;
 while(p<b.length){
  if(p+8>b.length)throw Error("Unvollständiger WebP-Chunk.");
  const k=tag(p),size=view.getUint32(p+4,true),at=p+8,end=at+size,next=end+(size&1);
  if(next>b.length)throw Error("Unvollständiger WebP-Chunk.");
  if(k==="VP8X"){
   if(extended||p!==12||size!==10)throw Error("Ungültiger WebP-Header.");
   extended=true;animated=(b[at]&2)!==0;width=u24(at+4)+1;height=u24(at+7)+1;
  }
  if(k==="ANIM"){
   if(!animated||anim||size!==6)throw Error("Ungültige WebP-Animation.");
   anim=true;loop=view.getUint16(at+4,true);
  }
  if(k==="ANMF"){
   if(!animated||!anim||size<24)throw Error("Ungültiges WebP-Animationsbild.");
   const x=u24(at)*2,y=u24(at+3)*2,w=u24(at+6)+1,h=u24(at+9)+1;
   if(x+w>width||y+h>height)throw Error("Animationsbild liegt außerhalb der Grafik.");
   let frameImage=false;
   for(let q=at+16;q<end;){
    if(q+8>end)throw Error("Unvollständiges Animationsbild.");
    const kind=tag(q),sz=view.getUint32(q+4,true),stop=q+8+sz+(sz&1);
    if(stop>end)throw Error("Unvollständiges Animationsbild.");
    if(kind==="VP8 "||kind==="VP8L"){if(frameImage||sz===0)throw Error("Ungültiges Animationsbild.");frameImage=true;}
    q=stop;
   }
   if(!frameImage)throw Error("Animationsbild fehlt.");
   frames++;duration+=u24(at+12);
  }
  if(k==="VP8 "||k==="VP8L")still=true;
  p=next;
 }
 if(animated){if(!anim||frames<1||still)throw Error("WebP-Animation ist unvollständig.");}
 else if(!still||anim||frames)throw Error("WebP-Bilddaten fehlen.");
 return {animated,frames:animated?frames:1,duration,loop,width,height,bytes:b.length};
}
export function isAnimatedWebp(bytes){try{return inspectWebp(bytes).animated;}catch{return false;}}
const WEBP_URI_PREFIX="data:image/webp;base64,";
export function bannerFileInfo(src){
 if(typeof src!=="string"||src.length>220000||!/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(src))return null;
 try{const b=Uint8Array.from(atob(src.slice(WEBP_URI_PREFIX.length)),c=>c.charCodeAt(0));return inspectWebp(b);}catch{return null;}
}
export async function preserveAnimatedBanner(file,kind){
 if(!["Visitenkarte","Profilbildrahmen"].includes(kind)||!(file.type==="image/webp"||/\.webp$/i.test(file.name||"")))return null;
 if(file.size>10000000)throw Error("Bild ist zu groß.");
 const bytes=new Uint8Array(await file.arrayBuffer());
 const info=inspectWebp(bytes); // Corrupt animation must never fall back to a static canvas.
 if(!info.animated)return null;
 if(Math.ceil(bytes.length/3)*4+WEBP_URI_PREFIX.length>220000)throw Error("Animierte Grafik ist zu groß. Bitte WebP auf höchstens 164 KB optimieren. Die Datei wurde nicht verändert.");
 if(info.width>1200||info.height>1200||info.width*info.height>1440000||info.frames>600)throw Error("Animierte Grafik ist zu groß oder hat zu viele Einzelbilder. Maximal 1200 × 1200 Pixel und 600 Bilder.");
 let binary="";for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return WEBP_URI_PREFIX+btoa(binary);
}
