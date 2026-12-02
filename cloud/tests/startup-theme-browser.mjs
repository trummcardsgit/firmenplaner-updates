import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFileSync,statSync} from "node:fs";
import {resolve,extname,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";
const production=process.env.RHTFLOW_PRODUCTION_BUILD==="1";
const scope=production?"/firmenplaner-updates/":"/rhtflow-test/";
const databaseHost=production?"ilmwoapvcluoravpsrjv.supabase.co":"cpycfxolqpidfjbhhsmr.supabase.co";
const root=fileURLToPath(new URL(production?"../public/":"../staging-preview/",import.meta.url));
const types={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".json":"application/json",".webmanifest":"application/manifest+json",".svg":"image/svg+xml",".png":"image/png",".webp":"image/webp",".avif":"image/avif",".woff2":"font/woff2"};
const server=createServer((req,res)=>{
 try{
  const path=new URL(req.url,"http://localhost").pathname;
  if(!path.startsWith(scope)){res.writeHead(404).end();return;}
  const file=resolve(root,decodeURIComponent(path.slice(scope.length)||"index.html"));
  if(!file.startsWith(root.endsWith(sep)?root:root+sep)||!statSync(file).isFile()){res.writeHead(404).end();return;}
  res.writeHead(200,{"Content-Type":types[extname(file)]||"application/octet-stream","Cache-Control":"no-store"}).end(readFileSync(file));
 }catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
let browser;
const src="data:image/webp;base64,UklGRjgAAABXRUJQVlA4ICwAAABwAQCdASoEAAEAAUAmJaACdAGIQAD+8JCi6T9T/Rf/UGf/6gz//UGfp4AAAA==";
const design={name:"CI Winter",palette:{accent:"#6ed9ff",background:"#08192e",surface:"#17344d"},assets:{logo:src,background:src,dashboard:src,space:src}};
try{
 browser=await chromium.launch();
 for(const scenario of ["season","storage","default","error"]){
  const context=await browser.newContext({viewport:{width:1280,height:800},serviceWorkers:"block"});
  let unlock,started=false;
  const delayed=new Promise(r=>unlock=r);
  try{
   await context.route("**/*",async route=>{
    const u=new URL(route.request().url());
    if(u.hostname==="127.0.0.1")return route.continue();
    if(u.hostname!==databaseHost)return route.abort();
    const headers={"access-control-allow-origin":"*","access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"*","content-type":"application/json"};
    if(route.request().method()==="OPTIONS")return route.fulfill({status:204,headers});
    if(u.pathname==="/rest/v1/rpc/tp_season_branding"){
     started=true;await delayed;
     return route.fulfill({status:scenario==="error"?400:200,headers,body:JSON.stringify(scenario==="error"?{message:"CI theme unavailable"}:{revision:"ci",design:scenario==="season"?design:scenario==="storage"?{...design,assets:{...design.assets,background:"storage:background/00000000-0000-4000-8000-000000000001.webp"}}:null})});
    }
    if(u.pathname.startsWith("/storage/v1/object/")&&u.pathname.endsWith("/tp-season-backgrounds/background/00000000-0000-4000-8000-000000000001.webp"))return route.fulfill({status:200,headers:{...headers,"content-type":"image/webp"},body:Buffer.from(src.split(",")[1],"base64")});
    return route.fulfill({status:200,headers,body:"{}"});
   });
   const page=await context.newPage(),errors=[];
   page.on("pageerror",e=>errors.push(e.message));
   await page.addInitScript(()=>{
    window.__startupPaints=[];
    function observe(){
     const root=document.documentElement;
     if(root&&!root.hidden){
      for(const id of ["auth","app"]){
       const el=document.getElementById(id);
       if(el&&getComputedStyle(el).visibility==="visible"&&getComputedStyle(el).display!=="none"&&el.getBoundingClientRect().height>0){
        if(window.__startupPaints.length<100)window.__startupPaints.push({id,pending:root.hasAttribute("data-startup-pending"),accent:root.style.getPropertyValue("--season-accent"),season:root.classList.contains("tp-season-active")});
       }
      }
     }
     requestAnimationFrame(observe);
    }
    requestAnimationFrame(observe);
   });
   await page.goto("http://127.0.0.1:"+server.address().port+scope,{waitUntil:"domcontentloaded"});
   for(let i=0;i<100&&!started;i++)await new Promise(r=>setTimeout(r,50));
   assert.ok(started,"Actual app requested active season");
   await page.locator("#tp-startup-screen").waitFor({state:"visible"});
   assert.equal(await page.locator("#auth").isVisible(),false,"No default login flash while season is loading");
   assert.equal(await page.locator("#app").isVisible(),false,"No old app layout while season is loading");
   assert.equal(await page.evaluate(()=>window.__startupPaints.length),0);
   unlock();
   if(scenario==="error"){
    await page.locator("#tp-startup-default").waitFor({state:"visible"});
    assert.equal(await page.locator("#auth").isVisible(),false,"Do not silently display a wrong theme on request failure");
    await page.locator("#tp-startup-default").click();
   }
   await page.locator("#tp-startup-screen").waitFor({state:"hidden"});
   await page.locator("#login-email").waitFor({state:"visible"});
   assert.equal(await page.locator("html").getAttribute("data-startup-pending"),null);
   if(scenario==="season"||scenario==="storage"){
    assert.equal(await page.locator(".auth-logo").getAttribute("src"),src);
    const result=await page.evaluate(()=>({active:document.documentElement.classList.contains("tp-season-active"),accent:document.documentElement.style.getPropertyValue("--season-accent"),background:document.documentElement.style.getPropertyValue("--season-art-background")}));
    assert.equal(result.active,true);assert.equal(result.accent,"#6ed9ff");assert.ok(result.background.includes(scenario==="storage"?"blob:":"data:image/webp"));
    await page.waitForFunction(()=>window.__startupPaints.length>0);
    assert.ok((await page.evaluate(()=>window.__startupPaints)).every(p=>!p.pending&&p.season&&p.accent==="#6ed9ff"),"Every visible app frame must already have the current season");
   }
   assert.deepEqual(errors,[],"No application script errors");
  }finally{unlock();await context.close();}
 }
 console.log("Chromium startup: actual release application, delayed current season, first-paint gate, no theme/login flash, default season and explicit network-error fallback passed");
}finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
