"use strict";
const assert=require("node:assert/strict");
const M=require("./margin"),Model=require("./margin-model"),Oral=require("./oral"),Export=require("./restoration-export");
const {N,step}=M;

// Write a synthetic open scan, with zero normal vectors as allowed by Oral.read.
function binaryScan({vertices,triangles}){
  const count=triangles.length/3,buffer=new ArrayBuffer(84+count*50);
  const view=new DataView(buffer);
  view.setUint32(80,count,true);
  for(let i=0;i<count;i++){
    const offset=84+50*i+12;
    for(let j=0;j<9;j++){
      const vertex=triangles[3*i+Math.floor(j/3)];
      view.setFloat32(offset+j*4,vertices[3*vertex+j%3],true);
    }
  }
  return buffer;
}

function checkRing(profiles,{indices,ring}){
  assert.equal(ring.length,N);
  assert.equal(indices.length,N);
  for(let i=0;i<N;i++){
    const a=i*2*Math.PI/N,r=step*indices[i],next=(i+1)%N;
    const [x,y,z]=ring[i];
    assert(Math.hypot(x-r*Math.cos(a),y-r*Math.sin(a))<1e-6);
    assert(Number.isFinite(z));
    assert.equal(z,profiles[i][indices[i]]);
    assert(Math.abs(r-step*indices[next])<=.5+1e-6);
    assert(Math.abs(z-ring[next][2])<=.65);
  }
}

function checkPreview(ring,profiles){
  const preview=M.crown(ring,profiles,1.5);
  const {vertices:v,triangles:t}=preview,n=v.length/3;
  assert(n>N && v.every(Number.isFinite));
  // Every margin point anchors the first band, including after a manual edit.
  for(let i=0;i<N;i++)for(let k=0;k<3;k++)assert(Math.abs(v[3*i+k]-ring[i][k])<1e-6);
  const edges=new Map(),id=(a,b)=>Math.min(a,b)*n+Math.max(a,b);
  for(let i=0;i<t.length;i+=3){
    const [a,b,c]=[0,1,2].map(k=>t[i+k]*3);
    const x=v[b]-v[a],y=v[b+1]-v[a+1],z=v[b+2]-v[a+2];
    const u=v[c]-v[a],w=v[c+1]-v[a+1],h=v[c+2]-v[a+2];
    assert(Math.hypot(y*h-z*w,z*u-x*h,x*w-y*u)>1e-8);
    for(let j=0;j<3;j++){
      const key=id(t[i+j],t[i+(j+1)%3]);
      edges.set(key,(edges.get(key)||0)+1);
    }
  }
  // The first band joins the anatomical exterior and the measured cavity.
  for(const uses of edges.values())assert.equal(uses,2);
  assert.equal(n-edges.size+t.length/3,2);
  const native=([x,y,z])=>[x+22,-y+9,-z+3];
  const encoded=Export.encode(preview,native);
  assert.equal(encoded.byteLength,84+50*t.length/3);
  const roundtrip=Oral.read(encoded.buffer,"stl",true).mesh;
  const expected=native(ring[0]);
  const positions=roundtrip.vertices;
  let closest=Infinity;
  for(let j=0;j<positions.length;j+=3)
    closest=Math.min(closest,Math.hypot(...expected.map((v,k)=>v-positions[j+k])));
  assert.ok(closest<1e-5,"native scan centre and Z reversal survive the STL");

}

const fixture=M.fixture();
const src=M.surface({mesh:fixture}),direct=M.sample(src.mesh,src.center);
const scan=Oral.read(binaryScan(fixture),"stl",true);
assert(!scan.reduced);
assert.equal(scan.mesh.triangles.length,fixture.triangles.length);
const {mesh,center}=M.surface(scan);
const profiles=M.sample(mesh,center);
assert.deepEqual(profiles,direct);
assert.equal(profiles.length,N);
const trace=M.detect(profiles);
checkRing(profiles,trace);
const errors=trace.ring.map(([x,y],i)=>Math.abs(Math.hypot(x,y)-Model.demoRadius(i*2*Math.PI/N)));
assert(Math.max(...errors)<=.1);
trace.indices.forEach((j,i)=>assert(trace.scores[i][j]>.5));
checkPreview(trace.ring,profiles);

// Distances in millimetres must be converted to sample indices for the top.
// A high spot 2 mm from centre counts, an adjoining tooth at 6 mm does not.
const raised=profiles.map(row=>row.slice());
raised[0][Math.round(2/step)]=6.5;
raised[0][Math.round(6/step)]=10;
const top=M.crown(trace.ring,raised,1.5).vertices;
assert.deepEqual(Array.from(top.slice(-3)),[0,0,8]);

const saved=trace.indices.slice();
const edited=M.edit(profiles,trace.indices,0,(saved[0]-1)*step);
checkRing(profiles,edited);
assert.deepEqual(trace.indices,saved);
assert.equal(edited.indices[0],saved[0]-1);
assert(edited.indices[N-1]<saved[N-1] && edited.indices[1]<saved[1]);
assert.equal(edited.indices[N/2],saved[N/2]);
checkPreview(edited.ring,profiles);

assert.throws(()=>M.surface({}),/unreduced/);
assert.throws(()=>M.surface({...scan,reduced:true}),/unreduced/);
assert.throws(()=>M.surface({mesh:fixture},p=>p.map(v=>v*.01)),/millimetres/);
assert.throws(()=>M.detect(M.sample(mesh,[20,20,0])),/centre/);
assert.throws(()=>M.detect(profiles.map(row=>row.map(()=>4))),/shoulder/);
const inverted=profiles.map(row=>row.map(z=>z===null?null:-z));
assert.throws(()=>M.detect(inverted),/shoulder/);
const missing=profiles.map(row=>row.slice());
missing[0].fill(null,10);
assert.throws(()=>M.detect(missing),/shoulder/);
assert.throws(()=>M.edit(missing,saved,0,saved[0]*step),/Missing oral surface/);
assert.throws(()=>M.edit(profiles,saved,0,.3),/Missing oral surface/);
assert.throws(()=>M.edit(profiles,saved,0,saved[0]*step+1),/Discontinuous/);
assert.throws(()=>M.crown(trace.ring,profiles,NaN),/height/);
const forms=["incisor","canine","premolar","molar","five"];
const anatomy=forms.map(kind=>M.crown(trace.ring,profiles,1,{kind,angle:.33}));
for(let i=0;i<forms.length;i++){
  assert.ok(Export.encode(anatomy[i]).length>1e6);
  for(let j=0;j<i;j++)assert.ok(anatomy[i].vertices.some((x,k)=>Math.abs(x-anatomy[j].vertices[k])>.1));
  // The internal surface stays fixed when the tooth type changes.
  assert.deepEqual(anatomy[i].vertices.slice(0,N*48*3),anatomy[0].vertices.slice(0,N*48*3));
}
const hole=profiles.map(row=>row.slice());hole[0][9]=null;
assert.throws(()=>M.crown(trace.ring,hole,1),/Incomplete/);
console.log("Synthetic STL import, closed margin, edits, cavity, tooth families and invalid inputs passed. Maximum radial error",Math.max(...errors).toFixed(3),"mm.");
