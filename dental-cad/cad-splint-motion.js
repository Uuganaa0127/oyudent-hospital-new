"use strict";
// Each row is an absolute, active transform of the ORIGINAL opposing scan
// into the fixed working scan's native frame. Column points, millimetres:
// q = R * p + t. The record includes any opening. Never compose consecutive
// rows, add the virtual articulator opening, or infer poses between samples.
const CadSplintMotion=(()=>{
  const node=typeof module!=="undefined";
  const P=node?require("./cad-project"):CadProject,T=node?require("./cad-splint-tools"):CadSplintTools;
  const Cross=node?require("./cad-splint-cross"):CadSplintCross;
  const header="time_ms,r00,r01,r02,tx,r10,r11,r12,ty,r20,r21,r22,tz";
  const maxFrames=64,maxBytes=65536;
  const check=(ok,text)=>{if(!ok)throw Error(text)};
  const number=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?$/;
  function validate(frame,last=-1,index=0){
    const where="Frame "+(index+1)+": ",m=frame?.matrix,time=frame?.timeMs;
    check(Number.isFinite(time)&&time>=0&&time<=86400000&&time>last,
      where+"use strictly increasing times in milliseconds from 0 to 86400000.");
    check(Array.isArray(m)&&m.length===12&&Array.from(m).every(Number.isFinite),
      where+"provide a finite 3 by 4 matrix.");
    const dot=(i,j)=>m[i]*m[j]+m[i+1]*m[j+1]+m[i+2]*m[j+2];
    const det=m[0]*(m[5]*m[10]-m[6]*m[9])-m[1]*(m[4]*m[10]-m[6]*m[8])+m[2]*(m[4]*m[9]-m[5]*m[8]);
    check(Math.max(Math.abs(det-1),Math.abs(dot(0,0)-1),Math.abs(dot(4,4)-1),Math.abs(dot(8,8)-1),
      Math.abs(dot(0,4)),Math.abs(dot(0,8)),Math.abs(dot(4,8)))<=1e-5,
      where+"the rotation must be rigid and right-handed. Export at least six decimal places.");
    // A distant native origin can produce large translation terms despite
    // small actual movement. Bound the transformed scan separately below.
    check(Math.hypot(m[3],m[7],m[11])<=2000,where+"translation exceeds 2000 mm. Check the scan frame and units.");
  }
  function validateAll(frames){
    check(Array.isArray(frames)&&frames.length>=1&&frames.length<=maxFrames,
      "Provide 1 to "+maxFrames+" poses. Split longer recordings into smaller sets.");
    for(let i=0;i<frames.length;i++)validate(frames[i],i?frames[i-1].timeMs:-1,i);
  }
  function parse(text){
    check(typeof text==="string"&&text.length<=maxBytes&&new TextEncoder().encode(text).length<=maxBytes,
      "Use a motion CSV file up to 64 KiB.");
    const lines=text.trim().split(/\r\n?|\n/);
    const fields=line=>line.split(",").map(x=>x.trim());
    check(fields(lines.shift()).join(",")===header,"Expected CSV header: "+header);
    check(lines.length<=maxFrames,"Import up to "+maxFrames+" poses at a time.");
    const frames=lines.map((line,i)=>{
      const parts=fields(line);
      check(parts.length===13&&parts.every(x=>number.test(x)),
        "CSV line "+(i+2)+" needs a time and 12 decimal numbers separated by commas.");
      const [timeMs,...matrix]=parts.map(Number);
      return {timeMs,matrix};
    });
    validateAll(frames);
    return frames;
  }
  function scan(p){
    const v=p?.other?.vertices,t=p?.other?.triangles,n=p?.other?.normals;
    check(v?.length>=9&&v.length<=6000000&&v.length%3===0&&t?.length>=3&&t.length<=6000000&&t.length%3===0,
      "Load a registered opposing scan first.");
    check(P.axes.includes(p.axis)&&Array.isArray(p.tilt)&&p.tilt.length===2&&
      [p.tilt[0],p.tilt[1]].every(x=>Number.isFinite(x)&&Math.abs(x)<=70),"Check the insertion axis and tilt.");
    check(!n||n.length===v.length,"Invalid opposing normals.");
    for(let i=0;i<v.length;i++)check(Number.isFinite(v[i])&&Math.abs(v[i])<1e5&&(!n||Number.isFinite(n[i])),
      "Invalid opposing scan coordinates.");
    for(let i=0;i<t.length;i++)check(Number.isInteger(t[i])&&t[i]>=0&&t[i]*3<v.length,"Invalid opposing triangle.");
    return p.other;
  }
  function transform(p,other,m,display){
    function apply(data,points){
      const out=new Float32Array(data.length);
      const dx=points?m[3]:0,dy=points?m[7]:0,dz=points?m[11]:0;
      for(let i=0;i<data.length;i+=3){
        const x=data[i],y=data[i+1],z=data[i+2];
        const a=m[0]*x+m[1]*y+m[2]*z+dx,b=m[4]*x+m[5]*y+m[6]*z+dy,c=m[8]*x+m[9]*y+m[10]*z+dz;
        if(points&&((a-x)**2+(b-y)**2+(c-z)**2>10000))
          throw Error("Scan movement exceeds 100 mm. Check registration, matrix order and units.");
        out[i]=a;out[i+1]=b;out[i+2]=c;
      }
      return out;
    }
    const moved=display?{...other}:{triangles:other.triangles};
    moved.vertices=apply(other.vertices,true);
    if(display&&other.normals)moved.normals=apply(other.normals,false);
    return P.work(moved,p.axis,p.tilt);
  }
  function pose(p,frame){
    validate(frame);
    return transform(p,scan(p),frame.matrix,true);
  }
  function review(p,frames){
    validateAll(frames);
    const other=scan(p),r=p.result,n=r?.edge?.length,v=r?.mesh?.vertices,target=p.checks?.target;
    check(r?.kind==="splint"&&n>=3&&n<=40000&&v?.length===n*6,"Build a splint before checking movement.");
    check(Number.isFinite(target)&&target>=0&&target<=2,"Check the bite gap target.");
    const values=new Float32Array(2*n).fill(NaN),frameIndices=new Int16Array(2*n).fill(-1);
    const sampleCounts=new Uint8Array(2*n),rows=[];
    let checker,worstIndex=-1,surfaceMin=Infinity,witness=null,overlapFaces=0,belowFaces=0;
    for(let index=0;index<frames.length;index++){
      const {timeMs,matrix}=frames[index],jaw=transform(p,other,matrix,false);
      const map=T.bite(r,jaw);
      checker??=Cross.index(r,target);
      // Triangle clipping can reveal a collision even with zero vertex hits.
      // Never use the checker's proposed reductions as measured gaps.
      const hit=checker.compare(jaw,map.min);
      let focus=hit.focus;
      for(let i=1;i<values.length;i+=2){
        const d=map.values[i];
        if(!Number.isFinite(d))continue;
        if(!sampleCounts[i]||d<values[i]){values[i]=d;frameIndices[i]=index}
        sampleCounts[i]++;
        if(!focus&&d===hit.min)focus=[v[3*i],v[3*i+1],v[3*i+2]];
      }
      if(hit.min<surfaceMin){worstIndex=index;surfaceMin=hit.min;witness=focus}
      // Totals are face/pose checks. The same face can occur in several rows.
      overlapFaces+=hit.overlapFaces;belowFaces+=hit.belowFaces;
      rows.push({index,timeMs,min:map.min,count:map.count,coverage:map.count/n,
        surfaceMin:hit.min,overlapFaces:hit.overlapFaces,belowFaces:hit.belowFaces,witness:focus});
    }
    let count=0,all=0,min=Infinity,max=-Infinity;
    for(let i=1;i<values.length;i+=2)if(sampleCounts[i]){
      count++;if(sampleCounts[i]===frames.length)all++;
      min=Math.min(min,values[i]);max=Math.max(max,values[i]);
    }
    return {mode:"gap",values,frameIndices,sampleCounts,min:count?min:NaN,max:count?max:NaN,count,
      coverage:count/n,complete:all/n,surfaceMin:worstIndex<0?NaN:surfaceMin,worstIndex,witness,
      overlapFaces,belowFaces,rows};
  }
  return Object.freeze({header,maxBytes,maxFrames,parse,pose,review});
})();
if(typeof module!=="undefined")module.exports=CadSplintMotion;
