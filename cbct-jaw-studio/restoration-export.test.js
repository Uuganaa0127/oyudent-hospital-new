"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const Export=require("./restoration-export"),Shapes=require("./restoration-shapes"),Studio=require("./restoration-studio");
const Oral=require("./oral"),Pair=require("./paired-case"),ToothLab=require("./tooth"),Margin=require("./margin");
require("./restoration-trainer");

const tetra={
  vertices:[0,0,0,1,0,0,0,1,0,0,0,1],
  triangles:[0,2,1,0,1,3,0,3,2,1,2,3]
};
const near=(a,b,tolerance=1e-5)=>assert.ok(Math.abs(a-b)<tolerance,a+" vs "+b);

// Independently inspect the serialized STL, including normals after a
// reflection. A floating point round trip can lose features or collapse
// edges that were present in the in-memory design.
function inspect(bytes,mesh,fromNative=p=>p){
  assert.ok(bytes instanceof Uint8Array);
  assert.match(new TextDecoder().decode(bytes.subarray(0,80)),/RESEARCH ONLY.*SCAN mm/);
  const view=new DataView(bytes.buffer),n=view.getUint32(80,true);
  assert.equal(bytes.length,84+50*n);
  assert.equal(n,mesh.triangles.length/3);
  const p=o=>[0,4,8].map(k=>view.getFloat32(o+k,true));
  let sixVolume=0,maxError=0;
  const indices=new Map(),verts=mesh.vertices,tri=mesh.triangles;
  for(let f=0,i=84;f<n;f++,i+=50){
    assert.equal(view.getUint16(i+48,true),0);
    const normal=p(i),a=p(i+12),b=p(i+24),c=p(i+36);
    const [x,y,z]=b.map((q,j)=>q-a[j]),[u,v,w]=c.map((q,j)=>q-a[j]);
    const cross=[y*w-z*v,z*u-x*w,x*v-y*u],length=Math.hypot(...cross);
    assert.ok(length>0);
    for(let j=0;j<3;j++){
      near(cross[j]/length,normal[j],1e-6);
      sixVolume+=cross[j]*a[j];
    }
    const ids=[];
    for(const point of [a,b,c]){
      const key=point.join(",");
      let id=indices.get(key);
      if(id===undefined){
        const xyz=fromNative(point);
        let best=Infinity;
        for(const vertex of [tri[3*f],tri[3*f+1],tri[3*f+2]]){
          const d=Math.hypot(...xyz.map((q,k)=>q-verts[vertex*3+k]));
          if(d<best){best=d;id=vertex;}
        }
        maxError=Math.max(best,maxError);
        indices.set(key,id);
      }
      ids.push(id);
    }
    assert.ok(ids.includes(tri[3*f])&&ids.includes(tri[3*f+1])&&ids.includes(tri[3*f+2]));
  }
  assert.ok(sixVolume>0,"Inverted solid");
  assert.ok(maxError<1e-4,"Coordinate error "+maxError);
  assert.equal(indices.size,verts.length/3);
  return sixVolume/6;
}

test("binary STL preserves native scan coordinates for all three generated proposal types",()=>{
  const scan=Shapes.fixture(),before=scan.vertices.slice();
  const fromNative=([x,y,z])=>[z-10,y+5,x+17];
  for(const kind of ["veneer","bridge","rpd"]){
    const {mesh}=Studio.generate(scan,{kind,thickness:kind==="veneer"?.6:1},null,true);
    const v=mesh.vertices.slice(),t=mesh.triangles.slice();
    const bytes=Export.encode(mesh,Export.inverse(fromNative));
    inspect(bytes,mesh,fromNative);
    assert.deepEqual(mesh.vertices,v);assert.deepEqual(mesh.triangles,t);
    const restored=Oral.read(bytes.buffer,"stl",true);
    assert.ok(restored.mesh);
    assert.equal(restored.mesh.triangles.length,t.length);
  }
  assert.deepEqual(scan.vertices,before);
});

test("affine registration, reversed input winding, reflections and offsets retain outward normals",()=>{
  const reversed={...tetra,triangles:tetra.triangles.slice().reverse()};
  for(const mesh of [tetra,reversed]){
    near(inspect(Export.encode(mesh),mesh),1/6);
    const affine=([x,y,z])=>[.5*x-y+2,3*x+z-7,y+z+10];
    const inv=Export.inverse(affine);
    const p=affine([9.1,50.3,27.1]);
    inv(p).forEach((q,j)=>near(q,[9.1,50.3,27.1][j]));
    inspect(Export.encode(mesh,inv),mesh,affine);
    near(inspect(Export.encode(mesh,([x,y,z])=>[10000-x,y,z]),mesh,([x,y,z])=>[10000-x,y,z]),1/6);
  }
  assert.throws(()=>Export.inverse(([x,y])=>[x,y,x+y]),/invert/);
  assert.throws(()=>Export.inverse(()=>[1,NaN,0]),/transform/);
});

test("all six bite directions and nonzero registration return the design to scan space",()=>{
  const convert=([x,y,z])=>[.8*x-.6*y+23,.6*x+.8*y-11,z+1];
  for(const axis of ["+X","-X","+Y","-Y","+Z","-Z"]){
    const frame=Studio.workingFrame(axis,convert);
    const design={...tetra,vertices:[]};
    for(let i=0;i<tetra.vertices.length;i+=3)
      design.vertices.push(...frame(tetra.vertices.slice(i,i+3)));
    near(inspect(Export.encode(design,Export.inverse(frame)),tetra),1/6);
  }
});

test("incomplete, non-manifold, inconsistent and degenerate solids are rejected",()=>{
  const {vertices,triangles}=tetra;
  const bad=t=>Export.encode({vertices,triangles:t});
  assert.throws(()=>bad(triangles.slice(3)),/Open/);
  assert.throws(()=>bad([0,1,2,...triangles.slice(3)]),/orientation/);
  assert.throws(()=>bad([...triangles,0,2,1]),/Non-manifold/);
  for(const i of [5,-1,NaN,Infinity,.5])assert.throws(()=>bad([i,2,1,...triangles.slice(3)]),/index/);
  const opposite=vertices.slice(3).map(x=>-x);
  assert.throws(()=>Export.encode({vertices:[...vertices,...opposite],
    triangles:[...triangles,...triangles.map(i=>i?i+3:0)]}),/Non-manifold.*vertex/);
  assert.throws(()=>Export.encode({vertices:[...vertices,...vertices.map(x=>x+2)],
    triangles:[...triangles,...triangles.map(i=>i+4)]}),/Disconnected/);
  assert.throws(()=>Export.encode(tetra,()=>[0,NaN,0]),/coordinates/);
  assert.throws(()=>Export.encode(tetra,([x,y,z])=>[1e10+x,y,z]),/Coincident/);
  assert.throws(()=>Export.encode({...tetra,vertices:[...vertices.slice(0,9),2,0,0]}),/Degenerate/);
  assert.throws(()=>Export.encode({...tetra,vertices:[...vertices.slice(0,9),1,1,0]}),/volume/);
});

test("closed surfaces reject piercing, folded or touching faces but allow normal shared edges and thin gaps",()=>{
  // Move one corner of a triangulated cube. Connectivity, winding and
  // watertightness alone cannot distinguish these surfaces.
  const solid=p=>({
    vertices:[0,0,0,1,0,0,1,1,0,0,1,0,0,0,1,1,0,1,...p,0,1,1],
    triangles:[0,2,1,0,3,2,4,5,6,4,6,7,0,1,5,0,5,4,1,2,6,1,6,5,2,3,7,2,7,6,3,0,4,3,4,7]
  });
  near(inspect(Export.encode(solid([1,1,1])),solid([1,1,1])),1);
  assert.doesNotThrow(()=>Export.encode(solid([.65,.3,.0001])));
  for(const [p,condition] of [
    [[.65,.3,-.4],"opposite wall piercing the base"],
    [[.65,.3,0],"corner touching the base"],
    [[.2,-.2,1],"coplanar fold at a shared edge"],
    [[1,-.1,.7],"neighboring faces cross away from their shared vertex"]
  ])assert.throws(()=>Export.encode(solid(p)),/Self-intersection/,condition);
});

test("browser download uses a generic name and releases the local URL even on click errors",async()=>{
  const captures=[],urls=new Set(),timers=[];
  let attached=false,fail=false;
  const link={click(){
    assert.ok(attached);
    if(fail)throw Error("cancelled");
    captures.push({name:this.download,blob:this.href});
  },remove(){attached=false}};
  const context={Blob,TextEncoder,
    setTimeout:callback=>timers.push(callback),
    URL:{createObjectURL:b=>{urls.add(b);return b},revokeObjectURL:b=>urls.delete(b)},
    document:{createElement:tag=>{assert.equal(tag,"a");return link},body:{append:a=>{assert.equal(a,link);attached=true}}}
  };
  const api=vm.runInNewContext(fs.readFileSync(require.resolve("./restoration-export"),"utf8")+"\nRestorationExport",context);
  for(const kind of ["veneer","bridge","crown","rpd"]){
    api.download({...tetra,name:"sensitive-name.stl"},undefined,kind);
    assert.equal(attached,false);
    const {name,blob}=captures.at(-1);
    assert.equal(name,"Oyudent-"+kind+"-research-only.stl");
    assert.equal(blob.type,"model/stl");
    inspect(new Uint8Array(await blob.arrayBuffer()),tetra);
  }
  assert.throws(()=>api.download(tetra,undefined,"sensitive-name"),/Unknown/);
  fail=true;
  assert.throws(()=>api.download(tetra,undefined,"bridge"),/cancelled/);
  assert.equal(attached,false);
  assert.equal(urls.size,5);timers.forEach(fn=>fn());assert.equal(urls.size,0);
});

test("DenCT designs round trip from registered space to their original upper and lower oral scans",
  {skip:!fs.existsSync(__dirname+"/paired-data.js")},async()=>{
    Object.assign(globalThis,{Surface:require("./surface"),PairedArch:require("./paired-arch"),
      ToothAI:require("./tooth-ai"),dentalGeometry:require("./dental").dentalGeometry,
      fflate:require("./vendor/fflate/umd/index.js"),AnatomyAI:{assemble:async()=>({})}});
    require("./paired-data");
    const pair=await Pair.prepare(OyudentExample,()=>true,()=>{}),{scan}=pair;
    assert.ok(Pair.installed(scan,pair));
    const plane=ToothLab.frame(scan,dentalGeometry(scan,[0,1,2],[1,1,1]),48.375);
    // Crown meshes have an additional site-local XY origin. Verify that
    // the exported shape is on the source arch, not centred on (0,0).
    for(const side of ["upper","lower"]){
      const arch=pair[side],upper=side==="upper";
      const fromNative=p=>{
        const [x,y,z]=plane.local(arch.registration(p));
        return upper?[x,-y,-z]:[x,y,z];
      };
      const surface=Margin.surface(arch,fromNative);
      const [site]=Margin.copySites(arch,surface.mesh,upper);
      const crown=Margin.copyMesh(Margin.anatomicalCopy(surface.mesh,site,CrownPractice.crown),1);
      const toNative=Export.inverse(fromNative),[cx,cy]=site.center;
      const stl=Export.encode(crown,([x,y,z])=>toNative([x+cx,y+cy,z]));
      inspect(stl,crown,p=>{const [x,y,z]=fromNative(p);return [x-cx,y-cy,z]});
    }
    for(const [kind,side] of [["veneer","upper"],["veneer","lower"],["bridge","lower"],["rpd","lower"]]){
      const arch=pair[side],upper=side==="upper";
      const convert=p=>plane.local(arch.registration(p));
      const fromNative=Studio.workingFrame(upper?"-Z":"+Z",convert);
      const input=Studio.orient(arch,upper?"-Z":"+Z",convert);
      const options={kind,...Shapes.denctSite(arch,convert,kind),thickness:kind==="veneer"?.6:1};
      const {mesh}=Studio.generate(input,options,null,true);
      inspect(Export.encode(mesh,Export.inverse(fromNative)),mesh,fromNative);
    }
  });
