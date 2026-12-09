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
const fixture='<html><head><meta name="viewport" content="width=device-width,initial-scale=1">'+css+'</head><body class="vice-city-theme"><div id="app" class="app-shell"><aside class="sidebar">'+doc.getElementById("nav").outerHTML+'<div class="side-bottom">'+doc.querySelector(".side-bottom > [data-menu-customize]").outerHTML+'</div></aside><main><h1>RHTFLOW</h1></main>'+doc.querySelector(".bottom-nav").outerHTML+doc.getElementById("tp-mobile-menu-groups").outerHTML+'</div>'+doc.getElementById("tp-menu-dialog").outerHTML+'<script src="/'+prefix+'config.js"></script><script type="module" src="/fixture.js"></script></body></html>';
const js='import {applyMenu,bindMenuGroups,allowedMenu,createMenuEditor,normalizeMenu} from "/'+prefix+'menu-preferences.js";let admin=false,view="dashboard",prefs=normalizeMenu({menu_order:["tickets","dashboard","companies"]}),persisted=null;const db={from(){return{upsert(v){persisted=structuredClone(v);return this},select(){return this},async single(){return{data:persisted}}}}};const editor=createMenuEditor({document,db,userId:()=>"ci",isAdmin:()=>admin,onSaved:p=>{prefs=p;applyMenu(document,prefs,admin,view);window.saved=structuredClone(p)},onError:e=>{throw e}});window.setRole=value=>{admin=value;if(!allowedMenu(view,admin))view="dashboard";applyMenu(document,prefs,admin,view)};bindMenuGroups(document);for(const b of document.querySelectorAll("[data-view]"))b.addEventListener("click",()=>{if(allowedMenu(b.dataset.view,admin)){view=b.dataset.view;window.selectedView=view;applyMenu(document,prefs,admin,view)}});for(const b of document.querySelectorAll("[data-menu-customize]"))b.addEventListener("click",()=>editor.open(prefs));window.setRole(false);window.ready=true;';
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
 browser=await chromium.launch(process.env.RHT_CHROMIUM_PATH?{executablePath:process.env.RHT_CHROMIUM_PATH,args:["--no-sandbox"]}:{});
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
  const root=mobile?".bottom-nav":"#nav",customize=page.locator((mobile?root:".side-bottom")+" > [data-menu-customize]"),dialog=page.locator("#tp-menu-dialog");
  const inboxButton=page.locator(root+' > [data-view="mailinbox"]');
  assert.ok(await inboxButton.isVisible(),"Inbox must be visible to members in the actual release config");
  await inboxButton.click();assert.equal(await page.evaluate(()=>window.selectedView),"mailinbox");
  await page.evaluate(()=>window.setRole(true));
  assert.ok(await inboxButton.isVisible(),"Inbox must be visible to admins");
  await customize.click();assert.ok(await dialog.isVisible());
  const toggle=async(selector,checked)=>{const checkbox=page.locator(selector);if(await checkbox.isChecked()!==checked)await checkbox.click();assert.equal(await checkbox.isChecked(),checked);};
  await toggle('[data-menu-visibility="tickets"]',false);
  await toggle('[data-menu-child="inventory"]',false);
  assert.equal(await page.locator('[data-menu-visibility="careercenter"]').evaluate(n=>n.indeterminate),true);
  await toggle('[data-menu-visibility="management"]',false);
  await page.locator("#tp-menu-save").click();
  await dialog.waitFor({state:"hidden"});
  assert.equal(await page.locator(root+' > [data-view="tickets"]').isVisible(),false);
  assert.equal(await group.isVisible(),false);
  assert.equal(await page.locator(root+' > [data-menu-group="careercenter"]').isVisible(),true);
  assert.deepEqual(new Set(await page.evaluate(()=>window.saved.hidden_items)),new Set(["tickets","inventory","settings","admin"]));
  await customize.click();
  assert.equal(await page.locator('[data-menu-visibility="tickets"]').isChecked(),false);
  await toggle('[data-menu-visibility="tickets"]',true);
  await toggle('[data-menu-child="admin"]',true);
  await page.locator("#tp-menu-save").click();await dialog.waitFor({state:"hidden"});
  assert.ok(await page.locator(root+' > [data-view="tickets"]').isVisible());assert.ok(await group.isVisible());
  await customize.click();
  await page.locator("#tp-menu-reset").click();await page.locator("#tp-menu-save").click();await dialog.waitFor({state:"hidden"});
  assert.deepEqual(await page.evaluate(()=>window.saved.hidden_items),[]);
  // Verify that the real recovery control is reachable even when every main entry is hidden.
  await customize.click();
  // Every top-level menu entry, including future modules, must be hideable.
  const menuKeys=await dialog.locator("[data-menu-visibility]").evaluateAll(nodes=>nodes.map(node=>node.dataset.menuVisibility));
  assert.ok(menuKeys.includes("devices"),"IT-Geräteverwaltung must appear in the menu editor");
  assert.ok(menuKeys.includes("sla"),"SLA must appear in the menu editor");
  for(const key of menuKeys)await toggle('[data-menu-visibility="'+key+'"]',false);
  await page.locator("#tp-menu-save").click();await dialog.waitFor({state:"hidden"});
  assert.equal(await page.locator(root+' > button[data-view]:not([hidden]),'+root+' > button[data-menu-group]:not([hidden])').count(),0);
  assert.equal(await page.evaluate(()=>window.saved.hidden_items.length),16);
  assert.ok(await customize.isVisible());await customize.click();
  await page.locator("#tp-menu-reset").click();await page.locator("#tp-menu-save").click();await dialog.waitFor({state:"hidden"});
  assert.deepEqual(await page.evaluate(()=>window.saved.hidden_items),[]);
  await page.evaluate(()=>window.setRole(false));
  await customize.click();assert.equal(await page.locator('[data-menu-visibility="tickets"]').isDisabled(),false);
  assert.equal(await page.locator('[data-menu-visibility="management"]').count(),0);
  const memberEntry="mailinbox";
  const memberButton=page.locator(root+' > [data-view="'+memberEntry+'"]');
  await toggle('[data-menu-visibility="'+memberEntry+'"]',false);
  await toggle('[data-menu-child="notes"]',false);
  await page.locator("#tp-menu-save").click();await dialog.waitFor({state:"hidden"});
  assert.equal(await memberButton.isVisible(),false);
  assert.ok(await customize.isVisible());
  await customize.click();
  await toggle('[data-menu-visibility="'+memberEntry+'"]',true);
  await toggle('[data-menu-child="notes"]',true);
  await page.locator("#tp-menu-save").click();await dialog.waitFor({state:"hidden"});
  assert.equal(await memberButton.isVisible(),true);
  await page.close();
 }
 console.log("Chromium desktop/mobile: Verwaltung expansion, page selection, role revocation, actual admin menu visibility controls, mock save, restore and role filtering, Inbox selection for real config and hide / restore passed");
}finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
