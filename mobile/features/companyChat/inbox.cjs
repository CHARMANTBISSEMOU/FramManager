'use strict';
const c=require('./context.cjs'),a=require('../access/model.cjs'),general=require('./model.cjs');
const MAX_READ_KEYS=2500;
const scopeKey=(value,mode)=>mode+'/'+c.scopeId(value);
const readIdentity=(mode,session,uid)=>mode==='local'?(session?'local-'+session:null):(uid?'online-'+uid:null);
function scopes(state,directory,uid){
 const local=a.companies(state),owned=new Set(local.map(o=>o.id)),result=[];
 for(const org of local){
  result.push({orgId:org.id,companyName:org.name,mode:'local-general',key:'local-general/'+org.id,reader:readIdentity('local',state.session),arrivalDate:''});
  for(const s of c.localScopes(state,org.id)){
   result.push({...s,companyName:org.name,mode:'local',key:scopeKey(s,'local'),reader:readIdentity('local',state.session)});
   if(uid&&org.owner===state.session&&org.directoryOnlineUid===uid)
    result.push({...s,companyName:org.name,mode:'owner',key:scopeKey(s,'owner'),reader:readIdentity('owner',state.session,uid),uid});
  }
 }
 if(uid&&directory?.uid===uid){
  for(const member of directory.sent??[]){
   if(member.status!=='accepted'||!member.grant||owned.has(member.orgId))continue;
   for(const s of c.remoteScopes(member))result.push({...s,companyName:member.companyName,mode:'member',key:scopeKey(s,'member'),reader:readIdentity('member',state.session,uid),uid});
  }
 }
 return result.sort((x,y)=>y.arrivalDate.localeCompare(x.arrivalDate)||x.key.localeCompare(y.key));
}
function item(s,m){
 try{
  if(s.mode==='local-general'){if(!general.okId(m.id)||!Number.isFinite(Date.parse(m.at))||!['text','pdf'].includes(m.type))return null;return {...m,writerLabel:m.authorName,text:m.type==='pdf'?'PDF · '+m.pdf?.name:m.text,scope:s,key:s.key+'/'+m.id,own:m.authorId===s.reader?.slice(6)};}
  if(c.scopeId(m.context)!==c.scopeId(s)||!c.validDay({band:{arrivalDate:s.arrivalDate}},m.context)||!c.validMessageId(m.id)||!Number.isFinite(Date.parse(m.at)))return null;
  return {...m,scope:s,key:s.key+'/'+m.id,own:s.mode==='local'?m.authorId===s.reader?.slice(6):m.writerUid===s.uid};
 }catch{return null;}
}
function entries(state,allowed,remote,read){
 const result=[];
 for(const s of allowed){
  let messages;
  if(s.mode==='local-general'){try{messages=general.history(state,s.orgId).slice(-40);}catch{messages=[];}}
  else if(s.mode==='local'){try{messages=c.localHistory(state,s).slice(-20).map(m=>({...m,writerLabel:m.authorName}));}catch{messages=[];}}
  else messages=remote[s.key]?.rows??[];
  for(const m of messages){const row=item(s,m);if(row)result.push({...row,unread:!row.own&&!read[s.reader]?.has(row.key)});}
 }
 return result.sort((x,y)=>Date.parse(y.at)-Date.parse(x.at)||y.key.localeCompare(x.key));
}
function nextBatch(keys,cursor=0,priority=null,take=2){
 if(!keys.length)return {keys:[],cursor:0};
 const selected=priority&&keys.includes(priority)?[priority]:[];
 let visited=0;
 while(selected.length<Math.min(take,keys.length)&&visited<keys.length){
  const key=keys[cursor%keys.length];cursor=(cursor+1)%keys.length;visited++;
  if(!selected.includes(key))selected.push(key);
 }
 return {keys:selected,cursor};
}
function readerKey(identity){return 'frammanager.chat.read.v1.'+encodeURIComponent(identity);}
function createReadStore(storage){
 let tail=Promise.resolve();
 const load=async identity=>{
  if(!identity)return [];
  try{const data=JSON.parse(await storage.getItem(readerKey(identity))||'[]');return Array.isArray(data)?data.filter(x=>typeof x==='string').slice(-MAX_READ_KEYS):[];}catch{return [];}
 };
 function read(identity){return tail.catch(()=>{}).then(()=>load(identity));}
 function mark(identity,keys){
  if(!identity||!keys?.length)return read(identity);
  const task=tail.catch(()=>{}).then(async()=>{
   const old=await load(identity),next=[...new Set([...old,...keys])].slice(-MAX_READ_KEYS);
   if(next.length!==old.length||next.some((v,i)=>v!==old[i]))await storage.setItem(readerKey(identity),JSON.stringify(next));
   return next;
  });
  tail=task;return task;
 }
 return {read,mark};
}
async function refreshScope(api,s,previous){
 if(previous?.status==='ready'){
  const newest=await api.list(s,s.uid,1);
  const latest=previous.rows.at(-1);
  if(!newest.length&&!latest||newest[0]?.id===latest?.id&&newest[0]?.at===latest?.at)return {status:'ready',rows:previous.rows};
 }
 const rows=await api.list(s,s.uid,20);
 return {status:'ready',rows:rows.filter(m=>!!item(s,m))};
}
module.exports={scopes,scopeKey,readIdentity,item,entries,nextBatch,createReadStore,refreshScope};
