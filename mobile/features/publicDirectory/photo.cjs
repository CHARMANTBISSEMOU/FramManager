'use strict';
const decodeJpeg=require('./vendor/jpeg-decoder.cjs');
const encodeJpeg=require('./vendor/jpeg-encoder.cjs');
const {Inflate}=require('./vendor/pako-inflate.cjs');
const MAX_INPUT_BYTES=8*1024*1024,MAX_PHOTO_B64=48000,MAX_DIM=6000,MAX_PIXELS=12000000,MAX_EDGE=256;
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const fail=()=>{throw Error('Photo trop volumineuse ou format non pris en charge. Choisissez une image JPEG ou PNG plus petite.');};
const safeDimensions=(width,height,maxDim=MAX_DIM,maxPixels=MAX_PIXELS)=>Number.isInteger(width)&&Number.isInteger(height)&&width>0&&height>0&&width<=maxDim&&height<=maxDim&&width*height<=maxPixels;
function b64(bytes){
 let out='';
 for(let i=0;i<bytes.length;i+=3){
  const a=bytes[i],b=bytes[i+1]??0,c=bytes[i+2]??0;
  out+=alphabet[a>>2]+alphabet[((a&3)<<4)|(b>>4)]+(i+1<bytes.length?alphabet[((b&15)<<2)|(c>>6)]:'=')+(i+2<bytes.length?alphabet[c&63]:'=');
 }
 return out;
}
function fromB64(value,maxBytes=MAX_PHOTO_B64){
 if(typeof value!=='string'||value.length<20||value.length>maxBytes||value.length%4||!value.startsWith('/9j/')||!/^[A-Za-z0-9+/]+={0,2}$/.test(value))return null;
 const pad=value.endsWith('==')?2:value.endsWith('=')?1:0;
 const out=new Uint8Array(value.length/4*3-pad);
 let j=0;
 for(let i=0;i<value.length;i+=4){
  const a=alphabet.indexOf(value[i]),b=alphabet.indexOf(value[i+1]),c=Math.max(0,alphabet.indexOf(value[i+2])),d=Math.max(0,alphabet.indexOf(value[i+3]));
  out[j++]=(a<<2)|(b>>4);
  if(j<out.length)out[j++]=((b&15)<<4)|(c>>2);
  if(j<out.length)out[j++]=((c&3)<<6)|d;
 }
 if(b64(out)!==value)return null;
 return out;
}
function validPhotoB64(value,maxBytes=MAX_PHOTO_B64,maxEdge=MAX_EDGE){
 const bytes=fromB64(value,maxBytes);
 if(!bytes||bytes[0]!==255||bytes[1]!==216)return false;
 let pos=2,frame=false;
 while(pos+3<bytes.length){
  if(bytes[pos++]!==255)return false;
  while(bytes[pos]===255)pos++;
  const marker=bytes[pos++],len=(bytes[pos]<<8)|bytes[pos+1];
  if(len<2||pos+len>bytes.length)return false;
  if(marker===0xc0){
   if(frame||len<11||bytes[pos+2]!==8)return false;
   const height=(bytes[pos+3]<<8)|bytes[pos+4],width=(bytes[pos+5]<<8)|bytes[pos+6];
   if(width<1||height<1||width>maxEdge||height>maxEdge||bytes[pos+7]!==3)return false;
   frame=true;
  }else if(marker===0xe0){
   if(len!==16||bytes[pos+2]!==74||bytes[pos+3]!==70||bytes[pos+4]!==73||bytes[pos+5]!==70||bytes[pos+6]!==0||bytes[pos+14]!==0||bytes[pos+15]!==0)return false;
  }else if(marker===0xda){
   if(!frame)return false;
   pos+=len;
   while(pos<bytes.length-1){
    if(bytes[pos++]!==255)continue;
    while(bytes[pos]===255)pos++;
    const end=bytes[pos++];
    if(end===217)return pos===bytes.length;
    if(end!==0&&!(end>=208&&end<=215))return false;
   }
   return false;
  }else if(marker!==0xdb&&marker!==0xc4&&marker!==0xdd)return false;
  pos+=len;
 }
 return false;
}
const u16=(a,i)=>(a[i]<<8)|a[i+1];
const u32=(a,i)=>((a[i]*0x1000000)+(a[i+1]<<16)+(a[i+2]<<8)+a[i+3])>>>0;
const signature=[137,80,78,71,13,10,26,10];
const pngSignature=a=>a.length>=8&&signature.every((x,i)=>a[i]===x);
const crcTable=new Uint32Array(256);
for(let n=0;n<256;n++){let c=n;for(let i=0;i<8;i++)c=c&1?(0xedb88320^(c>>>1)):(c>>>1);crcTable[n]=c>>>0;}
function crc32(a,start,end){let c=0xffffffff;for(let i=start;i<end;i++)c=crcTable[(c^a[i])&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function paeth(a,b,c){const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;}
function decodePng(bytes,maxDim=MAX_DIM,maxPixels=MAX_PIXELS){
 let off=8,width,height,depth,type,interlace,channels,palette=null,trns=null,seenIDAT=false,idatEnded=false,ended=false,parts=[],compressedLength=0;
 const types={0:[1,2,4,8,16],2:[8,16],3:[1,2,4,8],4:[8,16],6:[8,16]};
 const channelCount={0:1,2:3,3:1,4:2,6:4};
 let chunks=0;
 while(off+12<=bytes.length&&++chunks<=4096){
  const n=u32(bytes,off),start=off+8,end=start+n;
  if(end+4>bytes.length||crc32(bytes,off+4,end)!==u32(bytes,end))fail();
  const tag=String.fromCharCode(...bytes.subarray(off+4,off+8)),data=bytes.subarray(start,end);
  if(chunks===1&&tag!=='IHDR')fail();
  if(seenIDAT&&tag!=='IDAT')idatEnded=true;
  switch(tag){
   case 'IHDR':
    if(chunks!==1||n!==13)fail();
    width=u32(data,0);height=u32(data,4);depth=data[8];type=data[9];interlace=data[12];channels=channelCount[type];
    if(!safeDimensions(width,height,maxDim,maxPixels)||!types[type]?.includes(depth)||data[10]!==0||data[11]!==0||interlace>1)fail();
    break;
   case 'PLTE':
    if(palette||seenIDAT||!n||n%3||n>768||type===0||type===4||type===3&&n/3>2**depth)fail();
    palette=data;break;
   case 'tRNS':
    if(trns||seenIDAT||type===3&&(!palette||n===0||n>palette.length/3)||type===0&&n!==2||type===2&&n!==6||type===4||type===6)fail();
    trns=data;break;
   case 'IDAT':
    if(idatEnded||type===3&&!palette)fail();seenIDAT=true;parts.push(data);compressedLength+=n;break;
   case 'IEND':
    if(n!==0||!seenIDAT||end+4!==bytes.length)fail();ended=true;break;
   case 'acTL':case 'fcTL':case 'fdAT':fail();break;
   default:
    // Unknown critical chunks cannot be decoded safely. Other metadata is discarded.
    if(!(bytes[off+4]&32))fail();
  }
  off=end+4;if(ended)break;
 }
 if(!ended||!compressedLength)fail();
 const passes=interlace?[[0,0,8,8],[4,0,8,8],[0,4,4,8],[2,0,4,4],[0,2,2,4],[1,0,2,2],[0,1,1,2]]:[[0,0,1,1]];
 const info=passes.map(([x,y,dx,dy])=>({x,y,dx,dy,pw:Math.max(0,Math.ceil((width-x)/dx)),ph:Math.max(0,Math.ceil((height-y)/dy))})).filter(p=>p.pw&&p.ph);
 let expected=0;
 for(const p of info){p.rowBytes=Math.ceil(p.pw*channels*depth/8);expected+=(p.rowBytes+1)*p.ph;}
 if(expected>maxPixels*8+maxDim*8)fail();
 const compressed=new Uint8Array(compressedLength);let cursor=0;
 for(const data of parts){compressed.set(data,cursor);cursor+=data.length;}
 const raw=new Uint8Array(expected);let produced=0;
 const dec=new Inflate({windowBits:15,chunkSize:16384});
 dec.onData=chunk=>{if(produced+chunk.length>expected)fail();raw.set(chunk,produced);produced+=chunk.length;};
 if(!dec.push(compressed,true)||dec.err||!dec.ended||produced!==expected)fail();
 const pixels=new Uint8Array(width*height*4),filterBpp=Math.max(1,Math.ceil(channels*depth/8));
 const sample=(row,index)=>{
  if(depth===16)return u16(row,index*2);
  if(depth===8)return row[index];
  const bit=index*depth;return (row[bit>>3]>>(8-depth-(bit&7)))&((1<<depth)-1);
 };
 const conv=x=>depth===16?Math.round(x*255/65535):depth===8?x:Math.round(x*255/((1<<depth)-1));
 cursor=0;
 for(const p of info){
  let prev=new Uint8Array(p.rowBytes);
  for(let py=0;py<p.ph;py++){
   const filter=raw[cursor++],row=raw.subarray(cursor,cursor+p.rowBytes);cursor+=p.rowBytes;
   if(filter>4)fail();
   for(let j=0;j<row.length;j++){
    const left=j>=filterBpp?row[j-filterBpp]:0,up=prev[j],ul=j>=filterBpp?prev[j-filterBpp]:0;
    const bias=filter===0?0:filter===1?left:filter===2?up:filter===3?(left+up)>>1:paeth(left,up,ul);
    row[j]=(row[j]+bias)&255;
   }
   for(let px=0;px<p.pw;px++){
    const i=((p.y+py*p.dy)*width+p.x+px*p.dx)*4,s=px*channels;
    let r,g,b,a=255,v=sample(row,s);
    if(type===3){
     if(v>=palette.length/3)fail();
     r=palette[v*3];g=palette[v*3+1];b=palette[v*3+2];a=trns?.[v]??255;
    }else if(type===0||type===4){
     r=g=b=conv(v);if(type===4)a=conv(sample(row,s+1));else if(trns&&v===u16(trns,0))a=0;
    }else{
     const gv=sample(row,s+1),bv=sample(row,s+2);r=conv(v);g=conv(gv);b=conv(bv);
     if(type===6)a=conv(sample(row,s+3));else if(trns&&v===u16(trns,0)&&gv===u16(trns,2)&&bv===u16(trns,4))a=0;
    }
    pixels[i]=r;pixels[i+1]=g;pixels[i+2]=b;pixels[i+3]=a;
   }
   prev=row;
  }
 }
 return {width,height,data:pixels};
}
function orientation(exif){
 if(!(exif instanceof Uint8Array))return 1;
 try{
  let off=0;if(exif[0]===0)off=1; // jpeg-js payload begins immediately after "Exif\0"
  if(exif.length-off<8)return 1;
  const view=new DataView(exif.buffer,exif.byteOffset+off,exif.length-off);
  const endian=view.getUint16(0),little=endian===0x4949;
  if(!little&&endian!==0x4d4d||view.getUint16(2,little)!==42)return 1;
  const ifd=view.getUint32(4,little),num=view.getUint16(ifd,little);
  if(num>1024)return 1;
  for(let i=0;i<num;i++){
   const p=ifd+2+i*12;
   if(view.getUint16(p,little)===0x0112&&view.getUint16(p+2,little)===3&&view.getUint32(p+4,little)===1){const n=view.getUint16(p+8,little);return n>=1&&n<=8?n:1;}
  }
 }catch{}
 return 1;
}
function sampleWhite(image,x,y,k){
 const i=(y*image.width+x)*4;const a=image.data[i+3];return (image.data[i+k]*a+255*(255-a))/255;
}
function resize(image,edge){
 const sw=image.width,sh=image.height,ori=orientation(image.exifBuffer),rotated=ori>=5,ow=rotated?sh:sw,oh=rotated?sw:sh;
 const scale=Math.min(1,edge/Math.max(ow,oh)),width=Math.max(1,Math.round(ow*scale)),height=Math.max(1,Math.round(oh*scale)),data=new Uint8Array(width*height*4);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const ox=Math.max(0,Math.min(ow-1,(x+0.5)*ow/width-0.5)),oy=Math.max(0,Math.min(oh-1,(y+0.5)*oh/height-0.5));
  let sx=ox,sy=oy;
  switch(ori){
   case 2:sx=sw-1-ox;break;case 3:sx=sw-1-ox;sy=sh-1-oy;break;case 4:sy=sh-1-oy;break;
   case 5:sx=oy;sy=ox;break;case 6:sx=oy;sy=sh-1-ox;break;case 7:sx=sw-1-oy;sy=sh-1-ox;break;case 8:sx=sw-1-oy;sy=ox;break;
  }
  const x0=Math.floor(sx),x1=Math.min(sw-1,x0+1),y0=Math.floor(sy),y1=Math.min(sh-1,y0+1),fx=sx-x0,fy=sy-y0,i=(y*width+x)*4;
  for(let k=0;k<3;k++)data[i+k]=Math.round((sampleWhite(image,x0,y0,k)*(1-fx)+sampleWhite(image,x1,y0,k)*fx)*(1-fy)+(sampleWhite(image,x0,y1,k)*(1-fx)+sampleWhite(image,x1,y1,k)*fx)*fy);
  data[i+3]=255;
 }
 return {width,height,data};
}
function makeThumbnail(bytes,maxEdge=MAX_EDGE,maxBytes=MAX_PHOTO_B64,limits=null){
 const maxInput=limits?.maxInput??MAX_INPUT_BYTES,maxDim=limits?.maxDim??MAX_DIM,
       maxPixels=limits?.maxPixels??MAX_PIXELS,maxPngPixels=limits?.maxPngPixels??MAX_PIXELS;
 try{
  if(!(bytes instanceof Uint8Array)||bytes.length<8)throw Error('Format non pris en charge.');
  if(bytes.length>maxInput)throw Error('Taille de fichier supérieure à la limite.');
  let image;
  if(pngSignature(bytes))image=decodePng(bytes,maxDim,maxPngPixels);
  else if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)image=decodeJpeg(bytes,{useTArray:true,formatAsRGBA:true,tolerantDecoding:false,maxResolutionInMP:maxPixels/1000000,maxMemoryUsageInMB:limits?.maxMemoryMB??96,...(limits?{maxOutputEdge:maxEdge*2,maxInputDimension:maxDim}:{})});
  else throw Error('Format non pris en charge.');
  if(!safeDimensions(image.width,image.height,maxDim,maxPixels)||image.data.length!==image.width*image.height*4)fail();
  for(const edge of limits?[maxEdge,Math.round(maxEdge*0.85),Math.round(maxEdge*0.7),Math.round(maxEdge*0.5)]:[maxEdge,Math.round(maxEdge*0.75),Math.round(maxEdge*0.5)]){
   const thumbnail=resize(image,edge);
   for(const quality of [82,67,52,37]){
    const out=b64(encodeJpeg(thumbnail,quality).data);
    if(out.length<=maxBytes&&validPhotoB64(out,maxBytes,maxEdge))return out;
   }
  }
  fail();
 }catch(e){
  if(limits){
   if(/limit|memory|mémoire|allocat|dimension|resolution|volumineuse/i.test(e?.message??''))throw Error('Photo exceptionnellement grande. Utilisez « Recadrer une image » pour la réduire automatiquement ; le brouillon reste intact.');
   throw Error('Photo illisible. Essayez le recadrage ou une photo JPEG/PNG ; le brouillon reste intact.');
  }
  fail();
 }
}
const makePublicThumbnail=bytes=>makeThumbnail(bytes);
module.exports={makePublicThumbnail,makeThumbnail,validPhotoB64,MAX_INPUT_BYTES,MAX_PHOTO_B64,MAX_EDGE};
