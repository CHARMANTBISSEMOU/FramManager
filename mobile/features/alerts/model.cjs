'use strict';
const a=require('../access/model.cjs'),links=require('../moduleLinks/model.cjs');
const {groups}=require('../sharedWorkspace/audit.cjs');
function pendingAccess(state){
 return a.companies(state).filter(o=>o.owner===state.session).map(o=>({
  id:o.id,name:o.name,count:(state.requests??[]).filter(x=>x.orgId===o.id&&x.status==='pending').length
 })).filter(o=>o.count>0);
}
function alertSummary(state){
 const access=pendingAccess(state),incoming=links.inbox(state);
 const changes=groups(state),newChanges=changes.filter(g=>g.unreadDays.length>0).length;
 return {access,incoming,changes,count:newChanges+incoming.length+access.reduce((n,o)=>n+o.count,0)};
}
module.exports={alertSummary};
