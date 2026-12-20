'use strict';

const levels=Object.freeze([
 Object.freeze({id:'xs',label:'Très petite',factor:0.85}),
 Object.freeze({id:'s',label:'Petite',factor:0.925}),
 Object.freeze({id:'m',label:'Standard',factor:1}),
 Object.freeze({id:'l',label:'Grande',factor:1.15}),
 Object.freeze({id:'xl',label:'Très grande',factor:1.3}),
]);
const getLevel=id=>levels.find(x=>x.id===id)??levels[2];
const levelOf=state=>getLevel(state?.devicePreferences?.textSize);
function selectLevel(state,id){
 if(!levels.some(x=>x.id===id))throw new Error('Taille de texte inconnue.');
 return levelOf(state).id===id?state:{...state,devicePreferences:{...state.devicePreferences,textSize:id}};
}
function typography(style,factor,{nested=false}={}){
 if(factor===1)return undefined;
 const out={};
 if(typeof style?.fontSize==='number')out.fontSize=style.fontSize*factor;
 else if(!nested)out.fontSize=14*factor;
 if(typeof style?.lineHeight==='number')out.lineHeight=style.lineHeight*factor;
 return Object.keys(out).length?out:undefined;
}
module.exports={levels,getLevel,levelOf,selectLevel,typography};
