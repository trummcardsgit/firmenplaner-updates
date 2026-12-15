import {applyCompanyColor,companyColor} from "./company-color.js";
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export function companyContactsMarkup(c){
 const contact=(suffix,n)=>{const name=c["contact"+suffix],email=c["email"+suffix],phone=c["phone"+suffix];const tel=String(phone||"").replace(/[^+0-9]/g,"");return '<div class="tp-company-contact"><small>Ansprechpartner '+n+'</small><strong>'+esc(name||"–")+'</strong>'+(email?'<a href="mailto:'+esc(encodeURIComponent(email).replace(/%40/g,"@"))+'">'+esc(email)+'</a>':'')+(phone?'<a href="tel:'+esc(tel)+'">'+esc(phone)+'</a>':'')+'</div>';};
 return '<div class="tp-company-contacts">'+contact("",1)+contact("2",2)+'</div>';
}
export function createCompanyEditor({document,db,userId,notice,fail,refresh}){
 const $=id=>document.getElementById(id),dialog=$("company-editor"),form=$("company-form"),password=$("company-phone-password"),status=$("company-secret-status"),eye=$("company-secret-eye"),copy=$("company-secret-copy"),clear=$("company-secret-clear");
 const useColor=$("company-use-color"),color=$("company-color"),preview=$("company-color-preview");
 function drawColor(){color.disabled=!useColor.checked;preview.textContent=$("company-name").value.trim()||"Vorschau";applyCompanyColor(preview,useColor.checked?color.value:null);}
 useColor.addEventListener("change",drawColor);color.addEventListener("input",drawColor);$("company-name").addEventListener("input",drawColor);
 let generation=0,dirty=false,loaded=false,busy=false;
 const setStatus=s=>{status.textContent=s;};
 function hide(){password.type="password";eye.textContent="👁 Anzeigen";eye.setAttribute("aria-label","Telefonkennwort anzeigen");}
 function wipe(){generation++;password.value="";hide();dirty=false;loaded=false;setStatus("");}
 function reset(){wipe();if(dialog.open)dialog.close();}
 function open(c){wipe();$("company-id").value=c?.id||"";for(const k of ["name","contact","phone","email","contact2","phone2","email2"])$("company-"+k).value=c?.[k]||"";const savedColor=companyColor(c?.display_color);useColor.checked=!!savedColor;color.value=savedColor||"#59b9ef";drawColor();password.placeholder=c?"Unverändert – zum Anzeigen das Augen-Icon nutzen":"Optional";clear.disabled=!c;copy.disabled=!c;dialog.showModal();}
 async function readPassword(){
  if(loaded||dirty||!$("company-id").value)return password.value;
  const u=userId(),e=generation,company=$("company-id").value;
  const r=await db.rpc("tp_company_phone_password",{p_company:company});
  if(e!==generation||!dialog.open||userId()!==u||company!==$("company-id").value||dirty)return null;
  if(r.error){setStatus("Telefonkennwort konnte nicht geladen werden.");return null;}
  loaded=true;password.value=r.data||"";return password.value;
 }
 password.addEventListener("input",()=>{dirty=true;loaded=true;setStatus("Kennwort wird beim Speichern aktualisiert.");});
 eye.onclick=async()=>{if(busy)return;if(password.type==="text"){hide();return;}const value=await readPassword();if(value===null||!dialog.open)return;password.type="text";eye.textContent="◉ Ausblenden";eye.setAttribute("aria-label","Telefonkennwort ausblenden");};
 copy.onclick=async()=>{if(busy)return;const value=await readPassword();if(value===null||!dialog.open)return;if(!value){setStatus("Kein Telefonkennwort hinterlegt.");return;}try{await navigator.clipboard.writeText(value);setStatus("Telefonkennwort kopiert.");}catch{setStatus("Kopieren nicht möglich. Kennwort anzeigen und manuell kopieren.");}};
 clear.onclick=()=>{password.value="";dirty=true;loaded=true;hide();setStatus("Telefonkennwort wird beim Speichern entfernt.");};
 dialog.addEventListener("close",()=>{if(!dialog.open)wipe();});
 form.addEventListener("submit",async e=>{
  e.preventDefault();if(busy||!userId())return;
  const u=userId(),token=generation,id=$("company-id").value,values=Object.fromEntries(["name","contact","phone","email","contact2","phone2","email2"].map(k=>[k,$("company-"+k).value.trim()]));
  values.display_color=useColor.checked?companyColor(color.value):null;
  const secret=password.value,change=dirty,b=form.querySelector("button.primary");busy=true;b.disabled=true;
  const current=()=>dialog.open&&generation===token&&userId()===u;
  try{
   const q=db.from("tp_companies"),r=await(id?q.update(values).eq("id",id):q.insert({...values,owner_id:u})).select("id");
   if(r.error||!r.data?.length)throw r.error||Error("Keine Berechtigung, diese Firma zu ändern.");
   if(!current())return;$("company-id").value=r.data[0].id;
   if(change){const result=await db.rpc("tp_set_company_phone_password",{p_company:r.data[0].id,p_password:secret});if(!current())return;if(result.error){setStatus("Firmendaten gespeichert; Telefonkennwort nicht bestätigt. Bitte erneut speichern.");return;}}
   dialog.close();await refresh();notice("Firma gespeichert.");
  }catch(err){if(current())fail(err);}
  finally{busy=false;b.disabled=false;}
 });
 return {open,reset};
}

export function showsEntryAction(view){return view==="tasks"||view==="notes";}
export function companyEditButton(company){
 const name="Firma bearbeiten: "+String(company?.name??"");
 return '<button type="button" class="tp-company-edit" data-company-edit="'+esc(company?.id)+'" aria-label="'+esc(name)+'" title="Firma bearbeiten"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 20H4l1.5-5.5L16 4a2.1 2.1 0 0 1 3 3L8.5 17.5 4 20m10.5-14.5 4 4"/></svg></button>';
}
