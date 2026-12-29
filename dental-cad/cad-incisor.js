"use strict";
// The public FDI 21 teaching die is a measured surface. Its label transition
// supplies a reference curve, not a finished crown or an automatic detection.
// See intellident-ai/teethPreparationData, test Data/6158-21_labeledPrepFinal.vtp
// (MIT, Copyright 2024 intellident-ai). The donated anatomy is a separate scan.
const CadIncisor=(()=>{
  const node=typeof module!=="undefined";
  const project=node?require("./cad-project"):CadProject,crown=node?require("./cad-crown"):CadCrown;
  const lab=node?require("./margin"):MarginLab,surface=node?require("./surface"):Surface;
  const {N,step}=lab;
  const check=ok=>{if(!ok)throw Error("Load the matching FDI 21 teaching die and labelled margin.")};

  function referenceRing(p,line){
    const ids=line?.indices,points=line?.ring;
    check(p.raw.vertices.length===20520*3&&p.raw.triangles.length===40159*3);
    if(ids){
      check(ids.length===176&&new Set(ids).size===ids.length);
      return Array.from(ids,(id,i)=>{
        check(Number.isInteger(id)&&id>=0&&id<20520);
        const j=3*id;
        if(points)check([0,1,2].every(k=>Math.abs(points[i]?.[k]-p.raw.vertices[j+k])<1e-4));
        return Array.from(p.scan.vertices.subarray(j,j+3));
      });
    }
    check(points?.length===176&&points.every(q=>q?.length===3&&q.every(Number.isFinite)));
    const data={vertices:Float32Array.from(points.flat()),triangles:[]};
    const {vertices:v}=project.work(data,p.axis,p.tilt);
    return points.map((_,i)=>Array.from(v.subarray(i*3,i*3+3)));
  }

  // Find a closed path on the same 0.1 mm profile grid as the editable crown.
  // Minimize squared distance to the nearest 3D label segment, not just its
  // XY projection. The steep ledge makes the two projections very different.
  function fit(mesh,center,ring){
    const profiles=lab.sample(mesh,center);
    const segments=ring.map(([x,y,z],i)=>{
      const q=ring[(i+1)%ring.length],u=q[0]-x,v=q[1]-y,w=q[2]-z;
      return {x,y,z,u,v,w,length2:u*u+v*v+w*w};
    });
    function distance2(a,b,c){
      let best=Infinity;
      for(const {x,y,z,u,v,w,length2} of segments){
        const dx=a-x,dy=b-y,dz=c-z;
        const t=length2?Math.max(0,Math.min(1,(dx*u+dy*v+dz*w)/length2)):0;
        best=Math.min(best,(dx-t*u)**2+(dy-t*v)**2+(dz-t*w)**2);
      }
      return best;
    }
    const candidates=profiles.map((h,i)=>{
      const angle=2*Math.PI*i/N,x=Math.cos(angle),y=Math.sin(angle),row=[];
      for(let j=0;j<=72&&Number.isFinite(h[j]);j++){
        if(j<14)continue;
        const z=h[j],d2=distance2(center[0]+j*step*x,center[1]+j*step*y,z);
        if(d2<=.5**2)row.push({j,z,d2});
      }
      return row;
    });
    // Try every feasible first sample to enforce the same continuity across
    // the seam as everywhere else. Reject a discontinuity instead of filling it.
    let best=Infinity,indices;
    for(const start of candidates[0]){
      let prev=[{...start,cost:start.d2}];
      for(let i=1;i<=N&&prev.length;i++){
        const next=[];
        for(const q of i===N?[start]:candidates[i]){
          let cost=Infinity,parent=null;
          for(const p of prev){
            const dj=q.j-p.j,dz=q.z-p.z;
            if(Math.abs(dj)>5||Math.abs(dz)>.65)continue;
            const value=p.cost+(i===N?0:q.d2)+.001*dj*dj+.02*dz*dz;
            if(value<cost){cost=value;parent=p}
          }
          if(cost<best)next.push({...q,cost,parent});
        }
        prev=next;
      }
      if(prev.length&&prev[0].cost<best){
        best=prev[0].cost;indices=[];
        for(let p=prev[0].parent;p;p=p.parent)indices.unshift(p.j);
      }
    }
    check(indices?.length===N);
    // Restore re-samples the real scan and runs the normal shoulder checks.
    return crown.restore(mesh,center,indices);
  }

  function create(mesh,line,reference){
    check(mesh?.vertices&&mesh.triangles);
    crown.validateReference(reference);
    const raw=mesh.normals?mesh:surface.fromTriangles(mesh.vertices,mesh.triangles,[239,226,202]);
    // This orientation was chosen for the supplied die only. Its full native
    // geometry remains intact for axis changes, project storage and export.
    const p=project.reset(project.create(raw),"crown","+Z",[15,-2]);
    const ring=referenceRing(p,line);
    const center=[0,1,2].map(k=>ring.reduce((sum,q)=>sum+q[k],0)/ring.length);
    const trace=fit(p.scan,center,ring);
    Object.assign(p,{title:"Incisor study · 21",tooth:21,sample:"incisor",demo:true,
      notes:"Real preparation and labelled margin from intellident-ai. The crown uses a separate donor tooth. Research only."});
    Object.assign(p.options,{kind:"incisor",reference,donor:"21",scale:1.1});
    return project.generate(project.mark(p,[center],trace));
  }
  return Object.freeze({create});
})();
if(typeof module!=="undefined")module.exports=CadIncisor;
