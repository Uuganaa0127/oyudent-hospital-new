'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const scene = require('../web/hub/scene.js'), renderer = require('../web/hub/renderer.js');

function plan(kind) {
 const types = kind === 'lab'
  ? ['mill', 'printer', 'furnace', 'scanner', 'other', 'mill']
  : ['implant', 'general', 'pediatric', 'surgery', 'ortho', 'other'];
 return {
  kind, width: 10, depth: 7,
  walls: [{id:'partition', x1:0, z1:3.5, x2:8, z2:3.5}],
  items: types.map((type, i) => ({
   id:kind+i, type, x:1.65+3.33*(i%3), z:i>2?5.25:1.75,
   angle:i%4*90, status:i===0?'occupied':'unknown'
  }))
 };
}
const camera = (plan, yaw=0, elevation=Math.PI/2) =>
 renderer.camera(460, 320, yaw, elevation, 1, undefined, undefined, plan);

test('same maps support clinics and labs with independent selection, rotations and cutaway walls', () => {
 const clinic=plan('clinic'), lab=plan('lab'), snapshot=JSON.stringify([clinic,lab]);
 const meshes=[scene.clinic(clinic),scene.clinic(lab)];
 for(const [i,p] of [clinic,lab].entries()){
  const data=meshes[i],cam=camera(p);
  assert.ok(data instanceof Float32Array);
  assert.ok(data.every(Number.isFinite));
  for(const item of p.items){
   const [x,y]=cam.project(item.x,0,item.z);
   assert.equal(scene.hit(data,cam,x,y),item.id);
  }
  const [x,y]=cam.project(4,0,3.5);
  assert.equal(scene.hit(data,cam,x,y),null);
  const noWall=scene.clinic({...p,walls:[]});
  assert.ok(noWall.length<data.length);
  const target=renderer.raster(data,camera(p,.315,.837));
  assert.ok(target.some(n=>n>0));
  assert.notDeepEqual(target,renderer.raster(noWall,camera(p,.315,.837)));
 }
 assert.equal(JSON.stringify([clinic,lab]),snapshot);
 assert.notDeepEqual(meshes[0].length,meshes[1].length);
});

test('clockwise quarter turns point the foot of a dental chair to the west',()=>{
 const p=plan('clinic'),cam=camera(p),seat={...p.items[0],x:5,z:3.5,angle:90};
 const data=scene.clinic({...p,items:[seat],walls:[]});
 const at=(x,z)=>scene.hit(data,cam,...cam.project(x,0,z));
 assert.equal(at(4,3.5),seat.id);
 assert.equal(at(5,4.5),null);
 assert.equal(at(5,2.5),null);
 // Elevated headrest (east) is closer than the footrest (west) in plan view.
 const heights=[0,0];
 for(let i=0;i<data.length;i+=6){
  if(Math.abs(data[i+2]-3.5)>.08)continue;
  const dx=data[i]-5;
  if(Math.abs(dx)>.87&&Math.abs(dx)<1.21)heights[+(dx>0)]=Math.max(heights[+(dx>0)],data[i+1]);
 }
 assert.ok(heights[1]>heights[0]+.4);
});

test('empty or large asymmetric floor plans remain inside the camera at every standard angle',()=>{
 for(const [width,depth] of [[4,4],[30,30],[4,30],[30,4]]){
  const p={kind:'lab',width,depth,items:[],walls:[]};
  const data=scene.clinic(p);
  for(let step=0;step<8;step++){
   const cam=camera(p,step*Math.PI/4,.44);
   for(const x of [0,width])for(const z of [0,depth]){
    for(const y of [-.38,2.0]){
     const [u,v,d]=cam.project(x,y,z);
     assert.ok(u>0&&u<cam.w&&v>0&&v<cam.h&&Math.abs(d)<25);
    }
    const [px,pz]=cam.floor(...cam.project(x,0,z));
    assert.ok(Math.abs(x-px)<1e-8&&Math.abs(z-pz)<1e-8);
   }
   assert.equal(scene.hit(data,cam,cam.w/2,cam.h/2),null);
  }
 }
});

test('live telemetry recolors only the current device, without remounting or losing event handlers',()=>{
 const frames=new Map(),events=new Map(),pick=[],shots=[];
 let next=0;
 const browser={
  window:{devicePixelRatio:1},performance:{now:()=>0},matchMedia:()=>({matches:true}),
  requestAnimationFrame:callback=>{frames.set(++next,callback);return next},
  cancelAnimationFrame:id=>frames.delete(id),ResizeObserver:class{observe(){}disconnect(){}}
 };
 const draw=()=>{for(const [id,fn] of frames){frames.delete(id);fn(100)}};
 vm.createContext(browser);
 for(const name of ['renderer','scene'])vm.runInContext(fs.readFileSync(require.resolve('../web/hub/'+name+'.js'),'utf8'),browser);
 const w=340,h=250;
 const ctx={
  createImageData:(x,y)=>({data:new Uint8ClampedArray(x*y*4)}),
  putImageData:img=>shots.push(img.data)
 };
 const canvas={
  getContext:k=>k==='2d'?ctx:null,setPointerCapture(){},isConnected:true,
  addEventListener:(k,fn)=>events.set(k,fn),removeEventListener:k=>events.delete(k),
  getBoundingClientRect:()=>({width:w,height:h,left:0,top:0})
 };
 const layout=plan('lab'),pins=layout.items.map(()=>({style:{}}));
 const controller=browser.ChairScene.mount(canvas,pins,id=>pick.push(id),layout);
 assert.equal(shots.length,1);
 for(const pin of pins){
  assert.equal(pin.hidden,false);
  assert.ok(parseFloat(pin.style.left)>0&&parseFloat(pin.style.top)>0);
 }
 controller.setStatuses({lab1:'running'});draw();
 assert.notDeepEqual(shots[1],shots[0]);
 controller.setStatuses({lab1:'running',missing:'paused'});draw();
 assert.equal(shots.length,2);
 controller.select('lab2');draw();
 assert.notDeepEqual(shots[2],shots[1]);
 controller.control('plan');draw();
 const item=layout.items[4],cam=renderer.camera(w,h,0,Math.PI/2,1,undefined,undefined,layout);
 const [clientX,clientY]=cam.project(item.x,0,item.z),e={button:0,pointerId:1,clientX,clientY};
 events.get('pointerdown')(e);events.get('pointerup')(e);
 assert.deepEqual(pick,[item.id]);
 controller.dispose();
 assert.equal(events.size,0);
 controller.setStatuses({lab1:'fault'});
 assert.equal(frames.size,0);
});
