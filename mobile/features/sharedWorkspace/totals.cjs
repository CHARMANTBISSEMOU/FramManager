'use strict';
const sales=require('../sales/model.cjs');
function dailyTotals(rows,kind,through,draft){
 const days=new Map(rows.filter(r=>r.kind===kind&&r.date<=through).map(r=>[r.date,r.payload]));
 if(draft)days.set(through,draft);
 let sacks=0,deaths=0,quantity=0,net=0,partial=false;
 for(const p of days.values()){
  if(kind==='report'){
   for(const field of ['deaths','sacks']){
    const raw=p[field];
    if(raw===null||raw===undefined||String(raw).trim()==='')continue;
    const n=Number(String(raw).replace(',','.'));
    if(!Number.isFinite(n)||n<0){partial=true;continue;}
    if(field==='sacks')sacks+=n;else deaths+=n;
   }
  }else if(kind==='sale'){
   try{const computed=sales.compute(p.lines??[],{partial:true});quantity+=computed.quantity;net+=computed.net;if(computed.lines.length!==(p.lines??[]).filter(line=>line.label||line.quantity||line.unitPrice).length)partial=true;}catch{partial=true;}
  }
 }
 return {sacks:Math.round(sacks*1000)/1000,deaths,quantity,net,partial};
}
module.exports={dailyTotals};
