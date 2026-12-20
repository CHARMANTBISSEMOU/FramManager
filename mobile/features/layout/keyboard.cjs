'use strict';
function offset({fieldTop,fieldHeight,viewTop,viewHeight,keyboardTop=Infinity,current=0,gap=16}){
 if(![fieldTop,fieldHeight,viewTop,viewHeight,current].every(Number.isFinite)||fieldHeight<=0||viewHeight<=0)return null;
 const top=viewTop+gap,bottom=Math.min(viewTop+viewHeight,keyboardTop)-gap;
 if(bottom<=top)return null;
 const available=bottom-top;
 const delta=fieldHeight>available?fieldTop-top:
  fieldTop+fieldHeight>bottom?fieldTop+fieldHeight-bottom:
  fieldTop<top?fieldTop-top:0;
 return Math.max(0,current+delta);
}
module.exports={offset};
