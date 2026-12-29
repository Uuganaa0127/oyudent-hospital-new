"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),zlib=require("node:zlib");
const S=require("./cad-splint"),O=require("./cad-outline"),I=require("./cad-import");
const V=require("./cad-view"),STL=require("./restoration-export"),Surface=require("./surface");
const top=V.basis(0,Math.PI/2),bottom=V.basis(0,-Math.PI/2);
const square=[[-10,-10],[10,-10],[10,10],[-10,10]];
const u=[[-10,10],[-10,-6],[-6,-10],[6,-10],[10,-6],[10,10],[5,10],[5,-3],[3,-5],[-3,-5],[-5,-3],[-5,10]];
const plane=(z=0)=>Surface.fromTriangles([-12,-12,z,12,-12,z,12,12,z,-12,12,z],[0,1,2,0,2,3],[233,221,208]);
function verify(q){
  const {vertices:v,triangles:t}=q.mesh;
  assert.equal(q.kind,"splint");assert.equal(6*q.edge.length,v.length);
  assert.equal(q.support.length,q.edge.length);
  assert.equal(q.support.filter(b=>!b).length,q.metrics.estimated);
  assert.ok(q.lift instanceof Float32Array);assert.equal(q.lift.length,q.edge.length);
  let peak=0,total=0,count=0;
  for(let i=0;i<q.lift.length;i++){
    if(!q.support[i]){assert.ok(Number.isNaN(q.lift[i]));continue}
    assert.ok(q.lift[i]>=0);
    peak=Math.max(peak,q.lift[i]);total+=q.lift[i];count++;
  }
  assert.equal(q.metrics.maxLift,peak);assert.equal(q.metrics.meanLift,total/count);
  assert.ok(q.metrics.lifted<=q.metrics.blocked);
  assert.equal(t.length/3,4*q.edge.length-4); // Closed triangular sphere
  assert.ok(q.edge.some(Boolean)&&q.edge.some(x=>!x));
  for(let i=0;i<v.length;i+=6){
    assert.equal(v[i],v[i+3]);assert.equal(v[i+1],v[i+4]);assert.ok(v[i+5]-v[i+2]>=.49999);
  }
  const bytes=STL.encode(q.mesh);
  assert.equal(bytes.length,84+(t.length/3)*50);
  assert.equal(new DataView(bytes.buffer).getUint32(80,true),t.length/3);
}
test("arched shell retains native XY, an open tongue space and the requested axial gap",()=>{
  const scan=plane(-7.2),before=scan.vertices.slice();
  const q=S.generate(scan,u,{gap:.25,thickness:1.75,edgeRound:0});
  verify(q);
  const p=V.hit(q.mesh,[8,1,0],bottom),outside=V.hit(q.mesh,[8,1,0],top);
  assert.ok(Math.abs(p[2]+6.95)<1e-5&&Math.abs(outside[2]+5.2)<1e-5);
  assert.equal(V.hit(q.mesh,[0,1,0],top),null);
  assert.deepEqual(scan.vertices,before);assert.equal(q.metrics.coverage,1);
  assert.equal(q.metrics.blocked,0);assert.equal(q.metrics.estimated,0);
  assert.equal(q.settings.gap,.25);
  assert.ok(Math.abs(q.metrics.area-238)<2);
  verify(S.generate(scan,[...u.slice().reverse(),u.at(-1)],{pitch:.55}));
});
test("edge rounding, leveling and smoothing affect only the exterior",()=>{
  const tilted=plane();tilted.vertices[5]=5;tilted.vertices[8]=5;
  const first=S.generate(tilted,square,{flatness:0,smooth:0,edgeRound:0});
  const flat=S.generate(tilted,square,{flatness:1,edgeRound:0});
  const round=S.generate(tilted,square,{flatness:1,edgeRound:1});
  let lowered=0;
  for(let i=0;i<flat.mesh.vertices.length;i+=6){
    const a=first.mesh.vertices,b=flat.mesh.vertices,c=round.mesh.vertices;
    assert.equal(a[i+2],b[i+2]);assert.equal(b[i+2],c[i+2]);
    assert.ok(Math.abs(b[i+5]-b[5])<1e-6);assert.ok(b[i+5]>=a[i+5]);
    if(flat.edge[i/6]&&b[i+5]>c[i+5])lowered++;
  }
  assert.ok(lowered>40);verify(flat);verify(round);
});
test("insertion block-out uses the highest sheet independent of winding",()=>{
  const high=plane(3),low=plane(0);
  const scan={vertices:[...low.vertices,...high.vertices],triangles:[...low.triangles,4,6,5,4,7,6]};
  const q=S.generate(scan,u,{edgeRound:0});
  assert.equal(q.metrics.peak,3);
  assert.ok(Math.abs(V.hit(q.mesh,[7,1,0],bottom)[2]-3.15)<1e-5);
  verify(q);
});
test("block-out slope changes the extent of lift without cutting into the scan or counting axial clearance",()=>{
  const b=plane(),scan={vertices:[...b.vertices,-12,-12,4,0,-12,4,0,12,4,-12,12,4],
    triangles:[...b.triangles,4,5,6,4,6,7]};
  const make=opts=>S.generate(scan,square,{pitch:.5,gap:.3,...opts});
  const normal=make({}),broad=make({blockSlope:.5}),steep=make({blockSlope:8});
  assert.equal(normal.settings.blockSlope,3.8);
  assert.deepEqual(normal.mesh.vertices,make({blockSlope:3.8}).mesh.vertices);
  assert.deepEqual(broad.lift,make({blockSlope:.5,gap:0}).lift);
  assert.ok(broad.metrics.lifted>normal.metrics.lifted&&normal.metrics.lifted>steep.metrics.lifted);
  for(const q of [broad,normal,steep]){
    verify(q);
    const {vertices:v,triangles:t}=q.mesh;
    assert.equal(q.metrics.lifted,q.lift.filter(d=>d>.005).length);
    for(let i=0;i<q.lift.length;i++){
      const actual=v[6*i+2]-.3-(v[6*i]<=0?4:0);
      assert.ok(Math.abs(q.lift[i]-actual)<1e-5);
      assert.ok(broad.lift[i]>=normal.lift[i]&&normal.lift[i]>=steep.lift[i]);
    }
    for(let k=0;k<t.length;k+=3){
      if((t[k]|t[k+1]|t[k+2])&1)continue;
      for(let j=0;j<3;j++){
        const a=t[k+j]*3,c=t[k+(j+1)%3]*3;
        const distance=Math.hypot(v[a]-v[c],v[a+1]-v[c+1]);
        assert.ok(Math.abs(v[a+2]-v[c+2])<=distance*q.settings.blockSlope+1e-5);
      }
    }
  }
  assert.throws(()=>make({blockSlope:0}),/slope/);
});
test("strong block-out stays on the arch instead of filling across open tongue space",()=>{
  const b=plane(),scan={vertices:[...b.vertices,-11,6,8,-5,6,8,-5,11,8,-11,11,8],
    triangles:[...b.triangles,4,5,6,4,6,7]};
  const q=S.generate(scan,u,{blockSlope:.5,gap:0,pitch:.35});
  verify(q);
  assert.ok(V.hit(q.mesh,[-7,2,0],bottom)[2]>5);
  assert.equal(V.hit(q.mesh,[6,8,0],bottom)[2],0);
});
test("an unsampled cusp apex and thin crossing ridge cannot pierce the inner surface",()=>{
  const b=plane();
  // Neither of these extra surfaces contains a regular grid node at pitch 1.
  const scan={vertices:[...b.vertices,0,0,4, -.08,-.08,0, .08,-.08,0, 0,.08,0,
    -11,6.01,2, 11,6.01,2, 0,6.04,2],triangles:[...b.triangles,4,5,6,4,6,7,4,7,5,8,9,10]};
  const q=S.generate(scan,square,{gap:.3,pitch:1});
  verify(q);
  assert.ok(V.hit(q.mesh,[0,0,0],bottom)[2]>=4.29999);
  for(let i=-80;i<=80;i++)assert.ok(V.hit(q.mesh,[i/8,6.02,0],bottom)[2]>=2.29999);
  assert.ok(q.metrics.blocked>0);
});
test("small border dropouts are identified and large unsupported patches stop generation",()=>{
  const a=plane(),outline=extra=>[[-9,-9],[12+extra,-9],[12+extra,9],[-9,9]];
  const q=S.generate(a,outline(.55));assert.ok(q.metrics.coverage<1&&q.metrics.coverage>.9);verify(q);
  assert.throws(()=>S.generate(a,outline(9)),/scan|border/);
  const square=Surface.fromTriangles([-30,-30,0,0,-30,0,0,30,0,-30,30,0],[0,1,2,0,2,3],[0,0,0]);
  assert.throws(()=>S.generate(square,[[-28,-27],[5.7,-27],[5.7,27],[-28,27]]),/unscanned/);
});
test("pitches adapt to memory limits while invalid loops, extents and settings fail early",()=>{
  const scan=plane();
  for(const key of Object.keys(S.params)){
    assert.throws(()=>S.generate(scan,u,{[key]:NaN}));
    assert.throws(()=>S.generate(scan,u,{[key]:S.params[key][2]+1}));
  }
  assert.throws(()=>S.generate(scan,[[-1,0],[5,5],[5,0],[0,5]]),/cross/);
  assert.throws(()=>S.generate(scan,[[0,0],[1,1],[1,1],[0,2]]),/duplicate/);
  assert.throws(()=>S.generate({...scan,triangles:[0,1,-1]},u),/triangle/);
  assert.throws(()=>S.generate(scan,[[0,0],[0,1],[Infinity,1]]));
  const big=plane();for(let i=0;i<big.vertices.length;i++)big.vertices[i]*=4;
  const q=S.generate(big,square.map(([x,y])=>[x*4,y*4]),{pitch:.2});
  assert.ok(q.pitch>.2&&q.edge.length<30000);verify(q);
});
const root=process.env.OYUDENT_DENCT||"C:/workspace/oyudent-example";
for(const side of ["upper","lower"]){
  const file=path.join(root,side+"-jaw.ply.gz");
  test("complete suggested "+side+" scan generates a continuous arch and exports in native coordinates",
    {skip:!fs.existsSync(file)&&"Install DenCT sample arches to run this integration check."},()=>{
      const raw=I.read(zlib.gunzipSync(fs.readFileSync(file)),side+".ply").mesh;
      const axis=side==="upper"?"-Z":"+Z",scan=I.orient(raw,axis);
      const outline=O.suggest(scan),q=S.generate(scan,outline);
      verify(q);assert.ok(q.metrics.coverage>.95);
      const bytes=STL.encode(q.mesh,I.native(axis)),view=new DataView(bytes.buffer);
      const first=q.mesh.triangles[0]*3;
      assert.equal(view.getFloat32(104,true),q.mesh.vertices[first+2]*(side==="upper"?-1:1));
      // Independently cast rays at a sample of original vertices to check fit.
      let covered=0;
      for(let i=0;i<scan.vertices.length;i+=321){
        const a=scan.vertices.slice(i,i+3),inner=V.hit(q.mesh,a,bottom);
        if(!inner)continue;
        covered++;
        assert.ok(inner[2]-a[2]>=q.settings.gap-.0003,"Sampled fitting surface entered the scan.");
      }
      assert.ok(covered>20);
    });
}

