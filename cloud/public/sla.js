import {companyById,companyLabel} from "./company-color.js";
import {ticketTextHtml,ticketEditorMarkup,mountTicketEditor,syncTicketEditor} from "./ticket-text-editor.js";
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const icon='<img src="./icons/hd-sla.svg" alt="" width="24" height="24">';
const badge='<span class="tp-sla-badge">'+icon+'<b>SLA</b></span>';
const pencil='<svg aria-hidden="true" focusable="false" width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="m3 17 1-4L15 2l4 4L8 17l-5 1Z"/><path d="m12 5 4 4"/></svg>';
const compare=(a,b)=>a.localeCompare(b,"de-AT",{sensitivity:"base",numeric:true});
export async function readSla(db){
 const rows=[],size=200;
 for(let offset=0;;offset+=size){
  const r=await db.from("tp_company_slas").select("id,company_id,title,body,created_at,revision").order("id").range(offset,offset+size-1);
  if(r.error)throw r.error;
  const page=r.data||[];rows.push(...page);
  if(page.length<size)return rows;
 }
}
export function companySlaOptions(companies,rows,empty="Firma auswählen"){
 const ids=new Set(rows.map(r=>String(r.company_id)));
 return '<option value="">'+esc(empty)+'</option>'+companies.slice().sort((a,b)=>compare(a.name,b.name)).map(c=>'<option value="'+esc(c.id)+'"'+(ids.has(String(c.id))?' data-sla="true"':'')+'>'+esc(c.name)+'</option>').join("");
}
const agreement=(row,label="",firm)=>'<details class="tp-sla-agreement"><summary><strong>'+esc(row.title)+'</strong>'+(label?'<span>'+companyLabel(firm,label)+'</span>':"")+'</summary><div class="tp-rich-content">'+ticketTextHtml(row.body)+'</div></details>';
export const ticketSlaMarkup='<section class="tp-ticket-sla" data-ticket-sla hidden aria-label="SLA der ausgewählten Firma"></section>';
export function mountTicketSla(form,db){
 const select=form.elements.company,panel=form.querySelector("[data-ticket-sla]");
 if(!select||!panel)return;
 let rows=[];
 function sync(){
  const matches=rows.filter(r=>String(r.company_id)===select.value).sort((a,b)=>compare(a.title,b.title));
  panel.hidden=!matches.length;
  panel.innerHTML=matches.length?badge+matches.map(r=>agreement(r)).join(""):"";
 }
 select.addEventListener("change",sync);
 void readSla(db).then(result=>{
  if(!form.isConnected)return;
  rows=result;
  const ids=new Set(rows.map(r=>String(r.company_id)));
  for(const opt of select.options)if(ids.has(opt.value))opt.dataset.sla="true";
  select.dispatchEvent(new form.ownerDocument.defaultView.Event("tp-company-annotations"));
  sync();
 }).catch(()=>{if(form.isConnected){panel.hidden=false;panel.textContent="SLA-Hinweise konnten nicht geladen werden.";}}); // Never block ticket creation.
}
export function createSlaCenter({document,db,userId,companies,notice,fail}){
 let owner=null,requests=0,rows=[],company="",direction=1;
 const root=()=>document.getElementById("tp-sla-root");
 const page=()=>'<section id="tp-sla-root" class="tp-ticket-center"><div class="tp-ticket-panel"><div class="tp-ticket-head"><div><small>RHTFLOW · ENTERPRISE</small><h2>SLA</h2></div><button type="button" class="primary" data-sla-create>+ SLA erstellen</button></div><div class="tp-ticket-filters"><select name="company_id" aria-label="SLA nach Firma filtern"></select><select data-sla-sort aria-label="Nach Firma sortieren"><option value="1">Firma: A–Z</option><option value="-1">Firma: Z–A</option></select></div></div><div class="tp-ticket-list" data-sla-list aria-live="polite"></div><dialog class="tp-ticket-dialog tp-sla-dialog" data-sla-dialog aria-labelledby="tp-sla-heading"></dialog></section>';
 const dialog=()=>root()?.querySelector("[data-sla-dialog]");
 function reset(){requests++;owner=null;rows=[];company="";direction=1;dialog()?.close();}
 function draw(el){
  const names=new Map(companies().map(c=>[String(c.id),c.name]));
  const name=row=>names.get(String(row.company_id))||"Unbekannte Firma";
  const list=rows.filter(r=>!company||String(r.company_id)===company).sort((a,b)=>direction*compare(name(a),name(b))||compare(a.title,b.title)||String(a.id).localeCompare(String(b.id)));
  const target=el.querySelector("[data-sla-list]");
  target.innerHTML=list.length?list.map(r=>'<article class="tp-ticket-panel tp-sla-row">'+agreement(r,name(r),companyById(companies(),r.company_id))+'<button type="button" class="tp-ticket-edit-description tp-sla-edit" data-sla-edit="'+esc(r.id)+'" aria-label="SLA bearbeiten: '+esc(r.title)+'" title="SLA bearbeiten">'+pencil+'</button></article>').join(""):'<p class="tp-ticket-panel">'+(company?"Für diese Firma ist noch kein SLA hinterlegt.":"Noch keine SLAs hinterlegt.")+'</p>';
  for(const button of target.querySelectorAll("[data-sla-edit]")){
   button.onclick=()=>{
    const row=rows.find(r=>String(r.id)===button.dataset.slaEdit);
    if(row)openEditor(el,row);
   };
  }
 }
 function openEditor(el,row=null){
  const d=dialog(),u=userId();
  if(!d||d.open||u!==owner||!u)return;
  if(!companies().length){notice("Bitte zuerst eine Firma anlegen.");return;}
  d.innerHTML='<form class="tp-sla-form"><h2 id="tp-sla-heading">'+(row?'SLA bearbeiten':'SLA erstellen')+'</h2><div class="tp-sla-fields"><label class="tp-sla-title">Titel<input name="title" maxlength="200" value="'+esc(row?.title||"")+'" required></label><label class="tp-sla-company">Firma<select name="company" required aria-label="Firma">'+companySlaOptions(companies(),rows)+'</select></label>'+ticketEditorMarkup("sla_body","SLA",20000,row?.body||"")+'</div><p data-sla-form-error role="alert" hidden></p><div class="tp-ticket-actions"><button data-sla-cancel type="button">Abbrechen</button><button type="submit" class="primary">Speichern</button></div></form>';
  const form=d.querySelector("form"),editor=form.querySelector("[data-ticket-editor]"),cancel=form.querySelector("[data-sla-cancel]"),submit=form.querySelector("[type=submit]"),error=form.querySelector("[data-sla-form-error]");
  form.elements.company.value=String(row?.company_id||"");
  mountTicketEditor(editor);
  let saving=false,conflict=false;
  d.oncancel=e=>{if(saving)e.preventDefault();else if(conflict){e.preventDefault();cancel.click();}};
  cancel.onclick=()=>{if(!saving){d.close();if(conflict)void open();}};
  form.onsubmit=async e=>{
   e.preventDefault();if(saving||conflict||u!==userId()||!syncTicketEditor(editor))return;
   const f=new FormData(form),title=String(f.get("title")||"").trim(),companyId=String(f.get("company")||""),body=String(f.get("sla_body")||"").trim();
   if(!title||!body||!companies().some(c=>String(c.id)===companyId)){error.hidden=false;error.textContent="Bitte Titel, Firma und SLA-Text ausfüllen.";return;}
   error.hidden=true;saving=true;submit.disabled=cancel.disabled=true;
   try{
    const write={company_id:companyId,title,body},table=db.from("tp_company_slas");
    const r=row?await table.update(write).eq("id",row.id).eq("revision",row.revision).select("id").maybeSingle():await table.insert(write).select("id").single();
    if(u!==userId()||root()!==el)return;
    if(r.error)throw r.error;
    if(row&&!r.data?.id){conflict=true;error.hidden=false;error.textContent="Dieser SLA wurde inzwischen geändert. Schließe das Formular und öffne ihn erneut, damit du keine neueren Änderungen überschreibst.";return;}
    if(!r.data?.id)throw Error("SLA-Speicherung nicht bestätigt");
    d.close();if(!row||company&&company!==companyId)company="";
    notice("SLA gespeichert.");
    await open();
   }catch(err){
    if(u===userId()&&root()===el){error.hidden=false;error.textContent="SLA konnte nicht gespeichert werden. Bitte erneut versuchen.";fail(err);}
   }finally{if(form.isConnected){saving=false;submit.disabled=conflict;cancel.disabled=false;}}
  };
  d.showModal();
 }
 async function open(){
  const el=root(),u=userId();if(!el||!u||dialog()?.open)return;
  if(owner!==u){owner=u;rows=[];company="";direction=1;}
  const token=++requests,filter=el.querySelector('[name="company_id"]'),sort=el.querySelector("[data-sla-sort]"),createButton=el.querySelector("[data-sla-create]"),target=el.querySelector("[data-sla-list]");
  filter.innerHTML=companySlaOptions(companies(),[],"Alle Firmen");
  if(!companies().some(c=>String(c.id)===company))company="";
  filter.value=company;sort.value=String(direction);
  filter.onchange=()=>{company=filter.value;draw(el);};
  sort.onchange=()=>{direction=sort.value==="-1"?-1:1;draw(el);};
  createButton.disabled=true;createButton.onclick=()=>openEditor(el);
  target.textContent="SLAs werden geladen …";
  try{
   const next=await readSla(db);
   if(token!==requests||u!==userId()||root()!==el)return;
   rows=next;createButton.disabled=false;draw(el);
  }catch(err){
   if(token!==requests||u!==userId()||root()!==el)return;
   target.replaceChildren();
   const retry=document.createElement("button");retry.textContent="SLAs erneut laden";retry.onclick=()=>void open();
   target.append(document.createTextNode("SLAs konnten nicht geladen werden. "),retry);
   fail(err);
  }
 }
 return {page,open,reset,hasOpenDialog:()=>!!dialog()?.open};
}
