import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
import {createTicketCenter} from "../public/tickets.js";
const dom=new JSDOM('<div id="tp-ticket-subnav"></div><main id="content"></main>');
globalThis.document=dom.window.document;globalThis.FormData=dom.window.FormData;
dom.window.HTMLDialogElement.prototype.showModal=function(){this.setAttribute("open","")};
dom.window.HTMLDialogElement.prototype.close=function(){this.removeAttribute("open")};
const fixture={
 tp_tickets:[{id:1,title:"VPN",description:"Original",status:"open",priority:"normal",creator_id:"u",company_id:"c"},{id:2,title:"Drucker",description:"Andere Firma",status:"open",priority:"normal",creator_id:"u",company_id:"c"}],
 tp_companies:[{id:"c",name:"Firma"}],
 tp_members:[{user_id:"u",active:true,display_name:"Test Person"},{user_id:"v",active:true,display_name:"Kollege <b>"}],
 tp_ticket_events:[
  {id:1,ticket_id:1,kind:"comment",actor_id:"v",created_at:"2026-12-01T14:00:00Z",message:"Erster Kommentar\n[[b]]Wichtig[[/b]]"},
  {id:2,ticket_id:1,kind:"created",actor_id:"u",created_at:"2026-12-01T13:00:00Z",message:"Ticket erstellt"},
  {id:3,ticket_id:1,kind:"comment",actor_id:"u",created_at:"2026-12-01T15:15:00Z",message:"Neuer Kommentar <script>alert(1)</script>"}
 ]
};
let calls=[],failures=[];
const db={from(table){return {select(){return this},eq(){return this},order(){return this},async range(){return {data:fixture[table]||[]}}}},async rpc(fn,args){
 calls.push({fn,args});
 assert.equal(fn,"tp_add_ticket_comment");assert.equal(String(args.p_ticket),"1");
 fixture.tp_ticket_events.push({id:4,ticket_id:1,kind:"comment",actor_id:"u",created_at:"2026-12-01T15:30:00Z",message:args.p_message});
 return {data:4};
}};
const timer=globalThis.setInterval;globalThis.setInterval=()=>0;
const center=createTicketCenter({db,userId:()=>"u",isAdmin:()=>false,notice(){},fail(e){failures.push(e)}});
globalThis.setInterval=timer;
document.getElementById("content").innerHTML=center.page();await center.open();
const ticket=()=>document.querySelector('[data-ticket-id="1"]');
const list=()=>[...ticket().querySelectorAll(".tp-ticket-comment")];
assert.equal(list().length,2);
assert.equal(ticket().querySelector("details").open,false);
assert.equal(ticket().querySelector("details .tp-ticket-comment"),null);
assert.doesNotMatch(ticket().querySelector("details").textContent,/Erster Kommentar|Neuer Kommentar/);
assert.match(ticket().querySelector("details").textContent,/Ticket erstellt/);
assert.equal(list()[0].closest("details"),null);
assert.match(list()[0].querySelector(".tp-ticket-comment-message").textContent,/Neuer Kommentar <script>/);
assert.equal(list()[0].querySelector("script"),null);
assert.equal(list()[0].querySelector(".tp-ticket-comment-author [data-member-name]").textContent,"Test Person");
assert.equal(list()[1].querySelector(".tp-ticket-comment-author [data-member-name]").textContent,"Kollege <b>");
assert.equal(list()[1].querySelector(".tp-ticket-comment-message strong").textContent,"Wichtig");
assert.equal(list()[0].querySelector("time").dateTime,"2026-12-01T15:15:00.000Z");
assert.match(list()[0].querySelector("time").textContent,/01\.12\.2026.*16:15.*Uhr/);
assert.equal(document.querySelector('[data-ticket-id="2"] .tp-ticket-comments'),null);
ticket().querySelector('[data-tp-action="comment"]').click();
const form=document.querySelector("#tp-ticket-local-form");
form.querySelector(".tp-rich-surface").innerHTML='<div data-rich-row class="tp-rich-line">Direkt sichtbar</div>';
form.dispatchEvent(new dom.window.Event("submit",{bubbles:true,cancelable:true}));
for(let i=0;i<10&&list().length!==3;i++)await new Promise(r=>setTimeout(r,0));
assert.equal(calls.length,1);assert.equal(failures.length,0);
assert.equal(list().length,3);assert.match(list()[0].textContent,/Direkt sichtbar/);
assert.match(list()[0].querySelector("time").textContent,/16:30/);
assert.equal(ticket().querySelector("details").open,false);
assert.equal(center.hasOpenDialog(),false);
console.log("Ticket comments: always visible, newest first, author, Austrian timestamp, safe rich text, isolated per ticket and immediately visible after submit passed");
