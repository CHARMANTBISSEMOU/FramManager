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
const normalize=value=>String(value??'').trim().replace(/\s+/g,' ').normalize('NFC').toLocaleLowerCase('fr');
const conditionKey=(name,packKg)=>'recipe~'+encodeURIComponent(normalize(name))+'~'+packKg;
function ingredientCatalog(store){
 const groups=new Map(), legacy=store.ingredients??[];
 for(const ingredient of (store.formulas??[]).flatMap(x=>x.recipe?.ingredients??[])){
  const {name,packKg}=ingredient;
  if(!normalize(name)||!Number.isFinite(packKg)||packKg<=0)continue;
  const id=conditionKey(name,packKg);
  if(!groups.has(id))groups.set(id,{id,name,unit:packKg===1?'kg':'sac',packKg,aliases:[]});
 }
 for(const x of store.operations??[]){
  if(!x.ingredientId?.startsWith('recipe~')||!x.itemName||!x.packKg||groups.has(x.ingredientId))continue;
  groups.set(x.ingredientId,{id:x.ingredientId,name:x.itemName,unit:x.unit,packKg:x.packKg,aliases:[]});
 }
 const leftover=[];
 for(const item of legacy){
  const packKg=item.unit==='kg'?1:(item.unit==='sac'?item.packKg??null:null);
  const matched=packKg!==null&&groups.get(conditionKey(item.name,packKg));
  if(matched)matched.aliases.push(item.id);
  else leftover.push({...item,packKg,aliases:[]});
 }
 return [...leftover,...groups.values()];
}
function recipeStockItem(store,ingredient){
 if(!ingredient||!Number.isFinite(ingredient.packKg)||ingredient.packKg<=0)return null;
 const id=conditionKey(ingredient.name,ingredient.packKg);
 const list=ingredientCatalog(store);
 return list.find(x=>x.id===id)??list.find(x=>x.packKg===ingredient.packKg&&normalize(x.name)===normalize(ingredient.name))??null;
}
const byId=(store,id)=>ingredientCatalog(store).find(x=>x.id===id||x.aliases.includes(id));
function forArticle(store,article,when){
 if(typeof article==='object'&&article.formulaId)return history(store).filter(x=>x.formulaId===article.formulaId&&(!when||x.date<=when));
 const id=typeof article==='string'?article:article.ingredientId;
 const item=byId(store,id);
 const aliases=new Set([id,item?.id,...item?.aliases??[]]);
 return history(store).filter(x=>x.ingredientId&&aliases.has(x.ingredientId)&&(!when||x.date<=when));
}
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
 const item=input.formulaId?store.formulas.find(x=>x.id===input.formulaId):byId(store,input.ingredientId);
 need(item,'Sélectionnez un article de ce magasin.');
 need(typeof input.id==='string'&&/^[\w-]{1,90}$/.test(input.id),'Référence invalide.');
 need(validDate(input.date),'Saisissez une date valide (AAAA-MM-JJ).');
 const operations=store.operations??[];
 const previous=operations.find(x=>x.id===input.id);
 const record={id:input.id,kind,...(input.formulaId?{formulaId:item.id,unit:'sac'}:{ingredientId:item.id,unit:item.unit,...(item.id.startsWith('recipe~')?{itemName:item.name,packKg:item.packKg}:{})}),date:input.date,...(input.batchId?{batchId:input.batchId,batchSize:input.batchSize}:{}),
  ...(kind==='purchase'||digits(input.amount)?amounts(input.quantity,input.mode,input.amount,{allowZero:kind==='count'}):{quantity:decimal(input.quantity)})};
 if(previous){
  const oldItem=previous.ingredientId===record.ingredientId?null:byId(store,previous.ingredientId);
  need(Object.keys(record).every(k=>record[k]===previous[k]||oldItem?.id===record.ingredientId&&['ingredientId','itemName','packKg'].includes(k)),'Une opération utilise déjà cette référence.');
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
 const filled=rows.map((row,index)=>({row,index})).filter(({row})=>digits(row.quantity)||digits(row.amount));
 need(filled.length>0,'Renseignez une quantité pour au moins un article.');
 const prior=(store.operations??[]).filter(x=>x.batchId===id);
 need(prior.length===0||prior.length===filled.length,'Cette opération contient déjà un autre nombre de lignes.');
 const used=new Set();
 return filled.reduce((s,{row,index},i)=>{
  try{
   const key=articleKey({...row,ingredientId:byId(store,row.ingredientId)?.id??row.ingredientId});
   need(kind!=='count'||!used.has(key),'Comptez cet article une seule fois.');
   used.add(key);
   return record(s,storeId,kind,{...row,id:id+'-'+i,date,batchId:id,batchSize:filled.length});
  }catch(e){throw new Error('Ligne '+(index+1)+' : '+e.message);}
 },state);
}
function recipeIngredients(store,formulaId){
 const formula=store.formulas.find(x=>x.id===formulaId);
 if(formula?.recipe)return [...new Map(formula.recipe.ingredients.map(i=>recipeStockItem(store,i)).filter(Boolean).map(i=>[i.id,i])).values()];
 const ids=(formula?.versions?.at(-1)?.rows??[]).map(x=>x.ingredientId);
 return [...new Map(ids.map(id=>byId(store,id)).filter(Boolean).map(i=>[i.id,i])).values()];
}
module.exports={amounts,history,stockAt,record,recordBatch,ownStore,articleKey,recipeIngredients,lastValuation,lastPurchase,ingredientCatalog,recipeStockItem};
