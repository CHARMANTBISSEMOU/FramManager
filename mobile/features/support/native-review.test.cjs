'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {projection,interval,html}=require('./native-review.cjs');
const f=v=>typeof v==='number'?{integerValue:String(v)}:typeof v==='boolean'?{booleanValue:v}:typeof v==='string'?{stringValue:v}:Array.isArray(v)?{arrayValue:{values:v.map(f)}}:{mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,v])=>[k,f(v)]))}};
const data={version:1,start:0,end:168*3600000,expectedHours:168,coveredHours:167,complete:false,total:1,groups:[{event:'sync-conflict',surface:'mobile',release:'preview',count:1}]};
const doc=d=>({fields:f(d).mapValue.fields});
test('projection uses truthful incomplete status, PDF counts only approved groups',()=>{
 const p=projection(doc(data));assert.match(p.status,/incomplète/);assert.match(html(p),/167\/168/);assert.match(html(p),/Analyse IA non exécutée/);
 assert.throws(()=>projection(doc({...data,groups:[{...data.groups[0],event:'<script>'}]})));
 assert.throws(()=>projection(doc({...data,total:0})));
 assert.throws(()=>interval(169));assert.throws(()=>interval('168'));assert.equal(interval(168),168);
});
