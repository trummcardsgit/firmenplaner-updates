// Keep the original select as the only submitted value and source of permitted companies.
const selector='select#entry-company,select#task-company-filter,select#tp-project-company,select#tp-project-company-choice,select#tp-ticket-firm,select#tp21-company,select[name="company"]';
const normalize=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("de").trim();
export function matchingCompanies(options,query=""){
 const words=normalize(query).split(/\s+/).filter(Boolean);
 return Array.from(options).filter(o=>!o.disabled&&!o.hidden&&words.every(w=>normalize(o.text).includes(w)))
  .sort((a,b)=>a.value===""?-1:b.value===""?1:a.text.localeCompare(b.text,"de",{numeric:true,sensitivity:"base"}));
}
export function installCompanySearch(doc){
 const mounted=new WeakMap();let sequence=0;
 function mount(select){
  if(mounted.has(select))return mounted.get(select);
  const win=doc.defaultView,box=doc.createElement("span"),input=doc.createElement("input"),list=doc.createElement("span"),feedback=doc.createElement("span");
  box.className="tp-company-search";input.type="search";input.className="tp-company-search-input";input.autocomplete="off";input.placeholder="Firma suchen …";input.setAttribute("aria-label",select.getAttribute("aria-label")||"Firma suchen");input.setAttribute("role","combobox");input.setAttribute("aria-autocomplete","list");input.setAttribute("aria-expanded","false");
  list.className="tp-company-search-results";list.id="tp-company-results-"+(++sequence);list.setAttribute("role","listbox");list.hidden=true;input.setAttribute("aria-controls",list.id);
  feedback.className="tp-company-search-feedback";feedback.setAttribute("aria-live","polite");feedback.hidden=true;
  box.append(input,list,feedback);select.before(box);select.classList.add("tp-company-native");select.tabIndex=-1;
  let opened=false,results=[],active=-1;
  const selected=()=>select.selectedOptions[0]?.text||"";
  function sync(){if(input.disabled!==select.disabled)input.disabled=select.disabled;if(!opened)input.value=selected();}
  function highlight(index){active=index;[...list.children].forEach((el,i)=>{el.classList.toggle("tp-company-active",i===active);el.setAttribute("aria-selected",String(i===active));});if(active>=0){input.setAttribute("aria-activedescendant",list.children[active].id);list.children[active].scrollIntoView?.({block:"nearest"});}else input.removeAttribute("aria-activedescendant");}
  function close(){opened=false;list.hidden=true;feedback.hidden=true;input.setAttribute("aria-expanded","false");input.removeAttribute("aria-activedescendant");input.value=selected();active=-1;}
  function show(query=""){opened=true;input.setAttribute("aria-expanded","true");results=matchingCompanies(select.options,query);list.replaceChildren();active=-1;input.removeAttribute("aria-activedescendant");
   results.forEach((o,i)=>{const item=doc.createElement("span");item.className="tp-company-result";item.id=list.id+"-"+i;item.setAttribute("role","option");item.setAttribute("aria-selected","false");item.textContent=o.text;item.addEventListener("pointerdown",e=>e.preventDefault());item.addEventListener("click",()=>choose(o));list.append(item);});
   list.hidden=!results.length;feedback.hidden=false;feedback.textContent=results.length?results.length+" Treffer":"Keine passende Firma gefunden.";
  }
  function choose(option){if(!option||option.disabled||!Array.from(select.options).includes(option))return;const previous=select.value;select.value=option.value;close();if(previous!==select.value){select.dispatchEvent(new win.Event("input",{bubbles:true}));select.dispatchEvent(new win.Event("change",{bubbles:true}));}}
  input.addEventListener("focus",()=>{show();input.select();});
  input.addEventListener("click",()=>{if(!opened){show();input.select();}});
  input.addEventListener("input",()=>show(input.value));
  input.addEventListener("keydown",e=>{
   if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();if(!opened)show();if(results.length)highlight(active<0?(e.key==="ArrowDown"?0:results.length-1):(active+(e.key==="ArrowDown"?1:-1)+results.length)%results.length);}
   else if(e.key==="Enter"&&opened){e.preventDefault();e.stopPropagation();choose(results[active>=0?active:0]);}
   else if(e.key==="Escape"&&opened){e.preventDefault();e.stopPropagation();close();}
  });
  box.addEventListener("focusout",e=>{if(!box.contains(e.relatedTarget))close();});
  select.addEventListener("change",()=>{close();sync();});
  select.addEventListener("invalid",e=>{e.preventDefault();input.focus();feedback.hidden=false;feedback.textContent="Bitte eine Firma auswählen.";});
  const controller={sync};mounted.set(select,controller);sync();if(doc.activeElement===select)input.focus();return controller;
 }
 function refresh(){doc.querySelectorAll(selector).forEach(s=>mount(s).sync());}
 const observer=new doc.defaultView.MutationObserver(refresh);
 observer.observe(doc.body,{childList:true,subtree:true,attributes:true,attributeFilter:["open","disabled"]});
 refresh();return {refresh,disconnect:()=>observer.disconnect()};
}
