export const attachmentTypes={
 png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",webp:"image/webp",pdf:"application/pdf",txt:"text/plain",csv:"text/csv",
 docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
 xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
 pptx:"application/vnd.openxmlformats-officedocument.presentationml.presentation"
};
export const attachmentAccept=Object.keys(attachmentTypes).map(x=>"."+x).join(",");
export const attachmentLimit=10*1024*1024;
export function validateAttachments(files){
 if(files.length>10||files.reduce((sum,f)=>sum+f.size,0)>50*1024*1024)throw Error("Maximal 10 Dateien bzw. 50 MB pro Upload.");
 for(const file of files){
  const extension=file.name.split(".").pop().toLowerCase();
  if(!Object.hasOwn(attachmentTypes,extension))throw new Error("Dateityp nicht erlaubt: "+file.name);
  if(!file.size||file.size>attachmentLimit)throw new Error("Datei leer oder größer als 10 MB: "+file.name);
 }
 return files;
}
export async function uploadAttachments(bucket,ticketId,user,files,stillActive=()=>true,{commentId=null,onProgress=()=>{},transport=null}={}){
 validateAttachments(files);
 const uploaded=[],failed=[];let completed=0;const progress=(file,ratio=0)=>onProgress({completed,total:files.length,file:file.name,ratio});
 for(const file of files){
  if(!stillActive()){failed.push({file,error:"Sitzung geändert"});continue;}
  progress(file);
  const extension=file.name.split(".").pop().toLowerCase();
  const name=file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]/g,"_");
  const safe=name.slice(0,110)+"."+extension;
  // Keep the original extension and avoid duplicating it for normal names.
  const filename=name.length<=120?name:safe;
  const path=String(ticketId)+"/"+user+"/"+(commentId==null?"":String(commentId)+"/")+crypto.randomUUID()+"-"+filename;
  try{
   const mime=attachmentTypes[extension];
   if(typeof file.slice==="function"&&typeof file.arrayBuffer==="function")await verifyAttachmentContent(file,mime);
   const {error}=transport?await transport(path,file,mime,ratio=>progress(file,ratio)):await bucket.upload(path,file,{upsert:false,contentType:mime,cacheControl:"60"});
   if(error)throw error;
   uploaded.push(file);
  }catch(e){failed.push({file,error:e?.message||String(e)});}finally{completed++;progress(file,0);}
 }
 return {uploaded,failed};
}
// File signatures are checked in the UI in addition to the private bucket's size/MIME/path policies.
export async function verifyAttachmentContent(file,mime){
 if(mime.startsWith("image/"))return verifyTicketImage(file,mime);
 const bytes=new Uint8Array(await file.slice(0,16).arrayBuffer()),header=String.fromCharCode(...bytes);
 if(mime==="application/pdf"&&!header.startsWith("%PDF-"))throw Error("PDF-Dateiformat ungültig: "+(file.name||""));
 if((mime==="application/zip"||mime.includes("openxmlformats"))&&!(bytes[0]===80&&bytes[1]===75&&((bytes[2]===3&&bytes[3]===4)||(bytes[2]===5&&bytes[3]===6)||(bytes[2]===7&&bytes[3]===8))))throw Error("Archiv-/Office-Dateiformat ungültig: "+file.name);
 if(mime.startsWith("text/")&&bytes.includes(0)&&!(bytes[0]===255&&bytes[1]===254)&&!(bytes[0]===254&&bytes[1]===255))throw Error("Text-Dateiformat ungültig: "+file.name);
 return mime;
}
// XHR reports actual per-file transfer progress; tokens are sent only to the configured project.
export function ticketUploadTransport(db,config,bucketName="tp-ticket-attachments"){
 if(!config?.supabaseUrl||!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(config.supabaseUrl)||!config.supabasePublishableKey||typeof XMLHttpRequest==="undefined")return null;
 return async(path,file,mime,onProgress)=>{
  const {data,error}=await db.auth.getSession();if(error||!data?.session?.access_token)return {error:Error("Sitzung nicht verfügbar.")};
  const url=config.supabaseUrl+"/storage/v1/object/"+encodeURIComponent(bucketName)+"/"+path.split("/").map(encodeURIComponent).join("/");
  return new Promise(resolve=>{
   const xhr=new XMLHttpRequest();xhr.open("POST",url);xhr.setRequestHeader("Authorization","Bearer "+data.session.access_token);xhr.setRequestHeader("apikey",config.supabasePublishableKey);xhr.setRequestHeader("x-upsert","false");
   const form=new FormData();form.append("cacheControl","60");form.append("",new Blob([file],{type:mime}),file.name);
   xhr.upload.onprogress=e=>{if(e.lengthComputable)onProgress(e.loaded/e.total);};
   xhr.onload=()=>resolve(xhr.status>=200&&xhr.status<300?{data:{path}}:{error:Error("Upload fehlgeschlagen (HTTP "+xhr.status+")")});
   xhr.onerror=xhr.ontimeout=xhr.onabort=()=>resolve({error:Error("Upload-Verbindung unterbrochen.")});
   xhr.timeout=120000;xhr.send(form);
  });
 };
}
export function attachmentIcon(name){const ext=String(name).split(".").pop().toLowerCase();return ext==="pdf"?"📕":/^(docx)$/.test(ext)?"📘":/^(xlsx|csv)$/.test(ext)?"📗":/^(png|jpg|jpeg|webp)$/.test(ext)?"🖼":ext==="zip"?"🗜":ext==="pptx"?"📙":"📄";}
export function attachmentSize(bytes){const n=Number(bytes)||0;return n>=1048576?(n/1048576).toLocaleString("de-AT",{maximumFractionDigits:1})+" MB":n>=1024?Math.ceil(n/1024)+" KB":n+" B";}
export function canAttach(ticket,user,admin,candidates){
 return !!user&&["open","accepted"].includes(ticket.status)&&(ticket.creator_id===user||ticket.assignee_id===user||admin||candidates.some(c=>String(c.ticket_id)===String(ticket.id)&&c.user_id===user&&c.response==="pending"));
}

// Clipboard images are real private ticket attachments, never pasted HTML or data URLs.
const clipboardTypes=Object.freeze({"image/png":"png","image/jpeg":"jpg","image/webp":"webp"});
export const clipboardImageLimit=10;
export const clipboardImageBudget=50*1024*1024;
export const isTicketImageName=name=>/\.(?:png|jpe?g|webp)$/i.test(String(name));
export function clipboardImageFiles(clipboard){
 const items=Array.from(clipboard?.items||[]).filter(item=>item.kind==="file");
 return items.length?items.map(item=>item.getAsFile()).filter(Boolean):Array.from(clipboard?.files||[]);
}
export async function verifyTicketImage(blob,mime=blob?.type){
 if(!Object.hasOwn(clipboardTypes,mime))throw Error("Nur PNG-, JPG- und WebP-Bilder sind erlaubt.");
 if(!blob?.size||blob.size>attachmentLimit)throw Error("Bild leer oder größer als 10 MB.");
 const a=new Uint8Array(await blob.slice(0,12).arrayBuffer());
 const png=a.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>a[i]===v);
 const jpg=a.length>=3&&a[0]===255&&a[1]===216&&a[2]===255;
 const webp=a.length>=12&&String.fromCharCode(...a.slice(0,4))==="RIFF"&&String.fromCharCode(...a.slice(8,12))==="WEBP";
 if(!(mime==="image/png"?png:mime==="image/jpeg"?jpg:webp))throw Error("Das Bildformat konnte nicht bestätigt werden.");
 return mime;
}
export async function prepareClipboardImage(file,FileClass=File){
 const mime=await verifyTicketImage(file);
 return new FileClass([file],"Screenshot-"+crypto.randomUUID().slice(0,12)+"."+clipboardTypes[mime],{type:mime,lastModified:Date.now()});
}
export function mountTicketClipboard(form,{fail=()=>{},canChange=()=>true,initialFiles=[],validate=validateAttachments,previewFiles=true,hint:hintText=null,onChange=()=>{},removeClass=""}={}){
 const doc=form.ownerDocument,win=doc.defaultView,editor=form.querySelector("[data-ticket-editor]"),surface=editor?.querySelector(".tp-rich-surface");
 const panel=doc.createElement("section");panel.className="tp-clipboard-panel";panel.setAttribute("aria-label","Eingefügte Bilder und Dateien");
 const hint=doc.createElement("small");hint.textContent=hintText||"Dateien auswählen oder hierher ziehen. Screenshots auch mit STRG + V (Mac: ⌘ + V). Max. 10 MB je Datei, 10 Dateien / 50 MB je Vorgang.";
 panel.tabIndex=0;panel.classList.add("tp-file-drop");
 const status=doc.createElement("small");status.setAttribute("role","status");
 const list=doc.createElement("div");list.className="tp-clipboard-grid";
 const progress=doc.createElement("progress");progress.max=1;progress.hidden=true;progress.setAttribute("aria-label","Upload-Fortschritt");
 panel.append(hint,status,progress,list);
 if(surface)surface.after(panel);else form.querySelector('[name="attachments"]')?.closest("label")?.after(panel);
 let pending=0,disposed=false,items=[];
 const revoke=item=>{if(item.url){win.URL.revokeObjectURL(item.url);item.url=null;}};
 function draw(){
  if(disposed)return;
  status.textContent=pending?"Bilder werden geprüft …":items.length?items.length+" Datei(en) zum Speichern vorgemerkt.":"";
  list.replaceChildren();
  for(const item of items){
   const tile=doc.createElement("div");tile.className="tp-clipboard-tile";
   if(item.url){const img=doc.createElement("img");img.src=item.url;img.alt="Vorschau: "+item.file.name;img.loading="lazy";tile.append(img);}
   const label=doc.createElement("span");label.textContent=attachmentIcon(item.file.name)+" "+item.file.name+" · "+attachmentSize(item.file.size);tile.append(label);
   const button=doc.createElement("button");button.type="button";button.className=removeClass;button.textContent="Entfernen";button.setAttribute("aria-label",item.file.name+" entfernen");button.onclick=()=>{if(!canChange()||disposed)return;revoke(item);items=items.filter(x=>x!==item);draw();};tile.append(button);list.append(tile);
  }
  onChange();
 }
 function stage(file,preview=false){
  const item={file,url:preview&&typeof win.URL.createObjectURL==="function"?win.URL.createObjectURL(file):null};items.push(item);
 }
 for(const file of initialFiles)stage(file,isTicketImageName(file.name)&&Object.hasOwn(clipboardTypes,file.type));
 const picker=form.querySelector('[name="attachments"]');
 function addFiles(files){if(disposed||!canChange()||!files.length)return;if(pending){fail(Error("Bitte laufende Bildprüfung abwarten."));return;}try{validate([...items.map(x=>x.file),...files]);for(const file of files)stage(file,previewFiles&&isTicketImageName(file.name)&&Object.hasOwn(clipboardTypes,file.type));draw();}catch(err){fail(err);}}
 function picked(){addFiles(Array.from(picker.files||[]));picker.value="";}
 picker?.addEventListener("change",picked);
 function drag(e){if(!Array.from(e.dataTransfer?.types||[]).includes("Files"))return;e.preventDefault();e.stopPropagation();if(e.type==="dragover"){e.dataTransfer.dropEffect=canChange()?"copy":"none";panel.classList.toggle("tp-file-drag",canChange());}}
 function drop(e){const files=Array.from(e.dataTransfer?.files||[]);if(!files.length)return;e.preventDefault();e.stopPropagation();panel.classList.remove("tp-file-drag");addFiles(files);}
 function leave(){panel.classList.remove("tp-file-drag");}
 form.addEventListener("dragover",drag,true);form.addEventListener("drop",drop,true);panel.addEventListener("dragleave",leave);
 draw();
 async function paste(e){
  if(!surface||!surface.contains(e.target))return;
  const files=clipboardImageFiles(e.clipboardData);
  if(!files.length)return;
  e.preventDefault();e.stopPropagation();
  if(disposed||!canChange())return;
  // Bound staged files and bytes before reading any image.
  if(pending){fail(Error("Die vorherigen Bilder werden noch geprüft."));return;}
  if(items.length+files.length>clipboardImageLimit||items.reduce((n,x)=>n+x.file.size,0)+files.reduce((n,x)=>n+x.size,0)>clipboardImageBudget){fail(Error("Maximal 10 Bilder bzw. 50 MB gleichzeitig einfügen."));return;}
  pending=files.length;draw();
  for(const raw of files){
   try{const file=await prepareClipboardImage(raw,win.File);if(!disposed&&canChange())stage(file,true);}
   catch(err){if(!disposed&&canChange())fail(err);}
   finally{pending--;draw();}
  }
 }
 form.addEventListener("paste",paste,true);
 return {get pending(){return pending>0;},files:()=>items.map(x=>x.file),addFiles,removeFiles(files){const remove=new Set(files);items=items.filter(x=>{if(!remove.has(x.file))return true;revoke(x);return false;});progress.hidden=true;draw();},progress({completed,total,file,ratio}){if(disposed)return;progress.hidden=false;progress.value=total?Math.min(1,(completed+ratio)/total):0;status.textContent="Upload: "+completed+" von "+total+" · "+file+(completed===total?" · Fertig":"");},dispose(){if(disposed)return;disposed=true;form.removeEventListener("paste",paste,true);form.removeEventListener("dragover",drag,true);form.removeEventListener("drop",drop,true);picker?.removeEventListener("change",picked);panel.removeEventListener("dragleave",leave);items.forEach(revoke);items=[];panel.remove();}};
}
