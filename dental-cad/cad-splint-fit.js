"use strict";
// Unsigned distance from each fitting vertex to the nearest working-scan
// triangle. This is distinct from the axial offset and from scan coverage.
const CadSplintFit=(()=>{
  const node=typeof module!=="undefined";
  const A=node?require("./cad-analysis"):CadAnalysis;
  const O=node?require("./cad-outline"):CadOutline;
  const G=node?require("./cad-splint"):CadSplint;
  const threshold=.5,reach=3.5,step=.6;
  const check=(ok,message)=>{if(!ok)throw Error(message)};

  function index(p){
    check(p?.result?.kind==="splint","Build a splint before checking its fit.");
    const v=p.scan?.vertices,t=p.scan?.triangles;
    check(v?.length>=9&&v.length%3===0&&v.length<=6000000&&
      t?.length>=3&&t.length%3===0&&t.length<=6000000,"Select a triangulated working scan.");
    for(let i=0;i<v.length;i++)check(Number.isFinite(v[i]),"Invalid working scan coordinate.");
    for(let i=0;i<t.length;i++)check(Number.isInteger(t[i])&&t[i]>=0&&3*t[i]<v.length,"Invalid working scan triangle.");
    return A.surfaceIndex(p.scan,()=>true);
  }

  function inspect(r,nearest){
    const v=r.mesh?.vertices,n=r.edge?.length;
    check(n>=3&&v?.length===6*n,"Invalid paired fitting surface.");
    const values=new Float32Array(2*n),rim=[];
    let min=Infinity,max=-Infinity,count=0,above=0;
    for(let i=0;i<n;i++){
      const k=i*6;
      check(v[k]===v[k+3]&&v[k+1]===v[k+4]&&v[k+2]<v[k+5]&&
        Number.isFinite(v[k])&&Number.isFinite(v[k+1])&&Number.isFinite(v[k+2]),"Invalid paired fitting surface.");
      // Paint either viewing side but count each pair only once.
      const d=Math.fround(nearest(v[k],v[k+1],v[k+2],Infinity));
      values[i*2]=values[i*2+1]=d;
      if(!Number.isFinite(d))continue;
      count++;min=Math.min(min,d);max=Math.max(max,d);
      if(d>threshold)above++;
      if(r.edge[i])rim.push(d);
    }
    check(count&&rim.length,"Could not measure the fitting surface and rim.");
    rim.sort((a,b)=>a-b);
    return {mode:"fit",min,max,count,coverage:count/n,values,rimP95:rim[Math.round((rim.length-1)*.95)],above};
  }
  function map(p){
    const nearest=index(p);
    return inspect(p.result,nearest);
  }

  // Compare actual regenerated trial shells on the same footprint. A fit
  // statistic alone says nothing about a collision with the opposing arch.
  function trial(p,opposing){
    const tools=node?require("./cad-splint-tools"):CadSplintTools;
    const cross=node?require("./cad-splint-cross"):CadSplintCross;
    const fit=map(p),wall=tools.wall(p.result),bite=opposing?tools.bite(p.result,opposing):null;
    const check=bite?cross.index(p.result,p.checks.target).compare(opposing,bite.min):null;
    return {slope:p.options.blockSlope,lift:p.result.metrics.meanLift,rim:fit.rimP95,
      above:fit.above,wall:wall.min,gap:check?.min??null,sampled:bite?.coverage??null};
  }

  // One bounded pass. Move only controls near unsupported samples or a
  // large rim gap. A fresh shell is proposed without modifying the case.
  function refine(p){
    const nearest=index(p),r=p.result,v=r.mesh?.vertices,before=inspect(r,nearest);
    const original=p.outline;
    O.validate(original);
    check(r.support?.length===r.edge.length&&before.coverage===1,"Scan measurements are incomplete.");
    const marks=new Uint8Array(original.length);
    const limit=Math.max(threshold,r.settings.gap+1e-5);
    for(let i=0;i<r.edge.length;i++){
      if(r.support[i]&&(!r.edge[i]||before.values[i*2]<=limit))continue;
      const x=v[i*6],y=v[i*6+1];
      for(let j=0;j<original.length;j++){
        const pt=original[j];
        if((x-pt[0])**2+(y-pt[1])**2<=reach*reach)marks[j]=1;
      }
    }
    check(marks.some(Boolean),"No local rim adjustment found. Inspect any gaps inside the border.");
    const inset=O.offset(p.scan,original,-step);
    let changed=0;
    const line=O.snap(p.scan,original.map((pt,i)=>{
      if(!marks[i]||Math.hypot(inset[i][0]-pt[0],inset[i][1]-pt[1])<.001)return pt;
      changed++;return inset[i];
    }));
    check(changed,"The selected border points cannot be moved on this scan.");
    const result=G.generate(p.scan,line,r.settings);
    check(result.metrics.area>=r.metrics.area*.9,"Refinement would remove over 10% of the footprint. Adjust the border manually.");
    check(result.metrics.estimated<=r.metrics.estimated,"Refinement would leave more unsupported samples. Adjust the border manually.");
    const after=inspect(result,nearest);
    check(after.coverage===1&&after.above<=before.above,"Refinement would worsen the fit measurements. Adjust the border manually.");
    // Discarding measured area alone is not an improvement.
    check(result.metrics.estimated<r.metrics.estimated||
      (after.above<before.above&&after.above/after.count<before.above/before.count),
      "No improvement in scan coverage or large gaps. The original border was kept.");
    return {line,result,changed,before,after};
  }
  return Object.freeze({map,refine,trial});
})();
if(typeof module!=="undefined")module.exports=CadSplintFit;
