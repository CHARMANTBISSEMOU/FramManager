'use strict';
const test=require('node:test'),a=require('node:assert/strict'),access=require('../access/model.cjs'),profile=require('../access/local-profile.cjs'),p=require('./model.cjs'),bs=require('../bandSettings/model.cjs'),sales=require('../sales/model.cjs'),result=require('../sales/result.cjs'),portable=require('../portableBackup/model.cjs'),backup=require('../cloudBackup/model.cjs'),conflict=require('../cloudBackup/conflict.cjs');
const date='2026-12-01',day='2026-12-03',when='2026-12-31T00:00:00.000Z';
const org=s=>s.organisations[0],band=(s,f='f1',b='b1')=>org(s).farms.find(x=>x.id===f).bands.find(x=>x.id===b);
const account=s=>p.ledger(org(s),'p1');
const create=()=>{let s=profile.createLocalProfile(access.initialState(),'local-qa-partners','Test propriétaire');
 s=access.createCompany(s,{id:'org',name:'Entreprise test'});
 for(const [fid,bid] of [['f1','b1'],['f2','b2']]){
  s=access.createFarm(s,'org',{id:fid,name:'Ferme '+fid});
  s=access.createBand(s,'org',fid,{id:bid,name:'Bande '+bid,type:'Chair',arrivalDate:date,received:100});
  s=access.updateBand(s,'org',fid,bid,x=>bs.changeParticipants(x,[{id:'participant-'+bid,name:'Partenaire fictif',subjects:'100'}]));
 }
 return p.create(s,'org',{id:'p1',name:'Partenaire fictif',opening:'1000000',date});};
const link=(s,f='f1',b='b1',options={})=>p.link(s,'org',f,b,'participant-'+b,{accountId:'p1',date:day,useBalance:true,...options});
const move=(id,direction,amount,label)=>({id,direction,amount:String(amount),label,date:day,note:'Recette'});
test('one shared account: contributions, construction, loan, repayment and cross-farm snapshot; no repeated initial capital',()=>{
 let s=create();
 s=p.changeGlobal(s,'org','p1',move('a','in',100000,'Apport en capital'));
 s=p.changeGlobal(s,'org','p1',move('b','out',200000,'Construction de bâtiment'));
 s=p.changeGlobal(s,'org','p1',move('c','out',150000,'Prêt accordé'));
 s=p.changeGlobal(s,'org','p1',move('d','in',50000,'Remboursement de prêt'));
 a.equal(account(s).balance,800000);
 s=link(s);a.equal(band(s).participants[0].capital,800000);a.equal(account(s).balance,800000);
 s=p.changeBand(s,'org','f1','b1','participant-b1',move('band-out','out',10000,'Retrait construction'));
 a.equal(account(s).balance,790000);
 s=link(s,'f2','b2');a.equal(band(s,'f2','b2').participants[0].capital,790000);a.equal(account(s).balance,790000);
 a.equal(band(s).participants[0].capital,800000);
 a.equal(account(s).linkedBands,2);
 a(p.commonLabels(org(s),'out').includes('Retrait construction'));
 a.throws(()=>p.changeGlobal(s,'org','p1',move('a','in',1000,'Doublon')),/déjà/);
 a.throws(()=>link(s),/déjà/);
});
test('legacy band withdrawals excluded by default, correction reflected once; inclusion explicit',()=>{
 let s=create();s=access.updateBand(s,'org','f1','b1',b=>sales.participantFinance(b,'participant-b1',{capital:'700000',withdrawn:'50000'}),'band.result.finance');
 s=link(s,'f1','b1',{useBalance:false});a.equal(account(s).balance,1000000);a.equal(band(s).participants[0].capital,700000);
 s=access.updateBand(s,'org','f1','b1',b=>sales.participantFinance(b,'participant-b1',{capital:'700000',withdrawn:'80000'}),'band.result.finance');
 a.equal(account(s).balance,970000);
 let other=create();other=access.updateBand(other,'org','f1','b1',b=>sales.participantFinance(b,'participant-b1',{capital:'700000',withdrawn:'50000'}),'band.result.finance');
 other=link(other,'f1','b1',{includePrevious:true,useBalance:false});a.equal(account(other).balance,950000);
});
test('band profit is only credited on complete archive; detailed movements do not change profit; reversals preserve trail',()=>{
 let s=link(create());s=p.changeBand(s,'org','f1','b1','participant-b1',move('m1','in',100000,'Apport'));
 s=p.changeBand(s,'org','f1','b1','participant-b1',move('m2','out',25000,'Construction'));
 s=access.updateBand(s,'org','f1','b1',b=>({...b,live:0,sales:250000,costs:100000}),'band.result.finance');
 let r=result.getResult(band(s));a.equal(r.resultat,150000);a.equal(r.participants[0].apports,100000);a.equal(r.participants[0].retrait,25000);a.equal(r.participants[0].soldeRestant,1225000);
 a.equal(account(s).balance,1075000);a.equal(account(s).pending,1);
 s=p.changeBand(s,'org','f1','b1','participant-b1',{id:'r2',date:day,note:'Rectification'},'m2');a.equal(account(s).balance,1100000);
 a.equal(result.getResult(band(s)).participants[0].retrait,0);a.equal(band(s).participants[0].capitalMovements.length,3);
 a.throws(()=>p.changeBand(s,'org','f1','b1','participant-b1',{id:'r3',date:day,note:'Encore'},'m2'),/déjà annulé/);
 s=access.archiveBand(s,'org','f1','b1',when);
 a.equal(account(s).balance,1250000);a.equal(account(s).pending,0);
 a.equal(account(s).rows.filter(x=>x.label==='Bénéfice de la bande').length,1);
 a.equal(result.getResult(band(s)).resultat,150000);
 s=access.trashBand(s,'org','f1','b1','Bande b1',when);a.equal(account(s).balance,1000000);
 s=access.restoreBand(s,'org','f1','b1');a.equal(account(s).balance,1250000);
});
test('rights and immutable linked identity prevent loss or cross-company exposure',()=>{
 let s=link(create());const o=org(s);o.roles.push({id:'narrow',label:'Comptable limité',rights:['band.result','band.result.finance','band.manage']});
 o.members.push({id:'limited',name:'Limité',role:'narrow',active:true,farms:['f1'],bands:['b1']});
 const limited={...s,session:'limited'};
 a.equal(p.canRead(o,'limited'),false);a.throws(()=>p.changeBand(limited,'org','f1','b1','participant-b1',move('x','out',10,'Retrait')),/Droit/);
 a.throws(()=>p.changeGlobal(limited,'org','p1',move('x','out',10,'Retrait')),/non autorisée/);
 a.throws(()=>access.updateBand(limited,'org','f1','b1',b=>sales.participantFinance(b,'participant-b1',{capital:'100',withdrawn:'10'}),'band.result.finance'),/Droit/);
 a.throws(()=>access.updateBand(s,'org','f1','b1',b=>bs.changeParticipants(b,[])),/historique/);
 a.throws(()=>p.link(s,'org','f2','b2','participant-b2',{accountId:'inexistant',date:day}),/entreprise/);
 a.throws(()=>p.changeGlobal(s,'org','p1',move('bad','out',-10,'Invalid')),/montant/);
 s=p.changeGlobal(s,'org','p1',move('big','out',2000000,'Déclaration'));a.equal(account(s).balance,-1000000);
});
test('Firebase and portable snapshots retain accounts and exact links; conflict lists movements',()=>{
 const base=link(create());let s=p.changeGlobal(base,'org','p1',move('g','in',12345,'Apport personnalisé'));
 s=p.changeBand(s,'org','f1','b1','participant-b1',move('x','out',2345,'Construction'));
 const packed=backup.pack(s),restored=backup.unpack({format:packed.format,count:packed.parts.length},packed.parts);
 a.equal(account(restored).balance,1010000);a.deepEqual(org(restored).partnerAccounts,org(s).partnerAccounts);
 const file=portable.exportFile(s,when), imported=portable.readFile(file.content).state;a.equal(account(imported).balance,1010000);
 const differences=conflict.compare(s,base);a(!differences.same);a(differences.rows.some(x=>x.label.includes('Apport personnalisé')));a(differences.rows.some(x=>x.label.includes('Construction')));
 const invalid=structuredClone(s);band(invalid).participants[0].partnerLink.accountId='missing';a.throws(()=>backup.pack(invalid),/incompatible/);
});
