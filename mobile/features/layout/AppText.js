import React,{createContext,forwardRef,useContext} from 'react';
import {StyleSheet,Text as NativeText,TextInput as NativeTextInput} from 'react-native';
const {getLevel,typography}=require('./text-size.cjs');

const TextScale=createContext(1);
const NestedText=createContext(false);

export function TextSizeProvider({value,children}){
 return <TextScale.Provider value={getLevel(value).factor}>{children}</TextScale.Provider>;
}

// Keep Android's native font scaling. This applies the app preference to base sizes only.
export const Text=forwardRef(function Text({style,children,...props},ref){
 const factor=useContext(TextScale),nested=useContext(NestedText);
 const override=factor===1?undefined:typography(StyleSheet.flatten(style),factor,{nested});
 return <NativeText {...props} ref={ref} style={override?[style,override]:style}>
  <NestedText.Provider value={true}>{children}</NestedText.Provider>
 </NativeText>;
});

export const TextInput=forwardRef(function TextInput({style,...props},ref){
 const factor=useContext(TextScale);
 const override=factor===1?undefined:typography(StyleSheet.flatten(style),factor);
 return <NativeTextInput {...props} ref={ref} style={override?[style,override]:style}/>;
});
