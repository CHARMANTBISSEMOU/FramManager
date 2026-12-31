'use strict';
const test=require('node:test'),a=require('node:assert/strict'),access=require('../access/model.cjs'),profile=require('../access/local-profile.cjs'),p=require('./model.cjs'),bs=require('../bandSettings/model.cjs'),sales=require('../sales/model.cjs'),result=require('../sales/result.cjs'),portable=require('../portableBackup/model.cjs'),backup=require('../cloudBackup/model.cjs'),conflict=require('../cloudBackup/conflict.cjs');
const date='2026-12-01',day='2026-12-03',when='2026-12-04T00:00:00.000Z';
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
test('band profit is estimated until complete archive; detailed movements do not change profit; reversals preserve trail',()=>{
 let s=link(create());s=p.changeBand(s,'org','f1','b1','participant-b1',move('m1','in',100000,'Apport'));
 s=p.changeBand(s,'org','f1','b1','participant-b1',move('m2','out',25000,'Construction'));
 s=access.updateBand(s,'org','f1','b1',b=>({...b,live:0,sales:250000,costs:100000}),'band.result.finance');
 let r=result.getResult(band(s));a.equal(r.resultat,150000);a.equal(r.participants[0].apports,100000);a.equal(r.participants[0].retrait,25000);a.equal(r.participants[0].soldeRestant,1225000);
 a.equal(account(s).balance,1225000);a.equal(account(s).confirmedBalance,1075000);a.equal(account(s).provisionalResult,150000);a.equal(account(s).pending,1);
 s=p.changeBand(s,'org','f1','b1','participant-b1',{id:'r2',date:day,note:'Rectification'},'m2');a.equal(account(s).balance,1250000);a.equal(account(s).confirmedBalance,1100000);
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

test('only participants without an opening amount or recorded movements can copy a global balance',()=>{
 let s=create();s=access.updateBand(s,'org','f1','b1',b=>sales.participantFinance(b,'participant-b1',{capital:'1000000',withdrawn:'0'}),'band.result.finance');
 s=p.changeBand(s,'org','f1','b1','participant-b1',move('build','out',100000,'Construction'));
 a.equal(p.canSnapshot(band(s).participants[0]),false);
 s=link(s,'f1','b1',{includePrevious:true,useBalance:true});
 a.equal(band(s).participants[0].capital,1000000);
 a.equal(account(s).balance,900000);
 a.equal(result.getResult(band(s)).participants[0].soldeRestant,900000);
 s=link(s,'f2','b2',{date:require('./movements.cjs').today()});
 a.equal(band(s,'f2','b2').participants[0].capital,900000);
});
test('dated future entries are visible but excluded from current balances, snapshots and PDFs until effective',()=>{
 const today=require('./movements.cjs').today(),future=new Date(Date.parse(today+'T00:00:00Z')+7*86400000).toISOString().slice(0,10);
 let s=link(create());
 s=p.changeGlobal(s,'org','p1',{...move('planned-global','out',200000,'Prêt prévu'),date:future});
 s=p.changeBand(s,'org','f1','b1','participant-b1',{...move('planned-band','out',100000,'Construction prévue'),date:future});
 a.equal(account(s).balance,1000000);a.equal(account(s).future,2);
 a(account(s).rows.every(x=>x.scheduled));
 a.equal(result.getResult(band(s)).participants[0].soldeRestant,1000000);
 a.equal(result.pdfSource(band(s),'part','participant-b1').participants[0].capitalMovements,undefined);
 s=link(s,'f2','b2',{date:today});a.equal(band(s,'f2','b2').participants[0].capital,1000000);
 a.equal(p.ledger(org(s),'p1',future).balance,700000);
 a.throws(()=>p.changeGlobal(s,'org','p1',{id:'too-early',date:today,note:'Erreur'},'planned-global'),/précéder/);
 s=p.changeGlobal(s,'org','p1',{id:'planned-reversal',date:future,note:'Annulation du projet'},'planned-global');
 a.equal(account(s).balance,1000000);a.equal(p.ledger(org(s),'p1',future).balance,900000);
});

test('correcting opening preserves original values and all movements across farms, without treating correction as cash flow',()=>{
 let s=link(create());
 s=p.changeGlobal(s,'org','p1',move('withdraw','out',100000,'Retrait'));
 s=p.correctOpening(s,'org','p1',{id:'correction1',expected:1000000,opening:'1200000',note:'Erreur de saisie'});
 a.equal(account(s).balance,1100000);a.equal(account(s).outgoing,100000);a.equal(account(s).income,0);
 a.equal(band(s).participants[0].capital,1000000);a.equal(account(s).account.openingHistory[0].before,1000000);
 a.throws(()=>p.correctOpening(s,'org','p1',{id:'correction2',expected:1000000,opening:'900000',note:'Erreur'}),/changé/);
 s=p.correctOpening(s,'org','p1',{id:'correction2',expected:1200000,opening:'900000',note:'Rectification'});
 a.equal(account(s).balance,800000);
 const packed=backup.pack(s),restored=backup.unpack({format:packed.format,count:packed.parts.length},packed.parts);
 a.deepEqual(account(restored).account.openingHistory,account(s).account.openingHistory);
 s=link(s,'f2','b2');a.equal(band(s,'f2','b2').participants[0].capital,800000);
 a.throws(()=>p.correctOpening({...s,session:'intrus'},'org','p1',{id:'x',expected:900000,opening:'0',note:'Test'}),/non autorisée/);
});
test('existing band participant creates a global account atomically, preserves capital and counts existing withdrawals once',()=>{
 let s=create();s=access.updateBand(s,'org','f1','b1',b=>sales.participantFinance(b,'participant-b1',{capital:'700000',withdrawn:'50000'}),'band.result.finance');
 const input={id:'p2',name:'Compte issu de la bande',opening:'700000',openingDate:date,includePrevious:true};
 a.throws(()=>p.createAndLink(s,'org','f1','b1','participant-b1',{...input,name:'Partenaire fictif'}),/nom existe/);
 a.equal(p.accounts(org(s)).length,1);a.equal(band(s).participants[0].partnerLink,undefined);
 s=p.createAndLink(s,'org','f1','b1','participant-b1',input);
 a.equal(p.accounts(org(s)).length,2);a.equal(band(s).participants[0].capital,700000);
 a.equal(p.ledger(org(s),'p2').balance,650000);
 a.equal(band(s).participants[0].partnerLink.accountId,'p2');
 a.throws(()=>p.createAndLink(s,'org','f1','b1','participant-b1',{...input,id:'another',name:'Autre'}),/déjà/);
});

test('reported discrepancy: 4 414 105 + 2 168 032 - 590 000 = 5 992 137; recalculated result never duplicated',()=>{
 const today=require('./movements.cjs').today();
 let s=create();
 s=p.correctOpening(s,'org','p1',{id:'opening-example',expected:1000000,opening:'4414105',note:'Correction'});
 s=access.updateBand(s,'org','f1','b1',b=>({...b,received:2075,live:0,sales:2891174,costs:0,participants:[{id:'participant-b1',name:'Exemple',subjects:1556,capital:4414105,withdrawn:590000},{id:'other',name:'Autre',subjects:519}]}),'band.result.finance');
 s=link(s,'f1','b1',{date:today,includePrevious:true,useBalance:false});
 let t=account(s);a.equal(t.balance,5992137);a.equal(t.income,2168032);a.equal(t.outgoing,590000);a.equal(t.confirmedBalance,3824105);a.equal(t.provisionalResult,2168032);
 a.equal(t.rows.filter(x=>x.result).length,1);a.equal(t.rows.find(x=>x.result).provisional,true);
 a.equal(result.getResult(band(s)).participants[0].soldeRestant,t.balance);
 s=access.updateBand(s,'org','f1','b1',b=>({...b,sales:0,costs:2075}),'band.result.finance');
 t=account(s);a.equal(t.provisionalResult,-1556);a.equal(t.balance,3822549);
 s=access.updateBand(s,'org','f1','b1',b=>({...b,sales:2891174,costs:0}),'band.result.finance');
 s=link(s,'f2','b2',{date:today});a.equal(band(s,'f2','b2').participants[0].capital,3824105);
 a.equal(account(s).balance,5992137);
 s=access.archiveBand(s,'org','f1','b1',today+'T12:00:00Z');
 t=account(s);a.equal(t.balance,5992137);a.equal(t.confirmedBalance,5992137);a.equal(t.provisionalResult,0);a.equal(t.rows.filter(x=>x.result).length,1);
 a.equal(t.rows.find(x=>x.result).label,'Bénéfice de la bande');
 const packed=backup.pack(s),restored=backup.unpack({format:packed.format,count:packed.parts.length},packed.parts);
 a.equal(account(restored).balance,5992137);
});
