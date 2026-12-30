'use strict';
const MAX_PAGES=20;
// An owner's pending request stays visible until dealt with; an applicant's
// response is unread until its exact server revision has been consulted.
const responseKey=row=>row.id+'|'+row.status+'|'+(row.updatedAt??'');
async function collectPages(fetchPage){
 const items=[];let cursor=null;
 for(let page=0;page<MAX_PAGES;page++){
  const result=await fetchPage(cursor);
  items.push(...result.items);
  if(!result.next)return items;
  if(cursor===result.next)throw Error('Pagination des demandes invalide.');
  cursor=result.next;
 }
 throw Error('Trop de demandes pour calculer les alertes. Actualisez la liste.');
}
async function directoryAlerts(api,ownedIds,readKeys=[]){
 const sent=await collectPages(cursor=>api.listMine(cursor));
 const received=(await Promise.all([...new Set(ownedIds)].map(id=>collectPages(cursor=>api.listReceived(id,cursor))))).flat();
 const pending=received.filter(row=>row.status==='pending');
 const unread=sent.filter(row=>row.status!=='pending'&&!readKeys.includes(responseKey(row)));
 return {sent,received,pending,unread,count:pending.length+unread.length};
}
const markRead=(keys,row)=>[...new Set([...keys,responseKey(row)])].slice(-2000);
module.exports={responseKey,collectPages,directoryAlerts,markRead};
