const escape=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export function companyColor(value){
 return typeof value==="string"&&/^#[0-9a-f]{6}$/i.test(value)?value.toLowerCase():null;
}
export function companyColorStyle(value){
 const color=companyColor(value);
 if(!color)return "";
 return "--tp-company-ink:"+color;
}
export function applyCompanyColor(element,value){
 const color=companyColor(value);
 if(color){
  element.setAttribute("data-company-color","");
  element.style.setProperty("--tp-company-ink",color);
 }else{
  element.removeAttribute("data-company-color");
  element.style.removeProperty("--tp-company-ink");
 }
}
export function companyLabel(row,fallback="Unbekannte Firma"){
 const name=escape(row?.name||fallback),style=companyColorStyle(row?.display_color);
 return style?'<span class="tp-company-colored-label" data-company-color style="'+style+'">'+name+'</span>':name;
}
export function companyById(rows,id){
 return id==null||id===""?undefined:(rows||[]).find(c=>String(c.id)===String(id));
}
export function uniqueCompanyByName(rows,name){
 if(!name)return undefined;
 const matches=rows.filter(c=>c.name===name);
 return matches.length===1?matches[0]:undefined;
}
