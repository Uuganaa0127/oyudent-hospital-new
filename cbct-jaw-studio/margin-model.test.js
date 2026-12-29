"use strict";
const assert=require("node:assert/strict");
const model=require("./margin-model");
function generator(seed){
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const between=(a,b)=>a+(b-a)*random();
  const ramp=x=>Math.min(1,Math.max(0,x));
  return function profile(kind=0,step=.1){
    const radius=between(2.7,5.4),height=between(2.2,6);
    const ledge=kind===1?0:between(.4,1.03),width=between(.53,1.35);
    const depth=kind===2?0:between(.5,1.45),edge=between(.15,.43);
    const rounding=between(.35,1),tilt=between(-.24,.21),phase=between(-3,3);
    const noise=between(.001,.042),curvature=between(0,.7);
    const blend=t=>{const u=ramp(t);return u+(u*u*(3-2*u)-u)*rounding;};
    const heights=Array.from({length:Math.round(8/step)+1},(_,i)=>{
      const r=i*step,delta=r-radius;
      const wall=blend((delta+ledge+width)/width);
      const shoulder=tilt*delta;
      const top=height+.12*Math.sin(phase+4*r)-curvature*r*r/(radius*radius);
      const bottom=-depth+.16*Math.sin(phase+delta*2);
      const fall=blend((delta+.15*edge)/edge);
      const z=kind===3 ? top*(1-blend((delta+.95)/1.55)):
        (1-fall)*(wall*shoulder+(1-wall)*top)+fall*bottom;
      return z+between(-noise,noise);
    });
    return {heights,radius};
  };
}

// Fit a regularized logistic classifier by deterministic stochastic gradients.
// Balance positive points against hard negatives on either side of the shoulder.
function fit(){
  const make=generator(220029);
  const w=Array(15).fill(0);
  for(let k=0;k<10000;k++){
    const kind=k%8<5?0:k%8-4;
    const {heights,radius}=make(kind);
    const center=Math.round(radius*10);
    const picks=[-14,-20,-12,-8,-10,-5,3,0,-2,2,-1,1,4,0,0,0,0,0,0,0,0,0,0,0];
    for(const offset of picks){
      const i=center+offset,x=model.features(heights,i,.1);
      if(!x)continue;
      const y=Number(kind===0 && offset===0);
      const score=w.reduce((z,v,j)=>z+v*x[j],0);
      const error=y-1/(1+Math.exp(-score)),rate=.18/(1+k/2500);
      for(let j=0;j<w.length;j++)w[j]+=rate*(x[j]*error-.00008*w[j]);
    }
  }
  return w.map(x=>+x.toFixed(6));
}
const fitted=fit();
if(process.argv.includes("--fit"))console.log(JSON.stringify(fitted));
else assert.deepEqual(fitted,model.weights);
function locate(heights,step=.1){
  const values=model.scores(heights,step);
  assert(values.every(x=>Number.isFinite(x)&&x>=0&&x<=1));
  const max=Math.max(...values);
  return {max,r:values.indexOf(max)*step};
}
// Held-out synthetic profiles use a disjoint generator seed. Distractors omit
// the shoulder, outer step, or both. No clinical accuracy is implied.
const make=generator(90823);
for(let kind=0;kind<=3;kind++){
  let supported=0,hit=0;
  for(let i=0;i<500;i++){
    const {heights,radius}=make(kind);
    const {max,r}=locate(heights);
    if(max>.5){supported++;if(Math.abs(r-radius)<.15)hit++}
  }
  if(kind===0)assert(hit>=480);
  else assert(supported<=40);
  console.log({kind,supported,hit});
}
let missed=0,maxError=0,low=1;
for(let k=0;k<360;k++){
  const t=k*Math.PI/180;
  const heights=Array.from({length:81},(_,i)=>model.demoHeight(i*.1,t));
  const {max,r}=locate(heights);
  low=Math.min(low,max);
  if(max<.5)missed++;
  maxError=Math.max(maxError,Math.abs(r-model.demoRadius(t)));
}
assert.equal(missed,0);
assert(maxError<.1 && low>.9);
console.log("Synthetic demo",{missed,maxError,low});
const data=Array.from({length:81},(_,i)=>model.demoHeight(.1*i,0));
const original=model.scores(data);
const shifted=model.scores(data.map(z=>z+75));
assert(original.every((v,i)=>Math.abs(v-shifted[i])<1e-10));
const peak=original.indexOf(Math.max(...original));
data[peak]=null;
assert.equal(model.scores(data)[peak],0);
assert.equal(model.scores(data)[peak+1],0);
assert(model.scores(Array(81).fill(null)).every(v=>v===0));
assert(model.scores(Float32Array.from({length:81},()=>0)).every(v=>v<.05));
assert.throws(()=>model.scores(data,0),/Invalid radial/);
