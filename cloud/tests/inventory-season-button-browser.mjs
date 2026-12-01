import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {chromium} from "playwright";
import {JSDOM} from "jsdom";
import {battlePassMarkup} from "../public/battlepass.js";
import {applyPalette,presets} from "../public/season-palette.js";
import {applySeasonDesign} from "../public/season-design.js";
const markup=battlePassMarkup({available:true,active:true,name:"Season",season_id:1,level:0,level_count:30,xp:0,xp_per_level:1000,rewards:[],challenges:[]},true,"Test",true);
const sourceHtml=readFileSync(new URL("../public/index.html",import.meta.url),"utf8");
const sheets=[...sourceHtml.matchAll(/<link rel="stylesheet" href="\.\/([^"]+\.css)"/g)].map(m=>readFileSync(new URL("../public/"+m[1],import.meta.url),"utf8"));
const browser=await chromium.launch();
const icon1="data:image/webp;base64,UklGRjgAAABXRUJQVlA4ICwAAABwAQCdASoEAAEAAUAmJaACdAGIQAD+8JCi6T9T/Rf/UGf/6gz//UGfp4AAAA==";
const icon2="data:image/webp;base64,UklGRsQAAABXRUJQVlA4WAoAAAACAAAAAwAAAwAAQU5JTQYAAAAAAAAAAABBTk1GSgAAAAAAAAAAAAMAAAMAAJYAAAJWUDggMgAAADABAJ0BKgQABAABQCYloAADcAD+8ut///mwP/bz/wR6Af//0uD//pcH//S4P/SkAAAAQU5NRkYAAAAAAAAAAAADAAADAACWAAAAVlA4IC4AAAA0AQCdASoEAAQAAAAmJaAAA3AA/vtV4///S4P/+lwf/9Lg/9Lg//rV5Vesq6AA";
const themeDoc=new JSDOM(sourceHtml).window.document;
const menuButtons=[...themeDoc.querySelectorAll('[data-view="inventory"]')];
assert.equal(menuButtons.length,2);
assert.ok(menuButtons.every(b=>b.querySelector("img").getAttribute("src")==="./icons/hd-inventory.avif"));
const fixtureBase="https://rhtflow-fixture.invalid/";
const originalIcon=new URL("./icons/hd-inventory.avif",fixtureBase).href;
const rgb=h=>"rgb("+[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)).join(", ")+")";
try{
 for(const width of [1280,375]){
  const page=await browser.newPage({viewport:{width,height:800}});
  try{
   await page.route(fixtureBase+"**",route=>route.request().url()===originalIcon?route.fulfill({contentType:"image/avif",body:readFileSync(new URL("../public/icons/hd-inventory.avif",import.meta.url))}):route.abort());
   await page.setContent('<html><head><base href="'+fixtureBase+'"></head><body class="vice-city-theme"><main id="fixture">'+markup+'</main></body></html>');
   for(const css of sheets)await page.addStyleTag({content:css});
   await page.locator('[data-bp-section="collection"] summary').click();
   const buttons=page.getByRole("button",{name:"Inventar öffnen",exact:true});
   assert.equal(await buttons.count(),2);
   for(const palette of [null,presets.neon,presets.winter,{accent:"#ff831e",secondary:"#f6c37c",surface:"#151210",background:"#080707"},presets.light]){
    const doc=new JSDOM("<html></html>").window.document;
    const p=applyPalette(doc.documentElement,palette);
    await page.evaluate(({style,active})=>{document.documentElement.style.cssText=style;document.documentElement.classList.toggle("tp-season-active",active)}, {style:doc.documentElement.style.cssText,active:!!palette});
    for(const button of await buttons.all()){
     assert.ok(await button.isVisible());
     const colors=await button.evaluate(el=>{const s=getComputedStyle(el),b=el.getBoundingClientRect(),hero=el.closest(".tp-bp").getBoundingClientRect();return {background:s.backgroundColor,color:s.color,border:s.borderTopColor,height:b.height,left:b.left,right:b.right,containerLeft:hero.left,containerRight:hero.right}});
     assert.equal(colors.background,rgb(p?.accent||"#ff6bb6"));
     assert.equal(colors.border,rgb(p?.accent||"#ff6bb6"));
     assert.equal(colors.color,rgb(p?.buttonText||"#101018"));
     assert.ok(colors.height>=44);
     assert.ok(colors.left>=colors.containerLeft-1&&colors.right<=colors.containerRight+1,"Button stays inside Battle Pass");
    }
   }
   // Real season design application: change, remove and reset the menu artwork.
   // The buttons already in the DOM and newly inserted buttons must inherit it.
   for(const design of [null,{name:"Winter",palette:presets.winter,assets:{inventory:icon1}},{name:"Updated",palette:presets.neon,assets:{inventory:icon2}},{name:"Invalid",palette:presets.winter,assets:{inventory:"javascript:alert(1)"}},{name:"No icon",palette:presets.light,assets:{}},null]){
    applySeasonDesign(themeDoc,design,"dashboard");
    const actualSources=menuButtons.map(b=>(b.querySelector(".tp-season-nav-icon")||b.querySelector("img")).getAttribute("src"));
    assert.equal(actualSources[0],actualSources[1],"Desktop and mobile menu use the same artwork");
    const menuSource=new URL(actualSources[0],fixtureBase).href;
    await page.evaluate(({style,active})=>{document.documentElement.style.cssText=style;document.documentElement.classList.toggle("tp-season-active",active)}, {style:themeDoc.documentElement.style.cssText,active:!!design});
    const checkIcons=async()=>{
     const icons=page.locator(".tp-bp-inventory-icon");
     assert.equal(await icons.count(),2);
     for(const icon of await icons.all()){
      const data=await icon.evaluate(el=>({image:getComputedStyle(el).backgroundImage,size:getComputedStyle(el).backgroundSize,rect:el.getBoundingClientRect().width}));
      assert.equal(data.image,'url("'+menuSource+'")',"Button artwork matches the active menu icon");
      assert.equal(data.size,"contain");assert.ok(data.rect>=38);
     }
    };
    await checkIcons();
    await page.evaluate(html=>{document.getElementById("fixture").innerHTML=html;document.querySelector('[data-bp-section="collection"]').open=true},markup);
    await checkIcons();
   }
   await page.evaluate(()=>{window.inventoryClicks=0;document.addEventListener("click",e=>{if(e.target.closest("[data-open-inventory]"))window.inventoryClicks++})});
   await buttons.first().click();await buttons.last().click();
   assert.equal(await page.evaluate(()=>window.inventoryClicks),2,"Both actions keep the existing delegated navigation hook");
   await page.emulateMedia({reducedMotion:"reduce"});assert.equal(await buttons.first().evaluate(el=>getComputedStyle(el).transitionDuration),"0s");
  }finally{await page.close();}
 }
}finally{await browser.close();}
console.log("Inventory action: active season accent, secondary highlight, contrast colour, both entry points, mobile width, live menu icon changes, fallback, re-render and reduced motion passed");
