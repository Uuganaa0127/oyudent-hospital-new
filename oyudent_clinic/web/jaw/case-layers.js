"use strict";
// Build an independent snapshot of the current study. The explorer may change
// section materials, project vertices or move the snapshot without editing it.
const CaseLayers=(()=>{
  const maxVertices=3000000,maxIndices=18000000,maxPoints=12000;
  const check=ok=>{if(!ok)throw Error("Invalid case geometry.")};
  function budget(vertices,indices){
    if(vertices>maxVertices || indices>maxIndices)
      throw Error("This study is too large for a separate layer view.");
  }
  function size(mesh){
    const count=mesh.vertices.length/3,n=mesh.triangles.length;
    check(Number.isSafeInteger(count) && count>=0 && Number.isSafeInteger(n) && n>=0 && n%3===0);
    budget(count,n);
    if(mesh.normals)check(mesh.normals.length===count*3);
    if(mesh.moving)check(mesh.moving.length===count);
    return count;
  }

  // Count shared vertices once within each group. Faces crossing a label
  // boundary stay together as unassigned surface, never as a guessed jaw.
  function classify(mesh,count){
    const {triangles:t,moving:m}=mesh,seen=new Uint8Array(count);
    const group=new Uint8Array(t.length/3);
    let vertices=0;
    for(let i=0;i<t.length;i+=3){
      const label=m?.[t[i]];
      const id=(label===1 || label===2) && m[t[i+1]]===label && m[t[i+2]]===label ? label : 0;
      group[i/3]=id;
      const mask=1<<id;
      for(let j=i;j<i+3;j++){
        const v=t[j];
        check(Number.isInteger(v) && v>=0 && v<count);
        if(!(seen[v]&mask)){seen[v]|=mask;vertices++}
      }
    }
    return {vertices,group};
  }
  function copyRaw(out,mesh,group){
    const lookup=new Int32Array(mesh.vertices.length/3);
    let vertex=0,start=0;
    for(const id of [0,1,2]){
      lookup.fill(-1);
      const first=start;
      for(let i=0;i<group.length;i++){
        if(group[i]!==id)continue;
        if(first===start)out.sections.push({name:"cbct-"+id,source:"cbct",start,vertex});
        for(let j=i*3;j<i*3+3;j++){
          const v=mesh.triangles[j];
          if(lookup[v]===-1){
            lookup[v]=vertex;
            for(let k=0;k<3;k++){
              out.vertices[vertex*3+k]=mesh.vertices[v*3+k];
              if(mesh.normals)out.normals[vertex*3+k]=mesh.normals[v*3+k];
            }
            out.moving[vertex++]=id;
          }
          out.triangles[start++]=lookup[v];
        }
      }
    }
  }
  function copyModel(out,model,count){
    const {sections,triangles}=model;
    check(sections.length>0 && sections.length<=42 && sections[0].start===0 && sections[0].vertex===0);
    const used=new Set();
    for(let i=0;i<sections.length;i++){
      const {id,start,vertex}=sections[i],next=sections[i+1];
      const end=next?.start??triangles.length,limit=next?.vertex??count;
      check(Number.isInteger(id) && id>=1 && id<=42 && !used.has(id));
      check(Number.isInteger(limit) && limit>vertex && limit<=count &&
        end>start && end<=triangles.length && end%3===0);
      used.add(id);
      for(let j=start;j<end;j++){
        const v=triangles[j];
        check(Number.isInteger(v) && v>=vertex && v<limit);
      }
      out.sections.push({name:"ai-"+id,source:"ai",start,vertex});
    }
    out.vertices.set(model.vertices);out.triangles.set(triangles);
    if(model.normals)out.normals.set(model.normals);
    if(model.moving)out.moving.set(model.moving);
  }
  // Compute normals in study coordinates, after registration.
  function normals(out,start,end,vertex,limit){
    const {vertices:p,triangles:t,normals:n}=out;
    for(let i=start;i<end;i+=3){
      const a=t[i]*3,b=t[i+1]*3,c=t[i+2]*3;
      const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2];
      const u=p[c]-p[a],v=p[c+1]-p[a+1],w=p[c+2]-p[a+2];
      for(let j=i;j<i+3;j++){
        const k=t[j]*3;
        n[k]+=y*w-z*v;n[k+1]+=z*u-x*w;n[k+2]+=x*v-y*u;
      }
    }
    for(let i=vertex*3;i<limit*3;i+=3){
      const length=Math.hypot(n[i],n[i+1],n[i+2])||1;
      n[i]/=length;n[i+1]/=length;n[i+2]/=length;
    }
  }
  function copyOral(out,arch,start,vertex,count){
    const {vertices,triangles}=arch.mesh;
    for(let i=0;i<count;i++){
      const j=i*3;
      const point=arch.registration([vertices[j],vertices[j+1],vertices[j+2]]);
      check(point?.length===3);
      out.vertices.set(point,(vertex+i)*3);
    }
    for(let i=0;i<triangles.length;i++){
      const v=triangles[i];
      check(Number.isInteger(v) && v>=0 && v<count);
      out.triangles[start+i]=vertex+v;
    }
    normals(out,start,start+triangles.length,vertex,vertex+count);
  }
  // Point-only imports get small, disconnected markers. Never fill gaps or
  // infer a continuous oral surface from a sparse sample.
  const axes=[[1,0,0],[0,1,0],[-1,0,0],[0,-1,0],[0,0,1],[0,0,-1]];
  const faces=[0,1,4,1,2,4,2,3,4,3,0,4,1,0,5,2,1,5,3,2,5,0,3,5];
  function copyPoints(out,points,start,vertex,samples){
    for(let i=0;i<samples;i++,vertex+=6){
      const p=points[Math.floor(i*points.length/samples)];
      check(p?.length===3);
      for(let j=0;j<6;j++)for(let k=0;k<3;k++){
        const target=(vertex+j)*3+k;
        out.vertices[target]=p[k]+.16*axes[j][k];
        out.normals[target]=axes[j][k];
      }
      for(const v of faces)out.triangles[start++]=vertex+v;
    }
  }
  function build({mesh,model,arches,demo}){
    const base=model??mesh;
    const count=base?size(base):0;
    const raw=!model && base?classify(base,count):null;
    let vertices=raw?.vertices??count,indices=base?.triangles.length??0;
    const waiting=[],oral=[];
    for(const side of ["upper","lower"]){
      const arch=arches?.[side];
      if(!arch || arch.demo)continue;
      // session.js clears arches on study change. Only accepted manual/auto
      // fits have both a transform and a separate array of aligned points.
      // The unverified original-coordinates shortcut reuses arch.points.
      if(demo || !base || typeof arch.registration!=="function" ||
         !arch.aligned?.length || arch.aligned===arch.points){
        waiting.push(side);continue;
      }
      const solid=!!arch.mesh?.triangles?.length;
      const samples=solid?0:Math.min(maxPoints,arch.aligned.length);
      const n=solid?size(arch.mesh):6*samples;
      const section={name:"oral-"+side,source:solid?"oral":"points",start:indices,vertex:vertices};
      oral.push({section,arch,n,samples,jaw:side==="upper"?2:1});
      vertices+=n;indices+=solid?arch.mesh.triangles.length:24*samples;
    }
    budget(vertices,indices);
    const out={vertices:new Float32Array(3*vertices),normals:new Float32Array(3*vertices),
      moving:new Uint8Array(vertices),triangles:new Uint32Array(indices),
      projected:new Float32Array(4*vertices),sections:[]};
    if(model)copyModel(out,model,count);
    else if(raw)copyRaw(out,base,raw.group);
    if(base && !base.normals)normals(out,0,base.triangles.length,0,raw?.vertices??count);
    for(const {section,arch,n,samples,jaw} of oral){
      const {start,vertex}=section;
      out.sections.push(section);
      if(samples)copyPoints(out,arch.aligned,start,vertex,samples);
      else copyOral(out,arch,start,vertex,n);
      out.moving.fill(jaw,vertex,vertex+n);
    }
    check(out.vertices.every(Number.isFinite) && out.normals.every(Number.isFinite));
    return {mesh:out,waiting};
  }
  return {build};
})();
if(typeof module!=="undefined")module.exports=CaseLayers;
