import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFileSync} from "node:fs";
import {resolve,extname,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";
import {createHash} from "node:crypto";
const root=fileURLToPath(new URL(process.env.RHTFLOW_TEST_BUILD==="1"?"../staging-preview/":"../public/",import.meta.url));
const production=process.env.RHTFLOW_PRODUCTION_BUILD==="1";
const release=process.env.RHTFLOW_TEST_BUILD==="1"||production?JSON.parse(readFileSync(resolve(root,"release.json"),"utf8")):null;
const prefix=release?"rht-v"+release.version.replaceAll(".","")+"-":"";
const html=readFileSync(resolve(root,"index.html"),"utf8");
const sheets=[...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(m=>m[1]);
const b64="UklGRsQAAABXRUJQVlA4WAoAAAACAAAAAwAAAwAAQU5JTQYAAAAAAAAAAABBTk1GSgAAAAAAAAAAAAMAAAMAAJYAAAJWUDggMgAAADABAJ0BKgQABAABQCYloAADcAD+8ut///mwP/bz/wR6Af//0uD//pcH//S4P/SkAAAAQU5NRkYAAAAAAAAAAAADAAADAACWAAAAVlA4IC4AAAA0AQCdASoEAAQAAAAmJaAAA3AA/vtV4///S4P/+lwf/9Lg/9Lg//rV5Vesq6AA";
const image="data:image/webp;base64,"+b64;
const still="UklGRjgAAABXRUJQVlA4ICwAAABwAQCdASoEAAEAAUAmJaACdAGIQAD+8JCi6T9T/Rf/UGf/6gz//UGfp4AAAA==";
const fixture='<html><head>'+sheets.map(s=>'<link rel="stylesheet" href="'+s+'">').join("")+'<style>html,body{min-height:100vh}#surface-sample{width:128px;height:110px;margin:12px;background:none}#hero-sample{width:128px;height:110px;margin:12px;padding:0;display:block}</style></head><body class="vice-city-theme"><section id="tp-season-admin"></section><script type="module" src="/fixture.js"></script></body></html>';
const js="import {createSeasonAdmin,applySeasonDesign} from \"/PREFIXseason-design.js\";import {loadSeasonBackgrounds,disposeSeasonBackgrounds,pruneSeasonBackgroundCache,backgroundPath} from \"/PREFIXseason-backgrounds.js\";\nlet saved=null,revision=0,live={},files=new Map(),retired=new Set();window.messages=[];window.errors=[];window.removed=[];window.failRemove=false;window.downloads=0;\nconst usage=()=>({files:files.size,bytes:[...files.values()].reduce((s,b)=>s+b.size,0),reclaimable:[...retired].filter(p=>files.has(p)).length});\nconst retire=(old,next)=>{for(const k of [\"background\",\"battlepass\"]){const p=backgroundPath(old?.assets?.[k],k);if(p&&old.assets[k]!==next.assets[k])retired.add(p);}};\nconst db={storage:{from(bucket){if(bucket!==\"tp-season-backgrounds\")throw Error(\"Wrong bucket\");return {\n async upload(p,b,opt){if(files.has(p)||opt.upsert||opt.contentType!==\"image/webp\")throw Error(\"Upload guard\");files.set(p,b);return {data:{path:p}};},\n async download(p){window.downloads++;return files.has(p)?{data:files.get(p)}:{error:Error(\"Missing\")};},\n async remove(paths){if(window.failRemove)return {error:Error(\"Simulated Storage failure\")};const out=[];for(const p of paths){if(Object.values(saved?.assets||{}).includes(\"storage:\"+p))throw Error(\"Referenced file\");if(files.delete(p)){retired.delete(p);window.removed.push(p);out.push({name:p});}}return {data:out};}\n};}},async rpc(fn,args){\n if(fn!==\"tp_admin_season_design\")throw Error(\"Unexpected RPC\");\n const row=()=>({id:1,revision,...saved});\n if(args.p_action===\"background_usage\")return {data:usage()};\n if(args.p_action===\"background_cleanup\")return {data:[...retired].filter(p=>files.has(p))};\n if(args.p_action===\"list\")return{data:saved?[row()]:[]};\n if(args.p_action===\"get\")return{data:row()};\n if(args.p_action===\"save\"){if(saved&&args.p_revision!==revision)throw Error(\"Stale revision\");const next=structuredClone(args.p_payload);for(const k of [\"background\",\"battlepass\"]){const p=backgroundPath(next.assets[k],k);if(p&&!files.has(p))throw Error(\"Missing file\");}retire(saved,next);saved=next;revision++;window.saved=structuredClone(saved);return{data:row()};}\n if(args.p_action===\"background_remove\"){if(args.p_revision!==revision)throw Error(\"Stale revision\");const next=structuredClone(saved);for(const k of args.p_payload.key===\"both\"?[\"background\",\"battlepass\"]:[args.p_payload.key])delete next.assets[k];retire(saved,next);saved=next;revision++;window.saved=structuredClone(saved);return {data:row()};}\n throw Error(\"Unexpected RPC \"+args.p_action);\n}};\nwindow.storageState=()=>usage();\nwindow.fileDigest=async key=>{const blob=files.get(backgroundPath(saved.assets[key],key));const digest=await crypto.subtle.digest(\"SHA-256\",await blob.arrayBuffer());return [...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,\"0\")).join(\"\");};\nwindow.refreshLive=async()=>{const next=await loadSeasonBackgrounds(db,saved?.assets||{},{publicCache:true});applySeasonDesign(document,saved,\"dashboard\",next);disposeSeasonBackgrounds(live);live=next;await pruneSeasonBackgroundCache(saved?.assets||{});};\nconst admin=createSeasonAdmin({document,db,userId:()=>\"ci\",isAdmin:()=>true,notice:m=>window.messages.push(m),fail:e=>window.errors.push(e.message),onChange:window.refreshLive});await admin.open();window.ready=true;".replaceAll("PREFIX",prefix);
const types={".js":"text/javascript",".css":"text/css",".svg":"image/svg+xml",".webp":"image/webp",".png":"image/png",".avif":"image/avif",".woff2":"font/woff2"};
const server=createServer((req,res)=>{
 const url=new URL(req.url,"http://localhost");
 if(url.pathname==="/"){res.writeHead(200,{"content-type":"text/html"}).end(fixture);return;}
 if(url.pathname==="/fixture.js"){res.writeHead(200,{"content-type":"text/javascript"}).end(js);return;}
 const file=resolve(root,"."+url.pathname);
 if(!file.startsWith(root.endsWith(sep)?root:root+sep)){res.writeHead(404).end();return;}
 try{res.writeHead(200,{"content-type":types[extname(file)]||"application/octet-stream"}).end(readFileSync(file));}catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
let browser;
try{
 browser=await chromium.launch();
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const page=await browser.newPage({viewport});
  await page.goto("http://127.0.0.1:"+server.address().port);
  await page.waitForFunction(()=>window.ready);
  page.on("dialog",dialog=>dialog.accept());
  await page.locator("[data-season-new]").click();
  await page.locator('#tp-season-form [name="name"]').fill("Animated backgrounds");
  // A valid 2.1 MB RIFF with an ignorable trailing JUNK chunk; frame data is unchanged.
  const source=Buffer.from(b64,"base64"),large=Buffer.alloc(2100000);
  source.copy(large);large.writeUInt32LE(large.length-8,4);large.write("JUNK",source.length);large.writeUInt32LE(large.length-source.length-8,source.length+4);
  const digest=createHash("sha256").update(large).digest("hex");
  const upload=async(key,buffer)=>{
   const selector='[data-season-thumb="'+key+'"] img';
   const old=await page.locator(selector).getAttribute("src",{timeout:1000}).catch(()=>null);
   await page.locator('[data-season-file="'+key+'"]').setInputFiles({name:"background.webp",mimeType:"image/webp",buffer});
   await page.waitForFunction(({key,old})=>{const src=document.querySelector('[data-season-thumb="'+key+'"] img')?.getAttribute("src");return src?.startsWith("blob:")&&src!==old&&!document.querySelector('[data-season-file="'+key+'"]').disabled;},{key,old});
  };
  await upload("background",Buffer.from(still,"base64"));
  assert.equal(await page.locator(".tp-season-animation-info").count(),0);
  await page.locator('[data-season-file="background"]').setInputFiles({name:"too-big.webp",mimeType:"image/webp",buffer:Buffer.alloc(5000001)});
  await page.waitForFunction(()=>window.errors.length===1);
  assert.match((await page.evaluate(()=>window.errors[0])),/5 MB/);
  await page.waitForFunction(()=>!document.querySelector('[data-season-file="background"]').disabled);
  await page.evaluate(()=>window.errors=[]);
  for(const key of ["background","battlepass"]){
   await upload(key,large);
   assert.match(await page.locator('[data-season-file="'+key+'"]').locator("..").textContent(),/Animation erhalten/);
  }
  await page.locator('[data-season-preview="career"]').click();
  assert.ok((await page.locator(".tp-theme-stage").evaluate(n=>getComputedStyle(n).backgroundImage)).includes("blob:"));
  assert.ok((await page.locator(".tp-theme-stage .tp-bp-hero").evaluate(n=>getComputedStyle(n).backgroundImage)).includes("blob:"));
  await page.locator('#tp-season-form button[type="submit"]').click();
  await page.waitForFunction(()=>window.saved?.assets?.background&&document.querySelector("[data-season-edit]")&&!document.querySelector("[data-season-edit]").disabled);
  const assets=await page.evaluate(()=>window.saved.assets);
  for(const key of ["background","battlepass"]){assert.match(assets[key],new RegExp("^storage:"+key+"/"));assert.equal(await page.evaluate(k=>window.fileDigest(k),key),digest);}
  assert.deepEqual(await page.evaluate(()=>window.storageState()),{files:2,bytes:4200000,reclaimable:0});
  assert.deepEqual(await page.evaluate(()=>window.errors),[]);
  // A second load uses the active-design cache without downloading either object again.
  const downloads=await page.evaluate(()=>window.downloads);await page.evaluate(()=>window.refreshLive());assert.equal(await page.evaluate(()=>window.downloads),downloads);
  await page.evaluate(()=>{const s=document.createElement("div");s.innerHTML='<div id="surface-sample"></div><div class="tp-bp-hero" id="hero-sample"></div>';document.body.append(s);window.scrollTo(0,0)});
  assert.ok((await page.locator("body").evaluate(n=>getComputedStyle(n).backgroundImage)).includes("blob:"));
  assert.ok((await page.locator("#hero-sample").evaluate(n=>getComputedStyle(n).backgroundImage)).includes("blob:"));
  for(const selector of ["#surface-sample","#hero-sample"]){
   const el=page.locator(selector),first=await el.screenshot();let changed=false;
   for(let i=0;i<16&&!changed;i++){await page.waitForTimeout(75);changed=!(await el.screenshot()).equals(first);}
   assert.ok(changed,selector+" should paint more than one animation frame at width "+viewport.width);
  }
  await page.locator("[data-season-edit]").click();
  await page.waitForFunction(()=>document.querySelectorAll(".tp-season-animation-info").length===2&&!document.querySelector('[data-season-file="background"]').disabled);
  await page.locator('#tp-season-form [name="name"]').fill("Unsaved name");
  await page.locator('[data-season-delete-background="background"]').click();
  await page.waitForFunction(()=>!window.saved.assets.background&&!document.querySelector('[data-season-file="background"]').disabled);
  assert.equal(await page.locator('#tp-season-form [name="name"]').inputValue(),"Unsaved name");
  assert.equal(await page.evaluate(()=>window.saved.name),"Animated backgrounds");
  assert.equal(await page.evaluate(()=>window.storageState().bytes),2100000);
  assert.equal(await page.evaluate(()=>window.saved.assets.battlepass),assets.battlepass);
  assert.equal(await page.evaluate(()=>document.documentElement.style.getPropertyValue("--season-art-background")),"");
  // Re-add a background; test a two-slot delete, including a failed Storage API call and retry.
  await upload("background",large);await page.locator('#tp-season-form button[type="submit"]').click();
  await page.waitForFunction(()=>window.saved.assets.background&&document.querySelector("[data-season-edit]")&&!document.querySelector("[data-season-edit]").disabled);
  await page.locator("[data-season-edit]").click();
  await page.waitForFunction(()=>document.querySelectorAll(".tp-season-animation-info").length===2&&!document.querySelector('[data-season-file="background"]').disabled);
  await page.evaluate(()=>window.failRemove=true);
  await page.locator('[data-season-delete-background="both"]').click();
  await page.waitForFunction(()=>window.errors.length===1&&!document.querySelector('[data-season-file="background"]').disabled);
  assert.deepEqual(await page.evaluate(()=>window.saved.assets),{});
  assert.equal(await page.evaluate(()=>window.storageState().reclaimable),2);
  assert.match(await page.evaluate(()=>window.errors[0]),/Speicher aufräumen/);
  await page.evaluate(()=>window.failRemove=false);
  await page.locator("[data-season-cleanup]").click();
  await page.waitForFunction(()=>window.storageState().files===0&&!document.querySelector("[data-season-cleanup]").disabled);
  assert.deepEqual(await page.evaluate(()=>window.storageState()),{files:0,bytes:0,reclaimable:0});
  assert.equal(await page.evaluate(()=>document.documentElement.style.getPropertyValue("--season-art-battlepass")),"");
  assert.equal(await page.locator("[data-season-delete-background]").count(),0);
  assert.equal(await page.evaluate(async()=>{const c=await caches.open("tp-season-backgrounds:/");return (await c.keys()).length;}),0);
  await page.close();
 }
 console.log("Chromium desktop/mobile: 2.1 MB exact WebP uploads, 5 MB limit, animation, compact references, local cache, one-click removal, failed deletion retry and standard backgrounds passed");
}finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
