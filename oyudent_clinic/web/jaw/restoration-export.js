"use strict";
// Binary STL in the original oral scan coordinates. No case identifiers,
// source file names, CBCT volume, or scan triangles belong in the output.
const RestorationExport=(()=>{
  const identity=p=>p;
  const point=p=>p?.length===3&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Number.isFinite(p[2]);
  const subtract=(p,q)=>[p[0]-q[0],p[1]-q[1],p[2]-q[2]];
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];

  // The viewer's registration, local bite frame, axis permutation and any
  // local site offset form one affine map. Invert it before rounding to STL.
  function inverse(fromNative){
    if(typeof fromNative!=="function")throw Error("Missing scan transform.");
    const basis=[[0,0,0],[1,0,0],[0,1,0],[0,0,1]].map(p=>fromNative(p));
    if(!basis.every(point))throw Error("Invalid scan transform.");
    const origin=basis[0],[x,y,z]=basis.slice(1).map(p=>subtract(p,origin));
    const rows=[cross(y,z),cross(z,x),cross(x,y)],det=dot(x,rows[0]);
    if(!Number.isFinite(det)||Math.abs(det)<=1e-12*Math.hypot(...x)*Math.hypot(...y)*Math.hypot(...z))
      throw Error("Cannot invert the scan transform.");
    return p=>{
      const d=subtract(p,origin);
      return [dot(rows[0],d)/det,dot(rows[1],d)/det,dot(rows[2],d)/det];
    };
  }

  function nativeVertices(vertices,toNative){
    const out=new Float32Array(vertices.length),seen=new Set();
    for(let i=0;i<vertices.length;i+=3){
      const p=[vertices[i],vertices[i+1],vertices[i+2]];
      if(!point(p))throw Error("Invalid restoration vertex.");
      const next=toNative(p);
      if(!point(next))throw Error("Invalid scan coordinates.");
      out.set(next,i);
      if(!Number.isFinite(out[i]+out[i+1]+out[i+2]))throw Error("Coordinates exceed STL precision.");
      // STL readers reconstruct topology from the serialized positions.
      // A transform can collapse distinct points at float32 precision.
      const key=out[i]+","+out[i+1]+","+out[i+2];
      if(seen.has(key))throw Error("Coincident restoration vertices at STL precision.");
      seen.add(key);
    }
    return out;
  }

  const next=i=>i%3===2?i-2:i+1;
  function topology(t,n){
    const edge=new Map(),twin=new Int32Array(t.length).fill(-1);
    for(let i=0;i<t.length;i++){
      const a=t[i],b=t[next(i)];
      if(!Number.isInteger(a)||a<0||a>=n||!Number.isInteger(b)||b<0||b>=n)
        throw Error("Invalid restoration triangle index.");
      if(a===b)throw Error("Degenerate restoration triangle.");
      const key=Math.min(a,b)*n+Math.max(a,b),j=edge.get(key);
      if(j===undefined)edge.set(key,i);
      else{
        if(twin[j]!==-1)throw Error("Non-manifold restoration edge.");
        if(a===t[j])throw Error("Inconsistent restoration face orientation.");
        twin[i]=j;twin[j]=i;
      }
    }
    if(twin.includes(-1))throw Error("Open restoration boundary. Generate a closed design before export.");
    // A pinched vertex can have perfectly paired edges but multiple
    // disconnected rings of incident triangles. Require one ring per vertex.
    const visited=new Uint8Array(t.length),ring=new Uint8Array(n);
    for(let i=0;i<t.length;i++)if(!visited[i]){
      if(ring[t[i]])throw Error("Non-manifold restoration vertex.");
      ring[t[i]]=1;
      let j=i;
      do{visited[j]=1;j=next(twin[j]);}while(j!==i);
    }
    if(ring.includes(0))throw Error("Unused restoration vertices.");
    // Flood-fill across edges, so detached parts cannot be hidden by the
    // signed volume of a larger component.
    visited.fill(0);visited[0]=1;
    const queue=new Uint32Array(t.length/3);
    let count=1;
    for(let i=0;i<count;i++){
      const first=queue[i];
      for(let k=first;k<first+3;k++){
        const other=twin[k]-twin[k]%3;
        if(!visited[other]){visited[other]=1;queue[count++]=other;}
      }
    }
    if(count!==queue.length)throw Error("Disconnected restoration parts. Generate one joined design.");
  }

  // Separating axes for two triangles, or an edge (a,b,a) and a triangle.
  // Include in-plane edge normals for parallel and coplanar faces. A shared
  // vertex by itself is allowed, but its opposite edge can still pierce the
  // other face. Test those two opposite edges explicitly.
  function overlaps(a,b,c,d,e,f){
    function apart(axis){
      const u=dot(axis,a),v=dot(axis,b),w=dot(axis,c);
      const x=dot(axis,d),y=dot(axis,e),z=dot(axis,f);
      const gap=Math.max(Math.min(u,v,w)-Math.max(x,y,z),Math.min(x,y,z)-Math.max(u,v,w));
      return gap>0&&gap*gap>1e-18*dot(axis,axis);
    }
    const de=subtract(e,d),ef=subtract(f,e),n=cross(de,ef);
    if(apart(n))return false;
    const ab=subtract(b,a),bc=subtract(c,b);
    if(a!==c&&apart(cross(ab,bc)))return false;
    const left=a===c?[ab]:[ab,bc,subtract(a,c)],right=[de,ef,subtract(d,f)];
    for(const u of left){
      if(apart(cross(n,u)))return false;
      for(const v of right)if(apart(cross(u,v)))return false;
    }
    for(const v of right)if(apart(cross(n,v)))return false;
    return true;
  }
  function intersection(a,b,c,d,e,f){
    if(a!==d&&a!==e&&a!==f){
      if(b===d||b===e||b===f)return intersection(b,c,a,d,e,f);
      if(c===d||c===e||c===f)return intersection(c,a,b,d,e,f);
      return overlaps(a,b,c,d,e,f);
    }
    // Rotate both triangles onto their common vertex without changing winding.
    if(a===e)return intersection(a,b,c,e,f,d);
    if(a===f)return intersection(a,b,c,f,d,e);
    if(b===f||c===e){
      // Two neighbors sharing an edge can overlap only if they fold flat
      // onto the same side. Their oriented normals then point opposite ways.
      const n=cross(subtract(b,a),subtract(c,a)),m=cross(subtract(e,a),subtract(f,a));
      const k=cross(n,m);
      return dot(n,m)<0&&dot(k,k)<=1e-22*dot(n,n)*dot(m,m);
    }
    return overlaps(b,c,b,d,e,f)||overlaps(e,f,e,a,b,c);
  }

  function checkIntersections(v,t){
    const points=Array.from({length:v.length/3},(_,i)=>[v[3*i],v[3*i+1],v[3*i+2]]);
    const faces=[];
    for(let i=0;i<t.length;i+=3){
      const a=points[t[i]],b=points[t[i+1]],c=points[t[i+2]];
      const lo=[],hi=[];
      for(let j=0;j<3;j++){
        lo.push(Math.min(a[j],b[j],c[j]));hi.push(Math.max(a[j],b[j],c[j]));
      }
      faces.push({a,b,c,lo,hi,id:i/3});
    }
    // Median partitioning bounds tree depth even on long thin spans.
    function tree(items){
      const lo=items[0].lo.slice(),hi=items[0].hi.slice();
      for(const face of items)for(let i=0;i<3;i++){
        lo[i]=Math.min(lo[i],face.lo[i]);hi[i]=Math.max(hi[i],face.hi[i]);
      }
      if(items.length<=6)return {lo,hi,items};
      let axis=0;
      for(let i=1;i<3;i++)if(hi[i]-lo[i]>hi[axis]-lo[axis])axis=i;
      items.sort((a,b)=>a.lo[axis]+a.hi[axis]-b.lo[axis]-b.hi[axis]);
      const half=items.length>>1;
      return {lo,hi,left:tree(items.slice(0,half)),right:tree(items.slice(half))};
    }
    const separate=(a,b)=>a.lo[0]>b.hi[0]||a.hi[0]<b.lo[0]||a.lo[1]>b.hi[1]||
      a.hi[1]<b.lo[1]||a.lo[2]>b.hi[2]||a.hi[2]<b.lo[2];
    // Pathological coincident bounds could visit quadratically many pairs.
    // Fail closed if the local validation budget is exhausted.
    let budget=80000000;
    function visit(a,b){
      if(--budget<0)throw Error("Too many overlapping faces to verify the STL.");
      if(separate(a,b))return;
      if(a.items&&b.items){
        for(const p of a.items)for(const q of b.items){
          budget--;
          if((a===b&&p.id>=q.id)||separate(p,q))continue;
          budget-=20;
          if(intersection(p.a,p.b,p.c,q.a,q.b,q.c))
            throw Error("Self-intersection at faces "+p.id+" and "+q.id+". Adjust the design before export.");
        }
      }else if(a===b){
        visit(a.left,a.left);visit(a.left,a.right);visit(a.right,a.right);
      }else if(a.items){
        visit(a,b.left);visit(a,b.right);
      }else{
        visit(b,a.left);visit(b,a.right);
      }
    }
    const root=tree(faces);
    visit(root,root);
    if(budget<0)throw Error("Too many overlapping faces to verify the STL.");
  }

  function encode(mesh,toNative=identity){
    const v=mesh?.vertices,t=mesh?.triangles;
    const triples=a=>(Array.isArray(a)||ArrayBuffer.isView(a))&&a.length>=3&&a.length%3===0;
    if(!triples(v)||!triples(t)||typeof toNative!=="function")throw Error("Missing or malformed restoration mesh.");
    if(t.length>3000000||v.length>3000000)throw Error("Restoration too large for local STL export.");
    const xyz=nativeVertices(v,toNative);
    topology(t,xyz.length/3);
    const normals=new Float32Array(t.length);
    let volume6=0;
    for(let i=0;i<t.length;i+=3){
      const a=3*t[i],b=3*t[i+1],c=3*t[i+2];
      const u=xyz[b]-xyz[a],v=xyz[b+1]-xyz[a+1],w=xyz[b+2]-xyz[a+2];
      const r=xyz[c]-xyz[a],s=xyz[c+1]-xyz[a+1],h=xyz[c+2]-xyz[a+2];
      const x=v*h-w*s,y=w*r-u*h,z=u*s-v*r,len=Math.hypot(x,y,z);
      if(!(len>1e-12))throw Error("Degenerate restoration triangle at STL precision.");
      normals[i]=x/len;normals[i+1]=y/len;normals[i+2]=z/len;
      // Subtract the first point to limit cancellation for off-centre scans.
      volume6+=x*(xyz[a]-xyz[0])+y*(xyz[a+1]-xyz[1])+z*(xyz[a+2]-xyz[2]);
    }
    if(!Number.isFinite(volume6)||Math.abs(volume6)<1e-9)throw Error("Restoration has no enclosed volume.");
    checkIntersections(xyz,t);
    const sign=volume6<0?-1:1;
    const bytes=new Uint8Array(84+50*(t.length/3)),view=new DataView(bytes.buffer);
    bytes.set(new TextEncoder().encode("OYUDENT | RESEARCH ONLY | NOT FOR FABRICATION OR CLINICAL USE | SCAN mm"));
    view.setUint32(80,t.length/3,true);
    for(let i=0,at=84;i<t.length;i+=3,at+=50){
      for(let k=0;k<3;k++){
        view.setFloat32(at+4*k,sign*normals[i+k],true);
        const index=3*t[i+(sign<0&&k?3-k:k)];
        for(let j=0;j<3;j++)view.setFloat32(at+12+12*k+4*j,xyz[index+j],true);
      }
    }
    return bytes;
  }

  function download(mesh,toNative,kind){
    if(!["veneer","crown","rpd","bridge"].includes(kind))throw Error("Unknown restoration type.");
    const file=new Blob([encode(mesh,toNative)],{type:"model/stl"});
    const link=document.createElement("a"),url=URL.createObjectURL(file);
    try{
      link.download="Oyudent-"+kind+"-research-only.stl";
      link.href=url;link.hidden=true;
      document.body.append(link);
      link.click();
    }finally{
      link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
    }
  }
  return Object.freeze({encode,download,inverse});
})();
if(typeof module!=="undefined")module.exports=RestorationExport;
