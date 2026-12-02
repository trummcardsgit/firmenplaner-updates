import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {JSDOM} from "jsdom";
import {companyContactsMarkup,companyEditButton,createCompanyEditor,showsEntryAction} from "../public/company-editor.js";
const src=readFileSync(new URL("../public/index.html",import.meta.url),"utf8");
const {window}=new JSDOM(src);
const {document}=window;
const dialog=document.querySelector("#company-editor"),form=document.querySelector("#company-form");
dialog.showModal=()=>dialog.open=true;
dialog.close=()=>{dialog.open=false;dialog.dispatchEvent(new window.Event("close"));};
let edits=[],calls=[],refreshed=0,failed=[],secret="synthetic",uid="member";
const db={from(table){
 assert.equal(table,"tp_companies");
 return {
  update(values){return {eq(key,id){return {async select(){edits.push({id,values});return {data:[{id}]};}};}};},
  insert(values){return {async select(){edits.push({id:"new",values});return {data:[{id:"new"}]};}};}
 };
},async rpc(name,args){calls.push([name,args]);if(args.p_password!==undefined)secret=args.p_password;return {data:secret};}};
const editor=createCompanyEditor({document,db,userId:()=>uid,notice(){},fail:e=>failed.push(e),refresh:()=>refreshed++});
const password=document.querySelector("#company-phone-password"),eye=document.querySelector("#company-secret-eye");
const submit=async()=>{form.dispatchEvent(new window.Event("submit",{bubbles:true,cancelable:true}));for(let i=0;i<5;i++)await Promise.resolve();};
editor.open({id:"other-member-company",name:"Firma A",contact2:"Zweiter Kontakt",email2:"a@example.invalid"});
assert.equal(password.type,"password");assert.equal(password.value,"");assert.equal(calls.length,0);
assert.equal(document.querySelector("#company-contact2").value,"Zweiter Kontakt");
await eye.onclick();assert.equal(password.type,"text");assert.equal(password.value,"synthetic");assert.equal(calls.length,1);
eye.onclick();assert.equal(password.type,"password");
await submit();assert.equal(edits[0].id,"other-member-company");assert.equal(edits[0].values.email2,"a@example.invalid");assert.equal(calls.length,1);assert.equal(password.value,"");
editor.open();document.querySelector("#company-name").value="Firma neu";password.value="new-secret";password.dispatchEvent(new window.Event("input"));
await submit();assert.equal(edits[1].values.owner_id,"member");assert.equal(calls[1][1].p_company,"new");assert.equal(secret,"new-secret");
editor.open({id:"new",name:"Firma neu"});document.querySelector("#company-secret-clear").onclick();await submit();assert.equal(secret,"");
assert.deepEqual(failed,[]);assert.equal(refreshed,3);
assert.equal(showsEntryAction("companies"),false);assert.equal(showsEntryAction("tasks"),true);assert.equal(showsEntryAction("notes"),true);
const host=document.createElement("div");host.innerHTML=companyContactsMarkup({contact:"<img src=x>",contact2:"Zweiter",phone2:"+43 123",email2:"test@example.invalid"})+companyEditButton({id:"id",name:'Firma "A"'});
assert.equal(host.querySelectorAll("img").length,0);assert.equal(host.querySelector("a[href='tel:+43123']").textContent,"+43 123");
assert.equal(host.querySelector("button").dataset.companyEdit,"id");assert.ok(host.querySelector("button svg"));
console.log("Company editor: shared edit and create flows, second contact, password reveal/save/clear, escaped card, pencil and header visibility passed");
