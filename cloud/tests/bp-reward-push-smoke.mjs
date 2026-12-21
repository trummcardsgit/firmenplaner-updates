import assert from "node:assert/strict";
import {dispatchRewardPush} from "../backend/reward-push.js";
const testDb="https://ilmwoapvcluoravpsrjv.supabase.co",testApp="https://trummcardsgit.github.io/firmenplaner-updates/";
const gifts=[{id:"001",recipient_id:"member-a",xp:30,message:"private A"},{id:"002",recipient_id:"member-b",icon:"private B"}];
const calls=[], push=[], errs=[];
const admin={async rpc(fn,args){calls.push([fn,args]);return {data:gifts.splice(0,10)};}};
const send=async(_,a,recipient,payload)=>{assert.equal(a,admin);push.push([recipient,payload]);if(recipient==="member-a")throw Error("private");return {sent:1,failed:0};};
const logger={error:line=>errs.push(line)};
const dispatch=(url,app)=>dispatchRewardPush(url,app,admin,{},send,logger);
assert.deepEqual(await dispatch("https://prod.invalid",testApp),{claimed:0,delivered:0,failed:0});
assert.deepEqual(await dispatch(testDb,"https://wrong.invalid"),{claimed:0,delivered:0,failed:0});
assert.deepEqual(await dispatch(testDb,testApp),{claimed:2,delivered:1,failed:1});
assert.deepEqual(await dispatch(testDb,testApp),{claimed:0,delivered:0,failed:0});
assert.deepEqual(push.map(([r,p])=>[r,p]),[
 ["member-a",{type:"bp-reward",title:"RHTFLOW",body:"Eine Überraschung wartet auf dich!",url:testApp,tag:"rhtflow-bp-reward-001"}],
 ["member-b",{type:"bp-reward",title:"RHTFLOW",body:"Eine Überraschung wartet auf dich!",url:testApp,tag:"rhtflow-bp-reward-002"}]]);
assert.deepEqual(calls.map(c=>c[0]),["tp_claim_bp_xp_reward_push","tp_claim_bp_xp_reward_push"]);
assert.equal(errs[0],"Battle Pass reward push delivery failed");
console.log("Reward pushes: user isolation, generic body, graceful partial failure, production-only guard, no repeats");
