const messages={
 denied:'Connexion refusée ou indisponible. Vérifiez l’e-mail et les informations saisies.',
 missingTotp:'Cette console exige un authentificateur TOTP déjà associé à ce compte.',
 invalidCode:'Saisissez les six chiffres de votre application d’authentification.',
 codeFailed:'Code non confirmé. Recommencez la connexion avec un nouveau code.',
 noAccess:'Ce compte n’a pas d’habilitation active à cette console.',
 unavailable:'La session n’a pas pu être ouverte.',
 cancelled:'Connexion interrompue.',
};
const failure=id=>({kind:'failure',reason:id,message:messages[id]});
export function createLoginFlow({auth,sdk,exchange}){
 let challenge=null, generation=0, pending=false;
 const cancel=()=>{generation++;challenge=null;};
 function wrap(executor){
  return async (...args)=>{
   if(pending)return failure('unavailable');
   pending=true;
   const revision=++generation;
   const current=()=>revision===generation;
   try{return await executor(current,...args);}
   catch{return failure(current()?'unavailable':'cancelled');}
   finally{pending=false;}
  };
 }
 const begin=wrap(async(current,rawEmail,password)=>{
  challenge=null;
  const email=typeof rawEmail==='string'?rawEmail.trim():'';
  if(!email||email.length>254||typeof password!=='string'||!password||password.length>4096)return failure('denied');
  try{
   await sdk.signInWithEmailAndPassword(auth,email,password);
   await sdk.signOut(auth);
   return failure(current()?'missingTotp':'cancelled');
  }catch(err){
   if(!current())return failure('cancelled');
   if(err?.code!=='auth/multi-factor-auth-required')return failure('denied');
   const resolver=sdk.getMultiFactorResolver(auth,err);
   const hints=resolver.hints.filter(h=>h.factorId===sdk.TotpMultiFactorGenerator.FACTOR_ID&&typeof h.uid==='string');
   if(!hints.length)return failure('missingTotp');
   challenge={resolver,hints};
   return {kind:'totp',factors:hints.map((hint,index)=>({index,
    label:(typeof hint.displayName==='string'&&hint.displayName.trim().slice(0,80))||('Authentificateur '+(index+1)),
   }))};
  }
 });
 const finish=wrap(async(current,index,code)=>{
  const hint=Number.isSafeInteger(index)?challenge?.hints[index]:undefined;
  if(!hint||typeof code!=='string'||!/^\d{6}$/.test(code))return failure('invalidCode');
  const {resolver}=challenge;
  challenge=null;
  let grant;
  try{
   const assertion=sdk.TotpMultiFactorGenerator.assertionForSignIn(hint.uid,code);
   const {user}=await resolver.resolveSignIn(assertion);
   try{grant=await sdk.getIdTokenResult(user);}
   finally{await sdk.signOut(auth);}
  }catch{return failure(current()?'codeFailed':'cancelled');}
  if(!current())return failure('cancelled');
  if(grant?.claims?.firebase?.sign_in_second_factor!=='totp'||typeof grant?.token!=='string'||!grant.token){
   return failure('missingTotp');
  }
  const status=await exchange(grant.token);
  if(!current())return failure('cancelled');
  if(status===204)return {kind:'opened'};
  return failure(status===401||status===403?'noAccess':'unavailable');
 });
 return Object.freeze({begin,finish,cancel});
}
