"use strict";
// All coordinates below are millimetres in the selected scan's occlusal frame.
// The source arch, CBCT registration and stored patient study stay unchanged.
const RestorationStudio=(()=>{
  const shapes=typeof module==="undefined"?RestorationShapes:require("./restoration-shapes.js");
  const design=typeof module==="undefined"?RestorationDesign:require("./restoration-design.js");
  const kinds=["veneer","bridge","rpd"];
  function box(mesh){
    const v=mesh?.vertices,lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
    if(!v?.length||v.length%3)throw Error("Missing STL surface.");
    for(let i=0;i<v.length;i++){
      if(!Number.isFinite(v[i]))throw Error("Invalid STL coordinates.");
      const a=i%3;lo[a]=Math.min(lo[a],v[i]);hi[a]=Math.max(hi[a],v[i]);
    }
    const size=hi.map((x,i)=>x-lo[i]);
    return {center:hi.map((x,i)=>(lo[i]+x)/2),size,span:Math.max(...size)};
  }
  // Generation and STL export use the same transformation, including
  // the CBCT registration. Inverting the camera would lose scan coordinates.
  function workingFrame(axis,convert){
    if(!/^[-+][XYZ]$/.test(axis))throw Error("Choose an STL and its bite direction.");
    const w="XYZ".indexOf(axis[1]),u=w===0?1:0,j=w===2?1:2,sign=axis[0]==="+"?1:-1;
    return xyz=>{
      const p=convert?convert(xyz):xyz;
      return [p[u],p[j],sign*p[w]];
    };
  }
  function orient(scan,axis,convert){
    const v=scan.mesh?.vertices,transform=workingFrame(axis,convert);
    if(!v)throw Error("Choose an STL and its bite direction.");
    const xyz=new Float32Array(v.length);
    for(let i=0;i<v.length;i+=3)xyz.set(transform([v[i],v[i+1],v[i+2]]),i);
    const mesh=Surface.fromTriangles(xyz,scan.mesh.triangles,[218,209,184]),bounds=box(mesh);
    if(bounds.span<3||bounds.span>170)throw Error("Check the scan scale. Use millimetres.");
    return mesh;
  }
  async function unlock(kind,model,password){
    if((kind!=="crown"&&!kinds.includes(kind))||!model)throw Error("Choose the matching .oycrown model.");
    const payload=CrownModel.validate(await CrownUSB.open(model,password));
    if(payload.demo||CrownModel.kindOf(payload)!==kind)
      throw Error("Choose a non-practice lab model of the matching type.");
    return {kind,weights:CrownML.fit(payload.stats)};
  }
  // The starter veneer data is in a frontal projection. Feed the learner
  // the measured tooth wall in that frame instead of a narrow occlusal
  // silhouette. Only inner contact vertices enter the predictor.
  function facialSample(shape,face){
    const {vertices:v,triangles:t}=shape.mesh,vertices=new Float32Array(v.length/2);
    for(let i=0;i<v.length;i+=6){
      const j=i/2;
      vertices[j]=v[i];vertices[j+1]=v[i+2];vertices[j+2]=face*v[i+1]-.06;
    }
    const triangles=[];
    for(let i=0;i<t.length;i+=3){
      if((t[i]|t[i+1]|t[i+2])&1)continue;
      triangles.push(t[i]/2,t[i+1]/2,t[i+2]/2);
    }
    const {center:[cx,cy],size:[width,height]}=box({vertices});
    const sample=CrownGeometry.prepareMesh({vertices,triangles},{cx,cy,width,height},"veneer");
    return {...sample,facialDirection:face};
  }
  // The active scan has already been transformed into the occlusal frame.
  // Predict in that frame exactly once, including for registered study scans.
  function generate(scan,options,lab,practice=false){
    const {kind}=options;
    if(!kinds.includes(kind))throw Error("Unknown design type.");
    if(!practice&&(!lab||lab.kind!==kind||!lab.weights))
      throw Error("Unlock a matching lab model first.");
    const weights=practice?CrownPractice[kind]:lab.weights;
    const shape=shapes.generate(scan,options);
    const {center:[cx,cy],size:[w,h]}=box(shape.mesh),limits=CrownGeometry.limits(kind);
    // Archived lab models keep the same projection as the paired STL trainer.
    const sample=practice&&kind==="veneer"?facialSample(shape,options.face??1):CrownGeometry.prepareMesh(scan,{cx,cy,
      width:Math.max(w,limits.min),height:Math.max(h,limits.min)},kind);
    const result=design.generate(shape,{...sample,...CrownML.predict(weights,sample)});
    return {...result,trainingCases:weights.count,practice};
  }
  return Object.freeze({kinds,orient,workingFrame,facialSample,box,unlock,generate});
})();
if(typeof module!=="undefined")module.exports=RestorationStudio;
