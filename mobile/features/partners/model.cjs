'use strict';
const access=require('../access/model.cjs'),m=require('./movements.cjs');
const {getResult}=require('../sales/result.cjs');
const check=(v,msg)=>{if(!v)throw Error(msg);};
const accounts=o=>o?.partnerAccounts??[];
const canSnapshot=p=>!!p&&p.capital==null&&!(p.withdrawn??0)&&!(p.capitalMovements??[]).length;
const accountOf=(o,id)=>accounts(o).find(x=>x.id===id);
const canManage=(o,uid)=>access.can(o,uid,'company.partners.manage');
const canRead=(o,uid)=>canManage(o,uid)||access.can(o,uid,'company.partners.view');
const organisations=s=>access.companies(s).filter(o=>canRead(o,s.session));
function requireOrg(s,orgId){const o=access.orgOf(s,orgId);check(canManage(o,s.session),'Gestion des comptes partenaires non autorisée.');return o;}
const patch=(s,orgId,changes)=>({...s,organisations:s.organisations.map(o=>o.id===orgId?{...o,...changes}:o)});
const normalize=x=>String(x).trim().normalize('NFC').toLocaleLowerCase('fr');
function create(s,orgId,input){
 const o=requireOrg(s,orgId),name=m.value(input.name,70,'le nom du partenaire',2);
 check(m.validId(input.id)&&!accountOf(o,input.id),'Ce compte existe déjà.');
 check(!accounts(o).some(a=>normalize(a.name)===normalize(name)),'Un compte de ce nom existe déjà.');
 check(m.validDate(input.date)&&input.date<=m.today(),'Indiquez une date de solde de départ au plus tard aujourd’hui.');
 const a={id:input.id,name,opening:m.positive(input.opening,true),openingDate:input.date,movements:[],createdBy:s.session};
 return patch(s,orgId,{partnerAccounts:[...accounts(o),a]});
}
function rename(s,orgId,id,raw){
 const o=requireOrg(s,orgId),a=accountOf(o,id);check(a,'Compte introuvable.');
 const name=m.value(raw,70,'le nom du partenaire',2);
 check(!accounts(o).some(x=>x.id!==id&&normalize(x.name)===normalize(name)),'Un compte de ce nom existe déjà.');
 return patch(s,orgId,{partnerAccounts:accounts(o).map(x=>x.id===id?{...x,name}:x)});
}
function correctOpening(s,orgId,id,input){
 const o=requireOrg(s,orgId),a=accountOf(o,id);check(a,'Compte introuvable.');
 const opening=m.positive(input.opening,true),note=m.value(input.note,300,'le motif de correction');
 const history=a.openingHistory??[];
 check(input.expected===a.opening,'Le capital a changé. Rouvrez le compte avant de corriger.');
 check(m.validId(input.id)&&!history.some(x=>x.id===input.id),'Correction déjà enregistrée.');
 check(opening!==a.opening,'Le capital est inchangé.');
 const updated={...a,opening,openingHistory:[...history,{id:input.id,before:a.opening,after:opening,date:m.today(),note,by:s.session}]};
 const result=patch(s,orgId,{partnerAccounts:accounts(o).map(x=>x.id===id?updated:x)});
 ledger(access.orgOf(result,orgId),id);
 return result;
}
function createAndLink(s,orgId,fid,bid,personId,input){
 const {p,b}=bandContext(s,orgId,fid,bid,personId);
 check(!p.partnerLink,'Ce participant possède déjà un compte lié.');
 const next=create(s,orgId,{...input,name:input.name,opening:input.opening,date:input.openingDate});
 return link(next,orgId,fid,bid,personId,{accountId:input.id,date:m.today(),includePrevious:input.includePrevious===true,useBalance:p.capital==null});
}
function changeGlobal(s,orgId,id,input,reverseId=null){
 const o=requireOrg(s,orgId),a=accountOf(o,id);check(a,'Compte introuvable.');
 const rows=a.movements??[], next=reverseId?m.reverse(rows,reverseId,input,s.session):m.movement(rows,input,s.session);
 check(next.date>=a.openingDate,'Le mouvement ne peut pas précéder la date du solde de départ.');
 const updated={...a,movements:[...rows,next]};
 const nextOrg={...o,partnerAccounts:accounts(o).map(x=>x.id===id?updated:x)};
 ledger(nextOrg,id);
 return patch(s,orgId,{partnerAccounts:nextOrg.partnerAccounts});
}
function bandContext(s,orgId,fid,bid,personId){
 const o=access.orgOf(s,orgId),f=o?.farms.find(x=>x.id===fid),b=f?.bands.find(x=>x.id===bid),p=b?.participants?.find(x=>x.id===personId);
 check(p&&b&&!b.archived&&access.canBand(o,s.session,f,b)&&access.can(o,s.session,'band.result')&&access.can(o,s.session,'band.result.finance'),'Bande ou participant non modifiable.');
 return {o,f,b,p};
}
function changeBand(s,orgId,fid,bid,personId,input,reverseId=null){
 const {o,b,p}=bandContext(s,orgId,fid,bid,personId);
 // A participant's global ledger is modified only with explicit financial permission.
 if(p.partnerLink)check(canManage(o,s.session),'Cette opération modifie un compte partenaire. Droit de gestion requis.');
 const rows=p.capitalMovements??[],next=reverseId?m.reverse(rows,reverseId,input,s.session):m.movement(rows,input,s.session);
 check(next.date>=b.arrivalDate,'La date précède le début de cette bande.');
 if(p.partnerLink){const a=accountOf(o,p.partnerLink.accountId);check(a&&next.date>=a.openingDate,'La date précède le solde de départ du compte.');}
 const updated=access.updateBand(s,orgId,fid,bid,current=>({...current,participants:current.participants.map(x=>x.id===personId?{...x,capitalMovements:[...rows,next]}:x)}),'band.result.finance');
 if(p.partnerLink)ledger(access.orgOf(updated,orgId),p.partnerLink.accountId);
 return updated;
}
function link(s,orgId,fid,bid,personId,input){
 const {o,b,p}=bandContext(s,orgId,fid,bid,personId);requireOrg(s,orgId);
 const a=accountOf(o,input.accountId);check(a,'Choisissez un compte de cette entreprise.');
 check(!p.partnerLink,'Ce participant possède déjà un compte lié.');
 check(!b.participants.some(x=>x.id!==personId&&x.partnerLink?.accountId===a.id),'Ce compte est déjà associé à un participant de cette bande.');
 check(m.validDate(input.date)&&input.date>=a.openingDate,'La date de liaison précède le solde de départ.');
 check(input.date<=m.today(),'La liaison ne peut pas commencer dans le futur.');
 const current=ledger(o,a.id,input.date).confirmedBalance;
 const partnerLink={accountId:a.id,linkedAt:input.date,linkedBy:s.session,withdrawalBaseline:input.includePrevious===true?0:p.withdrawn??0,
  excludedMovementIds:(p.capitalMovements??[]).filter(x=>input.includePrevious!==true||x.date<a.openingDate).map(x=>x.id)};
 const capital=input.useBalance===true&&canSnapshot(p)&&current>=0?current:p.capital;
 const result=access.updateBand(s,orgId,fid,bid,x=>({...x,participants:x.participants.map(row=>row.id===personId?{...row,partnerLink,...(capital!==undefined?{capital}:{})}:row)}),'band.result.finance');
 ledger(access.orgOf(result,orgId),a.id);
 return result;
}
function unlink(s,orgId,fid,bid,personId){
 const {o,b,p}=bandContext(s,orgId,fid,bid,personId);requireOrg(s,orgId);
 const l=p.partnerLink;check(l,'Aucun compte lié.');
 check((p.withdrawn??0)===l.withdrawalBaseline&&(p.capitalMovements??[]).every(x=>l.excludedMovementIds.includes(x.id)),
  'Ce compte a déjà reçu des mouvements de cette bande. L’association est conservée pour protéger l’historique.');
 return access.updateBand(s,orgId,fid,bid,x=>({...x,participants:x.participants.map(row=>{if(row.id!==personId)return row;const {partnerLink,...rest}=row;return rest;})}),'band.result.finance');
}
function ledger(o,id,asOf=m.today()){
 const a=accountOf(o,id);check(a,'Compte introuvable.');
 let rows=[...(a.movements??[]).map(x=>({...x,key:'global/'+x.id,origin:'Compte global',delta:m.signed(x),editable:true}))],pending=0,linkedBands=0;
 for(const f of o.farms)for(const b of f.bands??[]){
  const people=(b.participants??[]).filter(p=>p.partnerLink?.accountId===id);
  if(!people.length)continue;
  linkedBands++;
  for(const p of people){
   const l=p.partnerLink,origin=f.name+' / '+b.name,key=f.id+'/'+b.id+'/'+p.id;
   const withdrawn=(p.withdrawn??0)-l.withdrawalBaseline;
   if(withdrawn)rows.push({key:key+'/withdrawal',date:l.linkedAt,label:withdrawn>0?'Retraits cumulés depuis la liaison':'Rectification des retraits',origin,delta:-withdrawn});
   for(const x of p.capitalMovements??[])if(!l.excludedMovementIds.includes(x.id))rows.push({...x,key:key+'/'+x.id,origin,delta:m.signed(x),farmId:f.id,bandId:b.id,personId:p.id});
   // One derived result per linked participant. Finalization replaces the estimate;
   // neither a second credit nor a cash movement is created.
   try{
    const r=getResult(b),individual=r.participants.find(x=>x.id===p.id);
    const closing=b.archivedAt?.slice(0,10)??l.linkedAt;
    const final=b.archived&&b.live===0&&!r.provisoire&&r.ecartAttribution===0&&!!individual;
    if(final&&closing<=asOf){
     rows.push({key:key+'/result',date:closing,label:individual.resultat>=0?'Bénéfice de la bande':'Perte de la bande',origin,delta:individual.resultat,result:true});
     continue;
    }
    // Current estimate, not a reconstructed historical accounting statement.
    if(asOf>=m.today()&&b.arrivalDate<=m.today()&&l.linkedAt<=m.today()&&a.openingDate<=m.today()&&(!final||closing<=asOf)&&r.ecartAttribution===0&&individual&&individual.resultat!==0){
     rows.push({key:key+'/result',date:m.today(),label:individual.resultat>0?'Bénéfice provisoire de la bande':'Perte provisoire de la bande',origin,delta:individual.resultat,result:true,provisional:true,missingPrices:r.chargesSansPrix});
    }
   }catch{}
   pending++;
  }
 }
 rows=rows.sort((a,b)=>b.date.localeCompare(a.date)||a.key.localeCompare(b.key)).map(x=>({...x,scheduled:x.date>asOf}));
 const posted=rows.filter(x=>!x.scheduled),future=rows.length-posted.length;
 const income=posted.filter(x=>x.delta>0).reduce((v,x)=>m.add(v,x.delta),0),outgoing=posted.filter(x=>x.delta<0).reduce((v,x)=>m.add(v,-x.delta),0);
 const provisionalResult=posted.filter(x=>x.provisional).reduce((v,x)=>m.add(v,x.delta),0);
 const balance=m.add(m.add(a.openingDate<=asOf?a.opening:0,income),-outgoing);
 return {account:a,rows,income,outgoing,balance,confirmedBalance:m.add(balance,-provisionalResult),provisionalResult,pending,linkedBands,future,asOf};
}
function commonLabels(o,direction){
 const saved=accounts(o).flatMap(a=>a.movements??[]).concat(o.farms.flatMap(f=>f.bands.flatMap(b=>(b.participants??[]).filter(p=>p.partnerLink).flatMap(p=>p.capitalMovements??[]))));
 return [...new Set([...m.labels[direction],...saved.filter(x=>x.direction===direction&&!x.reverses).map(x=>x.label)])];
}
function validOpeningHistory(a){
 const h=a.openingHistory;
 if(h===undefined)return true;
 return Array.isArray(h)&&new Set(h.map(x=>x?.id)).size===h.length&&h.every((x,i)=>x&&m.validId(x.id)&&Number.isSafeInteger(x.before)&&x.before>=0&&Number.isSafeInteger(x.after)&&x.after>=0&&x.before!==x.after&&m.validDate(x.date)&&typeof x.note==='string'&&x.note.trim().length>0&&x.note.length<=300&&typeof x.by==='string'&&(!i||h[i-1].after===x.before))&&(!h.length||h.at(-1).after===a.opening);
}
function validateOrganisation(o){
 const list=o.partnerAccounts===undefined?[]:o.partnerAccounts;
 if(!Array.isArray(list)||new Set(list.map(x=>x?.id)).size!==list.length||!list.every(a=>a&&m.validId(a.id)&&typeof a.name==='string'&&a.name.trim().length>=2&&a.name.length<=70&&Number.isSafeInteger(a.opening)&&a.opening>=0&&m.validDate(a.openingDate)&&typeof a.createdBy==='string'&&m.validMovements(a.movements)&&validOpeningHistory(a)))return false;
 for(const f of o.farms??[]){if(!f||!Array.isArray(f.bands))return false;
  for(const b of [...f.bands,...(Array.isArray(f.trashedBands)?f.trashedBands:[]).map(t=>t?.band)]){
  if(!b||!Array.isArray(b.participants))continue;
  const ids=new Set();for(const p of b.participants??[]){
   if(!p)continue;
   if(p.capitalMovements!==undefined&&!m.validMovements(p.capitalMovements))return false;
   const l=p.partnerLink;if(l!==undefined){
    if(!l||!accountOf(o,l.accountId)||ids.has(l.accountId)||!m.validDate(l.linkedAt)||typeof l.linkedBy!=='string'||!Number.isSafeInteger(l.withdrawalBaseline)||l.withdrawalBaseline<0||!Array.isArray(l.excludedMovementIds)||l.excludedMovementIds.some(id=>!(p.capitalMovements??[]).some(x=>x.id===id)))return false;
    ids.add(l.accountId);
   }
  }
 }}
 return true;
}
module.exports={accounts,accountOf,canSnapshot,canManage,canRead,organisations,create,rename,correctOpening,createAndLink,changeGlobal,changeBand,link,unlink,ledger,commonLabels,validateOrganisation};
