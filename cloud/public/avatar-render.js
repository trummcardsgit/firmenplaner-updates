// Profile photos and original equipped frame art use independent DOM layers.
const frameOf=n=>n.querySelector(":scope > .tp-avatar-frame-art");
const photoOf=n=>n.querySelector(":scope > .tp-avatar-photo");
const initialsOf=n=>n.querySelector(":scope > .tp-avatar-initials");
function clearPhoto(node){
 const frame=frameOf(node);
 for(const child of [...node.childNodes])if(child!==frame)child.remove();
}
export function paintAvatarPhoto(node,src,initials,{lazy=false,alt=""}={}){
 const previous=photoOf(node),fallback=initialsOf(node);
 if(src&&previous?.getAttribute("src")===src){previous.alt=alt;return;}
 if(!src&&fallback?.textContent===String(initials??""))return;
 clearPhoto(node);
 const doc=node.ownerDocument,frame=frameOf(node);
 if(src){
  const photo=doc.createElement("img");photo.className="tp-avatar-photo";photo.alt=alt;
  if(lazy)photo.loading="lazy";
  photo.onerror=()=>{if(photo.parentNode===node)paintAvatarPhoto(node,null,initials);};
  photo.src=src;node.insertBefore(photo,frame);
 }else{
  const fallback=doc.createElement("span");fallback.className="tp-avatar-initials";fallback.textContent=initials??"";
  node.insertBefore(fallback,frame);
 }
}
export function setAvatarFrame(node,source,level){
 // The old CSS attribute is deliberately retired, even if an old sheet is present.
 delete node.dataset.memberFrame;
 node.style.removeProperty("--bp-frame-art");
 for(const [key,value] of [["border","0"],["outline","none"],["box-shadow","none"],["padding","0"]])node.style.setProperty(key,value,"important");
 let frame=frameOf(node);
 if(!source){
  frame?.remove();delete node.dataset.frameArt;delete node.dataset.avatarFrame;
  delete node.dataset.frameOpaque;return;
 }
 node.dataset.avatarFrame=String(level);node.dataset.frameArt="true";
 // Studio/fixtures may supply initial text or a plain photo before the first frame.
 const raw=[...node.children].find(n=>n.tagName==="IMG"&&n!==frame&&!n.classList.contains("tp-avatar-frame-art"));
 if(raw)raw.classList.add("tp-avatar-photo");
 else if(!initialsOf(node)&&!photoOf(node)){
  const text=[...node.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join("");
  if(text)paintAvatarPhoto(node,null,text);
 }
 if(!frame){
  frame=node.ownerDocument.createElement("img");frame.className="tp-avatar-frame-art";
  frame.alt="";frame.setAttribute("aria-hidden","true");frame.draggable=false;
  node.append(frame);
 }
 if(frame.getAttribute("src")===source)return;
 // Keep the photo in front for the original opaque Vice City badge assets.
 node.dataset.frameOpaque=String(/^\.\/icons\/bp-reward-/.test(source));
 frame.onload=()=>{
  if(frame.parentNode!==node||frame.getAttribute("src")!==source)return;
  // Inspect transparency only; never resample or replace the animated file.
  try{
   const c=node.ownerDocument.createElement("canvas");c.width=c.height=1;
   const ctx=c.getContext("2d",{willReadFrequently:true});if(!ctx)return;
   ctx.drawImage(frame,Math.floor(frame.naturalWidth/2),Math.floor(frame.naturalHeight/2),1,1,0,0,1,1);
   node.dataset.frameOpaque=String(ctx.getImageData(0,0,1,1).data[3]>230);
  }catch{/* preserve the known default */}
 };
 frame.onerror=()=>{if(frame.parentNode===node&&frame.getAttribute("src")===source){frame.remove();delete node.dataset.frameArt;delete node.dataset.avatarFrame;delete node.dataset.frameOpaque;}};
 frame.src=source;
}
