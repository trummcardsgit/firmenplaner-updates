import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {chromium} from "playwright";
import {JSDOM} from "jsdom";
import {battlePassMarkup} from "../public/battlepass.js";
import {applyPalette,presets} from "../public/season-palette.js";
const markup=battlePassMarkup({available:true,active:true,name:"Season",season_id:1,level:0,level_count:30,xp:0,xp_per_level:1000,rewards:[],challenges:[]},true,"Test",true);
const sourceHtml=readFileSync(new URL("../public/index.html",import.meta.url),"utf8");
const sheets=[...sourceHtml.matchAll(/<link rel="stylesheet" href="\.\/([^"]+\.css)"/g)].map(m=>readFileSync(new URL("../public/"+m[1],import.meta.url),"utf8"));
const browser=await chromium.launch();
const rgb=h=>"rgb("+[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)).join(", ")+")";
try{
 for(const width of [1280,375]){
  const page=await browser.newPage({viewport:{width,height:800}});
  try{
   await page.setContent('<html><body class="vice-city-theme"><main id="fixture">'+markup+'</main></body></html>');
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
   await page.evaluate(()=>{window.inventoryClicks=0;document.addEventListener("click",e=>{if(e.target.closest("[data-open-inventory]"))window.inventoryClicks++})});
   await buttons.first().click();await buttons.last().click();
   assert.equal(await page.evaluate(()=>window.inventoryClicks),2,"Both actions keep the existing delegated navigation hook");
   await page.emulateMedia({reducedMotion:"reduce"});assert.equal(await buttons.first().evaluate(el=>getComputedStyle(el).transitionDuration),"0s");
  }finally{await page.close();}
 }
}finally{await browser.close();}
console.log("Inventory action: active season accent, secondary highlight, contrast colour, both entry points, mobile width and reduced motion passed");
