import {Directory,File,Paths} from 'expo-file-system';
import * as Sharing from 'expo-sharing';
const {validPdfUri,okId,safePdfName}=require('./model.cjs');
const root=()=>new Directory(Paths.document,'company-chat-private');
function attachmentFile(id){
 if(!okId(id))throw new Error('Identifiant de fichier invalide.');
 return new File(root(),id+'.pdf');
}
export async function copyPdf(uri,id){
 if(!validPdfUri(uri,Paths.cache.uri))throw new Error('Le fichier doit être un PDF généré dans le cache privé de FramManager.');
 const source=new File(uri);
 if(!source.exists||source.size<5||source.size>20*1024*1024)throw new Error('PDF indisponible ou supérieur à 20 Mo.');
 const handle=source.open();
 try{const header=handle.readBytes(5);if([37,80,68,70,45].some((b,i)=>header[i]!==b))throw new Error('Le fichier ne contient pas un PDF valide.');}
 finally{handle.close();}
 root().create({idempotent:true,intermediates:true});
 const target=attachmentFile(id);
 if(target.exists)throw new Error('Un fichier possède déjà cet identifiant.');
 try{source.copy(target);}catch(e){if(target.exists)target.delete();throw e;}
 return id+'.pdf';
}
export function dropPdf(id){const file=attachmentFile(id);if(file.exists)file.delete();}
export function hasPdf(id){return attachmentFile(id).exists;}

export async function sharePdfCopy(id,name){
 const source=attachmentFile(id);
 if(!source.exists)throw new Error('Cette pièce jointe est introuvable sur cet appareil.');
 if(!await Sharing.isAvailableAsync())throw new Error('Le partage est indisponible sur cet appareil.');
 const folder=new Directory(Paths.cache,'chat-shared-'+id);
 folder.create({idempotent:true,intermediates:true});
 const copy=new File(folder,safePdfName(name));
 if(copy.exists)copy.delete();
 source.copy(copy);
 await Sharing.shareAsync(copy.uri,{mimeType:'application/pdf',UTI:'com.adobe.pdf',dialogTitle:'Ouvrir ou partager une copie du PDF'});
}

// The remote route shares only the report that the user explicitly selected.
const {pdfData,PDF_MAX}=require('./native-chat.cjs');
export async function loadRemotePdf(uri,name){
 if(!validPdfUri(uri,Paths.cache.uri))throw Error('Sélectionnez un PDF généré dans FramManager.');
 const file=new File(uri);
 if(!file.exists||file.size<5||file.size>PDF_MAX)throw Error('PDF indisponible ou supérieur à 480 Kio pour le chat en ligne. Le partage local reste disponible.');
 return pdfData(safePdfName(name),await file.base64(),file.size);
}
export async function shareRemotePdf(input,id,stillAuthorized){
 const data=pdfData(input.name,input.base64,input.size);
 if(!okId(id)||!stillAuthorized())throw Error('La session ou le fichier a changé.');
 if(!await Sharing.isAvailableAsync())throw Error('Le partage est indisponible sur cet appareil.');
 if(!stillAuthorized())throw Error('La session a changé.');
 const directory=new Directory(Paths.cache,'chat-remote-'+id);
 directory.create({idempotent:true,intermediates:true});
 const file=new File(directory,safePdfName(data.name));
 if(file.exists)file.delete();
 try{
  await file.write(data.base64,{encoding:'base64'});
  if(file.size!==data.size||!stillAuthorized())throw Error('Le document ou le compte a changé.');
  await Sharing.shareAsync(file.uri,{mimeType:'application/pdf',UTI:'com.adobe.pdf',dialogTitle:'Ouvrir ou partager ce PDF privé'});
 }finally{if(file.exists)file.delete();}
}
