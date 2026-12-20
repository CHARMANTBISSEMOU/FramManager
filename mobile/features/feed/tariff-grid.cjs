'use strict';
const GAP=8;
function grid(width,fontScale=1){
 if(!Number.isFinite(width)||width<=0)return {columns:1,cardWidth:0};
 const minimum=136*Math.max(1,Number.isFinite(fontScale)?fontScale:1);
 const columns=Math.max(1,Math.floor((width+GAP)/(minimum+GAP)));
 const cardWidth=Math.floor((width-GAP*(columns-1))/columns);
 return {columns,cardWidth};
}
const tariffDate=iso=>typeof iso==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(iso)?iso.split('-').reverse().join('/'):String(iso??'');
module.exports={grid,GAP,tariffDate};
