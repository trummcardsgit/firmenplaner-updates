import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFileSync} from "node:fs";
import {resolve,extname,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {JSDOM} from "jsdom";
import {chromium} from "playwright";
const root=fileURLToPath(new URL(process.env.RHTFLOW_TEST_BUILD==="1"?"../staging-preview/":"../public/",import.meta.url));
const release=process.env.RHTFLOW_TEST_BUILD==="1"||process.env.RHTFLOW_PRODUCTION_BUILD==="1"?JSON.parse(readFileSync(resolve(root,"release.json"),"utf8")):null;
const prefix=release?"rht-v"+release.version.replaceAll(".","")+"-":"";
const html=readFileSync(resolve(root,"index.html"),"utf8");
const doc=new JSDOM(html).window.document;
const css=[...doc.querySelectorAll('link[rel="stylesheet"]')].map(e=>'<link rel="stylesheet" href="'+e.getAttribute("href")+'">').join("");
const fixture='<html><head><meta name="viewport" content="width=device-width,initial-scale=1">'+css+'</head><body class="vice-city-theme"><div id="app" class="app-shell"><aside class="sidebar">'+doc.getElementById("nav").outerHTML+'</aside><main><h1>RHTFLOW</h1></main>'+doc.querySelector(".bottom-nav").outerHTML+doc.getElementById("tp-mobile-menu-groups").outerHTML+'</div><script type="module" src="/fixture.js"></script></body></html>';
const js='import {applyMenu,bindMenuGroups,allowedMenu} from "/'+prefix+'menu-preferences.js";let admin=false,view="dashboard";window.setRole=value=>{admin=value;if(!allowedMenu(view,admin))view="dashboard";applyMenu(document,{},admin,view)};bindMenuGroups(document);for(const b of document.querySelectorAll("[data-view]"))b.addEventListener("click",()=>{if(allowedMenu(b.dataset.view,admin)){view=b.dataset.view;applyMenu(document,{},admin,view)}});window.setRole(false);window.ready=true;';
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
  const mobile=viewport.width<680,page=await browser.newPage({viewport});
  await page.goto("http://127.0.0.1:"+server.address().port);await page.waitForFunction(()=>window.ready);
  const group=page.locator((mobile?".bottom-nav":"#nav")+' [data-menu-group="management"]');
  const panel=page.locator("#tp-management-"+(mobile?"mobile":"desktop"));
  assert.equal(await group.isVisible(),false);assert.equal(await panel.isVisible(),false);
  await page.evaluate(()=>window.setRole(true));assert.ok(await group.isVisible());assert.equal(await panel.isVisible(),false);
  await group.click();assert.ok(await panel.isVisible());
  for(const key of ["settings","admin"]){
   if(!(await panel.isVisible()))await group.click();
   const child=panel.locator('[data-view="'+key+'"]');
   assert.ok(await child.isVisible());assert.ok((await child.boundingBox()).height>=30);
   await child.click();assert.equal(await child.getAttribute("aria-pressed"),"true");
   assert.equal(await panel.isVisible(),!mobile);
  }
  if(!(await panel.isVisible()))await group.click();
  await page.evaluate(()=>window.setRole(false));
  assert.equal(await group.isVisible(),false);assert.equal(await panel.isVisible(),false);
  assert.equal(await page.locator('[data-group-panel="management"] button:not([hidden])').count(),0);
  await page.close();
 }
 console.log("Chromium desktop/mobile: Verwaltung expansion, existing page selection and role revocation passed");
}finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
