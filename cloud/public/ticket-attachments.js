export const attachmentTypes={
 png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",webp:"image/webp",pdf:"application/pdf",txt:"text/plain",csv:"text/csv",
 docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
 xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
 pptx:"application/vnd.openxmlformats-officedocument.presentationml.presentation"
};
export const attachmentAccept=Object.keys(attachmentTypes).map(x=>"."+x).join(",");
export const attachmentLimit=10*1024*1024;
export function validateAttachments(files){
 for(const file of files){
  const extension=file.name.split(".").pop().toLowerCase();
  if(!Object.hasOwn(attachmentTypes,extension))throw new Error("Dateityp nicht erlaubt: "+file.name);
  if(!file.size||file.size>attachmentLimit)throw new Error("Datei leer oder größer als 10 MB: "+file.name);
 }
 return files;
}
export async function uploadAttachments(bucket,ticketId,user,files,stillActive=()=>true){
 validateAttachments(files);
 const uploaded=[],failed=[];
 for(const file of files){
  if(!stillActive()){failed.push({file,error:"Sitzung geändert"});continue;}
  const extension=file.name.split(".").pop().toLowerCase();
  const name=file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]/g,"_");
  const safe=name.slice(0,110)+"."+extension;
  // Keep the original extension and avoid duplicating it for normal names.
  const filename=name.length<=120?name:safe;
  const path=String(ticketId)+"/"+user+"/"+crypto.randomUUID()+"-"+filename;
  try{
   const {error}=await bucket.upload(path,file,{upsert:false,contentType:attachmentTypes[extension]});
   if(error)throw error;
   uploaded.push(file);
  }catch(e){failed.push({file,error:e?.message||String(e)});}
 }
 return {uploaded,failed};
}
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
export function mountTicketClipboard(form,{fail=()=>{},canChange=()=>true,initialFiles=[]}={}){
 const doc=form.ownerDocument,win=doc.defaultView,editor=form.querySelector("[data-ticket-editor]"),surface=editor?.querySelector(".tp-rich-surface");
 const panel=doc.createElement("section");panel.className="tp-clipboard-panel";panel.setAttribute("aria-label","Eingefügte Bilder und Dateien");
 const hint=doc.createElement("small");hint.textContent=surface?"Screenshots mit STRG + V (Mac: ⌘ + V) einfügen. Bilder werden beim Speichern als private Ticketanhänge hochgeladen. Max. 10 MB je Datei.":"Anhänge erneut hochladen.";
 const status=doc.createElement("small");status.setAttribute("role","status");
 const list=doc.createElement("div");list.className="tp-clipboard-grid";
 panel.append(hint,status,list);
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
   const label=doc.createElement("span");label.textContent=item.file.name;tile.append(label);
   const button=doc.createElement("button");button.type="button";button.textContent="Entfernen";button.setAttribute("aria-label",item.file.name+" entfernen");button.onclick=()=>{if(!canChange()||disposed)return;revoke(item);items=items.filter(x=>x!==item);draw();};tile.append(button);list.append(tile);
  }
 }
 function stage(file,preview=false){
  const item={file,url:preview&&typeof win.URL.createObjectURL==="function"?win.URL.createObjectURL(file):null};items.push(item);
 }
 for(const file of initialFiles)stage(file,isTicketImageName(file.name)&&Object.hasOwn(clipboardTypes,file.type));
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
 return {get pending(){return pending>0;},files:()=>items.map(x=>x.file),dispose(){if(disposed)return;disposed=true;form.removeEventListener("paste",paste,true);items.forEach(revoke);items=[];panel.remove();}};
}
