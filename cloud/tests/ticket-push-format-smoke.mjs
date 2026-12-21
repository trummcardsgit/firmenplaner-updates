import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
import vm from "node:vm";
import {dispatchRewardPush} from "../backend/reward-push.js";
import {formatTicketPush,loadTicketPush,loadLinkedTicketPush,ticketPushPriorities} from "../backend/ticket-push-payload.js";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const appUrl="https://trummcardsgit.github.io/rhtflow-test/";
const priorities=["low","normal","high","urgent"];
for(const priority of priorities){
 const payload=formatTicketPush({id:3,title:"Netzwerkdrucker funktioniert nicht",priority},"LGH Hippach",appUrl,"test");
 assert.equal(payload.title,"LGH Hippach");assert.equal(payload.body,"Netzwerkdrucker funktioniert nicht\nPriorität: "+ticketPushPriorities[priority]);assert.equal(payload.url,appUrl+"?ticket=3");
 assert.doesNotMatch(payload.title+" "+payload.body,/#3/);
}
assert.throws(()=>formatTicketPush({id:3,title:"X",priority:"unknown"},"Firma",appUrl,"test"));
const tickets=priorities.map((priority,i)=>({id:i+1,company_id:"company",title:"Ticket "+priority,priority}));
const eventKinds=["created","accepted","declined","closed","comment","reassigned","five_day_reminder","recurring"];
const notifications=eventKinds.map((kind,i)=>({id:100+i,ticket_id:i%4+1,recipient_id:"active",message:"Legacy "+kind+" #"+(i%4+1)}));
notifications.push({id:200,ticket_id:4,recipient_id:"inactive",message:"Do not send"});
const tasks=[{entry_id:"linked-task",owner_id:"active",title:"Ticket #2 – Legacy",due_at:"2026-12-03T08:00:00Z"},{entry_id:"ordinary-task",owner_id:"active",title:"Normale Aufgabe",due_at:"2026-12-03T08:00:00Z"}];
const fixture={tp_push_config:[{only_row:true,vapid_jwk:{},cron_token:"fake-test-token"}],tp_members:[{user_id:"active",active:true},{user_id:"inactive",active:false}],tp_tickets:tickets,tp_companies:[{id:"company",name:"LGH Hippach"}],tp_ticket_task_links:[{entry_id:"linked-task",owner_id:"active",ticket_id:2}],tp_push_subscriptions:[{id:"sub",owner_id:"active",endpoint:"https://fcm.googleapis.com/fcm/send/mock",p256dh:"fake",auth_secret:"fake"}]};
let sent=[],delivered=[],queries=[];
const admin={
 from(table){let filters={},update;const rows=()=> (fixture[table]||[]).filter(row=>Object.entries(filters).every(([k,v])=>String(row[k])===String(v)));
  return {select(){return this},eq(k,v){filters[k]=v;return this},order(){return this},update(v){update=v;return this},
   async maybeSingle(){queries.push(table);return {data:rows()[0]||null}},
   async limit(n){return {data:rows().slice(0,n)}},
   then(resolve,reject){if(update&&table==="tp_ticket_notifications")delivered.push(filters.id);return Promise.resolve({data:null,error:null}).then(resolve,reject)}
  };
 },async rpc(name){if(name==="tp_claim_due_reminders")return {data:tasks};if(name==="tp_ticket_remind")return {data:1};if(name==="tp_ticket_claim_notifications")return {data:notifications};throw Error("Unexpected RPC "+name);}
};
for(const file of ["../backend/tp-background-push.ts","../backend/tp-background-push-mfa.ts"]){
 sent=[];delivered=[];queries=[];let handler;
 const source=read(file).replaceAll("__APP_PATH__","rhtflow-test").replace("https://trummcardsgit.github.io/firmenplaner-updates/","https://trummcardsgit.github.io/rhtflow-test/").replace(/^import .*;\n/gm,"");
 const webpush={importVapidKeys:async()=>({}),ApplicationServer:{new:async()=>({subscribe:()=>({pushTextMessage:async payload=>sent.push(JSON.parse(payload))})})},PushMessageError:class extends Error{}};
 const context={dispatchRewardPush,createClient:()=>admin,webpush,loadTicketPush,loadLinkedTicketPush,Deno:{serve:fn=>{handler=fn},env:{get:()=>"fake"}},Response,Request,URL,Date,String,console:{error(){}}};
 vm.runInNewContext(stripTypeScriptTypes(source),context);
 const request=token=>new Request("https://test.invalid/functions/v1/tp-background-push",{method:"POST",headers:{"x-tp-cron":token,"Content-Type":"application/json"},body:JSON.stringify({action:"dispatch"})});
 const denied=await handler(request("wrong"));assert.equal(denied.status,401);assert.equal(sent.length,0);
 const result=await handler(request("fake-test-token"));assert.equal(result.status,200,JSON.stringify(await result.clone().json()));
 const ticketMessages=sent.filter(p=>p.type==="ticket");
 assert.equal(ticketMessages.length,eventKinds.length+1);assert.equal(sent.length,eventKinds.length+2);
 assert.equal(delivered.length,notifications.length);
 for(const p of ticketMessages){
  assert.equal(p.title,p.ticket.company);assert.equal(p.body,p.ticket.title+"\nPriorität: "+ticketPushPriorities[p.ticket.priority]);
  assert.equal(p.url,appUrl+"?ticket="+p.ticket.id);assert.doesNotMatch(p.title+" "+p.body,/Legacy|#\d+/);
 }
 const ordinary=sent.find(p=>p.tag==="tp-task-ordinary-task");assert.equal(ordinary.body,"Normale Aufgabe");assert.equal(ordinary.url,appUrl+"?task=ordinary-task");
 assert.equal(sent.find(p=>p.tag==="tp-ticket-reminder-linked-task").ticket.id,"2");
}
// Execute the real service worker handlers with an isolated scope and mocked OS API.
for(const scope of ["/rhtflow-test/","/firmenplaner-updates/"]){
 const origin="https://trummcardsgit.github.io",base=origin+scope,other=origin+(scope==="/rhtflow-test/"?"/firmenplaner-updates/":"/rhtflow-test/"),listeners={},shown=[],opened=[],navigated=[],focused=[],messaged=[];
 let navigationFails=false;
 const ownClient={url:base,postMessage(data){messaged.push(data.type);},async navigate(url){navigated.push(url);if(navigationFails)throw Error("navigation failed");return {focus:async()=>focused.push(url)}},async focus(){focused.push(base)}};
 const otherClient={url:other,async navigate(){throw Error("Cross-environment navigation")},async focus(){throw Error("Cross-environment focus")}};
 vm.runInNewContext(read("../public/sw.js"),{URL,Date,String,self:{registration:{scope:base,showNotification:async(title,options)=>shown.push({title,...options})},addEventListener:(n,fn)=>listeners[n]=fn},clients:{matchAll:async()=>[otherClient,ownClient],openWindow:async url=>opened.push(url)}});
 const call=async(name,data)=>{let promise;listeners[name]({...data,waitUntil:p=>promise=p});await promise;};
 for(const priority of priorities){
  const payload=formatTicketPush({id:3,title:"Netzwerkdrucker funktioniert nicht",priority},"LGH Hippach",base,"tp-ticket-event-1");
  await call("push",{data:{json:()=>({...payload,title:"Legacy #3",body:"Legacy #3",url:other+"?ticket=999"})}});
  const n=shown.at(-1);assert.equal(n.title,"LGH Hippach");assert.equal(n.body,"Netzwerkdrucker funktioniert nicht\nPriorität: "+ticketPushPriorities[priority]);assert.equal(n.data.url,base+"?ticket=3");assert.doesNotMatch(n.title+" "+n.body,/#3/);
  await call("notificationclick",{notification:{close(){},data:n.data}});assert.equal(navigated.at(-1),base+"?ticket=3");assert.equal(focused.at(-1),base+"?ticket=3");
 }
 const navBefore=navigated.length;
 await call("push",{data:{json:()=>({type:"bp-reward",title:"Secret",body:"Private",url:other,tag:"rhtflow-bp-reward-demo"})}});
 const reward=shown.at(-1);assert.equal(reward.title,"RHTFLOW");assert.equal(reward.body,"Eine Überraschung wartet auf dich!");
 assert.equal(reward.data.url,base);
 await call("notificationclick",{notification:{close(){},data:reward.data}});
 assert.equal(messaged.at(-1),"rhtflow-bp-reward-open");
 assert.equal(navigated.length,navBefore);
 navigationFails=true;await call("notificationclick",{notification:{close(){},data:{url:base+"?ticket=3"}}});assert.equal(opened.at(-1),base+"?ticket=3");
 await call("push",{data:{json:()=>({title:"RHTFLOW: Ticket",body:"Ticket #3",tag:"tp-ticket-event-3",url:base+"?ticket=3"})}});assert.doesNotMatch(shown.at(-1).title+" "+shown.at(-1).body,/#3/);assert.equal(shown.at(-1).data.url,base+"?ticket=3");
 await call("push",{data:{json:()=>({title:"Erinnerung",body:"Normale Aufgabe",url:base+"?task=abc"})}});assert.equal(shown.at(-1).body,"Normale Aufgabe");
}
console.log("Ticket push dispatch and service worker: all priorities, all ticket events, linked reminders, inactive recipient exclusion, cron authentication, no legacy #ID, exact TEST/PROD scope and navigation fallback passed");
