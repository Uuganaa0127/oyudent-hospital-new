((root)=>{
'use strict';
const R=typeof module!=='undefined'&&module.exports?require('./renderer.js'):root.ChairRender;
const rooms=[
 {id:'A',color:'#388cee',x:-2.96,z:-2.28},
 {id:'B',color:'#21ae9b',x: 2.96,z:-2.28},
 {id:'C',color:'#f47b60',x:-2.96,z: 2.28},
 {id:'D',color:'#8a72d8',x: 2.96,z: 2.28}
];
function clinic(){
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
 for(const r of rooms){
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
function mount(canvas,pins,pick){
 const data=clinic(),device=R.renderer(canvas,data);
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 const home=[.365,.813,1,0,0];
 let params=home.slice(),target=home.slice(),selected='A',cam,tween=0,drag=null,frame=0;
 function fit(){
  const rect=canvas.getBoundingClientRect();
  if(!rect.width||!rect.height)return;
  const pixel=device.gpu?Math.min(2,window.devicePixelRatio||1):Math.min(1,760/rect.width);
  const w=Math.round(rect.width*pixel),h=Math.round(rect.height*pixel);
  if(w!==canvas.width||h!==canvas.height){canvas.width=w;canvas.height=h}
  cam=R.camera(w,h,...params);device.draw(cam);
  rooms.forEach((r,i)=>{
   const [x,y]=cam.project(r.x-1.32,.18,r.z+1.56);
   const pin=pins[i];pin.style.left=x/w*100+'%';pin.style.top=y/h*100+'%';
   pin.hidden=x<12||x>w-12||y<10||y>h-10;
  });
 }
 function draw(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;fit()})}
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
  const z=Math.min(2.3,Math.max(.8,level)),r=rooms.find(r=>r.id===selected);
  const f=Math.min(1,Math.max(0,(z-1)*.96));
  move([target[0],target[1],z,r.x*f,r.z*f]);
 }
 function control(action){
  const [a,b,z,x,y]=target;
  switch(action){
   case 'left':case 'right':move([a+(action==='left'?-1:1)*Math.PI/4,b,z,x,y]);break;
   case 'closer':case 'farther':zoom(z+(action==='closer'?.3:-.3));break;
   case 'plan':move([Math.round(a/(Math.PI*2))*Math.PI*2,Math.PI/2,1,0,0]);break;
   case 'home':move(home.slice());break;
  }
 }
 canvas.addEventListener('pointerdown',e=>{
  if(drag||e.button!==0)return;
  cancelAnimationFrame(tween);target=params.slice();canvas.setPointerCapture(e.pointerId);
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,a:params[0],b:params[1],moved:false};
 });
 canvas.addEventListener('pointermove',e=>{
  if(!drag||e.pointerId!==drag.id)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(Math.hypot(dx,dy)<5&&!drag.moved)return;
  drag.moved=true;params[0]=drag.a-dx*.008;params[1]=Math.max(.44,Math.min(1.571,drag.b+dy*.006));
  target=params.slice();draw();
 });
 canvas.addEventListener('pointerup',e=>{
  if(!drag||drag.id!==e.pointerId)return;
  const click=!drag.moved;drag=null;
  if(click&&cam){
   const r=canvas.getBoundingClientRect(),id=hit(data,cam,(e.clientX-r.left)*cam.w/r.width,(e.clientY-r.top)*cam.h/r.height);
   if(id)pick(id);
  }
 });
 canvas.addEventListener('lostpointercapture',()=>{drag=null});
 canvas.addEventListener('keydown',e=>{
  const a={ArrowLeft:'left',ArrowRight:'right',Home:'home','+':'closer','=':'closer','-':'farther'}[e.key];
  if(a){e.preventDefault();control(a)}
 });
 canvas.addEventListener('webglcontextlost',e=>e.preventDefault());
 canvas.addEventListener('webglcontextrestored',()=>location.reload());
 new ResizeObserver(draw).observe(canvas);fit();
 return {control,select(id){
  if(id!==selected){selected=id;if(target[2]>1)zoom(target[2])}
 }};
}
const api={clinic,rooms,hit,mount};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.ChairScene=api;
})(globalThis);
