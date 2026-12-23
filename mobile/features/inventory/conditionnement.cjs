'use strict';

const packages = ['boîte', 'flacon', 'sachet', 'unité'];
const measures = ['g', 'ml'];
const purchaseMeasures=['g','kg','ml','L'];
const baseUnit=u=>u==='kg'?'g':u==='L'||u==='l'?'ml':u;
const factor=u=>['kg','L','l'].includes(u)?1000:1;
const blankForm = {name:'',category:'', type:'boîte', measure:'g', capacity:'', count:'', amount:'', purchaseMode:'bulk',quantity:'',total:'',unitPrice:''};
const decimal = (value, label) => {
 const s = String(value ?? '').trim().replace(',', '.');
 const n = Number(s);
 if (!/^\d+(\.\d{1,3})?$/.test(s) || !Number.isFinite(n) || n <= 0 || n > 1e9)
  throw new Error(label + ' : saisissez une quantité positive (3 décimales maximum).');
 return n;
};
function pack(input) {
 if (!packages.includes(input.type)) throw new Error('Choisissez un conditionnement.');
 if (!measures.includes(input.measure)) throw new Error('Choisissez g ou ml.');
 return {type:input.type,measure:input.measure,capacity:decimal(input.capacity,'Contenance par contenant')};
}
function purchase(input) {
 const packaging = pack(input);
 const countText = String(input.count ?? '').trim();
 const count = countText === '' ? 0 : Number(countText);
 if (countText !== '' && (!/^\d+$/.test(countText) || !Number.isSafeInteger(count) || count < 1 || count > 1e9))
  throw new Error('Indiquez un nombre entier de contenants achetés.');
 const milli = Math.round(packaging.capacity * 1000) * count;
 if (!Number.isSafeInteger(milli) || milli > 1e12) throw new Error('Quantité totale trop élevée.');
 return {packaging,count,milli};
}
const unitRate = (amount, packaging) => packaging ? amount / packaging.capacity : amount;
const rateText = (amount, packaging) => unitRate(amount,packaging).toFixed(12).replace(/\.?0+$/,'');
module.exports = {packages,measures,purchaseMeasures,baseUnit,factor,blankForm,pack,purchase,unitRate,rateText};
