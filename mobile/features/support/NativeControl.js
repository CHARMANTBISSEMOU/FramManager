import React,{useEffect,useState} from 'react';
import {View} from 'react-native';
import {Text} from '../layout/AppText';
import {Action,Field,Tile,ui} from '../access/chrome';
const {dateUTC}=require('./native-control.cjs');
const iso=x=>new Date(x).toISOString().slice(0,10);
function Listing({title,data}){
 const [limit,L]=useState(50);
 if(!data?.available)return <Text>{title} : source non raccordée ou non certifiée.</Text>;
 return <View style={ui.box}><Text style={ui.tileTitle}>{title} : {data.count}</Text><Text style={ui.muted}>Projection au {new Date(data.asOf).toLocaleString('fr')}</Text>
 {data.items.slice(0,limit).map(x=><Tile key={x.id} title={x.name} detail={(x.status??(x.archived?'Archivée':'Active'))+(x.lastSeen?' · Dernière activité : '+new Date(x.lastSeen).toLocaleString('fr'):'')}/>)}
 {limit<data.count&&<Action compact mode="outline" label="Afficher 50 autres" onPress={()=>L(limit+50)}/>}
 </View>;
}
export default function NativeControl({section,data,onLoad,busy}){
 const now=new Date(),end=iso(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()));
 const [from,F]=useState(iso(Date.parse(end)-7*86400000)),[to,T]=useState(end),[step,S]=useState('day'),[formError,E]=useState('');
 useEffect(()=>{E('');},[section]);
 function load(){try{const a=dateUTC(from),b=dateUTC(to);if(a>=b||b-a>366*86400000)throw Error('Période de 1 à 366 jours.');E('');onLoad({from:a,to:b,step});}catch(e){E(e.message);}}
 if(section==='directory')return <><Listing title="Utilisateurs" data={data?.users}/><Listing title="Entreprises" data={data?.organisations}/><Text style={ui.muted}>La désactivation et la suppression nécessitent un service d’administration raccordé. Aucune action distante accessible ici.</Text></>;
 if(section==='bands')return <><Listing title="Bandes" data={data}/><Text style={ui.muted}>Blocage et fermeture distants non raccordés. Aucun stock ni bande n’est modifié ici.</Text></>;
 return <View style={ui.box}><Text style={ui.tileTitle}>Utilisation par période</Text><Text style={ui.muted}>Part des comptes actifs par jour · dates UTC, fin exclue.</Text>
 <Field label="Du (AAAA-MM-JJ)" value={from} onChangeText={F}/><Field label="Au (AAAA-MM-JJ), exclu" value={to} onChangeText={T}/>
 {Object.entries({day:'Jour',week:'7 jours',month:'30 jours',year:'365 jours'}).map(([k,label])=><Action key={k} compact mode={step===k?'primary':'outline'} label={label+(step===k?' · Sélectionné':'')} onPress={()=>S(k)}/>)}
 <Action label="Afficher la période" disabled={busy} onPress={load}/>{!!formError&&<Text style={ui.error}>{formError}</Text>}
 {!data?.buckets?.length?<Text>Source non raccordée ou non certifiée.</Text>:data.buckets.map(x=><View key={x.from} style={ui.box}><Text>{iso(x.from)} – {iso(x.to)} : {x.percent===null?'Non disponible':x.percent+' %'}</Text>
 {x.percent!==null&&<View accessibilityLabel={'Utilisation : '+x.percent+' pour cent'} style={{height:8,backgroundColor:'#e2e8f0',borderRadius:4}}><View style={{width:x.percent+'%',height:8,backgroundColor:'#245d9c',borderRadius:4}}/></View>}</View>)}
 </View>;
}
