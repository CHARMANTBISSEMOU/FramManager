import React from 'react';
import {View} from 'react-native';

export default function ModuleIcon({kind,color,size=22}){
 const pharmacy=kind==='vet'||kind==='pharmacy',store=kind==='feed'||kind==='store';
 if(!pharmacy&&!store)return null;
 const u=size/24, stroke=Math.max(1,1.65*u);
 function shape(left,top,width,height,style){
  return React.createElement(View,{key:left+':'+top+':'+width+':'+height,style:{
   position:'absolute',left:left*u,top:top*u,width:width*u,height:height*u,...style
  }});
 }
 const outline=(radius=1.5)=>({borderColor:color,borderWidth:stroke,borderRadius:radius*u});
 const solid={backgroundColor:color,borderRadius:0.65*u};
 const parts=store?[
  shape(4.5,8,15,13,outline()),
  shape(2.5,3,19,7,{...outline(),borderBottomLeftRadius:2.5*u,borderBottomRightRadius:2.5*u}),
  shape(8.3,4,1.7,5.5,solid),
  shape(14,4,1.7,5.5,solid),
  shape(10,14,5,7,{...outline(0.8),borderBottomWidth:0}),
 ]:[
  shape(5,9,14,13,outline(2.8)),
  shape(7,2.5,10,4.5,outline(1.2)),
  shape(8.5,6.5,1.6,3,solid),
  shape(13.9,6.5,1.6,3,solid),
  shape(11.05,12,1.9,7,solid),
  shape(8.5,14.55,7,1.9,solid),
 ];
 return React.createElement(View,{
  accessible:false,accessibilityElementsHidden:true,importantForAccessibility:'no-hide-descendants',
  pointerEvents:'none',style:{width:size,height:size,position:'relative',flexShrink:0}
 },parts);
}
