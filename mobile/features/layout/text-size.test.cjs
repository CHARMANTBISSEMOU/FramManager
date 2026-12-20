'use strict';
const assert=require('node:assert/strict'),{test}=require('node:test');
const {levels,levelOf,selectLevel,typography}=require('./text-size.cjs');
const {createLocalState}=require('../storage/local-state.cjs');

test('les cinq tailles sont distinctes et un ancien profil reste standard',()=>{
 assert.equal(levels.length,5);
 assert.equal(levelOf({}).id,'m');
 assert.equal(levelOf({devicePreferences:{textSize:'legacy'}}).id,'m');
 assert.ok(levels.every((row,i)=>!i||row.factor>levels[i-1].factor));
 assert.throws(()=>selectLevel({},'unknown'),/inconnue/);
});
test('modifier les paramètres conserve le réglage après une nouvelle ouverture',async()=>{
 const records=new Map();
 const adapter={getItem:async k=>records.get(k)??null,setItem:async(k,v)=>records.set(k,v)};
 const first=createLocalState(adapter);
 await first.load();
 for(const {id} of levels){
  const saved=await first.commit(s=>selectLevel(s,id));
  assert.equal(levelOf(saved).id,id);
 }
 const after=createLocalState(adapter);
 assert.equal(levelOf(await after.load()).id,'xl');
});
test('l’échelle locale change la base sans remplacer la mise à l’échelle native',()=>{
 assert.deepEqual(typography({fontSize:20,lineHeight:28},1.3),{fontSize:26,lineHeight:36.4});
 assert.equal(typography({fontSize:20,lineHeight:28},1),undefined);
 assert.equal(typography({color:'#000'},1.3,{nested:true}),undefined);
 assert.deepEqual(typography({fontSize:20},0.85,{nested:true}),{fontSize:17});
 assert.ok(Math.abs(typography({color:'#000'},1.15).fontSize-16.1)<1e-9);
});
