"use strict";
const assert=require("node:assert/strict");
const test=require("node:test");
const Surface=require("./surface");
const Shapes=require("./restoration-shapes");
const sample=Shapes.fixture();

function verify(mesh){
  const {vertices:v,triangles:t,normals,colors,moving}=mesh,count=v.length/3;
  assert.ok(v.every(Number.isFinite)&&normals.every(Number.isFinite));
  assert.ok(count>100&&t.length%3===0&&moving.every(i=>!!colors[i]));
  const edges=new Set(),links=new Uint32Array(count);
  for(let i=0;i<count;i++)links[i]=i;
  const root=i=>{while(links[i]!==i)i=links[i];return i;};
  let volume=0;
  for(let i=0;i<t.length;i+=3){
    const a=t[i]*3,b=t[i+1]*3,c=t[i+2]*3;
    const bx=v[b]-v[a],by=v[b+1]-v[a+1],bz=v[b+2]-v[a+2];
    const cx=v[c]-v[a],cy=v[c+1]-v[a+1],cz=v[c+2]-v[a+2];
    const x=by*cz-bz*cy,y=bz*cx-bx*cz,z=bx*cy-by*cx;
    assert(Math.hypot(x,y,z)>1e-8,"Every face must have nonzero area");
    volume+=x*v[a]+y*v[a+1]+z*v[a+2];
    for(let k=0;k<3;k++){
      const p=t[i+k],q=t[i+(k+1)%3];
      assert(p<count&&q<count&&p!==q);
      assert(!edges.has(p*count+q),"Repeated oriented edge");
      edges.add(p*count+q);
      links[root(p)]=root(q);
    }
  }
  assert(volume>0,"Normals should point outward");
  assert(links.every(i=>root(i)===root(0)),"One connected component");
  for(const edge of edges)assert(edges.has((edge%count)*count+Math.floor(edge/count)),"Open edge");
}

test("auto proposals pick a facial site and the two shoulders around the synthetic gap",()=>{
  const original=sample.vertices.slice();
  for(const kind of ["veneer","bridge","rpd"]){
    const points=Shapes.suggest(sample,kind),result=Shapes.generate(sample,{kind});
    assert.deepEqual(result.points,points);
    assert.equal(result.kind,kind);
    assert.equal(result.units,{veneer:1,bridge:4,rpd:2}[kind]);
    assert(result.metrics.coverage>.9&&result.metrics.coverage<=1);
    if(kind==="veneer"){
      assert(points.length===1&&Math.abs(points[0][0])<2&&points[0][1]>15);
    }else{
      assert(points.length===2&&points.every(([x])=>x>16));
      assert(result.metrics.span>17&&result.metrics.span<24);
    }
    verify(result.mesh);
    if(kind==="rpd")assert.deepEqual(new Set(result.mesh.moving),new Set([0,1,2]));
  }
  assert.deepEqual(sample.vertices,original,"Generation must preserve source data");
});

test("the veneer follows the selected facial wall and adjusts the outer thickness only",()=>{
  const options={kind:"veneer",points:[[0,18]]};
  const thin=Shapes.generate(sample,{...options,thickness:.5});
  const thick=Shapes.generate(sample,{...options,thickness:1.2});
  const reverse=Shapes.generate(sample,{...options,face:-1});
  verify(reverse.mesh);
  const a=thin.mesh.vertices,b=thick.mesh.vertices,c=reverse.mesh.vertices;
  let minY=Infinity,maxY=-Infinity;
  for(let i=0;i<a.length;i+=6){
    for(let k=0;k<3;k++)assert.equal(a[i+k],b[i+k],"contact face stays on scan");
    assert(a[i+4]>a[i+1]&&b[i+4]>a[i+4]);
    minY=Math.min(minY,a[i+1]);maxY=Math.max(maxY,a[i+1]);
  }
  assert(minY>18&&maxY-minY>.6);
  for(let i=0;i<c.length;i+=6)assert(c[i+4]<c[i+1]&&c[i+1]<18);
});

test("bridge and saddle track the measured scan when the entire STL moves",()=>{
  const translated={vertices:sample.vertices.map((x,i)=>x+[34,-25,8][i%3]),triangles:sample.triangles};
  for(const kind of ["bridge","rpd"]){
    const units=kind==="bridge"?3:2;
    const points=Shapes.suggest(sample,kind),a=Shapes.generate(sample,{kind,points,units});
    const b=Shapes.generate(translated,{kind,points:points.map(([x,y])=>[x+34,y-25]),units});
    assert.equal(a.units,units);
    assert.equal(a.mesh.vertices.length,b.mesh.vertices.length);
    const error=b.mesh.vertices.reduce((max,x,i)=>Math.max(max,Math.abs(x-a.mesh.vertices[i]-[34,-25,8][i%3])),0);
    assert(error<.005,"Unexpected coordinate drift "+error);
  }
});

test("a missing scan strip is not interpreted as a missing tooth",()=>{
  const points=Shapes.suggest(sample,"bridge");
  const cut=[];
  for(let i=0;i<sample.triangles.length;i+=3){
    const tri=sample.triangles.subarray(i,i+3);
    if(tri.every(index=>Math.abs(sample.vertices[index*3+1])>3))cut.push(...tri);
  }
  const partial=Surface.fromTriangles(sample.vertices,cut,[255,255,255]);
  assert.throws(()=>Shapes.generate(partial,{kind:"bridge",points}),/incomplete|support/);
});

test("reject unsupported sites, bad inputs and a span over unbroken dentition",()=>{
  const bridge={kind:"bridge",points:Shapes.suggest(sample,"bridge")};
  assert.throws(()=>Shapes.generate(sample,{kind:"inlay"}),/Choose/);
  assert.throws(()=>Shapes.generate(sample,{...bridge,points:[[0,18],[13.6,14.4]]}),/gap|overlaps/);
  assert.throws(()=>Shapes.generate(sample,{...bridge,points:[[0,18],[0,18]]}),/spacing/);
  for(const units of [2,7,NaN,3.5])assert.throws(()=>Shapes.generate(sample,{...bridge,units}),/count/);
  for(const thickness of [0,4,Infinity])assert.throws(()=>Shapes.generate(sample,{...bridge,thickness}),/thickness/);
  assert.throws(()=>Shapes.generate(sample,{kind:"veneer",points:[[0,0]]}),/visible/);
  assert.throws(()=>Shapes.generate(sample,{kind:"rpd",points:[[0,0]]}),/two/);
  assert.throws(()=>Shapes.generate({...sample,triangles:[0,1,-1]},bridge),/triangle/);
  assert.throws(()=>Shapes.generate({vertices:[0,NaN,0,0,1,1,2,2,2],triangles:[0,1,2]},bridge),/coordinate/);
  assert.throws(()=>Shapes.suggest({},'veneer'),/STL/);
});
