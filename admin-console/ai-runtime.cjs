'use strict';

const {providerTransport}=require('./ai-providers.cjs');
const {createSecretVault}=require('./ai-secret-manager.cjs');
const {createEncryptedVault}=require('./ai-encrypted-vault.cjs');
const {createAiKeys,idOk}=require('./ai-keys.cjs');
const {createAiStore}=require('./ai-store.cjs');
const {createWorker,hypothesisCodes}=require('./incident-worker.cjs');
const {summarize}=require('./diagnostics.cjs');
const DAY=86400000;
const system='Tu classes des incidents logiciels à partir de compteurs anonymes, sans outils. Ne demande ni données personnelles ni journaux bruts. Réponds uniquement avec un objet JSON version:1 et hypotheses:tableau. Chaque élément doit reprendre exactement event, surface et release du signal et ajouter code sélectionné dans les codes autorisés pour cet event. Une hypothèse au plus par signal ; omets les cas douteux. Ne donne ni texte libre, ni cause certaine, ni action à exécuter.';
function configuredAi({env,db,credential,fetchImpl=globalThis.fetch,now=Date.now}){
 if(!env||env.FRAM_ADMIN_AI_KEYS!=='on'||typeof credential?.getAccessToken!=='function')throw new Error('Clés IA désactivées.');
 const store=createAiStore(db,{now});
 const mode=env.FRAM_ADMIN_AI_VAULT_MODE??'secret-manager';
 if(!['secret-manager','firestore-encrypted'].includes(mode))throw Error('Mode de coffre invalide.');
 const keyVault=mode==='firestore-encrypted'?createEncryptedVault({db,projectId:env.FRAM_ADMIN_FIREBASE_PROJECT_ID,masterKey:env.FRAM_ADMIN_AI_VAULT_MASTER_KEY}):createSecretVault({projectId:env.FRAM_ADMIN_AI_VAULT_PROJECT_ID,getAccessToken:()=>credential.getAccessToken(),fetchImpl});
 const transport=providerTransport(fetchImpl);
 const maxKeys=env.FRAM_ADMIN_AI_MAX_KEYS===undefined?256:Number(env.FRAM_ADMIN_AI_MAX_KEYS);
 return {store,keys:createAiKeys({store,vault:keyVault,transport,now,maxKeys}),transport};
}
const allowedStatus=new Set(['analyse','reponse-invalide','indisponible']);
function createIncidentJob({env,db,ai,now=Date.now}){
 if(env.FRAM_ADMIN_AI_ANALYSIS!=='on')return null;
 const keyId=env.FRAM_ADMIN_AI_ANALYSIS_KEY_ID, dailyLimit=Number(env.FRAM_ADMIN_AI_DAILY_LIMIT??'4');
 if(!idOk(keyId)||!Number.isInteger(dailyLimit)||dailyLimit<1||dailyLimit>24)throw new Error('Analyse IA sans clé ou plafond valide.');
 const diagnostics=db.collection('frammanagerAdminDiagnostics');
 let running=false;
 return {
  async run(){
   if(running)return {status:'en-cours'};
   running=true;
   try{
    const source=(await diagnostics.doc('summary').get()).data();
    const windowEnd=source?.generatedAt?.toMillis?.(), age=now()-windowEnd;
    if(!Number.isSafeInteger(windowEnd)||age<0||age>2*DAY)return {status:'sans-source'};
    let consumed=false;
    const worker=createWorker({now,timeoutMs:27000,analyze:async(input,{signal})=>{
     const allowed=Object.fromEntries(input.signals.map(x=>[x.event,hypothesisCodes[x.event]]));
     if(!await ai.store.reserveInference(keyId,{dailyLimit,windowEnd}))throw Error('budget ou fenêtre');
     consumed=true;
     if(signal.aborted)throw Error('annulé');
     return ai.keys.useForAnalysis(keyId,({provider,key,model})=>{
      if(signal.aborted)throw Error('annulé');
      return ai.transport.generate({provider,key,model,system,input:JSON.stringify({signals:input.signals,allowed}),signal});
     });
    }});
    const result=await worker.run(summarize(source.rows));
    if(!consumed)return {status:result.status==='aucun-signal'?result.status:'temporise'};
    if(allowedStatus.has(result.status)){
     // Ne persister qu'un résultat plus récent ; jamais la réponse brute du fournisseur.
     await db.runTransaction(async tx=>{
      const doc=diagnostics.doc('analysis'),p=(await tx.get(doc)).data();
      if(!p||windowEnd>(p.windowEnd??0))tx.set(doc,{windowEnd,generatedAt:new Date(now()),...result});
     });
    }
    return {status:result.status,count:result.incidents.length};
   }finally{running=false;}
  }
 };
}
module.exports={configuredAi,createIncidentJob};
