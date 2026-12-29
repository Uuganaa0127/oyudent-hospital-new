"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const M=require("./cad-splint-motion"),P=require("./cad-project"),T=require("./cad-splint-tools");
const close=(a,b)=>assert(Math.abs(a-b)<1e-5,a+" vs "+b);
const shift=(timeMs,x=0,y=0,z=0)=>({timeMs,matrix:[1,0,0,x,0,1,0,y,0,0,1,z]});
const csv=frames=>[M.header,...frames.map(({timeMs,matrix})=>[timeMs,...matrix].join(","))].join("\n");
function sample(){
  // Four sample sites with level outer faces. A narrow opposing cusp
  // can hit the center of the square while missing every sample.
  const result={kind:"splint",edge:new Uint8Array(4),mesh:{
    vertices:[0,0,-1,0,0,0,4,0,-1,4,0,0,4,4,-1,4,4,0,0,4,-1,0,4,0],
    triangles:[1,3,5,1,5,7,0,4,2,0,6,4]}};
  const other={vertices:[0,0,.4,4,0,.4,4,4,.4,0,4,.4],triangles:[0,1,2,0,2,3]};
  return {result,other,axis:"+Z",tilt:[0,0],checks:{target:.1,opening:4}};
}
test("CSV parses ordered absolute millimetre transforms, BOM, whitespace, CRLF and scientific notation",()=>{
  const frames=[shift(0),shift(20.25,-.25,+1,2)];
  const text=csv(frames).replace("-0.25","-2.5e-1").replaceAll(",",", ").replaceAll("\n","\r\n");
  assert.deepEqual(M.parse("\uFEFF"+text+"\r\n"),frames);
  const full=Array.from({length:M.maxFrames},(_,i)=>shift(i));
  assert.deepEqual(M.parse(csv(full)),full);
  assert.throws(()=>M.parse(csv([...full,shift(M.maxFrames)])),/64/);
  assert.throws(()=>M.parse(" ".repeat(M.maxBytes+1)),/KiB/);
  assert.throws(()=>M.parse("Ā".repeat(M.maxBytes/2+1)),/KiB/);
});
test("reject incomplete records, non-decimal data, unordered timestamps and non-rigid or implausible transforms",()=>{
  for(const text of ["",M.header,csv([shift(0)]).replace("tx","ty"),M.header+"\n0,1,0,0",
    csv([shift(0)])+",0",csv([shift(0),shift(1)]).replace("\n","\n\n")])
    assert.throws(()=>M.parse(text));
  for(const bad of ["","Infinity","NaN","1e5000","0x1","'1'","=1+1"])
    assert.throws(()=>M.parse(csv([shift(0)]).replace(",1,",","+bad+",")));
  for(const frames of [[shift(-1)],[shift(9e7)],[shift(2),shift(2)],[shift(1),shift(0)]])
    assert.throws(()=>M.parse(csv(frames)),/time/);
  for(const [index,value] of [[0,-1],[1,.001],[5,1.01],[10,0]]){
    const f=shift(0);f.matrix[index]=value;
    assert.throws(()=>M.parse(csv([f])),/rigid/);
  }
  assert.throws(()=>M.parse(csv([shift(0,1500,1500)])),/translation/);
  assert.throws(()=>M.pose(sample(),shift(0,80,80)),/100 mm/);
  assert.throws(()=>M.review(sample(),[shift(1),shift(0)]),/time/);
  const changed=M.parse(csv([shift(0)]));changed[0].matrix[6]=NaN;
  assert.throws(()=>M.review(sample(),changed),/finite/);
  assert.throws(()=>M.pose(sample(),changed[0]),/finite/);
});
test("apply the absolute rigid pose before changing insertion frame, rotate normals and leave source intact",()=>{
  const frame={timeMs:10,matrix:[0,-1,0,5,1,0,0,-2,0,0,1,3]},p=sample();
  p.other.normals=[1,0,0,1,0,0,1,0,0,1,0,0];
  p.tilt=[17,-9];
  const copy=structuredClone(p.other);
  for(const axis of P.axes){
    p.axis=axis;
    const jaw=M.pose(p,frame),native=P.native(axis,p.tilt);
    for(let i=0;i<jaw.vertices.length;i+=3){
      const xyz=native(jaw.vertices.slice(i,i+3)),normal=native(jaw.normals.slice(i,i+3));
      close(xyz[0],5-copy.vertices[i+1]);close(xyz[1],copy.vertices[i]-2);close(xyz[2],3.4);
      close(normal[0],0);close(normal[1],1);close(normal[2],0);
    }
    assert.deepEqual(p.other,copy);
  }
});
test("review combines sampled minima, counts every frame, and adds neither opening nor previous transforms",()=>{
  const p=sample(),before=structuredClone(p);
  const frames=M.parse(csv([shift(0),shift(5,2,0,-.6),shift(20,2,0,-.35)]));
  const a=M.review(p,frames);
  assert.equal(a.mode,"gap");assert.equal(a.rows.length,3);assert.equal(a.worstIndex,1);
  assert.equal(a.rows[1].timeMs,5);assert.equal(a.rows[1].index,1);
  close(a.rows[0].min,.4);close(a.rows[1].min,-.2);close(a.rows[2].min,.05);
  assert.equal(a.count,4);assert.equal(a.coverage,1);assert.equal(a.complete,.5);
  close(a.min,-.2);close(a.max,.4);close(a.surfaceMin,-.2);
  assert(a.witness[0]>=2);assert.deepEqual(a.witness,a.rows[1].witness);
  assert.equal(a.rows[1].coverage,.5);
  assert(a.overlapFaces>0&&a.belowFaces>a.overlapFaces);
  assert.deepEqual([...a.sampleCounts],[0,1,0,3,0,3,0,1]);
  assert.deepEqual([...a.frameIndices],[-1,0,-1,1,-1,1,-1,0]);
  for(let i=0;i<a.values.length;i++)if(i%2)close(a.values[i],i===3||i===5?-.2:.4);
  else assert(Number.isNaN(a.values[i]));
  assert.deepEqual(p,before);
  assert(!a.route&&!a.reduction&&!a.source);
  assert.throws(()=>T.reducePath(p.result,a),/sweep/);
});
test("a triangle-only collision can be the worst pose even when no outer node was measured",()=>{
  const p=sample();
  p.other={vertices:[.8,.8,1,1.5,1.5,-.03,2,1,.1],triangles:[0,1,2]};
  const a=M.review(p,[shift(0,10),shift(50),shift(80,0,0,.5)]);
  assert.equal(a.worstIndex,1);close(a.surfaceMin,-.03);assert(a.overlapFaces>0);
  assert.equal(a.count,0);assert.equal(a.coverage,0);assert.equal(a.complete,0);
  assert(Number.isNaN(a.min));assert(a.values.every(Number.isNaN));
  assert.deepEqual(a.witness,[1.5,1.5,0]);
  const missed=M.review(p,[shift(0,10)]);
  assert.equal(missed.worstIndex,-1);assert.equal(missed.witness,null);
  assert(Number.isNaN(missed.surfaceMin));assert.equal(missed.rows[0].count,0);
});
test("invalid case data cannot be silently converted into a motion preview",()=>{
  const frame=shift(0);
  for(const change of [{other:null},{axis:"Y"},{tilt:[Infinity,0]},{tilt:[80,0]}])
    assert.throws(()=>M.pose({...sample(),...change},frame));
  assert.throws(()=>M.review({...sample(),checks:{target:-.1}},[frame]),/target/);
  assert.throws(()=>M.review({...sample(),result:null},[frame]),/Build/);
  const p=sample();p.axis="-Z";p.other.triangles[1]=1.5;
  assert.throws(()=>M.review(p,[frame]),/triangle/);
  p.other.triangles[1]=1;p.other.vertices[4]=NaN;
  assert.throws(()=>M.pose(p,frame),/coordinates/);
});
