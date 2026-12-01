// Arm the gate before first paint. Never return to the splash after startup.
export function createStartupScreen(win,timeoutMs=12000){
 const doc=win.document,root=doc.documentElement;
 const screen=doc.getElementById("tp-startup-screen"),status=doc.getElementById("tp-startup-status");
 const retry=doc.getElementById("tp-startup-retry"),fallback=doc.getElementById("tp-startup-default");
 if(!screen||!status||!retry||!fallback)return null;
 let themeReady=false,sessionReady=false,viewReady=true,themeFailed=false,timedOut=false,viewToken=0;
 let pending=root.hasAttribute("data-startup-pending");
 let timer=null;
 function update(){
  if(!pending)return;
  if(themeReady&&sessionReady&&viewReady){
   pending=false;win.clearTimeout(timer);screen.hidden=true;root.removeAttribute("data-startup-pending");return;
  }
  retry.hidden=!(themeFailed||timedOut);
  fallback.hidden=!(sessionReady&&(themeFailed||timedOut));
  fallback.textContent=themeReady?"App öffnen":"Mit Standarddesign öffnen";
  status.textContent=timedOut?"Der Start dauert länger als erwartet. Du kannst es erneut versuchen."
   :themeFailed?"Das aktuelle Design konnte nicht geladen werden. Bitte versuche es erneut."
   :!themeReady?"Aktuelles Design wird geladen …"
   :!sessionReady?"Anmeldung wird geprüft …":"Deine Übersicht wird vorbereitet …";
 }
 retry.addEventListener("click",()=>win.location.reload());
 fallback.addEventListener("click",()=>{if(!fallback.hidden&&pending){themeReady=true;viewReady=true;update();}});
 if(pending)timer=win.setTimeout(()=>{timedOut=true;update();},timeoutMs);
 else screen.hidden=true;
 update();
 return {
  get pending(){return pending;},
  get themeReady(){return themeReady;},
  markThemeReady(){themeReady=true;themeFailed=false;update();},
  markThemeFailed(){if(!themeReady){themeFailed=true;update();}},
  markSessionReady(){sessionReady=true;update();},
  waitForView(promise){
   if(!pending)return;
   const token=++viewToken;viewReady=false;update();
   const ready=()=>{if(token===viewToken){viewReady=true;update();}};
   Promise.resolve(promise).then(ready,ready);
  },
  clearView(){viewToken++;viewReady=true;update();}
 };
}
// Assets were already validated by cleanDesign. Pre-decode without allowing
// a corrupt/slow image to hold the application indefinitely.
export async function preloadSeasonArtwork(design,win=window,timeoutMs=2000){
 const sources=[...new Set(Object.values(design?.assets||{}))];
 if(!sources.length||typeof win.Image!=="function")return;
 let timer=null;
 const images=sources.map(async src=>{
  try{const image=new win.Image();image.src=src;if(typeof image.decode==="function")await image.decode();}catch{}
 });
 try{
  await Promise.race([Promise.allSettled(images),new Promise(resolve=>{timer=win.setTimeout(resolve,timeoutMs);})]);
 }finally{if(timer!==null)win.clearTimeout(timer);}
}
export const startupScreen=typeof window!=="undefined"&&window.document?createStartupScreen(window):null;
