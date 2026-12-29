"use strict";
// Axial shadows on the entire working scan. The distribution is sensitive
// to sampling density, gingiva and the model base. It cannot measure lateral
// retention, decide a path of insertion or establish passive seating.
const CadSplintSurvey=(()=>{
  const node=typeof module!=="undefined";
  const survey=node?require("./cad-survey"):CadSurvey;
  const project=node?require("./cad-project"):CadProject;
  const check=(ok,text)=>{if(!ok)throw Error(text)};
  const sources=new WeakMap();
  function cutoff(threshold){
    check(Number.isFinite(threshold)&&threshold>=.01&&threshold<=10,
      "Set the axial shadow cutoff between 0.01 and 10 mm.");
  }

  function summarize(depths,threshold,values){
    // Use the same precision as the projected depths for strict cutoffs.
    const low=Math.fround(threshold),high=Math.fround(2*threshold);
    let count=0,blocked=0,deep=0,min=Infinity,max=-Infinity,index=-1;
    for(let i=0;i<depths.length;i++){
      const d=depths[i];
      if(!Number.isFinite(d)){
        if(values)values[i]=NaN;
        continue;
      }
      count++;
      if(d>low)blocked++;
      if(d>high)deep++;
      if(d<min)min=d;
      if(d>max){max=d;index=i}
      // CadView.heat's survey scale: blue, amber, red. Keep millimetres
      // separately so a cursor reading never reports a palette value.
      if(values)values[i]=d>high ? .8 : d>low ? .6 : .2;
    }
    const n=depths.length;
    return {count,coverage:count/n,min:count?min:NaN,max:count?max:NaN,
      blocked:count?blocked/count:NaN,deep:count?deep/count:NaN,
      score:(n-count+blocked)/n,index:blocked?index:-1};
  }

  function bands(scan,depths,threshold){
    const values=new Float32Array(depths.length);
    const {index,...stats}=summarize(depths,threshold,values);
    const v=scan.vertices,k=index*3;
    const witness=index<0?null:[v[k],v[k+1],v[k+2]];
    sources.set(depths,scan);
    return {mode:"survey",threshold,depths,values,witness,...stats};
  }
  function map(scan,threshold=.1){
    cutoff(threshold);
    return bands(scan,survey.map(scan).values,threshold);
  }
  function reband(scan,previous,threshold){
    cutoff(threshold);
    // A new frame or scan invalidates the old projection.
    if(!scan||sources.get(previous?.depths)!==scan)return map(scan,threshold);
    return bands(scan,previous.depths,threshold);
  }

  function compare(p,threshold=.1,step=3){
    cutoff(threshold);
    check(Number.isFinite(step)&&step>=.1&&step<=70,"Set the tilt interval between 0.1 and 70 degrees.");
    const {raw,axis,tilt}=p||{};
    check(project.axes.includes(axis)&&Array.isArray(tilt)&&tilt.length===2&&
      [tilt[0],tilt[1]].every(x=>Number.isFinite(x)&&Math.abs(x)<=70),"Check the working scan insertion axis and tilt.");
    const v=raw?.vertices,t=raw?.triangles;
    check(v?.length>=9&&v.length%3===0&&v.length<=6000000&&
      t?.length>=3&&t.length%3===0&&t.length<=6000000,"Choose one triangulated working scan.");
    // Validate before orienting. Typed-array conversion can silently truncate
    // fractional indices or substitute vertex zero for invalid indices.
    for(let i=0;i<t.length;i++)check(Number.isInteger(t[i])&&t[i]>=0&&3*t[i]<v.length,"Invalid survey triangle.");
    for(let i=0;i<v.length;i++)check(Number.isFinite(v[i])&&Math.abs(v[i])<1e5,"Invalid survey coordinates.");
    const input={vertices:v,triangles:t},rows=[];
    let best;
    // Evaluate from native coordinates with the same transform used by
    // CadSplintCase.orient. Ignore opposing geometry and all design edits.
    // Retain just nine scalar summaries, never nine full scans or maps.
    for(const [dx,dy] of [[0,0],[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[1,-1],[-1,1],[1,1]]){
      const angles=[tilt[0]+step*dx,tilt[1]+step*dy];
      if(angles.some(x=>Math.abs(x)>70))continue;
      const scan=project.work(input,axis,angles);
      const {count,coverage,blocked,deep,max,score}=summarize(survey.map(scan).values,threshold);
      const row={tilt:angles,count,coverage,blocked,deep,max,score};
      rows.push(row);
      // Missing observations must never improve the ranking. Strict
      // comparison preserves the current axis when the scores are tied.
      if(!best||score<best.score)best=row;
    }
    return {current:rows[0],best,rows,threshold,step};
  }
  return Object.freeze({map,reband,compare});
})();
if(typeof module!=="undefined")module.exports=CadSplintSurvey;
