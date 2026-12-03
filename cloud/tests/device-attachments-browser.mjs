import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {chromium,devices} from "playwright";
const base=resolve("cloud/public");
const jpg=Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAMABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDIooor2T9dP//Z","base64");
const boot=`
import {createDeviceCenter} from '/it-devices.js';
import {installCompanySearch} from '/company-search.js';
installCompanySearch(document);
const device='10e06619-8373-4296-a0e3-1bcb58aaa44c',user='19e06619-8373-4296-a0e3-1bcb58aaa44c',other='20e06619-8373-4296-a0e3-1bcb58aaa44c';
const path=device+'/'+other+'/00000000-0000-0000-0000-000000000001-'+btoa('Kollege.txt');
const saved=new Map([[path,new Blob(['shared'])]]);
const db={
 from(table){return {select(){return this},order(){return this},eq(){return this},range(){return {data:table==='tp_it_devices'?[{id:device,name:'Drucker',inventory_number:1001,serial_number:'TEST',status:'in_use',company_id:'demo'}]:[]}}}},
 storage:{from(bucket){if(bucket!=='tp-device-attachments')throw Error('wrong bucket');return {
  async list(prefix){const found=[...saved].filter(([p])=>p.startsWith(prefix+'/'));return {data:prefix===device?
    [...new Set(found.map(([p])=>p.split('/')[1]))].map(name=>({name,id:null})):
    found.map(([p,file])=>({name:p.split('/').at(-1),id:p,metadata:{size:file.size},created_at:new Date().toISOString()}))};},
  async upload(path,file,opts){if(opts.contentType!=='application/octet-stream'||opts.upsert)throw Error('unsafe upload');
   if(window.failOnce&&file.name.endsWith('.zip')){window.failOnce=false;return {error:Error('test failure')}}saved.set(path,file);return {data:{path}}},
  async download(path){const file=saved.get(path);return {data:file?new Blob([file],{type:"application/octet-stream"}):null}},
  async remove(paths){return {data:paths.map(name=>{saved.delete(name);return {name}})}}
 }}}
};
window.failOnce=true;
const center=createDeviceCenter({db,userId:()=>user,isAdmin:()=>new URLSearchParams(location.search).has('admin'),companies:()=>[{id:'demo',name:'Beispielfirma'},{id:'other',name:'Andere Firma'}],members:()=>[],openTicket(){},notice(){},fail(err){window.failure=String(err)}});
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
 await desktop.goto(url);
 const filter=desktop.locator('.tp-device-filters .tp-company-search-input');
 const nextField=desktop.locator('[data-device-filter="category"]');
 await filter.waitFor();const before=await nextField.boundingBox();
 await filter.click();
 await desktop.locator('.tp-company-search-popup:popover-open').waitFor();
 assert.deepEqual(await nextField.boundingBox(),before,"Device company filter does not move adjacent fields");
 await desktop.getByRole("option",{name:"Andere Firma",exact:true}).click();
 await button(desktop,"Details / Tickethistorie").waitFor({state:"detached"});
 assert.equal(await filter.inputValue(),"Andere Firma");
 assert.equal(await desktop.locator('.tp-company-search-popup:popover-open').count(),0,"No popup left behind after filter redraw");
 await filter.click();
 await desktop.getByRole("option",{name:"Alle Firmen",exact:true}).click();
 await desktop.locator('[data-device-new]').click();
 const edit=desktop.locator("#tp-device-dialog"),editCompany=edit.getByRole("combobox",{name:"Firma suchen"});
 await editCompany.click();
 await edit.getByRole("option",{name:"Beispielfirma",exact:true}).click();
 assert.equal(await edit.locator('[name="company_id"]').inputValue(),"demo");
 assert.equal(await desktop.locator('.tp-company-search-popup:popover-open').count(),0,"Clicking an option inside a label must not reopen the popup");
 await edit.getByRole("button",{name:"Abbrechen",exact:true}).click();
 await edit.waitFor({state:"hidden"});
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

 // Files in a private bucket are served as generic binary, never as public images.
 assert.equal(await desktop.getByRole("button",{name:"Foto öffnen Kollege.txt"}).count(),0);
 await desktop.locator('input[name="attachments"]').setInputFiles([
  {name:"Lagerfoto.jpg",mimeType:"image/jpeg",buffer:jpg},
  {name:"Datei.jpg",mimeType:"image/jpeg",buffer:Buffer.from("Kein Bild")}
 ]);
 await button(desktop,"Anhängen").click();
 const photo=desktop.getByRole("button",{name:"Foto öffnen Lagerfoto.jpg",exact:true});
 await photo.waitFor();
 let downloads=0;
 desktop.on("download",()=>downloads++);
 await photo.click();
 const viewer=desktop.getByRole("dialog",{name:"Foto-Vorschau"});
 const picture=viewer.getByRole("img",{name:"Lagerfoto.jpg"});
 await picture.waitFor();
 assert.equal(await picture.evaluate(img=>img.naturalWidth),16);
 assert.equal(await picture.evaluate(img=>img.src.startsWith("blob:")),true);
 assert.equal(downloads,0);
 await desktop.keyboard.press("Escape");
 await viewer.waitFor({state:"detached"});
 assert.equal(await desktop.locator("#tp-device-dialog").evaluate(d=>d.open),true);
 await desktop.getByRole("button",{name:"Foto öffnen Datei.jpg",exact:true}).click();
 await viewer.getByText("Für diese Datei ist keine Foto-Vorschau verfügbar.",{exact:false}).waitFor();
 assert.equal(await viewer.getByRole("img").count(),0);
 await viewer.getByRole("button",{name:"Schließen",exact:true}).click();
 await viewer.waitFor({state:"detached"});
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

 const jpegCamera=app.waitForEvent("filechooser");
 await button(app,"Foto aufnehmen").click();
 await (await jpegCamera).setFiles({name:"Handyfoto.jpg",mimeType:"image/jpeg",buffer:jpg});
 await button(app,"Anhängen").click();
 await app.getByRole("button",{name:"Foto öffnen Handyfoto.jpg",exact:true}).click();
 const mobileViewer=app.getByRole("dialog",{name:"Foto-Vorschau"});
 await mobileViewer.getByRole("img",{name:"Handyfoto.jpg"}).waitFor();
 assert.equal(await mobileViewer.evaluate(d=>d.scrollWidth<=d.clientWidth+1),true);
 await mobileViewer.getByRole("button",{name:"Schließen",exact:true}).click();
 await mobileViewer.waitFor({state:"detached"});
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
 console.log("Geräteanhänge: beliebige Typen, Mehrfachauswahl und Drag-and-drop, Teilfehler/Wiederholung, Download, Löschen/Rechte, Smartphone-PWA-Kamera, private Foto-Vorschau am Desktop und Handy und Season-Farben geprüft.");
}finally{await browser.close();await new Promise(r=>server.close(r));}
