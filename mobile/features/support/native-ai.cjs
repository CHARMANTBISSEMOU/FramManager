'use strict';
const PROVIDERS=['gemini','grok','cerebras'];
const ID=/^[a-f0-9]{32}$/,MODEL=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,159}$/;
const labelOk=x=>typeof x==='string'&&/^[\p{L}\p{M}\p{N} ._-]{2,64}$/u.test(x);
const secretOk=x=>typeof x==='string'&&/^[!#-~]{12,1024}$/.test(x)&&!/[\s"\\]/.test(x);
function safeOrigin(value){
 try{const u=new URL(value);if(u.protocol==='https:'&&u.origin===value&&u.hostname.includes('.')&&!/^\d+(?:\.\d+){3}$/.test(u.hostname)&&!u.hostname.endsWith('.local'))return value;}catch{}
 return null;
}
function keyMetadata(x){
 if(!ID.test(x?.id??'')||!PROVIDERS.includes(x.provider)||!labelOk(x.label)||typeof x.active!=='boolean')throw Error('Configuration IA reçue invalide.');
 return {id:x.id,provider:x.provider,label:x.label,active:x.active,model:MODEL.test(x.model??'')?x.model:null,lastTestStatus:['ok','failed'].includes(x.lastTestStatus)?x.lastTestStatus:null};
}
function keys(data){
 if(!Array.isArray(data?.keys)||data.keys.length>1000)throw Error('Configuration IA reçue invalide.');
 const purposes=data.purposes??{};
 return data.keys.map(keyMetadata).map(x=>({...x,purposes:['incidents','avicole'].filter(k=>purposes[k]===x.id)}));
}
function models(data){
 if(!Array.isArray(data?.models)||data.models.length>240||data.models.some(x=>!MODEL.test(x?.id??'')))throw Error('Catalogue invalide.');
 return [...new Set(data.models.map(x=>x.id))];
}
module.exports={PROVIDERS,ID,MODEL,labelOk,secretOk,safeOrigin,keys,models};
