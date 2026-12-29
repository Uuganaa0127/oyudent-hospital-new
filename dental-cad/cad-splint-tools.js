"use strict";
// Splint editing in the work frame, +Z toward the opposing jaw. All samples
// have an inner and an outer point with coincident XY. The perimeter is fixed.
const CadSplintTools=(()=>{
  const node=typeof module!=="undefined";
  const A=node?require("./cad-analysis"):CadAnalysis,S=node?require("./surface"):Surface;
  const check=(ok,message)=>{if(!ok)throw Error(message)};
  const range=(n,a,b)=>Number.isFinite(n)&&n>=a&&n<=b;
  const point=p=>p?.length===3&&p.every(Number.isFinite);
  const finite=Number.isFinite;
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  const fade=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
  const shells=new WeakMap();
  function shell(r){
    const v=r?.mesh?.vertices,t=r?.mesh?.triangles,e=r?.edge;
    check(r?.kind==="splint"&&e?.length>=3&&e.length*6===v?.length&&t?.length>=3&&t.length%3===0,
      "Generate a splint before editing or inspecting it.");
    for(let i=0;i<v.length;i+=6){
      check(finite(v[i])&&finite(v[i+1])&&finite(v[i+2])&&finite(v[i+5])&&
        v[i]===v[i+3]&&v[i+1]===v[i+4]&&v[i+5]>v[i+2]&&
        (e[i/6]===0||e[i/6]===1),"Invalid paired splint surface.");
    }
    return v;
  }
  // Edits leave fitting geometry unchanged, so a stroke can reuse the
  // distance tree. Cache by the immutable mesh, never by a case ID.
  function state(r){
    let s=shells.get(r.mesh);
    if(!s){
      s={base:r.mesh.vertices,index:null};
      shells.set(r.mesh,s);
    }
    return s;
  }
  function queries(r){
    const s=state(r);
    let renewed=false;
    function build(){
      s.index=A.surfaceIndex(r.mesh,(a,b,c)=>((a|b|c)&1)===0);
      check(s.index,"Missing inner splint surface.");
    }
    if(!s.index)build();
    return (x,y,z,d)=>{
      try{return s.index(x,y,z,d)}
      catch(e){
        // A tree's work budget is shared by all prior strokes. Allow one
        // renewal per operation, still bounding degenerate-input work.
        if(renewed||!/Too many overlapping faces/.test(e.message))throw e;
        renewed=true;build();
        return s.index(x,y,z,d);
      }
    };
  }
  function wall(r,method="nearest"){
    const v=shell(r);
    check(method==="vertical"||method==="nearest","Choose vertical or nearest wall measurement.");
    const near=method==="nearest"?queries(r):null;
    const values=new Float32Array(v.length/3).fill(NaN);
    let min=Infinity,max=-Infinity,count=0;
    for(let i=0;i<v.length;i+=6){
      const height=v[i+5]-v[i+2];
      const d=near?near(v[i],v[i+1],v[i+5],height+1e-6):height;
      if(!finite(d))continue;
      const j=i/3+1;
      values[j]=d;count++;
      min=Math.min(min,values[j]);max=Math.max(max,values[j]);
    }
    return Object.defineProperty({values,min:count?min:NaN,max:count?max:NaN,count,coverage:count/r.edge.length,method,mode:"wall"},"source",{value:r.mesh});
  }
  function bite(r,opposing){
    shell(r);check(opposing?.vertices,"Load an aligned opposing arch to inspect the bite.");
    return Object.defineProperty({...A.clearance(r.mesh,opposing,r),mode:"gap"},"source",{value:r.mesh});
  }
  // At this XY, test the actual Z of triangles on the chosen surface.
  // Mixed-parity sidewall faces are never valid brush targets.
  function onSide(r,center,outer){
    if(!point(center)||r?.kind!=="splint")return false;
    const {vertices:v,triangles:t}=r.mesh,[x,y,z]=center;
    for(let j=0;j<t.length;j+=3){
      if(outer?!(t[j]&t[j+1]&t[j+2]&1):((t[j]|t[j+1]|t[j+2])&1))continue;
      const a=t[j]*3,b=t[j+1]*3,c=t[j+2]*3;
      if(x<Math.min(v[a],v[b],v[c])-1e-7||x>Math.max(v[a],v[b],v[c])+1e-7||
        y<Math.min(v[a+1],v[b+1],v[c+1])-1e-7||y>Math.max(v[a+1],v[b+1],v[c+1])+1e-7)continue;
      const u=v[b]-v[a],w=v[b+1]-v[a+1],p=v[c]-v[a],q=v[c+1]-v[a+1],det=u*q-w*p;
      if(Math.abs(det)<1e-14)continue;
      const s=((x-v[a])*q-(y-v[a+1])*p)/det,f=(u*(y-v[a+1])-w*(x-v[a]))/det;
      if(s< -1e-6||f< -1e-6||s+f>1+1e-6)continue;
      const h=v[a+2]+s*(v[b+2]-v[a+2])+f*(v[c+2]-v[a+2]);
      if(Math.abs(h-z)<=.001)return true;
    }
    return false;
  }
  const exterior=(r,center)=>onSide(r,center,true),interior=(r,center)=>onSide(r,center,false);
  function sample(r,map,center){
    const v=r?.mesh?.vertices;
    if(!point(center)||!v||map?.values?.length!==v.length/3)return NaN;
    const height=["fit","relief","lift"].includes(map.mode)?2:5;
    let best=Infinity,index=-1;
    for(let i=0;i<v.length;i+=6){
      const d=(v[i]-center[0])**2+(v[i+1]-center[1])**2+(v[i+height]-center[2])**2;
      if(d<best){best=d;index=i/3+1}
    }
    // Unknown coverage at the nearest vertex stays unknown.
    return index<0?NaN:map.values[index];
  }
  function finish(r,v,edit){
    const m=r.mesh,normal=S.fromTriangles(v,m.triangles,m.colors?.[0]||[202,236,242]);
    const mesh={...m,vertices:normal.vertices,normals:normal.normals,projected:normal.projected};
    let minThickness=Infinity,maxThickness=-Infinity,peak=-Infinity;
    for(let k=5;k<v.length;k+=6){
      const h=v[k]-v[k-3];peak=Math.max(peak,v[k]);
      minThickness=Math.min(minThickness,h);maxThickness=Math.max(maxThickness,h);
    }
    shells.set(mesh,state(r));
    return {...r,mesh,metrics:{...r.metrics,minThickness,maxThickness,outerPeak:peak},edit};
  }
  function resume(generated,final){
    const v=shell(generated),base=state(generated).base;
    check(final?.length===v.length,"Saved splint size differs from the generated surface.");
    let changed=0,maxChange=0;
    for(let i=0;i<v.length;i+=6){
      for(let k=0;k<5;k++)check(final[i+k]===base[i+k],"Saved edit changed the fitting surface or XY position.");
      const d=final[i+5]-base[i+5];
      check((!generated.edge[i/6]||d===0)&&finite(d)&&d<=8.00001&&final[i+5]-base[i+2]>=.09999,
        "Saved splint edit changed the rim or exceeded the editing limits.");
      if(d){changed++;maxChange=Math.max(maxChange,Math.abs(d))}
    }
    return changed?finish(generated,Float32Array.from(final),{mode:"resume",changed,maxChange}):generated;
  }
  // Round toward the previous height if float precision would overshoot.
  function toward(z,target){
    const dir=Math.sign(target-z);
    let next=Math.fround(target);
    if((next-target)*dir>0)next=Math.fround(target-dir*Math.max(1,Math.abs(target))*2**-23);
    return (next-z)*dir>0&&(next-target)*dir<=0?next:z;
  }
  // A mask has one flag per paired sample. It is separate from the mesh so
  // that painting protection cannot affect geometry, export or the base.
  function checkMask(r,mask){
    check(mask==null||mask instanceof Uint8Array&&mask.length===r.edge.length&&mask.every(x=>x<=1),
      "Use a protection mask from the current shell.");
  }
  function paintMask(r,{mode,center,radius=2,mask=null}={}){
    const v=shell(r);
    mask??=r.mask;
    checkMask(r,mask);
    check(mode==="protect"||mode==="unprotect","Choose protect or unprotect.");
    check(point(center)&&range(radius,.25,12),"Check protection center and radius.");
    const [x,y,h]=center,rr=radius*radius,value=mode==="protect"?1:0;
    let out=mask??new Uint8Array(r.edge.length),changed=0,count=0;
    for(let i=0,j=0;i<v.length;i+=6,j++){
      if(r.edge[j])continue;
      if(out[j]!==value&&(v[i]-x)**2+(v[i+1]-y)**2+(v[i+5]-h)**2<rr){
        if(out===mask)out=Uint8Array.from(mask);
        out[j]=value;changed++;
      }
      count+=out[j];
    }
    return {mask:out,changed,count};
  }
  function edit(r,mode,minWall,request,mask){
    const v=shell(r),base=state(r).base;
    mask??=r.mask;
    checkMask(r,mask);
    check(range(minWall,.1,5),"Set the wall floor from 0.1 to 5 mm.");
    let out,nearest,changed=0,maxChange=0,limited=0,masked=0;
    for(let i=0;i<v.length;i+=6){
      const k=i+5,z=v[k],want=request(i,z);
      if(!want)continue;
      check(finite(want),"Invalid surface displacement.");
      if(r.edge[i/6]){limited++;continue}
      if(mask?.[i/6]){masked++;continue}
      nearest??=queries(r);
      let delta=want;
      if(want<0){
        // Nearest distance to a fixed surface is 1-Lipschitz. Limiting
        // downward movement to the current surplus protects oblique walls
        // even when the nearest fitting triangle changes during the edit.
        const distance=nearest(v[i],v[i+1],z,minWall-want+1e-6);
        const available=Math.min(z-v[i+2],finite(distance)?distance:Infinity)-minWall;
        delta=-Math.max(0,Math.min(-want,available));
      }else{
        delta=Math.max(0,Math.min(want,base[k]+8-z));
      }
      let next=toward(z,z+delta);
      if(next>z){
        // At a deeply concave rim a different fitting patch might be above
        // the edited point. Do not bring an already thin point any closer.
        const end=nearest(v[i],v[i+1],next,minWall);
        if(finite(end)&&end<minWall){
          const before=nearest(v[i],v[i+1],z,minWall);
          if(!finite(before)||end<before)next=z;
        }
      }
      if(Math.abs(next-z)+1e-5<Math.abs(want))limited++;
      if(next===z)continue;
      out??=v.slice();out[k]=next;changed++;maxChange=Math.max(maxChange,Math.abs(next-z));
    }
    const info={changed,maxChange,limited,masked};
    return {result:changed?finish(r,out,{mode,...info}):r,...info};
  }
  function adapt(r,opposing,settings={}){
    return reduceByMap(r,bite(r,opposing),settings);
  }
  function reducePath(r,map,settings){
    check(map?.source===r.mesh&&map.route&&map.mode==="gap"&&map.count>0,"Run a movement sweep on the current splint before reducing.");
    return reduceByMap(r,map,settings);
  }
  function reduceByMap(r,map,{gap=.1,limit=.6,minWall=.5,mask=null}={}){
    check(range(gap,0,2)&&range(limit,0,2),"Set the bite target and pass limit from 0 to 2 mm.");
    let capped=0;
    const result=edit(r,"adapt",minWall,i=>{
      const d=map.values[i/3+1];
      if(!finite(d)||d>=gap)return 0;
      if(gap-d>limit+1e-5)capped++;
      return -Math.min(limit,gap-d);
    },mask);
    return {...result,capped,maxReduction:result.maxChange,coverage:map.coverage};
  }
  // One-ring average of exterior neighbors. Boundary points can guide
  // smoothing of their neighbors, but never move themselves.
  function average(r,oneSided){
    const {vertices:v,triangles:t}=r.mesh;
    const sum=new Float64Array(v.length/6),weight=new Float64Array(sum.length);
    function corner(a,b,c,ab,ac){
      if(!ab||!ac)return;
      let w=1;
      if(oneSided){
        // Mean-value coordinates reproduce a tilted plane even when a
        // neighboring edge ends at a fractional cut along the border.
        // Each face contributes tan(half angle) / distance to each edge.
        const x=v[3*b]-v[3*a],y=v[3*b+1]-v[3*a+1],u=v[3*c]-v[3*a],q=v[3*c+1]-v[3*a+1];
        const dot=x*u+y*q,cross=Math.abs(x*q-y*u);
        if(!cross)return;
        w=dot<0?(ab*ac-dot)/cross:cross/(ab*ac+dot);
      }
      sum[a>>1]+=w*(v[3*b+2]/ab+v[3*c+2]/ac);weight[a>>1]+=w*(1/ab+1/ac);
    }
    const dist=(a,b)=>Math.hypot(v[3*a]-v[3*b],v[3*a+1]-v[3*b+1]);
    for(let j=0;j<t.length;j+=3){
      const a=t[j],b=t[j+1],c=t[j+2];
      if(!(a&b&c&1))continue;
      const ab=dist(a,b),bc=dist(b,c),ca=dist(c,a);
      corner(a,b,c,ab,ca);corner(b,c,a,bc,ab);corner(c,a,b,ca,bc);
    }
    for(let j=0;j<sum.length;j++)sum[j]=weight[j]?sum[j]/weight[j]:v[6*j+5];
    return sum;
  }
  // A brush centered beside the fixed boundary must not create an
  // abrupt step between an edited vertex and the uneditable side face.
  function feather(r,line,band){
    if(!band||!line)return ()=>1;
    check(range(band,0,3)&&line.length>=3&&line.length<=256,"Check the border blending distance.");
    const cache=state(r),v=r.mesh.vertices;
    if(cache.line!==line){
      const distances=new Float32Array(r.edge.length).fill(-1);
      cache.line=line;cache.distances=distances;
    }
    return i=>{
      let d=cache.distances[i/6];
      if(d<0){
        let best=Infinity;
        const x=v[i],y=v[i+1];
        for(let h=0;h<line.length;h++){
          const [a,b]=line[h],[c,e]=line[(h+1)%line.length],u=c-a,w=e-b;
          const t=clamp(((x-a)*u+(y-b)*w)/(u*u+w*w||1),0,1);
          best=Math.min(best,(x-a-t*u)**2+(y-b-t*w)**2);
        }
        d=cache.distances[i/6]=Math.sqrt(best);
      }
      return fade(d/band);
    };
  }
  function brush(r,{mode,center,radius=2,strength=.15,minWall=.5,base=null,outline=null,taper=0,
    falloff="soft",pressure=1,mask=null}={}){
    const v=shell(r);
    check(["add","remove","smooth","restore","flatten","groove","polish","fill"].includes(mode),"Choose a splint sculpting tool.");
    check(point(center)&&range(radius,.25,12)&&range(strength,.01,1),"Check brush center, radius and strength.");
    check(["soft","firm","fine"].includes(falloff)&&range(pressure,0,1),"Check brush falloff and pressure.");
    const oneSided=mode==="polish"||mode==="fill";
    const mean=mode==="smooth"||oneSided?average(r,oneSided):null;
    if(mode==="restore"){
      base??=state(r).base;
      check(base.length===v.length&&base.every(finite),"Restore requires the generated splint vertices.");
    }
    const [x,y,h]=center,rr=radius*radius,weight=feather(r,outline,taper);
    return edit(r,mode,minWall,(i,z)=>{
      const d2=((v[i]-x)**2+(v[i+1]-y)**2+(z-h)**2)/rr;
      if(d2>=1)return 0;
      const t=1-Math.sqrt(d2);
      // A groove tapers to a point even at full pressure. Ordinary brushes
      // have a round center. Both fade to zero at the stroke boundary.
      const f=fade(t);
      const gain=mode==="groove"?(falloff==="firm"?t*Math.sqrt(t):falloff==="fine"?t**4:t*t):
        falloff==="firm"?f*(2-f):falloff==="fine"?f*f:f;
      let raw;
      if(mean){
        raw=mean[i/6]-z;
        if(oneSided&&(Math.abs(raw)<1e-6||(mode==="polish"?raw>0:raw<0)))return 0;
      }else raw=mode==="add"?strength:mode==="restore"?base[i+5]-z:mode==="flatten"?h-z:-strength;
      return (mode==="restore"?1:weight(i))*pressure*gain*clamp(raw,-strength,strength);
    },mask);
  }
  function frame(center,{angle=0,width=6,depth=6}={}){
    check(point(center)&&range(angle,-180,180)&&range(width,2,24)&&range(depth,2,24),
      "Choose a surface point and a 2–24 mm footprint with angle from -180 to 180 degrees.");
    const a=angle*Math.PI/180;
    return {c:Math.cos(a),s:Math.sin(a),w:width/2,d:depth/2};
  }
  function footprint(center,settings={}){
    const {c,s,w,d}=frame(center,settings),[x,y,z]=center;
    return [[-w,-d],[w,-d],[w,d],[-w,d]].map(([u,v])=>[x+c*u-s*v,y+s*u+c*v,z]);
  }
  function feature(r,options={}){
    const v=shell(r),{mode,center,height=1,minWall=.5}=options;
    const {c,s,w,d}=frame(center,options),[x,y,h]=center,weight=feather(r,options.outline,options.taper);
    check((mode==="ramp"||mode==="pad")&&range(height,.1,4),"Choose pad or ramp, height 0.1–4 mm.");
    return edit(r,mode,minWall,(i,z)=>{
      const dx=v[i]-x,dy=v[i+1]-y;
      const a=(dx*c+dy*s)/w,b=(-dx*s+dy*c)/d;
      if(Math.abs(a)>=1||Math.abs(b)>=1)return 0;
      // A level center and a rounded transition on all four sides. A ramp
      // rises along local +Y. Both tools add material only.
      const blend=fade((1-Math.abs(a))/.28)*fade((1-Math.abs(b))/.28);
      const target=h+height*(mode==="ramp"?clamp(.5+b/1.44,0,1):1);
      return weight(i)*blend*Math.max(0,target-z);
    },options.mask);
  }
  function preflight(r,opposing=null,{gap=.1,minWall=.5}={}){
    check(range(gap,0,2)&&range(minWall,.1,5),"Check the requested gap and wall floor.");
    const nearest=wall(r),vertical=wall(r,"vertical"),contacts=opposing?bite(r,opposing):null;
    let thin=0,thinRim=0,overlap=0,belowGap=0;
    for(let i=1;i<nearest.values.length;i+=2){
      if(nearest.values[i]<minWall-1e-5){thin++;if(r.edge[i>>1])thinRim++}
      if(contacts){
        if(contacts.values[i]<-1e-5)overlap++;
        if(contacts.values[i]<gap-1e-5)belowGap++;
      }
    }
    const warnings=[];
    if(nearest.coverage<1)warnings.push("Some fitting distances could not be evaluated.");
    if(thin)warnings.push(thin+" wall samples below the floor, including "+thinRim+" on the fixed rim.");
    if(!contacts)warnings.push("No opposing scan. Bite clearance was not checked.");
    else{
      if(!contacts.count)warnings.push("No overlapping bite samples. Check registration and insertion direction.");
      else if(contacts.coverage<.99999)warnings.push("Only "+(contacts.coverage*100).toFixed(1)+"% of the exterior has opposing samples.");
      if(belowGap)warnings.push(belowGap+" samples below the bite target, including "+overlap+" with vertical overlap.");
    }
    if(r.metrics?.estimated>0)warnings.push("The surface includes estimated heights. Inspect the scan border and any missing areas.");
    return {wall:nearest,vertical,bite:contacts,thin,thinRim,overlap,belowGap,warnings};
  }
  return Object.freeze({bite,wall,adapt,reducePath,brush,paintMask,feature,footprint,exterior,interior,sample,resume,preflight});
})();
if(typeof module!=="undefined")module.exports=CadSplintTools;
