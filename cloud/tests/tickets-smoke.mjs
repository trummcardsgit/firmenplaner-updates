import assert from "node:assert/strict";
import {filterTickets,countActiveTickets} from "../public/tickets.js";
const tickets=[{id:1,company_id:1,status:"open",title:"VPN",description:"Test"},{id:2,company_id:2,status:"accepted",assignee_id:"a",title:"Drucker",description:"Test"},{id:3,company_id:1,status:"accepted",assignee_id:"b",title:"Netz",description:"Test"},{id:4,company_id:2,status:"open",title:"PC",description:"Test"}];
const candidates=[{ticket_id:1,user_id:"a",response:"pending"},{ticket_id:3,user_id:"a",response:"withdrawn"},{ticket_id:4,user_id:"a",response:"declined"}];
assert.deepEqual(filterTickets(tickets,candidates,"a","all").map(t=>t.id),[1,2,3,4]);
assert.deepEqual(filterTickets(tickets,candidates,"a","my").map(t=>t.id),[2]);
assert.deepEqual(filterTickets(tickets,candidates,"a","open").map(t=>t.id),[1]);
assert.deepEqual(filterTickets(tickets,candidates,"a","all","2").map(t=>t.id),[2,4]);
assert.deepEqual(filterTickets(tickets,candidates,"a","all","","accepted","drucker").map(t=>t.id),[2]);
assert.deepEqual(filterTickets(tickets.map(t=>t.id===1?{...t,status:"accepted",assignee_id:"b"}:t),candidates,"a","open"),[]);
assert.deepEqual(filterTickets([{...tickets[0],company_id:"10000000-0000-0000-0000-000000000001"}],candidates,"a","all","10000000-0000-0000-0000-000000000001").map(t=>t.id),[1]);
const historical=[...tickets,{...tickets[1],id:5,status:"closed"},{...tickets[0],id:6,status:"rejected"}];
assert.deepEqual(["all","open","my"].map(category=>countActiveTickets(historical,candidates,"a",category)),[4,1,1]);
const completed=historical.map(t=>t.id===2?{...t,status:"closed"}:t);
assert.deepEqual(["all","open","my"].map(category=>countActiveTickets(completed,candidates,"a",category)),[3,1,0]);
assert.ok(filterTickets(completed,candidates,"a","all","","closed").some(t=>t.id===2));
console.log("Ticket filtering and active counters passed");

import {readFileSync} from "node:fs";
const ticketSource=readFileSync(new URL("../public/tickets.js",import.meta.url),"utf8");
const ticketStyle=readFileSync(new URL("../public/tickets.css",import.meta.url),"utf8");
assert.ok(ticketSource.includes(`class="tp-ticket-company">'+companyMarkup(t.company_id)`));
assert.match(ticketStyle,/\.tp-ticket-card \.tp-ticket-company\{font-size:1\.25rem;font-weight:750;color:var\(--season-ui-secondary,#7de8e0\);/);
assert.match(ticketStyle,/@media\(max-width:480px\)\{\.tp-ticket-card \.tp-ticket-company\{font-size:1\.125rem\}/);

assert.ok(!ticketSource.includes("<summary>Benachrichtigungen ("), "Ticket list should not show the notification panel");
assert.ok(ticketSource.includes("tp_ticket_notifications"), "Notification data access remains intact");

const recurring=[{id:7,company_id:1,creator_id:"a",assignee_id:"a",status:"accepted",title:"Monatlicher Test",description:"Kontrolle",recurring_series_id:1,recurring_occurrence:"2027-01-01"}];
assert.deepEqual(filterTickets(recurring,[],"a","my","","accepted").map(t=>t.id),[7]);
assert.deepEqual(filterTickets(recurring,[],"b","my").map(t=>t.id),[]);
assert.deepEqual(filterTickets(recurring,[],"a","open").map(t=>t.id),[]);
assert.match(ticketSource,/name="recurring" value="yes"/);
assert.match(ticketSource,/tp_create_recurring_ticket/);
assert.match(ticketSource,/tp_stop_recurring_ticket/);
assert.match(ticketSource,/staff\.disabled=recurring\.checked/);
console.log("Recurring ticket form and creator My Tickets filtering passed");
