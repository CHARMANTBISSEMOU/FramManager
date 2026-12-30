'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {responseKey,collectPages,directoryAlerts,markRead}=require('./alerts.cjs');
test('remote alert counts paginate, preserve unread response until its exact revision is opened',async()=>{
 const one={id:'o~b',status:'accepted',updatedAt:'1'},two={id:'p~b',status:'refused',updatedAt:'2'};
 const api={listMine:async c=>c?{items:[two],next:null}:{items:[one],next:'after'},listReceived:async id=>({items:[{id:id+'~c',status:'pending'}],next:null})};
 assert.equal((await directoryAlerts(api,['q','q','r'])).count,4);
 const seen=markRead([],one);
 assert.deepEqual(seen,[responseKey(one)]);
 assert.equal((await directoryAlerts(api,['q','r'],seen)).count,3);
 one.updatedAt='3';assert.equal((await directoryAlerts(api,['q','r'],seen)).count,4);
});
test('pagination errors do not return a falsely complete count',async()=>{
 await assert.rejects(collectPages(async()=>({items:[],next:'same'})),/Pagination/);
});
