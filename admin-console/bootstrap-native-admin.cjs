'use strict';
// Owner-only tool. Dry run by default; never creates/enrolls a user, never
// touches the backup account, never reads business records. Only the caller
// running this tool with the explicit project/UID and confirmation can grant.
const capabilities=['tickets','tickets.reply','reviews','reviews.write','control.directory','control.usage','control.bands','ai.keys','ai.keys.write'];
const validId=x=>typeof x==='string'&&/^[-_A-Za-z0-9]{1,128}$/.test(x);
function reject(){throw Error('Préparation administrateur refusée.');}
async function prepareNativeAdmin({auth,db,uid,backupUid,email,days=7,now=Date.now,apply=false,confirmation}){
 if(!validId(uid)||!validId(backupUid)||uid===backupUid||typeof email!=='string'||email.length>254||!email.includes('@')||!Number.isInteger(days)||days<1||days>30)reject();
 const u=await auth.getUser(uid);
 if(u.uid!==uid||u.emailVerified!==true||u.disabled||u.email!==email||!u.multiFactor?.enrolledFactors?.some(f=>f.factorId==='totp'))reject();
 // Existence check only. No backup payload is read or copied.
 if((await db.collection('backupVaults').doc(uid).get()).exists)reject();
 const ref=db.collection('frammanagerAdminGrants').doc(uid),existing=(await ref.get()).data();
 if(existing)reject(); // distinct first grant only; no implicit overwrite or renewal
 if(!apply)return {status:'pret',capabilities:[...capabilities],days};
 if(confirmation!=='ACTIVER '+uid)reject();
 const expiresAt=new Date(now()+days*86400000);
 // Auth and Firestore cannot commit atomically. Stage inactive, then sign claim,
 // then activate. A failure leaves the grant inactive and requires owner review.
 await ref.create({uid,role:'super-admin',active:false,expiresAt,capabilities:[...capabilities]});
 await auth.setCustomUserClaims(uid,{...u.customClaims,frammanagerGlobalAdmin:true});
 const verified=await auth.getUser(uid);
 if(verified.uid!==uid||verified.email!==email||verified.emailVerified!==true||verified.disabled||verified.customClaims?.frammanagerGlobalAdmin!==true||!verified.multiFactor?.enrolledFactors?.some(f=>f.factorId==='totp')||(await db.collection('backupVaults').doc(uid).get()).exists)reject();
 await ref.update({active:true});return {status:'active',capabilities:[...capabilities],days};
}
module.exports={prepareNativeAdmin};
if(require.main===module)(async()=>{
 try{
  const {initializeApp,applicationDefault}=require('firebase-admin/app'),{getAuth}=require('firebase-admin/auth'),{getFirestore}=require('firebase-admin/firestore');
  const projectId=process.env.FRAM_ADMIN_FIREBASE_PROJECT_ID;
  if(!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId??'')||(process.env.FRAM_ADMIN_BOOTSTRAP_PROJECT!==projectId))reject();
  const app=initializeApp({credential:applicationDefault(),projectId},'frammanager-bootstrap-native'),db=getFirestore(app);
  try{
   const result=await prepareNativeAdmin({auth:getAuth(app),db,uid:process.env.FRAM_ADMIN_BOOTSTRAP_UID,backupUid:process.env.FRAM_ADMIN_BACKUP_UID,email:process.env.FRAM_ADMIN_BOOTSTRAP_EMAIL,days:Number(process.env.FRAM_ADMIN_BOOTSTRAP_DAYS??7),apply:process.env.FRAM_ADMIN_BOOTSTRAP_APPLY==='yes',confirmation:process.env.FRAM_ADMIN_BOOTSTRAP_CONFIRM});
   console.log(JSON.stringify(result)); // no email or UID in output
  }finally{await db.terminate();}
 }catch{console.error('Préparation refusée ou incomplète. Aucun accès actif présumé.');process.exitCode=1;}
})();
