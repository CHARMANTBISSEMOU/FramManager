import {createContext,useContext} from 'react';
const clean=s=>String(s??'').toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9 ]+/g,'').trim();
export const Spotlight=createContext([]);
export function useSpotlight(label){
 const terms=useContext(Spotlight);
 const key=clean(label);
 return !!key&&terms.some(t=>clean(t)===key);
}
export const spotlightStyle={borderColor:'#B16A0A',borderWidth:3,shadowColor:'#B16A0A',shadowOpacity:0.26,shadowRadius:4,elevation:2};
