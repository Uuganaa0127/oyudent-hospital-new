"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const Shapes=require("./restoration-shapes"),Studio=require("./restoration-studio");
const Design=require("./restoration-design"),Pair=require("./paired-case");
const ToothLab=require("./tooth"),{dentalGeometry}=require("./dental");
require("./restoration-trainer");

test("the automatic span search refuses a missing strip of oral scan",()=>{
  const mesh=Shapes.fixture(),triangles=[];
  // Keep a small opening that a sparse centreline check could step over.
  for(let i=0;i<mesh.triangles.length;i+=3){
    const tri=mesh.triangles.subarray(i,i+3);
    if([-1,1].some(sign=>tri.every(id=>sign*mesh.vertices[3*id+1]>.1)))triangles.push(...tri);
  }
  for(const kind of ["bridge","rpd"])
    assert.throws(()=>Shapes.suggest({...mesh,triangles},kind),/supported gap/);
  assert.throws(()=>Shapes.denctSite({educational:true,points:new Array(30003)},p=>p,"veneer"),/DenCT/);
});

test("DenCT sites follow both registrations, reject upper palate spans and drive all three learned surfaces",
  {skip:!fs.existsSync(__dirname+"/paired-data.js")},async()=>{
    Object.assign(globalThis,{Surface:require("./surface"),PairedArch:require("./paired-arch"),
      ToothAI:require("./tooth-ai"),dentalGeometry,fflate:require("./vendor/fflate/umd/index.js"),
      // The separate CBCT overlay renderer is independent of the oral scan.
      AnatomyAI:{assemble:async()=>({})}});
    require("./paired-data.js");
    const {scan,upper,lower}=await Pair.prepare(OyudentExample,()=>true,()=>{});
    const grid=dentalGeometry(scan,[0,1,2],[1,1,1]);
    const plane=ToothLab.frame(scan,grid,grid.detect(-950+(1550+950)*.75).bite);
    const initial={};
    for(const supplied of [false,true]){
      const arches=supplied?{upper:Pair.decodeArch(OyudentExample,"upper",true),
        lower:Pair.decodeArch(OyudentExample,"lower",true)}:{upper,lower};
      assert(Pair.installed(scan,arches));
      for(const side of ["upper","lower"]){
        const arch=arches[side],convert=p=>plane.local(arch.registration(p));
        const input=arch.mesh.vertices.slice();
        const mesh=Studio.orient(arch,side==="upper"?"-Z":"+Z",convert);
        for(const kind of ["veneer","bridge","rpd"]){
          const single=kind==="veneer",id=side+"-"+kind;
          if(!single&&side==="upper"){
            assert.throws(()=>Shapes.suggest(mesh,kind),/supported gap/);
            assert.throws(()=>Shapes.denctSite(arch,convert,kind),/lower arch/);
            continue;
          }
          if(!single)assert.equal(Shapes.suggest(mesh,kind).length,2);
          const site=Shapes.denctSite(arch,convert,kind);
          if(supplied)assert.notDeepEqual(site.points,initial[id],"Fixed coordinates survived an alignment switch");
          else initial[id]=site.points;
          assert.equal(site.face,-1);
          assert.equal(site.units,single?1:kind==="bridge"?4:2);
          const draft=Shapes.generate(mesh,{kind,...site,thickness:single?.6:1});
          if(!single)assert(draft.metrics.coverage>.9);
          const {center:[cx,cy],size:[width,height]}=Studio.box(draft.mesh);
          const crop=CrownGeometry.prepareMesh(mesh,{cx,cy,width,height},kind);
          const learned=CrownML.predict(CrownPractice[kind],crop);
          const result=Design.generate(draft,{...crop,...learned});
          assert(result.ai.changed>0,id);
          assert(result.mesh.vertices.every(Number.isFinite),id);
        }
        assert.deepEqual(arch.mesh.vertices,input);
      }
    }
  });
