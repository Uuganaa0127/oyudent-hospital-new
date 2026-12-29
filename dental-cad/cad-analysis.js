"use strict";
// Geometric inspection in a shared, millimetre work frame (+Z toward the
// opposing arch). These are sampled distances, not fit or strength checks.
const CadAnalysis=(()=>{
  function validate(mesh){
    const v=mesh?.vertices,t=mesh?.triangles;
    if(!(v?.length>=9&&t?.length>=3&&v.length%3===0&&t.length%3===0))
      throw Error("Select a triangulated surface for inspection.");
    for(let i=0;i<v.length;i++)if(!Number.isFinite(v[i]))
      throw Error("Invalid surface coordinate.");
    for(let i=0;i<t.length;i++)if(!Number.isInteger(t[i])||t[i]<0||t[i]>=v.length/3)
      throw Error("Invalid surface triangle.");
    return v.length/3;
  }
  function summary(values,eligible){
    let min=Infinity,max=-Infinity,count=0;
    for(let i=0;i<values.length;i++)if(Number.isFinite(values[i])){
      min=Math.min(min,values[i]);max=Math.max(max,values[i]);count++;
    }
    return {values,min:count?min:NaN,max:count?max:NaN,count,coverage:eligible?count/eligible:0};
  }

  // A MarginLab shell starts with a shared rim, 47 inner bands and their
  // centre, followed by 24 lateral + 47 occlusal bands and a second centre.
  // The other generators store successive pairs (fitting, exterior).
  function exterior(result,n){
    if(result.kind==="crown"){
      const rays=(n-2)/(1+47+24+47),start=result.outerStart??(48*rays+1);
      if(!Number.isInteger(start)||start<3||start>=n)
        throw Error("Expected a crown generated from a preparation margin.");
      return i=>i>=start;
    }
    if(!["veneer","bridge","rpd","splint"].includes(result.kind)||n%2)
      throw Error("Expected a generated restoration with a fitting surface.");
    return i=>(i&1)===1;
  }

  // Bin the queries rather than the triangles. Even a triangle covering
  // the entire restoration needs no extra storage. Evaluate barycentric Z
  // at the original vertex XY, never at a raster pixel or nearest vertex.
  function projection(vertices){
    const n=vertices.length/3,size=Math.min(256,Math.ceil(Math.sqrt(n/2)));
    let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
    for(let i=0;i<vertices.length;i+=3){
      x0=Math.min(x0,vertices[i]);x1=Math.max(x1,vertices[i]);
      y0=Math.min(y0,vertices[i+1]);y1=Math.max(y1,vertices[i+1]);
    }
    const dx=(size-1)/(x1-x0||1),dy=(size-1)/(y1-y0||1);
    const col=x=>Math.floor((x-x0)*dx),row=y=>Math.floor((y-y0)*dy);
    const head=new Int32Array(size*size).fill(-1),next=new Int32Array(n);
    for(let i=0;i<n;i++){
      const cell=row(vertices[3*i+1])*size+col(vertices[3*i]);
      next[i]=head[cell];head[cell]=i;
    }
    return function heights({vertices:v,triangles:t},top){
      const z=new Float64Array(n).fill(top?-Infinity:Infinity);
      let budget=80000000;
      for(let i=0;i<t.length;i+=3){
        const a=t[i]*3,b=t[i+1]*3,c=t[i+2]*3;
        const x=v[a],y=v[a+1],u=v[b]-x,w=v[b+1]-y,p=v[c]-x,q=v[c+1]-y;
        const det=u*q-w*p;
        if(Math.abs(det)<1e-14)continue; // Edge-on triangles have no footprint.
        const left=Math.max(0,col(Math.min(x,v[b],v[c]))),
          right=Math.min(size-1,col(Math.max(x,v[b],v[c]))),
          bottom=Math.max(0,row(Math.min(y,v[b+1],v[c+1]))),
          upper=Math.min(size-1,row(Math.max(y,v[b+1],v[c+1])));
        if(left>right||bottom>upper)continue;
        budget-=(right-left+1)*(upper-bottom+1);
        if(budget<0)throw Error("Too many overlapping triangles to check clearance.");
        for(let j=bottom;j<=upper;j++)for(let k=left;k<=right;k++){
          for(let id=head[j*size+k];id!==-1;id=next[id]){
            if(--budget<0)throw Error("Too many overlapping triangles to check clearance.");
            const px=vertices[3*id]-x,py=vertices[3*id+1]-y;
            const s=(px*q-py*p)/det,r=(u*py-w*px)/det;
            if(s< -1e-9||r< -1e-9||s+r>1+1e-9)continue;
            const h=v[a+2]+s*(v[b+2]-v[a+2])+r*(v[c+2]-v[a+2]);
            z[id]=top?Math.max(z[id],h):Math.min(z[id],h);
          }
        }
      }
      return z;
    };
  }

  // For each vertex visible from above, compare the upper envelope of the
  // design with the lower envelope of the opposing scan. Negative means
  // vertical overlap. No coverage means unknown, not positive clearance.
  // Optional result restricts visibility to the designated exterior shell.
  function clearance(design,opposing,result){
    const n=validate(design),v=design.vertices;
    validate(opposing);
    const outside=result&&result.kind!=="cast"?exterior(result,n):null,heights=projection(v);
    const top=heights(design,true),base=heights(opposing,false);
    const values=new Float32Array(n).fill(NaN);
    let eligible=0;
    for(let i=0;i<n;i++){
      if(outside&&!outside(i))continue;
      if(Math.abs(top[i]-v[3*i+2])>1e-6)continue;
      eligible++;
      if(Number.isFinite(base[i]))values[i]=base[i]-v[3*i+2];
    }
    return summary(values,eligible);
  }

  function segment2(x,y,z,u,v,w){
    const t=Math.min(1,Math.max(0,(x*u+y*v+z*w)/(u*u+v*v+w*w||1)));
    return (x-t*u)**2+(y-t*v)**2+(z-t*w)**2;
  }
  // Orthogonal projection onto the face, or a closest point on one of its
  // edges when the projected point falls outside. All bounds are squared.
  function distance2(v,a,b,c,x,y,z){
    const u=v[b]-v[a],w=v[b+1]-v[a+1],h=v[b+2]-v[a+2];
    const p=v[c]-v[a],q=v[c+1]-v[a+1],r=v[c+2]-v[a+2];
    x-=v[a];y-=v[a+1];z-=v[a+2];
    const uu=u*u+w*w+h*h,vv=p*p+q*q+r*r,uv=u*p+w*q+h*r;
    const du=x*u+y*w+z*h,dv=x*p+y*q+z*r,det=uu*vv-uv*uv;
    const s=du*vv-dv*uv,t=dv*uu-du*uv;
    if(det>0&&s>=0&&t>=0&&s+t<=det){
      const k=s/det,l=t/det;
      return (x-k*u-l*p)**2+(y-k*w-l*q)**2+(z-k*h-l*r)**2;
    }
    return Math.min(segment2(x,y,z,u,w,h),segment2(x,y,z,p,q,r),
      segment2(x-u,y-w,z-h,p-u,q-w,r-h));
  }

  // Median-split bounds tree over selected faces. A nearest-vertex lookup
  // overestimates separation on coarse/oblique preparation surfaces.
  function surfaceIndex({vertices:v,triangles:t},accept){
    const faces=[];
    for(let i=0;i<t.length;i+=3){
      if(!accept(t[i],t[i+1],t[i+2]))continue;
      const a=t[i]*3,b=t[i+1]*3,c=t[i+2]*3;
      faces.push({a,b,c,center:[v[a]+v[b]+v[c],v[a+1]+v[b+1]+v[c+1],v[a+2]+v[b+2]+v[c+2]]});
    }
    if(!faces.length)return null;
    function build(items){
      const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
      for(const {a,b,c} of items)for(let k=0;k<3;k++){
        lo[k]=Math.min(lo[k],v[a+k],v[b+k],v[c+k]);
        hi[k]=Math.max(hi[k],v[a+k],v[b+k],v[c+k]);
      }
      if(items.length<=8)return {lo,hi,items};
      let axis=0;
      for(let k=1;k<3;k++)if(hi[k]-lo[k]>hi[axis]-lo[axis])axis=k;
      items.sort((p,q)=>p.center[axis]-q.center[axis]);
      const mid=items.length>>1;
      return {lo,hi,left:build(items.slice(0,mid)),right:build(items.slice(mid))};
    }
    const root=build(faces);
    let budget=80000000;
    function bound({lo,hi},x,y,z){
      return Math.max(lo[0]-x,0,x-hi[0])**2+
        Math.max(lo[1]-y,0,y-hi[1])**2+Math.max(lo[2]-z,0,z-hi[2])**2;
    }
    function nearest(node,x,y,z,best){
      if(--budget<0)throw Error("Too many overlapping faces to check distance.");
      if(node.items){
        for(const {a,b,c} of node.items)best=Math.min(best,distance2(v,a,b,c,x,y,z));
        return best;
      }
      const {left,right}=node,l=bound(left,x,y,z),r=bound(right,x,y,z);
      if(Math.min(l,r)<best)best=nearest(l<r?left:right,x,y,z,best);
      if(Math.max(l,r)<best)best=nearest(l<r?right:left,x,y,z,best);
      return best;
    }
    return (x,y,z,maxDistance)=>{
      const limit=maxDistance*maxDistance;
      const best=nearest(root,x,y,z,limit+1e-10);
      return best<=limit?Math.sqrt(best):NaN;
    };
  }

  // Query a different surface while preserving the original design's
  // vertex indexing. Reject out-of-range queries instead of clipping them.
  function distance(result,target,{accept=()=>true,maxDistance=Infinity}={}){
    const n=validate(result?.mesh),outside=exterior(result,n);
    if(target!==result.mesh)validate(target);
    if(!(maxDistance>=0)||typeof accept!=="function")throw Error("Invalid surface distance settings.");
    const nearest=surfaceIndex(target,accept),values=new Float32Array(n).fill(NaN);
    if(!nearest){
      if(target===result.mesh)throw Error("No fitting triangles in this restoration.");
      return summary(values,0);
    }
    const v=result.mesh.vertices;
    let eligible=0;
    for(let i=0;i<n;i++)if(outside(i)){
      values[i]=nearest(v[i*3],v[i*3+1],v[i*3+2],maxDistance);eligible++;
    }
    return summary(values,eligible);
  }

  // Distance to the *nearest fitting triangle* is not a normal ray cast.
  // It includes narrow lateral walls and can cross a hollow or concavity.
  // The common crown rim itself is excluded from the exterior samples.
  function thickness(result){
    if(!result?.mesh?.vertices)throw Error("Generate a restoration to check wall thickness.");
    const outside=exterior(result,result.mesh.vertices.length/3);
    return distance(result,result.mesh,{accept:(a,b,c)=>!outside(a)&&!outside(b)&&!outside(c)});
  }

  // Return line segments in work coordinates. A tangent vertex contributes
  // no line. Edges shared by coplanar faces cancel, leaving the patch outline.
  function section(mesh,axis,value){
    if(![0,1,2].includes(axis)||!Number.isFinite(value))throw Error("Invalid section plane.");
    validate(mesh);
    const {vertices:v,triangles:t}=mesh,lines=[],edges=new Map();
    function vertex(i){const p=[v[i],v[i+1],v[i+2]];p[axis]=value;return p}
    function edge(a,b,coplanar){
      if(a>b){const tmp=a;a=b;b=tmp}
      const key=a*v.length+b;
      if(!edges.has(key))edges.set(key,{a,b,count:0,side:false});
      const e=edges.get(key);
      if(coplanar)e.count++;else e.side=true;
    }
    function crossing(a,b){
      if(a>b){const tmp=a;a=b;b=tmp}
      const ratio=(value-v[a+axis])/(v[b+axis]-v[a+axis]);
      const p=[0,1,2].map(k=>v[a+k]+ratio*(v[b+k]-v[a+k]));
      p[axis]=value;
      return p;
    }
    function add(p,q){
      if(p[0]!==q[0]||p[1]!==q[1]||p[2]!==q[2])lines.push([p,q]);
    }
    for(let i=0;i<t.length;i+=3){
      const a=t[i]*3,b=t[i+1]*3,c=t[i+2]*3;
      const da=v[a+axis]-value,db=v[b+axis]-value,dc=v[c+axis]-value;
      if(Math.min(da,db,dc)>0||Math.max(da,db,dc)<0)continue;
      if(da===0&&db===0&&dc===0){edge(a,b,true);edge(b,c,true);edge(c,a,true);continue}
      if(da===0&&db===0){edge(a,b,false);continue}
      if(db===0&&dc===0){edge(b,c,false);continue}
      if(dc===0&&da===0){edge(c,a,false);continue}
      const points=[];
      if(da===0)points.push(vertex(a));
      if(db===0)points.push(vertex(b));
      if(dc===0)points.push(vertex(c));
      if(da*db<0)points.push(crossing(a,b));
      if(db*dc<0)points.push(crossing(b,c));
      if(dc*da<0)points.push(crossing(c,a));
      if(points.length===2)add(points[0],points[1]);
    }
    for(const {a,b,count,side} of edges.values())if(side||count===1)add(vertex(a),vertex(b));
    return lines;
  }
  return Object.freeze({clearance,thickness,section,distance,surfaceIndex});
})();
if(typeof module!=="undefined")module.exports=CadAnalysis;
