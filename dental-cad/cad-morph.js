"use strict";
// Local sculpting in the same work frame and displacement envelope as the
// regular brushes. Reuse the existing project data, including the original
// generated exterior. Never serialise an unverified replacement topology.
const CadMorph=(()=>{
  const node=typeof module!=="undefined";
  const crown=node?require("./cad-crown"):CadCrown;
  const shell=node?require("./restoration-edits"):RestorationEdits;
  const view=node?require("./cad-view"):CadView;
  const check=(ok,message)=>{if(!ok)throw Error(message)};
  const clamp=(v,m)=>Math.max(-m,Math.min(m,v));
  const point=p=>(Array.isArray(p)||ArrayBuffer.isView(p))&&p.length===3&&p.every(Number.isFinite);
  let cache=new WeakMap();
  const modes=Object.freeze(["grab","flatten","restore","sharpen","cusp","groove"]);

  function drag(dx,dy,scale,yaw,tilt){
    check([dx,dy,scale,yaw,tilt].every(Number.isFinite)&&scale>0,"Check the viewport scale.");
    const [right,up]=view.basis(yaw,tilt);
    return right.map((v,i)=>(dx*v-dy*up[i])/scale);
  }

  // Every allowed vertex has one independent direction. The cervical
  // rings can move radially. The table and spans have a height field.
  // For a veneer the field points out toward the chosen labial side.
  function axis(p,j){
    const {base,kind,result:r}=p;
    if(kind==="crown"){
      if(j<r.outerStart)return null;
      const {x,y,z,weight,limit}=crown.brushAxis(j,base,p.trace.center[0],p.trace.center[1]);
      return weight*limit>0?{x,y,z,weight,limit:weight*limit}:null;
    }
    if(!(j&1)||r.mesh.moving[j])return null;
    const weight=r.anatomy.weight[j>>1],facial=kind==="veneer";
    if(!weight)return null;
    const i=3*j+(facial?1:2),gap=base[i]-base[i-3];
    const limit=weight*Math.min(Math.abs(gap)/2,facial ? .75 : 1.5);
    return {x:0,y:facial?Math.sign(gap):0,z:facial?0:1,weight,limit};
  }
  function influence(s,falloff){
    if(falloff==="sharp")return (1-Math.sqrt(s))**2;
    if(falloff==="firm")return (1-s*s)**2;
    return (1-s)**2;
  }

  // Index triangles in the two coordinates transverse to the editing
  // direction. Cache only the pointer-down mesh during repeated previews.
  // No copy of the original full jaw enters this index.
  function grid(r,unit,face){
    const {mesh,anatomy,kind}=r,v=mesh.vertices,t=mesh.triangles;
    let maps=cache.get(mesh);
    if(!maps){
      // Previously edited meshes remain in undo history. Index only
      // one of them to keep the memory overhead independent of history.
      maps=new Map();cache=new WeakMap([[mesh,maps]]);
    }
    const id=3*(unit??0)+face;
    if(maps.has(id))return maps.get(id);
    const cell=x=>Math.floor(x/.4),bins=new Map();
    const first=(face+1)%3,second=(face+2)%3;
    const eligible=kind==="crown"?j=>j>=r.outerStart:
      j=>(j&1)&&!mesh.moving[j]&&(!anatomy.unit||anatomy.unit[j>>1]===unit);
    // Each coordinate stays in the case frame. A numeric pair key avoids
    // allocating a string per triangle and per projected sample.
    const key=(x,y)=>x*1048576+y;
    for(let i=0;i<t.length;i+=3){
      if(!eligible(t[i])||!eligible(t[i+1])||!eligible(t[i+2]))continue;
      const a=3*t[i],b=3*t[i+1],c=3*t[i+2];
      const x0=cell(Math.min(v[a+first],v[b+first],v[c+first]));
      const x1=cell(Math.max(v[a+first],v[b+first],v[c+first]));
      const y0=cell(Math.min(v[a+second],v[b+second],v[c+second]));
      const y1=cell(Math.max(v[a+second],v[b+second],v[c+second]));
      for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++){
        const k=key(x,y),list=bins.get(k);
        if(list)list.push(i);else bins.set(k,[i]);
      }
    }
    // Intersect q + t*d with the original exterior. Sampling the old
    // surface at the inverse drag offset moves a feature sideways even
    // though the polar, veneer and span coordinate grids stay fixed.
    function intersect(q,d,reach){
      const x0=cell(q[first]-reach*Math.abs(d[first])),x1=cell(q[first]+reach*Math.abs(d[first]));
      const y0=cell(q[second]-reach*Math.abs(d[second])),y1=cell(q[second]+reach*Math.abs(d[second]));
      let best=Infinity;
      for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++){
        const list=bins.get(key(x,y));
        if(!list)continue;
        for(const i of list){
          const a=3*t[i],b=3*t[i+1],c=3*t[i+2];
          const ex=v[b]-v[a],ey=v[b+1]-v[a+1],ez=v[b+2]-v[a+2];
          const fx=v[c]-v[a],fy=v[c+1]-v[a+1],fz=v[c+2]-v[a+2];
          const px=d[1]*fz-d[2]*fy,py=d[2]*fx-d[0]*fz,pz=d[0]*fy-d[1]*fx;
          const det=ex*px+ey*py+ez*pz;
          if(Math.abs(det)<1e-11)continue;
          const ax=q[0]-v[a],ay=q[1]-v[a+1],az=q[2]-v[a+2];
          const u=(ax*px+ay*py+az*pz)/det;
          if(u< -1e-6||u>1.000001)continue;
          const nx=ay*ez-az*ey,ny=az*ex-ax*ez,nz=ax*ey-ay*ex;
          const w=(nx*d[0]+ny*d[1]+nz*d[2])/det;
          if(w< -1e-6||u+w>1.000001)continue;
          const dist=(nx*fx+ny*fy+nz*fz)/det;
          if(Math.abs(dist)<=reach&&Math.abs(dist)<Math.abs(best))best=dist;
        }
      }
      return best;
    }
    maps.set(id,intersect);return intersect;
  }
  function transport(result,unit,h,delta){
    const {mesh}=result,{vertices:v,normals:n}=mesh;
    const {k,x,y,z,w}=h,d=[x,y,z],shift=delta.map(c=>c*w);
    const axial=shift[0]*x+shift[1]*y+shift[2]*z;
    const tangent=Math.hypot(shift[0]-x*axial,shift[1]-y*axial,shift[2]-z*axial);
    if(tangent<1e-7)return axial;
    const face=z?2:Math.abs(y)>Math.abs(x)?1:0;
    const q=shift.map((c,i)=>v[k+i]-c);
    const reach=Math.abs(axial)+Math.min(1.5,4*tangent);
    const distance=grid(result,unit,face)(q,d,reach);
    if(Number.isFinite(distance))return distance;
    // Near an edge with no sample, extend the local tangent conservatively.
    const alignment=n[k]*x+n[k+1]*y+n[k+2]*z;
    if(Math.abs(alignment)<.3)return axial;
    return clamp((shift[0]*n[k]+shift[1]*n[k+1]+shift[2]*n[k+2])/alignment,reach);
  }
  // Average local normals and points to obtain a plane in 3D, including
  // on the face of a veneer and on upright walls of a crown.
  function plane(mesh,points){
    const {vertices:v,normals:n}=mesh;
    const mid=[0,0,0],normal=[0,0,0];
    let sum=0;
    for(const {k,w,x,y,z} of points){
      const orientation=n[k]*x+n[k+1]*y+n[k+2]*z<0?-1:1;
      sum+=w;
      for(let j=0;j<3;j++){mid[j]+=w*v[k+j];normal[j]+=orientation*w*n[k+j]}
    }
    const len=Math.hypot(...normal)||1;
    for(let j=0;j<3;j++){mid[j]/=sum;normal[j]/=len}
    const [nx,ny,nz]=normal;
    return ({k,x,y,z})=>{
      const alignment=x*nx+y*ny+z*nz;
      if(alignment<.25)return 0;
      return ((mid[0]-v[k])*nx+(mid[1]-v[k+1])*ny+(mid[2]-v[k+2])*nz)/alignment;
    };
  }

  // Unsharp masking of the editable surface. Use the current state as a
  // snapshot, with no diffusion through connectors or the contact edge.
  function sharpen(mesh,points){
    const v=mesh.vertices,t=mesh.triangles;
    const mask=new Uint8Array(v.length/3),sum=new Float64Array(mask.length),mass=sum.slice();
    for(const h of points)mask[h.k/3]=1;
    function edge(a,b){
      if(!mask[a]||!mask[b])return;
      const i=3*a,j=3*b,dx=v[j]-v[i],dy=v[j+1]-v[i+1],dz=v[j+2]-v[i+2];
      const weight=1/Math.max(.001,dx*dx+dy*dy+dz*dz);
      sum[a]+=weight*(dx*mesh.normals[i]+dy*mesh.normals[i+1]+dz*mesh.normals[i+2]);
      mass[a]+=weight;
    }
    for(let i=0;i<t.length;i+=3){
      edge(t[i],t[i+1]);edge(t[i+1],t[i+2]);edge(t[i+2],t[i]);
    }
    return ({k,x,y,z})=>{
      const i=k/3,n=mesh.normals,sign=n[k]*x+n[k+1]*y+n[k+2]*z<0?-1:1;
      return mass[i]?-sign*sum[i]/mass[i]:0;
    };
  }
  function apply(p,stroke={}){
    const {mode,center,radius=2,strength=.12,unit=null,falloff="soft"}=stroke;
    const r=p?.result,{kind,mesh,anatomy}=r||{},v=mesh?.vertices,base=p?.base;
    const span=kind==="bridge"||kind==="rpd",count=span?anatomy?.teeth?.length:1;
    check((span||kind==="crown"||kind==="veneer")&&v?.length&&base?.length===v.length,
      "Generate the restoration before morphing.");
    check(modes.includes(mode)&&point(center)&&Number.isFinite(radius)&&radius>=.2&&radius<=12&&
      Number.isFinite(strength)&&strength>0&&strength<=1.5&&["soft","firm","sharp"].includes(falloff),
      "Check brush type, center, radius, falloff and strength.");
    check(unit===null||(Number.isInteger(unit)&&unit>=0&&unit<count),"Select a tooth in this design.");
    let delta;
    if(mode==="grab"){
      check(point(stroke.delta),"Drag from a point on the outside of the restoration.");
      const length=Math.hypot(...stroke.delta);
      if(!length)return p;
      // Bound tangential transport relative to the brush diameter. Large
      // changes can be built up with more than one reviewed stroke.
      const factor=Math.min(1,1.5/length,.38*radius/length);
      delta=Array.from(stroke.delta,v=>v*factor);
    }
    const radius2=radius*radius,points=[];
    let closest=radius2,seed=-1;
    for(let k=0;k<v.length;k+=3){
      const d2=(v[k]-center[0])**2+(v[k+1]-center[1])**2+(v[k+2]-center[2])**2;
      if(d2>=radius2)continue;
      const j=k/3;
      if(d2<closest){closest=d2;seed=j}
      const h=axis(p,j);
      if(!h)continue;
      const s=d2/radius2,w=h.weight*influence(s,falloff);
      points.push({...h,k,w,s});
    }
    if(seed<0||!axis(p,seed))return p;
    const selected=span?anatomy.unit[seed>>1]:null;
    if(span&&(selected<0||unit!==null&&unit!==selected))return p;
    const patch=span?points.filter(h=>anatomy.unit[Math.floor(h.k/6)]===selected):points;
    if(!patch.length)return p;
    const field=mode==="flatten"?plane(mesh,patch):mode==="sharpen"?sharpen(mesh,patch):null;
    const out=v.slice();
    let changed=0,maxChange=0;
    for(const h of patch){
      const {k,x,y,z,w,s,limit}=h;
      const current=(v[k]-base[k])*x+(v[k+1]-base[k+1])*y+(v[k+2]-base[k+2])*z;
      let amount;
      if(mode==="grab")amount=transport(r,selected,h,delta);
      else if(mode==="restore")amount=clamp(-current,strength*w);
      else if(mode==="cusp")amount=strength*w*Math.exp(-3*s);
      else if(mode==="groove")amount=-strength*w*(1-10*s)*Math.exp(-10*s);
      else if(mode==="sharpen")amount=w*clamp(field(h)*strength*10,strength);
      else amount=w*clamp(field(h),strength);
      if(Math.abs(amount)<1e-9)continue;
      const offset=clamp(current+amount,limit);
      out[k]=base[k]+offset*x;
      out[k+1]=base[k+1]+offset*y;
      out[k+2]=base[k+2]+offset*z;
      const distance=Math.hypot(out[k]-v[k],out[k+1]-v[k+1],out[k+2]-v[k+2]);
      if(distance){changed++;maxChange=Math.max(maxChange,distance)}
    }
    if(!changed)return p;
    // Existing resume checks enforce the same protected coordinates and
    // total displacement budget across save/load and regular brush strokes.
    const edited=kind==="crown"?crown.resume(r,base,out):
      shell.resume({...r,mesh:{...mesh,vertices:base}},base,out);
    const edit={mode,unit:selected,changed,maxChange};
    return {...p,sculpted:true,result:{...edited,edit}};
  }
  return Object.freeze({apply,drag,modes});
})();
if(typeof module!=="undefined")module.exports=CadMorph;
