'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{deflateSync}=require('node:zlib');
const {makePublicThumbnail,validPhotoB64,MAX_INPUT_BYTES,MAX_PHOTO_B64}=require('./photo.cjs');
const encodeJpeg=require('./vendor/jpeg-encoder.cjs'),decodeJpeg=require('./vendor/jpeg-decoder.cjs');
const pngSig=Buffer.from([137,80,78,71,13,10,26,10]);
function crc32(data){
 let c=0xffffffff;for(const b of data){c^=b;for(let i=0;i<8;i++)c=c&1?0xedb88320^(c>>>1):c>>>1;}return (c^0xffffffff)>>>0;
}
function chunk(tag,data){
 const h=Buffer.alloc(8);h.writeUInt32BE(data.length);h.write(tag,4,'ascii');
 const tail=Buffer.alloc(4);tail.writeUInt32BE(crc32(Buffer.concat([h.subarray(4),data])));
 return Buffer.concat([h,data,tail]);
}
function png(width,height,{type=6,depth=8,interlace=0,raw,metadata,palette,trns}={}){
 const header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=depth;header[9]=type;header[12]=interlace;
 return Buffer.concat([pngSig,chunk('IHDR',header),...(palette?[chunk('PLTE',palette)]:[]),...(trns?[chunk('tRNS',trns)]:[]),...(metadata?[chunk('tEXt',Buffer.from(metadata))]:[]),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
function pixels(width,height){
 const data=new Uint8Array(width*height*4);let s=7;
 for(let i=0;i<data.length;i+=4){s=(s*1664525+1013904223)>>>0;data[i]=s&255;data[i+1]=(s>>8)&255;data[i+2]=(s>>16)&255;data[i+3]=255;}
 return data;
}
function result(value){
 assert.ok(validPhotoB64(value));assert.ok(value.length<=MAX_PHOTO_B64);
 const bytes=Buffer.from(value,'base64'),image=decodeJpeg(bytes,{useTArray:true});
 assert.ok(image.width<=256&&image.height<=256);assert.equal(image.exifBuffer,undefined);assert.equal(image.comments,undefined);return image;
}
test('real synthetic JPEG is downscaled, bounded, re-encoded without original metadata and works without Buffer',()=>{
 const jpeg=encodeJpeg({width:640,height:480,data:pixels(640,480),comments:['secret comment'],exifBuffer:Uint8Array.from([69,120,105,102,0,0,73,73,42,0,8,0,0,0,0,0,0,0,0,0])},85).data;
 const original=Buffer.from(jpeg);
 assert.ok(original.includes(Buffer.from('secret comment')));
 const previous=global.Buffer;let photo;
 try{global.Buffer=undefined;photo=makePublicThumbnail(jpeg);assert.equal(validPhotoB64(photo),true);}finally{global.Buffer=previous;}
 const image=result(photo);assert.equal(image.width,256);assert.equal(image.height,192);
 assert.equal(Buffer.from(photo,'base64').includes(Buffer.from('secret comment')),false);
 assert.equal(Buffer.from(photo,'base64').includes(Buffer.from('Exif')),false);
});
test('real RGBA PNG preserves aspect and composites transparent pixels onto white without metadata',()=>{
 const w=300,h=150,raw=Buffer.alloc((1+w*4)*h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*(w*4+1)+1+x*4;raw[i]=255;raw[i+3]=x<w/2?0:255;}
 const image=result(makePublicThumbnail(png(w,h,{raw,metadata:'person\0test private metadata'})));
 assert.equal(image.width,256);assert.equal(image.height,128);
 assert.ok(image.data[0]>235&&image.data[1]>235&&image.data[2]>235);
 const i=(image.width-1)*4;assert.ok(image.data[i]>235&&image.data[i+1]<20&&image.data[i+2]<20);
});
test('palette PNG, low bit depth and transparency decode correctly',()=>{
 const data=png(4,2,{type:3,depth:2,raw:Buffer.from([0,0x1b,0,0x1b]),palette:Buffer.from([255,255,255,255,0,0,0,255,0,0,0,255]),trns:Buffer.from([0,255,255,255])});
 const img=result(makePublicThumbnail(data));assert.equal(img.width,4);assert.equal(img.height,2);
});
test('PNG Adam7 interlacing accepted, scanline output bounded and malformed formats rejected',()=>{
 const w=5,h=4,passes=[[0,0,8,8],[4,0,8,8],[0,4,4,8],[2,0,4,4],[0,2,2,4],[1,0,2,2],[0,1,1,2]],rows=[];
 for(const [x,y,dx,dy] of passes){const pw=Math.max(0,Math.ceil((w-x)/dx)),ph=Math.max(0,Math.ceil((h-y)/dy));if(!pw||!ph)continue;for(let j=0;j<ph;j++){const row=Buffer.alloc(1+pw*4,255);row[0]=0;rows.push(row);}}
 const img=result(makePublicThumbnail(png(w,h,{raw:Buffer.concat(rows),interlace:1})));assert.equal(img.width,w);assert.equal(img.height,h);
 assert.throws(()=>makePublicThumbnail(png(1,1,{raw:Buffer.alloc(100000)})),/Photo/);
 assert.throws(()=>makePublicThumbnail(png(10000,1,{raw:Buffer.alloc(8)})),/Photo/);
 assert.throws(()=>makePublicThumbnail(new Uint8Array(MAX_INPUT_BYTES+1)),/Photo/);
 assert.throws(()=>makePublicThumbnail(Buffer.from('GIF89a blah')),/Photo/);
 const corrupt=png(1,1,{raw:Buffer.from([0,255,255,255,255])});corrupt[corrupt.length-1]^=1;
 assert.throws(()=>makePublicThumbnail(corrupt),/Photo/);
});
test('validation rejects malicious base64, metadata, oversized dimensions, invalid markers and noncanonical encoding',()=>{
 const bytes=encodeJpeg({width:257,height:1,data:pixels(257,1)},60).data;
 assert.equal(validPhotoB64(Buffer.from(bytes).toString('base64')),false);
 const normal=encodeJpeg({width:16,height:16,data:pixels(16,16)},60).data;
 const clean=makePublicThumbnail(normal);
 assert.equal(validPhotoB64(clean),true);
 assert.equal(validPhotoB64('data:image/jpeg;base64,'+clean),false);
 assert.equal(validPhotoB64(clean+'AAAA'),false);
 assert.equal(validPhotoB64(clean.slice(0,-4)),false);
 const bad=Buffer.concat([Buffer.from(normal).subarray(0,2),Buffer.from([255,254,0,6,116,101,115,116]),Buffer.from(normal).subarray(2)]);
 assert.equal(validPhotoB64(bad.toString('base64')),false);
 assert.equal(validPhotoB64('/9j/'+'A'.repeat(MAX_PHOTO_B64)),false);
});
