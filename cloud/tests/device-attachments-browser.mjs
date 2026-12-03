import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {chromium,devices} from "playwright";
const base=resolve("cloud/public");
const boot=`
import {createDeviceCenter} from '/it-devices.js';
const device='10e06619-8373-4296-a0e3-1bcb58aaa44c',user='19e06619-8373-4296-a0e3-1bcb58aaa44c',other='20e06619-8373-4296-a0e3-1bcb58aaa44c';
const path=device+'/'+other+'/00000000-0000-0000-0000-000000000001-'+btoa('Kollege.txt');
const saved=new Map([[path,new Blob(['shared'])]]);
const db={
 from(table){return {select(){return this},order(){return this},eq(){return this},range(){return {data:table==='tp_it_devices'?[{id:device,name:'Drucker',inventory_number:1001,serial_number:'TEST',status:'in_use'}]:[]}}}},
 storage:{from(bucket){if(bucket!=='tp-device-attachments')throw Error('wrong bucket');return {
  async list(prefix){const found=[...saved].filter(([p])=>p.startsWith(prefix+'/'));return {data:prefix===device?
    [...new Set(found.map(([p])=>p.split('/')[1]))].map(name=>({name,id:null})):
    found.map(([p,file])=>({name:p.split('/').at(-1),id:p,metadata:{size:file.size},created_at:new Date().toISOString()}))};},
  async upload(path,file,opts){if(opts.contentType!=='application/octet-stream'||opts.upsert)throw Error('unsafe upload');
   if(window.failOnce&&file.name.endsWith('.zip')){window.failOnce=false;return {error:Error('test failure')}}saved.set(path,file);return {data:{path}}},
  async download(path){return {data:saved.get(path)}},
  async remove(paths){return {data:paths.map(name=>{saved.delete(name);return {name}})}}
 }}}
};
window.failOnce=true;
const center=createDeviceCenter({db,userId:()=>user,isAdmin:()=>new URLSearchParams(location.search).has('admin'),companies:()=>[],members:()=>[],openTicket(){},notice(){},fail(err){window.failure=String(err)}});
document.querySelector('main').innerHTML=center.page();await center.open();
`;
const server=createServer(async(req,res)=>{
 const p=new URL(req.url,"http://127.0.0.1").pathname;
 if(p==="/"){res.setHeader("Content-Type","text/html");return res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/tickets.css"><link rel="stylesheet" href="/it-service.css"><main></main><script type="module" src="/boot.js"></script>');}
 if(p==="/boot.js"){res.setHeader("Content-Type","application/javascript");return res.end(boot);}
 if(!/^\/[a-z-]+\.(?:js|css)$/.test(p)){res.statusCode=404;return res.end();}
 try{const b=await readFile(base+p);res.setHeader("Content-Type",p.endsWith(".js")?"application/javascript":"text/css");res.end(b);}
 catch{res.statusCode=404;res.end();}
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const url="http://127.0.0.1:"+server.address().port;
const browser=await chromium.launch(process.env.RHT_CHROMIUM_PATH?{executablePath:process.env.RHT_CHROMIUM_PATH,args:["--no-sandbox"]}:{});
const button=(page,role)=>page.getByRole("button",{name:role,exact:true});
async function open(page,suffix=""){
 await page.goto(url+suffix);await button(page,"Details / Tickethistorie").click();
 await page.getByText("Kollege.txt",{exact:false}).first().waitFor();
}
try{
 const desktop=await browser.newPage({viewport:{width:1180,height:800}});
 await open(desktop);
 assert.equal(await button(desktop,"Foto aufnehmen").count(),0);
 assert.equal(await desktop.getByRole("button",{name:"Löschen Kollege.txt"}).count(),0);
 assert.equal(await desktop.locator('input[name="attachments"]').getAttribute('accept'),null);
 const choose=desktop.waitForEvent("filechooser");
 await button(desktop,"Dateien auswählen").click();
 await (await choose).setFiles([{name:"Prüfbericht Δ.rtf",mimeType:"application/rtf",buffer:Buffer.from("Datei")},{name:"Test.zip",mimeType:"application/zip",buffer:Buffer.from("data")}]);
 await button(desktop,"Anhängen").click();
 await desktop.getByText("1 von 2 Datei(en) angehängt.",{exact:false}).waitFor();
 assert.equal(await desktop.locator('.tp-clipboard-tile').count(),1);
 await button(desktop,"Anhängen").click();
 await desktop.getByText("1 von 1 Datei(en) angehängt.",{exact:false}).waitFor();
 assert.equal(await desktop.locator(".tp-clipboard-tile").count(),0);
 const download=desktop.waitForEvent("download");
 await desktop.getByRole("button",{name:"Herunterladen Prüfbericht Δ.rtf",exact:true}).click();
 assert.equal((await download).suggestedFilename(),"Prüfbericht Δ.rtf");
 desktop.once("dialog",d=>d.accept());
 await desktop.getByRole("button",{name:"Löschen Prüfbericht Δ.rtf",exact:true}).click();
 await desktop.getByText("Anhang gelöscht.").waitFor();
 assert.equal(await desktop.getByText("Prüfbericht Δ.rtf",{exact:false}).count(),0);
 // Files dropped within the attachment form are staged and removable.
 await desktop.locator(".tp-file-drop").evaluate(el=>{
  const dt=new DataTransfer();dt.items.add(new File(["x"],"firmware.bin",{type:"application/octet-stream"}));
  el.dispatchEvent(new DragEvent("drop",{dataTransfer:dt,bubbles:true,cancelable:true}));
 });
 await desktop.getByText("firmware.bin",{exact:false}).first().waitFor();
 await desktop.getByRole("button",{name:"firmware.bin entfernen",exact:true}).click();
 assert.equal(await desktop.locator(".tp-clipboard-tile").count(),0);
 await open(desktop,"/?admin");
 assert.equal(await desktop.getByRole("button",{name:"Löschen Kollege.txt",exact:true}).count(),1);
 const mobile=await browser.newContext({...devices["iPhone 13"],defaultBrowserType:"chromium"});
 const mobileBrowser=await mobile.newPage();await open(mobileBrowser);
 assert.equal(await button(mobileBrowser,"Foto aufnehmen").count(),0);
 const app=await mobile.newPage();
 await app.addInitScript(()=>Object.defineProperty(navigator,"standalone",{value:true}));
 await open(app);
 await button(app,"Foto aufnehmen").waitFor();
 assert.equal(await app.locator("[data-device-photo]").getAttribute("capture"),"environment");
 assert.equal(await app.locator("[data-device-photo]").getAttribute("accept"),"image/*");
 const camera=app.waitForEvent("filechooser");await button(app,"Foto aufnehmen").click();
 await (await camera).setFiles({name:"Kamera.HEIC",mimeType:"image/heic",buffer:Buffer.from("test photo")});
 await button(app,"Anhängen").click();await app.getByRole("button",{name:"Herunterladen Kamera.HEIC",exact:true}).waitFor();
 const phones=[{userAgent:"Mozilla/5.0 (iPhone) AppleWebKit Mobile",maxTouchPoints:5},
  {userAgent:"Mozilla/5.0 Android 15 Pixel 9 Mobile",maxTouchPoints:5}];
 const nonPhones=[{userAgent:"Mozilla/5.0 Android 15 Tablet",maxTouchPoints:5},
  {userAgent:"Mozilla/5.0 Windows NT 10.0",maxTouchPoints:0},
  {userAgent:"iPad Mobile Safari",maxTouchPoints:5}];
 const flags=await app.evaluate(async({phones,nonPhones})=>{
  const {isSmartphonePwa}=await import("/device-attachments.js");
  return [...phones,...nonPhones].map(navigator=>isSmartphonePwa({navigator,matchMedia:()=>({matches:true})}));
 },{phones,nonPhones});
 assert.deepEqual(flags,[true,true,false,false,false]);
 await app.addStyleTag({content:"* { transition: none !important }"});
 for(const theme of [{color:"rgb(255, 156, 218)",raised:"rgb(96, 55, 104)"},{color:"rgb(100, 200, 245)",raised:"rgb(15, 50, 80)"}]){
  await app.evaluate(t=>{const el=document.querySelector("#tp-device-dialog");el.style.setProperty("--season-ui-accent",t.color);el.style.setProperty("--season-ui-raised",t.raised);},theme);
  for(const name of ["Foto aufnehmen","Dateien auswählen","Anhängen","Herunterladen Kamera.HEIC","Löschen Kamera.HEIC"]){
   assert.deepEqual(await button(app,name).evaluate(b=>[getComputedStyle(b).color,getComputedStyle(b).backgroundColor]),[theme.color,theme.raised]);
  }
 }
 assert.equal(await app.locator("#tp-device-dialog").evaluate(d=>d.scrollWidth<=d.clientWidth+1),true);
 assert.equal(await app.evaluate(()=>window.failure),undefined);
 console.log("Geräteanhänge: beliebige Typen, Mehrfachauswahl und Drag-and-drop, Teilfehler/Wiederholung, Download, Löschen/Rechte, Smartphone-PWA-Kamera und Season-Farben geprüft.");
}finally{await browser.close();await new Promise(r=>server.close(r));}
