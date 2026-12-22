'use strict';

const codes=Object.freeze(['startup-failed','storage-read-failed','storage-write-failed','sync-deferred','sync-conflict','sync-verification-failed','auth-denied','pdf-failed','update-failed']);
const surfaces=Object.freeze(['mobile','admin','server']);
const releases=Object.freeze(['stable','preview','unknown']);
const fields=['event','surface','release'];
const maxQueue=40,maxBatch=12;
function classified(row){
 if(!row||typeof row!=='object'||Array.isArray(row))return null;
 let ds;try{ds=Object.getOwnPropertyDescriptors(row);}catch{return null;}
 if(Reflect.ownKeys(ds).length!==fields.length||!fields.every(k=>Object.hasOwn(ds,k)&&Object.hasOwn(ds[k],'value')))return null;
 const event=ds.event.value,surface=ds.surface.value,release=ds.release.value;
 return codes.includes(event)&&surfaces.includes(surface)&&releases.includes(release)?
  Object.freeze({event,surface,release}):null;
}
function createQueue({transport}={}){
 if(transport!==undefined&&typeof transport!=='function')throw new TypeError('Adaptateur de diagnostic invalide.');
 let account=null,revision=0,rows=[],preview=null,inFlight=null;
 function bind(uid,optIn){
  const active=typeof uid==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(uid)&&optIn===true?uid:null;
  if(active===account)return;
  const old=inFlight;
  account=active;revision++;rows=[];preview=null;inFlight=null;
  old?.abort();
 }
 const active=uid=>account!==null&&uid===account;
 function add(uid,sample){
  if(!active(uid))return false;
  const row=classified(sample);
  if(!row)return false;
  if(rows.length===maxQueue)rows.shift();
  rows.push(row);return true;
 }
 function prepare(uid){
  if(!active(uid)||!transport||!rows.length||inFlight)return null;
  const selected=rows.slice(0,maxBatch);
  // Displayable only. The UID and entries remain private until explicit confirmation.
  const ticket=Object.freeze({count:selected.length});
  preview={ticket,selected,revision};return ticket;
 }
 async function confirm(uid,ticket){
  if(!active(uid)||!preview||preview.ticket!==ticket||preview.revision!==revision||!transport||inFlight)return false;
  const {selected}=preview;
  preview=null;
  // If the bounded queue rolled over after preview, require a fresh preview.
  if(!selected.every(row=>rows.includes(row)))return false;
  const generation=revision;
  const controller=new AbortController();
  inFlight=controller;
  try{
   // Identity must be checked against the actual transport session by the injected adapter.
   // UID is not part of the diagnostics payload.
   if(await transport(Object.freeze([...selected]),{expectedUid:uid,signal:controller.signal})!==true)return false;
   if(!active(uid)||generation!==revision||controller.signal.aborted)return false;
   const sent=new Set(selected);
   rows=rows.filter(row=>!sent.has(row));return true;
  }catch{return false;}
  finally{if(inFlight===controller)inFlight=null;}
 }
 return {bind,add,prepare,confirm,size:uid=>active(uid)?rows.length:0};
}
module.exports={createQueue,codes,surfaces,releases,maxQueue,maxBatch};
