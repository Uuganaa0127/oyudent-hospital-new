"use strict";
// Local relief is additional axial space above the generated seat. Store
// integer micrometres so undo, reload and erasing use the same reference.
const CadSplintRelief=(()=>{
  const node=typeof module!=="undefined";
  const S=node?require("./surface"):Surface,T=node?require("./cad-splint-tools"):CadSplintTools;
  const check=(ok,message)=>{if(!ok)throw Error(message)};
  const cap=1500;
  function summary(r){
    let count=0,max=0;
    for(const h of r.relief||[])if(h){count++;max=Math.max(max,h)}
    return {count,max:max/1000,protectedCount:r.mask?.reduce((n,b)=>n+b,0)||0};
  }
  function apply(p,field){
    const r=p.result,original=r.stock||p.base,base=original.slice(),v=r.mesh.vertices;
    check(field instanceof Uint16Array&&field.length===r.edge.length,"Invalid splint relief map.");
    const final=base.slice();
    let relieved=false,sculpted=false;
    for(let i=0;i<field.length;i++){
      const h=field[i],k=i*6;
      check(h<=cap&&(!h||(!r.edge[i]&&r.support[i])),"Relief exceeds the limit or changes the rim or an estimated sample.");
      if(h){
        relieved=true;
        base[k+2]+=h/1000;base[k+5]+=h/1000;
      }
      // Translate both surfaces together, carrying any previous outer
      // adjustments. The axial wall stays fixed. Oblique wall distances
      // and occlusion can change and must be measured again.
      final[k+2]=base[k+2];final[k+5]=base[k+5]+(v[k+5]-p.base[k+5]);
      if(final[k+5]!==base[k+5])sculpted=true;
    }
    const mesh=S.fromTriangles(base,r.mesh.triangles,[87,202,213]);
    const metrics={...r.metrics,minThickness:Infinity,maxThickness:0,outerPeak:-Infinity};
    for(let i=5;i<base.length;i+=6){
      const t=base[i]-base[i-3];
      metrics.minThickness=Math.min(metrics.minThickness,t);metrics.maxThickness=Math.max(metrics.maxThickness,t);
      metrics.outerPeak=Math.max(metrics.outerPeak,base[i]);
    }
    const generated={...r,mesh,metrics,edit:null,stock:relieved?original:null,relief:relieved?field:null};
    const result=sculpted?T.resume(generated,final):generated;
    return {...p,base:mesh.vertices,result,edited:sculpted||relieved};
  }
  function paint(p,{center,radius,amount,mode}){
    const r=p.result;
    check(r&&T.interior(r,center),"Pick a point on the fitting side.");
    check(Number.isFinite(radius)&&radius>=.5&&radius<=12&&Number.isFinite(amount)&&amount>=.01&&amount<=1&&
      ["relieve","eraseRelief"].includes(mode),"Check the relief brush.");
    const field=r.relief?.slice()||new Uint16Array(r.edge.length),v=r.mesh.vertices;
    let changed=0,limited=0;
    for(let i=0;i<field.length;i++){
      const k=i*6,d2=(v[k]-center[0])**2+(v[k+1]-center[1])**2+(v[k+2]-center[2])**2;
      if(d2>=radius*radius)continue;
      const t=1-Math.sqrt(d2)/radius;
      const step=Math.round(amount*1000*t*t*(3-2*t))*(mode==="relieve"?1:-1);
      if(!step)continue;
      if(r.edge[i]||!r.support[i]||r.mask?.[i]){limited++;continue}
      const next=Math.min(cap,Math.max(0,field[i]+step));
      if(next!==field[i]+step)limited++;
      if(next!==field[i]){field[i]=next;changed++}
    }
    return {project:changed?apply(p,field):p,changed,limited};
  }
  // Same-grid slope comparison only. Reconstruct the relieved reference
  // first, then replay the signed exterior deltas relative to that reference.
  // Never transfer the old fitting coordinates or an old nearest-wall index.
  function rebase(p,built){
    const from=p?.result,to=built?.result,n=from?.edge?.length;
    check(from?.kind==="splint"&&to?.kind==="splint"&&n>=3&&n<=40000,"Build both splint shells before keeping edits.");
    check(p.raw&&p.raw===built.raw&&p.scan&&p.scan===built.scan&&p.arch===built.arch&&p.axis===built.axis&&
      p.tilt?.length===2&&p.tilt.every((x,i)=>Number.isFinite(x)&&x===built.tilt?.[i]),
      "Edits require the same working scan, arch and insertion direction.");
    check(p.outline?.length>=3&&p.outline.length===built.outline?.length&&p.outline.every((a,i)=>
      Number.isFinite(a?.[0])&&Number.isFinite(a[1])&&a[0]===built.outline[i]?.[0]&&a[1]===built.outline[i][1]),
      "The border changed. Keep edits only on an identical outline.");
    check(!built.edited&&!to.relief&&!to.stock&&!to.mask,"Choose a freshly rebuilt shell before keeping edits.");
    for(const key of ["pitch","gap","thickness","flatness","smooth","edgeRound","blockSlope"]){
      const a=p.options?.[key],b=built.options?.[key];
      check(Number.isFinite(a)&&Number.isFinite(b)&&from.settings?.[key]===a&&to.settings?.[key]===b&&
        (key==="blockSlope"?a>=.5&&a<=8&&b>=.5&&b<=8:a===b),"Only block-out slope may change when keeping edits.");
    }
    const floor=p.checks?.minWall;
    check(Number.isFinite(floor)&&floor>=.1&&floor<=5&&floor===built.checks?.minWall,"Check the wall floor on both shells.");
    const v=from.mesh?.vertices,w=to.mesh?.vertices,faces=from.mesh?.triangles,other=to.mesh?.triangles;
    const mismatch="The paired grid, rim or scan support changed. Rebuild without transferring edits.";
    check([from.edge,to.edge,from.support,to.support].every(a=>a instanceof Uint8Array&&a.length===n)&&faces?.length===12*n-12&&
      other?.length===faces.length&&faces.every((j,i)=>Number.isInteger(j)&&j>=0&&j<2*n&&j===other[i]),mismatch);
    const {mask,relief,stock}=from;
    check(mask==null||mask instanceof Uint8Array&&mask.length===n&&mask.every((x,i)=>x<=1&&!(x&&from.edge[i])),
      "The protection mask does not match this shell.");
    check(relief==null?!stock:relief instanceof Uint16Array&&relief.length===n&&stock?.length===6*n,
      "The relief map no longer matches its original reference.");
    for(const a of [p.base,built.base,v,w,stock||p.base]){
      check(a instanceof Float32Array&&a.length===6*n&&a.every(Number.isFinite),"Invalid shell coordinates. Rebuild from the scan.");
    }
    let sculpted=false;
    for(let i=0;i<n;i++){
      const k=6*i;
      check(from.edge[i]===to.edge[i]&&from.edge[i]<=1&&from.support[i]===to.support[i]&&from.support[i]<=1&&
        v[k]===v[k+3]&&v[k+1]===v[k+4]&&w[k]===w[k+3]&&w[k+1]===w[k+4]&&
        v[k]===w[k]&&v[k+1]===w[k+1]&&w[k+5]>w[k+2]&&p.base[k+5]>p.base[k+2],mismatch);
      for(let j=k;j<k+6;j++){
        check(w[j]===built.base[j]&&(j===k+5||v[j]===p.base[j]),"Unexpected changes to the shell reference or fitting side.");
        if(stock)check(p.base[j]===Math.fround(stock[j]+(j===k+2||j===k+5?relief[i]/1000:0)),
          "The relief no longer matches the fitting reference.");
      }
      const delta=v[k+5]-p.base[k+5];
      check((!from.edge[i]||!delta)&&delta<=8.00001&&v[k+5]-v[k+2]>=.09999,"Existing edits exceed the rim or wall limits.");
      if(delta)sculpted=true;
    }
    const q=relief?apply(built,relief.slice()):built;
    let result=q.result;
    if(sculpted){
      const final=q.base.slice();
      for(let k=5;k<final.length;k+=6){
        final[k]+=v[k]-p.base[k];
        check(final[k]-q.base[k-3]>=.09999&&final[k]-q.base[k]<=8.00001,
          "The new slope leaves too little room for the exterior edits. Try another slope or rebuild without edits.");
      }
      result=T.resume(q.result,final);
    }
    if(result!==to){
      // A fixed vertical wall does not ensure the oblique wall stays thick.
      // Test the final position against fresh stock and, for a sculpted
      // shell, the relieved baseline. A pre-existing thin site may improve.
      const original=T.wall(to).values,after=T.wall(result).values;
      const relieved=sculpted&&relief?T.wall(q.result).values:original;
      let violations=0;
      for(let j=1;j<after.length;j+=2){
        const limit=Math.min(floor,Math.max(original[j],relieved[j]));
        check(Number.isFinite(limit)&&Number.isFinite(after[j]),"Incomplete wall measurements. Cannot keep these edits.");
        if(after[j]<limit-1e-5)violations++;
      }
      check(!violations,"Keeping edits would create or worsen thin walls at "+violations+
        (violations===1?" site.":" sites.")+" Try another slope or rebuild without edits.");
    }
    if(mask)result={...result,mask:mask.slice()};
    return result===q.result?q:{...q,result,edited:q.edited||sculpted};
  }
  function map(r,mode){
    check(mode==="lift"||mode==="relief","Choose an axial lift or relief map.");
    const values=new Float32Array(2*r.edge.length);
    let min=Infinity,max=-Infinity,count=0;
    for(let i=0;i<r.edge.length;i++){
      const h=mode==="lift"?r.lift[i]:r.support[i]?(r.relief?.[i]||0)/1000:NaN;
      values[2*i]=values[2*i+1]=h;
      if(Number.isFinite(h)){count++;min=Math.min(min,values[2*i]);max=Math.max(max,values[2*i])}
    }
    return {mode,values,min,max,count,coverage:count/r.edge.length};
  }
  // Three hexadecimal digits per pair, at most 120 kB of case metadata.
  // A set high bit protects the pair against sculpt, relief and bite cuts.
  function encode(r){
    if(!r?.relief&&!r?.mask)return null;
    let packed="";
    for(let i=0;i<r.edge.length;i++){
      const h=r.relief?.[i]||0,lock=r.mask?.[i]||0;
      packed+=(h+2048*lock).toString(16).padStart(3,"0");
    }
    return packed;
  }
  function decode(p,packed){
    const n=p.result.edge.length;
    check(typeof packed==="string"&&packed.length===3*n&&/^[0-9a-f]+$/.test(packed),"Damaged splint edit map.");
    const field=new Uint16Array(n),mask=new Uint8Array(n);
    for(let i=0;i<n;i++){
      const bits=parseInt(packed.slice(3*i,3*i+3),16);
      field[i]=bits&2047;mask[i]=bits>>11;
      check(!mask[i]||!p.result.edge[i],"Invalid protection on the fixed rim.");
    }
    const q=field.some(Boolean)?apply(p,field):p;
    return mask.some(Boolean)?{...q,result:{...q.result,mask}}:q;
  }
  return Object.freeze({summary,paint,apply,rebase,map,encode,decode});
})();
if(typeof module!=="undefined")module.exports=CadSplintRelief;
