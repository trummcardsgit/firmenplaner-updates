const fmt = new Intl.NumberFormat("de-AT");
const maxXp = 2147483647;
const esc = s => String(s ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

const cleanIcon=src=>typeof src==="string"&&src.length<=75000&&/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(src)?src:null;
export async function rewardIcon(file,doc){
 if(!file||!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>3500000)throw Error("Bitte PNG, JPG oder WebP mit höchstens 3,5 MB auswählen.");
 const url=URL.createObjectURL(file);
 try{
  const img=doc.createElement("img");img.src=url;await img.decode();
  if(!img.naturalWidth||!img.naturalHeight)throw Error("Das Bild konnte nicht geöffnet werden.");
  const canvas=doc.createElement("canvas"),ratio=Math.min(1,112/Math.max(img.naturalWidth,img.naturalHeight));
  canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio));
  canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio));
  canvas.getContext("2d").drawImage(img,0,0,canvas.width,canvas.height);
  const encoded=cleanIcon(canvas.toDataURL("image/png"));
  if(!encoded)throw Error("Das Bild konnte nicht als Icon gespeichert werden.");
  return encoded;
 }finally{URL.revokeObjectURL(url);}
}

export function createBpXpAdmin({db,userId,isAdmin,getPass,notice,fail,onGrant}) {
 let retry, draft=null, icon=null, imageBusy=false, currentForm=null, busy=false, epoch=0;
 function preview(){
  const img=currentForm?.querySelector("[data-reward-preview]"),remove=currentForm?.querySelector("[data-reward-remove]");
  if(!img||!remove)return;img.hidden=!icon;remove.hidden=!icon;
  if(icon)img.src=icon;else img.removeAttribute("src");
 }
 function disableForm(disabled){for(const field of currentForm?.elements||[])field.disabled=disabled;}
 function markup(rows) {
  const members=rows.filter(r=>r.active&&!r.pending_activation);
  return '<section class="tp-ticket-panel"><h3>Battle-Pass-XP vergeben</h3>'+
   '<p>Die XP werden dem aktiven Battle Pass gutgeschrieben. Beim nächsten Start sieht der Empfänger das Reward samt Nachricht.</p>'+
   '<form id="tp-bp-xp-form" class="tp-bp-xp-form">'+
   '<label>Mitarbeiter<select name="recipient" required><option value="">Bitte auswählen</option>'+
   members.map(r=>'<option value="'+esc(r.user_id)+'">'+esc(r.display_name||r.email)+' · '+esc(r.email)+'</option>').join("")+'</select></label>'+
   '<label>Battle-Pass-XP<input name="xp" type="number" min="1" max="'+maxXp+'" step="1" required inputmode="numeric" placeholder="z. B. 1500"></label>'+
   '<label class="tp-bp-xp-message">Persönliche Nachricht (optional)<textarea name="message" rows="3" maxlength="1000" placeholder="Danke für deinen Einsatz!"></textarea></label>'+
   '<div class="tp-bp-xp-icon"><label>Reward-Icon (optional)<input name="iconFile" type="file" accept="image/png,image/jpeg,image/webp"><small>PNG, JPG oder WebP, bis 3,5 MB</small></label><div><img data-reward-preview alt="Icon-Vorschau" hidden><button type="button" data-reward-remove hidden>Icon entfernen</button></div></div>'+
   '<button type="submit" class="primary">XP vergeben</button></form></section>';
 }
 function bind(el) {
  const form=el.querySelector("#tp-bp-xp-form");
  if(!form)return;
  currentForm=form;
  if(draft){for(const name of ["recipient","xp","message"])form.elements[name].value=draft[name]||"";}
  const remember=()=>{draft=Object.fromEntries(["recipient","xp","message"].map(name=>[name,form.elements[name].value]));};
  form.elements.iconFile.onchange=async e=>{
   e.stopPropagation();
   const file=e.target.files[0];e.target.value="";
   if(!file||imageBusy||busy)return;
   imageBusy=true;const run=epoch;disableForm(true);
   try{const img=await rewardIcon(file,form.ownerDocument);if(run===epoch){icon=img;preview();}}
   catch(e){if(run===epoch)fail(e);}
   finally{if(run===epoch){imageBusy=false;disableForm(false);}}
  };
  form.querySelector("[data-reward-remove]").onclick=()=>{if(!busy&&!imageBusy){icon=null;preview();}};
  preview();
  form.oninput=remember;form.onchange=remember;
  disableForm(busy||imageBusy);
  form.onsubmit=async e=>{
   e.preventDefault();
   if(busy||imageBusy||!isAdmin()||!userId()||!form.reportValidity())return;
   const f=new FormData(form), pass=getPass(), xp=Number(f.get("xp")), recipient=f.get("recipient");
   if(!pass?.active||!pass.season_id){notice("Es ist kein aktiver Battle Pass geladen. Bitte neu laden.");return;}
   if(!recipient||!Number.isInteger(xp)||xp<1||xp>maxXp)return;
   const args={p_recipient:recipient,p_season:pass.season_id,p_xp:xp,p_message:String(f.get("message")||"").trim(),p_icon:icon};
   const key=JSON.stringify(args);
   if(retry?.key!==key) {
    const name=form.elements.recipient.selectedOptions[0].textContent;
    if(!confirm(fmt.format(xp)+" Battle-Pass-XP für „"+name+"“ in "+pass.name+" vergeben?"))return;
    retry={key,id:crypto.randomUUID()};
   }
   const run=epoch,u=userId();
   remember();busy=true;disableForm(true);
   try {
    const {error}=await db.rpc("tp_admin_grant_bp_xp_v2",{p_request:retry.id,...args});
    if(error)throw error;
    if(run!==epoch||userId()!==u)return;
    retry=null;draft=null;icon=null;currentForm?.reset();preview();notice(fmt.format(xp)+" Battle-Pass-XP vergeben.");
    if(recipient===u) Promise.resolve(onGrant?.(u)).catch(console.warn);
   }catch(error){if(run===epoch&&userId()===u)fail(error);}
   finally{if(run===epoch){busy=false;disableForm(false);}}
  };
 }
 return {markup,bind,reset(){epoch++;retry=null;draft=null;icon=null;imageBusy=false;currentForm=null;busy=false;}};
}

export function createBpXpDelivery({document,db,userId}){
 let epoch=0,busy=false,loaded=false,queue=[],card=null;
 function reset(){epoch++;busy=false;loaded=false;queue=[];card?.remove();card=null;}
 function draw(){
  card?.remove();card=null;
  const item=queue[0];if(!item)return;
  const pane=document.createElement("section");
  pane.className="tp-xp-reward tp-bp-xp-reward";
  pane.setAttribute("aria-label","Persönliches Battle-Pass-Reward");
  const live=document.createElement("div");live.setAttribute("aria-live","polite");pane.append(live);
  const title=document.createElement("span");title.textContent="✦ BATTLE-PASS-REWARD";
  const amount=document.createElement("strong");amount.textContent="+"+fmt.format(item.xp)+" XP";
  const season=document.createElement("span");season.textContent=item.season_name;
  live.append(title);
  const src=cleanIcon(item.icon);
  if(src){const img=document.createElement("img");img.className="tp-bp-xp-reward-icon";img.alt="Reward-Icon";img.src=src;img.onerror=()=>img.remove();live.append(img);}
  live.append(amount,season);
  if(item.message){
   const message=document.createElement("p");message.textContent=item.message;live.append(message);
  }
  if(queue.length>1){
   const more=document.createElement("span");more.textContent=queue.length+" offene Rewards";live.append(more);
  }
  const button=document.createElement("button");button.type="button";button.className="primary";button.textContent="Gelesen";pane.append(button);
  const errorLine=document.createElement("span");errorLine.setAttribute("role","status");pane.append(errorLine);
  button.onclick=async()=>{
   if(button.disabled||card!==pane||!userId())return;
   const run=epoch,u=userId(),keepFocus=document.activeElement===button;button.disabled=true;errorLine.textContent="";
   try{
    const {error}=await db.rpc("tp_ack_bp_xp_reward",{p_reward:item.id});
    if(error)throw error;
    if(run!==epoch||userId()!==u)return;
    queue.shift();draw();
    if(keepFocus)card?.querySelector("button")?.focus();
    if(!queue.length){loaded=false;start(u).catch(console.warn);}
   }catch(e){if(run===epoch&&userId()===u){errorLine.textContent="Bestätigung fehlgeschlagen. Bitte erneut versuchen.";button.disabled=false;}}
  };
  document.getElementById("app").append(pane);card=pane;
 }
 async function start(uid){
  if(!uid||userId()!==uid||busy||loaded)return;
  const run=epoch;busy=true;
  try{
   const {data,error}=await db.rpc("tp_pending_bp_xp_rewards_v2");
   if(run!==epoch||userId()!==uid)return;
   if(error)throw error;
   queue=Array.isArray(data)?data:[];loaded=true;draw();
  }finally{if(run===epoch)busy=false;}
 }
 return {start,reset,invalidate(){if(!queue.length)loaded=false;}};
}
