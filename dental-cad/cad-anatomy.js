"use strict";
// Crown exterior in the local tooth frame. The preparation and finish line
// always keep their scanner coordinates. X follows the selected arch angle.
const CadAnatomy=(()=>{
  const params={
    widthMD:["Width · MD",.9,1.15,.01,1,"×"],
    depthBL:["Depth · BL",.9,1.15,.01,1,"×"],
    moveMD:["Move · MD",-.8,.8,.05,0,"mm"],
    moveBL:["Move · BL",-.8,.8,.05,0,"mm"],
    roundness:["Round to square",-1,1,.05,0,""],
    contour:["Copy outline",0,1,.05,0,"×"]
  };
  const defaults=Object.fromEntries(Object.entries(params).map(([k,p])=>[k,p[4]]));
  // Preserve a technician's registration, gap, crown height and selected donor.
  const preset=(label,detail,roundness,widthMD=1,depthBL=1,contour=0)=>
    ({label,options:{detail,roundness,widthMD,depthBL,contour}});
  const presets={
    balanced:preset("Balanced",1,0),
    round:preset("Rounded",.95,-.8,1.03,1.03),
    square:preset("Square",1,.85),
    low:preset("Soft cusps",.68,-.2),
    defined:preset("Defined cusps",1.3,.22),
    copy:preset("Copy contour",1,0,1,1,1)
  };
  const tau=2*Math.PI,clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const mix=(a,b,t)=>a+(b-a)*t;
  const smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x)};
  function read(options){
    const values={};
    for(const [key,[label,lo,hi,,initial]] of Object.entries(params)){
      const n=options[key]===undefined?initial:options[key];
      if(!Number.isFinite(n)||n<lo||n>hi)throw Error("Check "+label+" in crown anatomy.");
      values[key]=n;
    }
    return values;
  }
  function periodic(values,angle){
    const n=values.length,offset=(n+angle*n/tau)%n,i=Math.floor(offset);
    return mix(values[i],values[(i+1)%n],offset-i);
  }
  // Recover a crown outline from the measured 97 x 97 occlusal profile.
  // Follow the connected surface out from the central table. Ignore isolated
  // pixels and low valleys to avoid copying a neighbouring tooth or gingiva.
  function silhouette(profile,mirror,n){
    const {width,depth,heights}=profile,side=97,mid=48;
    const raw=new Float64Array(n);
    for(let i=0;i<n;i++){
      const a=tau*i/n,u=Math.cos(a)*(mirror?-1:1),v=Math.sin(a);
      const dx=u/width,dy=v/depth,step=1/(Math.max(Math.abs(dx),Math.abs(dy))*2*mid);
      let last=.34*mid,missing=0;
      for(let j=Math.floor(last);j<=mid;j++){
        const x=Math.round(mid+2*mid*j*step*dx),y=Math.round(mid+2*mid*j*step*dy);
        const h=heights[y*side+x];
        if(h!==null&&h>=-1450){last=j;missing=0}
        else if(j>mid*.53&&++missing>=3)break;
      }
      raw[i]=step*last;
    }
    // Circular smoothing also handles the boundary between the last and first rays.
    return raw.map((_,i)=>{
      let sum=0;
      for(let k=-4;k<=4;k++)sum+=raw[(n+i+k)%n]*(5-Math.abs(k));
      return sum/25;
    });
  }
  // Intersect each preparation ray with the translated shoulder polygon.
  // This keeps the original radial connectivity and allows existing brush,
  // contact and re-open checks to use their original indices.
  function translate(radii,dx,dy){
    const n=radii.length;
    if(!dx&&!dy)return radii;
    const x=radii.map((r,i)=>r*Math.cos(tau*i/n)+dx);
    const y=radii.map((r,i)=>r*Math.sin(tau*i/n)+dy);
    return radii.map((r,i)=>{
      const u=Math.cos(tau*i/n),v=Math.sin(tau*i/n);
      let best=Infinity;
      for(let a=0;a<n;a++){
        const b=(a+1)%n,ex=x[b]-x[a],ey=y[b]-y[a],det=u*ey-v*ex;
        if(Math.abs(det)<1e-9)continue;
        const t=(v*x[a]-u*y[a])/det;
        if(t< -1e-8||t>1+1e-8)continue;
        const distance=(x[a]*ey-y[a]*ex)/det;
        if(distance>0)best=Math.min(best,distance);
      }
      return Number.isFinite(best)?best:r;
    });
  }
  // Changing width moves the crown's sampling grid relative to steep walls.
  // Clearing the inside at each outer vertex alone can miss a ridge between
  // samples. A pair of projected triangles has linear height difference.
  // Check its extrema at knots on shared rays and all crossing chord edges,
  // including the two opposite diagonal directions used by MarginLab.shell.
  function clearInterior(v,N,bands,shoulder){
    const pole=shoulder+bands*N,innerPole=bands*N;
    const r=new Float64Array(pole+1),lift=new Float64Array(pole+1);
    const z=i=>v[3*i+2];
    for(let j=0;j<=pole;j++)r[j]=Math.hypot(v[3*j],v[3*j+1]);
    function check(a,b,u,h){
      const d=h+.12-mix(z(a),z(b),u);
      if(d>0){lift[a]=Math.max(lift[a],d);lift[b]=Math.max(lift[b],d)}
    }
    function cross(a,b,c,d){
      if((r[c]-r[a])*(r[d]-r[b])>=0||Math.max(z(c),z(d))+.12<=Math.min(z(a),z(b)))return;
      const det=r[c]*r[b]-r[a]*r[d];
      if(Math.abs(det)<1e-12)return;
      const u=(r[c]-r[a])*r[d]/det,t=u*r[b]/r[d];
      check(a,b,u,mix(z(c),z(d),t));
    }
    for(let i=0;i<N;i++){
      const next=(i+1)%N;
      for(let j=0;j<bands;j++){
        const a=shoulder+j*N+i,b=shoulder+j*N+next;
        const inward=j+1===bands?pole:a+N;
        for(let k=0;k<bands;k++){
          const c=k*N+i,d=k*N+next,low=k+1===bands?innerPole:c+N;
          if(r[c]<=r[a]&&r[c]>=r[inward]&&r[a]>r[inward])
            check(a,inward,(r[a]-r[c])/(r[a]-r[inward]),z(c));
          if(r[a]<=r[c]&&r[a]>=r[low]&&r[c]>r[low])
            check(a,a,0,mix(z(c),z(low),(r[c]-r[a])/(r[c]-r[low])));
          cross(a,b,c,d);
          if(low!==innerPole)cross(a,b,c,d+N);
          if(inward!==pole){
            cross(inward,b,c,d);
            if(low!==innerPole)cross(inward,b,c,d+N);
          }
        }
      }
    }
    for(let j=shoulder;j<=pole;j++)v[3*j+2]+=lift[j];
  }
  function shapeExterior(vertices,{N,outerStart,wall,bands,options}){
    const {widthMD,depthBL,moveMD,moveBL,roundness,contour}=read(options);
    const copy=options.reference?contour*(options.blend??1):0;
    if(widthMD===1&&depthBL===1&&!moveMD&&!moveBL&&!roundness&&!copy)return;
    const v=vertices,shoulder=outerStart+(wall-1)*N,pole=v.length/3-1;
    if(shoulder+bands*N!==pole)throw Error("Unsupported crown layout.");
    const radius=j=>Math.hypot(v[3*j],v[3*j+1]);
    const body=Float64Array.from({length:N},(_,i)=>radius(shoulder+i));
    const neck=body.map((_,i)=>radius(i)),angle=(options.angle||0)*tau/360;
    const ca=Math.cos(angle),sa=Math.sin(angle),outline=body.slice();
    if(copy){
      const donor=silhouette(options.reference,options.mirror,2*N);
      const area=a=>a.reduce((s,r)=>s+r*r,0)/a.length;
      const ratio=Math.sqrt(area(body)/area(donor));
      for(let i=0;i<N;i++){
        const r=ratio*periodic(donor,tau*i/N-angle);
        outline[i]=mix(body[i],clamp(r,.79*body[i],1.21*body[i]),copy);
      }
    }
    // Inverse scale in tooth coordinates, then return to the work frame.
    const shaped=outline.map((_,i)=>{
      const a=tau*i/N-angle,u=Math.cos(a)/widthMD,w=Math.sin(a)/depthBL;
      const phi=Math.atan2(w,u);
      const factor=1+.105*roundness*Math.sin(2*phi)**2;
      return periodic(outline,phi+angle)*factor/Math.hypot(u,w);
    });
    const travel=Math.min(1,.38*Math.min(...shaped)/(Math.hypot(moveMD,moveBL)||1));
    const dx=travel*(ca*moveMD-sa*moveBL),dy=travel*(sa*moveMD+ca*moveBL);
    const requested=translate(shaped,dx,dy);
    const target=requested.map((r,i)=>Math.max(neck[i]+.075,clamp(r,.76*body[i],1.29*body[i])));
    const original=v.slice(3*shoulder);
    // Sample the previous table using normalized spoke and radial indices.
    // Keep the pole shared, even when a ridge crosses the origin.
    function tableHeight(x,y){
      const theta=Math.atan2(y,x);
      const pos=(N+theta*N/tau)%N,a=Math.floor(pos),b=(a+1)%N;
      const f=bands*clamp(1-Math.hypot(x,y)/periodic(shaped,theta),0,1);
      const row=Math.floor(f);
      const height=j=>j>=bands?original[original.length-1]:
        mix(original[3*(j*N+a)+2],original[3*(j*N+b)+2],pos-a);
      return mix(height(row),height(row+1),f-row);
    }
    for(let i=0;i<N;i++){
      // Blend along the wall, then scale the complete cap along the same
      // spoke. Never reindex or move a vertex on the fitting side.
      const diff=target[i]-body[i];
      for(let row=1;row<wall;row++){
        const j=outerStart+(row-1)*N+i,t=row/wall,r=radius(j);
        const d=Math.max(neck[i]+.035*t,r+diff*(2*t-t*t));
        v[3*j]*=d/r;v[3*j+1]*=d/r;
      }
      for(let row=0;row<bands;row++){
        const j=shoulder+row*N+i,k=3*j,ratio=target[i]/body[i];
        v[k]*=ratio;v[k+1]*=ratio;
        if(!row)continue;
        let z=v[k+2];
        if(dx||dy)z=mix(z,tableHeight(v[k]-dx,v[k+1]-dy),smooth(row/(.27*bands)));
        const t=bands*clamp(1-radius(j)/neck[i],0,1),b=Math.floor(t);
        const inner=r=>v[3*(r>=bands?outerStart-1:r*N+i)+2];
        const low=mix(inner(b),inner(b+1),t-b);
        v[k+2]=Math.max(z,low+.17,v[3*i+2]+.32);
      }
    }
    if(dx||dy)v[3*pole+2]=Math.max(tableHeight(-dx,-dy),v[3*(outerStart-1)+2]+.17);
    clearInterior(v,N,bands,shoulder);
  }
  return {shapeExterior,read,params,defaults,presets};
})();
if(typeof module!=="undefined")module.exports=CadAnatomy;
