'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const encode=require('../publicDirectory/vendor/jpeg-encoder.cjs'),decode=require('../publicDirectory/vendor/jpeg-decoder.cjs');
const photo=require('./vet-photo.cjs'),m=require('./model.cjs'),pharmacy=require('./pharmacy.cjs'),inventory=require('../inventory/model.cjs');
const {encodePayload,normalize,MAX_BYTES}=require('../sharedWorkspace/records.cjs');
const {receiveRecord,getBand}=require('../sharedWorkspace/reconcile.cjs');
const {auditVersions,groups}=require('../sharedWorkspace/audit.cjs');
const access=require('../access/model.cjs'),{createLocalProfile}=require('../access/local-profile.cjs');
const backup=require('../portableBackup/model.cjs');
const date='2026-12-01',scope={orgId:'org-photo',farmId:'farm-photo',bandId:'band-photo'};
function fixtureImage(width=800,height=600){
 const data=new Uint8Array(width*height*4);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const i=(y*width+x)*4;data[i]=x%30<15?40:230;data[i+1]=y%30<15?40:230;data[i+2]=120;data[i+3]=255;
 }
 return new Uint8Array(encode({width,height,data,comments:['private EXIF-like metadata']},85).data);
}
const b64=photo.compress(fixtureImage());
function stateFixture(){
 let s=createLocalProfile(access.initialState(),'local-vet-photo-owner','PDG fictif');
 s=access.createCompany(s,{id:scope.orgId,name:'Entreprise Photo'});
 s=access.updatePublicProfile(s,scope.orgId,{published:true,description:'Fictif',onlineUid:'owner-uid'});
 s=access.createFarm(s,scope.orgId,{id:scope.farmId,name:'Ferme photo'});
 s=inventory.setModuleEnabled(s,scope.orgId,'vet',true);
 s=access.createBand(s,scope.orgId,scope.farmId,{id:scope.bandId,name:'Bande Photo',type:'Chair',arrivalDate:date,received:100});
 return s;
}
const unknown={id:'row-photo',name:'',quantity:'',unit:'g',price:null,photoId:'vet-photo-123',photoB64:b64};
test('bounded private image up to 1600px, clean JPEG without metadata, malformed images rejected',()=>{
 assert(photo.validPhotoB64(b64));assert(b64.length<=photo.MAX_B64);
 const decoded=decode(Buffer.from(b64,'base64'),{useTArray:true});
 assert.equal(decoded.width,800);assert.equal(decoded.height,600);
 assert.equal(decoded.comments,undefined);assert.equal(decoded.exifBuffer,undefined);
 assert(!photo.validPhotoB64('data:image/jpeg;base64,'+b64));
 assert.throws(()=>photo.compress(new Uint8Array([1,2,3])),/Photo/);
 assert.throws(()=>photo.photoFields({photoId:'invalid/',photoB64:b64}),/Photo/);
 assert.throws(()=>photo.photosForReport([unknown,{...unknown,id:'other'}]),/déjà/);
 assert.throws(()=>photo.photosForReport(Array.from({length:11},(_,i)=>({...unknown,photoId:'photo-123-'+i}))),/maximum/);
});
test('camera-sized JPEG above former 12 MP limit is compressed automatically, with high detail retained',()=>{
 const width=4200,height=3100,source=fixtureImage(width,height);
 const result=photo.compress(source);
 assert(photo.validPhotoB64(result));assert(result.length<=600000);
 const raster=decode(Buffer.from(result,'base64'),{useTArray:true});
 assert(raster.width>1000&&raster.width<=1600);assert(Math.abs(raster.height/raster.width-height/width)<0.002);
 assert.equal(raster.exifBuffer,undefined);
 assert(source.length>result.length*3);
 assert(photo.MAX_INPUT_BYTES>=32*1024*1024);
});
test('larger detailed attachment exceeds former 160k base64 but still fits a Firestore document',()=>{
 const width=1600,height=1200,data=new Uint8Array(width*height*4);let seed=7;
 for(let i=0;i<data.length;i+=4){for(let k=0;k<3;k++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;data[i+k]=seed>>>24;}data[i+3]=255;}
 const result=photo.compress(new Uint8Array(encode({width,height,data},85).data));
 assert(result.length>160000&&result.length<=600000);assert(photo.validPhotoB64(result));
 const decoded=decode(Buffer.from(result,'base64'),{useTArray:true});assert(decoded.width<=1600&&decoded.height<=1600);
 assert.throws(()=>photo.compress(new Uint8Array(photo.MAX_INPUT_BYTES+1)),/Photo exceptionnellement grande/);
});
test('photo-only report can save, has no invented identity, amount or stock; normalized shared payload includes only ID',()=>{
 const s=stateFixture(),b=getBand(s,scope),draft={products:[unknown]};
 assert(m.reportEntered(draft));
 const saved=m.saveReport(b,date,draft,'photo-operation-1');
 const row=saved.reports[date].products[0];
 assert.equal(row.name,'');assert.equal(row.quantity,null);assert.equal(row.price,null);
 assert.equal(row.photoB64,b64);assert.equal(row.photoId,unknown.photoId);
 assert.equal(m.totalCharges(saved),0);assert.equal(m.journal(saved)[0].amount,null);assert.equal(m.journal(saved)[0].label,'Produit à identifier');
 const encoded=encodePayload('report',date,draft);assert(encoded.length<MAX_BYTES);assert(!encoded.includes(b64));assert.equal(JSON.parse(encoded).products[0].photoId,unknown.photoId);
 assert.equal(normalize('report',date,JSON.parse(encoded)).products[0].name,'');
 assert.throws(()=>m.priceProduct(saved,date,row.id,'10','photo-price'),/Identifiez/);
 assert.throws(()=>m.saveReport(b,date,{products:[{id:'row',name:'',quantity:'4',unit:'g',price:''}]},'invalid-op'),/nom/);
 assert.throws(()=>m.saveReport(b,date,{products:[{...unknown,photoB64:'not-an-image'}]},'invalid-photo'),/Photo/);
 const wrongPrice=m.saveReport(b,date,{products:[{...unknown,quantity:'5',price:100}]},'no-invented-price').reports[date].products[0];assert.equal(wrongPrice.price,null);
});
test('remote photo report leaves stock unchanged, alert holds author/day/id only; PDG contextual association charges once',()=>{
 let s=stateFixture();
 const remote={kind:'report',date,revision:1,mutationId:'photo-mutation',writerUid:'member-uid',payload:normalize('report',date,{products:[{...unknown,quantity:'5'}],deaths:1})};
 s=auditVersions(s,scope,[remote],'owner-uid',[{orgId:scope.orgId,requesterUid:'member-uid',name:'Collaborateur photo'}],0);
 assert.equal(groups(s)[0].author,'Collaborateur photo');assert.equal(groups(s)[0].rows[0].payload.products[0].photoId,unknown.photoId);
 assert(!JSON.stringify(groups(s)).includes(b64));
 s=receiveRecord(s,scope,remote);
 let band=getBand(s,scope),row=band.reports[date].products[0];assert.equal(band.live,99);assert.equal(row.quantity,5);
 assert.equal(inventory.list(s,scope.orgId,scope.farmId,'vet').movements.length,0);assert.equal(m.totalCharges(band),0);
 const selected=pharmacy.createAndSelect(s,scope,date,date,{purchaseMode:'bulk',name:'Vitamine QA',measure:'g',quantity:'10',unitPrice:'20'},'photo-product',m.draftShape(band,date),row.id);
 s=pharmacy.save(selected.state,scope,date,()=> 'identified-photo-op',true);
 band=getBand(s,scope);row=band.reports[date].products[0];
 assert.equal(row.photoId,unknown.photoId);assert.equal(row.catalogId,'photo-product');assert.equal(row.quantity,5);
 assert.equal(m.totalCharges(band),100);assert.equal(inventory.availableMilli(inventory.list(s,scope.orgId,scope.farmId,'vet'),'photo-product'),5000);
 const unchanged=pharmacy.save(s,scope,date,()=> 'should-not-charge-twice',true);
 assert.strictEqual(unchanged,s);
});
test('local photo-only report survives portable backup validation',()=>{
 let s=stateFixture();
 s=access.updateBand(s,scope.orgId,scope.farmId,scope.bandId,b=>m.saveReport(b,date,{products:[unknown]},'photo-backup-001'),'band.reports.write');
 const result=backup.readFile(backup.exportFile(s,'2026-12-01T00:00:00Z').content);
 assert.equal(getBand(result.state,scope).reports[date].products[0].photoB64,b64);
 assert.equal(getBand(result.state,scope).reports[date].products[0].quantity,null);
});

test('only confirmed photo bytes are pruned, all references and pending other images remain',()=>{
 const local={products:[unknown]},other={products:[{...unknown,photoId:'other-photo-001'}]};
 const report1={...local,date},report2={...other,date:'2026-12-02'};
 const band={reports:{[date]:report1,'2026-12-02':report2},reportDrafts:{[date]:other},localOutbox:[{kind:'report',key:date,payload:local},{kind:'report',key:date,payload:other},{kind:'report',key:'2026-12-02',payload:local}]};
 const result=photo.pruneConfirmedPhotoBytes(band,{kind:'report',date,payload:{products:[{photoId:unknown.photoId}]}});assert.equal(result.reports[date].products[0].photoB64,undefined);assert.equal(result.reports[date].products[0].photoId,unknown.photoId);
 assert.equal(result.localOutbox[0].payload.products[0].photoB64,undefined);assert.equal(result.localOutbox[0].payload.products[0].photoId,unknown.photoId);
 assert.strictEqual(result.localOutbox[1],band.localOutbox[1]);assert.strictEqual(result.localOutbox[2],band.localOutbox[2]);assert.strictEqual(result.reportDrafts,band.reportDrafts);assert.strictEqual(result.reports['2026-12-02'],report2);
});
