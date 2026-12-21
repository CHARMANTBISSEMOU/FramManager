const test=require('node:test'),a=require('node:assert/strict');
const {computeProjections:f}=require('./projections.cjs');
const day=86400000,asOf=1800000000000;
const event=(uid,n,eventId,kind='app_activity')=>({uid,at:asOf-n*day,eventId,kind,name:'Doit rester privé'});
test('fenêtres glissantes complètes, distinctes et pas de présence déduite',()=>{
 const last=event('u1',0.5,'1','sign_in');
 const events=[last,last,event('u1',0.2,'2'),event('u2',7,'3'),event('u3',31,'4')];
 const r=f({asOf,activity:{coveredFrom:asOf-365*day,events}});
 a.deepEqual(r,{activity:{active24h:1,active7d:1,active30d:2,active365d:3,signIns24h:1}});
 a.deepEqual(f({asOf,activity:{coveredFrom:asOf-2*day,events:[last]}}),{activity:{active24h:1,signIns24h:1}});
 a.deepEqual(f({asOf}),{});
 a.throws(()=>f({asOf,activity:{coveredFrom:0,events:[last,{...last,uid:'u2'}]}}),/invalide/);
});
test('comptages hiérarchiques et versions remontées, aucune identité dans la projection',()=>{
 const r=f({asOf,inventory:[{id:'o1',archived:false,farms:[{id:'f',archived:false,bands:[{id:'b',archived:false}]}]},{id:'o2',archived:true,farms:[{id:'f',archived:false,bands:[{id:'b',archived:false}]}]}],accounts:[{uid:'u1',enabled:false}],devices:{currentVersion:'2.3.1',observations:[{installationId:'i1',observedAt:asOf,version:'2.3.1'},{installationId:'i2',observedAt:asOf-31*day,version:'1.0.0'},{installationId:'i3',observedAt:asOf-2*day,version:'2.0.0'}]}});
 a.deepEqual(r,{organisations:{registered:2,functional:1,farms:2,activeFarms:1,bands:2,activeBands:1},users:{active:0,disabled:1},versions:{reportingDevices:2,upToDateDevices:1,otherVersionDevices:1}});
 a.throws(()=>f({asOf,accounts:[{uid:'u1',enabled:true},{uid:'u1',enabled:false}]}),/invalide/);
});
