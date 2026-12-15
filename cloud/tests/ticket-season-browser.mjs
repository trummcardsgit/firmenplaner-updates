import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFileSync} from "node:fs";
import {resolve,extname,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";
const root=fileURLToPath(new URL("../public/",import.meta.url)).replace(/\/$/,"");
const html=readFileSync(resolve(root,"index.html"),"utf8");
const css=[...html.matchAll(/<link rel="stylesheet" href="[^"]+">/g)].map(x=>x[0]).join("");
const fixture='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+css+'</head><body class="vice-city-theme"><div id="tp-ticket-subnav"></div><main id="content"></main><script type="module" src="/fixture.js"></script></body></html>';
const js=`import {createTicketCenter} from "/tickets.js";
import {applySeasonDesign} from "/season-design.js";
import {presets} from "/season-palette.js";
const fixture={tp_tickets:[{id:1,title:"Dringend",description:"Beispiel",priority:"urgent",created_at:"2026-12-01T08:00:00Z",status:"accepted",creator_id:"u",assignee_id:"u",company_id:"c",work_category:"IT"}],
tp_companies:[{id:"c",name:"Firma"}],tp_members:[{user_id:"u",active:true,display_name:"Test"}],tp_ticket_events:[{id:1,ticket_id:1,kind:"comment",actor_id:"u",created_at:"2026-12-01T10:00:00Z",message:"Kommentar"}],
tp_it_devices:[{id:"d",inventory_number:1000,name:"Dockingstation Lenovo",serial_number:"A"}],tp_ticket_devices:[{ticket_id:1,device_id:"d"}],
tp_ticket_attachment_index:[{ticket_id:1,uploader:"u",comment_id:null,path:"1/u/z.txt",filename:"Wartungsbericht".repeat(12)+".txt",bytes:100},{ticket_id:1,uploader:"u",comment_id:1,path:"1/u/1/z.txt",filename:"Foto.txt",bytes:100}]};
window.errors=[];
const db={storage:{from(){return {async download(){return {data:new Blob(["Gerät getestet"],{type:"text/plain"})}}}}},from(table){return {select(){return this},eq(){return this},order(){return this},async range(){return {data:structuredClone(fixture[table]||[])}}}}};
const center=createTicketCenter({db,userId:()=>"u",isAdmin:()=>false,notice(){},fail:e=>window.errors.push(e.message)});
window.theme=name=>applySeasonDesign(document,name?{name,assets:{},palette:presets[name]}:null,"tickets");
document.getElementById("content").innerHTML=center.page();await center.open(1);window.ready=true;`;
const types={".js":"text/javascript",".css":"text/css",".svg":"image/svg+xml",".webp":"image/webp",".png":"image/png",".avif":"image/avif",".woff2":"font/woff2"};
const server=createServer((req,res)=>{
 const url=new URL(req.url,"http://localhost");
 if(url.pathname==="/"){res.writeHead(200,{"content-type":"text/html; charset=utf-8"}).end(fixture);return;}
 if(url.pathname==="/fixture.js"){res.writeHead(200,{"content-type":"text/javascript; charset=utf-8"}).end(js);return;}
 const file=resolve(root,"."+url.pathname);
 if(!file.startsWith(root+sep)){res.writeHead(404).end();return;}
 try{
 const body=readFileSync(file);
 res.writeHead(200,{"content-type":types[extname(file)]||"application/octet-stream"}).end(body);
 }catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
let browser;
try{
 browser=await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:["--no-sandbox","--disable-dev-shm-usage","--single-process"]}:{});
 const page=await browser.newPage(); for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  await page.setViewportSize(viewport);const errors=[];const track=e=>errors.push(e.message);page.on("pageerror",track);
  await page.goto("http://127.0.0.1:"+server.address().port);await page.waitForFunction(()=>window.ready);
  const expand=page.locator('.tp-ticket-card .tp-ticket-fold[aria-expanded="false"]');
  if(await expand.count())await expand.click();
  const control=name=>page.locator('.tp-ticket-card [data-tp-action="'+name+'"]');
  const styles=el=>el.evaluate(n=>{const s=getComputedStyle(n);return [s.backgroundImage,s.borderTopColor,s.color,s.minHeight,s.fontSize]});
  const actions=["close","task","comment","reassign","files","edit-comment","delete-comment","device","open-file"];
  const baselines={};for(const name of actions)baselines[name]=await styles(control(name));
  for(const name of ["winter","light"]){
   await page.evaluate(n=>window.theme(n),name);
   for(const action of actions)assert.notDeepEqual(await styles(control(action)),baselines[action],action+" adapts to "+name);
   assert.match((await styles(control("close")))[0],/linear-gradient/);
   assert.equal(await control("edit-comment").locator("svg").count(),1);
   assert.equal(await control("delete-comment").locator("svg").count(),1);
   assert.equal((await control("device").locator("svg").boundingBox()).width,13);
   assert.ok((await control("device").boundingBox()).height<(await control("comment").boundingBox()).height);
   await control("files").click();const dialog=page.locator("#tp-ticket-dialog");
   const file=dialog.locator("[data-file-index]");
   await file.waitFor({state:"visible"});
   assert.match((await styles(file))[0],/linear-gradient/);
   const fit=await dialog.evaluate(n=>n.scrollWidth<=n.clientWidth+1);
   assert.ok(fit,"long filename stays within "+name+" attachment dialog");
   await file.click();assert.equal(await dialog.locator(".tp-attachment-preview pre").textContent(),"Gerät getestet");
   await dialog.getByRole("button",{name:"Schließen",exact:true}).click();
  }
  assert.deepEqual(errors,[]);assert.deepEqual(await page.evaluate(()=>window.errors),[]);page.off("pageerror",track);
 }
 console.log("Ticket season UI: desktop/mobile, Winter and light palettes, action/icons/filename styles, 13px device icon, text attachment opening and filename wrapping passed.");
}finally{await browser?.close();await new Promise(r=>server.close(r));}
