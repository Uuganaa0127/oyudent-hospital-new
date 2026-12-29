"use strict";
// Projected clearance over an outer triangle and a second triangle is
// affine on their overlap polygon. Its minimum occurs at a polygon corner.
// Keep the measured result separate from the per-vertex displacement field.
const CadSplintCross=(()=>{
  const check=(x,message)=>{if(!x)throw Error(message)};
  function clip(a,b,n,x,y,u,v){
    if(!n)return 0;
    const dx=u-x,dy=v-y;
    let j=3*(n-1),d=dx*(a[j+1]-y)-dy*(a[j]-x),out=0;
    for(let i=0;i<3*n;i+=3){
      const e=dx*(a[i+1]-y)-dy*(a[i]-x);
      if((d>=0)!==(e>=0)){
        const t=d/(d-e);
        for(let k=0;k<3;k++)b[out++]=a[j+k]+(a[i+k]-a[j+k])*t;
      }
      if(e>=0){b[out++]=a[i];b[out++]=a[i+1];b[out++]=a[i+2]}
      j=i;d=e;
    }
    return out/3;
  }
  function index(r,target){
    const {vertices:v,triangles:t}=r.mesh;
    const n=r.edge.length;
    check(r.kind==="splint"&&n*6===v.length&&Number.isFinite(target)&&target>=0&&target<=2,"Check surface test inputs.");
    const bins=new Map(),boxes=new Float64Array((t.length/3)*5);
    let ox=Infinity,oy=Infinity,rx=-Infinity,ry=-Infinity;
    for(let i=0;i<v.length;i+=6){
      ox=Math.min(ox,v[i]);rx=Math.max(rx,v[i]);oy=Math.min(oy,v[i+1]);ry=Math.max(ry,v[i+1]);
    }
    const span=Math.max(rx-ox,ry-oy),unit=Math.max(.55,span/180);
    const ix=x=>Math.floor((x-ox)/unit),iy=y=>Math.floor((y-oy)/unit);
    const cols=ix(rx)+1,rows=iy(ry)+1;
    let budget=2500000,outer=0;
    for(let f=0;f<t.length;f+=3){
      const a=t[f]*3,b=t[f+1]*3,c=t[f+2]*3;
      if(!(a&b&c&1))continue;
      const at=f/3*5;
      const l=boxes[at]=Math.min(v[a],v[b],v[c]),h=boxes[at+1]=Math.max(v[a],v[b],v[c]);
      const low=boxes[at+2]=Math.min(v[a+1],v[b+1],v[c+1]),high=boxes[at+3]=Math.max(v[a+1],v[b+1],v[c+1]);
      boxes[at+4]=Math.max(v[a+2],v[b+2],v[c+2]);outer++;
      for(let y=iy(low);y<=iy(high);y++)for(let x=ix(l);x<=ix(h);x++){
        check(--budget>0,"Trim the splint before testing the projected contacts.");
        const k=y*cols+x;if(!bins.has(k))bins.set(k,[]);bins.get(k).push(f);
      }
    }
    check(outer>0,"Missing outer surface.");
    const seen=new Int32Array(t.length/3),P=new Float64Array(36),Q=new Float64Array(36);
    const corrections=new Float64Array(n*2).fill(NaN);
    let serial=0,totalBudget=180000000;
    function compare(jaw,sampledMin=Infinity){
      const {vertices:w,triangles:s}=jaw;
      let min=Infinity,focus=null;
      const overlap=new Set(),lowFaces=new Set();
      const bound=Number.isFinite(sampledMin)?Math.max(target,sampledMin)+.0001:Infinity;
      for(let f=0;f<s.length;f+=3){
        const u=3*s[f],g=3*s[f+1],z=3*s[f+2];
        const l=Math.min(w[u],w[g],w[z]),h=Math.max(w[u],w[g],w[z]);
        if(l>rx||h<ox)continue;
        const low=Math.min(w[u+1],w[g+1],w[z+1]),high=Math.max(w[u+1],w[g+1],w[z+1]);
        if(low>ry||high<oy)continue;
        serial++;
        const zMin=Math.min(w[u+2],w[g+2],w[z+2]);
        const x0=Math.max(0,ix(l)),x1=Math.min(cols-1,ix(h)),y0=Math.max(0,iy(low)),y1=Math.min(rows-1,iy(high));
        for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
          const hits=bins.get(y*cols+x);
          if(--totalBudget<0)throw Error("Too many contacts. Trim the opposing scan before review.");
          if(!hits)continue;
          totalBudget-=hits.length;
          for(let j=0;j<hits.length;j++){
            const k=hits[j],id=k/3,at=id*5;
            if(seen[id]===serial)continue;seen[id]=serial;
            if(zMin-boxes[at+4]>Math.max(target,Math.min(bound,min))||
              boxes[at]>h||boxes[at+1]<l||boxes[at+2]>high||boxes[at+3]<low)continue;
            const a=t[k]*3,b=t[k+1]*3,c=t[k+2]*3;
            const ax=v[a],ay=v[a+1],bx=v[b],by=v[b+1],cx=v[c],cy=v[c+1];
            const den=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
            check(den>1e-14,"Check orientation and scale of the splint surface.");
            for(let e=0;e<3;e++){P[e]=w[u+e];P[e+3]=w[g+e];P[e+6]=w[z+e]}
            let length=clip(P,Q,3,ax,ay,bx,by);
            length=clip(Q,P,length,bx,by,cx,cy);
            length=clip(P,Q,length,cx,cy,ax,ay);
            for(let m=0;m<3*length;m+=3){
              const dx=Q[m]-ax,dy=Q[m+1]-ay;
              const B=((cy-ay)*dx-(cx-ax)*dy)/den,C=((bx-ax)*dy-(by-ay)*dx)/den,A=1-B-C;
              const top=A*v[a+2]+B*v[b+2]+C*v[c+2],gap=Q[m+2]-top;
              if(gap<min){min=gap;focus=[Q[m],Q[m+1],top]}
              if(gap>=target-1e-5)continue;
              lowFaces.add(id);
              if(gap< -1e-5)overlap.add(id);
              // Distribute the deficit only across editable vertices.
              // Limited reductions can leave a residual. Recheck after each pass.
              const free=(r.edge[a/6|0]?0:A)+(r.edge[b/6|0]?0:B)+(r.edge[c/6|0]?0:C);
              if(free<=1e-7)continue;
              const request=target-(target-gap+.00001)/free;
              for(let e=0;e<3;e++){
                const pick=t[k+e];
                if(r.edge[pick>>1]||(e===0?A:e===1?B:C)<1e-9)continue;
                if(!Number.isFinite(corrections[pick])||request<corrections[pick])corrections[pick]=request;
              }
            }
          }
        }
      }
      if(Number.isFinite(sampledMin)&&(!Number.isFinite(min)||sampledMin<min-1e-5))min=sampledMin;
      const data={min:Number.isFinite(min)?min:NaN,overlapFaces:overlap.size,belowFaces:lowFaces.size};
      return Object.defineProperty(data,"focus",{value:focus});
    }
    return {compare,corrections};
  }
  function field(source,checker){
    const values=source.values.slice();
    let count=0;
    for(let i=1;i<values.length;i+=2){
      const c=checker.corrections[i];
      if(Number.isFinite(c)&&(!Number.isFinite(values[i])||c<values[i]))values[i]=c;
      if(Number.isFinite(values[i]))count++;
    }
    return {...source,route:true,values,count};
  }
  function checkMap(p,motion,pose,map){
    const checker=index(p.result,p.checks.target);
    let worst=Infinity,witness=null,belowFaces=0;
    for(const step of map.positions||[{t:1,min:map.min}]){
      const at={arm:motion.arm};
      for(const k of ["side","vertical","forward","angle"])at[k]=(motion[k]??0)*step.t;
      const measurement=checker.compare(pose(p,at),step.min);
      if(measurement.min<worst){worst=measurement.min;witness=measurement.focus}
      belowFaces+=measurement.belowFaces;
    }
    const source={...map,source:p.result.mesh};
    return {...map,witness,surfaceMin:Number.isFinite(worst)?worst:NaN,belowFaces,reduction:field(source,checker)};
  }
  function review(p,motion,pose){
    const checker=index(p.result,p.checks.target),rest=checker.compare(pose(p),motion.rows[0].min);
    let worst=Infinity,witness=null;
    for(const row of motion.rows){
      const poses=[rest];
      for(const step of row.positions.slice(1)){
        poses.push(checker.compare(pose(p,{side:step.t*row.motion.side,forward:step.t*row.motion.forward}),step.min));
      }
      let low=null,overlapFaces=0,belowFaces=0;
      for(const tested of poses){
        if(Number.isFinite(tested.min)&&(!low||tested.min<low.min))low=tested;
        overlapFaces+=tested.overlapFaces;belowFaces+=tested.belowFaces;
      }
      row.surface={min:low?.min??NaN,overlapFaces,belowFaces,poses};
      Object.defineProperty(row.surface,"focus",{value:low?.focus||row.focus});
      if(low&&low.min<worst){worst=low.min;witness=row.surface.focus}
    }
    motion.surfaceMin=Number.isFinite(worst)?worst:NaN;
    Object.defineProperty(motion,"witness",{value:witness});
    // The editable reduction limits are not measured gaps. Never display them as a map.
    Object.defineProperty(motion,"reduction",{value:field(motion.envelope,checker)});
    return motion;
  }
  return Object.freeze({index,review,checkMap});
})();
if(typeof module!=="undefined")module.exports=CadSplintCross;
