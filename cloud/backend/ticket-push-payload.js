// Only database-derived company, title and priority enter the visible ticket push.
export const ticketPushPriorities=Object.freeze({low:"🟢 Niedrig",normal:"🔵 Normal",high:"🟠 Hoch",urgent:"🔴 Dringend"});
const oneLine=(value,limit)=>String(value??"").replace(/\s+/gu," ").trim().slice(0,limit);
export function formatTicketPush(ticket,companyName,appUrl,tag){
 const id=String(ticket?.id??"");
 const company=oneLine(companyName,140),title=oneLine(ticket?.title,200),priority=ticket?.priority;
 if(!/^\d+$/.test(id)||!company||!title||!Object.hasOwn(ticketPushPriorities,priority))throw Error("Ticket push metadata unavailable");
 const url=new URL(appUrl);
 url.searchParams.set("ticket",id);
 return {type:"ticket",ticket:{id,company,title,priority},title:company,
  body:title+"\nPriorität: "+ticketPushPriorities[priority],url:url.href,tag};
}
export async function loadTicketPush(admin,ticketId,appUrl,tag){
 const {data:ticket,error}=await admin.from("tp_tickets").select("id,title,priority,company_id").eq("id",ticketId).maybeSingle();
 if(error||!ticket)throw error||Error("Ticket push ticket unavailable");
 const {data:company,error:companyError}=await admin.from("tp_companies").select("name").eq("id",ticket.company_id).maybeSingle();
 if(companyError||!company)throw companyError||Error("Ticket push company unavailable");
 return formatTicketPush(ticket,company.name,appUrl,tag);
}
export async function loadLinkedTicketPush(admin,task,appUrl){
 const {data:link,error}=await admin.from("tp_ticket_task_links").select("ticket_id").eq("entry_id",task.entry_id).eq("owner_id",task.owner_id).maybeSingle();
 if(error)throw error;
 if(!link)return null;
 return loadTicketPush(admin,link.ticket_id,appUrl,"tp-ticket-reminder-"+task.entry_id);
}
