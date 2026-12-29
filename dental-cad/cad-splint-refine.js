"use strict";
// Research preview only. All coordinates are in the insertion frame.
// The measured gap field and the surface correction requests are different:
// only measurements are allowed to establish progress or coverage.
const CadSplintRefine=(()=>{
  const node=typeof module!=="undefined";
  const S=node?require("./cad-splint-case"):CadSplintCase;
  const T=node?require("./cad-splint-tools"):CadSplintTools;
  const finite=Number.isFinite,epsilon=1e-5;
  const bounded=n=>finite(n)?n:null;

  function inspect(p){
    const r=p.result,n=r.edge.length,wall=T.wall(r),motion=S.paths(p);
    const {envelope,reduction}=motion,{target,minWall}=p.checks;
    // Each directional path repeats the opening. Count it only once.
    const poses=motion.rows.flatMap((row,i)=>row.surface.poses.slice(i?1:0));
    if(poses.length!==13||envelope.source!==r.mesh||reduction.source!==r.mesh||
       envelope.completeMask?.length!==2*n)throw Error("Recheck the 13 simulated poses on this shell.");
    let overlapFaces=0,belowFaces=0,poseDeficit=0,missingPoses=0;
    for(const pose of poses){
      overlapFaces+=pose.overlapFaces;
      belowFaces+=pose.belowFaces;
      if(finite(pose.min))poseDeficit+=Math.max(0,target-pose.min);
      else missingPoses++;
    }
    let thin=0,unmeasured=0,incomplete=0,overlap=0,belowTarget=0,deficit=0;
    let rimConflicts=0,protectedConflicts=0,wallLimited=0;
    for(let i=1;i<2*n;i+=2){
      const index=i>>1,gap=envelope.values[i],d=wall.values[i];
      if(d<minWall-epsilon)thin++;
      if(!envelope.completeMask[i])incomplete++;
      if(!finite(gap)){unmeasured++;continue}
      if(gap< -epsilon)overlap++;
      if(gap<target-epsilon){
        belowTarget++;
        deficit+=target-gap;
        if(r.edge[index])rimConflicts++;
        else if(r.mask?.[index])protectedConflicts++;
        else if(!finite(d)||d<=minWall+epsilon)wallLimited++;
      }
    }
    const summary={poses:poses.length,missingPoses,sites:n,unmeasured,incomplete,
      coverage:envelope.coverage,complete:envelope.complete,surfaceMin:bounded(motion.surfaceMin),
      overlapFaces,belowFaces,overlap,belowTarget,deficit,poseDeficit,
      minWall:bounded(wall.min),thin,unmeasuredWall:n-wall.count,
      rimConflicts,protectedConflicts,wallLimited};
    return {summary,wall,envelope,reduction,poses,witness:motion.witness};
  }

  // A map is transferred to the viewer, so it must not own buffers referenced
  // by a cached analysis or include the original mesh.
  function displayMap({summary,envelope,witness}){
    const {min,max,count,coverage,complete}=envelope;
    return {mode:"gap",values:envelope.values.slice(),min,max,count,coverage,complete,
      surfaceMin:summary.surfaceMin,witness:witness?.slice()??null,allPaths:true};
  }

  // Allocate from each point's remaining *total* allowance relative to the
  // actual shell at preview start, never the generated base or last pose.
  function proposal(r,initial,measured,checks,passesLeft){
    const {limit,target,minWall}=checks,{envelope,reduction,wall}=measured;
    const v=r.mesh.vertices,values=new Float64Array(reduction.values.length).fill(NaN);
    let count=0;
    for(let i=1;i<values.length;i+=2){
      const site=i>>1,k=i*3+2,request=reduction.values[i];
      if(r.edge[site]||r.mask?.[site]||!envelope.completeMask[i]||
         !finite(envelope.values[i])||!finite(request)||!finite(wall.values[i]))continue;
      const remaining=limit-(initial[k]-v[k]);
      const cut=Math.min(target-request,remaining,wall.values[i]-minWall);
      if(cut<=epsilon)continue;
      // Stage deeper cuts and recompute the triangle witnesses before
      // spending more. The final pass can consume the remaining allowance.
      const step=passesLeft===1?cut:Math.min(cut,Math.max(.075,remaining*.5));
      values[i]=target-step;
      count++;
    }
    if(!count)return null;
    const change=T.reducePath(r,{...reduction,values,count},
      {gap:target,minWall,limit,mask:r.mask});
    return change.changed?change.result:null;
  }

  function verify(initial,current,next,oldMeasure,newMeasure,checks){
    const base=initial.mesh.vertices,a=current.mesh.vertices,b=next.mesh.vertices;
    if(b.length!==a.length||current.mesh.triangles!==next.mesh.triangles)return false;
    for(let k=0;k<a.length;k++){
      if(a[k]===b[k])continue;
      const j=Math.floor(k/6),i=2*j+1;
      if(k%6!==5||initial.edge[j]||initial.mask?.[j]||!oldMeasure.envelope.completeMask[i]||
         !finite(b[k])||b[k]>a[k]||base[k]-b[k]>checks.limit||
         b[k]-b[k-3]<checks.minWall-epsilon)return false;
    }
    for(let i=1;i<oldMeasure.wall.values.length;i+=2){
      const was=oldMeasure.wall.values[i],now=newMeasure.wall.values[i];
      // Do not turn a measured site into an unknown or worsen a pre-existing
      // wall violation. Check the nearest fitting face, not only axial height.
      if(finite(was)&&(!finite(now)||now<Math.min(was,checks.minWall)-epsilon))return false;
      const gap=oldMeasure.envelope.values[i],after=newMeasure.envelope.values[i];
      if(finite(gap)&&(!finite(after)||after<gap-epsilon))return false;
      if(oldMeasure.envelope.completeMask[i]&&!newMeasure.envelope.completeMask[i])return false;
    }
    return newMeasure.summary.thin<=oldMeasure.summary.thin&&
      oldMeasure.poses.every((x,i)=>{
        const y=newMeasure.poses[i];
        return y.overlapFaces<=x.overlapFaces&&y.belowFaces<=x.belowFaces&&
          (!finite(x.min)||(finite(y.min)&&y.min>=x.min-epsilon));
      });
  }

  function improved(a,b){
    return b.belowFaces<a.belowFaces||b.overlapFaces<a.overlapFaces||
      b.belowTarget<a.belowTarget||b.overlap<a.overlap||
      a.deficit-b.deficit>epsilon||a.poseDeficit-b.poseDeficit>epsilon;
  }

  function preview(p,options={}){
    const {maxPasses=4}=options;
    if(!Number.isInteger(maxPasses)||maxPasses<1||maxPasses>6)
      throw Error("Use one to six preview passes.");
    const empty=reason=>({candidate:null,before:null,after:null,passes:0,changed:0,maxCut:0,reason});
    if(!p?.result)return empty("Build a splint first.");
    if(!p.opposing)return empty("Load a registered opposing scan first.");
    const checks=S.settings(p.checks,S.limits),initial=p.result,base=initial.mesh.vertices;
    if(initial.mask!=null&&(!(initial.mask instanceof Uint8Array)||
       initial.mask.length!==initial.edge.length||!initial.mask.every(v=>v<=1)))
      throw Error("Check the protection mask for this shell.");
    const useCache=Object.keys(checks).every(key=>checks[key]===p.checks?.[key]);
    let result=initial,measured=inspect(useCache?p:{...p,checks});
    const baseline=measured,before=baseline.summary;
    let passes=0,reason="Pass limit reached. Recheck residual contacts.";
    while(passes<maxPasses){
      const {summary:s}=measured;
      if(!s.complete){reason="No sites measured in all 13 poses. Check opposing scan coverage.";break}
      if(!s.belowTarget&&!s.belowFaces){reason="No measured conflicts remain. Check coverage.";break}
      if(!checks.limit){reason="The maximum cut is zero.";break}
      const next=proposal(result,base,measured,checks,maxPasses-passes);
      if(!next){reason="No eligible cuts remain within coverage, protection and wall limits.";break}
      const trial=inspect({...p,checks,result:next});
      if(!verify(initial,result,next,measured,trial,checks)){
        reason="A wall, protection or clearance check rejected the last pass.";break;
      }
      if(!improved(s,trial.summary)){reason="No measurable improvement. Last pass discarded.";break}
      result=next;measured=trial;passes++;
    }
    const after=measured.summary;
    if(passes&&!after.belowTarget&&!after.belowFaces)reason="No measured conflicts remain. Check coverage.";
    let changed=0,maxCut=0;
    for(let k=5;k<base.length;k+=6){
      const cut=base[k]-result.mesh.vertices[k];
      if(cut>0){changed++;maxCut=Math.max(maxCut,cut)}
    }
    const candidate=changed?{...result,edit:{mode:"refine",changed,maxChange:maxCut,passes}}:null;
    return {candidate,before,after,passes,changed,maxCut,reason,
      ...(candidate?{beforeMap:displayMap(baseline),afterMap:displayMap(measured)}:{})};
  }
  return Object.freeze({preview});
})();
if(typeof module!=="undefined")module.exports=CadSplintRefine;
