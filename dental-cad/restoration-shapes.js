"use strict";
// Scan-space visual proposals only. The inputs are in mm, with +Z toward
// occlusion. These projections cannot recover an insertion path or undercuts.
const RestorationShapes=(()=>{
  const renderer=typeof module==="undefined"?Surface:require("./surface.js");
  const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  const sq=x=>x*x;
  const dist=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
  const mix=(a,b,t)=>a+(b-a)*t;
  const kindCheck=kind=>check(["veneer","bridge","rpd"].includes(kind),"Choose veneer, bridge or RPD.");
  function limits(mesh){
    const v=mesh?.vertices,t=mesh?.triangles;
    check(v?.length>=9 && v.length<=6000000 && v.length%3===0 && t?.length>=3 &&
      t.length<=6000000 && t.length%3===0,"Choose a triangulated mesh with at most 2,000,000 vertices and triangles.");
    const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
    for(let i=0;i<v.length;i++){
      const x=v[i],k=i%3;
      check(Number.isFinite(x)&&Math.abs(x)<1e5,"Invalid scan coordinates.");
      lo[k]=Math.min(lo[k],x);hi[k]=Math.max(hi[k],x);
    }
    for(const id of t)check(Number.isInteger(id)&&id>=0&&id<v.length/3,"Invalid scan triangle.");
    const size=hi.map((x,i)=>x-lo[i]);
    check(size[0]>=4&&size[1]>=3&&size[2]>=1&&Math.max(...size)<=180,
      "Check STL units and orientation. The biting surface must face +Z.");
    return {lo,hi,size};
  }

  // Max-depth triangle projection for an occlusal XY map or a local facial
  // XZ map. No nearest-vertex snapping and no dependency on STL face order.
  function project(mesh,x0,y0,w,h,pitch,front=0,center=0){
    const cols=Math.ceil(w/pitch)+1,rows=Math.ceil(h/pitch)+1;
    const buffer=new Float32Array(cols*rows).fill(-Infinity);
    const {triangles:t,vertices:v}=mesh,screen=new Float32Array(v.length);
    for(let i=0;i<v.length;i+=3){
      screen[i]=(v[i]-x0)/pitch;
      screen[i+1]=(v[i+(front?2:1)]-y0)/pitch;
      screen[i+2]=front?front*(v[i+1]-center):v[i+2];
    }
    let visits=0;
    for(let i=0;i<t.length;i+=3){
      const a=3*t[i],b=3*t[i+1],c=3*t[i+2];
      const ax=screen[a],ay=screen[a+1],bx=screen[b],by=screen[b+1],cx=screen[c],cy=screen[c+1];
      const x1=Math.max(0,Math.ceil(Math.min(ax,bx,cx))),x2=Math.min(cols-1,Math.floor(Math.max(ax,bx,cx)));
      const y1=Math.max(0,Math.ceil(Math.min(ay,by,cy))),y2=Math.min(rows-1,Math.floor(Math.max(ay,by,cy)));
      const det=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
      if(x1>x2 || y1>y2 || Math.abs(det)<1e-8)continue;
      visits+=(x2-x1+1)*(y2-y1+1);
      check(visits<3e7,"Too many overlapping surfaces. Select one oral arch.");
      const du=(cy-ay)/det,dv=(ay-by)/det;
      for(let y=y1;y<=y2;y++){
        let u=(x1-ax)*du-(y-ay)*(cx-ax)/det,d=(x1-ax)*dv+(y-ay)*(bx-ax)/det;
        for(let x=x1;x<=x2;x++,u+=du,d+=dv){
          if(u< -1e-5 || d< -1e-5 || u+d>1.00001)continue;
          const z=(1-u-d)*screen[a+2]+u*screen[b+2]+d*screen[c+2],idx=y*cols+x;
          if(front && (z< -1 || z>5.8))continue;
          if(z>buffer[idx])buffer[idx]=z;
        }
      }
    }
    return (x,y)=>{
      const u=(x-x0)/pitch,k=(y-y0)/pitch,i=Math.floor(u),j=Math.floor(k);
      if(i<0||j<0||i>=cols-1||j>=rows-1)return -Infinity;
      const p=j*cols+i,a=buffer[p],b=buffer[p+1],c=buffer[p+cols],d=buffer[p+cols+1];
      if(!Number.isFinite(a+b+c+d))return buffer[Math.round(k)*cols+Math.round(u)];
      return mix(mix(a,b,u-i),mix(c,d,u-i),k-j);
    };
  }
  function scan(mesh){
    const {lo,hi,size}=limits(mesh);
    const z=project(mesh,lo[0],lo[1],size[0],size[1],.2);
    return {z,lo,hi,size};
  }
  function localTop(z,x,y,r=1.5){
    let best=-Infinity;
    for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++)if(i*i+j*j<=4)
      best=Math.max(best,z(x+r*i/2,y+r*j/2));
    return best;
  }

  // A low line between high sites can also cross an intact palate. Look
  // for a supported ridge in the space, with measured slopes on both sides.
  // Reject truncated sections rather than reading a scan hole as relief.
  function ridge(z,a,b,length){
    const nx=(a[1]-b[1])/length,ny=(b[0]-a[0])/length;
    // Check at the projection's pitch before accepting a candidate. The
    // coarse ranking points alone can step across a narrow strip of dropout.
    const steps=Math.ceil(length/.2);
    for(let i=1;i<steps;i++){
      const x=mix(a[0],b[0],i/steps),y=mix(a[1],b[1],i/steps);
      if(!Number.isFinite(z(x,y)))return false;
    }
    let valid=0;
    const start=localTop(z,...a),end=localTop(z,...b);
    for(let k=3;k<=7;k++){
      const t=k/10,x=mix(a[0],b[0],t),y=mix(a[1],b[1],t);
      const height=d=>z(x+d*nx,y+d*ny);
      let crest=-Infinity,distance=0;
      for(let d=-3;d<=3;d+=.5){
        const h=height(d);
        if(h>crest){crest=h;distance=d}
      }
      if(!Number.isFinite(crest)||mix(start,end,t)-crest<3.25)continue;
      let clear=true;
      for(const sign of [-1,1]){
        const mid=height(distance+sign*2),edge=height(distance+sign*4);
        if(!Number.isFinite(mid+edge)||mid>crest+.25||edge>crest-.65)clear=false;
      }
      if(clear)valid++;
    }
    return valid>=3;
  }

  // Rank raised sites using local relief. For spans, look for two supported
  // sites flanking a lower continuous ridge. A gap in mesh data is not a gap
  // in the dentition. All suggestions remain editable.
  function sites(surface,kind,units){
    const {z,lo,hi,size}=surface;
    const scored=[],peaks=[];
    const dirs=Array.from({length:12},(_,i)=>[Math.cos(i*Math.PI/6),Math.sin(i*Math.PI/6)]);
    for(let y=lo[1]+1.2;y<hi[1]-1.1;y+=.75)for(let x=lo[0]+1.2;x<hi[0]-1.1;x+=.75){
      const h=z(x,y);
      if(!Number.isFinite(h))continue;
      let total=0,relief=0,hits=0,surround=0;
      for(const [u,v] of dirs){
        const inner=z(x+u*1.7,y+v*1.7);
        if(Number.isFinite(inner)){total+=inner;hits++;}
        const outer=z(x+u*5,y+v*5);
        if(Number.isFinite(outer)){relief+=clamp(h-outer,-2,5);surround++;}
      }
      if(hits<10||surround<3)continue;
      const top=total/hits,score=top-hi[2]+.35*relief/12-.6*Math.abs(h-top);
      scored.push({p:[x,y],h:top,score});
    }
    scored.sort((a,b)=>b.score-a.score);
    for(const candidate of scored){
      if(peaks.every(other=>dist(candidate.p,other.p)>5.3))peaks.push(candidate);
      if(peaks.length===36)break;
    }
    if(kind==="veneer"){
      const rank=o=>o.score-.15*Math.abs(o.p[0]-lo[0]-size[0]/2)-.16*(hi[1]-o.p[1]);
      peaks.sort((a,b)=>rank(b)-rank(a));
      check(peaks.length,"No facial site found. Select a visible tooth.");
      return [peaks[0].p];
    }
    const candidates=[];
    const bridge=kind==="bridge",specified=bridge&&Number.isInteger(units);
    const minLength=specified?3.3*(units-1):10;
    const maxLength=specified?Math.min(62,13.5*(units-1)):bridge?30:40;
    for(let i=0;i<peaks.length;i++)for(let j=i+1;j<peaks.length;j++){
      const a=peaks[i],b=peaks[j],length=dist(a.p,b.p);
      if(length<minLength || length>maxLength || Math.abs(a.h-b.h)>5)continue;
      let gain=0,hits=0,low=0;
      for(let k=1;k<20;k++){
        const t=k/20,x=mix(a.p[0],b.p[0],t),y=mix(a.p[1],b.p[1],t),h=z(x,y);
        if(!Number.isFinite(h))continue;
        hits++;
        if(k>=6&&k<=14){
          const gap=mix(a.h,b.h,t)-h;
          gain+=clamp(gap,-1,6);
          if(gap>1.25)low++;
        }
      }
      if(hits<17 || low<6 || !ridge(z,a.p,b.p,length))continue;
      const value=gain/9+.36*(a.score+b.score)-.11*Math.abs(length-(bridge?16:21));
      candidates.push({value,pair:[a.p,b.p]});
    }
    candidates.sort((a,b)=>b.value-a.value);
    // A strong peak pair may span the wrong number of units or put one
    // proposed pontic on a raised tooth. Check the complete curved ridge and
    // try the next eligible pair before presenting a suggestion to the user.
    for(const {pair} of candidates){
      if(specified){
        const span=typeof module==="undefined"?SpanGenerator:require("./span-generator.js");
        try{span.layout(surface,pair,units-2,false)}catch{continue}
      }
      return pair;
    }
    throw Error("No clear supported gap"+(specified?" for this "+units+"-unit bridge":"")+
      ". Pick the two supports bordering the space or choose a scan with a visible gap.");
  }
  function suggest(mesh,kind,units){
    kindCheck(kind);
    return sites(scan(mesh),kind,units);
  }

  // Landmarks are only for the bundled DenCT pair after PairedCase.installed
  // verifies the active study. Keep native PLY vertex IDs so switching between
  // supplied and refined registrations moves the proposed sites with the scan.
  function denctSite(arch,convert,kind){
    kindCheck(kind);
    const upper=arch?.points?.length===30003;
    const mismatch="This landmark belongs to the installed DenCT example only.";
    check(arch?.educational===true && typeof convert==="function" &&
      (upper || arch.points?.length===28919),mismatch);
    const single=kind==="veneer";
    check(single||!upper,"No verified upper gap in this example. Choose the lower arch.");
    // Near the estimated centres of central incisors for the facial shells,
    // or on either side of one bounded space in the lower scan. The landmark
    // labels and example unit counts are illustrative, not a treatment plan.
    const marks=single
      ? (upper ? [[3641,19,7.336,-21.422,4.521]] : [[16263,27,6.737,-18.771,5.226]])
      : [[6703,38,-11.683,-5.437,2.390],[5393,41,-18.393,13.849,-.510]];
    const points=marks.map(([index,label,...expected])=>{
      const p=arch.points[index];
      check(p?.length===3 && expected.every((v,i)=>Math.abs(p[i]-v)<.001) &&
        (!arch.crownVotes || arch.crownVotes[index]===label),mismatch);
      const [x,y]=convert(p);
      check(Number.isFinite(x)&&Number.isFinite(y),"Check the arch registration.");
      return [x,y];
    });
    return {points,face:-1,units:single?1:kind==="bridge"?4:2};
  }

  // Learn relief from the adjacent scan surfaces for this span. Estimate
  // local detail after subtracting the broad crown curvature. Never copy
  // missing samples, tooth edges or the absolute height of a support.
  function referencePatches(surface,points,teeth){
    const {z}=surface,side=33;
    return points.map(([x,y],idx)=>{
      const tooth=teeth[idx?teeth.length-1:0];
      const {axis:[ux,uy],facial:[vx,vy]}=tooth;
      const values=new Float32Array(side*side),residual=new Float32Array(side*side);
      const width=clamp(tooth.width,5.5,10),height=clamp(tooth.height,6,11);
      for(let j=0;j<side;j++)for(let i=0;i<side;i++){
        const a=(i-16)*width/32,b=(j-16)*height/32;
        values[j*side+i]=z(x+a*ux+b*vx,y+a*uy+b*vy);
      }
      let used=0;
      for(let j=3;j<side-3;j++)for(let i=3;i<side-3;i++){
        const at=j*side+i,h=values[at];
        if(!Number.isFinite(h))continue;
        let total=0,mass=0;
        for(let u=-3;u<=3;u++)for(let v=-3;v<=3;v++){
          const diff=h-values[at+u+side*v];
          if(!Number.isFinite(diff)||Math.abs(diff)>1.45)continue;
          const w=Math.exp(-(u*u+v*v)/12-sq(diff/1.15));
          total+=w*diff;mass+=w;
        }
        if(mass<12)continue;
        residual[at]=.2*Math.tanh(total/mass/.24);used++;
      }
      return used>160?residual:null;
    });
  }
  function generate(mesh,{kind,points,units,thickness=1,face=1,claspReach=1,pontics,connector,embrasure,fdiAnatomy,targets}={}){
    kindCheck(kind);
    check(Number.isFinite(thickness)&&thickness>=.3&&thickness<=3,"Choose a preview thickness from 0.3 to 3 mm.");
    check(face===1||face===-1,"Choose a facial direction.");
    const surface=scan(mesh),single=kind==="veneer",rpd=kind==="rpd";
    if(points==null)points=sites(surface,kind,units);
    check(Array.isArray(points)&&points.length===(single?1:2)&&points.every(p=>
      Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Number.isFinite(surface.z(...p))),
      single?"Pick one centre on a visible tooth.":"Pick two visible teeth bordering the gap.");
    if(single)units=1;
    else{
      const min=rpd?1:3,max=rpd?8:6;
      if(units==null)units=clamp(Math.round(dist(...points)/7.6)+(rpd?-1:1),min,max);
      check(Number.isInteger(units)&&units>=min&&units<=max,"Review restoration unit count.");
    }
    const generator=single
      ? (typeof module==="undefined"?VeneerGenerator:require("./veneer-generator.js"))
      : (typeof module==="undefined"?SpanGenerator:require("./span-generator.js"));
    const result=single
      ? generator.generate(mesh,surface,points[0],thickness,face,project)
      : generator.generate(surface,points,kind,units,thickness,mesh,claspReach,{pontics,connector,embrasure,fdiAnatomy,targets});
    if(!single)result.anatomy.references=referencePatches(surface,points,result.anatomy.teeth);
    return {...result,kind,points:points.map(p=>p.slice()),units};
  }

  // Fully generated demonstration arch. Two crowns on the right side are
  // omitted to expose an uninterrupted, curved saddle for both span previews.
  function fixture(){
    const verts=[],faces=[],ids=[];
    function rings(rows,cols,at,material){
      const offset=verts.length/3;
      for(let i=0;i<=rows;i++)for(let j=0;j<cols;j++){
        verts.push(...at(i/rows,j*2*Math.PI/cols));ids.push(material);
        if(!i)continue;
        const a=offset+(i-1)*cols+j,b=offset+(i-1)*cols+(j+1)%cols;
        faces.push(a,b,a+cols,b,b+cols,a+cols);
      }
    }
    const polar=(theta,r,z)=>[r*Math.sin(theta),r*Math.cos(theta)-10,z];
    const round=x=>Math.sign(x)*Math.abs(x)**.64;
    rings(196,44,(t,a)=>polar(4*(t-.5),28+6.5*Math.cos(a),-3+3.8*Math.sin(a)),1);
    for(let i=-7;i<=7;i++){
      if(i===4||i===5)continue;
      const angle=i*.255,posterior=Math.abs(i)>2;
      const s=Math.sin(angle),c=Math.cos(angle);
      rings(24,40,(t,a)=>{
        const lat=(t-.5)*3.13,r=Math.cos(lat);
        const u=round(Math.cos(a)*r),v=round(Math.sin(a)*r);
        const size=1-.07*Math.cos(t*Math.PI);
        const x=u*3.26*size,y=v*(posterior?4:2.95)*size;
        const h=posterior?.5*(1-Math.exp(-sq(u/.27)))*(1-Math.exp(-sq(v/.23))):.38*(1-v*v);
        const z=2.25+3.56*round(Math.sin(lat))+(t>.5?h:0)+.12*Math.cos(i);
        return [28*s+c*x+s*y,28*c-s*x+c*y-10,z];
      },0);
    }
    const mesh=renderer.fromTriangles(verts,faces,[247,229,197]);
    mesh.colors.push([184,109,119]);mesh.moving.set(ids);
    return mesh;
  }
  return Object.freeze({generate,suggest,fixture,denctSite});
})();
if(typeof module!=="undefined")module.exports=RestorationShapes;
