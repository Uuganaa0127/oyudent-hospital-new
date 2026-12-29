"use strict";
// Project along the current work-frame +Z insertion axis. The depth is
// vertical distance to the topmost scanned surface, not lateral undercut
// width. The scan can include gingiva, back faces and an artificial base.
const CadSurvey=(()=>{
  const maxCount=2000000,threshold=.1;
  function map(mesh){
    const v=mesh?.vertices,t=mesh?.triangles;
    if(!(v?.length>=9&&t?.length>=3&&v.length%3===0&&t.length%3===0))
      throw Error("Choose a triangulated scan to survey.");
    const n=v.length/3;
    if(n>maxCount||t.length/3>maxCount)
      throw Error("Survey up to 2,000,000 vertices and 2,000,000 triangles.");
    const used=new Uint8Array(n);
    for(let i=0;i<t.length;i++){
      const id=t[i];
      if(!Number.isInteger(id)||id<0||id>=n)throw Error("Invalid survey triangle.");
      used[id]=1;
    }
    let left=Infinity,right=-Infinity,bottom=Infinity,top=-Infinity;
    for(let i=0;i<n;i++){
      const x=v[3*i],y=v[3*i+1],z=v[3*i+2];
      if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(z)||
        Math.max(Math.abs(x),Math.abs(y),Math.abs(z))>=1e5)
        throw Error("Invalid survey coordinates. Use millimetres.");
      if(!used[i])continue;
      left=Math.min(left,x);right=Math.max(right,x);
      bottom=Math.min(bottom,y);top=Math.max(top,y);
    }

    // Bin queries, not triangles. Memory stays linear even for large,
    // overlapping faces. Bins only accelerate candidate lookup. Values
    // are evaluated at the original XY, with no pixel rounding.
    const width=right-left||1,height=top-bottom||1;
    const bins=2*n,cols=Math.min(4096,Math.max(1,Math.round(Math.sqrt(bins*width/height))));
    const rows=Math.min(4096,Math.max(1,Math.ceil(bins/cols)));
    const head=new Int32Array(rows*cols).fill(-1),next=new Int32Array(n);
    const col=new Uint16Array(n),row=new Uint16Array(n);
    for(let i=0;i<n;i++)if(used[i]){
      col[i]=Math.min(cols-1,Math.floor((v[i*3]-left)*cols/width));
      row[i]=Math.min(rows-1,Math.floor((v[i*3+1]-bottom)*rows/height));
      const bin=row[i]*cols+col[i];
      next[i]=head[bin];head[bin]=i;
    }
    const values=new Float32Array(n).fill(NaN);
    let work=160000000;
    const overflow=()=>{throw Error("Too much overlapping geometry. Isolate a smaller scan region to survey.")};
    for(let i=0;i<t.length;i+=3){
      const a=t[i],b=t[i+1],c=t[i+2];
      const x=v[a*3],y=v[a*3+1],z=v[a*3+2];
      const ux=v[b*3]-x,uy=v[b*3+1]-y,uz=v[b*3+2]-z;
      const vx=v[c*3]-x,vy=v[c*3+1]-y,vz=v[c*3+2]-z;
      const det=ux*vy-uy*vx;
      // A face parallel to the projection rays has no measurable area.
      if(Math.abs(det)<=1e-14*Math.max(1,Math.abs(ux*vy),Math.abs(uy*vx)))continue;
      const xa=Math.min(col[a],col[b],col[c]),xb=Math.max(col[a],col[b],col[c]);
      const ya=Math.min(row[a],row[b],row[c]),yb=Math.max(row[a],row[b],row[c]);
      work-=(xb-xa+1)*(yb-ya+1);
      if(work<0)overflow();
      for(let j=ya;j<=yb;j++)for(let k=xa;k<=xb;k++){
        for(let id=head[j*cols+k];id!==-1;id=next[id]){
          if(--work<0)overflow();
          // Each incident, non-vertical triangle is evidence of the
          // vertex itself, even when a nearly edge-on face is ill-conditioned.
          if(id===a||id===b||id===c){
            if(!(values[id]>=0))values[id]=0;
            continue;
          }
          const px=v[3*id]-x,py=v[3*id+1]-y;
          const s=(px*vy-py*vx)/det,r=(ux*py-uy*px)/det;
          if(s< -1e-9||r< -1e-9||s+r>1+1e-9)continue;
          const depth=z+s*uz+r*vz-v[3*id+2];
          if(depth< -1e-6||depth<=values[id])continue;
          values[id]=depth<=1e-6?0:depth;
        }
      }
    }
    let count=0,blocked=0,min=Infinity,max=-Infinity;
    for(let i=0;i<n;i++){
      const d=values[i];
      if(!Number.isFinite(d))continue;
      min=Math.min(min,d);max=Math.max(max,d);count++;
      if(d>Math.fround(threshold))blocked++;
    }
    // Coverage is vertex-weighted, not an estimate of surface area.
    return {values,count,min:count?min:NaN,max:count?max:NaN,coverage:count/n,
      blocked:count?blocked/count:0};
  }
  return Object.freeze({map});
})();
if(typeof module!=="undefined")module.exports=CadSurvey;
