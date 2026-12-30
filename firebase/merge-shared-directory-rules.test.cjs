'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {mergeRules}=require('./merge-shared-directory-rules.cjs');
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
const active=read('support-pilot.rules'),join=read('public-directory-join.rules-fragment.txt'),shared=read('shared-workspace-records.rules-fragment.txt');
const start='    function directoryJoinPath(id) {',end='    match /{document=**} { allow read, write: if false; }';
test('preserves exact active rules before directory requests and final deny-all',()=>{
 const merged=mergeRules(active,join,shared);
 assert.equal(merged.slice(0,merged.indexOf(start)),active.slice(0,active.indexOf(start)));
 assert.equal(merged.slice(merged.indexOf(end)),active.slice(active.indexOf(end)));
 assert.ok(merged.includes('function directoryGrantValid'));
 assert.ok(merged.includes('match /frammanagerSharedWorkspacesV1/'));
 assert.equal(mergeRules(merged,join,shared),merged);
});
test('refuses an unrelated nested extension, unexpected baseline or duplicate boundaries',()=>{
 assert.throws(()=>mergeRules(active.replace(end,'    match /otherSecret/{id} { allow read: if false; }\n'+end),join,shared),/non reconnu/);
 assert.throws(()=>mergeRules(active.replace('match /backupVaults/','match /differentBackups/'),join,shared),/absentes/);
 assert.throws(()=>mergeRules(active.replace(end,end+'\n'+end),join,shared),/ambiguës/);
});
