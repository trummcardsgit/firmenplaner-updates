import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {JSDOM} from "jsdom";
import {showsEntryAction} from "../public/company-editor.js";
const read=name=>readFileSync(new URL("../public/"+name,import.meta.url),"utf8");
const doc=new JSDOM(read("index.html")).window.document;
const button=doc.getElementById("new-entry");
assert.equal(button.style.display,"none","The button must not appear on the initial overview");
const statement=read("app.js").match(/\$\("new-entry"\)\.style\.display=[^;]+;/)?.[0];
assert.ok(statement,"New-entry visibility must be controlled by the active view");
const state={view:"dashboard"};
const context=vm.createContext({$:id=>doc.getElementById(id),state,showsEntryAction});
for(const [view,display] of [["dashboard","none"],["tasks","block"],["notes","block"],["dashboard","none"],["tickets","none"],["companies","none"],["settings","none"],["notes","block"],["dashboard","none"]]){
 state.view=view;vm.runInContext(statement,context);
 assert.equal(button.style.display,display,"Incorrect new-entry button visibility in "+view);
}
console.log("Overview: no new-entry button on initial render or after navigation; tasks, notes and other existing behavior preserved");
