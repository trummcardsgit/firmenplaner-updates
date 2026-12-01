import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
import {artSource,rewardArtwork,isWinterCallingCard,isAnimatedWebp,preserveAnimatedBanner} from "../public/bp-art.js";
import {callingCardMarkup,applyEquipment} from "../public/bp-inventory.js";
const b64="UklGRsQAAABXRUJQVlA4WAoAAAACAAAAAwAAAwAAQU5JTQYAAAAAAAAAAABBTk1GSgAAAAAAAAAAAAMAAAMAAJYAAAJWUDggMgAAADABAJ0BKgQABAABQCYloAADcAD+8ut///mwP/bz/wR6Af//0uD//pcH//S4P/SkAAAAQU5NRkYAAAAAAAAAAAADAAADAACWAAAAVlA4IC4AAAA0AQCdASoEAAQAAAAmJaAAA3AA/vtV4///S4P/+lwf/9Lg/9Lg//rV5Vesq6AA";
const bytes=Uint8Array.from(Buffer.from(b64,"base64")),src="data:image/webp;base64,"+b64;
assert.equal(isAnimatedWebp(bytes),true);assert.equal(isAnimatedWebp(bytes.slice(0,20)),false);
const file={type:"image/webp",name:"test.webp",size:bytes.length,arrayBuffer:async()=>bytes.buffer};
assert.equal(await preserveAnimatedBanner(file,"Visitenkarte"),src);assert.equal(await preserveAnimatedBanner(file,"Trophäe"),null);
for(const level of [3,11,21,30]){
 const r={season_id:2,level,name:"Winter Test",kind:"Visitenkarte",slot:"banner",equipped:true,art:src};
 assert.equal(artSource(r),src);assert.equal(isWinterCallingCard(src,r),true);
 const preview=new JSDOM(rewardArtwork(r)).window.document.querySelector("img");
 assert.equal(preview.getAttribute("src"),src);assert.ok(preview.classList.contains("tp-winter-art"));
 const doc=new JSDOM(callingCardMarkup("Test",{banner:r})).window.document;
 assert.ok(doc.querySelector(".tp-winter-card").style.getPropertyValue("--card-art").includes(src));
 const profile=new JSDOM('<div class="tp-user-profile"><div class="tp-profile-info"><strong data-profile-name>Test</strong></div></div>').window.document;
 applyEquipment(profile,[r]);assert.ok(profile.querySelector(".tp-user-profile").classList.contains("tp-winter-card"));assert.ok(profile.querySelector(".tp-user-profile").style.getPropertyValue("--card-art").includes(src));
 applyEquipment(profile,[]);assert.ok(!profile.querySelector(".tp-user-profile").classList.contains("tp-winter-card"));
}
assert.equal(isWinterCallingCard(src,{kind:"Trophäe"}),false);
console.log("Animated WebP: original bytes preserved, 4:1 reward preview, equipment, removal and profile integration passed");
