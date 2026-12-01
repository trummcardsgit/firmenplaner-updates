import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFileSync} from "node:fs";
import {resolve,extname,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";
const root=fileURLToPath(new URL(process.env.RHTFLOW_TEST_BUILD==="1"?"../staging-preview/":"../public/",import.meta.url));
const production=process.env.RHTFLOW_PRODUCTION_BUILD==="1";
const release=process.env.RHTFLOW_TEST_BUILD==="1"||production?JSON.parse(readFileSync(resolve(root,"release.json"),"utf8")):null;
const prefix=release?"rht-v"+release.version.replaceAll(".","")+"-":"";
const index=readFileSync(resolve(root,"index.html"),"utf8");
const styles=[...index.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(m=>m[1]);
assert.equal(styles.at(-1),"./"+prefix+"avatar-frames.css");
if(release){
 assert.ok(index.includes((production?"RHTFLOW ":"RHTFLOW TEST ")+release.version));
 assert.ok(index.includes('src="./'+release.entry+'"'));
 const worker=readFileSync(resolve(root,"sw.js"),"utf8");
 const app=readFileSync(resolve(root,release.entry),"utf8");
 assert.ok(worker.includes("./"+release.frameCss));
 assert.ok(app.includes("./"+prefix+"bp-inventory.js"));
}
const b64="UklGRsQAAABXRUJQVlA4WAoAAAACAAAAAwAAAwAAQU5JTQYAAAAAAAAAAABBTk1GSgAAAAAAAAAAAAMAAAMAAJYAAAJWUDggMgAAADABAJ0BKgQABAABQCYloAADcAD+8ut///mwP/bz/wR6Af//0uD//pcH//S4P/SkAAAAQU5NRkYAAAAAAAAAAAADAAADAACWAAAAVlA4IC4AAAA0AQCdASoEAAQAAAAmJaAAA3AA/vtV4///S4P/+lwf/9Lg/9Lg//rV5Vesq6AA";
const image="data:image/webp;base64,"+b64;
const photo='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="#aaa"/></svg>');
const fixture='<html class="tp-season-active"><head>'+styles.map(s=>'<link rel="stylesheet" href="'+s+'">').join("")+'<style>html{--season-ui-accent:#ffa755;--season-ui-secondary:#ffe1a3}body{padding:24px}.test-block{margin:12px;max-width:320px} [data-member-frame="31"]{outline:2px solid orange!important;border:2px solid gold!important;box-shadow:0 0 8px orange!important}[data-member-frame="31"]::after{content:"";position:absolute;inset:-4px;border:3px solid orange;border-radius:50%}</style></head><body class="vice-city-theme"><div class="sidebar" style="display:block!important;position:static;height:auto"><div class="side-bottom"><div class="tp-user-profile tp-profile-calling-card tp-premium-card"><button id="side" data-profile-picture class="tp-profile-picture"></button><div class="tp-profile-info"><strong data-profile-name>Ein besonders langer Beispielname</strong><span class="tp-calling-title">[Ein besonders langer ausgerüsteter Titel, der niemals die Kartenhöhe verändern darf]</span><span data-profile-level>Level 1.000 · Prestige-Meister</span><span class="tp-equipped-showcase">Eine lange Trophäenbezeichnung</span></div></div></div></div><div class="test-block tp-profile-mobile" style="display:block"><div class="tp-user-profile tp-profile-calling-card tp-premium-card"><button id="mobile" data-profile-picture class="tp-profile-picture"></button><div class="tp-profile-info"><strong data-profile-name>Beispielname</strong></div></div></div><div class="test-block"><span id="member" class="tp-member-avatar"></span><span>Kollege</span></div><div class="tp-card-full-art"><div class="tp-calling-card tp-premium-card"><span id="large" class="tp-card-large-avatar tp-profile-picture"></span><div class="tp-calling-text"><strong>Beispielname</strong><span class="tp-calling-title">[Veteran]</span></div></div></div><span id="studio" class="tp-studio-avatar tp-profile-picture"></span><script type="module" src="/fixture.js"></script></body></html>';
const js='import {applyFrameArt} from "/'+prefix+'bp-inventory.js";const r={season_id:2,level:5,slot:"frame",art:'+JSON.stringify(image)+'};for(const id of ["side","mobile","member","large","studio"]){const n=document.getElementById(id);n.dataset.memberFrame="31";const img=document.createElement("img");img.src='+JSON.stringify(photo)+';n.append(img);applyFrameArt(n,{frame:r});}window.clearFrame=()=>applyFrameArt(document.getElementById("side"),{});window.ready=true;';
const types={".js":"text/javascript",".css":"text/css",".svg":"image/svg+xml",".webp":"image/webp",".png":"image/png",".avif":"image/avif",".woff2":"font/woff2"};
const server=createServer((req,res)=>{
 const url=new URL(req.url,"http://localhost");
 if(url.pathname==="/"){res.writeHead(200,{"content-type":"text/html"}).end(fixture);return;}
 if(url.pathname==="/fixture.js"){res.writeHead(200,{"content-type":"text/javascript"}).end(js);return;}
 const file=resolve(root,"."+url.pathname);
 if(!file.startsWith(root.endsWith(sep)?root:root+sep)){res.writeHead(404).end();return;}
 try{res.writeHead(200,{"content-type":types[extname(file)]||"application/octet-stream"}).end(readFileSync(file));}catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
let browser;
try{
 browser=await chromium.launch();
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const page=await browser.newPage({viewport});
  await page.goto("http://127.0.0.1:"+server.address().port);
  await page.waitForFunction(()=>window.ready);
  for(const [id,min] of [["side",31],["mobile",76],["member",38],["large",88],["studio",96]]){
   const v=await page.locator("#"+id).evaluate(n=>{
    const s=getComputedStyle(n),a=getComputedStyle(n,"::after"),photo=n.querySelector(".tp-avatar-photo"),frame=n.querySelector(".tp-avatar-frame-art"),f=getComputedStyle(frame);
    return {width:n.getBoundingClientRect().width,border:s.borderTopWidth,outline:s.outlineStyle,shadow:s.boxShadow,background:s.backgroundColor,art:frame.getAttribute("src"),mask:f.maskImage,photo:photo.getBoundingClientRect().width,frameWidth:frame.getBoundingClientRect().width,legacy:n.hasAttribute("data-member-frame"),pseudo:a.content,frameBorder:f.borderTopWidth,frameRadius:f.borderRadius};
   });
   assert.equal(v.border,"0px",id+" no border");assert.equal(v.outline,"none");assert.equal(v.shadow,"none");
   assert.equal(v.background,"rgba(0, 0, 0, 0)");
   assert.equal(v.art,"data:image/webp;base64,"+b64,id+" exact original animation");
   assert.equal(v.mask,"none");assert.equal(v.legacy,false);assert.equal(v.pseudo,"none");assert.equal(v.frameBorder,"0px");assert.equal(v.frameRadius,"0px");
   assert.ok(v.width>=min-.1,id+" adequate frame area "+v.width);
   assert.ok(Math.abs(v.photo-v.width*(id==="side"?1:.70))<1,id+" centered photo size");
   assert.ok(Math.abs(v.frameWidth-(id==="side"?44:v.width))<1,id+" artwork uses the intended area");
  }
  const measure=()=>page.locator("#side").evaluate(n=>{
   const card=n.closest(".tp-profile-calling-card"),c=getComputedStyle(card),bounds=card.getBoundingClientRect(),photo=n.getBoundingClientRect(),frame=n.querySelector(".tp-avatar-frame-art")?.getBoundingClientRect()||photo;
   const info=card.querySelector(".tp-profile-info"),name=info.querySelector("[data-profile-name]"),level=info.querySelector("[data-profile-level]");
   return {height:bounds.height,width:bounds.width,minHeight:c.minHeight,padding:c.paddingTop,avatarWidth:photo.width,frameWidth:frame.width,frameHeight:frame.height,titleHidden:getComputedStyle(info.querySelector(".tp-calling-title")).display==="none",nameWrap:getComputedStyle(name).whiteSpace,levelWrap:getComputedStyle(level).whiteSpace,infoWidth:info.getBoundingClientRect().width,infoHeight:info.getBoundingClientRect().height,overflow:card.scrollWidth>card.clientWidth+1,contained:frame.left>=bounds.left&&frame.right<=bounds.right&&frame.top>=bounds.top&&frame.bottom<=bounds.bottom};
  });
  for(const winter of [false,true]){
   await page.locator("#side").evaluate((n,w)=>n.closest(".tp-profile-calling-card").classList.toggle("tp-winter-card",w),winter);
   const compact=await measure();
   assert.equal(compact.height,65,"exact original card height with long name/title and trophy");
   assert.equal(compact.minHeight,"65px");assert.equal(compact.padding,"8px");
   assert.equal(compact.avatarWidth,31);assert.equal(compact.frameWidth,44);assert.equal(compact.frameHeight,44);
   assert.equal(compact.titleHidden,true);assert.equal(compact.nameWrap,"nowrap");assert.equal(compact.levelWrap,"nowrap");
   assert.ok(compact.infoWidth>55,"winter theme must not shrink name column a second time");
   assert.ok(compact.infoHeight<=49,"profile info must fit inside original card");
   assert.equal(compact.overflow,false);assert.equal(compact.contained,true);
  }
  assert.equal(await page.locator(".tp-card-full-art .tp-calling-title").evaluate(n=>getComputedStyle(n).display!=="none"),true,"full-size title remains visible");
  const equipped=await measure();
  await page.evaluate(()=>window.clearFrame());
  assert.equal(await page.locator("#side .tp-avatar-frame-art").count(),0);
  const original=await measure();
  assert.equal(equipped.width,original.width,"frame must not widen card");
  assert.equal(equipped.height,original.height,"frame must not enlarge card");
  await page.close();
 }
 console.log("Chromium desktop and mobile: original artwork only, no border/outline/shadow even with old theme, original compact sidebar card size (65px), original photo size, long titles hidden only in sidebar, winter layout, unchanged mobile and full-size card, and equip removal passed");
}finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
