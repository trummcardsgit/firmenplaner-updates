import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFileSync} from "node:fs";
import {resolve,extname,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";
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
const js='import {createSeasonAdmin,applySeasonDesign} from "/'+prefix+'season-design.js";let saved=null;window.messages=[];window.errors=[];const db={async rpc(fn,args){if(args.p_action==="list")return{data:saved?[{id:1,revision:1,...saved}]:[]};if(args.p_action==="get")return{data:{id:1,revision:1,...saved}};if(args.p_action==="save"){saved=structuredClone(args.p_payload);window.saved=saved;return{data:{id:1,revision:1}};}throw Error("Unexpected RPC")}};const admin=createSeasonAdmin({document,db,userId:()=>"ci",isAdmin:()=>true,notice:m=>window.messages.push(m),fail:e=>window.errors.push(e.message),onChange:async()=>applySeasonDesign(document,saved,"dashboard")});await admin.open();window.ready=true;';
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
  await page.locator("[data-season-new]").click();
  await page.locator('#tp-season-form [name="name"]').fill("Animated backgrounds");
  const upload=async(key,data)=>{
   await page.locator('[data-season-file="'+key+'"]').setInputFiles({name:"background.webp",mimeType:"image/webp",buffer:Buffer.from(data,"base64")});
   await page.waitForFunction(({key,data})=>document.querySelector('[data-season-thumb="'+key+'"] img')?.getAttribute("src")==="data:image/webp;base64,"+data,{key,data});
  };
  await upload("background",still);
  assert.equal(await page.locator(".tp-season-animation-info").count(),0);
  for(const key of ["background","battlepass"]){
   await upload(key,b64);
   assert.match(await page.locator('[data-season-file="'+key+'"]').locator("..").textContent(),/Animation erhalten/);
  }
  await page.locator('[data-season-preview="career"]').click();
  assert.ok((await page.locator(".tp-theme-stage").evaluate(n=>getComputedStyle(n).backgroundImage)).includes(image));
  assert.ok((await page.locator(".tp-theme-stage .tp-bp-hero").evaluate(n=>getComputedStyle(n).backgroundImage)).includes(image));
  await page.locator('#tp-season-form button[type="submit"]').click();
  await page.waitForFunction(()=>window.saved?.assets?.background&&document.querySelector("[data-season-edit]"));
  assert.deepEqual(await page.evaluate(()=>window.saved.assets),{background:image,battlepass:image});
  assert.deepEqual(await page.evaluate(()=>window.errors),[]);
  await page.locator("[data-season-edit]").click();
  await page.waitForFunction(()=>document.querySelectorAll(".tp-season-animation-info").length===2);
  assert.equal(await page.locator('[data-season-thumb="battlepass"] img').getAttribute("src"),image);
  await page.evaluate(()=>{document.body.innerHTML='<div id="surface-sample"></div><div class="tp-bp-hero" id="hero-sample"></div>';window.scrollTo(0,0)});
  assert.ok((await page.locator("body").evaluate(n=>getComputedStyle(n).backgroundImage)).includes(image));
  assert.ok((await page.locator("#hero-sample").evaluate(n=>getComputedStyle(n).backgroundImage)).includes(image));
  // Capture real painted frames; changing pixels demonstrate native animation, not merely a retained URL.
  for(const selector of ["#surface-sample","#hero-sample"]){
   const el=page.locator(selector),first=await el.screenshot();let changed=false;
   for(let i=0;i<16&&!changed;i++){await page.waitForTimeout(75);changed=!(await el.screenshot()).equals(first);}
   assert.ok(changed,selector+" should paint more than one animation frame at width "+viewport.width);
  }
  await page.close();
 }
 console.log("Chromium desktop/mobile: actual static and animated background file uploads, editor preview, save and reopen exact bytes, and visibly changing frames on both live backgrounds passed");
}finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
