import React from 'react';
import {View} from 'react-native';

const aliases={pharmacy:'vet',store:'feed'};
const glyphs=['home','feed','vet','chat','alerts','settings'];

// All six glyphs share a 24-point grid and rounded, optically similar strokes.
export default function ModuleIcon({kind,color,size=22}){
 const glyph=aliases[kind]??kind;
 if(!glyphs.includes(glyph))return null;
 const u=size/24,stroke=1.75*u,parts=[];
 function rect(left,top,width,height,style){
  parts.push(React.createElement(View,{key:parts.length,style:{
   position:'absolute',left:left*u,top:top*u,width:width*u,height:height*u,...style
  }}));
 }
 const box=(x,y,w,h,r=1.7,edges)=>rect(x,y,w,h,{borderColor:color,borderWidth:stroke,borderRadius:r*u,...edges});
 const fill=(x,y,w,h,r=0.8)=>rect(x,y,w,h,{backgroundColor:color,borderRadius:r*u});
 function line(x1,y1,x2,y2,weight=1.75){
  const dx=x2-x1,dy=y2-y1,len=Math.hypot(dx,dy);
  rect((x1+x2-len)/2,(y1+y2-weight)/2,len,weight,{
   backgroundColor:color,borderRadius:weight*u/2,transform:[{rotate:Math.atan2(dy,dx)+'rad'}]
  });
 }
 switch(glyph){
  case 'home':
   line(2.2,11.2,12.35,2.7,1.9);line(11.65,2.7,21.8,11.2,1.9);
   box(5,9.3,14,12,1.8,{borderTopWidth:0,borderTopLeftRadius:0,borderTopRightRadius:0});
   box(9.5,14,5,7.3,1.35,{borderBottomWidth:0,borderBottomLeftRadius:0,borderBottomRightRadius:0});
   break;
  case 'feed':
   box(4.1,10,15.8,11.3,2,{borderTopWidth:0,borderTopLeftRadius:0,borderTopRightRadius:0});
   box(2.4,3.5,19.2,6.9,2.15);
   line(8.75,4.6,8.05,9.7,1.55);line(15.25,4.6,15.95,9.7,1.55);
   box(8,13,4.4,4.2,0.7);box(14.2,13.1,3.1,8.2,0.75,{borderBottomWidth:0,borderBottomLeftRadius:0,borderBottomRightRadius:0});
   break;
  case 'vet':
   box(4.4,8.55,15.2,13,3.4);
   box(7.1,2.55,9.8,4.9,1.35);
   fill(8.3,6.8,1.6,2.3);fill(14.1,6.8,1.6,2.3);
   fill(11.05,11.7,1.9,6.65);fill(8.68,14.075,6.65,1.9);
   break;
  case 'chat':
   box(2.9,4.15,18.2,13.2,4.1,{borderBottomLeftRadius:1.5*u});
   line(5.2,16.5,5.2,21,1.65);line(4.7,20.5,10.5,16.6,1.65);
   fill(6.75,9.65,2,2,1);fill(11,9.65,2,2,1);fill(15.25,9.65,2,2,1);
   break;
  case 'alerts':
   box(5.6,4.45,12.8,12.4,6.3,{borderBottomWidth:0,borderBottomLeftRadius:0,borderBottomRightRadius:0});
   fill(11.15,2.35,1.7,2.75,0.85);
   line(5.75,14.6,3.45,18.05);line(18.25,14.6,20.55,18.05);
   fill(3.15,17.2,17.7,1.75,0.875);fill(9.65,20.15,4.7,1.75,0.875);
   break;
  case 'settings':
   box(4.9,4.9,14.2,14.2,7.1);box(9.05,9.05,5.9,5.9,2.95);
   for(let i=0;i<8;i++){
    const a=i*Math.PI/4,c=Math.cos(a),s=Math.sin(a);
    line(12+6.15*c,12+6.15*s,12+10.15*c,12+10.15*s,2.45);
   }
   break;
 }
 return React.createElement(View,{
  accessible:false,accessibilityElementsHidden:true,importantForAccessibility:'no-hide-descendants',
  pointerEvents:'none',style:{width:size,height:size,position:'relative',flexShrink:0}
 },parts);
}
