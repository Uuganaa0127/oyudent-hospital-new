"use strict";
// Facial-space regression support for the paired-grid learner. All lengths
// are scan millimetres. The outline tracks visible relief, not a finish line.
const VeneerGenerator=(()=>{
  const renderer=typeof module==="undefined"?Surface:require("./surface.js");
  const finite=Number.isFinite;
  const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
  const sq=x=>x*x;
  const median=a=>a.slice().sort((a,b)=>a-b)[Math.floor(a.length/2)];
  const fail=()=>{throw Error("Insufficient visible facial anatomy. Pick the centre of an anterior tooth or reverse its facial side.")};

  // Follow a horizontal section to its first contact valley or silhouette.
  // Following a single central tooth prevents a neighbour joining the shell.
  function sideEdge(at,centre,sign){
    let high=-Infinity,low=Infinity,valley,edge;
    for(let i=0;i<=64;i++){
      const d=i*.1,q=centre+sign*d,h=at(q);
      if(!finite(h))return d<1.45?null:edge??q;
      if(h>high){high=h;low=h;valley=q}
      if(h<low){low=h;valley=q}
      if(d<1.35)continue;
      if(high-h>1.05&&edge===undefined)edge=q;
      if(high-low>.28&&h-low>.12)return valley;
      if(high-h>1.75)return edge;
    }
    return edge??null;
  }
  function fit(rows,key){
    // Median pairwise slopes keep isolated scan spikes from tilting the tooth.
    const slopes=[];
    for(const a of rows)for(const b of rows)if(b.d-a.d>.6)
      slopes.push((b[key]-a[key])/(b.d-a.d));
    const slope=clamp(median(slopes)||0,-.25,.25);
    const intercept=median(rows.map(r=>r[key]-slope*r.d));
    return {at:d=>intercept+slope*d,slope};
  }
  function boundaries(facial,peak,x){
    // Trace the incisal silhouette along the local tooth axis.
    function tip(q){
      let z=peak+1.5;
      while(z>peak-3&&!finite(facial(q,z)))z-=.04;
      return z;
    }
    const top=median([-.6,-.3,0,.3,.6].map(delta=>tip(x+delta)));
    if(top<peak-2.75)fail();
    const rows=[];
    for(let d=.9;d<4.7;d+=.32){
      const at=q=>facial(q,top-d);
      const l=sideEdge(at,x,-1),r=sideEdge(at,x,1);
      if(l===null||r===null||r-l<3.7||r-l>11.7)continue;
      rows.push({d,x:(l+r)/2,w:r-l});
    }
    if(rows.length<5)fail();
    const mid=fit(rows,"x"),width=median(rows.map(r=>r.w));
    if(Math.abs(mid.at(2)-x)>width*.23)fail();

    // The cervical edge turns inward before the soft tissue flares out.
    // Look for a turn in several columns, stopping at missing measurements.
    const lengths=[];
    for(let i=-4;i<=4;i++){
      let valley=Infinity,depth=0,extent=0,crest=-Infinity,drop=0;
      for(let d=1;d<Math.min(13,width*1.9);d+=.1){
        const q=mid.at(d)+i*width*.052,h=facial(q,top-d);
        if(!finite(h))break;
        extent=d;
        crest=Math.max(crest,h);
        if(d<Math.max(4,width*.62))continue;
        if(h<valley){valley=h;depth=d;drop=crest-h}
        // Rising facial contours are common on inclined incisors. A flare
        // needs a preceding hollow, or an abrupt outward turn.
        if((h-valley>.15&&drop>.12)||(h-valley>.34&&d-depth<1.05)){
          extent=depth;break;
        }
        if(h>=crest&&d-depth>.5){valley=h;depth=d;drop=0}
      }
      if(extent>3.75)lengths.push(extent);
    }
    if(lengths.length<6)fail();
    const height=median(lengths)-.23;
    if(height<3.6||height<width*.65)fail();
    const left=mid.at(0)-width/2,right=left+width;
    const incisal=Array.from({length:41},(_,i)=>tip(left+(right-left)*i/40));
    const crest=q=>{
      const s=clamp(40*(q-left)/width,1,38.99),j=Math.floor(s);
      const smooth=k=>(incisal[k-1]+2*incisal[k]+incisal[k+1])/4;
      return smooth(j)+(s-j)*(smooth(j+1)-smooth(j));
    };
    return {mid,width,height,top,crest};
  }

  // Map a grid to two rounded contours with a narrower, scalloped cervical
  // end. Every inner point is a measurement on the original facial projection.
  const cols=60,rows=68,len=(cols+1)*(rows+1);
  const area=(a,b,c)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
  function trace(shape,facial,scale){
    const {mid,width,height,top,crest}=shape;
    const points=[],u=new Float32Array(len),v=new Float32Array(len);
    for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
      const k=points.length,s=2*i/cols-1,t=2*j/rows-1;
      const p=t<0?2.7:5;
      const a=s*(1-.43*Math.abs(t)**p)**(1/p);
      const b=t*(1-.54*Math.abs(s)**p)**(1/p);
      const f=(b+1)/2;
      const w=width/2*scale*(1-.29*(1-f)**2.6);
      const d=.17+(height-.17)*(1-f);
      const x=mid.at(d)+a*w;
      const z=top-d+f*(crest(x)-top);
      const h=facial(x,z);
      if(!finite(h))return null;
      // Reject a folded outline or a discontinuity crossing from one
      // crown to another. Never fill an unsupported column with a guess.
      for(const prev of [i?points[k-1]:null,j?points[k-cols-1]:null]){
        if(prev&&Math.abs(h-prev.h)>.45)return null;
      }
      u[k]=s;v[k]=t;
      points.push({x,z,h});
      if(i&&j){
        const a0=points[k-cols-2],b0=points[k-cols-1],c=points[k-1],d0=points[k];
        if(area(a0,b0,d0)<1e-6||area(a0,d0,c)<1e-6)return null;
      }
    }
    return {points,u,v};
  }

  // Suppress scan chatter on the visible side without smoothing the contact
  // face. Derive convexity, line angles and changes in relief from the patch.
  function shell(patch,y,face,thickness){
    const {points,u,v}=patch,weight=new Float32Array(len);
    const coords=[],triangles=[];
    function quad(a,b,c,d){
      if(face>0)triangles.push(c,b,a,d,c,a);
      else triangles.push(a,b,c,a,c,d);
    }
    for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
      const k=j*(cols+1)+i,{x,z,h}=points[k],a=u[k],t=(v[k]+1)/2;
      let sum=0,total=0;
      for(let dj=-3;dj<=3;dj++)for(let di=-3;di<=3;di++){
        if(i+di<0||i+di>cols||j+dj<0||j+dj>rows)continue;
        const p=points[k+di+dj*(cols+1)];
        const w=Math.exp(-.16*(di*di+dj*dj)-sq((p.h-h)/.45));
        sum+=p.h*w;total+=w;
      }
      const edge=Math.min(1-Math.abs(a),2*t,2*(1-t));
      weight[k]=1-Math.exp(-edge*7);
      const cervical=.65+.35*(1-(1-t)**2);
      const roll=.23+.77*weight[k];
      const convex=.8+.22*(1-a*a);
      const lobes=.05*Math.exp(-sq((Math.abs(a)-.62)/.17))-.032*Math.exp(-sq((Math.abs(a)-.31)/.12));
      const relief=clamp(sum/total-h,-thickness*.15,thickness*.15)*weight[k];
      const wall=thickness*cervical*roll*(convex+lobes*t)+relief;
      const inner=y+face*(h+.06);
      coords.push(x,inner,z,x,inner+face*wall,z);
      if(!i||!j)continue;
      const d=2*k,c=d-2,b=d-2*(cols+1),a0=b-2;
      quad(a0,c,d,b);quad(a0+1,b+1,d+1,c+1);
      if(i===1)quad(a0,a0+1,c+1,c);
      if(i===cols)quad(b,d,d+1,b+1);
      if(j===1)quad(a0,b,b+1,a0+1);
      if(j===rows)quad(c,c+1,d+1,d);
    }
    const mesh=renderer.fromTriangles(coords,triangles,[255,243,201]);
    return {mesh,anatomy:{u,v,weight}};
  }
  function generate(mesh,surface,[x,y],thickness,face,project){
    let peak=-Infinity;
    for(let i=-6;i<=6;i++)for(let j=-8;j<=8;j++)
      peak=Math.max(peak,surface.z(x+i*.3,y+j*.4));
    if(!finite(peak)||!finite(surface.z(x,y)))fail();
    const facial=project(mesh,x-8,peak-14,16,16,.05,face,y);
    const shape=boundaries(facial,peak,x);
    for(const scale of [.91,.87,.83,.79,.75,.71]){
      const patch=trace(shape,facial,scale);
      if(!patch)continue;
      const {mesh:result,anatomy}=shell(patch,y,face,thickness);
      const {points}=patch;
      const span=Math.max(...points.map(p=>p.x))-Math.min(...points.map(p=>p.x));
      const height=Math.max(...points.map(p=>p.z))-Math.min(...points.map(p=>p.z));
      return {mesh:result,anatomy,parts:["facial shell"],
        metrics:{span,height,tilt:Math.atan(shape.mid.slope),coverage:1}};
    }
    fail();
  }
  return Object.freeze({generate});
})();
if(typeof module!=="undefined")module.exports=VeneerGenerator;
