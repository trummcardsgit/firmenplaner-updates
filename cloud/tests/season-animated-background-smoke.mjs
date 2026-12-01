import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
import {preserveAnimatedSeasonBackground,seasonBackgroundInfo,isUnsupportedAnimatedBackground,convertSeasonImage,cleanDesign,applySeasonDesign,seasonAdminMarkup} from "../public/season-design.js";
const b64="UklGRsQAAABXRUJQVlA4WAoAAAACAAAAAwAAAwAAQU5JTQYAAAAAAAAAAABBTk1GSgAAAAAAAAAAAAMAAAMAAJYAAAJWUDggMgAAADABAJ0BKgQABAABQCYloAADcAD+8ut///mwP/bz/wR6Af//0uD//pcH//S4P/SkAAAAQU5NRkYAAAAAAAAAAAADAAADAACWAAAAVlA4IC4AAAA0AQCdASoEAAQAAAAmJaAAA3AA/vtV4///S4P/+lwf/9Lg/9Lg//rV5Vesq6AA";
const bytes=Uint8Array.from(Buffer.from(b64,"base64")),uri="data:image/webp;base64,"+b64;
const file=(b=bytes,type="image/webp")=>({name:"background.webp",type,size:b.length,arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)});
for(const key of ["background","battlepass"]){
 assert.equal(await preserveAnimatedSeasonBackground(file(),key),uri);
 assert.deepEqual(seasonBackgroundInfo(uri),{animated:true,frames:2,duration:300,loop:0,width:4,height:4,bytes:bytes.length});
 await assert.rejects(preserveAnimatedSeasonBackground(file(bytes.slice(0,-1)),key),/WebP/);
 const large=new Uint8Array(190002);large.set(bytes);const v=new DataView(large.buffer);v.setUint32(4,large.length-8,true);
 large.set([74,85,78,75],bytes.length);v.setUint32(bytes.length+4,large.length-bytes.length-8,true);
 await assert.rejects(preserveAnimatedSeasonBackground(file(large),key),/190 KB/);
 const resolution=bytes.slice();resolution[24]=0xff;resolution[25]=0x0f;
 await assert.rejects(preserveAnimatedSeasonBackground(file(resolution),key),/1920/);
}
assert.equal(await preserveAnimatedSeasonBackground(file(),"inventory"),null);
await assert.rejects(convertSeasonImage(file(bytes,"image/gif"),"background"),/animiertes WebP/);
const png=Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,8,97,99,84,76,0,0,0,2,0,0,0,0,0,0,0,0]);
assert.equal(isUnsupportedAnimatedBackground(png,"image/png"),true);
const avif=Uint8Array.from([0,0,0,24,102,116,121,112,97,118,105,102,0,0,0,0,97,118,105,115,97,118,105,102]);
assert.equal(isUnsupportedAnimatedBackground(avif,"image/avif"),true);
await assert.rejects(convertSeasonImage(file(png,"image/png"),"battlepass"),/animiertes WebP/);
await assert.rejects(convertSeasonImage(file(avif,"image/avif"),"background"),/animiertes WebP/);
const assets={background:uri,battlepass:uri};
const design={name:"Animated",starts:"2026-12-01",ends:"2027-01-01",published:false,palette:{},assets};
assert.deepEqual(cleanDesign(design).assets,assets);
const doc=new JSDOM('<body class="vice-city-theme"></body>').window.document;
applySeasonDesign(doc,design,"dashboard");
for(const k of Object.keys(assets))assert.equal(doc.documentElement.style.getPropertyValue("--season-art-"+k),'url("'+uri+'")');
applySeasonDesign(doc,null,"dashboard");assert.equal(doc.documentElement.style.getPropertyValue("--season-art-background"),"");assert.equal(doc.documentElement.style.getPropertyValue("--season-art-battlepass"),"");
const editor=new JSDOM(seasonAdminMarkup([],design)).window.document;
for(const key of Object.keys(assets)){
 const field=editor.querySelector('[data-season-file="'+key+'"]').parentElement;
 assert.match(field.textContent,/Animation erhalten/);assert.match(field.textContent,/2 Einzelbilder/);
 assert.equal(field.querySelector("img").getAttribute("src"),uri);
}
console.log("Animated season backgrounds: exact original bytes, dimensions, timing, loops, size and format guards, safe persistence, editor indicators and active asset variables passed");
