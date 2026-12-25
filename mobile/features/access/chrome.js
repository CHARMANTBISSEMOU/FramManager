import React from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { Text, TextInput } from '../layout/AppText';
import {useSpotlight,spotlightStyle} from '../extensions/Spotlight';
export const colors={navy:'#15364D',ink:'#172B3B',quiet:'#4A5D6A',base:'#F6F5F0',white:'#FFFFFF',line:'#E3E6E8',soft:'#E9F0F5',green:'#205B41',red:'#8F3C32'};
export function Action({label,onPress,mode='primary',compact=false,disabled=false}) {
 const spotlight=useSpotlight(label);
 return <Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={({pressed})=>[ui.button,ui[mode],compact&&ui.compact,spotlight&&spotlightStyle,(pressed||disabled)&&{opacity:0.7}]}>
  <Text style={[ui.actionText,mode==='primary'&&{color:'#FFF'},mode==='danger'&&{color:colors.red}]}>{label}</Text>
 </Pressable>;
}
export function Tile({title,detail,onPress,onLongPress,tint=false,icon,children}) {
 const spotlight=useSpotlight(title);
 const content=<>{icon&&<View style={ui.icon}><Text style={ui.iconText}>{icon}</Text></View>}<View style={{flex:1,gap:4}}><Text style={ui.tileTitle}>{title}</Text>{detail&&<Text style={ui.muted}>{detail}</Text>}{children}</View>{onPress&&<Text style={ui.chevron} accessibilityElementsHidden>›</Text>}</>;
 const style=[ui.tile,tint&&{backgroundColor:colors.soft},spotlight&&spotlightStyle];
 return onPress||onLongPress?<Pressable accessibilityRole="button" accessibilityHint={onLongPress?"Appui long : options de la dépense":undefined} onPress={onPress??onLongPress} onLongPress={onLongPress} style={({pressed})=>[style,pressed&&{opacity:0.75}]}>{content}</Pressable>:<View style={style}>{content}</View>;
}
export function Intro({kicker,title,caption,home=false}) {
 return <View style={ui.intro}>{kicker&&<Text style={ui.kicker}>{kicker}</Text>}<Text accessibilityRole="header" style={[ui.title,home&&ui.homeTitle]}>{title}</Text>{caption&&<Text style={ui.caption}>{caption}</Text>}</View>;
}
export function Section({children}) {return <Text accessibilityRole="header" style={ui.section}>{children}</Text>;}
export function Field({label,value,onChangeText,keyboardType,placeholder,maxLength,multiline=false}) {
 return <View style={ui.field}><Text style={ui.fieldLabel}>{label}</Text><TextInput accessibilityLabel={label} value={value} onChangeText={onChangeText} keyboardType={keyboardType} placeholder={placeholder} placeholderTextColor={colors.quiet} maxLength={maxLength} multiline={multiline} autoCorrect={keyboardType!=='number-pad'} style={[ui.input,multiline&&{minHeight:78,textAlignVertical:'top'}]}/></View>;
}
export function Toggle({title,detail,value,onChange}) {
 return <View style={ui.tile}><View style={{flex:1,gap:4}}><Text style={ui.tileTitle}>{title}</Text><Text style={ui.muted}>{detail}</Text></View><Switch accessibilityLabel={title} value={value} onValueChange={onChange} trackColor={{true:'#8CB5C9',false:'#CFDCE5'}} thumbColor={value?colors.navy:'#FFF'}/></View>;
}
export const ui=StyleSheet.create({
 screen:{flex:1,backgroundColor:colors.base}, body:{paddingHorizontal:22,paddingTop:18,paddingBottom:36,gap:10}, homeBody:{paddingTop:12},
 top:{minHeight:48,backgroundColor:colors.white,borderBottomColor:colors.line,borderBottomWidth:StyleSheet.hairline,justifyContent:'center',paddingHorizontal:22,paddingVertical:5}, topHome:{paddingVertical:5},
 pageTop:{minHeight:52,backgroundColor:colors.white,borderBottomColor:colors.line,borderBottomWidth:StyleSheet.hairline,justifyContent:'center',paddingHorizontal:16,paddingVertical:4},
 topRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
 logo:{width:36,height:36,borderRadius:8,backgroundColor:colors.navy,alignItems:'center',justifyContent:'center'}, logoText:{color:'#FFF',fontSize:13,fontWeight:'900'},
 intro:{gap:5,marginBottom:10}, kicker:{fontSize:11,color:colors.navy,textTransform:'uppercase',fontWeight:'700'}, title:{color:colors.ink,fontSize:27,fontWeight:'900',letterSpacing:-0.75},homeTitle:{fontSize:36,letterSpacing:-1},
 caption:{fontSize:15,color:colors.quiet,lineHeight:22},muted:{color:colors.quiet,fontSize:13,lineHeight:18}, section:{fontSize:20,fontWeight:'800',color:colors.ink,marginTop:17,marginBottom:2},
 row:{flexDirection:'row',gap:9,flexWrap:'wrap',alignItems:'center'}, pair:{flexDirection:'row',gap:10}, fill:{flex:1}, cluster:{gap:8,marginTop:16}, tile:{backgroundColor:colors.white,borderColor:colors.line,borderWidth:1,borderRadius:13,paddingVertical:10,paddingHorizontal:15,minHeight:63,flexDirection:'row',alignItems:'center',gap:10}, homeTile:{minHeight:84},
 tileTitle:{color:colors.ink,fontSize:16,fontWeight:'800'},chevron:{fontSize:23,fontWeight:'500',color:colors.navy}, icon:{width:40,height:40,borderRadius:9,backgroundColor:colors.soft,alignItems:'center',justifyContent:'center'}, iconText:{fontSize:19,color:colors.navy,fontWeight:'600'},
 button:{minHeight:46,borderRadius:10,borderWidth:1,justifyContent:'center',alignItems:'center',paddingHorizontal:12,paddingVertical:8},primary:{backgroundColor:colors.navy,borderColor:colors.navy},outline:{backgroundColor:colors.white,borderColor:colors.navy},quiet:{backgroundColor:colors.soft,borderColor:'transparent'},danger:{backgroundColor:colors.white,borderColor:'#C9ADA5'},bare:{borderColor:'transparent'},compact:{minHeight:36,paddingHorizontal:11,paddingVertical:6},actionText:{fontSize:13,fontWeight:'800',color:colors.navy,textAlign:'center'},
 field:{marginTop:7,gap:7},fieldLabel:{fontWeight:'800',fontSize:14,color:colors.ink},input:{borderColor:'#8596A1',borderWidth:1,borderRadius:12,backgroundColor:colors.white,minHeight:52,color:colors.ink,paddingHorizontal:14,paddingVertical:10,fontSize:16},
 note:{color:colors.navy,fontSize:14,lineHeight:20,padding:12,borderRadius:10,backgroundColor:colors.soft},error:{color:colors.red,fontWeight:'700',fontSize:14,marginVertical:2},
 badge:{fontSize:12,color:colors.quiet,backgroundColor:colors.soft,borderRadius:15,paddingVertical:3,paddingHorizontal:8,alignSelf:'flex-start'}, member:{backgroundColor:'#E7F3E9',color:colors.green},
 box:{backgroundColor:colors.white,borderWidth:1,borderColor:colors.line,borderRadius:13,padding:14,gap:7},code:{fontSize:23,fontWeight:'800',color:colors.quiet}, metric:{flex:1,minHeight:65}, metricVal:{fontSize:16,fontWeight:'800',color:colors.navy},
 moneyRow:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:10,paddingVertical:8}
});
