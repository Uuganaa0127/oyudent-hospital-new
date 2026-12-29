"use strict";
// Keep the editor's live mesh, immutable fitting surface and undo history on
// the main thread. The worker can propose a set of outer Z coordinates only.
const CadSplintInspector=(()=>{
  const node=typeof module!=="undefined";
  const T=node?require("./cad-splint-tools"):CadSplintTools;
  const H=node?require("./cad-splint-hotspots"):CadSplintHotspots;
  const S=node?require("./cad-splint-case"):CadSplintCase;
  const cache=new WeakMap();
  const bad=()=>{throw Error("The preview no longer matches this splint. Recalculate before applying.")};
  function prepare(p,data){
    const {before,after,reason,passes,changed,maxCut,candidate,beforeMap,afterMap}=data;
    const summary={before,after,reason,passes,changed,maxCut};
    if(!candidate)return {source:p,summary,next:null};
    const r=p.result,a=r.mesh.vertices,b=candidate.mesh.vertices;
    if(b.length!==a.length||!beforeMap||!afterMap||[beforeMap,afterMap].some(m=>m.values?.length!==a.length/3))bad();
    let count=0,peak=0,witness;
    const values=new Float32Array(a.length/3).fill(NaN);
    for(let k=5;k<a.length;k+=6){
      const cut=a[k]-b[k],i=(k-5)/6;
      if(!Number.isFinite(cut)||cut<0||cut>p.checks.limit||cut&&(r.mask?.[i]||r.edge[i]))bad();
      if(cut>0)count++;
      if(cut>peak){peak=cut;witness=[b[k-2],b[k-1],b[k]]}
      values[2*i+1]=cut;
    }
    if(count!==changed||!count||Math.abs(peak-maxCut)>1e-6)bad();
    // Resume also verifies every XY, inner coordinate, rim and shell pair.
    const result=T.resume(r,b);
    if(result.mesh.vertices.some((v,i)=>v!==b[i]))bad();
    const next=S.edited(p,{result,changed});
    const cutMap={mode:"cut",values,coverage:1,count:values.length/2,min:0,max:peak,witness};
    return {source:p,next,beforeMap,afterMap,cutMap,summary};
  }
  function accept(p,preview){
    if(preview?.source!==p||!preview.next)bad();
    return preview.next;
  }
  function areas(p,q){
    if(!cache.has(q)){
      const wall=H.find(p,q.wall,{kind:"wall",limit:10});
      const gap=q.motion?H.find(p,q.motion.envelope,{kind:"gap",limit:10}):null;
      cache.set(q,{source:p,wall,gap});
    }
    const a=cache.get(q);
    if(a.source.result!==p.result||a.source.checks!==p.checks)bad();
    return a;
  }
  function report(p,q,revision){
    const {wall,gap}=areas(p,q);
    return {localChecks:{wall,gap,areaUnit:"mm2",scope:"Connected outer samples weighted by projected area. Up to ten areas per map. Triangle tests and missing measurements are separate."},
      ...(revision?{appliedRefinement:revision}:{})};
  }
  return Object.freeze({prepare,accept,areas,report});
})();
if(typeof module!=="undefined")module.exports=CadSplintInspector;
