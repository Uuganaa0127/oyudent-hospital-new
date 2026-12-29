"use strict";
// Node-only reproducible training for CadPrep. Synthetic full and cropped
// profiles, smooth bumps and unprepared cusps. No user information is read.
// Prints the fitted coefficient vector. Production builds only use cad-prep.js.
const {features}=require("./cad-prep");
function source(seed){
  function rand(lo=0,hi=1){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return lo+(hi-lo)*(seed/4294967296);
  }
  const smooth=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
  return function generate(){
    const die=rand()<.65;
    const r=rand(2.1,5.8),height=rand(2.5,6.8),slope=rand(-.12,.75);
    const ledge=rand(.24,1.1),wall=rand(.09,1.45),end=rand(.03,.34);
    const edge=rand(.55,2.95),facial=rand(.1,2),rough=rand(0,.048);
    const topSlope=rand(0,.55),shift=rand(-.045,.045);
    const cut=rand()<.16?r+shift:rand()<.15?r+rand(-.7,.8):10;
    const detail=rand(.01,.95),wave=rand(1.3,5),phase=rand(-3,3);
    // A steep scan silhouette or an occlusion at the side of an intact
    // tooth can imitate an outer edge, but has no preceding shoulder.
    const occluded=rand()<.75,cliff=rand(.7,10),exponent=rand(1.35,4);
    const h=[];
    let label=-1;
    for(let j=0;j<81;j++){
      const x=j*.1;
      if(x>cut){h.push(null);continue}
      const start=height-topSlope*x*x/r+detail*Math.sin(wave*x+phase);
      const lower=(r-x)*slope;
      const blend=smooth((x-r+ledge+wall)/wall);
      const out=lower-edge*smooth((x-r+end*.18)/end)-facial*Math.max(0,x-r);
      const natural=occluded?start-height*Math.pow(Math.min(1,x/r),exponent)-cliff*smooth((x-r+.025)/.085):
        start-(height+edge)*smooth((x-r+wall)/Math.max(wall+end,.11));
      const z=die?start*(1-blend)+blend*out:natural;
      h.push(z+rough*rand(-1,1));
    }
    if(die){
      const k=Math.floor((r+end*.25)*10);
      if(h[k]!==null)label=k;
      else if(Math.abs(cut-r)<.06)label=Math.floor(cut*10);
    }
    return {h,label};
  };
}
function training(size=5000,seed=213367){
  const profile=source(seed),examples=[];
  for(let i=0;i<size;i++){
    const {h,label}=profile();
    for(let j=14;j<=72&&Number.isFinite(h[j]);j++){
      if(h[0]-h[j]<1.1)continue;
      if(label>0&&Math.abs(label-j)===1)continue;
      examples.push({x:features(h,j),y:+(j===label)});
    }
  }
  return examples;
}
function fit(data){
  const d=data[0].x.length,n=data.length,w=new Float64Array(d);
  const ratio=(n/data.reduce((s,p)=>s+p.y,0)-1)/5;
  // Damped Newton updates with L2 regularization and class weighting.
  for(let epoch=0;epoch<15;epoch++){
    const a=Array.from({length:d},()=>new Float64Array(d+1));
    for(const {x,y} of data){
      let t=0;
      for(let i=0;i<d;i++)t+=w[i]*x[i];
      const p=1/(1+Math.exp(-t)),weight=y?ratio:1;
      for(let i=0;i<d;i++){
        const q=weight*x[i]*p*(1-p);
        for(let j=0;j<=i;j++)a[i][j]+=q*x[j];
        a[i][d]+=weight*(y-p)*x[i];
      }
    }
    for(let i=0;i<d;i++){
      const lambda=i===0 ? .1 : 7;
      a[i][i]+=lambda;a[i][d]-=lambda*w[i];
      for(let j=i+1;j<d;j++)a[i][j]=a[j][i];
    }
    for(let i=0;i<d;i++){
      const q=a[i][i];
      for(let j=i;j<=d;j++)a[i][j]/=q;
      for(let k=0;k<d;k++)if(i!==k){
        const f=a[k][i];
        for(let j=i;j<=d;j++)a[k][j]-=f*a[i][j];
      }
    }
    for(let i=0;i<d;i++)w[i]+=a[i][d];
  }
  return [...w].map(x=>+x.toFixed(6));
}
if(require.main===module){
  const data=training(),w=fit(data);
  console.log("const weights="+JSON.stringify(w)+";");
  console.log(data.length+" training samples from 5,000 synthetic radial profiles");
  const counts={tp:0,fp:0,tn:0,fn:0};
  for(const {x,y} of training(1000,123456)){
    const positive=x.reduce((sum,v,i)=>sum+v*w[i],0)>=0;
    counts[(positive===!!y?"t":"f")+(positive?"p":"n")]++;
  }
  console.log("Held-out synthetic sample counts at 0.5 before contour optimization",counts);
}
module.exports={fit,training};
