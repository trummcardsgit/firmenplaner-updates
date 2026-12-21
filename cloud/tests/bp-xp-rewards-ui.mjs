import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
import {createBpXpAdmin,createBpXpDelivery} from "../public/bp-xp-rewards.js";
const js=new JSDOM('<div id="app"><div id="admin"></div></div>',{url:"https://test.invalid"});
const document=js.window.document;
globalThis.FormData=js.window.FormData;globalThis.confirm=()=>true;
const admin=document.querySelector("#admin");
const owner="admin", recipient="recipient";let uid=owner, adminRole=true, failures=0, attempt=0, reward=null, seen=false;
const calls=[];
const db={rpc:async(name,args)=>{
 calls.push({name,args});
 if(name==="tp_admin_grant_bp_xp_v2"){
  if(reward)assert.equal(reward.id,args.p_request);
  reward={id:args.p_request,xp:args.p_xp,message:args.p_message,icon:"data:image/png;base64,iVBORw0KGgoAAAABC",season_name:"Winter Royale"};
  return attempt++===0 ? {error:new Error("Verbindung unterbrochen")} : {data:reward.xp};
 }
 if(name==="tp_pending_bp_xp_rewards_v2")return {data:uid===recipient&&reward&&!seen?[reward]:[]};
 if(name==="tp_ack_bp_xp_reward"){assert.equal(args.p_reward,reward.id);seen=true;return {};}
 throw Error(name);
}};
const control=createBpXpAdmin({db,userId:()=>uid,isAdmin:()=>adminRole,getPass:()=>({active:true,season_id:3,name:"Winter Royale"}),notice:()=>{},fail:()=>failures++});
admin.innerHTML=control.markup([{user_id:recipient,display_name:"Test <script>",active:true},{user_id:"inactive",display_name:"Inaktiv",active:false},{user_id:"pending",display_name:"Ausstehend",active:true,pending_activation:true}]);
control.bind(admin);
assert.equal(admin.querySelectorAll("option").length,2);
assert.equal(admin.querySelectorAll("script").length,0);
let form=admin.querySelector("form");
form.elements.recipient.value=recipient;form.elements.xp.value=1500;form.elements.message.value="Danke!\n<img src=x onerror=alert(1)>";
adminRole=false;await form.onsubmit(new js.window.Event("submit"));
assert.equal(calls.length,0);
adminRole=true;
await form.onsubmit(new js.window.Event("submit"));
assert.equal(failures,1);
admin.innerHTML=control.markup([{user_id:recipient,display_name:"Test",active:true}]);
control.bind(admin);
form=admin.querySelector("form");
assert.equal(form.elements.xp.value,"1500");
assert.match(form.elements.message.value,/Danke!/);
await form.onsubmit(new js.window.Event("submit"));
assert.equal(calls[0].args.p_request,calls[1].args.p_request);
assert.equal(form.elements.xp.value,"");
const notifications=createBpXpDelivery({db,document,userId:()=>uid});
await notifications.start(owner);assert.equal(document.querySelector(".tp-bp-xp-reward"),null);
uid=recipient;notifications.reset();await notifications.start(uid);
let box=document.querySelector(".tp-bp-xp-reward");
assert.equal(box.querySelector("strong").textContent,"+"+new Intl.NumberFormat("de-AT").format(1500)+" XP");
assert.equal(box.querySelector("p").textContent,reward.message);
assert.equal(box.querySelector("p img"),null);
assert.equal(box.querySelector(".tp-bp-xp-reward-icon").getAttribute("src"),reward.icon);
// Closing/reopening without acknowledgement must still show the same card.
notifications.reset();await notifications.start(uid);
box=document.querySelector(".tp-bp-xp-reward");
await box.querySelector("button").onclick();
await notifications.start(uid);
assert.equal(document.querySelector(".tp-bp-xp-reward"),null);
seen=false;notifications.invalidate();await notifications.start(uid);
assert.ok(document.querySelector(".tp-bp-xp-reward"),"refresh after warm reopen");
console.log("Admin form, retry, private startup delivery, plain text message and acknowledgement verified.");
