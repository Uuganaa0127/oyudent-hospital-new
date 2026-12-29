"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {timeline} = require("./jaw-replay");
const {prepare} = require("./mask-review");
const {dentalGeometry}=require("./dental");
const tooth=require("./tooth-ai");
const point=v=>({state:"tracking",open:v,side:-v,forward:v/2,yaw:.5*v,pitch:0,roll:-v/4,
  focus:[123,456],landmarks:[1],video:"must be dropped"});
test("Replays six values at the original timestamps and never retains a video frame",()=>{
  const data=timeline();
  data.append(point(1),10);assert.equal(data.count,0);
  data.start();
  data.append(point(0),100);data.append(point(.8),140);data.append(point(.6),350);
  data.stop();
  assert.equal(data.end(),250);
  assert.deepEqual(data.at(20),{state:"tracking",open:.4,side:-.4,forward:.2,yaw:.2,pitch:0,roll:-.1});
  assert.equal(data.at(145).open,.7);
  assert.equal(data.at(-1).open,0);assert.equal(data.at(1000).open,.6);
  data.clear();assert.equal(data.at(0),null);
});
test("Calibration, tracking gaps, invalid samples and the 30 s cap end a clip",()=>{
  for (const [reading,time] of [[{state:"lost"},91],[point(1),800],[point(1),25],[point(NaN),90]]){
    const data=timeline();data.start();data.append(point(.2),20);data.append(point(.1),70);
    data.append(reading,time);assert.equal(data.recording,false);assert.equal(data.end(),50);
  }
  const data=timeline();data.start();data.append(point(.2),0);data.stop();assert.equal(data.count,0);
  data.start();for(let i=0;i<3210;i++)data.append(point(1),10*i);
  assert.equal(data.recording,false);assert.equal(data.count,3001);assert.equal(data.end(),30000);
});
test("Tooth and canal outlines map onto flipped and permuted acquisition axes",()=>{
  const dims=[12,12,12],step=[.3,.3,.3],bytes=new Uint8Array(12**3);
  for(const z of [2,3,5])for(const x of [3,4])bytes[(z*12+6)*12+x]=11;
  for(let y=0;y<=7;y++)bytes[(4*12+y)*12+7]=3;
  const data=tooth.labels({dims,start:[0,0,0],step},dims,bytes,null,42);
  const scan={dims,basis:[[0,.3,0],[0,0,-.3],[.3,0,0]],origin:[5,-5,9],data:bytes};
  const grid=dentalGeometry(scan,[2,0,1],[1,1,-1]);
  const toothMap=prepare(data,grid,11),canal=prepare(data,grid,3);
  assert.equal(prepare(data,grid,2),null);
  assert.equal(toothMap.edge,false);assert.equal(toothMap.missing,1);
  assert.equal(canal.edge,true);assert.equal(canal.missing,0);
  assert.equal(canal.planes.length,8);
  for(const [map,id] of [[toothMap,11],[canal,3]]){
    for(const pt of map.planes){
      assert.equal(data.at(...grid.local(pt)),id);
      for(let axis=0;axis<3;axis++){
        const idx=Math.round(pt[axis]);
        const edges=map.outline(axis,idx);
        assert.ok(edges.length>=8);
        assert.ok(edges.every(q=>q[axis]===idx));
      }
    }
  }
  assert.equal(toothMap.outline(1,7).length,0);
});
test("Wider AI field preserves orientation, rejects excessively large requests before allocation",()=>{
  const dims=[128,128,128], pitch=[.6,.6,.6], sizes=dims;
  const grid={signs:[1,-1,1],axes:[0,1,2],pitch,sizes};
  const source={dims,data:new Float32Array(128**3)};
  const path=[{x:31,y:23},{x:45,y:33}];
  const narrow=tooth.crop(source,grid,path,28);
  const wide=tooth.crop(source,grid,path,28,true);
  assert.ok(wide.dims.every((n,i)=>n>=narrow.dims[i]));
  assert.ok(wide.dims[1]>narrow.dims[1]);
  assert.deepEqual(wide.step,narrow.step);
  assert.throws(()=>tooth.crop({dims:[512,512,512]}, {...grid,sizes:[512,512,512]},
    [{x:30,y:30},{x:222,y:220}],90,true),/Extended field/);
});
