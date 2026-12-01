import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {JSDOM} from "jsdom";
import {winterRewards} from "../public/bp-season-template.js";
import {artSource,rewardArtwork,isWinterCallingCard} from "../public/bp-art.js";
import {callingCardMarkup} from "../public/bp-inventory.js";
const cards=winterRewards.filter(r=>r.kind==="Visitenkarte");
assert.deepEqual(cards.map(r=>r.level),[3,11,21,30]);
for(const r of cards){
 const card={...r,season_id:2,slot:"banner"};
 const src=artSource(card);assert.equal(isWinterCallingCard(src),true);
 const xml=readFileSync(new URL("../public/"+src.slice(2),import.meta.url),"utf8");
 const d=new JSDOM(xml,{contentType:"image/svg+xml"}).window.document;
 assert.equal(d.documentElement.getAttribute("viewBox"),"0 0 1200 300");
 assert.equal(d.querySelector("title").textContent,r.name);
 assert.match(d.querySelector("style").textContent,/@keyframes/);
 assert.match(d.querySelector("style").textContent,/prefers-reduced-motion/);
 assert.equal(d.querySelectorAll("script,foreignObject,[onload],image").length,0);
 assert.ok(d.querySelector(".flake"));
 const p=new JSDOM(callingCardMarkup("Test",{banner:card})).window.document;
 assert.ok(p.querySelector(".tp-winter-card").style.getPropertyValue("--card-art").includes(src));
 const a=new JSDOM(rewardArtwork(card)).window.document.querySelector("img");
 assert.equal(a.getAttribute("src"),src);assert.ok(a.classList.contains("tp-winter-art"));assert.equal(a.width,1200);assert.equal(a.height,300);
}
assert.equal(isWinterCallingCard("./icons/bp-winter-5.svg"),false);
const css=readFileSync(new URL("../public/game-progression.css",import.meta.url),"utf8");
assert.match(css,/background-image:var\(--card-art\)/);
console.log("Winter Royale: four valid animated SVGs, reduced motion, admin preview and calling card integration passed");
