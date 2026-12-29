"use strict";
const assert=require("node:assert/strict"),test=require("node:test"),fs=require("node:fs");
const Shapes=require("./restoration-shapes"),Studio=require("./restoration-studio");
const Export=require("./restoration-export"),Pair=require("./paired-case");
const ToothLab=require("./tooth"),{dentalGeometry}=require("./dental");
require("./restoration-trainer");

const kind="veneer",sample=Shapes.fixture();
function checkOutline(draft,face){
  const {mesh:{vertices:p},anatomy:{u,v,weight}}=draft;
  const n=u.indexOf(1)+1,last=u.length-n,mid=last/2,center=(n-1)/2;
  assert(n>1&&Number.isInteger(mid)&&Number.isInteger(center));
  for(const field of [u,v,weight])assert.equal(field.length,p.length/6);
  const span=i=>p[6*(i+n-1)]-p[6*i];
  assert(span(0)<.75*span(mid),"The neck should be narrower than the middle");
  assert(p[6*center+2]<p[2],"Cervical scallop");
  assert(p[6*(last+center)+2]>p[6*last+2],"Rounded incisal corner");
  assert(weight[mid+center]>.9);
  assert.equal(v[0],-1);assert.equal(v[last],1);
  for(let k=0;k<u.length;k++){
    assert(Math.abs(u[k])<=1&&Math.abs(v[k])<=1&&weight[k]>=0&&weight[k]<=1);
    if(Math.abs(u[k])===1||Math.abs(v[k])===1)assert.equal(weight[k],0);
    const i=k*6;
    assert.equal(p[i],p[i+3]);assert.equal(p[i+2],p[i+5]);
    assert(face*(p[i+4]-p[i+1])>0);
  }
  // Check the two triangles of every cell in facial space. Consistent
  // positive area prevents local folding, even on the tilted fixture.
  const area=(i,j,k)=>(p[j]-p[i])*(p[k+2]-p[i+2])-(p[k]-p[i])*(p[j+2]-p[i+2]);
  for(let k=n;k<u.length;k++)if(k%n){
    const d=6*k,c=d-6,b=d-6*n,a=b-6;
    assert(area(a,b,d)>0&&area(a,d,c)>0);
  }
}

test("veneer outline and axis follow changes to the measured tooth",()=>{
  const options={kind,points:[[.3,18]],thickness:.6};
  const base=Shapes.generate(sample,options);
  const larger={...sample,vertices:sample.vertices.map((x,i)=>x*[1.2,1,1.1][i%3])};
  const tilted={...sample,vertices:sample.vertices.map((x,i)=>i%3===0?x+.14*sample.vertices[i+2]:x)};
  const wide=Shapes.generate(larger,options),slope=Shapes.generate(tilted,options);
  assert(wide.metrics.span>base.metrics.span*1.15);
  assert(wide.metrics.height>base.metrics.height*1.08);
  assert(Math.abs(slope.metrics.tilt+Math.atan(.14))<.03);
  for(const draft of [base,wide,slope])checkOutline(draft,1);
  checkOutline(Shapes.generate(sample,{...options,face:-1}),-1);
});

test("veneer rejects the interdental valley, soft tissue and missing sites",()=>{
  for(const point of [[3,17],[0,23],[0,12],[24,-2],[90,90]])
    assert.throws(()=>Shapes.generate(sample,{kind,points:[point]}),/visible/);
});

test("upper and lower DenCT learned veneers preserve the contact face and export in native scan coordinates",
  {skip:!fs.existsSync(__dirname+"/paired-data.js")},async()=>{
    Object.assign(globalThis,{Surface:require("./surface"),PairedArch:require("./paired-arch"),
      ToothAI:require("./tooth-ai"),dentalGeometry,fflate:require("./vendor/fflate/umd/index.js"),
      AnatomyAI:{assemble:async()=>({})}});
    require("./paired-data");
    const {scan,upper,lower}=await Pair.prepare(OyudentExample,()=>true,()=>{});
    const grid=dentalGeometry(scan,[0,1,2],[1,1,1]);
    const plane=ToothLab.frame(scan,grid,grid.detect(-950+(1550+950)*.75).bite);
    for(const side of ["upper","lower"])for(const supplied of [false,true]){
      const arch=supplied?Pair.decodeArch(OyudentExample,side,true):{upper,lower}[side];
      const convert=p=>plane.local(arch.registration(p));
      const working=Studio.workingFrame(side==="upper"?"-Z":"+Z",convert);
      const mesh=Studio.orient(arch,side==="upper"?"-Z":"+Z",convert);
      const options={kind,...Shapes.denctSite(arch,convert,kind),thickness:.6};
      const draft=Shapes.generate(mesh,options);
      checkOutline(draft,options.face);
      assert(draft.metrics.height>6.5&&draft.metrics.span>4);
      const result=Studio.generate(mesh,options,null,true);
      assert(result.ai.changed>0);
      const {vertices:p,triangles:t}=result.mesh,original=draft.mesh.vertices;
      for(let i=0;i<p.length;i++)if(i%6!==4)assert.equal(p[i],original[i]);
      // Sparse predictions previously introduced an abrupt transverse
      // groove. Check learned displacement separately from scan curvature.
      const stride=6*(draft.anatomy.u.indexOf(1)+1);
      for(let i=4;i+stride<p.length;i+=6){
        const jump=(p[i]-original[i])-(p[i+stride]-original[i+stride]);
        assert(Math.abs(jump)<.06,"Abrupt change in modeled facial relief");
      }
      const bytes=Export.encode(result.mesh,Export.inverse(working));
      assert.equal(bytes.length,84+50*t.length/3);
      const stl=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
      assert.equal(stl.getUint32(80,true),t.length/3);
      const first=working([96,100,104].map(at=>stl.getFloat32(at,true)));
      for(let j=0;j<3;j++)assert(Math.abs(first[j]-p[t[0]*3+j])<1e-5);
    }
  });
