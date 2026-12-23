'use strict';
// Standard hybrid encryption. Random bytes MUST come from the native OS CSPRNG;
// no Math.random fallback. The worker's public key is pinned by the app release.
const forge=require('node-forge');
const BYTES=n=>new Uint8Array(n);
const raw=bytes=>Array.from(bytes,b=>String.fromCharCode(b)).join('');
function checkedPublic(pem){
 if(typeof pem!=='string'||pem.length>1600||!pem.startsWith('-----BEGIN PUBLIC KEY-----'))throw Error('Clé publique du relais indisponible.');
 let pub;try{pub=forge.pki.publicKeyFromPem(pem);}catch{throw Error('Clé publique du relais invalide.');}
 if(!pub.n||pub.n.bitLength()<2048||pub.n.bitLength()>4096)throw Error('Clé publique du relais invalide.');
 const der=forge.asn1.toDer(forge.pki.publicKeyToAsn1(pub)).getBytes();
 const kid=forge.md.sha256.create().update(der).digest().toHex();
 return {pub,kid};
}
async function seal({pem,projectId,uid,requestId,payload,random}){
 if(typeof random!=='function'||!/^[-a-z0-9]{5,30}$/.test(projectId??'')||!/^[-_a-zA-Z0-9]{1,128}$/.test(uid??'')||!/^[a-f0-9]{32}$/.test(requestId??''))throw Error('Demande de relais invalide.');
 const {pub,kid}=checkedPublic(pem);
 const plaintext=forge.util.encodeUtf8(JSON.stringify(payload));
 if(!plaintext.length||plaintext.length>4096)throw Error('Demande trop longue.');
 async function bytes(n){const b=await random(n);if(!(b instanceof Uint8Array)||b.length!==n)throw Error('Chiffrement sécurisé indisponible.');return raw(b);}
 const key=await bytes(32),iv=await bytes(12),seed=await bytes(32);
 const aad=forge.util.encodeUtf8(JSON.stringify([1,kid,projectId,uid,requestId]));
 const cipher=forge.cipher.createCipher('AES-GCM',key);cipher.start({iv,additionalData:aad,tagLength:128});cipher.update(forge.util.createBuffer(plaintext));
 if(!cipher.finish())throw Error('Chiffrement indisponible.');
 const wrapped=pub.encrypt(key,'RSA-OAEP',{md:forge.md.sha256.create(),mgf1:{md:forge.md.sha256.create()},seed});
 return {v:1,kid,wrapped:forge.util.encode64(wrapped),iv:forge.util.encode64(iv),tag:forge.util.encode64(cipher.mode.tag.getBytes()),data:forge.util.encode64(cipher.output.getBytes())};
}
module.exports={checkedPublic,seal,BYTES};
