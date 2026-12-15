import {applyCompanyColor} from "./company-color.js";
// The native select remains the source of permitted companies and the submitted value.
const selector='select#entry-company,select#task-company-filter,select#tp-project-company,select#tp-project-company-choice,select#tp-ticket-firm,select#tp21-company,select[name="company"],select[name="company_id"],select[data-device-filter="firm"]';
const normalize=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("de").trim();
export function matchingCompanies(options,query=""){
 const words=normalize(query).split(/\s+/).filter(Boolean);
 return Array.from(options).filter(o=>!o.disabled&&!o.hidden&&words.every(w=>normalize(o.text).includes(w)))
  .sort((a,b)=>a.value===b.value?0:a.value===""?-1:b.value===""?1:a.text.localeCompare(b.text,"de",{numeric:true,sensitivity:"base"}));
}
export function installCompanySearch(doc,lookupCompany=()=>undefined){
 const win=doc.defaultView,viewport=win.visualViewport,mounted=new WeakMap();let sequence=0,current=null;
 function mount(select){
  if(mounted.has(select))return mounted.get(select);
  const box=doc.createElement("span"),input=doc.createElement("input"),popup=doc.createElement("span"),list=doc.createElement("span"),feedback=doc.createElement("span");
  box.className="tp-company-search";input.type="text";input.enterKeyHint="search";input.className="tp-company-search-input";input.autocomplete="off";input.placeholder="Firma suchen …";input.setAttribute("aria-label",select.getAttribute("aria-label")||"Firma suchen");input.setAttribute("role","combobox");input.setAttribute("aria-autocomplete","list");input.setAttribute("aria-expanded","false");
  popup.className="tp-company-search-popup";popup.hidden=true;
  // The top layer keeps the menu above scrollable forms and modal dialogs.
  const topLayer=typeof popup.showPopover==="function";if(topLayer)popup.popover="manual";
  list.className="tp-company-search-results";list.id="tp-company-results-"+(++sequence);list.setAttribute("role","listbox");input.setAttribute("aria-controls",list.id);
  feedback.className="tp-company-search-feedback";feedback.setAttribute("role","status");feedback.hidden=true;
  popup.append(list,feedback);box.append(input,popup);select.before(box);const hadFocus=doc.activeElement===select;
  select.classList.add("tp-company-native");select.tabIndex=-1;
  let opened=false,results=[],active=-1,restoringFocus=false;
  const selected=()=>select.selectedOptions[0]?.text||"";
  function sync(){
   applyCompanyColor(input,lookupCompany(select.value)?.display_color);
   if(input.disabled!==select.disabled){input.disabled=select.disabled;if(input.disabled&&opened)close();}
   if(!opened)input.value=selected();
  }
  function position(){
   if(!opened)return;
   if(!box.isConnected){close();return;}
   const r=input.getBoundingClientRect();
   // Non-layout environments such as the DOM smoke tests have no anchor rectangle.
   if(!r.width||!r.height){if(input.getClientRects().length===0&&doc.documentElement.clientWidth)close();return;}
   const margin=6,gap=4,x=viewport?.offsetLeft||0,y=viewport?.offsetTop||0;
   const vw=viewport?.width||doc.documentElement.clientWidth,vh=viewport?.height||win.innerHeight;
   if(r.bottom<y||r.top>y+vh||r.right<x||r.left>x+vw){close();return;}
   const below=y+vh-margin-r.bottom-gap,above=r.top-y-margin-gap;
   const width=Math.max(1,Math.min(r.width,vw-2*margin));
   popup.style.width=width+"px";
   const naturalHeight=popup.scrollHeight+2;
   const desired=Math.min(260,Math.max(120,Math.floor(vh*.42)),naturalHeight);
   const upward=below<desired&&above>below;
   const height=Math.max(0,Math.floor(upward?above:below));
   if(!height){close();return;}
   popup.style.left=Math.max(x+margin,Math.min(r.left,x+vw-margin-width))+"px";
   popup.style.maxHeight=Math.min(260,Math.max(120,Math.floor(vh*.42)),height)+"px";
   popup.style.top=(upward?r.top-gap-popup.offsetHeight:r.bottom+gap)+"px";
  }
  function highlight(index){active=index;[...list.children].forEach((el,i)=>{el.classList.toggle("tp-company-active",i===active);el.setAttribute("aria-selected",String(i===active));});
   if(active<0){input.removeAttribute("aria-activedescendant");return;}
   const item=list.children[active];input.setAttribute("aria-activedescendant",item.id);
   // Scroll only the popup, not the underlying form or page.
   const itemRect=item.getBoundingClientRect(),popupRect=popup.getBoundingClientRect();
   if(itemRect.bottom>popupRect.bottom-4)popup.scrollTop+=itemRect.bottom-popupRect.bottom+4;
   if(itemRect.top<popupRect.top+4)popup.scrollTop+=itemRect.top-popupRect.top-4;
  }
  function close(){
   opened=false;if(current===controller)current=null;
   if(topLayer&&popup.matches(":popover-open"))popup.hidePopover();
   popup.hidden=true;feedback.hidden=true;input.setAttribute("aria-expanded","false");input.removeAttribute("aria-activedescendant");input.value=selected();active=-1;sync();
  }
  function annotate(item,option){
   const color=lookupCompany(option.value)?.display_color,hasSla=option.dataset.sla==="true";
   if(!color&&!hasSla&&!item.querySelector(".tp-company-name"))return;
   let name=item.querySelector(".tp-company-name");
   if(!name){name=doc.createElement("span");name.className="tp-company-name tp-company-colored-label";name.textContent=option.text;item.replaceChildren(name);}
   applyCompanyColor(name,color);
   if(!hasSla||item.querySelector(".tp-sla-badge"))return;
   const tag=doc.createElement("span"),icon=doc.createElement("img");
   tag.className="tp-sla-badge";icon.src="./icons/hd-sla.svg";icon.alt="";
   tag.append(icon,doc.createTextNode("SLA"));item.replaceChildren(name,tag);
   item.setAttribute("aria-label",option.text+" · SLA hinterlegt");
  }
  select.addEventListener("tp-company-annotations",()=>{if(opened){results.forEach((o,i)=>annotate(list.children[i],o));position();}});
  function show(query="",error=""){
   if(input.disabled)return;
   if(current&&current!==controller)current.close();
   current=controller;opened=true;input.setAttribute("aria-expanded","true");
   if(!error)input.removeAttribute("aria-invalid");
   results=matchingCompanies(select.options,query);list.replaceChildren();active=-1;input.removeAttribute("aria-activedescendant");
   results.forEach((o,i)=>{const item=doc.createElement("span");item.className="tp-company-result";item.id=list.id+"-"+i;item.setAttribute("role","option");item.setAttribute("aria-selected","false");item.textContent=o.text;annotate(item,o);item.addEventListener("pointerdown",e=>e.preventDefault());item.addEventListener("click",e=>{e.preventDefault();choose(o);});list.append(item);});
   list.hidden=!results.length;feedback.hidden=Boolean(results.length&&!error);feedback.textContent=error||(results.length?"":"Keine passende Firma gefunden.");
   popup.hidden=false;if(topLayer&&!popup.matches(":popover-open"))popup.showPopover();
   popup.scrollTop=0;position();
  }
  function choose(option){
   if(!option||option.disabled||!Array.from(select.options).includes(option))return;
   const previous=select.value;select.value=option.value;close();input.removeAttribute("aria-invalid");
   if(previous!==select.value){select.dispatchEvent(new win.Event("input",{bubbles:true}));select.dispatchEvent(new win.Event("change",{bubbles:true}));}
  }
  input.addEventListener("focus",()=>{if(!restoringFocus){show();input.select();}});
  input.addEventListener("click",()=>{if(!opened){show();input.select();}});
  input.addEventListener("input",()=>show(input.value));
  input.addEventListener("keydown",e=>{
   if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();if(!opened)show();if(results.length)highlight(active<0?(e.key==="ArrowDown"?0:results.length-1):(active+(e.key==="ArrowDown"?1:-1)+results.length)%results.length);}
   else if(e.key==="Enter"&&opened){e.preventDefault();e.stopPropagation();choose(results[active>=0?active:0]);}
   else if(e.key==="Escape"&&opened){e.preventDefault();e.stopPropagation();close();}
  });
  box.addEventListener("focusout",e=>{if(!box.contains(e.relatedTarget))close();});
  select.addEventListener("change",()=>{close();sync();});
  select.addEventListener("invalid",e=>{e.preventDefault();input.focus();input.setAttribute("aria-invalid","true");show("","Bitte eine Firma auswählen.");});
  const controller={box,close,position,sync};mounted.set(select,controller);sync();
  if(hadFocus){restoringFocus=true;input.focus({preventScroll:true});restoringFocus=false;}
  return controller;
 }
 function outside(e){if(current&&!current.box.contains(e.target))current.close();}
 function reposition(e){if(!current||e?.target?.nodeType&&current.box.contains(e.target))return;current.position();}
 function refresh(){if(current&&(!current.box.isConnected||current.box.closest("dialog:not([open])")))current.close();doc.querySelectorAll(selector).forEach(s=>mount(s).sync());}
 const observer=new win.MutationObserver(refresh);
 observer.observe(doc.body,{childList:true,subtree:true,attributes:true,attributeFilter:["open","disabled"]});
 doc.addEventListener("pointerdown",outside,true);
 doc.addEventListener("scroll",reposition,true);
 win.addEventListener("resize",reposition);viewport?.addEventListener("resize",reposition);viewport?.addEventListener("scroll",reposition);
 refresh();return {refresh,disconnect:()=>{current?.close();observer.disconnect();doc.removeEventListener("pointerdown",outside,true);doc.removeEventListener("scroll",reposition,true);win.removeEventListener("resize",reposition);viewport?.removeEventListener("resize",reposition);viewport?.removeEventListener("scroll",reposition);}};
}
