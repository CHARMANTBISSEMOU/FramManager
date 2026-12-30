import React,{useState} from 'react';
import { Pressable, View } from 'react-native';
import { Text } from './layout/AppText';
import {Action,Field,Tile,ui,colors} from './access/chrome';
const m=require('./reports/model.cjs');
const fr=(d,options={dateStyle:'long'})=>new Intl.DateTimeFormat('fr-FR',{...options,timeZone:'UTC'}).format(new Date(m.stamp(d)));
export function Calendar({month,increment,onPick,selected,existing,b,onlyMarked=false,markLabel="saisie enregistrée"}){
 const first=month+'-01',epoch=new Date(m.stamp(first));
 const blank=(epoch.getUTCDay()+6)%7;
 const last=m.addDays(new Date(Date.UTC(epoch.getUTCFullYear(),epoch.getUTCMonth()+1,1)).toISOString().slice(0,10),-1);
 const cells=[...Array.from({length:blank},()=>null),...Array.from({length:Number(last.slice(-2))},(_,i)=>m.addDays(first,i))];
 return <View style={ui.box}><View style={ui.topRow}><Text style={ui.tileTitle}>{fr(first,{month:'long',year:'numeric'})}</Text><View style={ui.row}><Action compact mode="quiet" label="‹" onPress={()=>increment(-1)}/><Action compact mode="quiet" label="›" onPress={()=>increment(1)}/></View></View>
 <View style={{flexDirection:'row'}}>{['L','M','M','J','V','S','D'].map((d,i)=><Text key={i} style={{width:'14.285%',textAlign:'center',color:colors.quiet}}>{d}</Text>)}</View>
 <View style={{flexDirection:'row',flexWrap:'wrap'}}>{cells.map((d,i)=>d?<Pressable key={d} accessibilityRole="button" accessibilityLabel={fr(d)+(existing[d]?', '+markLabel:'')} disabled={m.bandDay(b,d)<1||(onlyMarked&&!existing[d])} onPress={()=>onPick(d)} style={{width:'14.285%',alignItems:'center',paddingVertical:7,opacity:m.bandDay(b,d)<1||(onlyMarked&&!existing[d])?0.35:1}}>
   <Text style={{width:31,textAlign:'center',borderRadius:7,paddingVertical:3,backgroundColor:d===selected?colors.navy:existing[d]?colors.soft:undefined,color:d===selected?'#FFF':colors.ink,fontWeight:existing[d]?'800':'500'}}>{Number(d.slice(-2))}</Text><Text style={{fontSize:7,color:colors.navy}}>{existing[d]?'●':' '}</Text>
  </Pressable>:<View key={'empty-'+i} style={{width:'14.285%'}}/>)}</View></View>;
}

export function PeriodFields({b,start,end,setStart,setEnd,existing={}}){
 const [open,setOpen]=useState(null),[month,setMonth]=useState(start.slice(0,7));
 const pick=(kind,value)=>{if(open===kind){setOpen(null);return;}setMonth(value.slice(0,7));setOpen(kind);};
 return <>{[['start','Date de début',start],['end','Date de fin',end]].map(([k,title,value])=><View key={k} style={{gap:7}}>
  <Tile title={title} detail={fr(value)} onPress={()=>pick(k,value)}/>
  {open===k&&<Calendar month={month} increment={i=>setMonth(new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5))-1+i,1)).toISOString().slice(0,7))} onPick={d=>{if(k==='start'){setStart(d);if(d>end)setEnd(d);}else{setEnd(d);if(d<start)setStart(d);}setOpen(null);}} selected={value} existing={existing} b={b}/>}
 </View>)}</>;
}
export function Choice({label,value,items,onChange,onCreate,inlineFormStyle,createLabel='Créer un libellé',emptyLabel='Aucun choix configuré dans les paramètres de la ferme.'}){
 const [open,setOpen]=useState(false),[adding,setAdding]=useState(false),[newName,setNewName]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const pick=option=>{onChange(option);setOpen(false);setAdding(false);setNewName('');};
 async function add(){
  if(busy)return;setBusy(true);setError('');
  try{pick(await onCreate(newName));}catch(e){setError(e.message);}finally{setBusy(false);}
 }
 return <View style={{gap:5}}><Tile title={label} detail={value||'Sélectionner'} onPress={()=>setOpen(!open)}/>
  {open&&<>{items.length?items.map(x=><Tile key={x} title={x} onPress={()=>pick(x)}/>):<Text style={ui.muted}>{emptyLabel}</Text>}
   {onCreate&&!adding&&<Action compact mode="outline" label={'＋ '+createLabel} onPress={()=>setAdding(true)}/>}
   {onCreate&&adding&&<View style={[ui.box,inlineFormStyle]}>
    <Field label={createLabel} value={newName} onChangeText={setNewName} maxLength={90}/>
    {!!error&&<Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
    <View style={ui.row}><Action compact label="Créer et utiliser" disabled={busy||newName.trim().length<2} onPress={add}/><Action compact mode="quiet" label="Annuler" disabled={busy} onPress={()=>{setAdding(false);setError('');}}/></View>
   </View>}
  </>}</View>;
}
