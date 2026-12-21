const productionProjectUrl="https://ilmwoapvcluoravpsrjv.supabase.co";
const productionAppUrl="https://trummcardsgit.github.io/firmenplaner-updates/";
export async function dispatchRewardPush(projectUrl,appUrl,admin,pushServer,sendToUser,logger=console){
 const stats={claimed:0,delivered:0,failed:0};
 if(projectUrl.replace(/\/$/,"")!==productionProjectUrl || appUrl!==productionAppUrl) return stats;
 try {
  const {data,error}=await admin.rpc("tp_claim_bp_xp_reward_push",{p_limit:10});
  if(error) throw error;
  stats.claimed=data?.length||0;
  for(const reward of data||[]){
   try{
    const result=await sendToUser(pushServer,admin,reward.recipient_id,{
     type:"bp-reward",title:"RHTFLOW",body:"Eine Überraschung wartet auf dich!",
     url:productionAppUrl,tag:"rhtflow-bp-reward-"+reward.id
    });
    stats.delivered+=result.sent;
    stats.failed+=result.failed;
   }catch{
    stats.failed++;
    logger.error("Battle Pass reward push delivery failed");
   }
  }
 }catch{
  stats.failed++;
  logger.error("Battle Pass reward push claim failed");
 }
 return stats;
}
