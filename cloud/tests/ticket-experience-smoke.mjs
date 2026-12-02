import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
import {sortTickets,filterTickets} from "../public/tickets.js";
import {normalizeTicketFilters,defaultTicketFilters,normalizeTicketSort} from "../public/ticket-filter-preferences.js";
import {serializeTicketEditor,ticketTextHtml,mountTicketEditor,ticketEditorMarkup,syncTicketEditor} from "../public/ticket-text-editor.js";
const rows=[
 {id:1,priority:"urgent",created_at:"2026-12-01T10:00:00Z",status:"open",title:"A"},
 {id:2,priority:"low",created_at:"2026-12-02T10:00:00Z",status:"open",title:"B"},
 {id:3,priority:"high",created_at:"2026-11-30T10:00:00Z",status:"closed",title:"C"},
 {id:4,priority:"normal",created_at:"2026-12-01T10:00:00Z",status:"open",title:"D"},
 {id:5,priority:"urgent",created_at:"2026-12-02T10:00:00Z",status:"open",title:"E"}
];
const ids=rs=>rs.map(r=>r.id);
assert.deepEqual(ids(sortTickets(rows,"newest")),[5,2,4,1,3]);assert.deepEqual(ids(sortTickets(rows,"oldest")),[3,1,4,2,5]);
assert.deepEqual(ids(sortTickets(rows,"priority-high")),[5,1,3,4,2]);assert.deepEqual(ids(sortTickets(rows,"priority-low")),[2,4,3,5,1]);
assert.deepEqual(ids(rows),[1,2,3,4,5]);assert.deepEqual(ids(sortTickets(filterTickets(rows,[],"u","all","","open"),"priority-high")),[5,1,4,2]);
assert.equal(normalizeTicketSort("invalid"),"newest");assert.equal(defaultTicketFilters().sort_filter,"newest");assert.equal(normalizeTicketFilters({sort_filter:"oldest"},[]).sort_filter,"oldest");
const doc=new JSDOM("<div id='surface'></div>").window.document,surface=doc.getElementById("surface");
surface.innerHTML='<div data-rich-row class="tp-rich-line"><span class="tp-rich-body">  Absatz 1<div><br></div><div>Absatz 2<br>Zeile 2</div></span></div><div data-rich-row class="tp-rich-line"><span class="tp-rich-body"><br></span></div><div data-rich-row class="tp-rich-list" data-rich-indent="    " data-rich-list-marker="-"><span class="tp-rich-bullet">•</span><span class="tp-rich-body"><strong>Liste</strong></span></div>';
const encoded=serializeTicketEditor(surface);
assert.equal(encoded,"  Absatz 1\n\nAbsatz 2\nZeile 2\n\n    - [[b]]Liste[[/b]]");
surface.innerHTML='<div data-rich-row class="tp-rich-line"><span class="tp-rich-body"><b>Zeile A<br>Zeile B</b></span></div>';
assert.equal(serializeTicketEditor(surface),"[[b]]Zeile A[[/b]]\n[[b]]Zeile B[[/b]]");
const saved="  Erste Zeile\n\n    - [[b]]Liste[[/b]]\n\t2. [[i]]Nummer[[/i]]\n  - [x] Fertig\n  ### Kopf\n<img src=x onerror=alert(1)>\n<script>alert(1)</script>";
const markup=ticketTextHtml(saved);surface.innerHTML=markup;
assert.equal(surface.children.length,8);assert.equal(surface.children[0].textContent,"  Erste Zeile");assert.equal(surface.children[1].querySelector("br").tagName,"BR");assert.equal(surface.children[2].dataset.richIndent,"    ");assert.equal(surface.children[3].dataset.richIndent,"\t");assert.equal(surface.children[4].dataset.richIndent,"  ");assert.equal(surface.children[5].dataset.richHeading,"3");assert.equal(surface.querySelector("strong").textContent,"Liste");assert.equal(surface.querySelector("em").textContent,"Nummer");assert.equal(surface.querySelector("script,img"),null);assert.match(surface.textContent,/<script>alert\(1\)<\/script>/);
const editorDoc=new JSDOM(ticketEditorMarkup("message","Kommentar",10000,saved)).window.document,root=editorDoc.querySelector("[data-ticket-editor]");
mountTicketEditor(root);assert.equal(syncTicketEditor(root),true);assert.equal(root.querySelector("[data-rich-value]").value,saved);
root.querySelector(".tp-rich-line .tp-rich-body").append(" geändert");assert.equal(syncTicketEditor(root),true);
assert.match(root.querySelector("[data-rich-value]").value,/\n    - \[\[b\]\]Liste\[\[\/b\]\]\n\t2\. \[\[i\]\]Nummer\[\[\/i\]\]/);
console.log("Ticket experience: all sorting modes and stable ties, whitespace/blank paragraphs, browser block/BR serialization, indentation, rich formatting and escaped legacy comments passed");
