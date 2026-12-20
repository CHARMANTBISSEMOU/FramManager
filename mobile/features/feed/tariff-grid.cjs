'use strict';
const GAP=8;
function grid(width){
 const columns=width>=480?3:2;
 const cardWidth=Number.isFinite(width)&&width>GAP?Math.floor((width-GAP*(columns-1))/columns):0;
 return {columns,cardWidth};
}
const tariffDate=iso=>typeof iso==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(iso)?iso.split('-').reverse().join('/'):String(iso??'');
module.exports={grid,GAP,tariffDate};
