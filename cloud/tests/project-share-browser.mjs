import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFileSync} from "node:fs";
import {resolve,extname,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {JSDOM} from "jsdom";
import {chromium} from "playwright";
const preview=process.env.RHTFLOW_TEST_BUILD==="1";
const root=fileURLToPath(new URL(preview?"../staging-preview/":"../public/",import.meta.url));
const prefix=preview||process.env.RHTFLOW_PRODUCTION_BUILD==="1"?"rht-v"+JSON.parse(readFileSync(resolve(root,"release.json"),"utf8")).version.replaceAll(".","")+"-":"";
const doc=new JSDOM(readFileSync(resolve(root,"index.html"),"utf8")).window.document;
const css=[...doc.querySelectorAll('link[rel="stylesheet"]')].map(e=>'<link rel="stylesheet" href="'+e.getAttribute("href")+'">').join("");
for(const script of doc.querySelectorAll("script"))script.remove();
const markup='<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">'+css+'</head><body style="--season-ui-accent:#08c8b3"><main id="content"></main>'+[...doc.querySelectorAll("body > dialog")].map(x=>x.outerHTML).join("")+'<input id="entry-id" type="hidden"><div id="entry-attachments"></div><script type="module" src="/fixture.js"></script></body></html>';
const js=`
import {createFeatures} from "/${prefix}extended.js";
const owner="owner",colleague="colleague",outsider="outsider";
const project={id:"p",owner_id:owner,company_id:"f",name:"Drucker-Umstellung",summary:"Plan",status:"active"};
const fixtureTask={id:"t",owner_id:owner,project_id:"p",kind:"task",title:"Drucker prüfen",status:"open",company_id:"f"};
const fixtureFile={id:"f1",owner_id:owner,project_id:"p",file_name:"Anleitung.pdf",file_size:1234,storage_path:"owner/files/guide.pdf"};
let audience=[];
const state={user:{id:owner},companies:[{id:"f",name:"Testfirma"}],projects:[project],entries:[fixtureTask],
 members:[{user_id:owner,display_name:"Ersteller",active:true},{user_id:colleague,display_name:"Anna Team",active:true},{user_id:"inactive",display_name:"Inaktives Konto",active:false}],
 documents:[],attachments:[fixtureFile]};
window.actions=[];
const db={rpc:async (name,args)=>{if(name!=="tp_project_share_members")throw Error("unexpected rpc");window.actions.push({name,args});
 if(args.p_members)audience=args.p_members;return {data:audience};},
 storage:{from(){return {download:async path=>{window.actions.push({download:path});return {data:new Blob(["synthetic"])};}}}}};
window.renderFor=role=>{state.user={id:role};const access=role===owner||audience.includes(role);state.projects=access?[project]:[];state.entries=access?[fixtureTask]:[];state.attachments=access?[fixtureFile]:[];document.getElementById("content").innerHTML=feature.projectsPage();};
const feature=createFeatures({db,state,esc:x=>String(x??"").replaceAll("<","&lt;"),fmt:x=>String(x),notice:x=>window.actions.push({notice:x}),fail:e=>{throw e},refresh:async()=>{},company:()=>"Testfirma",openTask:x=>window.actions.push(x)});
feature.init();window.renderFor(owner);window.ready=true;
`;
const server=createServer((req,res)=>{
 if(req.url==="/")return res.writeHead(200,{"content-type":"text/html"}).end(markup);
 if(req.url==="/fixture.js")return res.writeHead(200,{"content-type":"text/javascript"}).end(js);
 const file=resolve(root,"."+new URL(req.url,"http://local").pathname);
 if(!file.startsWith(root.endsWith(sep)?root:root+sep))return res.writeHead(404).end();
 try{res.writeHead(200,{"content-type":{".js":"text/javascript",".css":"text/css",".svg":"image/svg+xml"}[extname(file)]||"application/octet-stream"}).end(readFileSync(file));}catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
let browser;
try{
 browser=await chromium.launch(process.env.RHT_CHROMIUM_PATH?{executablePath:process.env.RHT_CHROMIUM_PATH,args:["--no-sandbox"]}:{});
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const page=await browser.newPage({viewport});
  await page.goto("http://127.0.0.1:"+server.address().port);await page.waitForFunction(()=>window.ready);
  const share=page.getByRole("button",{name:"Teilen",exact:true});
  assert.equal(await share.locator("svg circle").count(),3);
  assert.equal(await share.evaluate(n=>getComputedStyle(n).borderTopColor),"rgb(8, 200, 179)");
  await share.click();
  const dlg=page.getByRole("dialog",{name:"Projekt teilen"});
  await dlg.getByLabel("Mitarbeiter suchen").fill("anna");
  await dlg.getByRole("checkbox",{name:"Anna Team"}).check();
  assert.equal(await dlg.getByText("1 ausgewählt").isVisible(),true);
  assert.equal(await dlg.getByText("Inaktives Konto").count(),0);
  await dlg.getByRole("button",{name:"Freigabe speichern"}).click();
  await dlg.waitFor({state:"hidden"});
  await page.evaluate(()=>window.renderFor("colleague"));
  assert.equal(await share.count(),0);
  assert.equal(await page.getByText("Mit dir geteilt",{exact:true}).isVisible(),true);
  await page.getByRole("button",{name:"Projekt öffnen"}).click();
  const project=page.locator("#tp-project-dialog");
  assert.equal(await project.getByText("Drucker prüfen").isVisible(),true);
  assert.equal(await project.getByText(/Anleitung.pdf/).isVisible(),true);
  assert.equal(await project.getByRole("button",{name:"Projekt speichern"}).isVisible(),false);
  assert.equal(await project.getByRole("button",{name:"Datei anhängen"}).isVisible(),true);
  await project.getByRole("button",{name:"Herunterladen"}).click();
  await project.getByRole("button",{name:"Bearbeiten",exact:true}).click();
  await project.getByRole("button",{name:"+ Aufgabe",exact:true}).click();
  assert.ok(await page.evaluate(()=>window.actions.some(x=>x.entryId==="t")));
  assert.ok(await page.evaluate(()=>window.actions.some(x=>x.projectId==="p"&&!x.entryId)));
  assert.ok(await page.evaluate(()=>window.actions.some(x=>x.download==="owner/files/guide.pdf")));
  await page.evaluate(()=>{document.getElementById("tp-project-dialog").close();window.renderFor("outsider");});
  assert.equal(await page.locator("#content").getByText("Drucker-Umstellung").count(),0);
  await page.close();
 }
 console.log("Project sharing on desktop and phone: season icon, employee search and save, scoped project/file list, download, task edit/create controls.");
}finally{await browser?.close();await new Promise(r=>server.close(r));}
