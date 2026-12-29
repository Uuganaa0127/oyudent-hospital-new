"use strict";
// Offline research tool. A score ranks candidate sites. It is neither a
// calibrated probability nor evidence that the design can be fabricated.
const CadPrep=(()=>{
  const node=typeof module!=="undefined";
  const crown=node?require("./cad-crown"):CadCrown;
  const margin=node?require("./margin"):MarginLab;
  const {N,step}=margin;
  const clamp=x=>Math.max(0,Math.min(1,x));
  const check=(ok,msg)=>{if(!ok)throw Error(msg)};
  const fail="No complete shoulder found. Check the bite axis or mark the preparation manually.";
  // Reproduce the logistic regression below with node cad-prep-fit.js.
  // Only procedural profile families are used for fitting. No example scan,
  // tooth coordinates, FDI identity or measured labels enter the model.
  const weights=Object.freeze([-13.553887,5.655705,-0.689688,-6.167228,-1.207466,-1.96849,0.480175,5.992878,0.529926,2.518787,-0.117482,1.72768,6.644699,0.551156,1.998217,-0.731767,0.571034,-5.701564]);
  function features(h,j){
    const z=h[j],a=h[j-1]-z,b=h[j-2]-z,c=h[j-4]-z;
    const d=h[j-8]-z,e=h[j-13]-z,drop=h[0]-z;
    const cut=!Number.isFinite(h[j+1]);
    const f=cut?1:z-h[j+1],g=!Number.isFinite(h[j+2])?f:z-h[j+2];
    let wall=0;
    for(let i=j-13;i<j-1;i++)wall=Math.max(wall,h[i]-h[i+1]);
    return [1,clamp(a/.45),clamp(Math.abs(a)/.38),clamp(Math.abs(b)/.65),
      clamp(c/.9),clamp(d/1.7),clamp(e/2.3),clamp(drop/3.5),
      clamp(wall/.6),clamp(f/.85),clamp(g/.85),
      clamp((f-a)/.4),clamp((f-b/2)/.3),clamp((g-f)/.4),
      clamp((wall-a)/.45),cut?1:0,clamp((e-c)/1.8),clamp((.5-f)/.5)];
  }
  function signal(h,j){
    if(h[0]-h[j]<1.1)return 0;
    const x=features(h,j);
    let y=0;
    for(let i=0;i<weights.length;i++)y+=x[i]*weights[i];
    return 1/(1+Math.exp(-y));
  }


  function point(p){
    return (Array.isArray(p)||ArrayBuffer.isView(p))&&(p.length===2||p.length===3)&&p.every(Number.isFinite);
  }
  const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  // Build a small +Z depth image. This is only for finding centres. Every
  // final curve is fitted on the original higher resolution surface.
  function raster(mesh){
    const v=mesh?.vertices,t=mesh?.triangles;
    const err="Choose an oriented triangle scan in millimetres.";
    check(v&&v.length>=9&&v.length%3===0&&v.length<=6000000&&
      t&&t.length>=3&&t.length%3===0&&t.length<=6000000,err);
    let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity;
    for(let i=0;i<v.length;i+=3){
      const x=v[i],y=v[i+1],z=v[i+2];
      check(Number.isFinite(x)&&Number.isFinite(y)&&Number.isFinite(z)&&Math.max(Math.abs(x),Math.abs(y),Math.abs(z))<1e5,err);
      x0=Math.min(x,x0);y0=Math.min(y,y0);z0=Math.min(z,z0);
      x1=Math.max(x,x1);y1=Math.max(y,y1);z1=Math.max(z,z1);
    }
    const span=Math.max(x1-x0,y1-y0,z1-z0);
    check(span<=180,err);
    const pitch=10,w=Math.ceil((x1-x0)*pitch)+1,h=Math.ceil((y1-y0)*pitch)+1;
    const depth=new Float32Array(w*h).fill(-Infinity);
    let budget=110000000;
    for(let i=0;i<t.length;i+=3){
      const a=t[i],b=t[i+1],c=t[i+2];
      check(Number.isInteger(a)&&Number.isInteger(b)&&Number.isInteger(c)&&
        Math.min(a,b,c)>=0&&3*Math.max(a,b,c)<v.length,err);
      const x=(v[3*a]-x0)*pitch,y=(v[3*a+1]-y0)*pitch,z=v[3*a+2];
      const x2=(v[3*b]-x0)*pitch,y2=(v[3*b+1]-y0)*pitch,z2=v[3*b+2]-z;
      const x3=(v[3*c]-x0)*pitch,y3=(v[3*c+1]-y0)*pitch,z3=v[3*c+2]-z;
      const l=Math.ceil(Math.min(x,x2,x3)),r=Math.floor(Math.max(x,x2,x3));
      const d=Math.ceil(Math.min(y,y2,y3)),u=Math.floor(Math.max(y,y2,y3));
      if(r<l||u<d)continue;
      const dx=x2-x,dy=y2-y,ex=x3-x,ey=y3-y,det=dx*ey-ex*dy;
      if(Math.abs(det)<1e-10)continue;
      budget-=(r-l+1)*(u-d+1);
      check(budget>=0,"Too much overlapping geometry. Trim the scan to the working arch.");
      for(let j=d;j<=u;j++)for(let i=l;i<=r;i++){
        const m=((i-x)*ey-(j-y)*ex)/det,n=((j-y)*dx-(i-x)*dy)/det;
        if(m>=-1e-5&&n>=-1e-5&&m+n<=1.00001)depth[j*w+i]=Math.max(depth[j*w+i],z+m*z2+n*z3);
      }
    }
    return {depth,w,h,x0,y0,z0,z1,pitch};
  }
  // A family of superlevel sets distinguishes protruding structures even
  // when neighbouring teeth have higher peaks. Quantized heights permit
  // a single descending sweep. Every connected component accumulates its
  // first and second moments and contributes a centre at each stable scale.
  function islands(image){
    const {depth,w,h,x0,y0,z0,z1,pitch}=image,dz=.32;
    const width=Math.ceil(w/2),height=Math.ceil(h/2),n=width*height,res=2/pitch;
    const buckets=Array.from({length:1+Math.ceil((z1-z0)/dz)},()=>[]);
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const z=depth[2*y*w+2*x];
      if(Number.isFinite(z))buckets[Math.max(0,Math.min(buckets.length-1,Math.floor((z1-z)/dz)))].push(y*width+x);
    }
    const parent=new Int32Array(n).fill(-1),size=new Uint32Array(n),peak=new Float32Array(n);
    const sx=new Float64Array(n),sy=new Float64Array(n),sxx=new Float64Array(n),syy=new Float64Array(n),sxy=new Float64Array(n);
    function root(j){
      while(j!==parent[j]){parent[j]=parent[parent[j]];j=parent[j]}
      return j;
    }
    function join(a,b){
      if(parent[b]===-1)return;
      a=root(a);b=root(b);
      if(a===b)return;
      if(size[a]<size[b])[a,b]=[b,a];
      parent[b]=a;size[a]+=size[b];
      sx[a]+=sx[b];sy[a]+=sy[b];sxx[a]+=sxx[b];syy[a]+=syy[b];sxy[a]+=sxy[b];
      peak[a]=Math.max(peak[a],peak[b]);
    }
    const output=[];
    for(let k=0;k<buckets.length;k++){
      for(const j of buckets[k]){
        const x=j%width,y=(j-x)/width;
        parent[j]=j;size[j]=1;peak[j]=depth[2*y*w+2*x];
        sx[j]=x;sy[j]=y;sxx[j]=x*x;syy[j]=y*y;sxy[j]=x*y;
        if(x)join(j,j-1);
        if(x+1<width)join(j,j+1);
        if(y)join(j,j-width);
        if(y+1<height)join(j,j+width);
      }
      const seen=new Set();
      for(const j of buckets[k]){
        const id=root(j),count=size[id],area=count*res*res;
        if(area<6||area>104||seen.has(id))continue;
        seen.add(id);
        const rise=peak[id]-(z1-(k+.5)*dz);
        if(rise<.72||rise>7)continue;
        const x=sx[id]/count,y=sy[id]/count;
        const xx=sxx[id]/count-x*x,yy=syy[id]/count-y*y,xy=sxy[id]/count-x*y;
        const skew=Math.hypot(xx-yy,2*xy)/(xx+yy);
        const compact=count/(2*Math.PI*(xx+yy));
        const z=depth[Math.round(y*2)*w+Math.round(x*2)];
        if(compact<.69||skew>.68||!Number.isFinite(z)||peak[id]-z>1.6)continue;
        const rank=compact-.24*skew-.10*Math.min(1,Math.abs(rise-2.35)/2.2)-.12*(peak[id]-z);
        output.push({center:[x0+x*res,y0+y*res,z],rank});
      }
    }
    output.sort((a,b)=>b.rank-a.rank);
    const seeds=[];
    for(const q of output){
      if(seeds.length===64)break;
      if(seeds.every(s=>distance(s.center,q.center)>1.8))seeds.push(q);
    }
    return seeds;
  }
  const offsets=Array.from({length:32},(_,i)=>Array.from({length:75},(_,j)=>
    [Math.round(j*Math.cos(i*Math.PI/16)),Math.round(j*Math.sin(i*Math.PI/16))]));
  function coarse({depth,w,h,x0,y0,pitch},center,tooth){
    const ix=Math.round((center[0]-x0)*pitch),iy=Math.round((center[1]-y0)*pitch);
    if(ix<0||ix>=w||iy<0||iy>=h)return 0;
    const row=new Float64Array(75);
    let value=0;
    for(const ray of offsets){
      let best=0;
      for(let j=0;j<ray.length;j++){
        const x=ix+ray[j][0],y=iy+ray[j][1];
        const z=row[j]=(x>=0&&x<w&&y>=0&&y<h)?depth[y*w+x]:-Infinity;
        if(!Number.isFinite(z)){row[j+1]=-Infinity;break}
      }
      for(let j=0;j<=72&&Number.isFinite(row[j]);j++){
        if(j<14)continue;
        const hint=tooth?1-.10*clamp(Math.abs((tooth%10<4?28:tooth%10<6?34:44)-j)/16):1;
        best=Math.max(best,hint*signal(row,j));
      }
      value+=best;
    }
    return value/offsets.length;
  }
  // Minimize a cyclic contour energy on the 96 original rays. Unobserved
  // vertices are forbidden. Low model support must still meet hard contour
  // continuity and inner scan visibility constraints on every ray.
  function solve(rows){
    const table=rows.map(h=>{
      const cells=[];
      for(let j=0;j<=72&&Number.isFinite(h[j]);j++){
        if(j<14||h[0]-h[j]<1.1||h[0]-h[j]>9)continue;
        const score=signal(h,j);
        cells.push({j,z:h[j],score,cost:-Math.log(.008+.992*score)+.004*j});
      }
      return cells;
    });
    if(table.some(row=>!row.length))return null;
    let first=0,peak=0;
    for(let i=0;i<N;i++)for(const x of table[i])if(x.score>peak){peak=x.score;first=i}
    if(peak<.6)return null;
    let minimum=Infinity,best=null;
    const starts=table[first].slice().sort((a,b)=>a.cost-b.cost).slice(0,6);
    for(const start of starts){
      let prev=[{...start,total:0}];
      for(let k=1;k<=N&&prev.length;k++){
        const next=[];
        for(const x of k===N?[start]:table[(first+k)%N]){
          let total=Infinity,via;
          for(const p of prev){
            const dj=x.j-p.j,dz=x.z-p.z;
            if(Math.abs(dj)>5||Math.abs(dz)>.65)continue;
            const t=p.total+x.cost+.32*dj*dj+3.6*dz*dz;
            if(t<total){total=t;via=p}
          }
          if(total<minimum)next.push({...x,total,via});
        }
        prev=next;
      }
      if(prev.length&&prev[0].total<minimum){
        minimum=prev[0].total;
        best=Array(N);
        for(let p=prev[0].via,k=N-1;k>=0;k--,p=p.via)best[(first+k)%N]=p;
      }
    }
    if(!best)return null;
    const support=best.filter(s=>s.score>=.5).length/N;
    const seen=best.filter((s,i)=>Number.isFinite(rows[i][s.j+1])).length/N;
    const average=best.reduce((s,v)=>s+v.score,0)/N;
    const radius=best.reduce((s,v)=>s+v.j*step,0)/N;
    const score=clamp(.54*support+.4*average+.06*seen);
    return {indices:best.map(p=>p.j),support,score,radius,seen};
  }
  function patch(mesh,center){
    // Preserve vertex order, winding and coordinates. Only triangles whose
    // bounding boxes intersect MarginLab's 16 mm window can affect a ray.
    const v=mesh.vertices,t=mesh.triangles;
    if(v.length<300000)return v.subarray?mesh:{vertices:Float32Array.from(v),triangles:t};
    const id=new Int32Array(v.length/3).fill(-1),x=center[0],y=center[1];
    const vertices=[],triangles=[];
    for(let i=0;i<t.length;i+=3){
      const a=t[i]*3,b=t[i+1]*3,c=t[i+2]*3;
      if(Math.max(v[a],v[b],v[c])<x-8.1||Math.min(v[a],v[b],v[c])>x+8.1||
        Math.max(v[a+1],v[b+1],v[c+1])<y-8.1||Math.min(v[a+1],v[b+1],v[c+1])>y+8.1)continue;
      for(let k=i;k<i+3;k++){
        const j=t[k];
        if(id[j]<0){
          id[j]=vertices.length/3;
          vertices.push(v[3*j],v[3*j+1],v[3*j+2]);
        }
        triangles.push(id[j]);
      }
      if(triangles.length>780000)return v.subarray?mesh:{vertices:Float32Array.from(v),triangles:t};
    }
    return {vertices:Float32Array.from(vertices),triangles};
  }
  // Reject unsupported contours instead of extrapolating into holes. The
  // post-edge surface must also be visible on most rays to distinguish a
  // real shoulder from the outer silhouette of a scan clipped at its base.
  function inspect(mesh,center){
    const source=patch(mesh,center);
    const rows=margin.sample(source,center);
    if(!Number.isFinite(rows[0][0]))return null;
    const solution=solve(rows);
    if(!solution||solution.support<.65||solution.score<.66||solution.seen<.59)return null;
    const {indices,radius}=solution;
    let above=0,steep=0,run=0,gap=0;
    for(let k=0;k<N*2;k++){
      const i=k%N,j=indices[i],h=rows[i];
      if(h[0]-h[j]>1.2)above++;
      if(h[j-13]-h[j]>1.2)steep++;
      run=signal(h,j)<.2?run+1:0;
      gap=Math.max(gap,run);
    }
    if(above<2*N*.85||steep<2*N*.5||gap>N/6||radius<1.8||radius>6.5)return null;
    // A no-op edit checks the same seam and measured heights as reopening
    // saved cases. It will throw if any sample is missing or discontinuous.
    margin.edit(rows,indices,0,indices[0]*step);
    return {...solution,center:[center[0],center[1],rows[0][0]]};
  }
  function trace(mesh,center){
    check(point(center),"Choose a preparation centre in the working scan.");
    raster(mesh);
    const q=inspect(mesh,center);
    check(q,fail);
    // Preserve the private mesh registration maintained by CadCrown so
    // the resulting curve can be edited, generated, saved and reopened.
    const line=crown.restore(mesh,q.center,q.indices);
    line.manual=false;
    line.scores=line.profiles.map(h=>h.map((z,j)=>j>=14&&j<=72&&Number.isFinite(z)&&
      h.slice(0,j).every(Number.isFinite)?signal(h,j):0));
    return line;
  }
  function find(mesh,{hint=null,tooth=null,limit=3}={}){
    check(Number.isInteger(limit)&&limit>0&&limit<=32,"Select a search limit from 1 to 32.");
    check(tooth==null||/^[1-4][1-8]$/.test(String(tooth)),"Choose a permanent FDI tooth number.");
    check(hint==null||point(hint),"Choose a visible working site.");
    const image=raster(mesh);
    return search(mesh,image,hint,tooth,limit).results;
  }
  function search(mesh,image,hint,tooth,limit,budget=Math.max(6,2*limit),floor=.5){
    const seeds=islands(image).filter(s=>!hint||distance(s.center,hint)<=3.5);
    if(hint&&seeds.every(s=>distance(s.center,hint)>1))seeds.push({center:hint});
    for(const s of seeds)s.edge=coarse(image,s.center,tooth);
    seeds.sort((a,b)=>b.edge-a.edge);
    const proposals=[];
    for(const s of seeds.slice(0,Math.min(32,budget))){
      if(!hint&&s.edge<floor)continue;
      let q=inspect(mesh,s.center);
      // Around a very steep wall, one radial sample may straddle the edge
      // and break the closed path. Try a nearby ray origin only on strong
      // candidates. Do not relax the visibility or continuity checks.
      if(!q&&s.edge>.72&&mesh.triangles.length<780000){
        const [x,y]=s.center;
        const nearby=[[x-.25,y],[x+.25,y],[x,y-.25],[x,y+.25]]
          .map(at=>({at,score:coarse(image,at,tooth)})).sort((a,b)=>b.score-a.score);
        for(const {at} of nearby.slice(0,2)){
          q=inspect(mesh,at);
          if(q)break;
        }
      }
      if(!q)continue;
      // FDI only weakly prioritizes comparable sizes. It does not identify
      // the target tooth or override insufficient measured scan support.
      const delta=tooth?Math.abs(q.radius-(tooth%10<4?2.8:tooth%10<6?3.4:4.4)):0;
      q.score=clamp(q.score-.055*clamp(delta/1.7)-(hint ? .035*distance(hint,q.center) : 0));
      proposals.push(q);
    }
    proposals.sort((a,b)=>b.score-a.score);
    const chosen=[];
    for(const q of proposals){
      if(chosen.every(p=>distance(p.center,q.center)>.65*(q.radius+p.radius)))chosen.push(q);
    }
    const results=chosen.slice(0,limit).map(q=>({...q,ambiguous:chosen.length>1}));
    return {seeds,results};
  }
  // Fit an initial axis to the lateral displacement of two depth slices.
  // Taper and asymmetric anatomy bias this estimate, so damp the rotation,
  // resample the original geometry, and require a complete supported path.
  function inclination({depth,w,h,x0,y0,pitch},point){
    const [x,y,z]=point,ix=Math.round((x-x0)*pitch),iy=Math.round((y-y0)*pitch);
    const centres=[];
    for(const level of [z-1.2,z-3.2]){
      let sx=0,sy=0,n=0;
      for(let j=Math.max(0,iy-40);j<=Math.min(h-1,iy+40);j++){
        for(let i=Math.max(0,ix-40);i<=Math.min(w-1,ix+40);i++){
          if((i-ix)**2+(j-iy)**2>1600||depth[j*w+i]<level)continue;
          sx+=i;sy+=j;n++;
        }
      }
      if(n<100)return null;
      centres.push([sx/n/pitch,sy/n/pitch]);
    }
    const dx=centres[0][0]-centres[1][0],dy=centres[0][1]-centres[1][1];
    const angles=[Math.atan2(dy,2),Math.atan2(-dx,Math.hypot(dy,2))];
    const tilt=angles.map(v=>Math.round(.68*v*180/Math.PI)||0);
    return Math.hypot(...tilt)>=3?tilt:null;
  }
  function orient(raw,{tooth=null}={}){
    check(tooth==null||/^[1-4][1-8]$/.test(String(tooth)),"Choose a permanent FDI tooth number.");
    const project=node?require("./cad-project"):CadProject;
    const primary=raster(raw),faces=raw.triangles.length/3;
    const dims=[(primary.w-1)/primary.pitch,(primary.h-1)/primary.pitch,primary.z1-primary.z0];
    const small=Math.max(...dims)<=26;
    const rankedAxes=[0,1,2].sort((a,b)=>small?dims[b]-dims[a]:dims[a]-dims[b]);
    // Budget by total triangle passes rather than by elapsed time so that
    // slower computers and faster machines produce the same answer.
    const count=faces>350000?1:faces>175000?2:3;
    const axes=rankedAxes.slice(0,count).flatMap(i=>["+"+"XYZ"[i],"-"+"XYZ"[i]]);
    const mesh={vertices:raw.vertices,triangles:raw.triangles},candidates=[];
    for(const axis of axes){
      const current=axis==="+Z"?mesh:project.work(mesh,axis);
      const image=axis==="+Z"?primary:raster(current);
      const {results,seeds}=search(current,image,null,tooth,2,faces>350000?1:3,.56);
      let best=results[0]?{...results[0],axis,tilt:[0,0]}:null;
      if(small&&faces<=350000&&seeds[0]?.edge>=.34&&(!best||best.score<.81)){
        const tilt=inclination(image,seeds[0].center);
        if(tilt){
          const moved=project.work(mesh,axis,tilt);
          const refined=search(moved,raster(moved),null,tooth,2,2,.56).results[0];
          if(refined&&(!best||refined.score>best.score+.025))best={...refined,axis,tilt};
        }
      }
      if(best)candidates.push(best);
      if(best&&best.score>.92&&!best.ambiguous)break;
    }
    if(!candidates.length)return null;
    candidates.sort((a,b)=>b.score-a.score);
    const best=candidates[0];
    return {...best,ambiguous:best.ambiguous||candidates.length>1};
  }
  return Object.freeze({find,trace,orient,...(node?{features,signal,weights}:{})});
})();
if(typeof module!=="undefined")module.exports=CadPrep;
