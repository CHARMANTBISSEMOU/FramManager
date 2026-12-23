"use strict";
// One global reservation per inference, before calling the provider.
// Store only calendar bucket and count. No questions, identities or provider secrets.
const DAY=86400000;
function sharedBudget({db,limit=100,now=Date.now}){
 if(!db?.runTransaction||!Number.isSafeInteger(limit)||limit<1||limit>1000)throw Error("Plafond IA invalide");
 return async function reserve(){
  const day=Math.floor(now()/DAY);
  if(!Number.isSafeInteger(day)||day<0)throw Error("Horloge invalide");
  const ref=db.collection("poultryPrivate").doc("inference-budget");
  return db.runTransaction(async tx=>{
   const snapshot=await tx.get(ref);
   const current=snapshot.exists?snapshot.data():{day,count:0};
   if(!Number.isSafeInteger(current.day)||!Number.isSafeInteger(current.count)||current.count<0||current.day>day)throw Error("Compteur IA incohérent");
   const count=current.day===day?current.count:0;
   if(count>=limit)return false;
   tx.set(ref,{day,count:count+1});
   return true;
  });
 };
}
module.exports={sharedBudget};
