"use strict";

// Research-only shoulder detector. Coefficients fitted on generated radial profiles
// with margin-model.test.js. Scores describe synthetic support, not probabilities.
const MarginModel=(()=>{
  const weights=[-8.655849,3.170706,4.743874,-3.767844,1.912948,-3.071882,-5.38227,-1.090404,2.669323,4.875606,0.957954,-2.029292,4.264882,-0.290124,-2.373309];
  const clamp=x=>Math.max(-1,Math.min(1,x));
  function features(heights,i,step){
    const n=heights.length;
    // Distances are measured on the occlusal plane, with the prep facing +Z.
    // Never bridge missing samples around a candidate.
    const left=Math.max(0,i-Math.ceil(1.6/step)),right=i+Math.ceil(.6/step);
    if(right>=n || i*step<1.2)return null;
    for(let j=left;j<=right;j++)if(!Number.isFinite(heights[j]))return null;
    const at=d=>{
      const j=Math.min(right,Math.max(left,i+d/step)),lo=Math.floor(j);
      return heights[lo]+(j-lo)*(heights[Math.ceil(j)]-heights[lo]);
    };
    const z=heights[i],a=at(-.1)-z,b=z-at(.1),c=at(-.25)-z,d=z-at(.25);
    const e=at(-.4)-z,f=z-at(.4),g=z-at(.6);
    return [1,clamp(a/.25),clamp(b/.25),clamp(c/.45),clamp(d/.55),
      clamp(e/.65),clamp(f),clamp(g),clamp((b-a)/.3),clamp((d-c)/.5),
      clamp(Math.abs(c)/.15),clamp((g-f)/.35),clamp((at(-1.6)-z)/2.5),
      clamp((at(-1)-at(-.4))/1.5),clamp((at(-.4)-at(-.25))/.35)];
  }
  function scores(heights,step=.1){
    if(!Number.isFinite(step)||step<=0)throw Error("Invalid radial sample spacing.");
    return Array.from(heights,(_,i)=>{
      const row=features(heights,i,step);
      if(!row)return 0;
      let logit=0;
      for(let j=0;j<row.length;j++)logit+=row[j]*weights[j];
      return 1/(1+Math.exp(-logit));
    });
  }
  function smooth(x){
    const u=Math.min(1,Math.max(0,x));
    return u*u*(3-2*u);
  }
  const demoRadius=t=>4.1+.38*Math.cos(2*t)+.14*Math.sin(3*t)+.09*Math.cos(5*t);
  function demoHeight(r,t){
    const radius=demoRadius(t),s=.66+.1*Math.sin(3*t),wall=.86+.16*Math.cos(2*t);
    const margin=.18*Math.cos(2*t+.2)+.12*Math.sin(t);
    const u=r/radius;
    const top=4.55-.43*u*u+.14*u*Math.cos(3*t)+.11*Math.sin(4*r)*Math.cos(2*t);
    const shoulder=margin+.12*(radius-r);
    const surface=top+(shoulder-top)*smooth((r-radius+s+wall)/wall);
    const floor=margin-.97+.08*Math.sin(t)+.08*Math.sin(r-radius);
    return surface+(floor-surface)*smooth((r-radius+.045)/.28);
  }
  return {scores,demoRadius,demoHeight,
    ...(typeof module==="undefined"?{}:{features,weights})};
})();
if(typeof module!=="undefined")module.exports=MarginModel;
