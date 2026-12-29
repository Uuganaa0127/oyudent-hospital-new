"use strict";
// Conservative repair of a native scan in millimetres. The original arrays
// are read-only. Never use on a generated restoration: vertex indices there
// encode the fitting surface, the finish line and editable regions.
const CadRepair=(()=>{
  const limits=Object.freeze({vertices:2000000,faces:2000000,loop:64,holes:4096,fillFaces:64000});
  const check=(ok,msg)=>{if(!ok)throw Error(msg)};
  const next=e=>e%3===2?e-2:e+1;
  const buckets=n=>new Uint32Array(2**Math.ceil(Math.log2(Math.max(n,32))));
  function hash(a,b,c=0){
    let h=Math.imul(a,73856093)^Math.imul(b,19349663)^Math.imul(c,83492791);
    h=Math.imul(h^(h>>>16),0x45d9f3b);
    return h^(h>>>16);
  }
  function settings({maxHole=1,removeDebris=false}={}){
    check(Number.isFinite(maxHole)&&maxHole>=0&&maxHole<=3,"Choose a maximum hole diameter from 0 to 3 mm.");
    check(typeof removeDebris==="boolean","Choose whether to remove small islands.");
    return {maxHole,removeDebris};
  }
  const fields={moving:1,automatic:1,voxel:1,rgb:3};
  function validate(mesh){
    const v=mesh?.vertices,t=mesh?.triangles,n=v?.length/3,m=t?.length/3;
    check(Number.isInteger(n)&&n>=3&&n<=limits.vertices&&Number.isInteger(m)&&m>=1&&m<=limits.faces,
      "Repair requires a triangulated scan up to 2,000,000 vertices and 2,000,000 faces.");
    for(let i=0;i<v.length;i++)check(Math.abs(v[i])<=1e5&&Number.isFinite(v[i]),"Invalid scan coordinate.");
    for(let i=0;i<t.length;i++)check(Number.isInteger(t[i])&&t[i]>=0&&t[i]<n,"Invalid scan face index.");
    for(const [key,width] of Object.entries(fields)){
      const data=mesh[key];
      if(data==null)continue;
      check(data.length===n*width,"Mismatched scan attributes.");
      const hi=key==="rgb"&&data.BYTES_PER_ELEMENT!==1?1:key==="voxel"?4294967295:255;
      for(let i=0;i<data.length;i++)
        check(data[i]>=0&&data[i]<=hi&&(hi===1?Number.isFinite(data[i]):Number.isInteger(data[i])),"Invalid scan attribute.");
    }
  }
  // Weld only identical positions and attributes. Never weld close but
  // distinct walls, opposing contact surfaces or a painted seam.
  function weld(mesh,stats){
    const v=mesh.vertices,n=stats.vertices,head=buckets(n),link=new Uint32Array(n),id=new Uint32Array(n);
    const xyz=new Float32Array(3),bits=new Uint32Array(xyz.buffer);
    const {moving,automatic,voxel,rgb}=mesh;
    let budget=32*n+4096;
    outer:for(let i=0;i<n;i++){
      const k=3*i;
      xyz[0]=v[k]||0;xyz[1]=v[k+1]||0;xyz[2]=v[k+2]||0;
      const slot=hash(bits[0],bits[1],bits[2])&(head.length-1);
      for(let p=head[slot];p;p=link[p-1]){
        check(--budget>0,"Too many coincident scan seams. Re-index the source scan.");
        const j=p-1,h=j*3;
        if(v[h]===v[k]&&v[h+1]===v[k+1]&&v[h+2]===v[k+2]&&
          (!moving||moving[j]===moving[i])&&(!automatic||automatic[j]===automatic[i])&&(!voxel||voxel[j]===voxel[i])&&
          (!rgb||rgb[h]===rgb[k]&&rgb[h+1]===rgb[k+1]&&rgb[h+2]===rgb[k+2])){
          id[i]=j;stats.duplicateVertices++;continue outer;
        }
      }
      link[i]=head[slot];head[slot]=i+1;id[i]=i;
    }
    return id;
  }
  function cleaned(mesh,stats){
    const v=mesh.vertices,src=mesh.triangles,id=weld(mesh,stats);
    const used=new Uint8Array(stats.vertices),head=buckets(stats.faces),link=new Uint32Array(stats.faces);
    const t=new Uint32Array(src.length);
    let size=0,budget=32*stats.faces+4096;
    outer:for(let i=0;i<src.length;i+=3){
      const a=id[src[i]],b=id[src[i+1]],c=id[src[i+2]],u=3*a,w=3*b,r=3*c;
      const x=v[w]-v[u],y=v[w+1]-v[u+1],z=v[w+2]-v[u+2],p=v[r]-v[u],q=v[r+1]-v[u+1],s=v[r+2]-v[u+2];
      if((y*s-z*q)**2+(z*p-x*s)**2+(x*q-y*p)**2<=1e-24){stats.degenerateFaces++;continue}
      const lo=Math.min(a,b,c),hi=Math.max(a,b,c),slot=hash(lo,a+b+c-lo-hi,hi)&(head.length-1);
      for(let h=head[slot];h;h=link[h-1]){
        check(--budget>0,"Too many coincident scan faces. Re-index the source scan.");
        const o=(h-1)*3,j=t[o],k=t[o+1],l=t[o+2];
        if((a===j||a===k||a===l)&&(b===j||b===k||b===l)&&(c===j||c===k||c===l)){
          stats.duplicateFaces++;continue outer;
        }
      }
      link[size/3]=head[slot];head[slot]=size/3+1;
      t[size++]=a;t[size++]=b;t[size++]=c;
      used[a]=used[b]=used[c]=1;
    }
    for(let i=0;i<used.length;i++)if(!used[i]&&id[i]===i)stats.unusedVertices++;
    return t.subarray(0,size);
  }
  // Corner e indexes the directed edge t[e] -> t[next(e)]. Store only one
  // hash entry per undirected edge. Mates are +1, 0 on open rims and -1
  // where three or more faces meet. Do not cross non-manifold junctions.
  function topology(t,stats){
    const head=buckets(t.length/2),link=new Uint32Array(t.length),mate=new Int32Array(t.length);
    let budget=32*t.length+4096;
    function edge(a,b,insert=-1){
      const slot=hash(Math.min(a,b),Math.max(a,b))&(head.length-1);
      for(let p=head[slot];p;p=link[p-1]){
        check(--budget>0,"Too many overlapping scan edges. Re-index the source scan.");
        const i=p-1,x=t[i],y=t[next(i)];
        if(a===x&&b===y||a===y&&b===x)return i;
      }
      if(insert>=0){link[insert]=head[slot];head[slot]=insert+1}
      return -1;
    }
    for(let e=0;e<t.length;e++){
      const j=edge(t[e],t[next(e)],e);
      if(j<0)stats.boundaryEdges++;
      else if(!mate[j]){
        stats.boundaryEdges--;mate[e]=j+1;mate[j]=e+1;
        if(t[e]===t[j])stats.windingErrors++;
      }else{
        if(mate[j]>0){
          stats.nonManifoldEdges++;
          if(t[mate[j]-1]===t[j])stats.windingErrors--;
          mate[mate[j]-1]=mate[j]=-1;
        }
        mate[e]=-1;
      }
    }
    return {mate,edge};
  }
  function components(v,t,mate,stats){
    const count=t.length/3,queue=new Uint32Array(count),owner=new Int32Array(stats.vertices);
    const part=new Uint32Array(count),state=new Uint8Array(count);
    const area=new Float64Array(count),span=new Float32Array(count),debris=new Uint8Array(count);
    const unsafe=new Uint8Array(count),junction=new Uint8Array(stats.vertices);
    // Winding cannot propagate through ambiguous edges. For the island
    // count still group all patches sharing at least one scan vertex.
    const parent=new Int32Array(count).fill(-1);
    function root(a){
      while(parent[a]>=0){
        if(parent[parent[a]]>=0)parent[a]=parent[parent[a]];
        a=parent[a];
      }
      return a;
    }
    function join(a,b){
      a=root(a);b=root(b);
      if(a===b)return;
      if(parent[a]>parent[b]){const temp=a;a=b;b=temp}
      parent[a]+=parent[b];parent[b]=a;
    }
    let largest=-1;
    for(let i=0;i<count;i++){
      if(state[i])continue;
      const id=stats.patches++,base=t[i*3]*3,x0=v[base],y0=v[base+1],z0=v[base+2];
      let x1=x0,x2=x0,y1=y0,y2=y0,z1=z0,z2=z0;
      let length=1,flips=0,closed=true,volume=0,conflict=false;
      queue[0]=i;state[i]=1;
      for(let h=0;h<length;h++){
        const f=queue[h],j=3*f,s=state[f];part[f]=id;
        if(s===2)flips++;
        for(let e=j;e<j+3;e++){
          const a=t[e],k=3*a;
          if(!owner[a])owner[a]=id+1;
          else if(owner[a]!==id+1){
            // Point contacts are not detached scraps. Avoid discarding or
            // inferring missing surface across an ambiguous connection.
            unsafe[owner[a]-1]=unsafe[id]=junction[a]=1;
            join(owner[a]-1,id);
          }
          x1=Math.min(x1,v[k]);x2=Math.max(x2,v[k]);
          y1=Math.min(y1,v[k+1]);y2=Math.max(y2,v[k+1]);
          z1=Math.min(z1,v[k+2]);z2=Math.max(z2,v[k+2]);
          const o=mate[e]-1;
          if(o<0){
            closed=false;
            if(o===-2)unsafe[id]=junction[a]=junction[t[next(e)]]=1;
            continue;
          }
          const neighbor=Math.floor(o/3),expect=t[o]===a?3-s:s;
          if(!state[neighbor]){state[neighbor]=expect;queue[length++]=neighbor}
          else if(state[neighbor]!==expect)conflict=true;
        }
        const a=3*t[j],b=3*t[j+1],c=3*t[j+2];
        const x=v[b]-v[a],y=v[b+1]-v[a+1],z=v[b+2]-v[a+2],p=v[c]-v[a],q=v[c+1]-v[a+1],r=v[c+2]-v[a+2];
        const nx=y*r-z*q,ny=z*p-x*r,nz=x*q-y*p;
        area[id]+=.5*Math.sqrt(nx*nx+ny*ny+nz*nz);
        volume+=(s===1?1:-1)*(nx*(v[a]-x0)+ny*(v[a+1]-y0)+nz*(v[a+2]-z0));
      }
      // On an open surface, prefer the assignment changing fewer faces.
      // A closed oriented shell instead uses the sign of its volume.
      if(conflict){
        unsafe[id]=2;stats.orientationConflicts++;
        for(let k=0;k<length;k++)state[queue[k]]=1;
      }else{
        const outward=closed&&Math.abs(volume)>1e-12;
        if(outward&&volume<0&&flips===0)stats.invertedComponents++;
        if(outward?volume<0:flips*2>length){
          for(let k=0;k<length;k++)state[queue[k]]=3-state[queue[k]];
        }
      }
      if(largest<0||area[id]>area[largest])largest=id;
      span[id]=conflict?0:Math.max(x2-x1,y2-y1,z2-z1);
      if(length<=24&&area[id]<=.5&&(x2-x1)**2+(y2-y1)**2+(z2-z1)**2<=1)debris[id]=1;
    }
    for(let i=0;i<stats.patches;i++){
      if(parent[i]<0)stats.components++;
      if(i===largest||unsafe[i]||area[i]>.02*area[largest])debris[i]=0;
      stats.debris+=debris[i];
    }
    return {state,part,span,junction,debris};
  }

  // Reverse the directed boundary so a patch shares every incident edge
  // with opposite winding. Reject sharp cut ends, twisted or crossing rims,
  // existing interior diagonals and near-zero ears. Reuse only rim vertices.
  function triangulate(mesh,t,loop,edge,maxHole,budget){
    const v=mesh.vertices,n=loop.length,ids=loop.map(item=>item[0]).reverse();
    const origin=3*ids[0],p=ids.map(i=>[v[3*i]-v[origin],v[3*i+1]-v[origin+1],v[3*i+2]-v[origin+2]]);
    const normal=[0,0,0];
    let perimeter=0,diameter2=0;
    for(let i=0;i<n;i++){
      const a=p[i],b=p[(i+1)%n];
      if(mesh.moving&&mesh.moving[ids[i]]!==mesh.moving[ids[0]])return;
      for(let k=0;k<3;k++){
        const x=(k+1)%3,y=(k+2)%3;
        normal[k]+=a[x]*b[y]-a[y]*b[x];
      }
      perimeter+=Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
      for(let j=0;j<i;j++){
        const c=p[j];
        diameter2=Math.max(diameter2,(c[0]-a[0])**2+(c[1]-a[1])**2+(c[2]-a[2])**2);
      }
    }
    if(diameter2>maxHole**2+1e-12||perimeter>4.5*Math.sqrt(diameter2))return;
    const magnitude=Math.hypot(...normal);
    if(magnitude<1e-9||magnitude<.015*diameter2)return;
    const unit=normal.map(x=>x/magnitude),abs=unit.map(Math.abs),k=abs.indexOf(Math.max(...abs));
    const x=(k+1)%3,y=(k+2)%3,sign=Math.sign(unit[k]),eps=Math.max(1e-12,1e-9*diameter2);
    const dot=a=>unit[0]*a[0]+unit[1]*a[1]+unit[2]*a[2];
    if(p.some(a=>Math.abs(dot(a))>.1*Math.sqrt(diameter2)))return;
    for(const [a,b,e] of loop){
      const j=3*a,h=3*b,s=3*t[next(next(e))];
      const u=v[h]-v[j],w=v[h+1]-v[j+1],r=v[h+2]-v[j+2],l=v[s]-v[j],m=v[s+1]-v[j+1],o=v[s+2]-v[j+2];
      const face=[w*o-r*m,r*l-u*o,u*m-w*l];
      if(dot(face)<.3*Math.hypot(...face))return;
    }
    const side=(a,b,c)=>sign*((p[b][x]-p[a][x])*(p[c][y]-p[a][y])-(p[b][y]-p[a][y])*(p[c][x]-p[a][x]));
    for(let a=0;a<n;a++){
      const b=(a+1)%n;
      if((p[b][x]-p[a][x])**2+(p[b][y]-p[a][y])**2<eps)return;
      for(let c=a+2;c<n;c++){
        const d=(c+1)%n;
        if(a===d)continue;
        const apart=axis=>Math.min(p[a][axis],p[b][axis])>Math.max(p[c][axis],p[d][axis])||
          Math.max(p[a][axis],p[b][axis])<Math.min(p[c][axis],p[d][axis]);
        if(apart(x)||apart(y))continue;
        if(side(a,b,c)*side(a,b,d)<=eps*eps&&side(c,d,a)*side(c,d,b)<=eps*eps)return;
      }
    }
    const poly=ids.map((_,i)=>i),triangles=[];
    while(poly.length>3){
      let clipped=false;
      const count=poly.length;
      for(let j=0;j<count;j++){
        budget.work-=count;
        if(budget.work<0)return;
        const a=poly[j],b=poly[(j+1)%count],c=poly[(j+2)%count];
        if(side(a,b,c)<=eps||edge(ids[a],ids[c])!==-1)continue;
        if(poly.some(d=>d!==a&&d!==b&&d!==c&&side(a,b,d)>=-eps&&side(b,c,d)>=-eps&&side(c,a,d)>=-eps))continue;
        triangles.push(ids[a],ids[b],ids[c]);poly.splice((j+1)%count,1);clipped=true;break;
      }
      if(!clipped)return;
    }
    if(side(...poly)<=eps)return;
    triangles.push(...poly.map(i=>ids[i]));
    return triangles;
  }
  function holes(mesh,t,{mate,edge},{part,state,span,junction,debris},stats,options){
    const added=[],budget={work:25000000};
    if(!stats.boundaryEdges)return added;
    const outgoing=new Int32Array(stats.vertices),incoming=new Uint8Array(stats.vertices);
    for(let e=0;e<t.length;e++)if(!mate[e]){
      const flip=state[Math.floor(e/3)]===2,a=t[flip?next(e):e],b=t[flip?e:next(e)];
      outgoing[a]=outgoing[a]?-1:e+1;incoming[b]=Math.min(2,incoming[b]+1);
    }
    let closed=0,attempts=0;
    const v=mesh.vertices,loop=[];
    for(let first=0;first<outgoing.length;first++){
      if(outgoing[first]<=0)continue;
      const id=part[Math.floor((outgoing[first]-1)/3)];
      let a=first,length=0,x1=v[3*a],x2=x1,y1=v[3*a+1],y2=y1,z1=v[3*a+2],z2=z1;
      let eligible=options.maxHole>0&&span[id]>0&&!debris[id];
      loop.length=0;
      do{
        if(outgoing[a]<=0||incoming[a]!==1)break;
        const e=outgoing[a]-1,f=Math.floor(e/3),b=t[state[f]===2?e:next(e)];
        outgoing[a]=0;length++;
        if(part[f]!==id||junction[a]||length>limits.loop)eligible=false;
        if(eligible){
          const k=3*a;
          x1=Math.min(x1,v[k]);x2=Math.max(x2,v[k]);
          y1=Math.min(y1,v[k+1]);y2=Math.max(y2,v[k+1]);
          z1=Math.min(z1,v[k+2]);z2=Math.max(z2,v[k+2]);
          loop.push([a,b,e]);
        }
        a=b;
      }while(a!==first);
      if(a!==first||length<3)continue;
      stats.openLoops++;closed+=length;
      const width=Math.max(x2-x1,y2-y1,z2-z1);
      // An arch has a deliberate open outer rim. Never close a loop spanning
      // at least half its connected component, even when measuring a tiny die.
      if(!eligible||width>=.5*span[id]||width>options.maxHole)continue;
      if(++attempts>limits.holes||budget.work<0){stats.limited=true;continue}
      const patch=triangulate(mesh,t,loop,edge,options.maxHole,budget);
      if(budget.work<0)stats.limited=true;
      if(!patch)continue;
      if((added.length+patch.length)/3>Math.min(limits.fillFaces,limits.faces-t.length/3)){
        stats.limited=true;continue;
      }
      stats.smallHoles++;added.push(...patch);
    }
    stats.ambiguousBoundaryEdges=stats.boundaryEdges-closed;
    return added;
  }
  function build(source,indices){
    const used=new Uint32Array(source.vertices.length/3);
    for(let i=0;i<indices.length;i++)used[indices[i]]=1;
    let n=0;
    for(let i=0;i<used.length;i++)if(used[i])used[i]=++n;
    const copy=(data,width,Type)=>{
      const dst=new Type(n*width);
      for(let i=0;i<used.length;i++)if(used[i]){
        const j=width*(used[i]-1);
        for(let k=0;k<width;k++)dst[j+k]=data[i*width+k];
      }
      return dst;
    };
    const v=copy(source.vertices,3,source.vertices instanceof Float64Array?Float64Array:Float32Array);
    const normals=new Float32Array(v.length),t=indices;
    for(let i=0;i<t.length;i++)t[i]=used[t[i]]-1;
    for(let i=0;i<t.length;i+=3){
      const a=t[i]*3,b=t[i+1]*3,c=t[i+2]*3;
      const x=v[b]-v[a],y=v[b+1]-v[a+1],z=v[b+2]-v[a+2],p=v[c]-v[a],q=v[c+1]-v[a+1],r=v[c+2]-v[a+2];
      for(let j=i;j<i+3;j++){
        const k=t[j]*3;
        normals[k]+=y*r-z*q;normals[k+1]+=z*p-x*r;normals[k+2]+=x*q-y*p;
      }
    }
    for(let i=0;i<normals.length;i+=3){
      const size=Math.hypot(normals[i],normals[i+1],normals[i+2])||1;
      normals[i]/=size;normals[i+1]/=size;normals[i+2]/=size;
    }
    const out={vertices:v,triangles:t,normals};
    for(const [key,width] of Object.entries(fields)){
      const data=source[key];
      if(data!=null)out[key]=copy(data,width,key==="voxel"?Uint32Array:key==="rgb"&&data.BYTES_PER_ELEMENT!==1?Float32Array:Uint8Array);
    }
    if(source.colors)out.colors=source.colors.map(c=>c.slice());
    if(source.projected)out.projected=new Float32Array(4*n);
    return out;
  }
  // Topology statistics refer to the canonical (welded, duplicate-free)
  // surface. Counts of duplicate/degenerate faces are reported separately.
  function analyze(mesh,options,apply){
    validate(mesh);
    const stats={vertices:mesh.vertices.length/3,faces:mesh.triangles.length/3,duplicateVertices:0,unusedVertices:0,
      duplicateFaces:0,degenerateFaces:0,components:0,patches:0,debris:0,boundaryEdges:0,openLoops:0,smallHoles:0,
      nonManifoldEdges:0,windingErrors:0,ambiguousBoundaryEdges:0,orientationConflicts:0,invertedComponents:0,limited:false};
    const t=cleaned(mesh,stats);
    if(!t.length){
      check(!apply,"No usable triangles remain. The original scan was left unchanged.");
      return stats;
    }
    const graph=topology(t,stats),groups=components(mesh.vertices,t,graph.mate,stats);
    const added=holes(mesh,t,graph,groups,stats,options);
    if(!apply)return stats;
    const {state,part,debris}=groups;
    let flipped=0,size=0;
    for(let i=0;i<state.length;i++){
      if(options.removeDebris&&debris[part[i]])continue;
      const j=3*i,a=t[j],b=t[j+1],c=t[j+2];
      if(state[i]===2){t[size++]=a;t[size++]=c;t[size++]=b;flipped++}
      else{t[size++]=a;t[size++]=b;t[size++]=c}
    }
    const removedFaces=stats.faces-size/3;
    const changed=!!(added.length||flipped||removedFaces||stats.duplicateVertices||stats.unusedVertices);
    let result=mesh;
    if(changed){
      const indices=new Uint32Array(size+added.length);
      indices.set(t.subarray(0,size));indices.set(added,size);
      result=build(mesh,indices);
    }
    return {before:stats,mesh:result,changed,addedFaces:added.length/3,filled:stats.smallHoles,removedFaces,
      flipped,removedIslands:options.removeDebris?stats.debris:0};
  }
  function inspect(mesh,options){return analyze(mesh,settings(options),false)}
  function repair(mesh,options){
    const r=analyze(mesh,settings(options),true);
    r.after=r.changed?inspect(r.mesh,options):{...r.before};
    return r;
  }
  // Write open scans in their original coordinate frame without restoration
  // topology checks. The file contains XYZ, optional RGB and triangle indices.
  function ply(mesh){
    validate(mesh);
    const {vertices:v,triangles:t,rgb}=mesh,n=v.length/3,m=t.length/3;
    const header=new TextEncoder().encode("ply\nformat binary_little_endian 1.0\ncomment Oyudent CAD scan in millimetres\n"+
      "element vertex "+n+"\nproperty float x\nproperty float y\nproperty float z\n"+
      (rgb?"property uchar red\nproperty uchar green\nproperty uchar blue\n":"")+
      "element face "+m+"\nproperty list uchar int vertex_indices\nend_header\n");
    const bytes=new Uint8Array(header.length+n*(rgb?15:12)+m*13),view=new DataView(bytes.buffer);
    bytes.set(header);
    let offset=header.length;
    for(let i=0;i<v.length;i+=3){
      for(let j=0;j<3;j++,offset+=4)view.setFloat32(offset,v[i+j],true);
      if(rgb)for(let j=0;j<3;j++)bytes[offset++]=rgb.BYTES_PER_ELEMENT===1?rgb[i+j]:Math.round(255*Math.min(1,Math.max(0,rgb[i+j])));
    }
    for(let i=0;i<t.length;i+=3){
      bytes[offset++]=3;
      for(let j=0;j<3;j++,offset+=4)view.setInt32(offset,t[i+j],true);
    }
    return bytes;
  }
  return Object.freeze({inspect,repair,ply,limits});
})();
if(typeof module!=="undefined")module.exports=CadRepair;

