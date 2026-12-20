'use strict';
const a=require('../access/model.cjs'),links=require('../moduleLinks/model.cjs');
function pendingAccess(state){
 return a.companies(state).filter(o=>o.owner===state.session).map(o=>({
  id:o.id,name:o.name,count:(state.requests??[]).filter(x=>x.orgId===o.id&&x.status==='pending').length
 })).filter(o=>o.count>0);
}
function alertSummary(state){
 const access=pendingAccess(state),incoming=links.inbox(state);
 return {access,incoming,count:incoming.length+access.reduce((n,o)=>n+o.count,0)};
}
module.exports={alertSummary};
