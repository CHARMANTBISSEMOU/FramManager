import React,{useEffect,useState,useRef} from 'react';
import {View} from 'react-native';
import {Text} from '../layout/AppText';
import {Action,Field,Tile,ui} from '../access/chrome';
const {dateUTC}=require('./native-control.cjs');
const day=86400000,iso=x=>new Date(x).toISOString().slice(0,10);
export default function NativeSparkDashboard({api}){
 const today=Math.floor(Date.now()/day)*day;
 const [from,F]=useState(iso(today-7*day)),[to,T]=useState(iso(today+day)),[step,S]=useState('day'),[data,D]=useState(null),[busy,B]=useState(false),[error,E]=useState(''),[profiles,P]=useState(false);
 const active=useRef(true),pending=useRef(false);
 async function load(){if(pending.current)return;pending.current=true;B(true);E('');try{const d=await api.sparkDashboard(dateUTC(from),dateUTC(to),step);if(active.current)D(d);}catch(e){if(active.current)E(e.message);}finally{pending.current=false;if(active.current)B(false);}}
 useEffect(()=>{active.current=true;load();return()=>{active.current=false;};},[]);
 return <View style={ui.box}><Text style={ui.tileTitle}>Tableau de bord</Text>
 <Text style={ui.muted}>Indicateurs transmis par les comptes qui les ont acceptés ; ce n’est pas encore un annuaire complet d’Authentication. Les compteurs des propriétaires sont déclaratifs, pas des totaux certifiés.</Text>
 {data&&<>
 <Tile title={data.rows.length+' profils transmis'} detail={data.limited?'Lecture limitée':'Comptes consentants'}/>
 <Tile title={data.totals.companies+' entreprises · '+data.totals.farms+' fermes'} detail={data.totals.bands+' bandes, dont '+data.totals.activeBands+' actives (sommes déclarées)'}/>
 <Action mode="outline" label={profiles?'Masquer les profils':'Afficher les profils'} onPress={()=>P(!profiles)}/>
 {profiles&&data.rows.map(r=><Tile key={r.uid} title={r.name} detail={r.email+' · Dernière activité : '+(Number.isFinite(r.observedAt)?new Date(r.observedAt).toLocaleString('fr-FR'):'non confirmée')+' · '+r.companies+' entreprise(s)'}/>)}
 </>}
 <Text style={ui.tileTitle}>Rythme d'utilisation</Text>
 <Field label="Début (AAAA-MM-JJ)" value={from} onChangeText={F}/><Field label="Fin exclue (AAAA-MM-JJ)" value={to} onChangeText={T}/>
 <View style={ui.row}>{Object.entries({day:'Jour',week:'7 j',month:'30 j',year:'365 j'}).map(([k,l])=><Action key={k} compact mode={k===step?'primary':'outline'} label={l} onPress={()=>S(k)}/>)}</View>
 <Action label="Afficher les indicateurs" disabled={busy} onPress={load}/>
 {data?.buckets.map(b=><View key={b.from} style={ui.box}><Text>{iso(b.from)} – {iso(b.to)} : {b.count} jours-comptes observés{b.percent!==null?' · '+b.percent+' % des jours-comptes consentants':''}</Text>
 {b.percent!==null&&<View style={{height:8,backgroundColor:'#e2e8f0'}}><View style={{width:Math.min(100,b.percent)+'%',height:8,backgroundColor:'#245d9c'}}/></View>}</View>)}
 {!!error&&<Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
 </View>;
}
