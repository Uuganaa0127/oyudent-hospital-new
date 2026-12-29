"use strict";
// Project the trained height field onto the open scan's paired surface patch.
// Only its outside moves. Site, supporting surface and material boundaries
// remain those of the scan-based proposal. All coordinates are millimetres.
const RestorationDesign=(()=>{
  const renderer=typeof module==="undefined"?Surface:require("./surface.js");
  const N=25,finite=Number.isFinite;
  const check=(ok,message)=>{if(!ok)throw Error(message)};
  function ramp(t){
    t=Math.min(1,Math.max(0,t));
    return t*t*(3-2*t);
  }
  // Cubic B-spline kernel. The model predicts at cell centres, not corners.
  function kernel(x){
    x=Math.abs(x);
    return x>=2?0:x>=1?(2-x)**3/6:2/3-x*x+.5*x*x*x;
  }
  function field(sample){
    const {top,bottom,anchor,cx,cy,width,height}=sample;
    const error="Invalid model surface. Check the working scan and model.";
    check([anchor,cx,cy,width,height].every(finite)&&width>0&&height>0&&
      top?.length===N*N&&bottom?.length===N*N,error);
    let cells=0;
    for(let i=0;i<N*N;i++){
      if(Number.isNaN(top[i])&&Number.isNaN(bottom[i]))continue;
      check(finite(top[i])&&finite(bottom[i])&&top[i]>=bottom[i]&&
        Math.abs(top[i])<=64&&Math.abs(bottom[i])<=64,error);
      if(top[i]>bottom[i])cells++;
    }
    check(cells>=12,"Too few predictions. Check the selected site and orientation.");
    const dx=width/N,dy=height/N;
    // For spans the outer surface is above the inner surface in +Z. Anchor
    // predicted thickness on the scanned inner surface and combine it with
    // absolute top height, without displacing the intaglio to a learned fit.
    function span(x,y,z,outer){
      const u=(x-cx)/dx+12,v=(y-cy)/dy+12;
      let sum=0,weight=0;
      for(let j=Math.max(0,Math.floor(v)-1);j<Math.min(N,v+2);j++){
        for(let i=Math.max(0,Math.floor(u)-1);i<Math.min(N,u+2);i++){
          const k=j*N+i;
          if(!(top[k]>bottom[k]))continue;
          // A field entirely above or below the patch is in a different
          // height frame. Do not turn that error into a maximum displacement.
          const gap=Math.max(z-anchor-top[k],anchor+bottom[k]-outer,0);
          const w=kernel(j-v)*kernel(i-u)*ramp(1-gap/4);
          const direct=anchor+top[k],relative=z+top[k]-bottom[k];
          sum+=w*(.65*direct+.35*relative);
          weight+=w;
        }
      }
      if(weight<.08)return null;
      return (sum/weight-outer)*ramp((weight-.08)/.65);
    }
    // A veneer extends along Y, not Z. Slice the predicted volumes at this
    // vertex's height and estimate the facial contour of that slice. Weight
    // cells toward the visible side and fade at sparse boundaries.
    function facial(x,y,z,outer){
      if(Math.abs(outer-cy)>height/2+dy)return null;
      const sign=Math.sign(outer-y),u=(x-cx)/dx+12,h=z-anchor;
      const blur=Math.min(.8,Math.max(.35,dx));
      let sum=0,weight=0,support=0;
      for(let i=Math.max(0,Math.floor(u)-1);i<Math.min(N,u+2);i++){
        const wx=kernel(i-u);
        for(let j=0;j<N;j++){
          const k=j*N+i;
          if(!(top[k]>bottom[k]))continue;
          const w=wx*ramp(.5+(h-bottom[k])/(2*blur))*ramp(.5+(top[k]-h)/(2*blur));
          const depth=sign*(j-12),side=w*Math.exp(.65*depth);
          support+=w;
          sum+=side*(depth+.5)*dy;
          weight+=side;
        }
      }
      if(support<.08)return null;
      return (sum/weight+sign*(cy-outer))*ramp((support-.08)/1.2);
    }
    if(sample.kind==="veneer"&&[1,-1].includes(sample.facialDirection)){
      const face=sample.facialDirection;
      return (x,y,z,outer)=>span(x,z,face*y,face*outer);
    }
    return sample.kind==="veneer"?facial:span;
  }
  // Estimate a separate smooth displacement for each anatomical unit.
  // Each observation updates a local kernel in tooth coordinates. Two
  // surfaces across a connector never share the same correction, even if
  // their positions coincide in the coarser whole-span grid.
  function profile(){
    const n=11,sums=new Float64Array(n*n),mass=new Float64Array(n*n);
    function kernelAt(u,v,action){
      const x=(u+1)*5,y=(v+1)*5;
      for(let i=Math.max(0,Math.floor(x)-1);i<=Math.min(n-1,x+2);i++)
        for(let j=Math.max(0,Math.floor(y)-1);j<=Math.min(n-1,y+2);j++)
          action(i+n*j,kernel(x-i)*kernel(y-j));
    }
    return {
      observe(u,v,w,delta){
        kernelAt(u,v,(i,k)=>{sums[i]+=delta*k*w;mass[i]+=k*w});
      },
      predict(u,v){
        let value=0;
        kernelAt(u,v,(i,k)=>{value+=k*sums[i]/(mass[i]+1.2)});
        return value;
      }
    };
  }
  function anatomyDetail(anatomy,unit,u,v){
    if(!anatomy.references||Math.max(Math.abs(u),Math.abs(v))>=.82)return 0;
    const [a,b]=anatomy.references;
    if(!a&&!b)return 0;
    const x=16+16*u,y=16+16*v;
    const t=(unit+.5)/anatomy.teeth.length;
    let sum=0;
    for(let j=Math.floor(y)-1;j<y+2;j++)for(let i=Math.floor(x)-1;i<x+2;i++){
      const idx=j*33+i,left=(a||b)[idx],right=(b||a)[idx];
      sum+=kernel(x-i)*kernel(y-j)*((1-t)*left+t*right);
    }
    return sum*ramp((.82-Math.max(Math.abs(u),Math.abs(v)))/.22);
  }
  function generate(proposal,sample){
    const {mesh,kind,anatomy}=proposal||{};
    check(["veneer","bridge","rpd"].includes(kind)&&sample?.kind===kind,
      "The design and model must use the same restoration type.");
    const v=mesh?.vertices;
    check(v?.length>=24&&v.length%6===0&&mesh.moving?.length===v.length/3&&
      v.every(finite),"Expected paired restoration surfaces.");
    const facial=kind==="veneer",axis=facial?1:2;
    const offset=field(sample),out=v.slice(),pairs=v.length/6;
    const count=facial?1:anatomy?.teeth?.length;
    check(count>0&&anatomy?.u?.length===pairs&&anatomy.v.length===pairs&&
      anatomy.weight.length===pairs&&(facial||anatomy.unit.length===pairs),"Missing anatomical coordinates.");
    const curves=Array.from({length:count},profile);
    let changed=0,supported=0,maxChange=0;
    for(let i=0;i<v.length;i+=6){
      const a=i+axis,b=a+3,thickness=v[b]-v[a];
      check(facial?thickness!==0:thickness>0,"Invalid inner and outer surfaces.");
      const delta=offset(v[i],v[i+1],v[i+2],v[b]);
      if(delta===null)continue;
      supported++;
      const k=i/6,unit=facial?0:anatomy.unit[k];
      if(unit<0||anatomy.weight[k]<=0)continue;
      // Regularise outliers before fitting. Otherwise a single prediction
      // over a saddle can carve a groove across several replacement teeth.
      const scale=facial?.33:.88;
      curves[unit].observe(anatomy.u[k],anatomy.v[k],anatomy.weight[k],
        Math.tanh(delta/scale));
    }
    for(let k=0;k<pairs;k++){
      const i=k*6,a=i+axis,b=a+3,thickness=v[b]-v[a];
      const unit=facial?0:anatomy.unit[k],w=anatomy.weight[k];
      if(unit<0||w<=0)continue;
      const u=anatomy.u[k],q=anatomy.v[k],relative=curves[unit].predict(u,q);
      const detail=facial?0:anatomyDetail(anatomy,unit,u,q);
      // Numerical limits preserve the inside and reduce displacement near
      // thin edges. They do not certify material thickness or clinical fit.
      const cap=Math.min(facial?.18:.46,.30*Math.abs(thickness));
      const correction=facial?relative:.73*relative+1.7*detail;
      out[b]=v[b]+Math.sign(thickness)*cap*w*Math.tanh(correction);
      const move=Math.abs(out[b]-v[b]);
      if(move>1e-5)changed++;
      maxChange=Math.max(maxChange,move);
    }
    const coverage=supported/pairs;
    check(coverage>=.05&&changed>=6&&maxChange>1e-4,
      "The model does not cover this site. Check the arch, site and model.");
    const result=renderer.fromTriangles(out,mesh.triangles,mesh.colors[0]);
    result.colors=mesh.colors.map(color=>color.slice());
    result.moving.set(mesh.moving);
    if(mesh.crownTone){result.crownTone=mesh.crownTone.slice();result.tone=mesh.tone.slice()}
    return {...proposal,mesh:result,ai:{changed,maxChange,coverage}};
  }
  return Object.freeze({generate});
})();
if(typeof module!=="undefined")module.exports=RestorationDesign;
