'use strict';
// Builds a candidate from the actual active Firebase source. Refuses to
// replace a full ruleset or to modify unrelated support/backup/chat rules.
const fs=require('node:fs');
const path=require('node:path');
const START='    function directoryJoinPath(id) {';
const END='    match /{document=**} { allow read, write: if false; }';
const SHARED='    function sharedGrant(org) {';
function fragment(value,begin){
 const source=value.replace(/\r\n/g,'\n');
 const start=source.indexOf(begin);
 if(start<0)throw Error('Fragment incomplet : '+begin);
 return source.slice(start).trimEnd()+'\n';
}
function mergeRules(active,join,shared){
 if(typeof active!=='string'||!active.startsWith("rules_version = '2';")||active.includes('\r'))throw Error('Règles actives absentes ou format inattendu.');
 const start=active.indexOf(START),end=active.indexOf(END,start);
 if(start<0||end<0||active.indexOf(START,start+START.length)>=0||active.indexOf(END,end+END.length)>=0)throw Error('Limites ambiguës : ne pas publier.');
 const original=active.slice(start,end);
 if(!active.slice(0,start).includes('match /backupVaults/')||!active.slice(0,start).includes('match /frammanagerPublicDirectoryV1/')||!original.includes('match /frammanagerPublicJoinRequestsV1/'))throw Error('Sections attendues absentes : ne pas publier.');
 const joinText=fragment(join,START);
 const sharedText=fragment(shared,SHARED);
 // Confirm exact supported starting structure: only the old request rules
 // may be replaced, not any unrelated match added after them.
 const matches=[...original.matchAll(/^    match (\/[^\n{]+)\{/gm)].map(m=>m[1]);
 if(!original.includes(SHARED)&&matches.some(m=>!m.startsWith('/frammanagerPublicJoinRequestsV1/')))throw Error('Bloc supplémentaire non reconnu : revue manuelle requise.');
 if(original.includes(SHARED)&&matches.some(m=>!m.startsWith('/frammanagerPublicJoinRequestsV1/')&&!m.startsWith('/frammanagerSharedWorkspacesV1/')))throw Error('Bloc partagé avec règles inconnues : revue manuelle requise.');
 return active.slice(0,start)+joinText+sharedText+active.slice(end);
}
module.exports={mergeRules};
if(require.main===module){
 const [, , input, output]=process.argv;
 if(!input||!output||path.resolve(input)===path.resolve(output))throw Error('Usage : node merge-shared-directory-rules.cjs règles-actives.txt candidat.txt');
 const active=fs.readFileSync(input,'utf8');
 const join=fs.readFileSync(path.join(__dirname,'public-directory-join.rules-fragment.txt'),'utf8');
 const shared=fs.readFileSync(path.join(__dirname,'shared-workspace-records.rules-fragment.txt'),'utf8');
 fs.writeFileSync(output,mergeRules(active,join,shared),{flag:'wx'});
}
