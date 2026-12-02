import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
import {createTicketCenter} from "../public/tickets.js";
const ui=new JSDOM('<div id="tp-ticket-subnav"></div><main id="content"></main>');
globalThis.document=ui.window.document;globalThis.FormData=ui.window.FormData;
ui.window.HTMLDialogElement.prototype.showModal=function(){this.setAttribute("open","")};
ui.window.HTMLDialogElement.prototype.close=function(){this.removeAttribute("open")};
const fixture={tp_tickets:[
 {id:1,title:"Kurz gelöst",description:"Fehler",status:"closed",resolution:"OK",creator_id:"a",assignee_id:"a",company_id:"c",priority:"normal",work_category:"Softline"},
 {id:2,title:"Fremdes Ticket",description:"Fehler",status:"closed",resolution:"Lösung",creator_id:"b",assignee_id:"b",company_id:"c",priority:"normal",work_category:"IT"},
 {id:3,title:"Noch offen",description:"Fehler",status:"open",creator_id:"a",company_id:"c",priority:"normal",work_category:"IT"}
],tp_companies:[{id:"c",name:"Firma"}],tp_members:[{user_id:"a",active:true,display_name:"Test"}],tp_solutions:[]};
let calls=[],messages=[],errors=[],refreshes=0,admin=false;
const db={from(table){return {select(){return this},eq(){return this},order(){return this},async range(){return {data:fixture[table]||[]}}}},async rpc(fn,args){
 calls.push({fn,args});assert.equal(fn,"tp_publish_ticket_solution");
 fixture.tp_solutions.push({id:"s1",source_ticket_id:Number(args.p_ticket),source_entry_id:null});
 return {data:{id:"s1",created:true}};
}};
const timer=globalThis.setInterval;globalThis.setInterval=()=>0;
const center=createTicketCenter({db,userId:()=>"a",isAdmin:()=>admin,notice:m=>messages.push(m),fail:e=>errors.push(e.message),refreshApp:async()=>{refreshes++}});
globalThis.setInterval=timer;
document.getElementById("content").innerHTML=center.page();await center.open();
const status=document.querySelector("#tp-ticket-status");status.value="closed";status.dispatchEvent(new ui.window.Event("change"));
const button=id=>document.querySelector('[data-ticket-id="'+id+'"] [data-tp-action="publish"]');
assert.ok(button(1));assert.equal(button(2),null);assert.equal(button(3),null);
button(1).click();
let form=document.querySelector("#tp-ticket-local-form");
assert.equal(form.elements.publish_solution.value,"OK");assert.equal(form.elements.publish_solution.minLength,3);
assert.match(form.textContent,/Softline/);assert.match(form.textContent,/Lösung übernehmen/);
form.dispatchEvent(new ui.window.Event("submit",{bubbles:true,cancelable:true}));
assert.equal(calls.length,0);assert.match(messages.at(-1),/mindestens drei/);assert.ok(center.hasOpenDialog());
form.elements.publish_solution.value="  Ausführliche Lösung  ";
form.dispatchEvent(new ui.window.Event("submit",{bubbles:true,cancelable:true}));await new Promise(r=>setTimeout(r,0));
assert.deepEqual(calls,[{fn:"tp_publish_ticket_solution",args:{p_ticket:"1",p_solution:"Ausführliche Lösung"}}]);
assert.equal(refreshes,1);assert.deepEqual(errors,[]);assert.equal(center.hasOpenDialog(),false);
assert.match(messages.at(-1),/Lösung in der Lösungsdatenbank gespeichert/);
assert.equal(button(1),null);assert.match(document.querySelector('[data-ticket-id="1"]').textContent,/In Lösungsdatenbank übernommen/);
admin=true;await center.open();assert.ok(button(2));assert.equal(button(1),null);
console.log("Closed-ticket solution dialog: editable short text, inherited category, member/admin controls, validation, saved state and duplicate protection passed");
