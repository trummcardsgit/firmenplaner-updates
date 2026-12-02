import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {JSDOM} from "jsdom";
import {setTicketCheckState,hasTicketChecklist,ticketTextHtml} from "../public/ticket-text-editor.js";
import {createTicketCenter} from "../public/tickets.js";
const description="## Vorbereitung\r\n- [ ] [[b]]Erster Schritt[[/b]]\r\n  [X] Zweiter Schritt\r\nNormaler Text [ ] bleibt";
const marked=description.replace("- [ ]","- [x]");
assert.equal(setTicketCheckState(description,1,true),marked);
assert.equal(setTicketCheckState(marked,1,false),description);
assert.equal(setTicketCheckState(description,2,true),description);
assert.equal(setTicketCheckState(description,2,false),description.replace("[X]","[ ]"));
assert.equal(setTicketCheckState(description,3,true),null);
assert.equal(setTicketCheckState(description,-1,true),null);
assert.equal(setTicketCheckState(description,1.5,true),null);
assert.equal(hasTicketChecklist(description),true);
assert.equal(hasTicketChecklist("Text [ ]"),false);
assert.match(ticketTextHtml(description),/checked disabled/);
assert.match(ticketTextHtml(description,true),/data-check-line="1"/);
const ui=new JSDOM('<div id="tp-ticket-subnav"></div><main id="content"></main>');
globalThis.document=ui.window.document;globalThis.FormData=ui.window.FormData;
ui.window.HTMLDialogElement.prototype.showModal=function(){this.setAttribute("open","")};
ui.window.HTMLDialogElement.prototype.close=function(){this.removeAttribute("open")};
const fixture={tp_tickets:[
 {id:1,title:"Mein Ticket",description,status:"accepted",creator_id:"a",assignee_id:"a",company_id:"c",priority:"high",work_category:"IT"},
 {id:2,title:"Fremdes Ticket",description,status:"accepted",creator_id:"b",assignee_id:"b",company_id:"c",priority:"normal",work_category:"Softline"},
 {id:3,title:"Erledigt",description,status:"closed",creator_id:"a",assignee_id:"a",company_id:"c",priority:"normal",work_category:"Sonstiges"},
 {id:4,title:"Angeboten",description,status:"open",creator_id:"b",company_id:"c",priority:"normal",work_category:"IT"}
],tp_companies:[{id:"c",name:"Firma"}],tp_members:[{user_id:"a",active:true,display_name:"Test"}],tp_ticket_candidates:[{ticket_id:4,user_id:"a",response:"pending"}],tp_ticket_events:[{id:1,ticket_id:1,kind:"comment",message:"- [ ] Kommentar bleibt unverändert",actor_id:"a",created_at:"2026-01-01T10:00:00Z"}]};
let calls=[],errors=[],messages=[],admin=false,pending=null;
const db={from(table){return {select(){return this},eq(){return this},order(){return this},async range(){return {data:structuredClone(fixture[table]||[])}}}},async rpc(fn,args){
 calls.push({fn,args});if(fn==="tp_set_comment_checkbox"){const row=fixture.tp_ticket_events.find(e=>e.id===Number(args.p_comment));if(row.message!==args.p_expected)return {error:Error("Stale comment")};row.message=setTicketCheckState(row.message,args.p_line,args.p_checked);return {data:row.message};}assert.equal(fn,"tp_edit_ticket");
 if(pending)await pending;
 const row=fixture.tp_tickets.find(t=>t.id===Number(args.p_ticket));
 const expected={title:row.title,company_id:row.company_id,priority:row.priority,description:row.description,work_category:row.work_category};
 if(JSON.stringify(expected)!==JSON.stringify(args.p_expected))return {error:Error("Ticket wurde inzwischen geändert.")};
 row.description=args.p_description;return {data:null};
}};
const timer=globalThis.setInterval;globalThis.setInterval=()=>0;
const center=createTicketCenter({db,userId:()=>"a",isAdmin:()=>admin,notice:m=>messages.push(m),fail:e=>errors.push(e.message)});
globalThis.setInterval=timer;
document.getElementById("content").innerHTML=center.page();await center.open();
const status=document.querySelector("#tp-ticket-status");status.value="";status.dispatchEvent(new ui.window.Event("change"));
const card=id=>document.querySelector('[data-ticket-id="'+id+'"]');
const box=(id,line)=>card(id).querySelector('.tp-ticket-description [data-check-line="'+line+'"]');
assert.ok(box(1,1));assert.equal(box(2,1),null);assert.equal(box(3,1),null);assert.ok(box(4,1));
assert.ok([...card(2).querySelectorAll(".tp-ticket-description input")].every(i=>i.disabled));
assert.ok([...card(3).querySelectorAll(".tp-ticket-description input")].every(i=>i.disabled));
assert.equal(card(1).querySelector(".tp-ticket-comments input").disabled,false);
let release;pending=new Promise(r=>release=r);
box(1,1).click();
assert.equal(calls.length,1);assert.equal(center.isChecklistSaving(),true);assert.equal(box(1,1).disabled,true);
assert.equal(box(4,1).disabled,true);assert.equal(center.hasOpenDialog(),false);
const oldBox=box(1,1);await center.open();await center.poll();assert.equal(box(1,1),oldBox);
assert.deepEqual(calls[0].args,{p_ticket:"1",p_title:"Mein Ticket",p_company:"c",p_priority:"high",p_description:marked,p_expected:{title:"Mein Ticket",company_id:"c",priority:"high",description,work_category:"IT"},p_work_category:"IT"});
release();pending=null;await new Promise(r=>setTimeout(r,0));
assert.equal(center.isChecklistSaving(),false);assert.equal(fixture.tp_tickets[0].description,marked);assert.equal(box(1,1).checked,true);assert.equal(box(1,1).disabled,false);
await center.open();assert.equal(box(1,1).checked,true);
box(1,1).click();await new Promise(r=>setTimeout(r,0));assert.equal(fixture.tp_tickets[0].description,description);assert.equal(box(1,1).checked,false);
// A stale description must be rejected rather than overwriting another edit.
fixture.tp_tickets[0].description=description+"\r\nAndere Änderung";
box(1,1).click();await new Promise(r=>setTimeout(r,0));
assert.equal(box(1,1).checked,false);assert.equal(fixture.tp_tickets[0].description,description+"\r\nAndere Änderung");assert.match(errors.at(-1),/inzwischen geändert/);
assert.match(card(1).textContent,/Andere Änderung/);assert.equal(center.isChecklistSaving(),false);
admin=true;await center.open();assert.ok(box(2,1));assert.equal(box(3,1),null);
const comment=()=>card(1).querySelector(".tp-ticket-comments input");
comment().click();await new Promise(r=>setTimeout(r,0));assert.equal(comment().checked,true);assert.equal(fixture.tp_ticket_events[0].message,"- [x] Kommentar bleibt unverändert");await center.open();assert.equal(comment().checked,true);comment().click();await new Promise(r=>setTimeout(r,0));assert.equal(comment().checked,false);
// Global refresh must not replace the ticket DOM during an inline save.
const app=readFileSync(new URL("../public/app.js",import.meta.url),"utf8");
assert.match(app,/state\.view==="tickets"&&ticketCenter\.isChecklistSaving\(\)/);
console.log("Inline ticket checklists: check/uncheck, exact rich text, persisted state, permissions, interactive comments and read-only closed tickets, concurrent edit protection and refresh guard passed");
