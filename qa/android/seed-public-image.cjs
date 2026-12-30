'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createFirebaseAuth}=require('../../mobile/features/access/firebase-auth.cjs');
const {createPublicDirectory}=require('../../mobile/features/publicDirectory/transport.cjs');
const {makePublicThumbnail,validPhotoB64}=require('../../mobile/features/publicDirectory/photo.cjs');
const encodeJpeg=require('../../mobile/features/publicDirectory/vendor/jpeg-encoder.cjs');
const projectId='demo-frammanager',A='http://127.0.0.1:9099',F='http://127.0.0.1:8080';
if(process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099'||process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080'||process.env.GCLOUD_PROJECT!==projectId)throw Error('Emulator-only fixture');
(async()=>{
 const w=200,h=200,pixels=new Uint8Array(w*h*4),colors=[[220,30,150],[255,210,0],[15,120,210],[40,210,100]];
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4;pixels.set([...colors[Number(y>=h/2)*2+Number(x>=w/2)],255],i);}
 const photoB64=makePublicThumbnail(encodeJpeg({width:w,height:h,data:pixels},90).data);
 assert.ok(validPhotoB64(photoB64));
 const auth=createFirebaseAuth({projectId,apiKey:'fake-only-emulator',emulatorOrigin:A});
 await auth.signIn('native-owner@example.invalid','FramQANative1234');
 const dir=createPublicDirectory({projectId,auth,emulatorOrigin:F});
 const card={id:'native-public-photo-fixture',name:'Photo native QA',description:'Miniature fictive transmise par la fonction de publication.',registered:'2026',published:true,photoB64};
 const result=await dir.publish(card,auth.getCurrentUser().uid);assert.equal(result.photoB64,photoB64);
 const anonymous=createPublicDirectory({projectId,emulatorOrigin:F});
 assert.equal((await anonymous.get(card.id)).photoB64,photoB64);
 fs.mkdirSync(path.join(__dirname,'evidence'),{recursive:true});fs.writeFileSync(path.join(__dirname,'evidence','photo-fixture.jpg'),Buffer.from(photoB64,'base64'));
 console.log('PASS: publication réelle via transport Firebase et relecture identique sans compte (fixture isolée).');
})().catch(e=>{console.error(e);process.exitCode=1;});
