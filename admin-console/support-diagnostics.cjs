'use strict';
const {summarize,exportPdf}=require('./diagnostics.cjs');
const {checkedReport}=require('./incident-worker.cjs');
const KEY='frammanagerAdminDiagnostics';
const MAX_AGE=48*60*60*1000;
// Source exclusivement écrite par un producteur de confiance. Aucune lecture
// du chat, des journaux bruts, des coffres, ni envoi de données vers un modèle.
function createDiagnosticsReport(db,{now=Date.now}={}){
 if(typeof db?.collection!=='function')throw new TypeError('Source de diagnostics absente.');
 async function current(){
  const d=(await db.collection(KEY).doc('summary').get()).data();
  if(!d)return null;
  const at=d.generatedAt?.toMillis?.(), age=now()-at;
  if(!Number.isSafeInteger(at)||age<0||age>MAX_AGE)return null;
  const summary=summarize(d.rows);
  return {rows:d.rows,summary,at};
 }
 return {
  dashboard:async()=>{
   const input=await current();
   return input?{rows:[{label:'Signaux classés',value:input.summary.total},{label:'Types de signaux recensés',value:input.summary.groups.length}]}:{available:false,rows:[]};
  },
  pdf:async()=>{
   const input=await current();if(!input)return null;
   const analysis=(await db.collection(KEY).doc('analysis').get()).data();
   const notes=analysis?.windowEnd===input.at?checkedReport(input.summary,analysis):[];
   return exportPdf(input.rows,notes);
  }
 };
}
module.exports={createDiagnosticsReport};
