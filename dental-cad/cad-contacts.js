"use strict";
// Work-frame research tools. A surface distance does not distinguish
// teeth from gingiva, establish contact pressure or identify penetration.
const CadContacts=(()=>{
  const node=typeof module!=="undefined";
  const analysis=node?require("./cad-analysis"):CadAnalysis;
  const crown=node?require("./cad-crown"):CadCrown;
  const edits=node?require("./restoration-edits"):RestorationEdits;
  const bases=new WeakMap();
  const between=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b;
  const point=p=>p?.length>=2&&Number.isFinite(p[0])&&Number.isFinite(p[1]);

  // An XY prism excludes the prepared tooth. Ignore faces that cross
  // its boundary too, including sparse triangles spanning the entire die.
  // This conservative filter can leave a blank band around the margin.
  function preparation(v,trace){
    const {ring,center}=trace||{};
    if(!Array.isArray(ring)||ring.length<3||!ring.every(point)||!point(center))
      throw Error("Trace the crown margin before measuring adjacent surfaces.");
    const edges=ring.map(([x,y],i)=>{
      const [u,w]=ring[(i+1)%ring.length];
      return {x,y,u,w,dx:u-x,dy:w-y};
    });
    const lo=[Infinity,Infinity],hi=[-Infinity,-Infinity];
    for(const p of ring)for(let k=0;k<2;k++){
      lo[k]=Math.min(lo[k],p[k]);hi[k]=Math.max(hi[k],p[k]);
    }
    const visited=new Int8Array(v.length/3);
    function inside(id){
      if(visited[id])return visited[id]>0;
      const px=v[3*id],py=v[3*id+1];
      let hit=false;
      for(const {x,y,u,w,dx,dy} of edges){
        if((y>py)!==(w>py)&&px<x+(py-y)*dx/dy)hit=!hit;
        if(Math.abs((px-x)*dy-(py-y)*dx)<=1e-7&&
          (px-x)*(px-u)+(py-y)*(py-w)<=1e-7){hit=true;break}
      }
      visited[id]=hit?1:-1;
      return hit;
    }
    function crossing(ax,ay,bx,by){
      const abx=bx-ax,aby=by-ay;
      for(const e of edges){
        const det=abx*e.dy-aby*e.dx;
        if(Math.abs(det)<1e-12)continue;
        const s=((e.x-ax)*e.dy-(e.y-ay)*e.dx)/det;
        const r=((e.x-ax)*aby-(e.y-ay)*abx)/det;
        if(s>=0&&s<=1&&r>=0&&r<=1)return true;
      }
      return false;
    }
    return (a,b,c)=>{
      const ax=v[a*3],ay=v[a*3+1],bx=v[b*3],by=v[b*3+1],cx=v[c*3],cy=v[c*3+1];
      if(Math.min(ax,bx,cx)>hi[0]||Math.max(ax,bx,cx)<lo[0]||
        Math.min(ay,by,cy)>hi[1]||Math.max(ay,by,cy)<lo[1])return false;
      if(inside(a)||inside(b)||inside(c))return true;
      const side=(x,y,u,w)=>(u-x)*(center[1]-y)-(w-y)*(center[0]-x);
      const d=side(ax,ay,bx,by),e=side(bx,by,cx,cy),f=side(cx,cy,ax,ay);
      if(Math.min(d,e,f)>0||Math.max(d,e,f)<0)return true;
      return crossing(ax,ay,bx,by)||crossing(bx,by,cx,cy)||crossing(cx,cy,ax,ay);
    };
  }

  // Unsigned nearest distance in mm from exterior vertices to working
  // scan triangles within 2 mm. Missing values are NaN. Coverage counts
  // only vertices in range. Unsegmented soft tissue is included.
  function proximal(result,scan,trace=null){
    if(!result?.mesh?.vertices||result.kind==="cast"||!scan?.vertices)
      throw Error("Choose a restoration and working scan.");
    const maxDistance=2,v=scan.vertices,design=result.mesh.vertices;
    const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
    for(let i=0;i<design.length;i++){
      const k=i%3;
      lo[k]=Math.min(lo[k],design[i]-maxDistance);
      hi[k]=Math.max(hi[k],design[i]+maxDistance);
    }
    const exclude=result.kind==="crown"?preparation(v,trace):null;
    function accept(a,b,c){
      for(let k=0;k<3;k++){
        const x=v[3*a+k],y=v[3*b+k],z=v[3*c+k];
        if(Math.max(x,y,z)<lo[k]||Math.min(x,y,z)>hi[k])return false;
      }
      return !exclude||!exclude(a,b,c);
    }
    return analysis.distance(result,scan,{accept,maxDistance});
  }

  // This moves the opposing layer only. It is a translation in scan axes,
  // with no hinge, condylar path, patient kinematics or modified source.
  function pose(mesh,{open=0,side=0,forward=0,close=0}={}){
    if(!mesh?.vertices?.length||mesh.vertices.length%3||!between(open,0,50)||!between(close,0,15)||
      !between(side,-25,25)||!between(forward,-25,25))
      throw Error("Check the opposing scan and excursion in millimetres.");
    if(open===close&&!side&&!forward)return mesh;
    const vertices=Float32Array.from(mesh.vertices);
    for(let i=0;i<vertices.length;i+=3){
      vertices[i]+=side;vertices[i+1]+=forward;vertices[i+2]+=open-close;
    }
    if(!vertices.every(Number.isFinite))throw Error("Invalid opposing surface coordinates.");
    const moved={...mesh,vertices};
    if(mesh.projected)moved.projected=new Float32Array(mesh.projected.length);
    return moved;
  }

  // Ask the real sculpting engines for the reachable downward envelope.
  // Discard all radial motion. A single broad pass tapers to zero near
  // the crown perimeter and protects connectors, saddle and clasps.
  function lowerEnvelope(result){
    if(result.kind!=="crown")return edits.apply(result,{mode:"height",strength:-1.5}).mesh.vertices;
    const v=result.mesh.vertices,center=Array.from(v.slice(-3));
    return crown.apply(result,{mode:"remove",center,radius:12,strength:1.5}).mesh.vertices;
  }
  function adapt(result,opposing,{gap=.1,limit=.6,minWall=.5,base=null}={}){
    if(!["crown","bridge","rpd"].includes(result?.kind)||!result.mesh)
      throw Error("Generate a crown, bridge or partial denture to reduce occlusion.");
    if(!between(gap,0,2)||!between(limit,0,1.5)||!between(minWall,.1,5))
      throw Error("Check the requested gap, reduction limit and wall floor.");
    const v=result.mesh.vertices;
    base=base||bases.get(result.mesh)||(!result.edit?v:null);
    if(base?.length!==v.length||!base.every(Number.isFinite))
      throw Error("The original generated vertices are required to preserve sculpting limits.");
    const clearance=analysis.clearance(result.mesh,opposing,result);
    if(!clearance.count||clearance.min>=gap||!limit)return {result,changed:0,maxReduction:0};
    const wall=analysis.thickness(result),lower=lowerEnvelope(result),out=v.slice();
    let changed=0,maxReduction=0;
    for(let i=0;i<clearance.values.length;i++){
      const k=3*i+2,z=v[k],current=clearance.values[i];
      if(!(current<gap))continue;
      // Distance to a fixed fitting surface can decrease by at most the
      // displacement. Protect already-thin vertices, and never add height.
      const allowed=Math.min(gap-current,limit,wall.values[i]-minWall,z-lower[k]);
      if(!(allowed>0))continue;
      let next=Math.fround(z-allowed);
      // Round toward the original height if Float32 would overcut.
      if(z-next>allowed){
        const eps=Math.max(Math.abs(next),1)*2**-23;
        next=Math.fround(z-allowed+eps);
      }
      if(next>=z||z-next>allowed)continue;
      out[k]=next;changed++;maxReduction=Math.max(maxReduction,z-next);
    }
    if(!changed)return {result,changed:0,maxReduction:0};
    // The paired-surface resume path expects the original generated
    // proposal, including after previous strokes or a reopened project.
    const edited=result.kind==="crown"?crown.resume(result,base,out):
      edits.resume({...result,mesh:{...result.mesh,vertices:base}},base,out);
    bases.set(edited.mesh,base);
    return {result:{...edited,edit:{mode:"adapt",changed,maxChange:maxReduction}},changed,maxReduction};
  }
  return Object.freeze({proximal,pose,adapt});
})();
if(typeof module!=="undefined")module.exports=CadContacts;
