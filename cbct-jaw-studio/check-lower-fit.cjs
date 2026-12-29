"use strict";
// node check-lower-fit.cjs [path-to-exported.stl]
// With no path, make and re-read a default lower guard entirely in memory.
// QA for the lower DenCT example. All measurements are in the PLY frame.
// Compare against every input scan triangle. This checks digital clearance
// at one placement only. It does not test retention, strength or occlusion.
const fs=require("node:fs");
const Guard=require("./guard");
const Oral=require("./oral");

function data(){
  global.fflate=require("./vendor/fflate/umd/index");
  global.PairedArch=require("./paired-arch");
  global.Surface=require("./surface");
  require("./paired-data");
  return require("./paired-case").decodeArch(global.OyudentExample,"lower");
}

function xyz(mesh){
  const {vertices,triangles}=mesh;
  const pts=Array.from({length:vertices.length/3},(_,i)=>[vertices[3*i],vertices[3*i+1],vertices[3*i+2]]);
  return Array.from({length:triangles.length/3},(_,i)=>{
    const a=pts[triangles[3*i]],b=pts[triangles[3*i+1]],c=pts[triangles[3*i+2]];
    const area=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
    return {i,xyz:[a,b,c],area,
      lo:a.map((v,k)=>Math.min(v,b[k],c[k])),hi:a.map((v,k)=>Math.max(v,b[k],c[k]))};
  });
}

function index(scan){
  const bins=new Map();
  function cells(t,pad,fn){
    for(let x=Math.floor(t.lo[0]-pad);x<=t.hi[0]+pad;x++)
      for(let y=Math.floor(t.lo[1]-pad);y<=t.hi[1]+pad;y++)fn(x*10000+y);
  }
  for(const t of scan)cells(t,0,key=>{
    if(!bins.has(key))bins.set(key,[]);
    bins.get(key).push(t);
  });
  const visited=new Uint32Array(scan.length);
  let pass=0;
  return (a,pad,fn)=>{
    pass++;
    cells(a,pad,key=>{
      const list=bins.get(key);
      if(!list)return;
      for(const b of list){
        if(visited[b.i]===pass)continue;
        visited[b.i]=pass;
        if(a.lo[0]-pad>b.hi[0] || a.hi[0]+pad<b.lo[0] || a.lo[1]-pad>b.hi[1] || a.hi[1]+pad<b.lo[1])continue;
        fn(b);
      }
    });
  };
}

// The lower cavity faces downward. Clip the scan facet against the three
// vertical half-planes of each cavity facet. The height difference is affine
// on each common patch, so its minimum occurs at a clipped polygon vertex.
function vertical(cavity,search){
  let pairs=0,penetrations=0,min=Infinity,worst;
  const touched=new Set(),all=[];
  for(const facet of cavity){
    const [a,b,c]=facet.xyz;
    const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2];
    const vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
    const sx=(uz*vy-uy*vz)/facet.area,sy=(ux*vz-uz*vx)/facet.area;
    let low=Infinity;
    search(facet,0,scan=>{
      let polygon=scan.xyz;
      for(let k=0;k<3;k++){
        const u=facet.xyz[k],v=facet.xyz[(k+1)%3],next=[];
        const f=p=>(p[0]-u[0])*(v[1]-u[1])-(p[1]-u[1])*(v[0]-u[0]);
        let p=polygon.at(-1),fp=f(p);
        for(const q of polygon){
          const fq=f(q);
          if((fq<0)!==(fp<0)){
            const t=fp/(fp-fq);
            next.push([p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1]),p[2]+t*(q[2]-p[2])]);
          }
          if(fq>=0)next.push(q);
          p=q;fp=fq;
        }
        if(!next.length)return;
        polygon=next;
      }
      pairs++;
      let gap=Infinity;
      for(const p of polygon){
        const dz=a[2]+sx*(p[0]-a[0])+sy*(p[1]-a[1])-p[2];
        if(dz<min){min=dz;worst=p;}
        if(dz<gap)gap=dz;
      }
      if(gap<low)low=gap;
      if(gap<0){penetrations++;touched.add(scan.i);}
    });
    if(low<Infinity)all.push(low);
  }
  return {pairs,cavityFacets:cavity.length,covered:all.length,negativePairs:penetrations,scanFacetsAbove:touched.size,
    cavityFacetsBelow:all.filter(v=>v<0).length,min,worst,percentiles:summary(all)};
}
// Percentiles of minimum projected gaps per overlapping cavity facet, in mm.
// Facets are not area-weighted and neither data set records a bite.
function summary(values){
  values.sort((a,b)=>a-b);
  return Object.fromEntries([0,.01,.05,.5,.95,.99,1].map(p=>[p,values[Math.floor(p*(values.length-1))]]));
}

// For separated triangles the shortest segment joins vertex to face or
// edge to edge. Check edge/face crossings explicitly before using distances.
function pointPlane(t,p){
  const {xyz:[a],normal:n}=t;
  return (p[0]-a[0])*n[0]+(p[1]-a[1])*n[1]+(p[2]-a[2])*n[2];
}

function inside(t,p){
  for(const edge of t.edges){
    const {a,side}=edge;
    if((p[0]-a[0])*side[0]+(p[1]-a[1])*side[1]+(p[2]-a[2])*side[2] < -1e-12)return false;
  }
  return true;
}

function faceTests(a,b,dist2){
  let u=pointPlane(b,a.xyz[0]);
  for(const edge of a.edges){
    const v=pointPlane(b,edge.b);
    if(u*v<0){
      const t=u/(u-v);
      if(inside(b,[edge.a[0]+t*edge.d[0],edge.a[1]+t*edge.d[1],edge.a[2]+t*edge.d[2]]))return 0;
    }
    if(u*u<dist2 && inside(b,edge.a))dist2=u*u;
    u=v;
  }
  return dist2;
}

function edges2(p,q){
  const {a:x,d:u,length2:a}=p,{a:y,d:v,length2:b}=q;
  const rx=x[0]-y[0],ry=x[1]-y[1],rz=x[2]-y[2];
  const c=u[0]*v[0]+u[1]*v[1]+u[2]*v[2];
  const f=u[0]*rx+u[1]*ry+u[2]*rz,g=v[0]*rx+v[1]*ry+v[2]*rz;
  const det=a*b-c*c;
  let s=det>1e-15*a*b ? Math.min(1,Math.max(0,(c*g-b*f)/det)):0;
  let t=(s*c+g)/b;
  if(t<0 || t>1){
    t=t<0?0:1;
    s=Math.min(1,Math.max(0,(t*c-f)/a));
  }
  const dx=rx+s*u[0]-t*v[0],dy=ry+s*u[1]-t*v[1],dz=rz+s*u[2]-t*v[2];
  return dx*dx+dy*dy+dz*dz;
}

function geometry(t){
  if(t.edges)return;
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  t.edges=t.xyz.map((a,i)=>{
    const b=t.xyz[(i+1)%3],d=b.map((x,k)=>x-a[k]);
    return {a,b,d,length2:d[0]*d[0]+d[1]*d[1]+d[2]*d[2]};
  });
  const n=cross(t.edges[0].d,t.edges[1].d),len=Math.hypot(...n);
  if(!len)throw Error("Degenerate triangle");
  t.normal=n.map(v=>v/len);
  for(const e of t.edges)e.side=cross(t.normal,e.d);
}

function separation(guard,search,limit){
  let min2=limit*limit,intersections=0,belowRelief=0,nearest;
  for(const a of guard){
    let dist2=limit*limit;
    search(a,limit,b=>{
      if(a.lo[2]-limit>b.hi[2] || a.hi[2]+limit<b.lo[2])return;
      geometry(a);geometry(b);
      let d2=faceTests(a,b,limit*limit);
      if(d2)d2=faceTests(b,a,d2);
      if(d2){
        for(const p of a.edges)for(const q of b.edges)d2=Math.min(d2,edges2(p,q));
      }
      if(d2<1e-18)intersections++;
      if(d2<dist2)dist2=d2;
      if(d2<min2){min2=d2;nearest={guard:a.i,scan:b.i,scanPoint:b.xyz[0]};}
    });
    if(dist2<.4**2-1e-9)belowRelief++;
  }
  return {intersectingPairs:intersections,guardFacetsBelow04mm:belowRelief,
    minimum:nearest?Math.sqrt(min2):null,searchLimit:limit,nearest};
}

// Count connections through shared edges on the actual welded STL, so
// disconnected parts that merely touch at a vertex are not counted as one.
function components({vertices,triangles:t}){
  const n=vertices.length/3,edges=new Map();
  const parent=Uint32Array.from({length:t.length/3},(_,i)=>i);
  function root(i){
    while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}
    return i;
  }
  let count=parent.length;
  for(let i=0;i<t.length;i+=3)for(let k=0;k<3;k++){
    const a=t[i+k],b=t[i+(k+1)%3],key=Math.min(a,b)*n+Math.max(a,b);
    if(!edges.has(key)){edges.set(key,i/3);continue;}
    const first=root(edges.get(key)),second=root(i/3);
    if(first!==second){parent[second]=first;count--;}
  }
  return count;
}

function audit(input){
  const arch=data(),{raw}=require("./splint").teachingArch(arch,"lower");
  const model=Guard.create(raw,-1,4,1.6,.4,1,true);
  const generated=Buffer.from(Guard.exampleStl(model,"lower"));
  const bytes=input?fs.readFileSync(input):generated;
  const file=Oral.read(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),"stl",true);
  if(!file.mesh||file.reduced)throw Error("Expected full-resolution binary STL");
  const scan=xyz(arch.mesh),guard=xyz(file.mesh),search=index(scan);
  const cavity=guard.filter(f=>f.area<0);
  const result={matchesDefault:bytes.equals(generated),closedVolume:Guard.check(file.mesh),
    components:components(file.mesh),triangles:guard.length,
    scanTriangles:scan.length,vertical:vertical(cavity,search),distance3D:separation(guard,search,.65)};
  return result;
}
if(require.main===module){
  const report=audit(process.argv[2]);
  console.log(JSON.stringify(report,null,2));
  if(report.components!==1 || !report.vertical.covered || report.vertical.min<=0 ||
    report.distance3D.intersectingPairs || report.distance3D.guardFacetsBelow04mm ||
    !report.matchesDefault)process.exitCode=1;
}
module.exports={audit};
