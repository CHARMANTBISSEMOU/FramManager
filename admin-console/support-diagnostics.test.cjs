'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createAdminHandler}=require('./server.cjs'),{startServer}=require('./local.cjs');
const {createDiagnosticsReport}=require('./support-diagnostics.cjs');
test('le PDF est privé, binaire intact et calculé depuis des codes autorisés',async()=>{
 const now=Date.UTC(2026,11,21);
 let source={generatedAt:{toMillis:()=>now},rows:[{event:'sync-conflict',surface:'mobile',release:'preview'}]};
 const db={collection:key=>{assert.equal(key,'frammanagerAdminDiagnostics');return {doc:id=>{assert(['summary','analysis'].includes(id));return {get:async()=>({data:()=>id==='summary'?source:undefined})};}};}};
 const diagnostics=createDiagnosticsReport(db,{now:()=>now});
 const verifySession=request=>request.headers.get('cookie')==='receipt=ok'?{uid:'owner',revoked:false,mfaVerified:true}:null;
 let capabilities=['diagnostics'];
 const handler=createAdminHandler({verifySession,findAdminGrant:async()=>({uid:'owner',role:'super-admin',active:true,capabilities}),functions:{diagnostics:diagnostics.dashboard},diagnosticsPdf:diagnostics.pdf});
 const server=startServer({adminApi:handler});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  const base='http://127.0.0.1:'+server.address().port+'/api/admin/diagnostics', headers={cookie:'receipt=ok'};
  assert.equal((await fetch(base+'/report')).status,403);
  assert.match(await (await fetch(base,{headers})).text(),/Signaux classés/);
  const pdf=await fetch(base+'/report',{headers});
  assert.equal(pdf.status,200);
  assert.equal(pdf.headers.get('content-type'),'application/pdf');
  assert.match(pdf.headers.get('content-disposition'),/attachment; filename=/);
  const bytes=Buffer.from(await pdf.arrayBuffer());
  assert.deepEqual(bytes,await diagnostics.pdf());
  assert.match(bytes.toString(),/Conflit de synchronisation/);
  capabilities=[];
  assert.equal((await fetch(base+'/report',{headers})).status,403);
  capabilities=['diagnostics'];
  source={...source,rows:[{event:'sync-conflict',surface:'mobile',release:'preview',raw:'secret-ne-doit-pas-etre-retourne'}]};
  const invalid=await fetch(base+'/report',{headers});
  assert.equal(invalid.status,503);
  assert.doesNotMatch(await invalid.text(),/secret/);
  source=undefined;
  assert.equal((await fetch(base+'/report',{headers})).status,404);
 }finally{await new Promise(r=>server.close(r));}
});
