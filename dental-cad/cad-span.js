"use strict";
// Occlusal relief from one measured tooth per unit. The span generator owns
// the axial frame, fitting surface, connectors, saddle and clasp geometry.
const CadSpan=(()=>{
  const node=typeof module!=="undefined";
  const crown=node?require("./cad-crown"):CadCrown;
  const surface=node?require("./surface"):Surface;
  const side=41,mid=(side-1)/2,full=97;
  const check=(ok,message)=>{if(!ok)throw Error(message)};
  const ramp=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t)};
  const donorParams=Object.freeze({
    blend:["Relief blend",0,1.5,.05,1,"x"],
    angle:["Rotate relief",-180,180,1,0,"°"],
    scaleMD:["Width · MD",.75,1.25,.01,1,"x"],
    scaleBL:["Depth · BL",.75,1.25,.01,1,"x"],
    shiftMD:["Shift · MD",-1.5,1.5,.05,0,"mm"],
    shiftBL:["Shift · BL",-1.5,1.5,.05,0,"mm"]
  });

  function reduced({version,width,depth,coverage,heights}){
    check(version===2&&[width,depth].every(n=>Number.isFinite(n)&&n>=2&&n<=24)&&
      Array.isArray(heights)&&heights.length===side*side,"Invalid span tooth profile.");
    let total=0,core=0,visible=0,lo=Infinity,hi=-Infinity;
    for(let i=0;i<heights.length;i++){
      const z=heights[i];
      check(z===null||Number.isInteger(z)&&Math.abs(z)<=4000,"Invalid tooth profile sample.");
      if(z!==null)total++;
      if((i%side-mid)**2+(Math.floor(i/side)-mid)**2<=(.62*mid)**2){
        core++;
        if(z!==null){visible++;lo=Math.min(lo,z);hi=Math.max(hi,z)}
      }
    }
    check(coverage===total/heights.length&&coverage>=.36&&visible>=core*.8&&hi-lo>=10,
      "Insufficient measured relief on this tooth.");
    // JSON serializes negative zero as zero. Normalize the quantized grid
    // before storing it so the exact profile is stable after reopening.
    return {version,width,depth,coverage,heights:heights.map(h=>h===0?0:h)};
  }

  // Average an approximately one-pixel Gaussian footprint before reducing
  // the source grid. Missing cells are not zero-height observations.
  function compact(reference){
    if(reference?.version===2)return reduced(reference);
    const {width,depth,heights}=crown.validateReference(reference);
    const taps=Array.from({length:side},(_,i)=>{
      const x=i*(full-1)/(side-1),row=[];
      for(let j=Math.max(0,Math.ceil(x-2.5));j<=Math.min(full-1,x+2.5);j++)
        row.push([j,Math.exp(-.5*(j-x)**2)]);
      return row;
    });
    const out=[];
    for(const row of taps)for(const col of taps){
      let weight=0,mass=0,value=0;
      for(const [y,a] of row)for(const [x,b] of col){
        const z=heights[y*full+x],w=a*b;
        mass+=w;
        if(z!==null){value+=z*w;weight+=w}
      }
      out.push(weight>=mass*.45?Math.round(value/weight):null);
    }
    const coverage=out.filter(n=>n!==null).length/out.length;
    return reduced({version:2,width,depth,coverage,heights:out});
  }

  function validate(donors,units){
    check(Number.isInteger(units)&&units>=1&&units<=8&&donors&&typeof donors==="object"&&
      !Array.isArray(donors),"Invalid span tooth selection.");
    const result={};
    for(const key of Object.keys(donors)){
      check(/^[0-7]$/.test(key)&&Number(key)<units,"Select a tooth inside this span.");
      const {reference,mirror=false,name,fdi}=donors[key]||{};
      check(typeof name==="string"&&name.trim().length>0&&name.length<=112&&!/[\u0000-\u001f\u007f]/.test(name)&&
        typeof mirror==="boolean"&&(typeof fdi==="string"||Number.isInteger(fdi))&&/^[1-4][1-8]$/.test(String(fdi)),
        "Invalid tooth library label, mirror setting or FDI number.");
      result[key]={reference:compact(reference),mirror,name:name.trim(),fdi:Number(fdi)};
      // Retain explicit values only. The implicit settings of saved library
      // teeth from earlier releases reproduce their exact original surfaces.
      for(const [setting,[label,min,max]] of Object.entries(donorParams)){
        const value=donors[key][setting];
        if(value===undefined)continue;
        check(Number.isFinite(value)&&value>=min&&value<=max,"Check "+label+" for span unit "+(Number(key)+1)+".");
        result[key][setting]=value;
      }
    }
    return result;
  }

  function field({reference,mirror,blend=1,angle=0,scaleMD=1,scaleBL=1,shiftMD=0,shiftBL=0},tooth){
    const {heights,width,depth}=reference;
    const central=heights.filter((h,i)=>h!==null&&
      (i%side-mid)**2+(Math.floor(i/side)-mid)**2<=(.62*mid)**2).sort((a,b)=>a-b);
    const datum=central[Math.floor(.5*central.length)];
    const scale=Math.max(.65,Math.min(1.25,Math.sqrt(tooth.width*tooth.height/(width*depth))));
    const transformed=angle!==0||scaleMD!==1||scaleBL!==1||shiftMD!==0||shiftBL!==0;
    const rad=angle*Math.PI/180,c=Math.cos(rad),s=Math.sin(rad);
    // The connector starts at |u|=.71 on a bridge. Keep a smooth fixed
    // strip on each side, independently of the generated brush mask.
    return (u,v)=>{
      let edge=ramp((.71-Math.abs(u))/.2)*ramp((.91-Math.abs(v))/.23);
      if(!edge)return 0;
      if(transformed){
        // Map a sample in the fitted tooth back to the donor. Rotate in mm,
        // so a wide molar and a slim premolar have the same rotation angle.
        const dx=u*tooth.width*.5-shiftMD,dy=v*tooth.height*.5-shiftBL;
        u=2*(dx*c+dy*s)/(tooth.width*scaleMD);
        v=2*(dy*c-dx*s)/(tooth.height*scaleBL);
        const extent=Math.max(Math.abs(u),Math.abs(v));
        if(extent>=1)return 0;
        edge*=ramp((1-extent)/.09);
      }
      const x=mid*(1+(mirror?-u:u)),y=mid*(1+v);
      const a=Math.min(side-2,Math.floor(x)),b=Math.min(side-2,Math.floor(y));
      let sum=0,mass=0;
      for(let j=b;j<=b+1;j++)for(let i=a;i<=a+1;i++){
        const z=heights[j*side+i];
        if(z===null)continue;
        const w=(1-Math.abs(i-x))*(1-Math.abs(j-y));
        sum+=w*(z-datum);mass+=w;
      }
      if(!mass)return 0;
      // A projected wall cannot cut an unbounded trench in the table.
      return .82*edge*ramp(mass)*Math.tanh(scale*sum/(820*mass))*blend;
    };
  }

  function apply(result,donors){
    const {kind,mesh,anatomy}=result||{},v=mesh?.vertices,n=v?.length/6;
    check((kind==="bridge"||kind==="rpd")&&Number.isInteger(n)&&n>0&&anatomy?.teeth?.length&&
      [anatomy.unit,anatomy.weight,anatomy.u,anatomy.v].every(a=>a?.length===n),
      "Generate a bridge or partial denture before assigning tooth profiles.");
    const source=validate(donors,anatomy.teeth.length),keys=Object.keys(source);
    if(!keys.length)return result;
    const fields=keys.map(k=>[Number(k),field(source[k],anatomy.teeth[k])]);
    const out=v.slice(),readers=new Map(fields),changes={};
    for(const key of keys)changes[key]=0;
    for(let i=0;i<n;i++){
      const unit=anatomy.unit[i],read=readers.get(unit),w=anatomy.weight[i];
      if(!read||!w||mesh.moving[2*i+1]!==0)continue;
      const z=i*6+5,thickness=v[z]-v[z-3];
      check(thickness>0&&Number.isFinite(thickness)&&w>0&&w<=1&&
        Number.isFinite(anatomy.u[i])&&Number.isFinite(anatomy.v[i]),"Invalid span surface.");
      const delta=w*read(anatomy.u[i],anatomy.v[i]);
      if(!delta)continue;
      // Reductions taper with the existing thickness. This mapping is
      // non-expansive so a prior model correction stays within the same
      // saved-project limits even when its weights are no longer unlocked.
      out[z]+=delta*(delta<0?Math.min(1,thickness/3):1);
      if(out[z]!==v[z])changes[unit]++;
    }
    for(const key of keys)check(source[key].blend===0||changes[key]>0,"No exposed surface on span unit "+(Number(key)+1)+".");
    if(!Object.values(changes).some(Boolean))return {...result,donorChanges:changes};
    const edited=surface.fromTriangles(out,mesh.triangles,mesh.colors[0]);
    edited.moving.set(mesh.moving);
    edited.colors=mesh.colors.map(c=>c.slice());
    if(mesh.crownTone)edited.crownTone=mesh.crownTone.slice();
    if(mesh.tone)edited.tone=mesh.tone.slice();
    return {...result,mesh:edited,donorChanges:changes};
  }
  return Object.freeze({compact,validate,apply,donorParams});
})();
if(typeof module!=="undefined")module.exports=CadSpan;
