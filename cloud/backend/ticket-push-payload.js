// Ticket delivery is limited to creation and acceptance, with database-validated recipients.
export const ticketPushPriorities=Object.freeze({low:"🟢 Niedrig",normal:"🔵 Normal",high:"🟠 Hoch",urgent:"🔴 Dringend"});
const oneLine=(value,limit)=>String(value??"").replace(/\s+/gu," ").trim().slice(0,limit);
export function formatTicketPush(ticket,appUrl,tag){
 const id=String(ticket?.id??""),company=oneLine(ticket?.company,140),title=oneLine(ticket?.title,200),priority=ticket?.priority,kind=ticket?.kind,actor=oneLine(ticket?.actor,160);
 if(!/^\d+$/.test(id)||!company||!title||!Object.hasOwn(ticketPushPriorities,priority)||!["created","accepted"].includes(kind)||(kind==="accepted"&&!actor))throw Error("Ticket push metadata unavailable");
 const url=new URL(appUrl);url.searchParams.set("ticket",id);
 return {type:"ticket",ticket:{id,company,title,priority,kind,actor},title:kind==="created"?"Neues Ticket":"Ticket übernommen",
  body:"Firma: "+company+"\nTicket: "+title+(kind==="accepted"?"\nÜbernommen von: "+actor:"")+"\nPriorität: "+ticketPushPriorities[priority],url:url.href,tag};
}
export async function loadTicketPush(admin,item,appUrl){
 const {data,error}=await admin.rpc("tp_ticket_push_details",{p_notification:item.id});
 if(error)throw error;
 if(!data||String(data.recipient_id)!==String(item.recipient_id)||String(data.id)!==String(item.ticket_id)||String(data.event_id)!==String(item.event_id))return null;
 return formatTicketPush(data,appUrl,"tp-ticket-event-"+data.event_id);
}
export async function isTicketLinkedTask(admin,task){
 const {data,error}=await admin.from("tp_ticket_task_links").select("ticket_id").eq("entry_id",task.entry_id).eq("owner_id",task.owner_id).maybeSingle();
 if(error)throw error;
 return !!data;
}
