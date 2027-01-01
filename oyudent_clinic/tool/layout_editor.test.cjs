'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {validate,rect,through,move,firstSpot,assignDoctor,mount}=require('../web/hub/layout-editor.js');
const plan=(kind='clinic')=>({kind,width:8,depth:8,items:[],walls:[]});
const chair=(n=1,x=2,z=2)=>({id:'i'+n,name:'Chair '+n,x,z,angle:0,type:'implant',doctorIds:[],deviceId:''});
const wall=(x1,z1,x2,z2)=>({id:'w',x1,z1,x2,z2});
const reasons=p=>validate(p).map(e=>e.code);
test('Different station footprints rotate in quarter turns, with exact contact permitted',()=>{
 const p=plan(),a=chair(),b=chair(2,3.6,2);
 p.items=[a,b];
 assert.deepEqual(reasons(p),[]);
 assert.equal(rect('clinic',a).depth,2.4);
 assert.equal(rect('lab',a).depth,1.2);
 b.angle=90;
 assert.equal(rect('clinic',b).width,2.4);
 assert.equal(rect('lab',b).width,1.2);
 assert.deepEqual(reasons(p),['overlap']);
 b.x=4;assert.deepEqual(reasons(p),[]);
 b.angle=45;assert.ok(reasons(p).includes('angle'));
 b.x=8;assert.ok(reasons(p).includes('outside'));
 p.width=3;assert.ok(reasons(p).includes('size'));
});
test('Walls must stay in bounds, avoid furniture interiors and be at least half a metre',()=>{
 const p=plan(),a=chair();
 p.items=[a];const b=rect('clinic',a);
 assert.equal(through(wall(0,0,4,4),b),true);
 assert.equal(through(wall(4,0,0,4),b),true);
 assert.equal(through(wall(2,2,2,3),b),true);
 assert.equal(through(wall(2.8,0,2.8,4),b),false);
 assert.equal(through(wall(0,.8,5,.8),b),false);
 assert.equal(through(wall(0,0,1.2,.8),b),false);
 p.walls=[wall(4,4,4.3,4.4)];assert.deepEqual(reasons(p),[]);
 p.walls=[wall(0,2,9,2)];assert.deepEqual(reasons(p),['outside','wall']);
 p.walls=[wall(0,0,.4,0)];assert.deepEqual(reasons(p),['short']);
});
test('Snapping protects the whole footprint and dragging a wall preserves its direction and length',()=>{
 const p=plan(),a=chair();
 const moved=move(p,a,.62,-5,.25);
 assert.equal(moved.x,2.5);assert.equal(moved.z,1.2);assert.equal(a.z,2);
 const w=wall(1,2,4,6);
 assert.deepEqual(move(p,w,5,-6,.25),wall(5,0,8,4));
 assert.deepEqual(move(p,w,-1.44,.84,.25,'2'),wall(1,2,2.5,6.75));
 assert.deepEqual(move(p,w,-10,20,.1,'1'),wall(0,8,4,6));
});
test('Place chairs into free areas around walls, including rotated fits and full plans',()=>{
 const p=plan();
 p.width=p.depth=4;
 p.walls=[wall(0,2,4,2)];
 const spot=firstSpot(p);assert.equal(spot.angle,90);
 p.items.push({...chair(),...spot});
 p.items.push({...chair(2),...firstSpot(p)});
 assert.deepEqual(reasons(p),[]);
 assert.equal(firstSpot(p),null);
});
test('Multiple doctors per chair, clear reassignment and unassignment, duplicate checks',()=>{
 const p=plan();p.items=[chair(),chair(2,5,2)];
 assignDoctor(p,0,'A',true);assignDoctor(p,0,'B',true);
 assert.deepEqual(p.items[0].doctorIds,['A','B']);
 assignDoctor(p,1,'A',true);
 assert.deepEqual(p.items.map(x=>x.doctorIds),[['B'],['A']]);
 p.items[0].doctorIds.push('A');
 assert.ok(reasons(p).includes('assigned'));
 assignDoctor(p,1,'A',false);assert.deepEqual(p.items.map(x=>x.doctorIds),[['B'],[]]);
 assert.equal(validate(p,[])[0].code,'doctor');
 p.items[1].name=' cHAir 1 ';assert.ok(reasons(p).includes('duplicate'));
 p.items[0].name='   ';assert.ok(reasons(p).includes('name'));
});
test('Lab accepts only registered machines with one placement per ID',()=>{
 const p=plan('lab');p.items=[{...chair(),type:'mill',deviceId:'a'}];
 const devices=[{id:'a',type:'mill'}];
 assert.deepEqual(validate(p,[],devices),[]);
 assert.equal(validate(p,[],[])[0].code,'device');
 p.items.push({...p.items[0],id:'b',name:'Mill 2',x:5});
 assert.equal(validate(p,[],devices)[0].code,'deviceDuplicate');
});
function surface(t){
 // Minimal surface for the mount, without a browser dependency. Keep ordinary
 // keys separate from dynamic tests for projection and placement above.
 const fields=new Map(),make=()=>({dataset:{},classList:{toggle(){}},focus(){},select(){},
  getAttribute(){return ''},setAttribute(){},removeAttribute(){},querySelectorAll(){return []},
  querySelector(key){if(!fields.has(key))fields.set(key,make());return fields.get(key)},
  replaceChildren(child){this.child=child;child.parentNode=this},
  remove(){this.parentNode=null}});
 const host=make();
 const prevDoc=global.document,prevConfirm=global.oyudentConfirm;
 t.after(()=>{global.document=prevDoc;global.oyudentConfirm=prevConfirm});
 global.document={createElement:()=>make()};global.oyudentConfirm=async()=>true;
 const click=async key=>{
  host.child.onclick({target:{closest:()=>({dataset:{le:key}})}});await new Promise(resolve=>setImmediate(resolve));
 };
 return {host,click,fields};
}
test('Preview changes are local, escape text, support undo/redo, and survive a rejected save',async t=>{
 const {host,click,fields}=surface(t),p=plan();
 p.items=[{...chair(),name:'<script>Hi</script>',status:'occupied'}];
 const original=JSON.stringify(p);
 let payload;
 const handle=mount(host,{layout:p,onSave:async data=>{payload=data;throw Error('Stale copy')}});
 assert.match(fields.get('.le-svg').innerHTML,/&lt;script&gt;/);
 assert.doesNotMatch(fields.get('.le-svg').innerHTML,/<script>/);
 assert.equal(handle.dirty(),false);await click('add');assert.equal(handle.dirty(),true);
 await click('undo');assert.equal(handle.dirty(),false);
 await click('redo');assert.equal(handle.dirty(),true);
 await click('save');assert.equal(payload.items.length,2);assert.ok(!('status' in payload.items[0]));
 assert.equal(fields.get('.le-feedback').textContent,'Stale copy');
 await click('remove');assert.equal(handle.dirty(),false);
 assert.equal(JSON.stringify(p),original);handle.dispose();assert.equal(host.dataset.layoutEditor,undefined);
});
test('Lab placement by registered ID, rotation, pointer drag and removal keep telemetry separate',async t=>{
 const {host,click,fields}=surface(t),p=plan('lab');
 const devices=[{id:'mill-1',name:'Mill 1',type:'mill',status:'running'}];
 let saved;
 const handle=mount(host,{layout:p,devices,onSave:data=>{saved=data}});
 const picker=fields.get('[data-dev]');assert.match(picker.innerHTML,/Mill 1/);
 picker.value='mill-1';await click('add');assert.equal(picker.disabled,true);
 await click('rotate');await click('save');
 assert.equal(saved.items[0].angle,90);assert.equal(saved.items[0].z,.8);
 const svg=fields.get('.le-svg');
 svg.getScreenCTM=()=>({inverse:()=>({})});
 svg.createSVGPoint=()=>({matrixTransform(){return this}});
 svg.setPointerCapture=()=>{};
 const event=(clientX,clientY)=>({clientX,clientY,isPrimary:true,pointerId:1,button:0,preventDefault(){},
  target:{closest:()=>({dataset:{pick:'i0'}})}});
 svg.onpointerdown(event(.8,.8));svg.onpointermove(event(4.53,5));
 svg.onpointerup(event(4.53,5));await click('save');
 const item=saved.items[0];
 assert.match(item.id,/^[a-zA-Z0-9_-]{1,64}$/);
 assert.deepEqual(item,{id:item.id,deviceId:'mill-1',name:'Mill 1',type:'mill',x:4.5,z:5,angle:90,doctorIds:[]});
 await click('remove');assert.equal(picker.disabled,false);
 assert.equal(devices.length,1);assert.equal(devices[0].status,'running');
 handle.dispose();
});
test('Two-point wall drawing, endpoint editing, collision rejection and recovery',async t=>{
 const {host,click,fields}=surface(t),p=plan();
 p.items=[chair()];
 let saves=0,saved;
 const handle=mount(host,{layout:p,doctors:[],onSave:data=>{saved=data;saves++}});
 const svg=fields.get('.le-svg');
 svg.getScreenCTM=()=>({inverse:()=>({})});
 svg.createSVGPoint=()=>({matrixTransform(){return this}});
 svg.setPointerCapture=()=>{};
 const event=(clientX,clientY,pick)=>({clientX,clientY,isPrimary:true,pointerId:1,button:0,preventDefault(){},
  target:{closest:()=>pick&&({dataset:pick})}});
 const tap=(x,z)=>{const e=event(x,z);svg.onpointerdown(e);svg.onpointerup(e)};
 await click('wall');tap(4,0);tap(4,6);await click('save');
 assert.equal(saves,1);assert.equal(saved.walls.length,1);
 const id=saved.walls[0].id;
 assert.deepEqual(saved.walls[0],{id,x1:4,z1:0,x2:4,z2:6});
 assert.equal(saved.items[0].deviceId,'');
 svg.onpointerdown(event(4,6,{pick:'w0',end:'2'}));
 svg.onpointerup(event(0,2));await click('save');assert.equal(saves,1);
 assert.match(fields.get('.le-feedback').textContent,/wall/);
 await click('undo');await click('save');assert.equal(saves,2);
 assert.equal(saved.walls[0].x2,4);handle.dispose();
});
