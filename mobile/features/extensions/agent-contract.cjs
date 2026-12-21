'use strict';
// Transport-neutral boundary. The caller supplies the selected action, never a route.
// No network, data export, direct SQLite access, or action execution is possible here.
const assistant=require('./assistant.cjs');
const version=1;
const proposed=new WeakMap();
const actionPattern=/^[a-z][a-z0-9-]{0,79}$/;
const location=r=>JSON.stringify([
 r?.name,r?.orgId,r?.farmId,r?.bandId,r?.subject,r?.storeId,r?.itemId,
 r?.kind,r?.person,r?.variant
]);
const rejection=reason=>({reason});
function start(state,route){
 const actions=assistant.choices(state,route).map(x=>Object.freeze({id:x.id,title:x.title}));
 // Only this payload could be handed to a future adapter. The policy ticket stays local.
 return Object.freeze({payload:Object.freeze({version,actions:Object.freeze(actions)}),
  session:state.session??null,location:location(route)});
}
function propose(turn,value,state,route){
 // Read data descriptors so hostile accessors are not consulted.
 if(!value||typeof value!=='object'||Array.isArray(value))return rejection('invalid');
 let fields;try{fields=Object.getOwnPropertyDescriptors(value);}catch{return rejection('invalid');}
 const keys=Reflect.ownKeys(fields);
 if(keys.length!==2||!Object.hasOwn(fields.version??{},'value')||!Object.hasOwn(fields.actionId??{},'value'))return rejection('invalid');
 const actionId=fields.actionId.value;
 if(fields.version.value!==version||typeof actionId!=='string'||!actionPattern.test(actionId))return rejection('invalid');
 if(!turn||turn.session!==(state.session??null)||turn.location!==location(route))return rejection('stale');
 if(!turn.payload.actions.some(x=>x.id===actionId))return rejection('denied');
 const preview=assistant.choose(actionId,state,route);
 if(!preview)return rejection('denied');
 proposed.set(preview,turn);
 return Object.freeze(preview);
}
function confirm(turn,preview,state,route){
 if(!turn||turn.session!==(state.session??null)||turn.location!==location(route))return null;
 if(proposed.get(preview)!==turn)return null;
 proposed.delete(preview);
 return assistant.confirm(preview,state,route);
}
module.exports={version,start,propose,confirm};
