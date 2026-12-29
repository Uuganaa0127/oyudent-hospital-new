"use strict";
// Slice the registered teaching mesh in the original CBCT frame. Cache voxel
// coordinates only, so zooming and panning always use the current MPR projection.
const ScanContours=(()=>{
  const cache=new WeakMap();
  function section(scan,mesh,axis,index){
    const {vertices:v,triangles:t}=mesh;
    let entry=cache.get(mesh);
    if(!entry || entry.scan!==scan || entry.v!==v || entry.t!==t){
      entry={scan,v,t,slices:[new Map(),new Map(),new Map()]};
      cache.set(mesh,entry);
    }
    const slices=entry.slices[axis];
    if(slices.has(index))return slices.get(index);
    const step=scan.basis.map((row,k)=>row[k]),origin=scan.origin;
    const plane=origin[axis]+index*step[axis],points=[];
    function hit(a,b){
      const f=(plane-v[a+axis])/(v[b+axis]-v[a+axis]);
      const q=[0,0,0];
      for(let k=0;k<3;k++)q[k]=(v[a+k]+f*(v[b+k]-v[a+k])-origin[k])/step[k];
      q[axis]=index;
      return q;
    }
    // A half-open crossing rule gives shared edges consistent endpoints.
    // Coplanar faces and point contacts must not paint a filled patch.
    for(let i=0;i<t.length;i+=3){
      const a=3*t[i],b=3*t[i+1],c=3*t[i+2];
      const x=v[a+axis]>plane,y=v[b+axis]>plane,z=v[c+axis]>plane;
      if(x===y && y===z)continue;
      const p=x!==y?hit(a,b):hit(a,c);
      const q=y!==z?hit(b,c):hit(a,c);
      if(p[0]!==q[0] || p[1]!==q[1] || p[2]!==q[2])points.push(p,q);
    }
    if(slices.size>=6)slices.delete(slices.keys().next().value);
    slices.set(index,points);
    return points;
  }

  function draw(ctx,scan,mesh,axis,index,project,color){
    if(!scan?.educational || !mesh?.vertices || !mesh.triangles ||
       !Number.isInteger(axis) || axis<0 || axis>2 ||
       !Number.isInteger(index) || index<0 || index>=scan.dims[axis] ||
       !scan.basis?.every((row,i)=>row.every((s,j)=>i===j?Number.isFinite(s)&&s>0:s===0)))return;
    const points=section(scan,mesh,axis,index);
    if(!points.length)return;
    // Clip at the raster's outer pixel edges, including flipped MPR views.
    const [x,y]=project([-.5,-.5,-.5]),[r,b]=project(scan.dims.map(n=>n-.5));
    ctx.save();
    ctx.beginPath();
    ctx.rect(Math.min(x,r),Math.min(y,b),Math.abs(r-x),Math.abs(b-y));
    ctx.clip();
    ctx.beginPath();
    for(let i=0;i<points.length;i+=2){
      ctx.moveTo(...project(points[i]));
      ctx.lineTo(...project(points[i+1]));
    }
    ctx.lineCap="round";
    ctx.lineWidth=1.5;
    ctx.strokeStyle=color;
    ctx.stroke();
    ctx.restore();
  }
  return {draw};
})();
if(typeof module!=="undefined")module.exports=ScanContours;
else globalThis.ScanContours=ScanContours;
