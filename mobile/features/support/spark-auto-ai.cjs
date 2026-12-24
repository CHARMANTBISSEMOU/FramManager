'use strict';
const {PROVIDERS,MODEL,secretOk}=require('./native-ai.cjs');
const ID=/^[a-f0-9]{32}$/;
const validModel=x=>typeof x==='string'&&MODEL.test(x)&&!/(?:^|[-_.])(?:image|video|audio|tts|speech|embed(?:ding)?|live|realtime|search|rerank)(?:[-_.]|$)/i.test(x);
const sf=stringValue=>({stringValue}),iv=n=>({integerValue:String(n)});
const fieldsOfConfig=({enabled,configId,box})=>{
 if(typeof enabled!=='boolean'||!ID.test(configId??''))throw Error('Configuration IA invalide.');
 return {enabled:{booleanValue:enabled},configId:sf(configId),...(enabled?{envelope:{mapValue:{fields:{v:iv(box.v),...Object.fromEntries(['kid','wrapped','iv','tag','data'].map(k=>[k,sf(box[k])]))}}}}:{})};
};
function readConfig(d){
 if(!d)return null;
 const f=d.fields,enabled=f?.enabled?.booleanValue,configId=f?.configId?.stringValue;
 if(typeof enabled!=='boolean'||!ID.test(configId??''))throw Error('Configuration IA non confirmée.');
 const updatedAt=Date.parse(f.updatedAt?.timestampValue);
 if(!Number.isFinite(updatedAt))throw Error('Configuration IA non confirmée.');
 if(!enabled)return {enabled,configId,updatedAt};
 const e=f.envelope?.mapValue?.fields;
 if(Number(e?.v?.integerValue)!==1)throw Error('Enveloppe non valide.');
 const box={v:1,...Object.fromEntries(['kid','wrapped','iv','tag','data'].map(k=>[k,e[k]?.stringValue]))};
 if(Object.values(box).some(v=>v==null))throw Error('Enveloppe non valide.');
 return {enabled,configId,updatedAt,box};
}
function payloadValid(p){
 return p&&Object.keys(p).sort().join(',')==='freeConfirmed,key,model,provider'&&p.freeConfirmed===true&&PROVIDERS.includes(p.provider)&&validModel(p.model)&&secretOk(p.key);
}
function readResult(d,end){
 if(!d)return null;const f=d.fields,stage=f?.stage?.stringValue;
 if(Number(f?.end?.integerValue)!==end||!['claimed','analysed','failed'].includes(stage))throw Error('Analyse non confirmée.');
 const answer=f.answer?.stringValue;
 if(stage==='analysed'&&(typeof answer!=='string'||!answer.trim()||answer.length>6000))throw Error('Analyse non confirmée.');
 return {stage,answer:stage==='analysed'?answer:null};
}
module.exports={fieldsOfConfig,readConfig,payloadValid,readResult,validModel};
