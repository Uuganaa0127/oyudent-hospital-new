"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),zlib=require("node:zlib");
const U=require("./cad-splint-survey"),S=require("./cad-splint-case"),I=require("./cad-import");
const view=require("./cad-view"),survey=require("./cad-survey");
const layers=()=>({
  vertices:[0,0,0,12,0,0,0,12,0, 0,0,.1,12,0,.2,0,12,.3],
  triangles:[0,1,2,3,4,5]
});

test("shadow bands honor strict cutoff boundaries while retaining millimetre measurements",()=>{
  const scan=layers(),original=structuredClone(scan),a=U.map(scan);
  assert.equal(a.threshold,.1);
  assert.equal(a.mode,"survey");
  assert.deepEqual(a.depths,survey.map(scan).values);
  assert.deepEqual(a.witness,[0,12,0]);
  assert.equal(a.max,Math.fround(.3));
  assert.equal(a.count,6);assert.equal(a.coverage,1);
  assert.equal(a.blocked,2/6);assert.equal(a.deep,1/6);
  const [blue,amber,red]=Array.from(a.values,v=>view.heat(v,a.mode));
  assert(blue[2]>blue[1]&&blue[1]>blue[0]);
  assert(amber[0]>amber[1]&&amber[1]>.6&&amber[2]<.2);
  assert(red[0]>.9&&red[1]<.3&&red[2]<.3);
  const b=U.reband(scan,a,.2);
  assert.equal(b.depths,a.depths);assert.notEqual(b.values,a.values);
  assert.equal(b.blocked,1/6);assert.equal(b.deep,0);
  assert.equal(b.values[1],a.values[0]);assert.equal(b.values[2],a.values[1]);
  assert.equal(U.reband(scan,b,.3).witness,null);
  assert.deepEqual(scan,original);
});

test("changing the working frame invalidates previous depths even with the same vertex count",()=>{
  const p=S.create(layers()),a=U.map(p.scan),q=S.orient(p,"-Z",[0,0]);
  const b=U.reband(q.scan,a,.15);
  assert.notEqual(a.depths,b.depths);
  assert.deepEqual(b,U.map(q.scan,.15));
  assert.equal(b.depths[2],0);assert.equal(b.depths[5],Math.fround(.3));
  assert.deepEqual(b.witness,[0,12,-Math.fround(.3)]);
});

test("unmeasurable vertices stay gray and penalize the ranking even when nothing projects",()=>{
  const scan=layers();
  scan.vertices.push(4,2,-6);
  const m=U.map(scan);
  assert(Number.isNaN(m.values[6]));assert(Number.isNaN(m.depths[6]));
  assert.equal(m.coverage,6/7);assert.equal(m.blocked,2/6);assert.equal(m.score,3/7);
  const edge={vertices:[0,0,0,0,10,0,0,0,10],triangles:[0,1,2]};
  const blank=U.map(edge);
  assert.equal(blank.count,0);assert.equal(blank.witness,null);
  assert(Number.isNaN(blank.blocked)&&Number.isNaN(blank.max));
  assert.equal(blank.score,1);
  const c=U.compare(S.create(edge));
  assert.equal(c.current.score,1);assert.equal(c.best.score,0);
  assert.equal(c.best.coverage,1);
});

test("each nearby axis matches a fresh case orientation without changing the case or retaining candidate scans",()=>{
  const p=S.create(layers(),{axis:"-Y",tilt:[8,-6]});
  const initial=structuredClone(p),q=U.compare(p,.08,4);
  assert.equal(q.current,q.rows[0]);assert.deepEqual(q.current.tilt,p.tilt);
  assert.equal(q.rows.length,9);assert.equal(q.threshold,.08);assert.equal(q.step,4);
  assert.equal(new Set(q.rows.map(row=>row.tilt.join())).size,9);
  assert.equal(q.best.score,Math.min(...q.rows.map(row=>row.score)));
  for(const row of q.rows){
    const m=U.map(S.orient(p,p.axis,row.tilt).scan,.08);
    for(const key of ["count","coverage","blocked","deep","max","score"])assert.equal(row[key],m[key]);
    for(const key of ["values","depths","witness","scan","raw"])assert(!(key in row));
  }
  assert.deepEqual(p,initial);
  const sloping=U.compare(S.create(layers()));
  assert(sloping.best.score<sloping.current.score);
});

test("tied comparisons preserve the current direction and omit out-of-range angles",()=>{
  const raw={vertices:[0,0,0,12,0,0,0,12,0],triangles:[0,1,2]};
  const p=S.create(raw,{tilt:[70,-70]}),q=U.compare(p);
  assert.equal(q.best,q.current);assert.equal(q.rows.length,4);
  for(const row of q.rows)assert(row.tilt.every(x=>Math.abs(x)<=70));
});

test("survey input checks reject invalid controls, axes and lossy index conversion",()=>{
  const p=S.create(layers(),{axis:"-Z"});
  for(const t of [NaN,null,0,-1,10.1,".1"]){
    assert.throws(()=>U.map(p.scan,t),/cutoff/);
    assert.throws(()=>U.compare(p,t),/cutoff/);
  }
  for(const step of [0,NaN,-1,71])assert.throws(()=>U.compare(p,.1,step),/interval/);
  for(const tilt of [[0,71],[8],new Array(2),null])assert.throws(()=>U.compare({...p,tilt}),/axis/);
  assert.throws(()=>U.compare({...p,axis:"Z"}),/axis/);
  assert.throws(()=>U.compare({...p,raw:null}),/triangulated/);
  const raw=layers();raw.triangles[0]=.1;
  assert.throws(()=>U.compare({...p,raw}),/triangle/);
});

const study=process.env.OYUDENT_DENCT||"C:/workspace/oyudent-example";
for(const arch of ["upper","lower"]){
  const file=path.join(study,arch+"-jaw.ply.gz");
  test(arch+" DenCT teaching arch ranks nine directions and reproduces the selected shadow map",
    {skip:!fs.existsSync(file)&&"Install optional DenCT teaching scan."},()=>{
      const raw=I.read(zlib.gunzipSync(fs.readFileSync(file)),arch+".ply").mesh;
      const p=S.create(raw,{arch,axis:arch==="upper"?"-Z":"+Z",demo:true});
      const q=U.compare(p),m=U.map(S.orient(p,p.axis,q.best.tilt).scan);
      assert.equal(q.rows.length,9);assert.equal(m.score,q.best.score);
      assert.equal(m.blocked,q.best.blocked);assert.equal(m.max,q.best.max);
      assert(m.coverage>.99&&m.blocked>0&&m.blocked<1&&m.score<=q.current.score);
    });
}
