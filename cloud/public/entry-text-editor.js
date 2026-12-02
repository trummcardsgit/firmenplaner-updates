import {mountTicketEditor,syncTicketEditor,ticketEditorMarkup,ticketTextHtml} from "./ticket-text-editor.js";

const PREFIX="⟦RHTFLOW-TEXT:1⟧\n";
const encodePlain=value=>String(value??"").split(/\r?\n/).map(line=>
 line.replace(/[\\*_~\[\]]/g,"\\$&").replace(/^([ \t]*)(?=(?:#{1,3}|[-•]|\d+\.)[ \t])/, "$1\\")
).join("\n");
const isRich=value=>String(value??"").startsWith(PREFIX);
const markup=value=>isRich(value)?String(value).slice(PREFIX.length):encodePlain(value);

export function entryTextHtml(value){
 return ticketTextHtml(markup(value));
}

export function entryPlainText(value,doc=document){
 const host=doc.createElement("div");
 host.innerHTML=entryTextHtml(value);
 return [...host.children].map(row=>row.textContent).join("\n");
}

export function createEntryTextEditor(host,dictationField){
 let root,field,original="",baseline="",transcript="";
 function refresh(value){
  host.innerHTML=ticketEditorMarkup("entry", "Problembeschreibung / Notiz", 20000, value,{required:false});
  root=host.querySelector("[data-ticket-editor]");
  field=root.querySelector("[data-rich-value]");
  mountTicketEditor(root);
 }
 function syncDictation(){
  transcript=entryPlainText(PREFIX+field.value,host.ownerDocument);
  dictationField.value=transcript;
 }
 host.addEventListener("input",()=>{if(field)syncDictation();});
 host.addEventListener("change",()=>{if(field)syncDictation();});
 // The speech recognizer still writes to its existing textarea; append only its
 // new, escaped text to the rich representation rather than flattening the editor.
 dictationField.addEventListener("input",()=>{
  if(!field)return;
  const incoming=dictationField.value;
  const suffix=incoming.startsWith(transcript)?incoming.slice(transcript.length):"";
  if(suffix)refresh(field.value+encodePlain(suffix));
  syncDictation();
 });
 return {
  open(value){
   original=String(value??"");
   refresh(markup(value));
   baseline=field.value;
   syncDictation();
  },
  read(){
   if(!root||!syncTicketEditor(root))return null;
   if(field.value===baseline)return original;
   return entryPlainText(PREFIX+field.value,host.ownerDocument).trim()||root.querySelector(".tp-rich-surface input[type=checkbox]")?PREFIX+field.value:"";
  }
 };
}
