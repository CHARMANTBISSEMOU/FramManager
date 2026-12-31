'use strict';
const access=require('./model.cjs');
const {validateGrant}=require('../sharedWorkspace/grant.cjs');
const {idOK}=require('../publicDirectory/model.cjs');
const MAX_REMOTE=20;
const mayGrant=(org,session,farm)=>org?.owner===session&&!!access.memberOf(org,session)&&access.canFarm(org,session,farm);
const localCandidates=(org,session,farm,bandId)=>mayGrant(org,session,farm)?org.members.filter(m=>m.active&&m.id!==org.owner&&access.canFarm(org,m.id,farm)&&(!bandId||!m.bands.includes(bandId))):[];
const eligibleRemote=(row,orgId,farmId,bandId)=>row?.orgId===orgId&&row.status==='accepted'&&row.grant?.farms?.[farmId]&&row.grant.rights.some(x=>x.startsWith('band.'))&&(!bandId||!row.grant.farms[farmId].bands[bandId]);
function addedBandGrant(row,orgId,farmId,band){
 if(!eligibleRemote(row,orgId,farmId,band.id))throw Error('Ce membre ne peut pas accéder à cette bande. Vérifiez ses droits et son accès à la ferme.');
 if(!idOK(band.id)||band.archived)throw Error('Bande indisponible.');
 const g=validateGrant(row.grant),f=g.farms[farmId];
 const added={name:band.name,arrivalDate:band.arrivalDate,...(g.rights.includes('band.expenses')&&band.feedCostMode==='manual'?{feedCostMode:'manual'}:{})};
 return validateGrant({...g,farms:{...g.farms,[farmId]:{...f,bands:{...f.bands,[band.id]:added}}}});
}
module.exports={MAX_REMOTE,mayGrant,localCandidates,eligibleRemote,addedBandGrant};
