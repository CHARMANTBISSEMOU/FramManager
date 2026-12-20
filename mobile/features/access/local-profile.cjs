'use strict';

function createLocalProfile(state, id, rawName) {
 if (state.localProfile || state.session) throw new Error('Un espace local existe déjà sur cet appareil.');
 const name=String(rawName??'').trim().replace(/\s+/g,' ');
 if(name.length<2||name.length>70)throw new Error('Indiquez un nom de 2 à 70 caractères.');
 if(!/^local-[a-z0-9-]{8,64}$/.test(id))throw new Error('Identifiant du profil invalide.');
 return {...state,localProfile:{id,name},session:id};
}
function openLocalProfile(state) {
 if(!state.localProfile?.id)throw new Error('Créez d’abord un espace local sur cet appareil.');
 if(state.session&&state.session!==state.localProfile.id)throw new Error('Un autre profil est déjà actif.');
 return state.session===state.localProfile.id?state:{...state,session:state.localProfile.id};
}
function restoreLocalProfile(state) {
 const profile=state.localProfile;
 if(state.session!=null||!profile||!/^local-[a-z0-9-]{8,64}$/.test(profile.id??'')||
    typeof profile.name!=='string'||profile.name.trim().length<2)return state;
 return openLocalProfile(state);
}
module.exports={createLocalProfile,openLocalProfile,restoreLocalProfile};
