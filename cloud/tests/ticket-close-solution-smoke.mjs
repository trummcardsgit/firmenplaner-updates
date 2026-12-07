import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
import {createTicketCenter} from "../public/tickets.js";
const ui=new JSDOM('<div id="tp-ticket-subnav"></div><main id="content"></main>');
globalThis.document=ui.window.document;globalThis.FormData=ui.window.FormData;
ui.window.HTMLDialogElement.prototype.showModal=function(){this.setAttribute("open","")};
ui.window.HTMLDialogElement.prototype.close=function(){this.removeAttribute("open")};
const fixture={tp_tickets:[
 {id:1,title:"Drucker",description:"Fehler",status:"accepted",creator_id:"a",assignee_id:"a",company_id:"c",priority:"normal",work_category:"IT"},
 {id:2,title:"Auftrag",description:"Fehler",status:"accepted",creator_id:"a",assignee_id:"a",company_id:"c",priority:"normal",work_category:"Softline"},
 {id:3,title:"Fremdes Ticket",description:"Fehler",status:"accepted",creator_id:"b",assignee_id:"b",company_id:"c",priority:"normal",work_category:"Sonstiges"},
 {id:4,title:"Freiwilliger Text",description:"Fehler",status:"accepted",creator_id:"a",assignee_id:"a",company_id:"c",priority:"normal",work_category:"IT"}
],tp_companies:[{id:"c",name:"Firma"}],tp_members:[{user_id:"a",active:true,display_name:"Test"}],tp_solutions:[]};
let calls=[],messages=[],errors=[],refreshes=0,failNext=false;
const db={from(table){return {select(){return this},eq(){return this},order(){return this},async range(){return {data:fixture[table]||[]}}}},async rpc(fn,args){
 calls.push({fn,args});assert.equal(fn,"tp_close_ticket");
 if(failNext){failNext=false;return {error:Error("Simulated atomic publication failure")};}
 const t=fixture.tp_tickets.find(t=>t.id===Number(args.p_ticket));
 t.status="closed";t.resolution=args.p_resolution;
 if(args.p_save_solution)fixture.tp_solutions.push({id:"s"+t.id,source_ticket_id:t.id,work_category:t.work_category});
 return {data:{closed:true,solution_saved:args.p_save_solution}};
}};
const timer=globalThis.setInterval;globalThis.setInterval=()=>0;
const center=createTicketCenter({db,userId:()=>"a",isAdmin:()=>false,notice:m=>messages.push(m),fail:e=>errors.push(e.message),refreshApp:async()=>{refreshes++}});
globalThis.setInterval=timer;
document.getElementById("content").innerHTML=center.page();await center.open();
const status=document.querySelector("#tp-ticket-status");status.value="";status.dispatchEvent(new ui.window.Event("change"));
const close=id=>document.querySelector('[data-ticket-id="'+id+'"] [data-tp-action="close"]');
assert.ok(close(1));assert.ok(close(2));assert.equal(close(3),null);
const submit=form=>form.dispatchEvent(new ui.window.Event("submit",{bubbles:true,cancelable:true}));
close(1).click();
let form=document.querySelector("#tp-ticket-local-form");
assert.match(form.textContent,/IT/);assert.match(form.textContent,/Problemlösung in der Lösungsdatenbank speichern/);
assert.equal(form.elements.save_solution.checked,false);
assert.match(form.textContent,/Nur erledigen/);
assert.equal(form.elements.message.required,false);assert.equal(form.checkValidity(),true);
form.elements.save_solution.checked=true;form.elements.save_solution.dispatchEvent(new ui.window.Event("change"));
assert.equal(form.elements.message.minLength,3);
assert.equal(form.elements.message.required,true);assert.equal(form.checkValidity(),false);
submit(form);assert.equal(calls.length,0);
assert.match(form.textContent,/Erledigen & Lösung speichern/);
form.elements.message.value="OK";submit(form);assert.equal(calls.length,0);assert.ok(center.hasOpenDialog());
form.elements.message.value="  Drucker neu verbunden  ";
failNext=true;submit(form);await new Promise(r=>setTimeout(r,0));
assert.ok(center.hasOpenDialog());assert.equal(form.elements.message.value,"  Drucker neu verbunden  ");assert.ok(form.elements.save_solution.checked);
assert.equal(fixture.tp_tickets[0].status,"accepted");assert.equal(fixture.tp_solutions.length,0);
submit(form);await new Promise(r=>setTimeout(r,0));
assert.deepEqual(calls.at(-1),{fn:"tp_close_ticket",args:{p_ticket:"1",p_resolution:"Drucker neu verbunden",p_save_solution:true}});
assert.equal(center.hasOpenDialog(),false);assert.equal(refreshes,1);assert.match(messages.at(-1),/Lösung in der Lösungsdatenbank gespeichert/);
assert.match(document.querySelector('[data-ticket-id="1"]').textContent,/In Lösungsdatenbank übernommen/);
close(2).click();form=document.querySelector("#tp-ticket-local-form");
assert.equal(form.elements.save_solution.checked,false);assert.equal(form.elements.message.minLength,0);
form.elements.save_solution.checked=true;form.elements.save_solution.dispatchEvent(new ui.window.Event("change"));assert.equal(form.checkValidity(),false);
form.elements.save_solution.checked=false;form.elements.save_solution.dispatchEvent(new ui.window.Event("change"));assert.equal(form.checkValidity(),true);
submit(form);await new Promise(r=>setTimeout(r,0));
assert.deepEqual(calls.at(-1),{fn:"tp_close_ticket",args:{p_ticket:"2",p_resolution:null,p_save_solution:false}});
assert.equal(refreshes,2);assert.equal(fixture.tp_solutions.length,1);assert.equal(fixture.tp_solutions[0].work_category,"IT");
assert.ok(document.querySelector('[data-ticket-id="2"] [data-tp-action="publish"]'));
close(4).click();form=document.querySelector("#tp-ticket-local-form");
form.elements.message.value="  freiwillig  ";submit(form);await new Promise(r=>setTimeout(r,0));
assert.equal(fixture.tp_tickets.find(t=>t.id===4).resolution,"freiwillig");assert.equal(fixture.tp_solutions.length,1);
assert.deepEqual(errors,["Simulated atomic publication failure"]);
console.log("Ticket close checkbox: unchecked default, optional publication, category, short-text validation, failed-save retry and later publication passed");
