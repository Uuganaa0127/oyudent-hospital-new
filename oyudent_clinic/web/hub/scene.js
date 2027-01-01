((root)=>{
'use strict';
const R=typeof module!=='undefined'&&module.exports?require('./renderer.js'):root.ChairRender;
const rooms=[
 {id:'A',color:'#388cee',x:-2.96,z:-2.28},
 {id:'B',color:'#21ae9b',x: 2.96,z:-2.28},
 {id:'C',color:'#f47b60',x:-2.96,z: 2.28},
 {id:'D',color:'#8a72d8',x: 2.96,z: 2.28}
];
const plans=new WeakMap(),models=new Map();
const chairs={general:'#3087ed',implant:'#09a691',ortho:'#8a74e2',pediatric:'#ed7960',surgery:'#167c9c',other:'#45748d'};
const signals={
 running:'#18c2ae',working:'#18c2ae',idle:'#5f9cf7',paused:'#ffa43c',fault:'#ed4f46',complete:'#3cca86',
 occupied:'#f56b4d',scheduled:'#f7ab28',available:'#0dc09c',empty:'#0dc09c',offline:'#687891',unknown:'#8e9eb3'
};
function signal(status){
 const key=String(status||'').toLowerCase();
 return Object.hasOwn(signals,key)?signals[key]:signals.unknown;
}
function tint(data,start,end,color){
 const rgb=R.blend(color,color,0);
 for(let k=start+3;k<end;k+=6){
  data[k]=rgb[0];data[k+1]=rgb[1];data[k+2]=rgb[2];
 }
}
function clinic(plan){
 const m=new R.Mesh(),box=m.box.bind(m),rod=m.rod.bind(m),cyl=m.cylinder.bind(m);
 const white='#ecf3f7',steel='#8fa9c4',navy='#294462',oak='#d6ad84',floor='#d7dee3',light='#e0e7ee';
 function plant(x,y,z,size){
  const r=.18*size;
  cyl(x,y+r,z,r*.74,r*2,white,r);
  cyl(x,y+2*r,z,r*.93,.03,'#705749');
  for(let i=0;i<10;i++){
   const a=i*2.4;
   const end=[x+Math.cos(a)*r*1.63,y+(5+i%4*.66)*r,z+Math.sin(a)*r*1.63];
   const mid=[(end[0]+x)/2,(end[1]+y+2*r)/2,(end[2]+z)/2];
   const tone=['#398365','#68b777','#329578','#759e47'][i%4];
   rod([x,y+2*r,z],mid,.02,tone,.47*r,6);rod(mid,end,.47*r,tone,.01,6);
  }
 }
 function dentalSeat(color){
  const dark=R.blend(color,navy,.43);
  // Weighted base, lift linkage, upholstered seat and independently inclined leg rest.
  m.shadow(.1,.14,1,1.5,floor,'#788b9e',.013);
  box(0,.09,.08,1.15,.16,1.65,steel,.075);
  box(0,.2,.08,1.08,.16,1.58,white,.075);
  box(0,.45,.08,.64,.53,.93,navy,.07,-.32);
  box(0,.46,.13,.72,.46,.78,white,.09,-.32);
  box(0,.73,.08,1.01,.27,1.36,white,.11);
  box(0,.91,.14,1.03,.235,.94,R.blend(color,white,.11),.115);
  box(0,.863,.616,.899,.112,.077,dark,.037,.38);
  box(0,.64,.99,.91,.19,1.13,white,.075,.38);
  box(0,.78,1.01,.94,.19,1.09,color,.09,.38);
  box(0,.579,1.47,.91,.15,.24,dark,.06,.38);
  box(0,1.07,-.84,.97,.24,1.31,white,.1,.61);
  box(0,1.23,-.78,1.01,.225,1.32,color,.11,.61);
  for(const s of [-1,1])box(.43*s,1.285,-.735,.147,.16,1.192,R.blend(color,white,.132),.072,.61);
  box(0,1.077,-.304,.916,.077,.055,dark,.026,.61);
  box(0,1.48,-1.397,.27,.1,.46,steel,.035,.56);
  box(0,1.68,-1.47,.61,.22,.44,dark,.1,.54);
  box(0,1.73,-1.43,.63,.19,.45,color,.09,.54);
  for(const side of [-1,1]){
   box(.56*side,.997,-.18,.104,.48,.14,steel,.041);
   box(.56*side,1.196,.04,.175,.145,.66,white,.067);
  }
  // Jointed overhead dental light.
  cyl(-1.05,.23,-.64,.255,.45,white);
  cyl(-1.05,1.29,-.64,.072,2.1,steel);
  rod([-1.05,2.24,-.64],[-.86,2.59,.12],.09,white);
  rod([-.86,2.59,.12],[-.12,2.46,-.28],.085,white);
  cyl(-.86,2.58,.12,.115,.15,steel);
  cyl(-.12,2.32,-.28,.058,.32,steel);
  box(-.12,2.16,-.28,.69,.19,.44,white,.085,-.32);
  box(-.12,2.24,-.31,.48,.047,.263,'#9bc6db',.022,-.32);
  for(const x of [-.5,.26])box(x,2.12,-.26,.08,.08,.32,navy,.03,-.32);
  // Spittoon and tool tray.
  box(-.99,.88,-.31,.52,.62,.69,white,.07);
  cyl(-1,1.22,-.33,.165,.17,white,.27);
  cyl(-1,1.307,-.33,.2,.012,'#83cfe9');
  rod([-.8,1.27,-.48],[-.8,1.53,-.48],.03,steel);
  rod([-.8,1.52,-.48],[-.96,1.52,-.37],.03,steel);
  rod([-.98,.94,.02],[-.9,1.13,.76],.058,steel);
  box(-.94,1.21,.83,.76,.16,.5,white,.055);
  box(-.94,1.3,.83,.54,.035,.32,'#c1d2de');
  for(let i=0;i<3;i++)box(-1.13+i*.15,1.31,.896,.04,.06,.42,navy,.016);
  // Operator saddle and five casters.
  m.shadow(1.11,-.51,.64,.56,floor,'#879baa',.012);
  cyl(1.11,.43,-.51,.063,.7,steel);
  for(let i=0;i<5;i++){
   const t=i*1.257,x=1.11+.37*Math.cos(t),z=-.51+.37*Math.sin(t);
   rod([1.11,.2,-.51],[x,.093,z],.04,steel);
   cyl(x,.081,z,.066,.1,navy,.066,8);
  }
  cyl(1.11,.81,-.51,.31,.15,dark,.37);
  cyl(1.11,.91,-.51,.37,.1,color,.32);
  box(1.43,1,-.51,.08,.55,.1,steel);
  box(1.438,1.29,-.51,.146,.377,.52,color,.07);
 }
 // Build one slab and keep its geometry separate from the selectable equipment.
 function floorPlan(plan){
  const {width:w,depth:d}=plan,lab=plan.kind==='lab',trim=lab?'#3b8a9a':'#508bc3';
  box(w/2,-.235,d/2,w+.34,.28,d+.34,'#829ab4',.098);
  box(w/2,-.11,d/2,w+.32,.18,d+.32,white,.072);
  box(w/2,-.026,d/2,w,.052,d,floor);
  for(let x=1;x<w;x++)box(x,.001,d/2,.012,.002,d,'#bdcbd7');
  for(let z=1;z<d;z++)box(w/2,.001,z,w,.002,.012,'#bdcbd7');
  // Cut away the near corner, with taller glazing on the far side.
  box(w/2,.076,d+.042,w+.15,.152,.101,white,.017);
  box(w+.041,.123,d/2,.09,.246,d+.14,white,.017);
  box(-.053,.47,d/2,.123,.94,d+.13,light,.024);
  box(-.053,.968,d/2,.154,.073,d+.15,oak,.014);
  box(w/2,.91,-.054,w+.17,1.82,.124,light,.03);
  box(w/2,1.84,-.054,w+.19,.07,.155,white,.017);
  const n=Math.max(1,Math.floor(w/2.8)),unit=w/n;
  for(let j=0;j<n;j++){
   const x=(j+.5)*unit;
   box(x,1.15,.014,unit-.42,1.02,.036,white);
   for(const side of [-1,1]){
    const px=x+side*(unit-.48)/4,b=(unit-.55)/2;
    box(px,1.15,.042,b,.91,.028,'#91c6df');
    box(px,1.42,.061,b,.36,.021,'#bfdfef');
    box(px,1.15,.071,b,.045,.024,white);
   }
   box(x,.623,.045,unit-.34,.085,.16,oak,.016);
   if(j)for(const dx of [-.116,0,.116])box(j*unit+dx,.93,.045,.074,1.74,.082,oak);
  }
  box(w/2,.085,-.002,w,.17,.092,trim);
  box(w/2,.098,d+.095,w-.36,.059,.014,trim);
  for(const wall of plan.walls||[]){
   const x=wall.x2-wall.x1,z=wall.z2-wall.z1,length=Math.hypot(x,z);
   if(!Number.isFinite(length)||length<.02)continue;
   m.group((wall.x1+wall.x2)/2,0,(wall.z1+wall.z2)/2,-Math.atan2(z,x),()=>{
    box(0,.003,0,length+.065,.002,.242,'#bbcbd8');
    box(0,.387,0,length,.77,.129,light,.017);
    box(0,.058,0,length+.01,.114,.155,steel);
    box(0,.739,0,length+.01,.066,.14,trim);
    box(0,.795,0,length+.025,.053,.179,white,.015);
   });
  }
 }
 function chairAccessories(type,accent){
  const blue='#315579';
  if(type==='implant'||type==='surgery'){
   // Implant handpiece console, tubing and suspended irrigation bag.
   cyl(.99,.96,.51,.045,1.74,steel);
   cyl(.99,.128,.51,.257,.14,white);
   box(.99,1.17,.51,.59,.29,.52,white,.044);
   box(.99,1.189,.774,.484,.193,.022,blue);
   box(.92,1.19,.792,.219,.105,.02,'#7ce5dd');
   cyl(.99,1.92,.51,.031,.77,steel);
   rod([.99,2.309,.51],[1.278,2.309,.51],.031,steel);
   box(1.262,2.014,.51,.274,.458,.133,'#b1e5ef',.063);
   box(1.262,2.041,.59,.198,.139,.033,white);
   rod([1.262,1.81,.51],[1.164,1.309,.51],.017,blue);
   if(type==='surgery'){
    rod([-.85,2.598,.12],[.64,2.458,-.74],.06,steel);
    cyl(.64,2.313,-.74,.32,.15,white);
    cyl(.64,2.235,-.74,.24,.03,'#bce6fd');
   }
  }else if(type==='ortho'){
   // Bracket planning screen with an arch and five teeth.
   cyl(-1.061,1.31,-1.312,.044,1.53,steel);
   m.group(-1.013,1.92,-1.307,.28,()=>{
    box(0,0,0,.765,.72,.106,navy,.052);
    box(0,0,.061,.69,.621,.022,blue);
    for(let j=-2;j<=2;j++)box(j*.115,.033*Math.abs(j),.093,.085,.218,.025,white);
    box(0,.021,.109,.617,.027,.02,accent);
   });
  }else if(type==='pediatric'){
   // Booster cushion, short headrest and small padded foot support.
   box(0,1.062,.111,.739,.103,.742,'#ffbf67',.05);
   box(0,1.442,-.881,.666,.174,.411,'#ffbf67',.079,.61);
   box(0,.828,1.292,.72,.121,.22,'#77dfd2',.053,.38);
  }
 }
 function labMachine(type){
  const ink='#233850',glass='#3c7194',ice='#87d9eb',edge='#b0cad8';
  const printer=type==='printer',oven=type==='furnace',mill=type==='mill';
  const base=mill?.52:.78;
  m.shadow(0,.016,.796,.575,floor,'#728da9',.01);
  // Common rollaway bench, stone worktop and pull handles.
  box(0,.075,0,1.21,.116,.795,navy,.025);
  box(0,base/2,0,1.354,base-.118,.928,white,.037);
  for(let j=0;j<2;j++){
   const x=j?.329:-.329;
   box(x,base/2,.47,.631,base-.23,.028,j?'#d0e0e8':'#bfd1de');
   box(x,base-.195,.49,.232,.029,.049,steel);
  }
  box(0,base-.045,0,1.452,.093,1.053,mill?steel:oak,.029);
  function display(x,y,z,w,h){
   box(x,y,z,w,h,.039,ink,.019);
   box(x,y+.015,z+.022,w*.77,h*.59,.013,glass);
   box(x-w*.104,y+.018,z+.031,w*.382,.025,.008,ice);
  }
  function vents(x,y,z,n){
   for(let i=0;i<n;i++)box(x,y+.056*i,z,.023,.023,.43,ink);
  }
  m.group(0,base,0,0,()=>{
   if(mill){
    box(0,.519,-.029,1.33,1.034,.92,white,.078);
    box(-.152,.542,.073,.955,.833,.843,ink,.057);
    box(-.151,.566,.16,.844,.636,.682,glass,.028);
    box(-.151,.711,.507,.798,.282,.024,'#5797b0');
    box(-.136,.284,.512,.759,.074,.036,steel);
    // Mill spindle, diamond bur, round zirconia blank and safety guard.
    box(-.151,.771,.53,.248,.178,.107,edge,.024);
    cyl(-.151,.65,.53,.061,.117,white);
    cyl(-.151,.536,.53,.015,.11,steel);
    cyl(-.151,.367,.494,.163,.052,white,.163,16);
    box(-.151,.186,.539,.548,.054,.056,steel,.01);
    display(.474,.717,.439,.266,.242);
    rod([.464,.422,.42],[.464,.422,.491],.065,'#eb695c');
    vents(.668,.32,-.028,5);
    for(let i=0;i<6;i++)box(-.36+i*.085,1.04,-.119,.032,.014,.346,edge);
   }else if(printer){
    box(0,.144,0,.946,.288,.914,ink,.051);
    display(0,.144,.461,.43,.201);
    box(0,.679,0,.87,.885,.861,'#ed7c31',.061);
    box(0,.694,.426,.775,.725,.027,'#9d3b17');
    box(0,.718,.443,.721,.655,.019,'#d75e23');
    box(0,.774,.459,.098,.548,.026,'#85361c');
    box(0,.734,.482,.548,.066,.037,'#ffbf76');
    for(const x of [-.144,.027,.182])cyl(x,.645,.475,.042,.125,'#ffdfa5',.027);
    box(0,.389,.466,.646,.092,.074,'#ffac4a');
    box(0,1.126,0,.673,.018,.657,'#ffaf4d');
    box(.441,.683,0,.028,.663,.721,'#fb9e43');
   }else if(oven){
    box(0,.156,.033,.995,.312,.88,navy,.068);
    display(0,.161,.479,.417,.205);
    cyl(0,.41,-.023,.427,.226,white,.43,24);
    cyl(0,.543,-.023,.38,.058,ink,.38,24);
    cyl(0,.588,-.023,.337,.066,'#ff904a',.337,24);
    cyl(0,.853,-.023,.443,.467,white,.396,24);
    cyl(0,1.126,-.023,.401,.083,edge,.303,24);
    cyl(0,1.181,-.023,.227,.029,ink);
    for(let i=-2;i<=2;i++)box(0,1.199,i*.062,.302,.018,.022,edge);
    box(0,.838,.385,.172,.09,.03,'#ff984d');
   }else if(type==='scanner'){
    box(0,.124,0,1,.248,.911,white,.066);
    box(0,.43,-.29,.976,.68,.262,ink,.046);
    for(const side of [-1,1])box(side*.43,.487,-.133,.134,.786,.526,white,.047,-.15);
    box(0,.896,-.053,1.042,.243,.739,white,.079);
    for(const side of [-1,1])cyl(.171*side,.755,.106,.078,.084,glass);
    cyl(0,.267,.11,.292,.08,steel);
    cyl(0,.33,.11,.243,.056,ice);
    for(let i=-2;i<=2;i++)cyl(i*.082,.397,.206-i*i*.04,.05,.088,white,.034);
    display(.182,.12,.457,.366,.161);
   }else{
    box(0,.432,-.021,1.106,.86,.901,white,.064);
    box(-.161,.422,.44,.677,.639,.049,navy,.024);
    box(-.161,.42,.478,.568,.52,.048,glass,.023);
    box(-.161,.61,.51,.512,.044,.04,ice);
    display(.334,.61,.44,.256,.215);
    vents(.552,.22,0,5);
   }
  });
 }
 // Geometry is reused across refreshes. Cache only the bounded type/heading set,
 // never branch-specific floor plans, identities or machine readings.
 function equipment(item,lab){
  const kind=lab?['mill','printer','furnace','scanner']:Object.keys(chairs);
  const type=kind.includes(item.type)?item.type:'other';
  const heading=[90,180,270].includes(item.angle)?item.angle:0;
  const key=(lab?'lab':'clinic')+'/'+type+'/'+heading;
  if(models.has(key))return models.get(key);
  const yaw=-heading*Math.PI/180,flip=heading%180!==0;
  m.group(0,0,0,yaw,()=>{
   if(lab)labMachine(type);
   else{
    dentalSeat(chairs[type]);
    chairAccessories(type,chairs[type]);
   }
  });
  // The legacy model was built in studio units. Convert its local axes to
  // the 1.6 x 2.4 metre treatment zone, including the stool and light boom.
  if(!lab)for(let i=0;i<m.points.length;i+=6){
   m.points[i]*=flip?.665:.495;
   m.points[i+1]*=.694;
   m.points[i+2]*=flip?.495:.665;
  }
  const led=m.points.length;
  const reach=lab?.573:1.17;
  m.group(0,0,0,yaw,()=>{
   box(0,.019,reach-.043,.692,.014,.056,white);
   if(lab){
    cyl(-.595,1.027,-.415,.042,.364,navy);
    cyl(-.595,1.281,-.415,.063,.146,white,.063,10);
    box(0,.104,.478,.814,.044,.023,white);
   }else{
    box(-.493,.732,.029,.172,.056,.042,white);
    cyl(-.515,1.559,-.425,.073,.112,white,.073,10);
   }
  });
  const stroke=m.points.length;
  m.group(0,0,0,yaw,()=>{
   for(const side of [-1,1]){
    box(.769*side,.013,0,.03,.014,reach*2,white);
    box(0,.013,reach*side,1.55,.014,.032,white);
   }
  });
  const marker=lab?.47:.92;
  const template={data:m.data(),led,stroke,
   dx:-.586*Math.cos(yaw)+marker*Math.sin(yaw),
   dz:.586*Math.sin(yaw)+marker*Math.cos(yaw)};
  m.points.length=0;
  models.set(key,template);
  return template;
 }
 if(plan){
  floorPlan(plan);
  const shell=m.data();
  m.points.length=0;
  const equipmentList=plan.items.map(item=>equipment(item,plan.kind==='lab'));
  const data=new Float32Array(shell.length+equipmentList.reduce((n,item)=>n+item.data.length,0));
  data.set(shell);
  const parts=[];
  let from=shell.length;
  equipmentList.forEach((model,index)=>{
   const {x,z,id,status}=plan.items[index],to=from+model.data.length;
   const part={id,x,z,from,to,led:from+model.led,stroke:from+model.stroke,
    pinX:x+model.dx,pinZ:z+model.dz,color:signal(status)};
   data.set(model.data,from);
   for(let i=from;i<to;i+=6){data[i]+=x;data[i+2]+=z}
   tint(data,part.led,part.stroke,part.color);
   tint(data,part.stroke,to,'#bccbd7');
   parts.push(part);
   from=to;
  });
  plans.set(data,{parts,pickable:[{from:0,to:shell.length,id:null},...parts]});
  return data;
 }
 function cabinet(color){
  const x=2.29;
  box(x,.07,-.37,.72,.14,3.08,steel,.035);
  box(x,.56,-.37,.82,.9,3.16,white,.045);
  for(let i=0;i<4;i++)for(let j=0;j<3;j++){
   const z=-1.546+.78*i,y=.277+j*.28;
   box(x-.426,y,z,.03,.253,.75,(j===0&&i%2===1)?oak:'#d1e0e8');
   box(x-.477,y+.049,z,.06,.038,.27,steel);
  }
  box(x,1.05,-.37,.94,.105,3.23,'#f5f8f8',.045);
  box(x,1.109,-1.26,.64,.025,.76,steel);
  box(x,1.126,-1.26,.55,.02,.65,'#cae0e9');
  rod([2.62,1.11,-1.26],[2.62,1.47,-1.26],.035,steel);
  rod([2.62,1.47,-1.26],[2.36,1.47,-1.26],.035,steel);
  for(let i=0;i<3;i++){
   cyl(2.48,1.237,.32*i-.41,.101,.25,i%2?white:color);
   cyl(2.48,1.398,.32*i-.41,.066,.093,navy);
  }
  plant(2.32,1.108,.84,.65);
 }
 function station(room,i){
  const {color}=room;
  box(0,-.118,0,5.82,.237,4.46,light,.075);
  box(0,-.03,0,5.69,.062,4.33,floor);
  for(let n=-2;n<=2;n++)box(n,.003,0,.012,.002,4.28,'#c8d4e0');
  for(let n=-1;n<=1;n++)box(0,.003,n,5.69,.002,.012,'#c8d4e0');
  m.shadow(2.09,-.34,.687,2.005,floor,'#8c9aaa');
  m.shadow(-2.036,-1.017,.668,1.023,floor,'#81929f');
  m.shadow(-2.217,1.45,.46,.54,floor,'#98a3ac');
  // Cutaway partitions with low sills so chairs remain visible while orbiting.
  const h=i<2?1.97:.71;
  box(0,h/2,-2.128,5.72,h,.175,light,.035);
  box(-2.786,.42,.035,.15,.84,4.29,light,.04);
  box(2.79,.31,.03,.145,.61,4.23,light,.04);
  box(-2.774,.86,.035,.168,.064,4.28,oak,.03);
  box(0,h+.025,-2.128,5.77,.067,.212,white,.03);
  box(-1.84,.12,2.136,1.93,.24,.13,white,.035);
  box(1.84,.12,2.136,1.93,.24,.13,white,.035);
  box(0,.026,2.096,1.733,.039,.17,color);
  box(-1.85,.13,2.207,1.77,.095,.014,color);
  if(i<2){
   box(.09,1.23,-2.02,3.61,1.26,.09,white,.033);
   for(let j=0;j<3;j++){
    const x=-1.061+j*1.157;
    box(x,1.23,-1.96,1.096,1.101,.057,'#91c5e2');
    box(x,1.632,-1.924,1.096,.296,.029,'#c3e1f4');
    box(x,1.153,-1.911,1.102,.059,.026,white);
   }
   box(.09,.567,-1.946,3.79,.096,.37,oak,.04);
   box(2.32,1.43,-2.017,.51,.77,.09,oak);
   box(2.32,1.43,-1.956,.417,.676,.066,white);
   box(2.32,1.43,-1.907,.277,.513,.031,color);
  }
  // Vertical slatted oak panel and imaging display.
  for(let j=0;j<8;j++)box(-2.66,.799,-1.798+j*.203,.095,1.598,.157,oak);
  box(-2.23,.566,-1.087,.73,1.126,1.612,white,.045);
  box(-2.23,1.159,-1.087,.84,.084,1.677,oak,.033);
  cyl(-2.19,1.4,-1.015,.046,.45,steel);
  m.group(-2.172,1.701,-1.006,-.72,()=>{
   box(0,0,0,.111,.8,1.224,navy,.05);
   box(.06,0,0,.024,.682,1.094,'#49799d');
   for(let n=0;n<5;n++)box(.083,.053*Math.abs(n-2),.176*(n-2),.022,.269,.136,'#b5dfec');
  });
  plant(-2.287,.01,1.541,1.16);
  cabinet(color);
  m.group(-.12,0,-.079,(i%2?-.17:-.09),()=>dentalSeat(color));
 }
 box(0,-.336,0,11.99,.29,9.314,'#9aaec5',.131);
 box(0,-.237,0,11.952,.18,9.266,'#f3f7fb',.083);
 rooms.forEach((r,i)=>{
  r.from=m.points.length;
  m.group(r.x,0,r.z,0,()=>station(r,i));
  r.to=m.points.length;
 });
 return m.data();
}
// Test the visible triangle, including elevated lamps and headrests, not just a floor rectangle.
function hit(data,cam,x,y){
 let best=-Infinity,room=null;
 const coord=(r,k)=>r[0]*data[k]+r[1]*data[k+1]+r[2]*data[k+2]+r[3];
 const [a,b,c]=cam.rows;
 for(const r of plans.get(data)?.pickable||rooms){
  if(r.from>=data.length)break;
  for(let k=r.from;k<r.to;k+=18){
   const x0=coord(a,k),x1=coord(a,k+6),x2=coord(a,k+12);
   if(x<Math.min(x0,x1,x2)||x>Math.max(x0,x1,x2))continue;
   const y0=coord(b,k),y1=coord(b,k+6),y2=coord(b,k+12);
   if(y<Math.min(y0,y1,y2)||y>Math.max(y0,y1,y2))continue;
   const det=(x1-x0)*(y2-y0)-(x2-x0)*(y1-y0);
   if(Math.abs(det)<1e-8)continue;
   const u=((x-x0)*(y2-y0)-(y-y0)*(x2-x0))/det;
   const v=((y-y0)*(x1-x0)-(x-x0)*(y1-y0))/det;
   if(u<0||v<0||u+v>1)continue;
   const depth=coord(c,k)*(1-u-v)+coord(c,k+6)*u+coord(c,k+12)*v;
   if(depth>best){best=depth;room=r.id}
  }
 }
 return room;
}
let model;
function mount(canvas,pins,pick,plan){
 let data,layout;
 if(plan){
  data=clinic(plan);
  layout=plans.get(data).parts;
 }else{
  layout=rooms.slice(0,pins.length);
  if(!model)model=clinic();
  data=model.slice(0,layout.at(-1)?.to||0);
  if(layout.length&&layout.length<4)data.fill(0,0,layout[0].from);
 }
 const device=R.renderer(canvas,data);
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 const home=plan?[.315,.837,1,plan.width/2,plan.depth/2]:
  [.365,.813,layout.length===1?1.65:1,layout.length===1?-2.96:0,layout.length<3?-2.28:0];
 let params=home.slice(),target=home.slice(),selected=plan?null:'A',cam,tween=0,drag=null,frame=0,dead=false;
 function fit(){
  const rect=canvas.getBoundingClientRect();
  if(!rect.width||!rect.height)return;
  const pixel=device.gpu?Math.min(2,window.devicePixelRatio||1):Math.min(1,760/rect.width);
  const w=Math.max(1,Math.round(rect.width*pixel)),h=Math.max(1,Math.round(rect.height*pixel));
  if(w!==canvas.width||h!==canvas.height){canvas.width=w;canvas.height=h}
  cam=R.camera(w,h,...params,plan);device.draw(cam);
  layout.forEach((r,i)=>{
   const pin=pins[i];if(!pin)return;
   const [x,y]=cam.project(r.pinX??r.x-1.32,.18,r.pinZ??r.z+1.56);
   pin.style.left=x/w*100+'%';pin.style.top=y/h*100+'%';
   pin.hidden=x<12||x>w-12||y<10||y>h-10;
  });
 }
 function draw(){if(!dead&&!frame)frame=requestAnimationFrame(()=>{frame=0;fit()})}
 function move(next){
  cancelAnimationFrame(tween);target=next;
  const start=performance.now(),from=params.slice();
  const tick=t=>{
   const f=reduce.matches?1:Math.min(1,Math.max(0,(t-start)/310));
   params=next.map((n,i)=>n+(from[i]-n)*(1-f)**3);
   fit();if(f<1)tween=requestAnimationFrame(tick);
  };
  tween=requestAnimationFrame(tick);
 }
 function zoom(level){
  const z=Math.min(plan?4:2.3,Math.max(.8,level)),r=layout.find(r=>r.id===selected)||{x:home[3],z:home[4]};
  const f=Math.min(1,Math.max(0,(z-home[2])*.96));
  move([target[0],target[1],z,home[3]+(r.x-home[3])*f,home[4]+(r.z-home[4])*f]);
 }
 function control(action){
  const [a,b,z,x,y]=target;
  switch(action){
   case 'left':case 'right':move([a+(action==='left'?-1:1)*Math.PI/4,b,z,x,y]);break;
   case 'closer':case 'farther':zoom(z+(action==='closer'?.3:-.3));break;
   case 'plan':move([0,Math.PI/2,...home.slice(2)]);break;
   case 'home':move(home.slice());break;
  }
 }
 const listeners=[];
 function listen(name,handler){
  canvas.addEventListener(name,handler);
  listeners.push([name,handler]);
 }
 listen('pointerdown',e=>{
  if(drag||e.button!==0)return;
  cancelAnimationFrame(tween);target=params.slice();canvas.setPointerCapture(e.pointerId);
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,a:params[0],b:params[1],moved:false};
 });
 listen('pointermove',e=>{
  if(!drag||e.pointerId!==drag.id)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(Math.hypot(dx,dy)<5&&!drag.moved)return;
  drag.moved=true;params[0]=drag.a-dx*.008;params[1]=Math.max(.44,Math.min(1.571,drag.b+dy*.006));
  target=params.slice();draw();
 });
 listen('pointerup',e=>{
  if(!drag||drag.id!==e.pointerId)return;
  const click=!drag.moved;drag=null;
  if(click&&cam){
   const r=canvas.getBoundingClientRect(),id=hit(data,cam,(e.clientX-r.left)*cam.w/r.width,(e.clientY-r.top)*cam.h/r.height);
   if(id!=null)pick(id);
  }
 });
 listen('lostpointercapture',()=>{drag=null});
 listen('keydown',e=>{
  const a={ArrowLeft:'left',ArrowRight:'right',Home:'home','+':'closer','=':'closer','-':'farther'}[e.key];
  if(a){e.preventDefault();control(a)}
 });
 listen('webglcontextlost',e=>e.preventDefault());
 listen('webglcontextrestored',()=>{if(!dead&&canvas.isConnected)pick(null)});
 const observer=new ResizeObserver(draw);
 function dispose(){
  if(dead)return;
  dead=true;
  for(const [name,fn] of listeners)canvas.removeEventListener?.(name,fn);
  observer.disconnect();cancelAnimationFrame(tween);cancelAnimationFrame(frame);
  device.dispose?.();
 }
 try{fit();observer.observe(canvas)}catch(e){dispose();throw e}
 function recolor(start,end,color){
  tint(data,start,end,color);
  device.update?.(start,end);
 }
 return {control,dispose,setStatuses(statuses){
  if(dead||!plan||!statuses)return;
  let changed=false;
  for(const r of layout){
   if(!Object.hasOwn(statuses,r.id))continue;
   const color=signal(statuses[r.id]);
   if(r.color===color)continue;
   recolor(r.led,r.stroke,color);r.color=color;changed=true;
  }
  if(changed)draw();
 },select(id){
  if(dead||id===selected)return;
  if(plan){
   const prev=layout.find(r=>r.id===selected),next=layout.find(r=>r.id===id);
   if(prev)recolor(prev.stroke,prev.to,'#bccbd7');
   if(next)recolor(next.stroke,next.to,'#2367f2');
   if(prev||next)draw();
  }
  selected=id;if(target[2]>1)zoom(target[2]);
 }};
}
const api={clinic,rooms,hit,mount};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.ChairScene=api;
})(globalThis);
