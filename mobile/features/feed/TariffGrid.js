import React,{useState} from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { Text } from '../layout/AppText';
import {colors,ui} from '../access/chrome';
const {grid,GAP,tariffDate}=require('./tariff-grid.cjs');
export default function TariffGrid({tariffs,onOpen}){
 const [width,setWidth]=useState(0);
 const {fontScale}=useWindowDimensions();
 const {cardWidth}=grid(width,fontScale);
 return <View onLayout={e=>setWidth(e.nativeEvent.layout.width)}
   style={{flexDirection:'row',flexWrap:'wrap',alignItems:'stretch',gap:GAP}}>
  {tariffs.slice().reverse().map(t=>{
   const date=tariffDate(t.effectiveDate),title='Tarif '+t.code;
   return <Pressable key={t.id} accessibilityRole="button"
    accessibilityLabel={title+', date d’effet '+date}
    accessibilityHint="Ouvre le détail des prix" onPress={()=>onOpen(t.id)}
    style={({pressed})=>({width:cardWidth||'100%',minHeight:64,paddingVertical:8,paddingHorizontal:10,
     justifyContent:'center',gap:2,borderWidth:1,borderRadius:10,borderColor:colors.line,
     backgroundColor:pressed?colors.soft:colors.white})}>
    <Text style={{fontSize:20,fontWeight:'800',color:colors.navy}}>{title}</Text>
    <Text style={ui.muted}>{date}</Text>
   </Pressable>;
  })}
 </View>;
}
