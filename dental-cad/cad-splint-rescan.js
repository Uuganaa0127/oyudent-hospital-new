"use strict";
// Compare a fabricated splint rescan with the current CAD geometry. Input
// must already be registered to the original scan, in native millimetres.
// Never auto-fit a rescan to the CAD: that would change the reference frame
// and could absorb a real manufacturing discrepancy.
const CadSplintRescan=(()=>{
  const node=typeof module!=="undefined";
  const A=node?require("./cad-analysis"):CadAnalysis,P=node?require("./cad-project"):CadProject;
  const R=node?require("./cad-repair"):CadRepair;
  const check=(ok,text)=>{if(!ok)throw Error(text)};
  const limit=500000;
  const scope="Unsigned vertex-to-triangle distances in mm. Sampling follows mesh density. "+
    "Partial surfaces, registration error and scanner noise can change the results. "+
    "The comparison cannot identify excess versus missing material or verify seating and retention.";

  // Validate before orientation, which converts indices to Uint32. Limit
  // the size of each triangle tree in addition to its internal work budget.
  function validate(mesh){
    const v=mesh?.vertices,t=mesh?.triangles,n=v?.length/3,m=t?.length/3;
    check(Number.isInteger(n)&&n>=3&&Number.isInteger(m)&&m>=1,"Use a triangulated splint surface for comparison.");
    check(n<=limit&&m<=limit,"Use a splint rescan with at most 500,000 vertices and 500,000 triangles.");
    for(let i=0;i<v.length;i++)check(Number.isFinite(v[i])&&Math.abs(v[i])<=1e5,"Invalid splint coordinate. Check scan units.");
    const used=new Uint8Array(n);
    for(let i=0;i<t.length;i++){
      const id=t[i];
      check(Number.isInteger(id)&&id>=0&&id<n,"Invalid splint triangle index.");
      used[id]=1;
    }
    return used;
  }
  function bounds({vertices:v},used){
    const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
    for(let i=0;i<used.length;i++)if(used[i])for(let k=0;k<3;k++){
      const x=v[3*i+k];
      lo[k]=Math.min(lo[k],x);hi[k]=Math.max(hi[k],x);
    }
    return {lo,hi,span:Math.max(...hi.map((x,i)=>x-lo[i]))};
  }
  function measure({vertices:v},used,target){
    const near=A.surfaceIndex(target,()=>true);
    const values=new Float32Array(used.length).fill(NaN);
    // No search radius: throwing away large distances biases the RMS down.
    for(let i=0;i<used.length;i++)if(used[i]){
      values[i]=near(v[i*3],v[i*3+1],v[i*3+2],Infinity);
      check(Number.isFinite(values[i]),"Cannot measure this surface. Check the scan for collapsed triangles.");
    }
    return values;
  }
  function stats(values,tolerance,include=()=>true){
    const sort=new Float32Array(values.length);
    const cutoff=Math.fround(tolerance);
    let total=0,count=0,sum=0,above=0;
    for(let i=0;i<values.length;i++)if(include(i)){
      total++;
      const d=values[i];
      if(!Number.isFinite(d))continue;
      sort[count++]=d;sum+=d*d;
      if(d>cutoff)above++;
    }
    // Nearest-rank empirical 95th percentile among measured vertices.
    const ordered=sort.subarray(0,count).sort();
    return {count,total,coverage:total?count/total:0,min:count?ordered[0]:null,max:count?ordered[count-1]:null,
      rms:count?Math.sqrt(sum/count):null,p95:count?ordered[Math.ceil(count*.95)-1]:null,
      above,fraction:count?above/count:null};
  }

  function compare(p,raw,tolerance=.1){
    const r=p?.result;
    check(r?.kind==="splint"&&r.mesh&&r.edge,"Build a splint before comparing a rescan.");
    check(P.axes.includes(p.axis)&&Array.isArray(p.tilt)&&p.tilt.length===2&&
      [p.tilt[0],p.tilt[1]].every(a=>Number.isFinite(a)&&Math.abs(a)<=70),"Check the insertion axis and tilt.");
    check(Number.isFinite(tolerance)&&tolerance>=.01&&tolerance<=5,"Set a comparison tolerance from 0.01 to 5 mm.");
    const cad=r.mesh,edge=r.edge,designUsed=validate(cad),scanUsed=validate(raw);
    check(designUsed.length===2*edge.length&&designUsed.every(Boolean),"Incomplete paired CAD surface.");
    for(let i=0;i<edge.length;i++){
      const k=6*i,v=cad.vertices;
      check((edge[i]===0||edge[i]===1)&&v[k]===v[k+3]&&v[k+1]===v[k+4]&&v[k+2]<v[k+5],
        "Invalid paired CAD surface.");
    }
    const scan=P.work({vertices:raw.vertices,triangles:raw.triangles},p.axis,p.tilt);
    const topology=R.inspect(scan,{maxHole:0});
    check(!topology.degenerateFaces,"Rescan contains collapsed triangles. Clean the scan and retry.");
    const a=bounds(cad,designUsed),b=bounds(scan,scanUsed);
    // Gross input errors only. Overlapping bounding boxes cannot establish
    // registration, and a partial scan can overlap the design perfectly.
    check(a.span>0&&b.span>=a.span/4&&b.span<=4*a.span,
      "Check the rescan scale and completeness. Use the entire splint in millimetres.");
    check(a.lo.every((x,i)=>x<=b.hi[i]&&a.hi[i]>=b.lo[i]),
      "The rescan and CAD bounds do not overlap. Align the splint in the original scan coordinates.");

    const values=measure(cad,designUsed,scan);
    const forward=stats(values,tolerance),reverse=stats(measure(scan,scanUsed,cad),tolerance);
    const inner=stats(values,tolerance,i=>!edge[i>>1]&&!(i&1));
    const outer=stats(values,tolerance,i=>!edge[i>>1]&&(i&1));
    const rim=stats(values,tolerance,i=>edge[i>>1]);
    const warnings=[];
    if(topology.boundaryEdges)warnings.push("The rescan has open edges. Missing surfaces can inflate CAD-to-scan distances.");
    if(topology.components>1||topology.nonManifoldEdges||topology.duplicateFaces||topology.limited)
      warnings.push("Inspect disconnected, overlapping or non-manifold scan surfaces before interpreting deviations.");
    if(topology.duplicateVertices)warnings.push("Repeated rescan vertices can bias scan-to-CAD statistics.");
    if(reverse.count<reverse.total)warnings.push("Unreferenced rescan vertices were excluded.");
    if(forward.fraction>.5||reverse.fraction>.5)
      warnings.push("Over half the samples in at least one direction exceed tolerance. Check registration, units and scan completeness.");
    const summary={units:"mm",tolerance,forward,reverse,inner,outer,rim,warnings,scope,
      method:"CAD to rescan (forward) and rescan to CAD (reverse), prealigned in native coordinates. "+
        "Coverage is the fraction of vertices sampled. P95 is the nearest-rank percentile. "+
        "Inner and outer exclude the rim. Rim includes both edge rows."};
    const {count,coverage,min,max}=forward;
    const k=3*values.indexOf(max),v=cad.vertices;
    return {mode:"rescan",values,count,coverage,min,max,witness:[v[k],v[k+1],v[k+2]],tolerance,summary};
  }

  // Read the closest CAD vertex in 3D, including the fitting side and rim.
  function sample(result,map,point){
    const v=result?.mesh?.vertices;
    if(!v||map?.mode!=="rescan"||map.values?.length!==v.length/3||
      point?.length!==3||!point.every(Number.isFinite))return NaN;
    let best=Infinity,value=NaN;
    for(let k=0;k<v.length;k+=3){
      const d=(v[k]-point[0])**2+(v[k+1]-point[1])**2+(v[k+2]-point[2])**2;
      if(d<best){best=d;value=map.values[k/3]}
    }
    return value;
  }
  return Object.freeze({compare,sample});
})();
if(typeof module!=="undefined")module.exports=CadSplintRescan;
