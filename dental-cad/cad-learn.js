"use strict";

// Offline technician preferences. An example is explicitly taught from a
// reviewed design. Store quantized shape descriptors, design settings and
// (for crowns) a small correction field. Never store the arch, finish line,
// absolute XYZ, a file/case identifier, notes, model names, or user text.
const CadLearn=(()=>{
  const crown=typeof module==="undefined"?CadCrown:require("./cad-crown");
  const types=["crown","bridge","rpd","veneer"];
  const version=1,limit=128,side=9,coefficients=side*side;
  const check=(ok,msg="Invalid or unsupported local style model.")=>{if(!ok)throw Error(msg)};
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
  const integer=(x,a,b)=>Number.isInteger(x)&&x>=a&&x<=b;
  const quantize=(x,s=1)=>Math.round(x*s)||0;
  const family=i=>i<=2?1:i===3?2:i<=5?3:4;
  const supported=p=>types.includes(p?.kind);
  const empty=()=>({version,rows:[]});
  const none=()=>({options:{},count:0,sculpt:null});
  const same=(a,b)=>a.length===b.length&&a.every((n,i)=>n===b[i]);

  // First 8 integers: practice flag, restoration, jaw, ordinal, units,
  // diameter/span and height in quarters of a millimetre, aspect percentage.
  // Crown targets: height/width/relief in hundredths, then signed micrometres.
  // Other targets: exterior thickness in hundredths of a millimetre.
  function validate(state){
    check(state&&typeof state==="object"&&Object.keys(state).length===2&&
      Object.hasOwn(state,"version")&&Object.hasOwn(state,"rows")&&state.version===version);
    const src=state.rows;
    check(Array.isArray(src)&&src.length<=limit&&Object.keys(src).length===src.length);
    const out=empty();
    for(const a of src){
      check(Array.isArray(a)&&(a.length===9||a.length===11+coefficients)&&Object.keys(a).length===a.length);
      const [practice,type,jaw,ordinal,units,width,height,aspect,x,y,z]=a;
      check(integer(practice,0,1)&&integer(type,0,3)&&integer(jaw,0,1)&&integer(ordinal,1,8));
      if(type===0){
        check(a.length===11+coefficients&&units===1&&integer(width,1,72)&&integer(height,0,100)&&
          integer(aspect,1,100)&&integer(x,50,250)&&integer(y,95,115)&&integer(z,50,150));
        for(let i=11;i<a.length;i++)check(integer(a[i],-180,180));
      }else{
        check(a.length===9&&integer(x,30,300)&&height===0&&aspect===0);
        if(type===3)check(units===1&&width===0);
        else check(integer(units,type===1?3:1,type===1?6:8)&&integer(width,1,720));
      }
      check(!out.rows.some(row=>same(row,a)),"Duplicate example in the style model.");
      out.rows.push(a.map(v=>v||0));
    }
    return out;
  }
  function stats(state){
    const {rows}=validate(state),practice=rows.filter(a=>a[0]).length;
    return {count:rows.length,practice,local:rows.length-practice};
  }
  function undo(state){
    const out=validate(state);
    out.rows.pop();
    return out;
  }

  // Descriptors intentionally ignore placement, rotation, and left/right.
  function features(p,training=false){
    const {kind,tooth,options,trace,sites}=p,type=types.indexOf(kind);
    check(type>=0&&Number.isInteger(tooth)&&/^[1-4][1-8]$/.test(String(tooth))&&options,
      "Use a numbered crown, veneer, bridge or partial denture.");
    let width=0,height=0,aspect=0,units=1;
    if(kind==="crown"){
      if(trace){
        const {ring,center,profiles}=trace;
        check(ring?.length===96&&center?.length>=2&&Number.isFinite(profiles?.[0]?.[0]),
          "Review the margin before teaching this crown.");
        const r=ring.map(([x,y])=>Math.hypot(x-center[0],y-center[1])).sort((a,b)=>a-b);
        const depths=ring.map(q=>profiles[0][0]-q[2]).sort((a,b)=>a-b);
        check(r.every(x=>Number.isFinite(x)&&x>0)&&depths.every(Number.isFinite),"Check the crown preparation.");
        width=clamp(quantize(r[48],8),1,72);
        height=clamp(quantize(depths[48],4),0,100);
        aspect=clamp(quantize(r[9]/r[86],100),1,100);
      }else check(!training,"Review the margin before teaching this crown.");
    }else if(kind!=="veneer"){
      units=options.units;
      check(integer(units,type===1?3:1,type===1?6:8),"Check the span unit count.");
      if(sites?.length===2){
        const [a,b]=sites,d=Math.hypot(a[0]-b[0],a[1]-b[1]);
        check(Number.isFinite(d)&&d>0,"Check the span support points.");
        width=clamp(quantize(d,4),1,720);
      }else check(!training,"Mark both supports before teaching a span.");
    }
    return [p.demo||p.sample?1:0,type,tooth>=30?1:0,tooth%10,units,width,height,aspect];
  }

  // Map the occlusal table to a unit disk in the proposed anatomy's axes.
  // Each vertex touches 4 control points in a 9 by 9 bilinear lattice.
  // No wall, rim or intaglio vertex is sampled or written by this loop.
  function cap(p,visit){
    const {outerStart,mesh,rimCount:n}=p.result;
    const angle=(p.options.angle??0)*Math.PI/180,flip=p.options.mirror?-1:1;
    const bands=48,start=outerStart+24*n,last=start+(bands-1)*n,mid=(side-1)/2;
    check(n===96&&outerStart===bands*n+1&&mesh.vertices.length===3*(last+1)&&Number.isFinite(angle),
      "Unsupported crown geometry for style learning.");
    const ids=new Int32Array(4),basis=new Float64Array(4);
    for(let j=start;j<=last;j++){
      const t=2*Math.PI*((j-start)%n)/n-angle;
      const r=(bands-1-Math.floor((j-start)/n))/bands;
      const x=mid*(1+flip*r*Math.cos(t)),y=mid*(1+r*Math.sin(t));
      const ix=Math.floor(x),iy=Math.floor(y),u=x-ix,v=y-iy;
      ids[0]=ix+side*iy;ids[1]=ids[0]+1;ids[2]=ids[0]+side;ids[3]=ids[2]+1;
      basis[0]=(1-u)*(1-v);basis[1]=u*(1-v);basis[2]=(1-u)*v;basis[3]=u*v;
      visit(j*3+2,r,ids,basis);
    }
  }

  // Weighted ridge regression of final-minus-generated surface height.
  // Polar rings have many vertices near their centre. Weight samples by
  // radius so this density doesn't dominate the fit. A small diagonal
  // penalty keeps unsupported cells close to zero. Cholesky solves the
  // resulting positive definite 81 by 81 system on the local CPU.
  function residual(p){
    const n=coefficients,gram=new Float64Array(n*n),rhs=new Float64Array(n);
    const v=p.result.mesh.vertices;
    let min=0,max=0;
    cap(p,(k,r,ids,basis)=>{
      const delta=v[k]-p.base[k];
      check(Number.isFinite(delta)&&Math.abs(delta)<1.501,"Invalid crown correction.");
      const target=clamp(delta,-.18,.18);
      min=Math.min(min,target);max=Math.max(max,target);
      for(let a=0;a<4;a++){
        const i=ids[a],w=basis[a]*Math.max(.08,r);
        rhs[i]+=w*target;
        for(let b=0;b<=a;b++)gram[i*n+ids[b]]+=w*basis[b];
      }
    });
    if(Math.max(-min,max)<.0005)return Array(n).fill(0);
    for(let i=0;i<n;i++){
      gram[i*n+i]+=.18;
      for(let j=0;j<=i;j++){
        let a=gram[i*n+j];
        for(let k=0;k<j;k++)a-=gram[i*n+k]*gram[j*n+k];
        gram[i*n+j]=i===j?Math.sqrt(a):a/gram[j*n+j];
      }
      for(let j=0;j<i;j++)rhs[i]-=gram[i*n+j]*rhs[j];
      rhs[i]/=gram[i*n+i];
    }
    for(let i=n-1;i>=0;i--){
      for(let j=i+1;j<n;j++)rhs[i]-=gram[j*n+i]*rhs[j];
      rhs[i]/=gram[i*n+i];
      check(Number.isFinite(rhs[i]));
    }
    // Avoid an opposite-sign ripple around a one-sided brush stroke.
    return Array.from(rhs,x=>quantize(clamp(x,min,max),1000));
  }

  function add(state,p){
    const next=validate(state);
    check(supported(p)&&p.result?.kind===p.kind&&p.result.mesh?.vertices?.length&&
      p.base?.length===p.result.mesh.vertices.length,"Generate and review a restoration before teaching a style.");
    const a=features(p,true),o=p.options;
    const setting=(key,lo,hi)=>{
      check(Number.isFinite(o[key])&&o[key]>=lo&&o[key]<=hi,"Check the design settings.");
      a.push(quantize(o[key],100));
    };
    if(p.kind==="crown"){
      setting("extra",.5,2.5);setting("scale",.95,1.15);setting("detail",.5,1.5);
      a.push(...residual(p));
    }else setting("thickness",.3,3);
    check(!next.rows.some(row=>same(row,a)),
      "Already taught this style. Undo the last example to replace it.");
    check(next.rows.length<limit,"Style model is full. Export a backup, then reset or undo an example.");
    next.rows.push(a);
    return validate(next);
  }

  // Nonparametric regression with Gaussian distance weights. Never mix
  // practice and local-file examples or restoration types. Ordinals are
  // pooled within the same anatomical family. This support count describes
  // examples that contributed, not clinical confidence or measured accuracy.
  function predict(state,p){
    const {rows}=validate(state);
    if(!rows.length||!supported(p))return none();
    const q=features(p),isCrown=p.kind==="crown",means=new Float64Array(isCrown?3+coefficients:1);
    let count=0,mass=0;
    for(const a of rows){
      if(a[0]!==q[0]||a[1]!==q[1])continue;
      const single=isCrown||p.kind==="veneer";
      if(single&&family(q[3])!==family(a[3]))continue;
      let d=(q[2]===a[2]?0:.72)+(single?((q[3]-a[3])*.65)**2:((q[4]-a[4])*.85)**2);
      if(q[5]&&a[5]){
        d+=((q[5]-a[5])/(isCrown?6:28))**2;
        if(isCrown)d+=((q[6]-a[6])/9)**2+((q[7]-a[7])/20)**2;
      }
      if(d>9)continue;
      const weight=Math.exp(-.5*d);
      mass+=weight;count++;
      for(let i=0;i<means.length;i++)means[i]+=weight*a[8+i];
    }
    if(!count)return none();
    // Shrink sparse / distant observations toward the current settings.
    // Bound a proposal relative to the operator's starting point, then
    // snap it to the input steps understood by the studio.
    const options={},prior=.22;
    const target=(key,i,step,maxShift,lo,hi)=>{
      const current=p.options[key];
      check(Number.isFinite(current)&&current>=lo&&current<=hi,"Check the starting design settings.");
      const change=(means[i]/100-mass*current)/(mass+prior);
      const estimate=current+clamp(change,-maxShift,maxShift);
      options[key]=clamp(Math.round(100*estimate/step)*step/100,lo,hi);
    };
    let sculpt=null;
    if(isCrown){
      target("extra",0,5,.25,.5,2.5);
      target("scale",1,1,.04,.95,1.15);
      target("detail",2,5,.2,.5,1.5);
      const field=Array.from(means.subarray(3),v=>quantize(v/(mass+prior))/1000);
      if(field.some(v=>Math.abs(v)>=.001))sculpt=field;
    }else target("thickness",0,5,.15,.3,3);
    return {options,count,sculpt};
  }

  // Apply only to a fresh proposal. Ask the original editing engine for
  // each vertex's allowable travel. Reuse the normal resume guard so that
  // the p.base buffer and clinical surfaces remain byte-identical.
  function apply(p,preferred){
    const field=preferred?.sculpt;
    if(!field||p.kind!=="crown"||p.sculpted)return p;
    check(Array.isArray(field)&&field.length===coefficients,"Invalid learned surface.");
    for(const x of field)check(Number.isFinite(x)&&Math.abs(x)<=.18,"Invalid learned surface.");
    const result=p.result,v=result?.mesh?.vertices;
    check(result?.kind==="crown"&&v?.length&&p.base?.length===v.length,
      "Generate a crown proposal before applying its style.");
    const center=Array.from(v.slice(-3)),out=v.slice();
    const bound=mode=>crown.apply(result,{mode,center,radius:12,strength:1.5}).mesh.vertices;
    const lo=bound("remove"),hi=bound("add");
    let changed=0,maxChange=0;
    cap(p,(k,r,ids,basis)=>{
      let z=0;
      for(let i=0;i<4;i++)z+=field[ids[i]]*basis[i];
      const weight=clamp((1-r)/.16,0,1);
      const shift=z*weight*weight*(3-2*weight);
      out[k]=v[k]+clamp(shift,.45*(lo[k]-v[k]),.45*(hi[k]-v[k]));
      if(out[k]!==v[k]){changed++;maxChange=Math.max(maxChange,Math.abs(out[k]-v[k]))}
    });
    if(!changed)return p;
    const edited=crown.resume(result,p.base,out);
    return {...p,sculpted:true,result:{...edited,edit:{mode:"style",changed,maxChange}}};
  }
  return Object.freeze({empty,validate,stats,add,undo,predict,apply,limit});
})();
if(typeof module!=="undefined")module.exports=CadLearn;
