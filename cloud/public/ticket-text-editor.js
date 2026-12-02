// Restricted text markup. No user-supplied HTML is ever interpreted as HTML.
const escape=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const tags={"**":"strong","*":"em","__":"u","~~":"s"};
function legacyInline(s,depth=0){
 if(depth>8)return escape(s);
 let out="",pos=0;
 const pattern=/(\*\*|__|~~|\*)(?=\S)/g;
 for(let m;(m=pattern.exec(s));){
  const marker=m[0],start=m.index,end=s.indexOf(marker,start+marker.length);
  if(end<=start+marker.length||/\s/.test(s[end-1]))continue;
  out+=escape(s.slice(pos,start))+"<"+tags[marker]+">"+legacyInline(s.slice(start+marker.length,end),depth+1)+"</"+tags[marker]+">";
  pos=end+marker.length;pattern.lastIndex=pos;
 }
 return out+escape(s.slice(pos));
}
const checkPattern=/^(\s*(?:-\s+)?\[)([ xX])(\]\s*)(.*)$/;
// Toggle only the marker character in the original text, without serializing rich markup.
export function hasTicketChecklist(value){return String(value??"").split(/\r?\n/).some(line=>checkPattern.test(line));}
export function setTicketCheckState(value,line,checked){
 if(typeof value!=="string"||!Number.isSafeInteger(line)||line<0||typeof checked!=="boolean")return null;
 const parts=value.split(/(\r?\n)/),index=line*2;
 if(index>=parts.length)return null;
 const match=parts[index].match(checkPattern);
 if(!match)return null;
 if((match[2].toLowerCase()==="x")===checked)return value;
 parts[index]=match[1]+(checked?"x":" ")+match[3]+match[4];
 return parts.join("");
}
// Preserve the original indentation as data (for editing) and render a bounded,
 // numeric visual offset. Never interpolate arbitrary CSS or HTML from the text.
function indentColumns(value){return Math.min(40,[...value].reduce((n,c)=>n+(c==="\t"?4:1),0));}
function indentAttrs(value){return value?' data-rich-indent="'+escape(value)+'" style="--tp-rich-indent:'+indentColumns(value)+'ch"':"";}
export function ticketTextHtml(value,interactive=false){
 return String(value??"").split(/\r?\n/).map((line,i)=>{
  const check=line.match(checkPattern);
  if(check)return '<div class="tp-rich-check"'+indentAttrs(check[1].match(/^[ \t]*/)[0])+'><input type="checkbox" aria-label="Checkliste Zeile '+(i+1)+'" '+(check[2].toLowerCase()==="x"?"checked ":"")+(interactive?'data-check-line="'+i+'"':'disabled')+'><span>'+inline(check[4])+'</span></div>';
  const heading=line.match(/^([ \t]*)(#{1,3})[ \t]+(.+)$/);
  if(heading)return '<div class="tp-rich-heading tp-rich-heading-'+heading[2].length+'"'+indentAttrs(heading[1])+' data-rich-heading="'+heading[2].length+'">'+inline(heading[3])+'</div>';
  const list=line.match(/^(\s*)([-•]|\d+\.)\s+(.*)$/);
  if(list)return '<div class="tp-rich-list"'+indentAttrs(list[1])+' data-rich-list-marker="'+escape(list[2])+'"><span class="tp-rich-bullet">'+escape(list[2]==="-"?"•":list[2])+'</span><span>'+inline(list[3])+'</span></div>';
  return '<div class="tp-rich-line">'+(line?inline(line):"<br>")+'</div>';
 }).join("");
}
export function canEditTicketDescription(ticket,uid,isAdmin,candidates=[]){
 return !!uid&&ticket?.status!=="closed"&&!!ticket&&(ticket.creator_id===uid||ticket.assignee_id===uid||isAdmin||ticket.status==="open"&&candidates.some(c=>String(c.ticket_id)===String(ticket.id)&&c.user_id===uid&&c.response==="pending"));
}
export function checklistEnter(value,start,end=start){
 const lineStart=value.lastIndexOf("\n",Math.max(0,start-1))+1,lineEnd=value.indexOf("\n",start);
 const line=value.slice(lineStart,lineEnd===-1?value.length:lineEnd),check=line.match(checkPattern);
 if(!check||start<lineStart+check[1].length+1+check[3].length)return null;
 if(!check[4].trim()&&start===end&&start===lineStart+line.length)return {value:value.slice(0,lineStart)+value.slice(start),cursor:lineStart};
 const prefix="\n"+check[1]+" "+check[3].replace(/\s*$/," ");
 return {value:value.slice(0,start)+prefix+value.slice(end),cursor:start+prefix.length};
}

const tokenTags={b:"strong",i:"em",u:"u",s:"s"};
// New markup is still plain text. Literal characters are escaped, and only
// these four balanced formatting tokens can produce HTML elements.
function inline(s,depth=0){
 if(depth>12)return escape(s);
 const pattern=/\\([\\*_\x7e\[\]#•-]|\d(?=\d*\.[ \t]))|\[\[([bius])\]\]/g;
 let out="",pos=0;
 for(let m;(m=pattern.exec(s));){
  if(m[1]){out+=legacyInline(s.slice(pos,m.index))+escape(m[1]);pos=pattern.lastIndex;continue;}
  const close="[[/"+m[2]+"]]";
  let end=pattern.lastIndex;
  while((end=s.indexOf(close,end))>=0){let slashes=0;for(let j=end-1;j>=0&&s[j]==="\\";j--)slashes++;if(slashes%2===0)break;end+=close.length;}
  if(end<0)continue;
  out+=legacyInline(s.slice(pos,m.index))+"<"+tokenTags[m[2]]+">"+inline(s.slice(pattern.lastIndex,end),depth+1)+"</"+tokenTags[m[2]]+">";
  pos=end+close.length;pattern.lastIndex=pos;
 }
 return out+legacyInline(s.slice(pos));
}

export function ticketEditorMarkup(name,label,max=20000,value="",{required=true}={}){
 const tools=[["bold","B","Fett"],["italic","I","Kursiv"],["underline","U","Unterstrichen"],["strike","S","Durchgestrichen"],["heading","H","Überschrift"],["bullet","•","Aufzählung"],["number","1.","Nummerierung"],["check","☑","Checkliste"]];
 return '<div class="tp-rich-editor" data-ticket-editor data-optional="'+String(!required)+'" data-max="'+Number(max)+'"><label id="tp-rich-label-'+escape(name)+'" for="tp-rich-'+escape(name)+'">'+escape(label)+'</label><div class="tp-rich-toolbar" role="group" aria-label="Textformatierung">'+tools.map(([cmd,symbol,title])=>'<button type="button" data-rich-command="'+cmd+'" title="'+title+'" aria-label="'+title+'" class="tp-rich-tool tp-rich-tool-'+cmd+'">'+symbol+'</button>').join("")+'</div><div id="tp-rich-'+escape(name)+'" class="tp-rich-surface" contenteditable="true" role="textbox" aria-multiline="true" aria-labelledby="tp-rich-label-'+escape(name)+'" aria-required="'+String(required)+'" tabindex="0" spellcheck="true"></div><input type="hidden" data-rich-value name="'+escape(name)+'" value="'+escape(value)+'"><small>Text markieren und direkt formatieren. Checkliste: Enter erzeugt ein neues Kästchen; Enter bei leerem Kästchen beendet die Liste.</small><small class="tp-rich-error" role="alert" hidden></small></div>';
}
const literal=s=>s.replace(/\u00a0/g," ").replace(/\u200b/g,"").replace(/[\\*_\x7e\[\]]/g,m=>"\\"+m);
const blockTags=new Set(["DIV","P","LI","UL","OL","H1","H2","H3","H4","H5","H6","PRE","BLOCKQUOTE","SECTION","ARTICLE","ADDRESS"]);
const isBlock=node=>node.nodeType===1&&(node.hasAttribute("data-rich-row")||blockTags.has(node.tagName));
const ignored=node=>node.nodeType===1&&node.matches("input,[data-rich-marker],script,style,iframe,object,embed,svg,math,template");
function serializeRuns(nodes,encode=inlineText){
 const lines=[];let current="",lastBlock=false;
 const visible=[...nodes].filter(node=>!ignored(node)&&[1,3].includes(node.nodeType));
 // A solitary BR is the contenteditable placeholder of an empty paragraph.
 if(visible.length===1&&visible[0].nodeName==="BR")return "";
 for(const node of visible){
  const block=isBlock(node),part=encode(node);
  if(block){if(current!==""||lastBlock){lines.push(current);current="";}current=part;lastBlock=true;}
  else{if(lastBlock){lines.push(current);current="";lastBlock=false;}current+=part;}
 }
 return [...lines,current].join("\n");
}
function inlineText(node){
 if(node.nodeType===3)return literal(node.nodeValue||"");
 if(node.nodeType!==1||ignored(node))return "";
 if(node.tagName==="BR")return "\n";
 const children=serializeRuns(node.childNodes);
 if(!children)return "";
 const style=node.style,tag=node.tagName.toLowerCase();
 const types=[];
 if(["b","strong"].includes(tag)||style.fontWeight==="bold"||Number(style.fontWeight)>=600)types.push("b");
 if(["i","em"].includes(tag)||style.fontStyle==="italic")types.push("i");
 if(tag==="u"||/\bunderline\b/.test(style.textDecoration+" "+style.textDecorationLine))types.push("u");
 if(["s","strike","del"].includes(tag)||/\bline-through\b/.test(style.textDecoration+" "+style.textDecorationLine))types.push("s");
 return children.split("\n").map(line=>line?types.reduceRight((s,t)=>"[["+t+"]]"+s+"[[/"+t+"]]",line):"").join("\n");
}
function rowKind(row){
 if(row?.matches(".tp-rich-check"))return "check";
 if(row?.matches(".tp-rich-heading"))return "heading";
 if(row?.matches(".tp-rich-list"))return row.querySelector(".tp-rich-bullet")?.textContent.trim().endsWith(".")?"number":"bullet";
 return "plain";
}
const bodyOf=row=>row?.querySelector(":scope > .tp-rich-body")||row;
function rowText(row,index=0){
 const kind=rowKind(row),body=bodyOf(row),text=inlineText(body),indent=row.dataset.richIndent||"";
 if(kind==="check")return indent+"- ["+(row.querySelector("input")?.checked?"x":" ")+"] "+text;
 if(kind==="heading")return indent+"#".repeat(Math.max(1,Math.min(3,Number(row.dataset.richHeading)||2)))+" "+text;
 if(kind==="plain"&&/^[ \t]*(?:#{1,3}|[-•]|\d+\.)[ \t]/.test(text))return text.replace(/^([ \t]*)/,"$1\\");
 if(kind==="bullet")return indent+(row.dataset.richListMarker==="•"?"•":"-")+" "+text;
 if(kind==="number")return indent+(row.querySelector(".tp-rich-bullet")?.textContent.trim()||"1.")+" "+text;
 return text;
}
export function serializeTicketEditor(surface){
 return serializeRuns(surface.childNodes,node=>node.nodeType===1&&node.matches("[data-rich-row]")?rowText(node):inlineText(node));
}
function createRow(doc,kind="plain",content=null,checked=false,number=1,{indent="",heading=2,marker="-"}={}){
 const row=doc.createElement("div");
 row.className=kind==="check"?"tp-rich-check":kind==="heading"?"tp-rich-heading tp-rich-heading-"+heading:kind==="bullet"||kind==="number"?"tp-rich-list":"tp-rich-line";
 row.dataset.richRow="";
 if(kind!=="plain"&&/^[ \t]*$/.test(indent)&&indent){row.dataset.richIndent=indent;row.style.setProperty("--tp-rich-indent",indentColumns(indent)+"ch");}
 if(kind==="heading")row.dataset.richHeading=String(heading);
 if(kind==="bullet")row.dataset.richListMarker=marker==="•"?"•":"-";
 if(kind==="check"){
  const input=doc.createElement("input");input.type="checkbox";input.checked=checked;input.setAttribute("contenteditable","false");input.setAttribute("aria-label","Checkliste");input.dataset.richMarker="";row.append(input);
 }else if(kind==="bullet"||kind==="number"){
  const bullet=doc.createElement("span");bullet.className="tp-rich-bullet";bullet.textContent=kind==="bullet"?"•":number+".";bullet.setAttribute("contenteditable","false");bullet.dataset.richMarker="";row.append(bullet);
 }
 const body=doc.createElement("span");body.className="tp-rich-body";if(content)body.append(content);if(!body.childNodes.length)body.append(doc.createElement("br"));row.append(body);return row;
}
function hydrate(surface,value){
 const doc=surface.ownerDocument,temp=doc.createElement("div");temp.innerHTML=ticketTextHtml(value,true);
 surface.replaceChildren();
 for(const old of [...temp.children]){
  const kind=rowKind(old),content=doc.createDocumentFragment();
  const source=kind==="check"?old.querySelector("span"):kind==="bullet"||kind==="number"?old.lastElementChild:old;
  if(source)while(source.firstChild)content.append(source.firstChild);
  surface.append(createRow(doc,kind,content,!!old.querySelector("input")?.checked,parseInt(old.querySelector(".tp-rich-bullet")?.textContent)||1,{indent:old.dataset.richIndent||"",heading:Math.max(1,Math.min(3,Number(old.dataset.richHeading)||2)),marker:old.dataset.richListMarker||"-"}));
 }
 if(!surface.childNodes.length)surface.append(createRow(doc));
}
const editors=new WeakMap();
export function syncTicketEditor(root){
 const editor=editors.get(root);return editor?editor.sync(true):true;
}
export function mountTicketEditor(root){
 const surface=root.querySelector(".tp-rich-surface"),field=root.querySelector("[data-rich-value]"),message=root.querySelector(".tp-rich-error");
 if(!surface||!field)return;
 const doc=surface.ownerDocument,win=doc.defaultView,initial=field.value,max=Number(root.dataset.max);
 hydrate(surface,initial);
 const baseline=serializeTicketEditor(surface);
 let saved=null;
 const inside=r=>surface.contains(r.startContainer)&&surface.contains(r.endContainer);
 const remember=()=>{const selection=win.getSelection();if(selection?.rangeCount&&inside(selection.getRangeAt(0)))saved=selection.getRangeAt(0).cloneRange();};
 const restore=()=>{
  const selection=win.getSelection();surface.focus();
  if(saved&&inside(saved)){selection.removeAllRanges();selection.addRange(saved);}
  else if(!selection.rangeCount||!inside(selection.getRangeAt(0))){const r=doc.createRange();r.selectNodeContents(bodyOf(surface.lastElementChild)||surface);r.collapse(false);selection.removeAllRanges();selection.addRange(r);}
  return selection;
 };
 const rowAt=node=>{let el=node.nodeType===1?node:node.parentElement;if(el===surface)return surface.firstElementChild;return el?.closest("[data-rich-row]");};
 const caret=(body,end=false)=>{const r=doc.createRange();r.selectNodeContents(body);r.collapse(!end);const selection=win.getSelection();selection.removeAllRanges();selection.addRange(r);saved=r.cloneRange();};
 const sync=(validate=false)=>{
  const encoded=serializeTicketEditor(surface);field.value=encoded===baseline?initial:encoded;
  const plain=[...surface.querySelectorAll("[data-rich-row]")].map(r=>bodyOf(r).textContent).join("").trim()||surface.textContent.trim();
  const error=!plain&&root.dataset.optional!=="true"?"Bitte Text eingeben.":field.value.length>max?"Der Text ist zu lang (maximal "+max+" Zeichen).":"";
  message.hidden=!error||!validate;message.textContent=validate?error:"";
  if(validate&&error){surface.focus();return false;}return true;
 };
 editors.set(root,{sync});
 function setKind(kind){
  const selection=restore(),r=selection.getRangeAt(0),start=rowAt(r.startContainer),end=rowAt(r.endContainer);
  const rows=[...surface.querySelectorAll(":scope > [data-rich-row]")];
  let a=rows.indexOf(start),b=rows.indexOf(end);if(a<0)a=0;if(b<a)b=a;
  const chosen=rows.slice(a,b+1);let last=null;
  for(const [i,old] of chosen.entries()){
   const body=bodyOf(old),fragment=doc.createDocumentFragment();
   while(body.firstChild)fragment.append(body.firstChild);
   const row=createRow(doc,kind===rowKind(old)?"plain":kind,fragment,false,i+1,{indent:old.dataset.richIndent||""});old.replaceWith(row);last=row;
  }
  if(last)caret(bodyOf(last),true);sync();
 }
 const commands={bold:"bold",italic:"italic",underline:"underline",strike:"strikeThrough"};
 function command(cmd){
  if(commands[cmd]){
   restore();if(typeof doc.execCommand==="function"){doc.execCommand("styleWithCSS",false,false);doc.execCommand(commands[cmd],false,null);}
   remember();sync();return;
  }
  if(["heading","bullet","number","check"].includes(cmd))setKind(cmd);
 }
 root.querySelectorAll("[data-rich-command]").forEach(btn=>{
  btn.addEventListener("pointerdown",remember);
  btn.addEventListener("mousedown",e=>e.preventDefault());
  btn.addEventListener("click",()=>command(btn.dataset.richCommand));
 });
 surface.addEventListener("keyup",remember);surface.addEventListener("pointerup",remember);surface.addEventListener("focusout",remember);
 surface.addEventListener("input",()=>{remember();sync();});
 surface.addEventListener("change",e=>{if(e.target.matches("input[type=checkbox]"))sync();});
 surface.addEventListener("keydown",e=>{
  if((e.ctrlKey||e.metaKey)&&!e.altKey){const cmd={b:"bold",i:"italic",u:"underline"}[e.key.toLowerCase()];if(cmd){e.preventDefault();command(cmd);return;}}
  if(e.key!=="Enter"||e.ctrlKey||e.metaKey||e.isComposing)return;
  const selection=win.getSelection();if(!selection?.rangeCount)return;
  const r=selection.getRangeAt(0),row=rowAt(r.startContainer);if(!row||!inside(r))return;
  if(row!==rowAt(r.endContainer))return;
  const body=bodyOf(row),kind=rowKind(row);if(!body.contains(r.startContainer)||!body.contains(r.endContainer))return;
  e.preventDefault();
  if(!body.textContent.trim()&&kind!=="plain"){const next=createRow(doc);row.replaceWith(next);caret(bodyOf(next));sync();return;}
  r.deleteContents();
  const tail=doc.createRange();tail.selectNodeContents(body);tail.setStart(r.startContainer,r.startOffset);
  const fragment=tail.extractContents();
  if(!body.textContent&&!body.querySelector("br"))body.append(doc.createElement("br"));
  const nextKind=e.shiftKey?"plain":kind==="heading"?"plain":kind;
  const next=createRow(doc,nextKind,fragment,false,(parseInt(row.querySelector(".tp-rich-bullet")?.textContent)||0)+1,{indent:row.dataset.richIndent||"",marker:row.dataset.richListMarker||"-"});
  row.after(next);caret(bodyOf(next));sync();
 });
 // Paste text only; pasted HTML and dropped files cannot enter the editor.
 surface.addEventListener("paste",e=>{
  e.preventDefault();const text=(e.clipboardData?.getData("text/plain")||"").replace(/\r\n?/g,"\n");if(!text)return;
  // Do not let native HTML insertion collapse whitespace or create untrusted markup.
  remember();const sel=restore(),r=sel.getRangeAt(0);
  // A fresh empty row contains a placeholder BR; do not turn it into a leading newline.
  const row=rowAt(r.startContainer),body=bodyOf(row);
  if(body&&body.contains(r.startContainer)&&body.contains(r.endContainer)&&body.childNodes.length===1&&body.firstChild.nodeName==="BR")r.selectNodeContents(body);
  r.deleteContents();
  const node=doc.createTextNode(text);r.insertNode(node);r.setStartAfter(node);r.collapse(true);
  sel.removeAllRanges();sel.addRange(r);remember();sync();
 });
 surface.addEventListener("drop",e=>e.preventDefault());
 sync();
}
