"use strict";
// A brush works on consecutive inner/outer pairs in the generation frame.
// Only the outer height changes. Each undo state retains the same numerical
// displacement limits, measured from the unedited model, in millimetres.
const RestorationEdits=(()=>{
  const renderer=typeof module==="undefined"?Surface:require("./surface.js");
  const originals=new WeakMap();
  const check=(ok,message)=>{if(!ok)throw Error(message)};
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));

  // Diffuse along the outer triangle edges on one tooth. Only use projected
  // edge lengths for weights, so a tall isolated peak can still be smoothed.
  // A pass always reads a snapshot, independent of face traversal order.
  function smooth(mesh,anatomy,axis,influence,strength){
    const {vertices:v,triangles:t}=mesh,n=influence.length;
    const {weight,unit}=anatomy;
    const sum=new Float64Array(n),mass=new Float64Array(n);
    const h=Float64Array.from({length:n},(_,i)=>v[6*i+3+axis]);
    const other=axis===1?2:1;
    function edge(i,j){
      if(!influence[i]||!weight[j]||(unit&&unit[i]!==unit[j]))return;
      const a=i*6+3,b=j*6+3;
      const w=1/Math.max(.001,(v[a]-v[b])**2+(v[a+other]-v[b+other])**2);
      sum[i]+=w*h[j];mass[i]+=w;
    }
    const iterations=Math.min(8,Math.ceil(strength/.05));
    for(let pass=0;pass<iterations;pass++){
      sum.fill(0);mass.fill(0);
      for(let k=0;k<t.length;k+=3){
        const a=t[k],b=t[k+1],c=t[k+2];
        if(!(a&b&c&1))continue;
        edge(a>>1,b>>1);edge(b>>1,c>>1);edge(c>>1,a>>1);
      }
      for(let i=0;i<n;i++)if(mass[i])h[i]+=.65*(sum[i]/mass[i]-h[i]);
    }
    return h;
  }

  function apply(result,options={}){
    const {mode,center,radius=2,strength=.15,unit=null}=options;
    const {mesh,anatomy,kind}=result||{},v=mesh?.vertices;
    const facial=kind==="veneer",axis=facial?1:2,other=facial?2:1;
    const count=facial?1:anatomy?.teeth?.length;
    check(["veneer","bridge","rpd"].includes(kind)&&v?.length>=24&&v.length%6===0&&
      mesh.moving?.length===v.length/3&&mesh.triangles?.length>=12&&mesh.triangles.length%3===0&&mesh.colors?.length&&
      count>0&&anatomy?.weight?.length===v.length/6&&(facial||anatomy.unit?.length===v.length/6),
      "Generate a restoration before editing.");
    check(["add","remove","smooth","height"].includes(mode),"Unknown edit tool.");
    check(unit===null||(Number.isInteger(unit)&&unit>=0&&unit<count),"Select a tooth in this design.");
    const global=mode==="height";
    check(Number.isFinite(strength)&&Math.abs(strength)<=1.5&&(global||strength>0),"Invalid edit strength.");
    if(!global){
      check(center?.length===3&&[center[0],center[1],center[2]].every(Number.isFinite),"Select a point on the outer surface.");
      check(Number.isFinite(radius)&&radius>=.2&&radius<=12,"Invalid brush radius.");
    }
    const original=originals.get(mesh)||v,n=v.length/6;
    const direction=facial?Math.sign(v[axis+3]-v[axis]):1;
    for(let i=0;i<mesh.triangles.length;i++){
      const j=mesh.triangles[i];
      check(Number.isInteger(j)&&j>=0&&j<n*2,"Invalid restoration triangle.");
    }
    const influence=new Float32Array(n);
    for(let k=0;k<n;k++){
      const i=k*6,a=i+axis,b=a+3,delta=v[b]-v[a];
      const id=facial?0:anatomy.unit[k],w=anatomy.weight[k];
      check(Number.isFinite(delta)&&Number.isFinite(v[i])&&Number.isFinite(v[i+other])&&
        v[i]===v[i+3]&&v[i+other]===v[i+other+3]&&delta*direction>0&&
        Number.isFinite(w)&&w>=0&&w<=1&&Number.isInteger(id)&&id>=-1&&id<count,
        "Invalid restoration surface.");
      if(id<0||!w||(unit!==null&&unit!==id))continue;
      if(global){influence[k]=w;continue}
      const r2=((v[i+3]-center[0])**2+(v[i+4]-center[1])**2+(v[i+5]-center[2])**2)/(radius*radius);
      if(r2<1)influence[k]=w*(1-r2)**2;
    }
    const target=mode==="smooth"?smooth(mesh,anatomy,axis,influence,strength):null;
    const out=v.slice();
    let changed=0,maxChange=0;
    for(let k=0;k<n;k++){
      if(!influence[k])continue;
      const i=k*6+axis,j=i+3;
      const gap=original[j]-original[i],sign=Math.sign(gap);
      const adjustment=target?clamp(target[k]-v[j],-strength,strength):
        sign*(mode==="remove"?-strength:strength);
      // Bound repeated strokes and taper them near thin borders. This is a
      // topology guard, not a claim of material strength or clinical fit.
      const limit=Math.min(.5*Math.abs(gap),facial?.75:1.5)*anatomy.weight[k];
      out[j]=original[j]+clamp(v[j]-original[j]+influence[k]*adjustment,-limit,limit);
      const move=Math.abs(out[j]-v[j]);
      if(move>0){changed++;maxChange=Math.max(maxChange,move)}
    }
    if(!changed)return result;
    const edited=renderer.fromTriangles(out,mesh.triangles,mesh.colors[0]);
    edited.moving.set(mesh.moving);
    if(mesh.crownTone){edited.crownTone=mesh.crownTone.slice();edited.tone=mesh.tone.slice()}
    edited.colors=mesh.colors.map(color=>color.slice());
    originals.set(edited,original);
    return {...result,mesh:edited,edit:{mode,unit,changed,maxChange}};
  }
  // Rebuild the topology and edit mask from the scan. A saved project may
  // change only the same exterior coordinate as the model and brush.
  function resume(result,base,final){
    const {mesh,anatomy,kind}=result,v=mesh.vertices,facial=kind==="veneer",axis=facial?1:2;
    check(base?.length===v.length&&final?.length===v.length&&base.every(Number.isFinite)&&
      final.every(Number.isFinite),"Invalid saved restoration.");
    for(let i=0;i<v.length;i+=6){
      const j=i+3+axis,thickness=v[j]-v[i+axis],gap=base[j]-base[i+axis];
      const w=anatomy.weight[i/6],eps=1e-6+Math.abs(v[j])*2e-7;
      for(let k=i;k<i+6;k++)if(k!==j||!w)
        check(base[k]===v[k]&&final[k]===v[k],"Saved edits changed a protected surface.");
      check(Math.abs(v[j]-base[j])<=Math.min(facial?.18:.46,.3*Math.abs(thickness))*w+eps&&
        Math.abs(final[j]-base[j])<=Math.min(.5*Math.abs(gap),facial?.75:1.5)*w+eps&&
        (final[j]-v[i+axis])*thickness>0,"Saved edits exceed the brush limits.");
    }
    const restored=renderer.fromTriangles(final,mesh.triangles,mesh.colors[0]);
    restored.moving.set(mesh.moving);
    restored.colors=mesh.colors;
    if(mesh.crownTone){restored.crownTone=mesh.crownTone;restored.tone=mesh.tone}
    originals.set(restored,base);
    return {...result,mesh:restored};
  }
  return Object.freeze({apply,resume});
})();
if(typeof module!=="undefined")module.exports=RestorationEdits;
