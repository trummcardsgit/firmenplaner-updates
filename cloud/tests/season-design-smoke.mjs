import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
import {readFileSync} from "node:fs";
import {cleanDesign,applySeasonDesign,seasonAdminMarkup,assetLabels,createSeasonAdmin,encodeSeasonImage} from "../public/season-design.js";
const src="data:image/webp;base64,UklGRjgAAABXRUJQVlA4ICwAAABwAQCdASoEAAEAAUAmJaACdAGIQAD+8JCi6T9T/Rf/UGf/6gz//UGfp4AAAA==";
const design={name:"<winter>",palette:{accent:"#123456",background:"#151525",bad:"url(evil)"},assets:{space:src,careercenter:src,logo:src,inventory:src,appIcon:src,background:src,battlepass:src,admin:"javascript:alert(1)"}};
assert.equal(Object.keys(assetLabels).length,22);
assert.equal(cleanDesign(design).assets.admin,undefined);
assert.equal(cleanDesign(design).palette.bad,undefined);
const doc=new JSDOM('<html><head><meta name="theme-color"><link rel="icon" href="old.png"></head><body><img class="brand" src="logo.webp"><img class="auth-logo" src="logo.webp"><nav id="nav"><button data-menu-group="space"><img src="space.svg"><span>My Space</span></button><button data-menu-group="careercenter"><img src="careercenter.svg"><span>Karrierecenter</span></button><button data-view="inventory"><span>icon</span><span>Inventar</span></button></nav><nav class="bottom-nav"><button data-menu-group="space"><img src="space.svg"><span>My Space</span></button><button data-menu-group="careercenter"><img src="careercenter.svg"><span>Karrierecenter</span></button><button data-view="inventory"><span>icon</span><span>Inventar</span></button></nav><img id="page-menu-art" src="old.avif" data-season-original="old.avif"></body></html>').window.document;
applySeasonDesign(doc,design,"inventory");assert.equal(doc.documentElement.style.getPropertyValue("--season-art-inventory"),'url("'+src+'")');assert.equal(doc.querySelector(".brand").getAttribute("src"),src);assert.equal(doc.querySelector(".auth-logo").getAttribute("src"),src);
assert.equal(doc.querySelectorAll(".tp-season-nav-icon").length,6);assert.equal(doc.getElementById("page-menu-art").getAttribute("src"),src);assert.equal(doc.documentElement.style.getPropertyValue("--season-accent"),"#123456");
for(const b of doc.querySelectorAll("[data-menu-group=space],[data-menu-group=careercenter]"))assert.equal(b.querySelector(".tp-season-nav-icon").getAttribute("src"),src);
applySeasonDesign(doc,{name:"Other",palette:{},assets:{inventory:"javascript:alert(1)"}},"inventory");assert.equal(doc.documentElement.style.getPropertyValue("--season-art-inventory"),"");assert.equal(doc.querySelectorAll("[data-view=inventory] .tp-season-nav-icon").length,0);
applySeasonDesign(doc,null,"inventory");assert.equal(doc.documentElement.style.getPropertyValue("--season-art-inventory"),"");for(const b of doc.querySelectorAll("[data-menu-group=space],[data-menu-group=careercenter]"))assert.equal(b.firstElementChild.classList.contains("tp-season-original-hidden"),false);assert.equal(doc.querySelector(".brand").getAttribute("src"),"logo.webp");assert.equal(doc.querySelectorAll(".tp-season-nav-icon").length,0);assert.equal(doc.getElementById("page-menu-art").getAttribute("src"),"old.avif");
assert.equal(doc.querySelector('link[rel="icon"]').getAttribute("href"),"old.png");
const markup=seasonAdminMarkup([{id:1,name:"<script>",starts:"2026-12-01",ends:"2027-01-01",published:true}],{name:"Winter",starts:"2026-12-01",ends:"2027-01-01",palette:{},assets:{logo:src}});
const editor=new JSDOM(markup).window.document;assert.equal(editor.querySelectorAll("[data-season-file]").length,22);assert.equal(editor.querySelectorAll("script").length,0);assert.ok(editor.querySelector("[data-season-file=space]"));assert.ok(editor.querySelector("[data-season-file=careercenter]"));assert.ok(editor.querySelector("[data-season-file=devices]"));
const app=readFileSync(new URL("../public/app.js",import.meta.url),"utf8");assert.match(app,/state.view==="admin"\?seasonAdmin.page\(\)\+adminCenter.page\(\)/);assert.match(app,/seasonAdmin.editing\(\)/);assert.match(app,/adminStatus.data\?\.user_id===loadingUser/);
console.log("Season design: all 22 asset slots, safe input, logo, navigation, header, favicon, reset and admin integration passed");

const adminDoc=new JSDOM('<section id="tp-season-admin"></section>').window.document;
const calls=[];let saved=null,changed=0;
const admin=createSeasonAdmin({document:adminDoc,db:{async rpc(fn,args){assert.equal(fn,"tp_admin_season_design");calls.push(args);if(args.p_action==="save"){saved=args.p_payload;return {data:{id:1,...saved}};}return {data:saved?[{id:1,revision:1,...saved}]:[]};}},userId:()=>"admin",isAdmin:()=>true,notice(){},fail(e){throw e},onChange:async()=>{changed++;}});
await admin.open();adminDoc.querySelector("[data-season-new]").click();
assert.equal(admin.editing(),true);
const form=adminDoc.getElementById("tp-season-form");form.elements.name.value="Winter Royale";
form.dispatchEvent(new adminDoc.defaultView.Event("submit",{bubbles:true,cancelable:true}));
await new Promise(r=>setTimeout(r,0));assert.equal(saved.name,"Winter Royale");assert.equal(saved.published,false);assert.equal(changed,1);assert.equal(admin.editing(),false);
assert.match(adminDoc.body.textContent,/Winter Royale/);

const draws=[];let attempts=0;
const fake={width:0,height:0,getContext(){return {clearRect(){},drawImage(img,x,y,w,h){draws.push([w,h]);}};},toDataURL(){attempts++;return this.width>700?"data:image/webp;base64,"+"A".repeat(240000):src;}};
assert.equal(encodeSeasonImage({width:1254,height:1254},"logo",fake),src);
assert.deepEqual(draws,[[1000,1000],[780,780],[608,608]]);
assert.equal(attempts,11);
draws.length=0;assert.equal(encodeSeasonImage({width:1600,height:400},"inventory",fake),src);assert.deepEqual(draws,[[512,128]]);
assert.throws(()=>encodeSeasonImage({width:10000,height:10000},"logo",fake),/Bildauflösung/);
assert.throws(()=>encodeSeasonImage({width:10,height:10},"logo",{...fake,toDataURL:()=>"data:image/png;base64,AAAA"}),/WebP-Export/);
assert.throws(()=>encodeSeasonImage({width:1200,height:800},"logo",{...fake,toDataURL:()=>"data:image/webp;base64,"+"A".repeat(280000)}),/reduzierter Auflösung/);
console.log("Season image import: progressively reduced resolution, aspect ratio, format and size guard passed");


import {colorKeys,resolvePalette,applyPalette,parsePalette,paletteJSON,presets,contrast} from "../public/season-palette.js";
import {renderThemePreview} from "../public/season-preview.js";
assert.equal(colorKeys.length,21);
const winter=resolvePalette(presets.winter),light=resolvePalette(presets.light);
assert.equal(Object.keys(winter).length,21);
assert.deepEqual(parsePalette(paletteJSON(winter)),winter);
assert.throws(()=>parsePalette('{"text":"url(evil)"}'));
assert.throws(()=>parsePalette('{"unknown":"#123456"}'));
assert.ok(contrast(light.text,light.surface)>=4.5);
applySeasonDesign(doc,{name:"Winter",palette:winter,assets:{}},"dashboard");
for(const k of colorKeys)assert.equal(doc.documentElement.style.getPropertyValue("--season-"+k),winter[k]);
assert.equal(doc.documentElement.style.getPropertyValue("--season-ui-accent"),winter.accent);
applySeasonDesign(doc,null,"dashboard");assert.equal(doc.documentElement.style.getPropertyValue("--season-ui-accent"),"");
assert.equal(doc.documentElement.style.getPropertyValue("--vc-gradient"),"");
adminDoc.querySelector("[data-season-new]").click();
const editorForm=adminDoc.getElementById("tp-season-form");
assert.equal(editorForm.querySelectorAll("[data-season-color]").length,21);
editorForm.querySelector("[data-season-preset=winter]").click();
adminDoc.querySelector("[data-season-preview=tickets]").click();
let stage=adminDoc.querySelector(".tp-theme-stage");
assert.equal(stage.querySelectorAll(".tp-ticket-card").length,3);
assert.equal(stage.style.getPropertyValue("--season-accent"),winter.accent);
adminDoc.querySelector("[data-season-device=mobile]").click();
assert.ok(adminDoc.querySelector(".tp-theme-mobile"));
const hexInput=adminDoc.querySelector("[data-season-hex=accent]");hexInput.value="#123456";
hexInput.dispatchEvent(new adminDoc.defaultView.Event("input",{bubbles:true}));
assert.equal(adminDoc.querySelector("[data-season-color=accent]").value,"#123456");
assert.equal(adminDoc.querySelector(".tp-theme-stage").style.getPropertyValue("--season-accent"),"#123456");
assert.equal(adminDoc.documentElement.style.getPropertyValue("--season-accent"),"");
for(const view of ["dashboard","tickets","tasks","career","inventory","settings","login"]){
 adminDoc.querySelector('[data-season-preview="'+view+'"]').click();assert.ok(adminDoc.querySelector(".tp-theme-main"));
}
adminDoc.querySelector("[data-season-export]").click();
assert.equal(parsePalette(adminDoc.querySelector("[data-season-json]").value).accent,"#123456");
adminDoc.querySelector("[data-season-json]").value=paletteJSON(light);
adminDoc.querySelector("[data-season-import]").click();
assert.equal(adminDoc.querySelector("[data-season-color=background]").value,light.background);
const finalForm=adminDoc.getElementById("tp-season-form");finalForm.elements.name.value="Palette CI";
finalForm.dispatchEvent(new adminDoc.defaultView.Event("submit",{bubbles:true,cancelable:true}));
await new Promise(r=>setTimeout(r,0));assert.equal(saved.name,"Palette CI");assert.deepEqual(saved.palette,light);
for(const file of ["styles.css","vice-city-theme.css","game-progression.css","tickets.css","admin.css"]){
 const css=readFileSync(new URL("../public/"+file,import.meta.url),"utf8");assert.match(css,/var\(--season-ui-/);
}
console.log("Season palette: 21 roles, seven previews, scoped variables, mobile, presets, HEX and safe JSON import/export passed");

const groupDoc=new JSDOM(readFileSync(new URL("../public/index.html",import.meta.url),"utf8")).window.document;
const managementDesign={name:"Winter",palette:{},assets:{settings:src,admin:src}};
applySeasonDesign(groupDoc,managementDesign,"settings");
for(const b of groupDoc.querySelectorAll('[data-menu-group="management"],[data-group-panel="management"] button'))assert.equal(b.querySelector(".tp-season-nav-icon").getAttribute("src"),src);
applySeasonDesign(groupDoc,null,"settings");
for(const b of groupDoc.querySelectorAll('[data-menu-group="management"],[data-group-panel="management"] button'))assert.equal(b.querySelector(".tp-season-nav-icon"),null);
assert.equal(Object.keys(assetLabels).length,22,"New IT device icon slot included");

assert.ok(editor.querySelector("[data-season-file=mailinbox]"),"E-Mail-Eingang has a Season image slot");
const appDoc=new JSDOM(readFileSync(new URL("../public/index.html",import.meta.url),"utf8")).window.document;
const mailButtons=[...appDoc.querySelectorAll('button[data-view="mailinbox"]')];
assert.equal(mailButtons.length,2);
assert.ok(mailButtons.every(b=>b.querySelector('img[src="./icons/hd-mailinbox.svg"]')));
appDoc.getElementById("page-menu-art").dataset.seasonOriginal="./icons/hd-mailinbox.svg";
applySeasonDesign(appDoc,{name:"Test",assets:{mailinbox:src},palette:{accent:"#123456"}},"mailinbox");
assert.ok(mailButtons.every(b=>b.querySelector(".tp-season-nav-icon")?.getAttribute("src")===src));
assert.equal(appDoc.getElementById("page-menu-art").getAttribute("src"),src);
assert.equal(appDoc.documentElement.style.getPropertyValue("--season-accent"),"#123456");
applySeasonDesign(appDoc,null,"mailinbox");
assert.ok(mailButtons.every(b=>!b.querySelector(".tp-season-nav-icon")));
assert.equal(appDoc.getElementById("page-menu-art").getAttribute("src"),"./icons/hd-mailinbox.svg");

assert.ok(editor.querySelector("[data-season-file=sla]"),"SLA has a Season image slot");
applySeasonDesign(appDoc,{name:"Test",assets:{sla:src},palette:{}},"sla");
for(const b of appDoc.querySelectorAll('[data-view="sla"]'))assert.equal(b.querySelector(".tp-season-nav-icon").getAttribute("src"),src);
assert.equal(appDoc.getElementById("page-menu-art").getAttribute("src"),src);
