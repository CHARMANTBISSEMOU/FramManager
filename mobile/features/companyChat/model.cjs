'use strict';
const a=require('../access/model.cjs');
const canRead=(state,orgId)=>!!a.memberOf(a.orgOf(state,orgId),state.session);
function canSendReport(state,{orgId,farmId,bandId}){
 const o=a.orgOf(state,orgId), farm=o?.farms?.find(f=>f.id===farmId), band=farm?.bands.find(b=>b.id===bandId);
 return a.can(o,state.session,'band.result.export')&&a.can(o,state.session,'band.result')&&a.canBand(o,state.session,farm,band);
}
const rooms=state=>a.companies(state).map(({id,name})=>({id,name}));
const okId=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{8,80}$/.test(s);
const safePdfName=s=>{
 const clean=String(s??'').replace(/[<>:"|?*\\/\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,' ').trim().slice(0,115);
 return clean.replace(/\.pdf$/i,'').trim() ? clean.replace(/\.pdf$/i,'')+'.pdf':'Document.pdf';
};
function history(state,orgId){
 if(!canRead(state,orgId))throw new Error('Conversation non autorisée.');
 return (a.orgOf(state,orgId).companyChat??[]).filter(x=>x.type!=='context');
}
function add(state,orgId,input,now=new Date()){
 history(state,orgId);const messages=a.orgOf(state,orgId).companyChat??[],member=a.memberOf(a.orgOf(state,orgId),state.session);
 if(!okId(input.id))throw new Error('Identifiant invalide.');
 const text=String(input.text??'').trim();
 if((!!text)===!!input.pdf||text.length>2000)throw new Error('Saisissez un message de 1 à 2 000 caractères ou joignez un PDF.');
 if(input.pdf&&input.pdf.key!==input.id+'.pdf')throw new Error('Pièce jointe invalide.');
 const body=text?{type:'text',text}:{type:'pdf',pdf:{key:input.pdf.key,name:safePdfName(input.pdf.name)}};
 const existing=messages.find(x=>x.id===input.id);
 if(existing){
  if(existing.authorId===member.id&&existing.type===body.type&&existing.text===body.text&&existing.pdf?.name===body.pdf?.name)return state;
  throw new Error('Identifiant de message déjà utilisé.');
 }
 const next={id:input.id,authorId:member.id,authorName:(state.localProfile?.id===member.id?state.localProfile.name:null)??member.name??'Membre',at:now.toISOString(),...body};
 return {...state,organisations:state.organisations.map(o=>o.id===orgId?{...o,companyChat:[...messages,next]}:o)};
}
// Trust only the private cache root and the exact Print folder used by Expo Print.
function validPdfUri(uri,cacheUri){
 const prefix=typeof cacheUri==='string'?cacheUri.replace(/\/+$/,'')+'/':'';
 if(!prefix.startsWith('file:///')||typeof uri!=='string'||!uri.startsWith(prefix))return false;
 const leaf=uri.slice(prefix.length);
 return /^(?:Print\/)?[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,160}\.pdf$/.test(leaf);
}
module.exports={canRead,canSendReport,rooms,history,add,validPdfUri,safePdfName,okId};
