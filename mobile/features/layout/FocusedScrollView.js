import React,{useCallback,useEffect,useRef,useState} from 'react';
import { Keyboard, Platform, ScrollView, View } from 'react-native';
import { TextInput } from './AppText';
const {offset}=require('./keyboard.cjs');

export default function FocusedScrollView({children,onScroll,onLayout,onFocus,...props}){
 const scroll=useRef(null),current=useRef(0),keyboardTop=useRef(Keyboard.metrics()?.screenY??Infinity),frame=useRef(null),request=useRef(0);
 const [inset,setInset]=useState(0);
 const reveal=useCallback(()=>{
  if(Platform.OS==='web')return;
  const version=++request.current;
  if(frame.current!=null)cancelAnimationFrame(frame.current);
  frame.current=requestAnimationFrame(()=>{
   frame.current=null;
   const field=TextInput.State.currentlyFocusedInput();
   const native=scroll.current?.getNativeScrollRef?.();
   if(!native?.measureInWindow)return;
   native.measureInWindow((_x,viewTop,_w,viewHeight)=>{
    if(version!==request.current||viewHeight<=0)return;
    const overlap=Math.max(0,Math.ceil(viewTop+viewHeight-keyboardTop.current));
    setInset(overlap>0?overlap+16:0);
    if(!field?.measureInWindow)return;
    field.measureInWindow((_x,fieldTop,_w,fieldHeight)=>{
     if(version!==request.current||field!==TextInput.State.currentlyFocusedInput())return;
     const y=offset({fieldTop,fieldHeight,viewTop,viewHeight,keyboardTop:keyboardTop.current,current:current.current});
     if(y!==null&&Math.abs(y-current.current)>1)scroll.current?.scrollTo({y,animated:true});
    });
   });
  });
 },[]);
 useEffect(()=>{
  const update=e=>{keyboardTop.current=e.endCoordinates.screenY;reveal();};
  const show=Keyboard.addListener('keyboardDidShow',update);
  const resize=Platform.OS==='ios'?Keyboard.addListener('keyboardDidChangeFrame',update):null;
  const hide=Keyboard.addListener('keyboardDidHide',()=>{
   keyboardTop.current=Infinity;request.current++;
   if(frame.current!=null){cancelAnimationFrame(frame.current);frame.current=null;}
   setInset(0);
  });
  return ()=>{show.remove();resize?.remove();hide.remove();request.current++;
   if(frame.current!=null)cancelAnimationFrame(frame.current);};
 },[reveal]);
 useEffect(()=>{if(inset>0)reveal();},[inset,reveal]);
 return <ScrollView {...props} ref={scroll} scrollEventThrottle={16}
   onFocus={e=>{onFocus?.(e);reveal();}} onLayout={e=>{onLayout?.(e);reveal();}}
   onScroll={e=>{current.current=e.nativeEvent.contentOffset.y;onScroll?.(e);}}>
  {children}
  {inset>0&&<View pointerEvents="none" style={{height:inset}}/>}
 </ScrollView>;
}
