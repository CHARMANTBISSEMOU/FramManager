'use strict';
const need=(v,m)=>{if(!v)throw new Error(m);};
const digits=v=>String(v??'').trim().replace(/[ \u00a0\u202f]/g,'').replace(',','.');
function decimal(v,positive=false){
 const x=digits(v), n=Number(x);
 need(/^\d+(\.\d{1,3})?$/.test(x)&&n<=1e9&&(!positive||n>0),'Indiquez une quantité valide, jusqu’à trois décimales.');
 return n;
}
function whole(v){const x=digits(v),n=Number(x);need(/^\d+$/.test(x)&&n<=1e12,'Indiquez un montant entier en FCFA.');return n;}
const milli=n=>Math.round(n*1000);
function amounts(quantity,mode,amount,{allowZero=false}={}){
 const q=decimal(quantity,!allowZero);
 need(['total','unit'].includes(mode),'Choisissez la saisie du total ou du prix unitaire.');
 // Preserve the entered amount. For a total, the per-unit amount is indicative.
 const entered=mode==='total'?whole(amount):decimal(amount);
 need(q!==0||mode!=='total'||entered===0,'Un comptage à zéro ne peut pas avoir de valeur totale positive.');
 const total=mode==='total'?entered:Number((BigInt(milli(q))*BigInt(milli(entered))+500000n)/1000000n);
 need(total<=1e12,'Le montant total est trop élevé.');
 return {quantity:q,total,unitPrice:mode==='unit'?entered:q?entered/q:null,mode};
}
const ownStore=(s,id)=>s.session?(s.feedStores??[]).find(x=>x.id===id&&x.owner===s.session):undefined;
const history=store=>(store.operations??[]).slice().sort((a,b)=>b.date.localeCompare(a.date)||b.sequence-a.sequence);
const articleKey=x=>x.formulaId?'formula:'+x.formulaId:'ingredient:'+x.ingredientId;
const forArticle=(store,article,when)=>history(store).filter(x=>articleKey(x)===(typeof article==='string'?'ingredient:'+article:articleKey(article))&&(!when||x.date<=when));
const lastPurchase=(store,article,when)=>forArticle(store,article,when).find(x=>x.kind==='purchase')??null;
const lastValuation=(store,article,when)=>forArticle(store,article,when).find(x=>x.unitPrice!=null)??null;
function stockAt(store,article,when){
 const events=forArticle(store,article,when).reverse();
 if(!events.length)return null;
 return events.reduce((stock,x)=>x.kind==='count'?milli(x.quantity):stock+milli(x.quantity),0)/1000;
}
const validDate=v=>{const d=new Date(String(v)+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===v;};
function record(state,storeId,kind,input){
 const store=ownStore(state,storeId);
 need(store,'Vous ne pouvez pas modifier ce magasin.');
 need(['purchase','count'].includes(kind),'Opération inconnue.');
 need(!(input.ingredientId&&input.formulaId),'Sélectionnez un seul article sur cette ligne.');
 const item=input.formulaId?store.formulas.find(x=>x.id===input.formulaId):store.ingredients.find(x=>x.id===input.ingredientId);
 need(item,'Sélectionnez un article de ce magasin.');
 need(typeof input.id==='string'&&/^[\w-]{1,90}$/.test(input.id),'Référence invalide.');
 need(validDate(input.date),'Saisissez une date valide (AAAA-MM-JJ).');
 const operations=store.operations??[];
 const previous=operations.find(x=>x.id===input.id);
 const record={id:input.id,kind,...(input.formulaId?{formulaId:item.id,unit:'sac'}:{ingredientId:item.id,unit:item.unit}),date:input.date,...(input.batchId?{batchId:input.batchId,batchSize:input.batchSize}:{}),
  ...(kind==='purchase'||digits(input.amount)?amounts(input.quantity,input.mode,input.amount,{allowZero:kind==='count'}):{quantity:decimal(input.quantity)})};
 if(previous){
  need(Object.keys(record).every(k=>record[k]===previous[k]),'Une opération utilise déjà cette référence.');
  return state;
 }
 const next={...store,operations:[...operations,{...record,sequence:operations.length+1}]};
 return {...state,feedStores:state.feedStores.map(x=>x===store?next:x)};
}
function recordBatch(state,storeId,kind,{id,date,rows}){
 need(typeof id==='string'&&/^[\w-]{1,60}$/.test(id),'Référence d’opération invalide.');
 need(Array.isArray(rows)&&rows.length>0&&rows.length<=100,'Ajoutez de 1 à 100 lignes.');
 const store=ownStore(state,storeId);
 need(store,'Vous ne pouvez pas modifier ce magasin.');
 const prior=(store.operations??[]).filter(x=>x.batchId===id);
 need(prior.length===0||prior.length===rows.length,'Cette opération contient déjà un autre nombre de lignes.');
 const used=new Set();
 return rows.reduce((s,row,i)=>{
  try{
   const key=articleKey(row);
   need(kind!=='count'||!used.has(key),'Comptez cet article une seule fois.');
   used.add(key);
   return record(s,storeId,kind,{...row,id:id+'-'+i,date,batchId:id,batchSize:rows.length});
  }catch(e){throw new Error('Ligne '+(i+1)+' : '+e.message);}
 },state);
}
function recipeIngredients(store,formulaId){
 const formula=store.formulas.find(x=>x.id===formulaId);
 const ids=new Set((formula?.recipe?.ingredients??formula?.versions?.at(-1)?.rows??[]).map(x=>x.ingredientId??x.id));
 return store.ingredients.filter(x=>ids.has(x.id));
}
module.exports={amounts,history,stockAt,record,recordBatch,ownStore,articleKey,recipeIngredients,lastValuation,lastPurchase};
