const SCOPE=new URL(self.registration.scope);
const CACHE_PREFIX="tp-cache:"+SCOPE.pathname+":";
const CACHE=CACHE_PREFIX+"v2.2.51-branding.e9d1cfb5bffe";
const ownURL=value=>{try{const u=new URL(value,SCOPE);return u.origin===SCOPE.origin&&u.pathname.startsWith(SCOPE.pathname)?u.href:SCOPE.href;}catch{return SCOPE.href;}};
const ownRequest=value=>{try{const u=new URL(value);return u.origin===SCOPE.origin&&u.pathname.startsWith(SCOPE.pathname);}catch{return false;}};
const ASSETS=["./rht-v2251-activation.js","./rht-v2251-admin.css","./rht-v2251-admin.js","./rht-v2251-app.js","./rht-v2251-avatar-frames.css","./rht-v2251-avatar-render.js","./rht-v2251-battlepass.js","./rht-v2251-bp-art.js","./rht-v2251-bp-inventory.js","./rht-v2251-bp-master-motion.js","./rht-v2251-bp-member-cosmetics.js","./rht-v2251-bp-season-admin.js","./rht-v2251-bp-season-template.js","./rht-v2251-bp-studio.css","./rht-v2251-bp-studio.js","./rht-v2251-bp-test-art.js","./rht-v2251-company-editor.js","./rht-v2251-company-search.js","./rht-v2251-config.js","./rht-v2251-device-attachments.js","./rht-v2251-dictation.js","./rht-v2251-due-presets.js","./rht-v2251-entry-text-editor.js","./rht-v2251-exchange-inbox.js","./rht-v2251-extended.js","./rht-v2251-frame-guard.js","./rht-v2251-game-progression.css","./rht-v2251-game-progression.js","./rht-v2251-it-devices.js","./rht-v2251-it-service.css","./rht-v2251-menu-preferences.js","./rht-v2251-mfa.js","./rht-v2251-prestige-admin.css","./rht-v2251-prestige-admin.js","./rht-v2251-prestige-icons.js","./rht-v2251-profile-avatar.js","./rht-v2251-profile-card-viewer.css","./rht-v2251-profile-card-viewer.js","./rht-v2251-pwa-update.js","./rht-v2251-recovery.js","./rht-v2251-rhtflow-21.js","./rht-v2251-season-backgrounds.js","./rht-v2251-season-design.js","./rht-v2251-season-editor.css","./rht-v2251-season-palette.js","./rht-v2251-season-preview.js","./rht-v2251-solution-admin.js","./rht-v2251-startup-screen.js","./rht-v2251-styles.css","./rht-v2251-table-editor.js","./rht-v2251-task-projects.js","./rht-v2251-ticket-attachments.js","./rht-v2251-ticket-awards.js","./rht-v2251-ticket-filter-preferences.js","./rht-v2251-ticket-text-editor.js","./rht-v2251-tickets.css","./rht-v2251-tickets.js","./rht-v2251-trophies.js","./rht-v2251-trophy-showcases.js","./rht-v2251-vice-city-theme.css","./rht-v2251-work-categories.js","./icons/rhtflow-taskbar-v2-52e21a2e1a-16.png","./icons/rhtflow-taskbar-v2-52e21a2e1a-24.png","./icons/rhtflow-taskbar-v2-52e21a2e1a-32.png","./icons/rhtflow-taskbar-v2-52e21a2e1a-48.png","./icons/rhtflow-taskbar-v2-52e21a2e1a-64.png","./icons/rhtflow-taskbar-v2-52e21a2e1a-128.png","./icons/rhtflow-taskbar-v2-52e21a2e1a-192.png","./icons/rhtflow-taskbar-v2-52e21a2e1a-256.png","./icons/rhtflow-taskbar-v2-52e21a2e1a-512.png","./icons/rhtflow-taskbar-v2-52e21a2e1a-maskable-512.png","./icons/rhtflow-taskbar-v2-52e21a2e1a.ico","./icons/menu-tickets.webp","./icons/menu-admin.webp","./exchange-inbox.js","./icons/hd-mailinbox.svg","./device-attachments.js","./company-editor.js","./entry-text-editor.js","./it-devices.js","./it-service.css","./icons/hd-devices.svg","./work-categories.js","./season-backgrounds.js","./startup-screen.js","./pwa-update.js","./avatar-render.js","./avatar-frames.css","./icons/nav-space.svg","./icons/nav-careercenter.svg","./icons/ticket-achievements/closed_5.svg","./icons/ticket-achievements/closed_25.svg","./icons/ticket-achievements/closed_75.svg","./icons/ticket-achievements/closed_150.svg","./icons/ticket-achievements/closed_250.svg","./icons/ticket-achievements/closed_500.svg","./icons/ticket-achievements/closed_1000.svg","./icons/ticket-achievements/urgent_1.svg","./icons/ticket-achievements/high_10.svg","./icons/ticket-achievements/low_10.svg","./icons/ticket-achievements/company_5.svg","./icons/ticket-achievements/comment_10.svg","./icons/ticket-achievements/comment_50.svg","./icons/ticket-achievements/edit_5.svg","./icons/ticket-achievements/accept_20.svg","./icons/ticket-achievements/resolution_15.svg","./icons/ticket-achievements/timed_10.svg","./icons/ticket-achievements/day_3.svg","./icons/ticket-achievements/days_15.svg","./icons/ticket-achievements/people_5.svg","./bp-season-admin.js","./bp-studio.js","./bp-studio.css","./bp-season-template.js","./icons/bp-winter-1.svg","./icons/bp-winter-2.svg","./icons/bp-winter-3.svg","./icons/bp-winter-4.svg","./icons/bp-winter-5.svg","./icons/bp-winter-6.svg","./icons/bp-winter-7.svg","./icons/bp-winter-8.svg","./icons/bp-winter-9.svg","./icons/bp-winter-10.svg","./icons/bp-winter-11.svg","./icons/bp-winter-12.svg","./icons/bp-winter-13.svg","./icons/bp-winter-14.svg","./icons/bp-winter-15.svg","./icons/bp-winter-16.svg","./icons/bp-winter-17.svg","./icons/bp-winter-18.svg","./icons/bp-winter-19.svg","./icons/bp-winter-20.svg","./icons/bp-winter-21.svg","./icons/bp-winter-22.svg","./icons/bp-winter-23.svg","./icons/bp-winter-24.svg","./icons/bp-winter-25.svg","./icons/bp-winter-26.svg","./icons/bp-winter-27.svg","./icons/bp-winter-28.svg","./icons/bp-winter-29.svg","./icons/bp-winter-30.svg","./season-design.js","./season-palette.js","./season-preview.js","./season-editor.css","./bp-member-cosmetics.js","./bp-test-art.js","./bp-master-motion.js","./bp-art.js","./icons/bp-reward-1.svg","./icons/bp-reward-2.svg","./icons/bp-reward-3.svg","./icons/bp-reward-4.svg","./icons/bp-reward-5.svg","./icons/bp-reward-6.svg","./icons/bp-reward-7.svg","./icons/bp-reward-8.svg","./icons/bp-reward-9.svg","./icons/bp-reward-10.svg","./icons/bp-reward-11.svg","./icons/bp-reward-12.svg","./icons/bp-reward-13.svg","./icons/bp-reward-14.svg","./icons/bp-reward-15.svg","./icons/bp-reward-16.svg","./icons/bp-reward-17.svg","./icons/bp-reward-18.svg","./icons/bp-reward-19.svg","./icons/bp-reward-20.svg","./icons/bp-reward-21.svg","./icons/bp-reward-22.svg","./icons/bp-reward-23.svg","./icons/bp-reward-24.svg","./icons/bp-reward-25.svg","./icons/bp-reward-26.svg","./icons/bp-reward-27.svg","./icons/bp-reward-28.svg","./icons/bp-reward-29.svg","./icons/bp-reward-30.svg","./icons/calling-card-0.svg","./icons/calling-card-3.svg","./icons/calling-card-11.svg","./icons/calling-card-21.svg","./icons/calling-card-30.svg","./bp-inventory.js","./icons/hd-inventory.avif","./battlepass.js","./rhtflow-21.js","./icons/hd-statistics.avif","./ticket-text-editor.js","./vendor/docx-9.15.3.js","./vendor/mammoth-1.13.0.js","./vendor/supabase-2.95.3.js","./frame-guard.js","./ticket-filter-preferences.js","./profile-avatar.js","./profile-card-viewer.js","./profile-card-viewer.css","./icons/profile-card-demo.svg","./menu-preferences.js","./mfa.js","./trophy-showcases.js","./activation.js","./ticket-attachments.js","./solution-admin.js","./recovery.js","./ticket-awards.js","./icons/ticket-award-1.svg","./icons/ticket-award-10.svg","./icons/ticket-award-50.svg","./icons/ticket-award-100.svg","./admin.js","./admin.css","./icons/hd-admin.svg","./tickets.js","./tickets.css","./icons/hd-tickets.svg","./trophies.js","./icons/trophies/manifest.json","./icons/trophies/trophy-1.svg","./icons/trophies/trophy-2.svg","./icons/trophies/trophy-3.svg","./icons/trophies/trophy-4.svg","./icons/trophies/trophy-5.svg","./icons/trophies/trophy-6.svg","./icons/trophies/trophy-7.svg","./icons/trophies/trophy-8.svg","./icons/trophies/trophy-9.svg","./icons/trophies/trophy-10.svg","./icons/trophies/trophy-11.svg","./icons/trophies/trophy-12.svg","./icons/trophies/trophy-13.svg","./icons/trophies/trophy-14.svg","./icons/trophies/trophy-15.svg","./icons/trophies/trophy-16.svg","./icons/trophies/trophy-17.svg","./icons/trophies/trophy-18.svg","./icons/trophies/trophy-19.svg","./icons/trophies/trophy-20.svg","./icons/trophies/trophy-21.svg","./icons/trophies/trophy-22.svg","./icons/trophies/trophy-23.svg","./icons/trophies/trophy-24.svg","./icons/trophies/trophy-25.svg","./icons/trophies/trophy-26.svg","./icons/trophies/trophy-27.svg","./icons/trophies/trophy-28.svg","./icons/trophies/trophy-29.svg","./icons/trophies/trophy-30.svg","./icons/trophies/trophy-31.svg","./icons/trophies/trophy-32.svg","./icons/trophies/trophy-33.svg","./icons/trophies/trophy-34.svg","./icons/trophies/trophy-35.svg","./icons/trophies/trophy-36.svg","./icons/trophies/trophy-37.svg","./icons/trophies/trophy-38.svg","./icons/trophies/trophy-39.svg","./icons/trophies/trophy-40.svg","./icons/trophies/trophy-41.svg","./icons/trophies/trophy-42.svg","./icons/trophies/trophy-43.svg","./icons/trophies/trophy-44.svg","./icons/trophies/trophy-45.svg","./icons/trophies/trophy-46.svg","./icons/trophies/trophy-47.svg","./icons/trophies/trophy-48.svg","./icons/trophies/trophy-49.svg","./icons/trophies/trophy-50.svg","./icons/hd-dashboard.svg","./icons/hd-tasks.svg","./icons/hd-notes.svg","./icons/hd-solutions.svg","./icons/hd-projects.svg","./icons/hd-documents.svg","./icons/hd-companies.svg","./icons/hd-settings.svg","./icons/hd-career.svg","./","./index.html","./styles.css","./vice-city-theme.css","./game-progression.css","./game-progression.js","./prestige-icons.js","./prestige-admin.js","./prestige-admin.css","./app.js","./company-search.js","./due-presets.js","./extended.js","./task-projects.js","./table-editor.js","./dictation.js","./config.js","./manifest.webmanifest","./icons/icon-192.png","./icons/icon-512.png","./icons/apple-touch-icon.png","./icons/icon-maskable-512.png","./icons/logo-full.webp","./icons/nav-vicecity.webp","./icons/nav-dashboard.webp","./icons/nav-tasks.webp","./icons/nav-notes.webp","./icons/nav-career.webp","./icons/nav-solutions.webp","./icons/nav-projects.webp","./icons/nav-documents.webp","./icons/nav-companies.webp","./icons/nav-settings.webp","./icons/prestige-1.webp","./icons/prestige-2.webp","./icons/prestige-3.webp","./icons/prestige-4.webp","./icons/prestige-5.webp","./icons/prestige-6.webp","./icons/prestige-7.webp","./icons/prestige-8.webp","./icons/prestige-9.webp","./icons/prestige-10.webp","./icons/prestige-master.webp"];
self.addEventListener("install",event=>{
 event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS.map(asset=>new Request(new URL(asset,SCOPE),{cache:"reload"})))).then(()=>self.skipWaiting()));
});
self.addEventListener("activate",event=>{
 event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE&&k.startsWith(CACHE_PREFIX)).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener("fetch",event=>{
 const req=event.request;
 if(req.method!=="GET" || !ownRequest(req.url))return;
 // OAuth callback URLs include one-time codes. Never save query strings in Cache Storage.
 const u=new URL(req.url);
 const local=u.pathname.slice(SCOPE.pathname.length);
 // The release manifest must never be served from an old app cache.
 if(local==="release.json"){event.respondWith(fetch(req,{cache:"no-store"}).catch(()=>Response.error()));return;}
 // Keep TEST distinct from the existing installed production app. Manifest ids
 // are resolved against the origin, not the manifest directory: "./" collided.
 // Also repair previously cached season manifests without deleting user data.
 if(local==="manifest.webmanifest"&&SCOPE.pathname==="/rhtflow-test/"){
  event.respondWith((async()=>{
   const key=new URL("manifest.webmanifest",SCOPE).href;
   const seasonal=await caches.open("tp-season-public:"+SCOPE.pathname);
   const options={cache:"no-store"};
   let manifest;
   const parse=async(response)=>{try{if(!response?.ok)return null;const value=await response.json();return value&&typeof value==="object"&&!Array.isArray(value)?value:null;}catch{return null;}};
   manifest=await parse(await seasonal.match(key));
   if(!manifest){try{manifest=await parse(await fetch(key,options));}catch{}}
   if(!manifest)manifest=await parse(await (await caches.open(CACHE)).match(key));
   if(!manifest)return Response.error();
   return new Response(JSON.stringify({...manifest,id:"/rhtflow-test/",start_url:"/rhtflow-test/",scope:"/rhtflow-test/",name:"RHTFLOW TEST",short_name:"RHTFLOW TEST"}),{headers:{"Content-Type":"application/manifest+json; charset=utf-8","Cache-Control":"no-store"}});
  })());return;
 }
 // Separate scope-specific cache contains only public administrator-approved PWA branding.
 if(!u.search&&(local==="manifest.webmanifest"||/^season-icon-[0-9-]+-(192|512)\.png$/.test(local))){
  event.respondWith((async()=>{const cache=await caches.open("tp-season-public:"+SCOPE.pathname);const hit=await cache.match(req);if(hit)return hit;if(local!=="manifest.webmanifest")return new Response("",{status:404});try{return await fetch(req);}catch{return await (await caches.open(CACHE)).match(req)||Response.error();}})());return;
 }
 if(u.search){
  event.respondWith(fetch(req,{cache:"no-store"}).catch(()=>req.mode==="navigate"?caches.open(CACHE).then(cache=>cache.match(new URL("./index.html",SCOPE).href)):Response.error()));
  return;
 }
 event.respondWith((async()=>{
  try{const res=await fetch(req,{cache:req.mode==="navigate"?"no-store":"no-cache"});if(res.ok){try{await (await caches.open(CACHE)).put(req,res.clone());}catch{}}return res;}
  catch{const cache=await caches.open(CACHE);return await cache.match(req)||(req.mode==="navigate"?await cache.match(new URL("./index.html",SCOPE).href):null)||Response.error();}
 })());
});
self.addEventListener("push",event=>{
 let payload={};
 try{payload=event.data?.json()||{};}catch{payload={body:event.data?.text()||""};}
 const scopeURL=new URL(self.registration.scope);
 let url=scopeURL.href;
 try{
  const intended=new URL(String(payload.url||""),scopeURL);
  if(intended.origin===scopeURL.origin && intended.pathname.startsWith(scopeURL.pathname))url=intended.href;
 }catch{}
 // Structured ticket payloads are rendered consistently, including after app updates.
 const priorityLabels={low:"🟢 Niedrig",normal:"🔵 Normal",high:"🟠 Hoch",urgent:"🔴 Dringend"};
 const ticket=payload.ticket;
 let title=String(payload.title||"RHTFLOW – Erinnerung").slice(0,140);
 let body=String(payload.body||"Du hast eine Aufgabe.").slice(0,300);
 const isLegacyTicket=new URL(url).searchParams.has("ticket")||String(payload.tag||"").startsWith("tp-ticket-");
 if(payload.type==="ticket"&&ticket&&/^\d+$/.test(String(ticket.id))&&typeof ticket.company==="string"&&ticket.company.trim()&&typeof ticket.title==="string"&&ticket.title.trim()&&Object.hasOwn(priorityLabels,ticket.priority)){
  title=ticket.company.replace(/\s+/gu," ").trim().slice(0,140);
  body=ticket.title.replace(/\s+/gu," ").trim().slice(0,200)+"\nPriorität: "+priorityLabels[ticket.priority];
  const target=new URL(SCOPE.href);target.searchParams.set("ticket",String(ticket.id));url=target.href;
 }else if(isLegacyTicket){
  // Old in-flight pushes contain no company/title/priority. Do not expose their legacy #ID.
  title="RHTFLOW";body="Ticket in RHTFLOW öffnen";
 }
 event.waitUntil(self.registration.showNotification(title,{
  body,
  icon:"./icons/icon-192.png",badge:"./icons/icon-192.png",
  tag:CACHE_PREFIX+String(payload.tag||"reminder"),
  timestamp:Date.now(),
  data:{url}
 }));
});
self.addEventListener("notificationclick",event=>{
 event.notification.close();
 const url=ownURL(event.notification.data?.url||SCOPE.href);
 event.waitUntil((async()=>{
  const windows=await clients.matchAll({type:"window",includeUncontrolled:true});
  for(const client of windows){
   if(ownRequest(client.url)){
    if(client.url===url)return client.focus();
    if("navigate" in client){try{const navigated=await client.navigate(url);if(navigated)return navigated.focus();}catch{}}
    // If navigation fails, open the exact scoped ticket instead of focusing an unrelated view.
    continue;
   }
  }
  return clients.openWindow(url);
 })());
});
