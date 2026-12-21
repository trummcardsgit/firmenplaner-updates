import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFileSync} from "node:fs";
import {resolve,extname,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {JSDOM} from "jsdom";
import {chromium} from "playwright";
const testBuild=process.env.RHTFLOW_TEST_BUILD==="1",prodBuild=process.env.RHTFLOW_PRODUCTION_BUILD==="1";
const root=fileURLToPath(new URL(testBuild?"../staging-preview/":"../public/",import.meta.url));
const release=testBuild||prodBuild?JSON.parse(readFileSync(resolve(root,"release.json"),"utf8")):null;
const prefix=release?"rht-v"+release.version.replaceAll(".","")+"-":"";
const html=readFileSync(resolve(root,"index.html"),"utf8");
const doc=new JSDOM(html).window.document;
const css=[...doc.querySelectorAll('link[rel="stylesheet"]')].map(e=>'<link rel="stylesheet" href="'+e.getAttribute("href")+'">').join("");
const fixture='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+css+'</head><body class="vice-city-theme"><div id="tp-ticket-subnav"></div><main id="content"></main><script type="module" src="/fixture.js"></script></body></html>';
const js=`import {createTicketCenter} from "/PREFIXtickets.js";
import {applySeasonDesign} from "/PREFIXseason-design.js";
import {installCompanySearch} from "/PREFIXcompany-search.js";
import {createExchangeInbox} from "/PREFIXexchange-inbox.js";
import {createSlaCenter} from "/PREFIXsla.js";
installCompanySearch(document,id=>fixture.tp_companies.find(c=>String(c.id)===id));
const fixture={tp_tickets:[
{id:1,title:"Dringend",description:"- [ ] Prüfen",priority:"urgent",created_at:"2026-12-01T08:00:00Z",status:"open",creator_id:"u",company_id:"c",work_category:"IT"},
{id:2,title:"Niedrig",description:"Beispiel",priority:"low",created_at:"2026-12-02T08:00:00Z",status:"open",creator_id:"u",company_id:"c",work_category:"IT"},
{id:3,title:"Hoch",description:"Beispiel",priority:"high",created_at:"2026-11-30T08:00:00Z",status:"open",creator_id:"u",company_id:"c",work_category:"Softline"},
{id:4,title:"Normal",description:"Beispiel",priority:"normal",created_at:"2026-12-01T09:00:00Z",status:"open",creator_id:"u",company_id:"c",work_category:"Sonstiges"}],
tp_companies:[{id:"c",name:"LGH Hippach",display_color:"#4466aa"},{id:"b",name:"Müller Innsbruck"},...Array.from({length:18},(_,i)=>({id:"long-"+i,name:"Zentrale "+(i+1)+" mit einem sehr langen Firmennamen für die Layoutprüfung"}))],tp_members:[{user_id:"u",active:true,display_name:"Test"}],tp_ticket_events:[{id:1,ticket_id:1,kind:"comment",actor_id:"u",created_at:"2026-12-01T10:00:00Z",message:"  Alte Zeile\\n\\n    - [[b]]Eingerückte Liste[[/b]]\\n<img src=x onerror=alert(1)>"}]};
const mailRows=[
 {id:"mail-1",subject:"Etikettendrucker aus Mail",sender:"support@example.test",body:"Bitte prüfen. <img src=x onerror=alert(1)>",company_id:"c",company_name:"LGH Hippach",received_at:"2026-12-03T08:30:00Z",state:"pending"},
 {id:"mail-2",subject:"Ohne Firmenzuordnung",sender:"unknown@example.test",body:"Dies ist eine Testmail.",received_at:"2026-12-03T08:10:00Z",state:"pending"}];
window.reads=0;window.calls=[];window.errors=[];window.prefs=null;window.uploads=[];window.failUploadOnce=false;
const db={functions:{async invoke(name){window.calls.push({fn:name});return {data:{imported:1}}}},storage:{from(bucket){
 if(bucket!=="tp-ticket-attachments")throw Error("Wrong image bucket");
 return {async upload(path,file,opts){if(window.failUploadOnce){window.failUploadOnce=false;return {error:Error("Simulated upload failure")};}window.uploads.push({path,file,opts});return {data:{path}}},
 async list(path){const prefix=path+"/",children=new Map();for(const f of window.uploads){if(!f.path.startsWith(prefix))continue;const rest=f.path.slice(prefix.length),parts=rest.split("/");children.set(parts[0],{name:parts[0],id:parts.length===1?"mock-file":null});}return {data:[...children.values()]};},
 async download(path){const match=window.uploads.find(f=>f.path===path);return match?{data:match.file}:{error:Error("Missing mock image")};}};
 }},from(table){
 if(table==="tp_company_slas"){
  let row,change,id,revision;
  return {select(){return this},order(){return this},async range(){return {data:structuredClone(fixture.tp_company_slas||[])}},
   insert(value){row={...value,id:2,revision:1};return this},
   update(value){change=value;return this},
   eq(field,value){if(field==="id")id=value;if(field==="revision")revision=value;return this},
   async single(){(fixture.tp_company_slas??=[]).push(row);return {data:{id:row.id}}},
   async maybeSingle(){const current=fixture.tp_company_slas.find(r=>r.id===id&&r.revision===revision);if(!current)return {data:null};
    Object.assign(current,change,{revision:revision+1});return {data:{id}}}
  };
 }
 if(table==="tp_ticket_filter_preferences"){let draft;return {select(){return this},eq(){return this},async range(){window.reads++;return {data:window.prefs?[window.prefs]:[]}},upsert(value){draft=value;return this},async single(){window.prefs=structuredClone(draft);return {data:{category:draft.category}}}};}
 return {select(){return this},eq(){return this},order(){return this},async range(){window.reads++;if(table==="tp_ticket_attachment_index")return {data:window.uploads.map(x=>{const p=x.path.split("/");return {ticket_id:p[0],uploader:p[1],comment_id:p.length===4?p[2]:null,path:x.path,filename:p.at(-1).slice(37),bytes:x.file.size};})};return {data:structuredClone(fixture[table]||[])}}};
 },async rpc(fn,args){
 window.calls.push({fn,args:structuredClone(args)});
 if(fn==="tp_exchange_inbox_list")return {data:mailRows.filter(m=>m.state===(args.p_archived?"discarded":"pending"))};
 if(fn==="tp_exchange_inbox_discard"){mailRows.find(m=>m.id===args.p_id).state=args.p_restore?"pending":"discarded";return {data:true};}
 if(fn==="tp_exchange_inbox_adopt"){mailRows.find(m=>m.id===args.p_id).state="adopted";return {data:18};}

 const row=fixture.tp_tickets.find(t=>String(t.id)===String(args.p_ticket));
 if(fn==="tp_create_ticket"){fixture.tp_tickets.push({id:5,title:args.p_title,description:args.p_description,company_id:args.p_company,priority:args.p_priority,work_category:args.p_work_category,status:"open",creator_id:"u",created_at:"2026-12-03T08:00:00Z"});return {data:5};}
 if(fn==="tp_edit_ticket"){Object.assign(row,{title:args.p_title,description:args.p_description,company_id:args.p_company,priority:args.p_priority,work_category:args.p_work_category});return {data:null};}
 if(fn==="tp_add_ticket_comment"){fixture.tp_ticket_events.push({id:2,ticket_id:row.id,kind:"comment",actor_id:"u",created_at:"2026-12-02T10:00:00Z",message:args.p_message});return {data:2};}
 throw Error("Unexpected RPC "+fn);
 }};
const center=createTicketCenter({db,userId:()=>"u",isAdmin:()=>false,canOpenMailDraft:()=>!!document.getElementById("tp-exchange-inbox"),notice(){},fail:e=>window.errors.push(e.message)});
const inbox=createExchangeInbox({document,db,allowed:()=>true,openDraft:center.openMailDraft,notice(){}});
window.showInbox=async()=>{
 document.getElementById("content").innerHTML=inbox.page()+center.page("mail-inbox");
 await inbox.open();
};
const mount=async()=>{document.getElementById("content").innerHTML=center.page();await center.open()};
const sla=createSlaCenter({document,db,userId:()=>"u",companies:()=>fixture.tp_companies,notice(){},fail:e=>window.errors.push(e.message)});
window.showSla=async()=>{
 fixture.tp_company_slas=[{id:1,company_id:"c",revision:1,title:"Standard-SLA",body:"[[b]]Rückmeldung[[/b]] innerhalb eines Werktags."}];
 document.getElementById("content").innerHTML=sla.page();await sla.open();
};
window.simulateSlaUpdate=()=>{fixture.tp_company_slas[1].revision++;};
window.showTickets=async()=>{center.setMenuVisible(true);await mount()};
window.hideTickets=()=>{center.setMenuVisible(false);document.getElementById("content").replaceChildren()};
window.reopen=async()=>{center.reset();center.setMenuVisible(true);await mount()};
window.theme=palette=>applySeasonDesign(document,palette?{name:"Browser regression",assets:{},palette}:null,"tickets");
window.seedRecent=async()=>{
 for(const n of [2,6,1,7,5,3,4])fixture.tp_tickets.push({id:10+n,title:"Historie "+n,description:n===7?"[[b]]Vorschau[[/b]] <img src=x onerror=alert(1)>":"Kurze Beschreibung",priority:"normal",created_at:"2026-11-"+String(10+n)+"T08:00:00Z",status:n===7?"closed":"open",creator_id:"u",company_id:"b",work_category:"IT"});
 await center.open();
};
window.seedResponses=async()=>{
 fixture.tp_members.push({user_id:"v",active:true,display_name:"Mitarbeiterin A"},{user_id:"w",active:true,display_name:"<b>Kollege B</b>"});
 fixture.tp_ticket_candidates=[
  {ticket_id:"1",user_id:"u",response:"pending"},{ticket_id:"1",user_id:"v",response:"declined"},{ticket_id:"1",user_id:"w",response:"pending"},
  {ticket_id:"2",user_id:"u",response:"pending"},{ticket_id:"2",user_id:"v",response:"pending"},
  {ticket_id:"3",user_id:"v",response:"pending"},{ticket_id:"3",user_id:"u",response:"declined"},
  {ticket_id:"4",user_id:"u",response:"pending"}
 ];
 await mount();
};
window.otherDeclines=async()=>{fixture.tp_ticket_candidates[2].response="declined";await center.poll()};
window.otherAccepts=async()=>{fixture.tp_ticket_candidates[2].response="accepted";fixture.tp_ticket_candidates[0].response="withdrawn";fixture.tp_tickets[0].status="accepted";await center.poll()};
if(new URLSearchParams(location.search).has("my-fold-test")){fixture.tp_tickets[0].assignee_id="u";fixture.tp_tickets[1].assignee_id="u";fixture.tp_tickets[0].status="accepted";fixture.tp_tickets[1].status="accepted";}
center.restoreMyOnReload();center.setMenuVisible(true);await mount();window.ready=true;`.replaceAll("PREFIX",prefix);
const types={".js":"text/javascript",".css":"text/css",".svg":"image/svg+xml",".webp":"image/webp",".png":"image/png",".avif":"image/avif",".woff2":"font/woff2"};
const server=createServer((req,res)=>{
 const url=new URL(req.url,"http://localhost");
 if(url.pathname==="/"){res.writeHead(200,{"content-type":"text/html; charset=utf-8"}).end(fixture);return;}
 if(url.pathname==="/fixture.js"){res.writeHead(200,{"content-type":"text/javascript; charset=utf-8"}).end(js);return;}
 const file=resolve(root,"."+url.pathname);
 if(!file.startsWith(root.endsWith(sep)?root:root+sep)){res.writeHead(404).end();return;}
 try{res.writeHead(200,{"content-type":types[extname(file)]||"application/octet-stream"}).end(readFileSync(file));}catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
let browser;
try{
 browser=await chromium.launch(process.env.RHT_CHROMIUM_PATH?{executablePath:process.env.RHT_CHROMIUM_PATH,args:["--no-sandbox"]}:{});
 for(const viewport of [{width:1440,height:900},{width:820,height:1180},{width:390,height:844}]){
  const page=await browser.newPage({viewport}),errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto("http://127.0.0.1:"+server.address().port);await page.waitForFunction(()=>window.ready);
  const ids=()=>page.locator("[data-ticket-id]").evaluateAll(nodes=>nodes.map(n=>Number(n.dataset.ticketId)));
  const geometry=selector=>page.locator(selector).evaluate(node=>({
   rects:[node,...node.children].filter(el=>el.getClientRects().length).map(el=>el.getBoundingClientRect().toJSON()),
   height:node.scrollHeight,scroll:node.scrollTop
  }));
  const popup=page.locator(".tp-company-search-popup:popover-open");
  const assertPopupFits=async input=>{
   const anchor=await input.boundingBox(),menu=await popup.boundingBox();
   assert.ok(menu&&menu.height>0&&menu.width>0,"Company popup visible above the page or modal");
   assert.ok(menu.x>=0&&menu.x+menu.width<=viewport.width+1&&menu.y>=0&&menu.y+menu.height<=viewport.height+1,"Company popup fits viewport");
   assert.ok(menu.y>=anchor.y+anchor.height-1||menu.y+menu.height<=anchor.y+1,"Popup does not cover its search field");
  };
  const filter=page.locator(".tp-ticket-filters .tp-company-search-input");
  await filter.waitFor();await filter.scrollIntoViewIfNeeded();
  const before=await geometry(".tp-ticket-filters");
  await filter.click();await assertPopupFits(filter);
  assert.deepEqual(await geometry(".tp-ticket-filters"),before,"Opening firm filter must not move any toolbar control");
  await filter.fill("keine passende firma xyz");
  await popup.getByText("Keine passende Firma gefunden.").waitFor();
  assert.deepEqual(await geometry(".tp-ticket-filters"),before,"No-result message must not move the toolbar");
  await filter.press("Escape");assert.equal(await popup.count(),0);
  assert.equal(await filter.inputValue(),"Alle Firmen");
  await filter.click();await filter.fill("hippach");await popup.getByRole("option",{name:"LGH Hippach"}).click();
  assert.equal(await page.locator("#tp-ticket-firm").inputValue(),"c");
  await filter.click();await popup.getByRole("option",{name:"Alle Firmen"}).click();
  assert.equal(await popup.count(),0);

  assert.deepEqual(await ids(),[2,4,1,3]);
  const reads=await page.evaluate(()=>window.reads);
  for(const [mode,order] of [["oldest",[3,1,4,2]],["priority-high",[1,3,4,2]],["priority-low",[2,4,3,1]],["newest",[2,4,1,3]]]){
   await page.locator("#tp-ticket-sort").selectOption(mode);assert.deepEqual(await ids(),order);
  }
  assert.equal(await page.evaluate(()=>window.reads),reads,"sort must not reload the data");
  await page.locator("#tp-ticket-sort").selectOption("priority-high");
  await page.locator('[data-tp-action="save-filter"]').click();await page.waitForFunction(()=>window.prefs?.sort_filter==="priority-high"&&!document.querySelector('[data-tp-action="save-filter"]').disabled);
  await page.evaluate(()=>window.reopen());assert.equal(await page.locator("#tp-ticket-sort").inputValue(),"priority-high");assert.deepEqual(await ids(),[1,3,4,2]);
  const card=id=>page.locator('[data-ticket-id="'+id+'"]');
  const expandCard=async id=>{
   const target=card(id).locator('.tp-ticket-fold[aria-expanded="false"]');
   if(await target.isVisible())await target.click();
  };
  assert.deepEqual(await page.locator(".tp-ticket-card").evaluateAll(cards=>cards.map(c=>c.dataset.ticketFolded)),["true","true","true","true"],"All tickets start folded even after fresh sign-in");
  assert.equal(await card(1).locator(".tp-ticket-company [data-company-color]").evaluate(e=>getComputedStyle(e).color),"rgb(68, 102, 170)");
  assert.equal(await card(1).locator(".tp-ticket-company [data-company-color]").evaluate(e=>getComputedStyle(e).backgroundColor),"rgba(0, 0, 0, 0)","No opaque background behind company text");
  const dialog=page.locator("#tp-ticket-dialog");
  const checkGeometry=async()=>{
   await dialog.waitFor({state:"visible"});const box=await dialog.boundingBox(),rich=await dialog.locator(".tp-rich-surface").boundingBox();
   assert.ok(box.width>=Math.min(1100,viewport.width-40),"dialog width "+JSON.stringify(box));
   assert.ok(box.x>=0&&box.x+box.width<=viewport.width+1&&box.y>=0&&box.y+box.height<=viewport.height+1,"dialog within viewport");
   assert.ok(rich.width>=box.width*.83&&rich.height>=220,"editor area "+JSON.stringify(rich));
   assert.equal(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true,"dialog horizontal overflow");
   for(const selector of [".tp-rich-editor[data-ticket-editor]",".tp-rich-surface"]){
    const border=await dialog.locator(selector).evaluate(el=>{const s=getComputedStyle(el);return {radii:[s.borderTopLeftRadius,s.borderTopRightRadius,s.borderBottomLeftRadius,s.borderBottomRightRadius].map(parseFloat),widths:[s.borderTopWidth,s.borderRightWidth,s.borderBottomWidth,s.borderLeftWidth].map(parseFloat)}});
    assert.ok(border.radii.every(r=>r>0&&r===border.radii[0]),"All editor corners uniformly rounded: "+JSON.stringify(border));
    assert.ok(border.widths.every(w=>w>=1),"Full editor border: "+JSON.stringify(border));
   }
   const shell=await dialog.evaluate(el=>{const s=getComputedStyle(el);return {radii:[s.borderTopLeftRadius,s.borderTopRightRadius,s.borderBottomLeftRadius,s.borderBottomRightRadius].map(parseFloat),overflow:s.overflowY,height:el.clientHeight,scrollHeight:el.scrollHeight}});
   assert.ok(shell.radii.every(r=>r>0&&r===shell.radii[0]),"All dialog corners uniformly rounded");
   assert.equal(shell.overflow,"hidden","Scroll track stays within rounded shell");
   assert.ok(shell.scrollHeight<=shell.height+2,"Dialog shell must not scroll");
   const formGeometry=await dialog.locator("#tp-ticket-local-form").evaluate(el=>({overflow:getComputedStyle(el).overflowY,width:el.clientWidth,scrollWidth:el.scrollWidth}));
   assert.equal(formGeometry.overflow,"auto");assert.ok(formGeometry.scrollWidth<=formGeometry.width+2,"No horizontal form overflow");
   for(const selector of [".tp-rich-editor[data-ticket-editor]",".tp-rich-surface"]){
    const geometry=await dialog.locator(selector).evaluate(el=>({overflow:getComputedStyle(el).overflowY,maxHeight:getComputedStyle(el).maxHeight,height:el.clientHeight,scrollHeight:el.scrollHeight}));
    assert.equal(geometry.overflow,"visible","No inner scrolling: "+selector);
    assert.equal(geometry.maxHeight,"none","No editor height cap: "+selector);
    assert.ok(geometry.scrollHeight<=geometry.height+2,"Editor contains all content: "+JSON.stringify(geometry));
   }
  };
  const pasteImage=async(type="image/png",valid=true)=>page.evaluate(async({type,valid})=>{
   const surface=document.querySelector("#tp-ticket-dialog .tp-rich-surface"),canvas=document.createElement("canvas");canvas.width=32;canvas.height=24;const ctx=canvas.getContext("2d");ctx.fillStyle="#ad6234";ctx.fillRect(0,0,32,24);
   const blob=valid?await new Promise(r=>canvas.toBlob(r,type)):new Blob(["not an image"],{type});
   const dt=new DataTransfer();dt.items.add(new File([blob],"clipboard-image",{type}));
   surface.dispatchEvent(new ClipboardEvent("paste",{clipboardData:dt,bubbles:true,cancelable:true}));
  },{type,valid});
  const tile=dialog.locator(".tp-clipboard-tile"),preview=dialog.locator(".tp-clipboard-tile img");
  await page.locator('[data-tp-action="create"]').click();await checkGeometry();
  await pasteImage();await preview.waitFor({state:"visible"});
  await page.waitForFunction(()=>document.querySelector(".tp-clipboard-tile img")?.naturalWidth===32);
  assert.equal(await page.evaluate(()=>window.uploads.length),0,"Pasting does not upload");
  assert.equal(await dialog.locator('[data-rich-value]').inputValue(),"","No binary or HTML in saved description");
  const localUrl=await preview.getAttribute("src");assert.match(localUrl,/^blob:/);
  await tile.getByRole("button",{name:/entfernen/i}).click();assert.equal(await tile.count(),0);
  assert.equal(await page.evaluate(async url=>{try{await fetch(url);return true;}catch{return false;}},localUrl),false,"Removed preview URL is revoked");
  await pasteImage("image/png",false);await page.waitForFunction(()=>window.errors.some(e=>e.includes("Bildformat")));
  assert.equal(await tile.count(),0);await page.evaluate(()=>window.errors=[]);
  await pasteImage();await preview.waitFor({state:"visible"});
  const cancelledUrl=await preview.getAttribute("src");
  await dialog.locator("#tp-ticket-cancel").click();
  assert.equal(await page.evaluate(()=>window.uploads.length),0);
  assert.equal(await page.evaluate(async url=>{try{await fetch(url);return true;}catch{return false;}},cancelledUrl),false,"Cancelled image URL is revoked");
  await page.evaluate(()=>window.seedRecent());
  await page.locator('[data-tp-action="create"]').click();await checkGeometry();
  assert.equal(await dialog.getAttribute("aria-labelledby"),"tp-ticket-dialog-heading");
  assert.equal(await dialog.locator("h2").evaluate(el=>el.offsetHeight),1,"New ticket heading takes no visible form space");
  const history=dialog.locator("[data-recent-company-tickets]");
  assert.equal(await history.isVisible(),false,"No history before picking a company");
  assert.equal(await dialog.locator('[name="company"]').inputValue(),"");
  const editorBounds=await dialog.locator(".tp-rich-surface").boundingBox();
  const columns=await dialog.locator(".tp-ticket-form-meta").evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(" ").length);
  assert.equal(columns,viewport.width<=640?1:2);
  // Real create form retains title, firm, priority, category, recurring options, editor, staff and attachments.
  await dialog.locator('[name="title"]').fill("Erstellt im Browser");
  const company=dialog.getByRole("combobox",{name:"Firma suchen"});
  await company.scrollIntoViewIfNeeded();
  const formBefore=await geometry("#tp-ticket-dialog .tp-ticket-form-meta");
  await company.click();await assertPopupFits(company);
  assert.deepEqual(await geometry("#tp-ticket-dialog .tp-ticket-form-meta"),formBefore,"Opening firm search must not resize ticket fields");
  await company.press("Escape");
  assert.equal(await dialog.isVisible(),true,"First Escape closes only the company menu");
  await company.click();await company.fill("muller inns");
  await company.press("ArrowDown");await company.press("Enter");
  assert.equal(await company.inputValue(),"Müller Innsbruck");
  const historyTitles=()=>history.locator("li:visible strong").allTextContents();
  assert.deepEqual(await historyTitles(),["Historie 7","Historie 6","Historie 5"],"Newest three by date, including closed tickets");
  assert.equal(await history.locator("li:visible time").count(),3);
  assert.match(await history.locator("li").first().textContent(),/Vorschau <img/);
  assert.equal(await history.locator("img,script").count(),0);
  const expanded=history.getByRole("button",{name:/3 weitere Tickets/});
  await expanded.click();
  assert.deepEqual(await historyTitles(),["Historie 7","Historie 6","Historie 5","Historie 4","Historie 3","Historie 2"]);
  assert.equal(await expanded.count(),0);
  const less=history.getByRole("button",{name:"Weniger anzeigen"});
  assert.equal(await less.getAttribute("aria-expanded"),"true");
  await less.click();assert.equal((await historyTitles()).length,3);
  await expanded.click();
  const selectFirm=async(q)=>{await company.click();await company.fill(q);await company.press("Enter");};
  await selectFirm("zentrale 18");
  assert.equal(await history.getByRole("status").isVisible(),true);
  assert.equal(await history.getByRole("button").count(),0);
  await selectFirm("hippach");assert.equal((await historyTitles()).length,3);
  assert.equal(await history.getByRole("button",{name:/1 weiteres Ticket/}).count(),1);
  await selectFirm("muller inns");
  assert.equal((await historyTitles()).length,3,"Company change resets expansion");
  assert.equal(await dialog.locator('[name="title"]').inputValue(),"Erstellt im Browser");
  const currentBounds=await dialog.locator(".tp-rich-surface").boundingBox();
  assert.equal(currentBounds.width,editorBounds.width,"History must not narrow the editor");
  assert.equal(currentBounds.height,editorBounds.height,"History must not shrink the editor");
  assert.equal(await dialog.locator('[name="company"]').inputValue(),"b");
  await dialog.locator('[name="priority"]').selectOption("high");
  await dialog.locator('[name="work_category"]').selectOption("IT");
  await dialog.locator('[name="candidate"]').check();
  assert.ok(await dialog.locator('[name="attachments"]').count());
  await dialog.locator('[name="recurring"]').check();assert.ok(await dialog.locator('[name="cycle"]').isEnabled());
  await dialog.locator('[name="recurring"]').uncheck();assert.equal(await dialog.locator('[name="cycle"]').isEnabled(),false);
  const caret=async()=>{
   await page.evaluate(()=>{const body=document.querySelector("#tp-ticket-dialog .tp-rich-body"),surface=body.closest(".tp-rich-surface");surface.focus();const range=document.createRange();range.selectNodeContents(body);range.collapse(false);const selection=getSelection();selection.removeAllRanges();selection.addRange(range);});
  };
  await caret();
  const initialHeight=(await dialog.locator(".tp-rich-surface").boundingBox()).height;
  const longDescription=["Neue Beschreibung",...Array.from({length:80},(_,i)=>"Arbeitsschritt "+(i+1)+" vollständig sichtbar.")].join("\n");
  await page.evaluate(value=>{const surface=document.querySelector("#tp-ticket-dialog .tp-rich-surface"),dt=new DataTransfer();dt.setData("text/plain",value);surface.dispatchEvent(new ClipboardEvent("paste",{clipboardData:dt,bubbles:true,cancelable:true}));},longDescription);
  assert.equal(await dialog.locator('[data-rich-value]').inputValue(),longDescription);
  await pasteImage();await preview.waitFor({state:"visible"});await page.waitForFunction(()=>document.querySelector(".tp-clipboard-tile img")?.naturalWidth===32);
  await checkGeometry();
  assert.ok((await dialog.locator(".tp-rich-surface").boundingBox()).height>initialHeight+600,"Text editor must expand instead of scrolling");
  assert.ok(await dialog.locator("#tp-ticket-local-form").evaluate(el=>el.scrollHeight>el.clientHeight),"Only the full form scrolls for long text");
  const footer=await dialog.locator("#tp-ticket-local-form").evaluate(form=>{
   form.scrollTop=form.scrollHeight;
   const box=form.getBoundingClientRect(),button=form.querySelector('button[type="submit"]').getBoundingClientRect();
   const result={bottom:button.bottom,formBottom:box.bottom};
   form.scrollTop=0;return result;
  });
  assert.ok(footer.bottom<=footer.formBottom+1,"Save button fully reachable at the bottom: "+JSON.stringify(footer));
  await dialog.locator('button[type="submit"]').click();await page.waitForFunction(()=>window.calls.some(c=>c.fn==="tp_create_ticket")&&document.querySelector('[data-ticket-id="5"]'));
  assert.equal(await page.evaluate(()=>window.calls.find(c=>c.fn==="tp_create_ticket").args.p_description),longDescription);
  assert.equal(await page.evaluate(()=>window.calls.find(c=>c.fn==="tp_create_ticket").args.p_company),"b");
  assert.equal(await page.evaluate(()=>window.uploads.length),1);
  assert.match(await page.evaluate(()=>window.uploads[0].path),/^5\/u\/[a-f0-9-]{36}-Screenshot-[a-f0-9-]+\.png$/);
  assert.equal(await page.evaluate(()=>window.uploads[0].opts.contentType),"image/png");
  await expandCard(5);
  await card(5).locator('[data-tp-action="files"]').click();
  await dialog.getByRole("button",{name:"Bild ansehen"}).click();
  await page.waitForFunction(()=>document.querySelector("[data-attachment-preview] img")?.naturalWidth===32);
  await dialog.locator("#tp-ticket-cancel").click();
  await card(5).locator('[data-tp-action="edit-description"]').click();await checkGeometry();
  assert.ok((await dialog.locator(".tp-rich-surface").boundingBox()).height>initialHeight+600,"Existing long text opens at its full height");
  assert.equal(await dialog.locator('[data-rich-value]').inputValue(),longDescription);
  // Remove the long text and verify natural shrinkage, not a stale measured height.
  await page.evaluate(()=>{const surface=document.querySelector("#tp-ticket-dialog .tp-rich-surface"),range=document.createRange(),selection=getSelection();surface.focus();range.selectNodeContents(surface);selection.removeAllRanges();selection.addRange(range);});
  await page.keyboard.insertText("Neue Beschreibung");
  assert.equal(await dialog.locator('[data-rich-value]').inputValue(),"Neue Beschreibung");
  assert.ok((await dialog.locator(".tp-rich-surface").boundingBox()).height<=initialHeight+4,"Editor shrinks back when text is removed");
  await checkGeometry();
  await pasteImage("image/jpeg");await preview.waitFor({state:"visible"});await page.waitForFunction(()=>document.querySelector(".tp-clipboard-tile img")?.naturalWidth===32);
  await page.evaluate(()=>window.failUploadOnce=true);
  await dialog.locator('button[type="submit"]').click();
  await dialog.locator("#tp-attachment-form").waitFor({state:"visible"});
  assert.equal(await tile.count(),1,"Failed image remains staged for retry");
  assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.fn==="tp_edit_ticket"&&String(c.args.p_ticket)==="5").length),1);
  await dialog.locator("#tp-attachment-form button[type=submit]").click();
  await page.waitForFunction(()=>window.uploads.length===2&&document.querySelectorAll("[data-image-index]").length===2);
  assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.fn==="tp_edit_ticket"&&String(c.args.p_ticket)==="5").length),1,"Retry must not repeat ticket edit");
  await dialog.locator("#tp-ticket-cancel").click();
  // A second palette uses the same dimensions and theme variables.
  await page.evaluate(()=>window.theme({background:"#0b2433",surface:"#193645",text:"#e9faff",accent:"#80d6e8",secondary:"#accdff"}));
  await expandCard(1);
  await card(1).locator('[data-tp-action="edit-description"]').click();await checkGeometry();
  assert.equal(await dialog.locator('[name="title"]').inputValue(),"Dringend");
  assert.equal(await dialog.locator('[name="work_category"]').inputValue(),"IT");
  await dialog.locator('[name="title"]').fill("Dringend aktualisiert");
  await dialog.locator('button[type="submit"]').click();await page.waitForFunction(()=>document.querySelector('[data-ticket-id="1"] h3')?.textContent==="Dringend aktualisiert");
  const old=card(1).locator(".tp-ticket-comment-message");
  assert.equal(await old.locator(":scope > .tp-rich-line").count(),3);
  assert.equal(await old.locator("[data-rich-indent]").getAttribute("data-rich-indent"),"    ");
  assert.ok(await old.locator("[data-rich-indent]").evaluate(n=>parseFloat(getComputedStyle(n).paddingInlineStart)>0));
  assert.equal(await old.locator("img,script").count(),0);
  assert.equal(await old.evaluate(n=>getComputedStyle(n).whiteSpace),"pre-wrap");
  await card(1).locator('[data-tp-action="comment"]').click();await checkGeometry();
  await caret();
  await page.keyboard.insertText("Erster Absatz");await page.keyboard.press("Enter");await page.keyboard.press("Enter");await page.keyboard.insertText("    Eingerückt");
  const saved="Erster Absatz\n\n    Eingerückt";
  assert.equal(await dialog.locator('[data-rich-value]').inputValue(),saved);
  // Paste plain text with explicit newlines: no browser HTML, no loss of empty lines.
  await page.evaluate(()=>{const surface=document.querySelector("#tp-ticket-dialog .tp-rich-surface");const dt=new DataTransfer();dt.setData("text/plain","\n\n    - Aufzählung\n  Ende <script>alert(1)</script>");surface.dispatchEvent(new ClipboardEvent("paste",{clipboardData:dt,bubbles:true,cancelable:true}));});
  const expected=saved+"\n\n    - Aufzählung\n  Ende <script>alert(1)</script>";
  assert.equal(await dialog.locator('[data-rich-value]').inputValue(),expected);
  await pasteImage();await preview.waitFor({state:"visible"});await page.waitForFunction(()=>document.querySelector(".tp-clipboard-tile img")?.naturalWidth===32);
  await dialog.locator('button[type="submit"]').click();await page.waitForFunction(()=>document.querySelectorAll('[data-ticket-id="1"] .tp-ticket-comment-message').length===2);
  assert.equal(await page.evaluate(()=>window.calls.find(c=>c.fn==="tp_add_ticket_comment").args.p_message),expected);
  assert.equal(await page.evaluate(()=>window.uploads.length),3);assert.equal(await card(1).locator('[data-comment-id="2"] .tp-file-chip').count(),1);
  assert.match(await page.evaluate(()=>window.uploads[2].path),/^1\/u\/2\//);
  const latest=card(1).locator(".tp-ticket-comment-message").first();
  assert.equal(await latest.locator(":scope > *").count(),6);
  assert.equal(await latest.locator(":scope > .tp-rich-line").nth(0).textContent(),"Erster Absatz");
  assert.equal(await latest.locator(":scope > .tp-rich-line").nth(1).locator("br").count(),1);
  assert.equal(await latest.locator("[data-rich-indent]").getAttribute("data-rich-indent"),"    ");
  assert.equal(await latest.locator("img,script").count(),0);
  assert.match(await latest.textContent(),/<script>alert\(1\)<\/script>/);
  // Opening company history navigates to the actual ticket card, even if hidden by the current status filter.
  const callsBeforeOpen=await page.evaluate(()=>window.calls.length);
  const uploadsBeforeOpen=await page.evaluate(()=>window.uploads.length);
  await page.locator("#tp-ticket-status").selectOption("open");
  assert.equal(await card(17).count(),0);
  await page.locator('[data-tp-action="create"]').click();
  await selectFirm("muller inns");
  const latestTicket=history.getByRole("button",{name:"Ticket #17 öffnen: Historie 7"});
  assert.equal(await latestTicket.getAttribute("type"),"button");
  let prompts=0;page.on("dialog",prompt=>{prompts++;return prompt.dismiss();});
  await latestTicket.press("Enter");
  await dialog.waitFor({state:"hidden"});
  await card(17).waitFor();
  assert.equal(await card(17).locator(".tp-ticket-description").isVisible(),true,"Direct navigation expands the target ticket");
  assert.equal(await card(17).evaluate(el=>el===document.activeElement),true);
  assert.equal(await page.locator("#tp-ticket-status").inputValue(),"");
  assert.equal(prompts,0,"Picking a company alone does not require confirmation");
  page.removeAllListeners("dialog");
  // A staged file and draft text remain intact when the user declines to leave.
  await page.locator('[data-tp-action="create"]').click();
  await selectFirm("muller inns");
  await dialog.locator('[name="title"]').fill("Ungespeicherter Entwurf");
  await pasteImage();await preview.waitFor();
  await expanded.click();
  const older=history.getByRole("button",{name:"Ticket #14 öffnen: Historie 4"});
  page.once("dialog",async prompt=>{assert.match(prompt.message(),/Entwurf verwerfen/);await prompt.dismiss();});
  await older.click();
  assert.equal(await dialog.isVisible(),true);
  assert.equal(await dialog.locator('[name="title"]').inputValue(),"Ungespeicherter Entwurf");
  assert.equal(await tile.count(),1);
  page.once("dialog",prompt=>prompt.accept());
  await older.click();
  await dialog.waitFor({state:"hidden"});
  assert.equal(await card(14).evaluate(el=>el===document.activeElement),true);
  assert.equal(await page.evaluate(()=>window.calls.length),callsBeforeOpen,"Opening never creates or updates a ticket");
  assert.equal(await page.evaluate(()=>window.uploads.length),uploadsBeforeOpen,"Opening never uploads draft attachments");
  await page.evaluate(()=>window.showInbox());
  const inbox=page.locator("#tp-exchange-inbox");
  await inbox.getByRole("button",{name:"Posteingang abrufen"}).click();
  await page.waitForFunction(()=>window.calls.some(c=>c.fn==="rhtflow-exchange-sync"));
  await inbox.getByRole("button",{name:"Posteingang abrufen"}).waitFor();
  await inbox.getByText("1 neue E-Mail(s) als Vorschläge übernommen.",{exact:true}).waitFor();

  const mail=inbox.locator("article").filter({hasText:"Etikettendrucker aus Mail"});
  const unmatched=inbox.locator("article").filter({hasText:"Ohne Firmenzuordnung"});
  assert.equal(await mail.getByRole("button").count(),2);
  assert.match(await mail.textContent(),/LGH Hippach/);
  assert.match(await unmatched.textContent(),/Firma manuell zuordnen/);
  assert.equal(await mail.locator("img,script").count(),0);
  await unmatched.getByRole("button",{name:"Ticket verwerfen"}).click();
  await unmatched.waitFor({state:"detached"});
  await inbox.getByRole("button",{name:"Verworfene Vorschläge"}).click();
  await unmatched.getByRole("button",{name:"Wiederherstellen"}).click();
  await unmatched.waitFor({state:"detached"});
  await inbox.getByRole("button",{name:"Offene Vorschläge"}).click();
  await unmatched.getByRole("button",{name:"Als Ticket übernehmen"}).click();
  await dialog.waitFor();
  assert.equal(await dialog.locator('[name="company"]').inputValue(),"");
  await dialog.getByRole("button",{name:"Abbrechen"}).click();
  assert.equal(await unmatched.isVisible(),true,"Cancel does not process a mail");
  await mail.getByRole("button",{name:"Als Ticket übernehmen"}).click();
  await dialog.waitFor();
  assert.equal(await dialog.locator('[name="title"]').inputValue(),"Etikettendrucker aus Mail");
  assert.equal(await dialog.locator('[name="company"]').inputValue(),"c");
  assert.match(await dialog.locator(".tp-rich-surface").textContent(),/Bitte prüfen/);
  assert.equal(await dialog.locator(".tp-rich-surface img").count(),0);
  await dialog.locator('[name="title"]').fill("Etikettendrucker korrigiert");
  await dialog.locator('[name="work_category"]').selectOption("IT");
  await dialog.locator('[name="candidate"]').check();
  await dialog.getByRole("button",{name:"Speichern"}).click();
  await mail.waitFor({state:"detached"});
  assert.equal(await page.evaluate(()=>window.calls.find(c=>c.fn==="tp_exchange_inbox_adopt").args.p_title),"Etikettendrucker korrigiert");
  assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.fn==="tp_exchange_inbox_adopt").length),1);
  await page.evaluate(()=>window.seedResponses());
  assert.equal(await card(1).locator(".tp-open-ticket-responses").count(),0,"Other ticket views stay unchanged");
  await page.locator('#content [data-ticket-category="open"]').evaluate(el=>el.click());
  const summary=card(1).locator(".tp-open-ticket-responses");
  const fold=card(1).getByRole("button",{name:"Ticket einklappen"});
  assert.equal(await card(1).locator(".tp-ticket-description").isVisible(),false,"Entering Open Tickets starts folded");
  await expandCard(1);
  const beforeFold=await card(1).boundingBox();
  await fold.click();
  const expand=card(1).getByRole("button",{name:"Ticket aufklappen"});
  assert.equal(await expand.getAttribute("aria-expanded"),"false");
  assert.equal(await card(1).locator(".tp-ticket-description").isVisible(),false);
  assert.equal(await card(1).locator(".tp-ticket-actions").isVisible(),false);
  assert.equal(await card(1).locator(".tp-ticket-company").isVisible(),true);
  assert.equal(await card(1).locator("h3").isVisible(),true);
  assert.equal(await card(1).locator(".tp-ticket-priority").isVisible(),true);
  assert.equal(await card(1).locator(".tp-ticket-captured time").getAttribute("datetime"),"2026-12-01T08:00:00Z");
  assert.equal(await card(1).locator(".tp-ticket-captured").isVisible(),true);
  assert.equal(await summary.isVisible(),true,"Open assignment cues remain visible");
  assert.ok((await card(1).boundingBox()).height<beforeFold.height);
  assert.equal(await card(2).locator(".tp-ticket-description").isVisible(),false,"Other tickets stay folded");
  await expand.press("Enter");
  assert.equal(await fold.getAttribute("aria-expanded"),"true");
  assert.equal(await card(1).locator(".tp-ticket-description").isVisible(),true);
  assert.equal(await card(1).locator(".tp-ticket-captured").isVisible(),false);
  await summary.waitFor();
  const names=selector=>selector.locator(".tp-open-ticket-name").allTextContents();
  const symbols=selector=>selector.locator(".tp-open-ticket-symbol").allTextContents();
  assert.equal(await summary.locator(":scope > strong").first().textContent(),"Zugeteilt");
  assert.deepEqual(await names(summary),["Test","Mitarbeiterin A","<b>Kollege B</b>"]);
  assert.deepEqual(await symbols(summary),["?","×","?"]);
  assert.equal(await summary.locator(".tp-open-ticket-declined").count(),1);
  assert.equal(await summary.locator("b").count(),0,"Names are plain text");
  assert.equal(await summary.locator(".tp-open-ticket-last").count(),0);
  assert.equal(await card(1).locator("details[open]").count(),0);
  assert.deepEqual(await symbols(card(2)),["?","?"]);
  assert.deepEqual(await symbols(card(4)),["?"]);
  assert.equal(await card(4).locator(".tp-open-ticket-last").count(),0);
  assert.equal(await card(3).count(),0,"Open Tickets still excludes tickets I declined");
  const callsBeforeResponses=await page.evaluate(()=>window.calls.length);
  await page.evaluate(()=>window.otherDeclines());
  await summary.getByText("Nur du bist noch übrig",{exact:true}).waitFor();
  assert.deepEqual(await symbols(summary),["?","×","×"]);
  assert.equal(await summary.locator(".tp-open-ticket-declined").count(),2);
  assert.equal(await card(1).locator("details[open]").count(),0);
  const badge=await summary.boundingBox(),ticket=await card(1).boundingBox();
  assert.ok(badge.x>=ticket.x&&badge.x+badge.width<=ticket.x+ticket.width,"Response summary fits card");
  await page.evaluate(()=>window.otherAccepts());
  assert.equal(await card(1).count(),0,"Ticket no longer shown after acceptance");
  assert.equal(await page.evaluate(()=>window.calls.length),callsBeforeResponses,"No write caused by response summary");
  await page.evaluate(()=>window.showSla());
  const slaDialog=page.locator("[data-sla-dialog]"),slaList=page.locator("[data-sla-list]");
  await page.getByRole("button",{name:"+ SLA erstellen",exact:true}).click();
  await slaDialog.locator('[name="title"]').fill("Müller SLA");
  await slaDialog.locator(".tp-company-search-input").fill("muller inns");
  await popup.getByRole("option",{name:"Müller Innsbruck",exact:true}).click();
  const slaTitleBox=await slaDialog.locator(".tp-sla-title").boundingBox(),slaCompanyBox=await slaDialog.locator(".tp-sla-company").boundingBox();
  assert.ok(viewport.width>700?slaCompanyBox.x>slaTitleBox.x:slaCompanyBox.y>slaTitleBox.y);
  const slaGrid=await slaDialog.locator(".tp-sla-fields").boundingBox(),slaEditor=await slaDialog.locator("[data-ticket-editor]").boundingBox();
  assert.ok(Math.abs(slaEditor.x-slaGrid.x)<2&&Math.abs(slaEditor.width-slaGrid.width)<2,"SLA editor fills both columns");
  const slaSurface=await slaDialog.locator(".tp-rich-surface").boundingBox();
  assert.ok(slaSurface.width>slaGrid.width-55&&slaSurface.x+slaSurface.width<=slaGrid.x+slaGrid.width,"Textarea fills the padded editor without overflowing");
  assert.equal(await slaDialog.locator("[data-rich-command]").count(),8);
  await slaDialog.locator(".tp-rich-surface").fill("2 Stunden <img src=x>");
  await slaDialog.getByRole("button",{name:"Speichern"}).click();
  await slaList.getByText("Müller SLA",{exact:true}).waitFor();
  assert.deepEqual(await slaList.locator("summary strong").allTextContents(),["Standard-SLA","Müller SLA"]);
  await page.locator("[data-sla-sort]").selectOption("-1");
  assert.deepEqual(await slaList.locator("summary strong").allTextContents(),["Müller SLA","Standard-SLA"]);
  await page.locator('#tp-sla-root .tp-ticket-filters .tp-company-search-input').fill("muller inns");
  await popup.getByRole("option",{name:"Müller Innsbruck",exact:true}).click();
  assert.deepEqual(await slaList.locator("summary strong").allTextContents(),["Müller SLA"]);
  await slaList.locator("summary").click();
  assert.match(await slaList.locator(".tp-rich-content").textContent(),/2 Stunden <img src=x>/);
  assert.equal(await slaList.locator(".tp-rich-content img").count(),0);
  const pencil=slaList.getByRole("button",{name:"SLA bearbeiten: Müller SLA",exact:true});
  await pencil.click();
  await slaDialog.getByRole("heading",{name:"SLA bearbeiten",exact:true}).waitFor();
  assert.equal(await slaDialog.locator('[name="title"]').inputValue(),"Müller SLA");
  assert.equal(await slaDialog.locator('[name="company"]').inputValue(),"b");
  assert.match(await slaDialog.locator(".tp-rich-surface").textContent(),/2 Stunden/);
  await slaDialog.locator('[name="title"]').fill("Müller SLA aktualisiert");
  await slaDialog.locator(".tp-rich-surface").fill("3 Stunden");
  await slaDialog.getByRole("button",{name:"Speichern"}).click();
  await slaList.getByText("Müller SLA aktualisiert",{exact:true}).waitFor();
  assert.equal(await slaList.locator("summary").count(),1,"Edit must not insert a new SLA");
  await slaList.getByRole("button",{name:"SLA bearbeiten: Müller SLA aktualisiert",exact:true}).click();
  await page.evaluate(()=>window.simulateSlaUpdate());
  await slaDialog.locator('[name="title"]').fill("Veralteter Versuch");
  await slaDialog.getByRole("button",{name:"Speichern"}).click();
  await slaDialog.getByText(/inzwischen geändert/).waitFor();
  assert.ok(await slaDialog.getByRole("button",{name:"Speichern"}).isDisabled());
  await slaDialog.getByRole("button",{name:"Abbrechen"}).click();
  await slaList.getByText("Müller SLA aktualisiert",{exact:true}).waitFor();
  await page.evaluate(()=>window.showTickets());
  await page.locator('[data-tp-action="create"]').click();
  await dialog.locator(".tp-company-search-input").fill("muller inns");
  const slaOption=popup.getByRole("option",{name:"Müller Innsbruck · SLA hinterlegt",exact:true});
  await slaOption.waitFor();assert.equal(await slaOption.locator(".tp-sla-badge img").count(),1);
  await slaOption.click();
  const ticketSla=dialog.locator("[data-ticket-sla]");
  await ticketSla.getByText("Müller SLA aktualisiert",{exact:true}).waitFor();
  await ticketSla.locator("summary").click();
  assert.match(await ticketSla.locator(".tp-rich-content").textContent(),/3 Stunden/);
  await dialog.locator(".tp-company-search-input").fill("Zentrale 1 mit");
  const noSla=popup.getByRole("option",{name:"Zentrale 1 mit einem sehr langen Firmennamen für die Layoutprüfung",exact:true});
  assert.equal(await noSla.locator(".tp-sla-badge").count(),0);
  await noSla.click();
  assert.equal(await ticketSla.isVisible(),false);
  await dialog.getByRole("button",{name:"Abbrechen"}).click();
  assert.deepEqual(await page.evaluate(()=>window.errors),[]);assert.deepEqual(errors,[]);
  {
  await page.goto("http://127.0.0.1:"+server.address().port+"?my-fold-test=1");
  await page.waitForFunction(()=>window.ready);
  const category=key=>page.locator('#content [data-ticket-category="'+key+'"]').evaluate(el=>el.click());
  const one=page.locator('article[data-ticket-id="1"]'),two=page.locator('article[data-ticket-id="2"]');
  const fold=(card)=>card.locator(".tp-ticket-fold");
  const isFolded=card=>card.getAttribute("data-ticket-folded");
  await category("my");
  await page.locator("#tp-ticket-status").selectOption("");
  assert.equal(await page.locator(".tp-ticket-my-groups,.tp-ticket-split").count(),0);
  assert.equal(await page.getByText("Beobachtet",{exact:true}).count(),0);
  assert.equal(await isFolded(one),"true");assert.equal(await isFolded(two),"true");
  await fold(one).click();await fold(two).click();
  assert.equal(await isFolded(one),"false");assert.equal(await isFolded(two),"false");
  await category("all");
  await page.locator("#tp-ticket-status").selectOption("");
  assert.equal(await isFolded(one),"true");assert.equal(await isFolded(two),"true");
  await fold(one).click();
  await category("my");
  await page.locator("#tp-ticket-status").selectOption("");
  assert.equal(await isFolded(one),"false");assert.equal(await isFolded(two),"false");
  await page.evaluate(()=>window.hideTickets());await page.evaluate(()=>window.showTickets());
  await page.locator("#tp-ticket-status").selectOption("");
  assert.equal(await isFolded(one),"false");assert.equal(await isFolded(two),"false");
  await page.reload();await page.waitForFunction(()=>window.ready);
  await page.getByRole("heading",{name:"My Tickets",exact:true}).waitFor();
  assert.equal(await isFolded(one),"false");assert.equal(await isFolded(two),"false");
  await fold(one).click();await page.reload();await page.waitForFunction(()=>window.ready);
  assert.equal(await isFolded(one),"true");assert.equal(await isFolded(two),"false");
  await category("all");await page.locator("#tp-ticket-status").selectOption("");assert.equal(await isFolded(one),"true");assert.equal(await isFolded(two),"true");
  }
  assert.deepEqual(await page.evaluate(()=>window.errors),[]);assert.deepEqual(errors,[]);
  console.log("Chromium "+viewport.width+"x"+viewport.height+": responsive create/edit/comment dialogs, complete rounded borders, scrollable form inside rounded shell, no nested editor scrollbars, long text expansion and shrink, clipboard preview/cancel/remove/private save/edit/comment/retry, all sort modes, filter persistence, two palettes, Enter/paste whitespace, safe stored comments anchored company search expandable 3+3 ticket history and opening existing tickets without submission passed");
  await page.close();
 }
}finally{await browser?.close();await new Promise(r=>server.close(r));}
