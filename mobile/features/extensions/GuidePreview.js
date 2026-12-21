import React from 'react';
import {View} from 'react-native';
import AccessScreens from '../access/AccessScreens';
import Reports from '../reports/Reports';
import FeedStores from '../feed/FeedStores';
import Inventory from '../inventory/Inventory';
import Sales from '../sales/Sales';

const access=require('../access/model.cjs'), feed=require('../feed/model.cjs'), stock=require('../inventory/model.cjs');
const orgId='guide-org',farmId='guide-ferme',bandId='guide-bande',shopId='guide-magasin',itemId='guide-produit';
function example(){
 const owner='guide-proprietaire', date=new Date();
 date.setDate(date.getDate()-11);
 const arrivalDate=date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0');
 let s={...access.initialState(),session:owner,localProfile:{id:owner,name:'Éleveur démo'}};
 s=access.createCompany(s,{id:orgId,name:'Élevage démo'});
 s=access.createFarm(s,orgId,{id:farmId,name:'Ferme démo'});
 s=access.createBand(s,orgId,farmId,{id:bandId,name:'Bande de démonstration',type:'Poulet de chair',arrivalDate,received:100});
 s=feed.create(s,{id:shopId,name:'Magasin de démonstration'});
 s=stock.setModuleEnabled(s,orgId,'vet',true);
 return stock.createVetProduct(s,orgId,farmId,{id:itemId,name:'Produit démo',measure:'ml',purchaseMode:'package',type:'flacon',capacity:'100',count:'5',unitPrice:'1000',effectiveDate:arrivalDate,boughtOn:arrivalDate});
}
const screens={
 bande:[AccessScreens,{name:'band'}],
 rapports:[Reports,{name:'reports'}],
 magasin:[FeedStores,{name:'feed-store',subject:shopId}],
 pharmacie:[Inventory,{name:'inventory-list',kind:'vet'}],
 stock:[Inventory,{name:'inventory-count',kind:'vet',itemId}],
 pdf:[Sales,{name:'result-export'}],
};
const noop=()=>{};
export default function GuidePreview({step}){
 const [state]=React.useState(example);
 const [Screen,route]=screens[step.id];
 return <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{gap:8}}>
  <Screen state={state} route={{orgId,farmId,bandId,...route}} go={noop} back={noop} commit={async()=>state}/>
 </View>;
}
