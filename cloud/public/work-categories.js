// Work categories are distinct from the existing ticket navigation tabs.
export const workCategories=Object.freeze(["Softline","IT","Sonstiges"]);
export const validWorkCategory=value=>workCategories.includes(value);
export const workCategory=value=>validWorkCategory(value)?value:"Sonstiges";
export function workCategoryOptions(value="",filter=false){
 const selected=validWorkCategory(value)?value:"";
 return '<option value=""'+(selected?'':' selected')+'>'+(filter?"Alle Kategorien":"Bitte Kategorie wählen")+'</option>'+workCategories.map(k=>'<option value="'+k+'"'+(selected===k?' selected':'')+'>'+k+'</option>').join("");
}
export function workCategoryField(value=""){
 return '<label>Kategorie *<select name="work_category" required>'+workCategoryOptions(value)+'</select></label>';
}
export function workCategoryBadge(value){
 const k=workCategory(value);
 return '<span class="tp-work-category tp-work-category-'+k.toLowerCase()+'">'+k+'</span>';
}
export function syncEntryCategory(kind,field,select){
 const task=kind==="task";field.hidden=!task;select.disabled=!task;select.required=task;
 if(!task)select.value="";
}
export function filterSolutions(solutions,search="",category=""){
 const term=String(search).trim().toLowerCase();
 return solutions.filter(s=>(!validWorkCategory(category)||workCategory(s.work_category)===category)&&[s.problem_title,s.problem_description,s.solution_text,s.company_name].map(v=>String(v??"")).join(" ").toLowerCase().includes(term));
}
