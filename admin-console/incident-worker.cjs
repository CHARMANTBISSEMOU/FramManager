'use strict';

const categories=Object.freeze({
 'startup-failed':Object.freeze({label:'Échecs de démarrage',threshold:3,codes:Object.freeze(['startup-regression','runtime-incompatible'])}),
 'storage-read-failed':Object.freeze({label:'Échecs de lecture du stockage',threshold:3,codes:Object.freeze(['storage-unavailable','storage-migration'])}),
 'storage-write-failed':Object.freeze({label:'Échecs d’écriture du stockage',threshold:3,codes:Object.freeze(['storage-unavailable','storage-quota'])}),
 'sync-deferred':Object.freeze({label:'Synchronisations reportées',threshold:8,codes:Object.freeze(['network-intermittent','service-unavailable'])}),
 'sync-conflict':Object.freeze({label:'Conflits de synchronisation',threshold:4,codes:Object.freeze(['concurrent-update','version-mismatch'])}),
 'sync-verification-failed':Object.freeze({label:'Preuves distantes de synchronisation non confirmées',threshold:1,codes:Object.freeze(['remote-proof-mismatch','service-unavailable'])}),
 'auth-denied':Object.freeze({label:'Accès refusés',threshold:8,codes:Object.freeze(['permission-mismatch','session-expired'])}),
 'pdf-failed':Object.freeze({label:'Échecs d’export PDF',threshold:3,codes:Object.freeze(['rendering-unavailable','storage-quota'])}),
 'update-failed':Object.freeze({label:'Échecs de mise à jour',threshold:3,codes:Object.freeze(['network-intermittent','runtime-incompatible'])}),
 'push-delivery-unconfirmed':Object.freeze({label:'Remises de notification non confirmées',threshold:3,codes:Object.freeze(['network-intermittent','service-unavailable'])})
});
const labels=Object.freeze({
 'startup-regression':'régression possible au démarrage',
 'runtime-incompatible':'compatibilité du logiciel à vérifier',
 'storage-unavailable':'stockage possiblement indisponible',
 'storage-migration':'migration des données à vérifier',
 'storage-quota':'espace ou quota de stockage à vérifier',
 'network-intermittent':'connexion réseau possiblement instable',
 'service-unavailable':'service possiblement indisponible',
 'concurrent-update':'modifications concurrentes possibles',
 'version-mismatch':'écart de version des données à vérifier',
 'remote-proof-mismatch':'preuve de sauvegarde distante incohérente à vérifier',
 'permission-mismatch':'habilitations à vérifier',
 'session-expired':'expiration de session possible',
 'rendering-unavailable':'moteur de rendu possiblement indisponible'
});
const events=Object.freeze(Object.keys(categories));
const surfaces=Object.freeze(['mobile','admin','server']);
const releases=Object.freeze(['stable','preview','unknown']);
const hypothesisCodes=Object.freeze(Object.fromEntries(events.map(event=>[event,categories[event].codes])));
const maxSignals=8, maxEvents=10000, groupCooldownMs=15*60_000, runCooldownMs=60_000;
const enumObject=(object,wanted)=>{
 if(!object||typeof object!=='object'||Array.isArray(object))return null;
 let x;try{x=Object.getOwnPropertyDescriptors(object);}catch{return null;}
 if(Reflect.ownKeys(x).length!==wanted.length||!wanted.every(k=>Object.hasOwn(x,k)&&Object.hasOwn(x[k],'value')))return null;
 return Object.fromEntries(wanted.map(k=>[k,x[k].value]));
};
const closed=row=>row&&events.includes(row.event)&&surfaces.includes(row.surface)&&releases.includes(row.release);
const key=row=>[row.event,row.surface,row.release].join('/');
function read(summary){
 const v=enumObject(summary,['version','total','groups']);
 if(v?.version!==1||!Number.isInteger(v.total)||v.total<0||v.total>maxEvents||
    !Array.isArray(v.groups)||v.groups.length>events.length*surfaces.length*releases.length)
  throw TypeError('Agrégats de diagnostic invalides.');
 const seen=new Set();let total=0;
 const groups=Array.from(v.groups,item=>{
  const row=enumObject(item,['event','surface','release','count']);
  if(!closed(row)||!Number.isInteger(row.count)||row.count<1||row.count>maxEvents||seen.has(key(row)))
   throw TypeError('Groupe de diagnostic invalide.');
  seen.add(key(row));total+=row.count;
  return Object.freeze(row);
 });
 if(total!==v.total)throw TypeError('Total des agrégats invalide.');
 return groups;
}
function readReply(reply,requested){
 const v=enumObject(reply,['version','hypotheses']);
 if(v?.version!==1||!Array.isArray(v.hypotheses)||v.hypotheses.length>requested.length)return null;
 const permitted=new Set(requested.map(key)), results=new Map();
 for(const value of v.hypotheses){
  const row=enumObject(value,['event','surface','release','code']);
  if(!closed(row)||!categories[row.event].codes.includes(row.code)||!permitted.has(key(row))||results.has(key(row)))return null;
  results.set(key(row),row.code);
 }
 return results;
}
function report(status,rows=[],result=null){
 return {version:1,status,incidents:rows.map(({event,surface,release,count})=>{
  const code=result?.get(key({event,surface,release}));
  return {event,surface,release,count,observation:categories[event].label+' : '+count+' occurrence(s).',
   hypothesis:code?{code,texte:'Hypothèse non vérifiée : '+labels[code]+'.'}:null};
 })};
}
function createWorker({analyze,now=Date.now,timeoutMs=8000}={}){
 if(analyze!==undefined&&typeof analyze!=='function')throw TypeError('Adaptateur d’analyse invalide.');
 if(!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>30_000)throw TypeError('Délai d’analyse invalide.');
 let busy=false,lastRun=-Infinity,lastTime=-Infinity;
 const attempts=new Map();
 async function run(summary){
  const all=read(summary);
  if(busy)return report('en-cours');
  const time=now();
  if(!Number.isSafeInteger(time)||time<0||time<lastTime)throw TypeError('Horloge de diagnostic invalide.');
  lastTime=time;
  if(time-lastRun<runCooldownMs)return report('temporise');
  const rows=all.filter(row=>row.count>=categories[row.event].threshold&&
   time-(attempts.get(key(row))??-Infinity)>=groupCooldownMs)
   .sort((a,b)=>b.count-a.count||(key(a)<key(b)?-1:1)).slice(0,maxSignals);
  if(!rows.length)return report('aucun-signal');
  if(!analyze)return report('sans-adaptateur',rows);
  busy=true;lastRun=time;
  for(const row of rows)attempts.set(key(row),time);
  const control=new AbortController();let timer;
  try{
   const result=await Promise.race([
    new Promise((_,reject)=>{timer=setTimeout(()=>{control.abort();reject(Error('délai'));},timeoutMs);}),
    Promise.resolve().then(()=>analyze(Object.freeze({version:1,signals:Object.freeze(rows)}),{signal:control.signal}))
   ]);
   const parsed=readReply(result,rows);
   return parsed?report('analyse',rows,parsed):report('reponse-invalide',rows);
  }catch{return report('indisponible',rows);}
  finally{clearTimeout(timer);busy=false;}
 }
 return {run};
}
function checkedReport(summary,analysis){
 const rows=new Map(read(summary).map(row=>[key(row),row]));
 const notes=[];
 if(!analysis||!['analyse','reponse-invalide','indisponible'].includes(analysis.status)||!Array.isArray(analysis.incidents)||analysis.incidents.length>maxSignals)return notes;
 const seen=new Set();
 for(const i of analysis.incidents){
  if(!closed(i)||!rows.has(key(i))||seen.has(key(i))||rows.get(key(i)).count!==i.count)continue;
  seen.add(key(i));
  const code=i.hypothesis?.code;
  if(!categories[i.event].codes.includes(code)||analysis.status!=='analyse')continue;
  notes.push(categories[i.event].label+' : '+labels[code]+'.');
 }
 return notes;
}
module.exports={createWorker,checkedReport,events,surfaces,releases,hypothesisCodes,maxSignals,groupCooldownMs,runCooldownMs};
