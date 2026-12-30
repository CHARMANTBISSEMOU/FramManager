'use strict';
const {idOK}=require('../publicDirectory/model.cjs');
const pharmacy=require('../reports/pharmacy.cjs');
const MAX_CATALOG=200;
function validatedCatalog(value){
 if(!Array.isArray(value)||value.length>MAX_CATALOG)throw Error('Catalogue partagé invalide.');
 return value.map(row=>{
  if(!row||typeof row.name!=='string'||!row.name.trim()||row.name.length>90||row.catalogId!==undefined&&!idOK(row.catalogId)||row.unit!==undefined&&!['g','ml'].includes(row.unit))throw Error('Produit partagé invalide.');
  return {name:row.name,...(row.catalogId?{catalogId:row.catalogId}:{}),...(row.unit?{unit:row.unit}:{})};
 });
}
// A report author needs names/units, not the private stock, suppliers or prices.
function reportCatalog(state,scope){
 return validatedCatalog(pharmacy.choices(state,scope).map(row=>row.item?{name:row.name,catalogId:row.item.id,unit:row.item.unit}:{name:row.name}).filter(row=>!row.unit||['g','ml'].includes(row.unit)).slice(0,MAX_CATALOG));
}
module.exports={validatedCatalog,reportCatalog,MAX_CATALOG};
