// Scope-local update checks work in standalone PWAs as well as browser tabs.
// Never clear login/session storage, subscriptions or data caches.
const validVersion=value=>typeof value==="string"&&/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(value);
export function isNewerVersion(candidate,current){
 if(!validVersion(candidate)||!validVersion(current))return false;
 const a=candidate.split(".").map(Number),b=current.split(".").map(Number);
 for(let i=0;i<3;i++){if(a[i]!==b[i])return a[i]>b[i];}
 return false;
}
export function startPwaUpdater(win=window){
 const doc=win.document,nav=win.navigator;
 const version=doc.querySelector('meta[name="rhtflow-version"]')?.content;
 const panel=doc.getElementById("tp-pwa-update"),status=doc.getElementById("tp-pwa-update-status");
 if(!validVersion(version)||!panel||!status)return null;
 const install=panel.querySelector("[data-pwa-update-install]"),dismiss=panel.querySelector("[data-pwa-update-dismiss]");
 const buttons=[...doc.querySelectorAll("[data-pwa-update-check]")];
 const base=new URL("./",win.location.href),sw=nav.serviceWorker;
 let pending=null,checking=null,workerCheck=null,registration=null,showResult=false,dismissed=null,serial=0;
 function show(text,offer=false){status.textContent=text;install.hidden=!offer;panel.hidden=false;}
 function offer(force=false){
  if(pending&&(force||dismissed!==pending))show("Version "+pending+" ist verfügbar. Du verwendest "+version+". Speichere offene Eingaben und aktualisiere die App.",true);
 }
 function refreshWorker(){
  if(!sw||workerCheck||nav.onLine===false)return;
  workerCheck=(async()=>{
   try{
    registration=registration||await sw.register(new URL("sw.js",base).href,{scope:base.href,updateViaCache:"none"});
    await registration.update();
   }catch(error){console.warn("PWA-Updateprüfung",error);}
  })().finally(()=>{workerCheck=null;});
 }
 function check(manual=false){
  if(manual)showResult=true;
  if(nav.onLine===false){if(showResult){show("Keine Internetverbindung. Updates können derzeit nicht geprüft werden.",!!pending);showResult=false;}return Promise.resolve(null);}
  refreshWorker();
  if(checking)return checking;
  if(manual)show("Suche nach Updates …",false);
  checking=(async()=>{
   try{
    const url=new URL("release.json",base);url.searchParams.set("check",String(Date.now())+"-"+(++serial));
    const response=await win.fetch(url.href,{cache:"no-store",credentials:"same-origin",redirect:"error"});
    if(!response.ok)throw Error("Release nicht verfügbar");
    const release=await response.json();
    if(!validVersion(release?.version))throw Error("Ungültige Versionsinformation");
    if(isNewerVersion(release.version,version)){pending=release.version;offer(showResult);}
    else if(!pending&&showResult)show("RHTFLOW "+version+" ist aktuell.");
    else if(pending)offer(showResult);
    return release.version;
   }catch{
    if(showResult)show("Updateprüfung derzeit nicht möglich. Bitte erneut versuchen.",!!pending);
    return null;
   }finally{showResult=false;checking=null;}
  })();
  return checking;
 }
 function applyUpdate(){
  if(!pending)return;
  if(nav.onLine===false){show("Bitte stelle eine Internetverbindung her, bevor du aktualisierst.",true);return;}
  if(doc.querySelector("dialog[open]")){show("Bitte speichere oder schließe zuerst das offene Fenster. Danach kannst du die App aktualisieren.",true);return;}
  const url=new URL(win.location.href);
  if(["code","access_token","refresh_token","token_hash"].some(k=>url.searchParams.has(k))||/(?:access_token|refresh_token|token_hash)=/.test(url.hash)){
   show("Bitte beende zuerst die Anmeldung oder Passwort-Wiederherstellung.",true);return;
  }
  if(!win.confirm("RHTFLOW jetzt auf "+pending+" aktualisieren? Bitte speichere vorher alle offenen Eingaben."))return;
  // A fresh same-scope navigation, not a reload of the already loaded modules.
  // Existing deep-link parameters and hash are preserved.
  url.searchParams.set("pwa-update",pending);
  url.searchParams.set("pwa-reload",String(Date.now()));
  win.location.replace(url.href);
 }
 buttons.forEach(button=>button.addEventListener("click",()=>void check(true)));
 install.addEventListener("click",applyUpdate);
 dismiss.addEventListener("click",()=>{dismissed=pending;panel.hidden=true;});
 const resume=()=>{if(!doc.hidden)void check();};
 win.addEventListener("focus",resume);win.addEventListener("pageshow",resume);win.addEventListener("online",resume);
 doc.addEventListener("visibilitychange",resume);
 sw?.addEventListener("controllerchange",resume);
 win.setInterval(resume,60000);
 void check();
 return {check,version};
}
if(typeof window!=="undefined"&&window.document)startPwaUpdater(window);
