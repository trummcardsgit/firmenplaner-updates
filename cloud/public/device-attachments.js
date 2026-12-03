import {attachmentIcon,attachmentSize,attachmentLimit,mountTicketClipboard,ticketUploadTransport} from "./ticket-attachments.js";

export const deviceAttachmentBucket="tp-device-attachments";
const binary="application/octet-stream";
const encodedName=name=>btoa(String.fromCharCode(...new TextEncoder().encode(name))).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
export function deviceFilename(key){
 const original=String(key).slice(37).replaceAll("-","+").replaceAll("_","/");
 try{return new TextDecoder("utf-8",{fatal:true}).decode(Uint8Array.from(atob(original),c=>c.charCodeAt(0)))||"Datei";}
 catch{return "Datei";}
}
export function validateDeviceFiles(files){
 if(files.length>10||files.reduce((sum,f)=>sum+f.size,0)>50*1024*1024)throw Error("Maximal 10 Dateien bzw. 50 MB pro Upload.");
 for(const file of files){
  if(!file.size||file.size>attachmentLimit)throw Error("Datei leer oder größer als 10 MB: "+file.name);
  if(!file.name||new TextEncoder().encode(file.name).length>512||/[\/\\\x00-\x1f\x7f]/.test(file.name))throw Error("Dateiname ungültig oder zu lang.");
 }
 return files;
}
export function isSmartphonePwa(win){
 const nav=win.navigator,ua=nav.userAgent||"";
 return Boolean((nav.standalone===true||win.matchMedia?.("(display-mode: standalone)")?.matches)&&
  /iPhone|iPod|Android.*Mobile|Windows Phone/i.test(ua)&&!/iPad/i.test(ua)&&nav.maxTouchPoints>0);
}
export function deviceAttachmentMarkup(allowCamera){
 return '<section class="tp-device-attachments" aria-label="Geräteanhänge"><h3>Dateianhänge</h3>'+
 '<form data-device-files-form><div class="tp-device-file-actions"><button type="button" class="tp-device-file-button" data-device-file-pick>Dateien auswählen</button>'+
 (allowCamera?'<button type="button" class="tp-device-file-button" data-device-photo-pick>Foto aufnehmen</button><input type="file" accept="image/*" capture="environment" data-device-photo hidden>':'')+
 '</div><label hidden><input name="attachments" type="file" multiple hidden></label><button type="submit" class="tp-device-file-button">Anhängen</button></form>'+
 '<p role="status" data-device-file-status></p><div data-device-file-list class="tp-device-file-list"></div></section>';
}
export async function listDeviceFiles(bucket,device){
 async function all(prefix){
  const files=[];
  for(let offset=0;;offset+=100){
   const {data,error}=await bucket.list(prefix,{limit:100,offset,sortBy:{column:"name",order:"asc"}});
   if(error)throw error;
   files.push(...(data||[]));
   if((data||[]).length<100)return files;
  }
 }
 const folders=(await all(device)).filter(x=>!x.id&&/^[0-9a-f-]{36}$/.test(x.name));
 const result=[];
 for(let i=0;i<folders.length;i+=8){
  const chunks=await Promise.all(folders.slice(i,i+8).map(async folder=>{
   const user=folder.name, prefix=device+"/"+user;
   return (await all(prefix)).filter(f=>f.id).map(f=>({path:prefix+"/"+f.name,user,name:deviceFilename(f.name),size:f.metadata?.size||0,created:f.created_at||""}));
  }));
  result.push(...chunks.flat());
 }
 return result.sort((a,b)=>b.created.localeCompare(a.created)||a.name.localeCompare(b.name,"de"));
}
export function mountDeviceAttachments(root,{db,config,device,user,admin=false,active=()=>true}){
 const form=root.querySelector("[data-device-files-form]"),doc=form.ownerDocument,win=doc.defaultView;
 const picker=form.elements.attachments, camera=form.querySelector("[data-device-photo]");
 const status=root.querySelector("[data-device-file-status]"),list=root.querySelector("[data-device-file-list]");
 const pick=form.querySelector("[data-device-file-pick]"),shoot=form.querySelector("[data-device-photo-pick]"),submit=form.querySelector("[type=submit]");
 const bucket=db.storage.from(deviceAttachmentBucket),transport=ticketUploadTransport(db,config,deviceAttachmentBucket);
 let busy=false,version=0,staged;
 const canChange=()=>active()&&!busy;
 const show=(label)=>{if(active())status.textContent=label;};
 const message=(err,fallback)=>err instanceof Error&&err.message?err.message:fallback;
 const sync=()=>{pick.disabled=busy;if(shoot)shoot.disabled=busy;submit.disabled=busy||!staged.files().length;for(const b of list.querySelectorAll("button"))b.disabled=busy;};
 staged=mountTicketClipboard(form,{validate:validateDeviceFiles,previewFiles:false,removeClass:"tp-device-file-button",hint:"Dateien auswählen oder hierher ziehen. Alle Dateitypen, max. 10 MB pro Datei und 10 Dateien / 50 MB je Upload.",onChange:()=>{if(staged)sync();},fail:e=>show(message(e,"Datei konnte nicht ausgewählt werden.")),canChange});
 pick.onclick=()=>picker.click();
 if(shoot)shoot.onclick=()=>camera.click();
 if(camera)camera.onchange=()=>{const files=Array.from(camera.files||[]);camera.value="";staged.addFiles(files);};
 function button(label,fn,name){
  const b=doc.createElement("button");b.type="button";b.className="tp-device-file-button";b.textContent=label;b.setAttribute("aria-label",label+" "+name);b.onclick=fn;return b;
 }
 async function load(){
  const rev=++version;
  const rows=await listDeviceFiles(bucket,device);
  if(!active()||rev!==version)return;
  list.replaceChildren();
  if(!rows.length){const empty=doc.createElement("p");empty.textContent="Noch keine Dateien angehängt.";list.append(empty);return;}
  for(const file of rows){
   const line=doc.createElement("div");line.className="tp-device-file-row";
   const text=doc.createElement("span");text.textContent=attachmentIcon(file.name)+" "+file.name+" · "+attachmentSize(file.size);
   line.append(text);
   line.append(button("Herunterladen",async()=>{
    if(!canChange())return;
    busy=true;sync();show("Download wird vorbereitet …");
    try {
     const {data,error}=await bucket.download(file.path);
     if(error||!data)throw error||Error("Datei fehlt.");
     if(!active())return;
     const blob=new Blob([data],{type:binary}),url=win.URL.createObjectURL(blob),a=doc.createElement("a");
     a.href=url;a.download=file.name;root.append(a);
     try{a.click();}finally{a.remove();win.setTimeout(()=>win.URL.revokeObjectURL(url),30_000);}
     show("Download gestartet.");
    }catch{show("Datei konnte nicht heruntergeladen werden.");}
    finally{busy=false;if(active())sync();}
   },file.name));
   if(file.user===user||admin)line.append(button("Löschen",async()=>{
    if(!canChange()||!win.confirm("Anhang „"+file.name+"“ löschen?"))return;
    busy=true;sync();
    try{
     const {data,error}=await bucket.remove([file.path]);
     if(error||!data?.some(x=>x.name===file.path))throw error||Error("Löschen nicht bestätigt.");
     try{await load();show("Anhang gelöscht.");}catch{show("Anhang gelöscht. Die Liste konnte nicht neu geladen werden.");}
    }catch{show("Anhang konnte nicht gelöscht werden.");}
    finally{busy=false;if(active())sync();}
   },file.name));
   list.append(line);
  }
  sync();
 }
 form.onsubmit=async e=>{
  e.preventDefault();if(!canChange())return;
  const files=staged.files();if(!files.length)return;
  try{validateDeviceFiles(files);}catch(err){show(message(err,"Dateien ungültig."));return;}
  busy=true;sync();const successful=[];let completed=0;
  try{
   for(const file of files){
    if(!active())break;
    const path=device+"/"+user+"/"+crypto.randomUUID()+"-"+encodedName(file.name);
    const progress=ratio=>staged.progress({completed,total:files.length,file:file.name,ratio});
    progress(0);
    try{
     const {error}=transport?await transport(path,file,binary,progress):await bucket.upload(path,file,{contentType:binary,cacheControl:"60",upsert:false});
     if(!error)successful.push(file);
    }catch{/* Leave the failed file in the queue so users can retry. */}
    completed++;progress(0);
   }
   if(!active())return;
   staged.removeFiles(successful);
   let refreshed=true;try{await load();}catch{refreshed=false;}
   const remaining=files.length-successful.length;
   show(successful.length+" von "+files.length+" Datei(en) angehängt."+(remaining?" Fehlgeschlagene Dateien können erneut versucht werden.":"")+(refreshed?"":" Liste konnte nicht geladen werden. Gerät erneut öffnen."));
  }finally{busy=false;if(active())sync();}
 };
 sync();show("Anhänge werden geladen …");
 load().then(()=>{if(!busy&&status.textContent==="Anhänge werden geladen …")show("");}).catch(()=>{if(!busy)show("Anhänge konnten nicht geladen werden.");});
 return {dispose:()=>staged.dispose()};
}
