'use strict';
const {LIMIT_BYTES,readFile}=require('./model.cjs');
const leaf=uri=>{
 try{return decodeURIComponent(uri.split('/').at(-1)).split('/').at(-1).split(':').at(-1);}catch{return '';}
};
async function chooseDirectory(saf){
 const picked=await saf.requestDirectoryPermissionsAsync();
 return picked?.granted===true&&typeof picked.directoryUri==='string'?picked.directoryUri:null;
}
async function savePortable(saf,backup){
 const directory=await chooseDirectory(saf);if(!directory)return false;
 const uri=await saf.createFileAsync(directory,backup.fileName,'application/json');
 await saf.writeAsStringAsync(uri,backup.content);
 // Read the result back before reporting success. Do not delete a prior file.
 const written=await saf.readAsStringAsync(uri);
 if(written!==backup.content)throw Error('Le fichier écrit n’a pas pu être confirmé. Conservez votre espace actuel et réessayez.');
 return true;
}
async function listPortable(saf){
 const directory=await chooseDirectory(saf);if(!directory)return [];
 const rows=await saf.readDirectoryAsync(directory);
 return rows.filter(x=>typeof x==='string'&&x.startsWith('content://')&&/\.json$/i.test(leaf(x)))
  .map(uri=>({uri,name:leaf(uri)})).slice(0,100);
}
async function readPortable(saf,info,uri){
 if(typeof uri!=='string'||!uri.startsWith('content://'))throw Error('Fichier indisponible.');
 const meta=await info(uri);
 if(!meta?.exists||meta.isDirectory||!Number.isSafeInteger(meta.size)||meta.size<1||meta.size>LIMIT_BYTES)
  throw Error('Taille du fichier inconnue, excessive ou fichier inaccessible.');
 const raw=await saf.readAsStringAsync(uri);
 return {raw,...readFile(raw)};
}
module.exports={savePortable,listPortable,readPortable,leaf};
