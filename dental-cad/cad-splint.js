"use strict";
// A single insertion direction (+Z) gives a height field for the fitting
// surface. This is an axial block-out approximation. It cannot reproduce
// undercuts, guarantee passive seating, or certify material thickness.
const CadSplint=(()=>{
  const surface=typeof module==="undefined"?Surface:require("./surface");
  const params=Object.freeze({
    gap:["Axial clearance",0,1.5,.05,.15,"mm"],
    blockSlope:["Block-out slope",.5,8,.1,3.8,"mm/mm"],
    thickness:["Shell thickness",.5,6,.1,2,"mm"],
    flatness:["Flat table",0,1,.05,.3,""],
    smooth:["Smoothing",0,1,.05,.5,""],
    edgeRound:["Edge chamfer",0,1,.05,.45,""],
    pitch:["Sampling pitch",.2,1,.05,.35,"mm"]
  });
  const defaults=Object.freeze(Object.fromEntries(Object.entries(params).map(([k,v])=>[k,v[4]])));
  const check=(ok,text)=>{if(!ok)throw Error(text)};
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
  const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  function options(settings){
    const out={};
    for(const [key,[label,lo,hi,,initial]] of Object.entries(params)){
      const v=settings[key]===undefined?initial:settings[key];
      check(Number.isFinite(v)&&v>=lo&&v<=hi,"Check the "+label.toLowerCase()+" range.");
      out[key]=v;
    }
    return out;
  }

  function perimeter(outline){
    check(Array.isArray(outline)&&outline.length>=3&&outline.length<=513,
      "Trace a single continuous perimeter around the splint.");
    const p=outline.map(a=>{
      check((a?.length===2||a?.length===3)&&a.every(x=>Number.isFinite(x)&&Math.abs(x)<=100000),
        "Choose finite splint border points in millimetres.");
      return [a[0],a[1]];
    });
    if(p[0][0]===p.at(-1)[0]&&p[0][1]===p.at(-1)[1])p.pop();
    const n=p.length;
    check(n>=3&&n<=512,"Select 3 to 512 distinct border points.");
    for(let i=0;i<n;i++){
      const a=p[i],b=p[(i+1)%n];
      check(Math.hypot(b[0]-a[0],b[1]-a[1])>.001,"Remove duplicate border points.");
    }
    let area=0,x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
    for(let i=0;i<n;i++){
      const a=p[i],b=p[(i+1)%n],c=p[(i+2)%n];
      x0=Math.min(x0,a[0]);x1=Math.max(x1,a[0]);y0=Math.min(y0,a[1]);y1=Math.max(y1,a[1]);
      area+=cross(p[0],a,b);
      check(Math.abs(cross(a,b,c))>1e-10||(b[0]-a[0])*(c[0]-b[0])+(b[1]-a[1])*(c[1]-b[1])>=0,
        "The border doubles back. Move or remove the overlapping points.");
      for(let j=i+2;j<n;j++){
        if(!i&&j===n-1)continue;
        const u=p[j],v=p[(j+1)%n];
        const apart=k=>Math.max(a[k],b[k])<Math.min(u[k],v[k])||Math.max(u[k],v[k])<Math.min(a[k],b[k]);
        if(apart(0)||apart(1))continue;
        check(cross(a,b,u)*cross(a,b,v)>0||cross(u,v,a)*cross(u,v,b)>0,
          "The splint outline crosses itself. Move the crossing points.");
      }
    }
    area=Math.abs(area)/2;
    check(area>=12&&Math.min(x1-x0,y1-y0)>=2&&Math.max(x1-x0,y1-y0)<=180,
      "Check border width and scan scale. Use millimetres.");
    return {p,x0,x1,y0,y1,area};
  }

  // Intersect a regular triangular grid with a possibly concave polygon.
  // The same intersection vertex is shared across adjacent triangles.
  // Keep cuts clear of grid corners to avoid vanishing triangles on export.
  function footprint(outline,requested){
    const {p,x0,x1,y0,y1,area}=perimeter(outline);
    const dx=x1-x0,dy=y1-y0;
    const maxPoints=20500;
    const pitch=Math.max(requested,Math.ceil(100*Math.max(Math.sqrt(area/maxPoints),Math.max(dx,dy)/450))/100);
    const w=Math.ceil(dx/pitch)+4,h=Math.ceil(dy/pitch)+4;
    const ox=(x0+x1-(w-1)*pitch)/2,oy=(y0+y1-(h-1)*pitch)/2;
    const inside=new Uint8Array(w*h),ids=new Int32Array(w*h).fill(-1);
    const x=i=>ox+i%w*pitch,y=i=>oy+Math.floor(i/w)*pitch;
    for(let j=1;j<h-1;j++){
      const row=oy+j*pitch,cuts=[];
      for(let i=0;i<p.length;i++){
        const a=p[i],b=p[(i+1)%p.length];
        if((a[1]>row)!==(b[1]>row))cuts.push(a[0]+(row-a[1])*(b[0]-a[0])/(b[1]-a[1]));
      }
      cuts.sort((a,b)=>a-b);
      for(let c=0;c<cuts.length;c+=2){
        const lo=Math.ceil((cuts[c]-ox)/pitch),hi=Math.ceil((cuts[c+1]-ox)/pitch);
        inside.fill(1,j*w+lo,j*w+hi);
      }
    }
    const nodes=[],tri=[],links=[],intersections=new Map(),rim=new Map();
    let measured=0;
    const add=(x,y,boundary)=>{
      const i=nodes.length;nodes.push([Math.fround(x),Math.fround(y),boundary]);links.push([]);
      check(i<40000,"The border is too intricate. Smooth it or increase the pitch.");
      return i;
    };
    const node=id=>ids[id]<0?ids[id]=add(x(id),y(id),0):ids[id];
    function split(a,b){
      const key=Math.min(a,b)*inside.length+Math.max(a,b);
      if(intersections.has(key))return intersections.get(key);
      if(!inside[a])[a,b]=[b,a];
      const ax=x(a),ay=y(a),u=x(b)-ax,v=y(b)-ay;
      let alpha=Infinity;
      for(let i=0;i<p.length;i++){
        const c=p[i],d=p[(i+1)%p.length],r=c[0]-ax,s=c[1]-ay,m=d[0]-c[0],n=d[1]-c[1];
        const denom=u*n-v*m;
        if(Math.abs(denom)<1e-13)continue;
        const t=(r*n-s*m)/denom,q=(r*v-s*u)/denom;
        if(t>=-1e-8&&t<=1+1e-8&&q>=-1e-8&&q<=1+1e-8)alpha=Math.min(alpha,t);
      }
      check(Number.isFinite(alpha),"Cannot resolve a border crossing. Move the nearest control point.");
      alpha=clamp(alpha,.13,.87);
      const i=add(ax+u*alpha,ay+v*alpha,1);intersections.set(key,i);return i;
    }
    function connect(i,j){
      if(!links[i].includes(j)){links[i].push(j);links[j].push(i)}
    }
    function emit(a,b,c){
      const det=cross(nodes[a],nodes[b],nodes[c]);
      check(det>1e-8,"Projection collapsed a border face. Center the scan or use a larger pitch.");
      tri.push(a,b,c);measured+=det*.5;
      connect(a,b);connect(b,c);connect(c,a);
    }
    function clip(a,b,c){
      if(!inside[a]&&!inside[b]&&!inside[c])return;
      if(inside[a]&&inside[b]&&inside[c])return emit(node(a),node(b),node(c));
      const ids=[],corners=[a,b,c];
      for(let i=0;i<3;i++){
        const d=corners[i],e=corners[(i+1)%3];
        if(inside[d])ids.push(node(d));
        if(inside[d]!==inside[e])ids.push(split(d,e));
      }
      for(let i=0;i<ids.length;i++){
        const d=ids[i],e=ids[(i+1)%ids.length];
        if(nodes[d][2]&&nodes[e][2])rim.set(d,e);
      }
      emit(ids[0],ids[1],ids[2]);
      if(ids.length===4)emit(ids[0],ids[2],ids[3]);
    }
    for(let j=0;j<h-1;j++)for(let i=0;i<w-1;i++){
      const k=i+j*w;
      // Alternating diagonals avoid a persistent one-sided bias.
      if((i^j)&1){clip(k,k+1,k+w);clip(k+w,k+1,k+w+1)}
      else{clip(k,k+1,k+w+1);clip(k,k+w+1,k+w)}
    }
    const count=nodes.length;
    const fail="The border is too narrow, pinched or split. Widen it or lower the sampling pitch.";
    check(count>25&&rim.size>=3&&tri.length/3===2*count-rim.size-2&&Math.abs(measured-area)<area*.15,fail);
    let k=rim.keys().next().value;
    const start=k;
    for(let j=0;j<rim.size;j++){
      check(k!==undefined&&(!j||k!==start),fail);k=rim.get(k);
    }
    check(k===start,fail);
    return {nodes,tri,links,rim,area:measured,pitch,ox,oy,w,h};
  }

  function bins({nodes,ox,oy,pitch,w,h}){
    const col=x=>Math.floor((x-ox)/pitch),row=y=>Math.floor((y-oy)/pitch);
    const head=new Int32Array(w*h).fill(-1),after=new Int32Array(nodes.length);
    for(let i=0;i<nodes.length;i++){
      const [x,y]=nodes[i],k=col(x)+row(y)*w;
      after[i]=head[k];head[k]=i;
    }
    return {col,row,head,after};
  }

  // Query the actual projected node positions (including fractional cuts)
  // against the highest triangle intersection along the insertion axis.
  function heights(mesh,grid,index){
    const {nodes,w,h}=grid,{col,row,head,after}=index;
    const v=mesh?.vertices,t=mesh?.triangles;
    check(v?.length>=9&&v.length<=6000000&&v.length%3===0&&t?.length>=3&&t.length<=6000000&&t.length%3===0,
      "Open one triangulated working scan.");
    for(let i=0;i<v.length;i++)check(Number.isFinite(v[i])&&Math.abs(v[i])<=100000,"Invalid scan coordinates.");
    for(let i=0;i<t.length;i++)check(Number.isInteger(t[i])&&t[i]>=0&&3*t[i]<v.length,"Invalid scan triangle.");
    const level=new Float64Array(nodes.length).fill(-Infinity),support=new Uint8Array(nodes.length);
    let budget=80000000;
    for(let f=0;f<t.length;f+=3){
      const a=t[f]*3,b=t[f+1]*3,c=t[f+2]*3;
      const x=v[a],y=v[a+1],u=v[b]-x,r=v[b+1]-y,m=v[c]-x,n=v[c+1]-y;
      const det=u*n-r*m;
      if(Math.abs(det)<1e-14)continue;
      const l=Math.max(0,col(Math.min(x,v[b],v[c]))),rr=Math.min(w-1,col(Math.max(x,v[b],v[c])));
      const low=Math.max(0,row(Math.min(y,v[b+1],v[c+1]))),high=Math.min(h-1,row(Math.max(y,v[b+1],v[c+1])));
      if(l>rr||low>high)continue;
      budget-=(rr-l+1)*(high-low+1);
      for(let j=low;j<=high;j++)for(let k=l+j*w;k<=rr+j*w;k++){
        for(let i=head[k];i>=0;i=after[i]){
          if(--budget<0)throw Error("Too many overlapping triangles. Use a single de-identified scan.");
          const dx=nodes[i][0]-x,dy=nodes[i][1]-y,s=(dx*n-dy*m)/det,q=(dy*u-dx*r)/det;
          if(s< -1e-8||q< -1e-8||s+q>1+1e-8)continue;
          level[i]=Math.max(level[i],v[a+2]+s*(v[b+2]-v[a+2])+q*(v[c+2]-v[a+2]));
          support[i]=1;
        }
      }
    }
    return {level,support};
  }

  // For two planar triangles the largest height discrepancy over their
  // projected intersection is attained at a vertex of that intersection.
  // Rays through the footprint vertices above cover one group. Visit scan
  // vertices and crossed edges here to catch cusps *between* sample rays.
  // Keep the mesh connectivity fixed and only raise the fitting profile.
  function guardPeaks(scan,grid,index,level,peak){
    const {nodes,tri,w,h}=grid,{col,row}=index,{vertices:v,triangles:t}=scan;
    const bins=new Array(w*h),seen=new Int32Array(tri.length/3).fill(-1);
    for(let f=0;f<tri.length;f+=3){
      const a=nodes[tri[f]],b=nodes[tri[f+1]],c=nodes[tri[f+2]];
      const l=col(Math.min(a[0],b[0],c[0])),r=col(Math.max(a[0],b[0],c[0]));
      const d=row(Math.min(a[1],b[1],c[1])),u=row(Math.max(a[1],b[1],c[1]));
      for(let j=d;j<=u;j++)for(let k=l+j*w;k<=r+j*w;k++)(bins[k]??=[]).push(f);
    }
    const raise=new Float64Array(nodes.length);
    let budget=65000000;
    // Distribute a deficit over only the points below the required height.
    // This confines corrections to the measured maximum of the local patch.
    function lift(i,j,k,x,y,z,height){
      const delta=height-(level[i]*x+level[j]*y+level[k]*z);
      if(delta<=1e-8)return;
      const a=Math.max(0,height-level[i]),b=Math.max(0,height-level[j]),c=Math.max(0,height-level[k]);
      const sum=a*x+b*y+c*z;
      if(sum<=1e-10)return;
      const scale=Math.min(1,delta/sum);
      if(x>0)raise[i]=Math.max(raise[i],a*scale);
      if(y>0)raise[j]=Math.max(raise[j],b*scale);
      if(z>0)raise[k]=Math.max(raise[k],c*scale);
      peak=Math.max(peak,height);
    }
    function crossEdge(i,j,p,q){
      const a=nodes[i],b=nodes[j],x=b[0]-a[0],y=b[1]-a[1],u=v[q]-v[p],w=v[q+1]-v[p+1];
      const det=x*w-y*u;
      if(Math.abs(det)<1e-14)return;
      const dx=v[p]-a[0],dy=v[p+1]-a[1];
      const f=(dx*w-dy*u)/det,g=(dx*y-dy*x)/det;
      if(f<0||f>1||g<0||g>1)return;
      lift(i,j,i,1-f,f,0,v[p+2]+g*(v[q+2]-v[p+2]));
    }
    for(let f=0;f<t.length;f+=3){
      const a=3*t[f],b=3*t[f+1],c=3*t[f+2];
      const l=Math.max(0,col(Math.min(v[a],v[b],v[c]))),r=Math.min(w-1,col(Math.max(v[a],v[b],v[c])));
      const low=Math.max(0,row(Math.min(v[a+1],v[b+1],v[c+1]))),high=Math.min(h-1,row(Math.max(v[a+1],v[b+1],v[c+1])));
      if(l>r||low>high)continue;
      const highest=Math.max(v[a+2],v[b+2],v[c+2]);
      for(let m=low;m<=high;m++)for(let k=l+m*w;k<=r+m*w;k++){
        const list=bins[k];if(!list)continue;
        budget-=list.length;
        if(budget<0)throw Error("Too many overlaps to check the fitting surface. Trim the scan.");
        for(let bi=0;bi<list.length;bi++){
          const d=list[bi];
          if(seen[d/3]===f)continue;
          seen[d/3]=f;
          const i=tri[d],j=tri[d+1],s=tri[d+2];
          if(highest<=Math.min(level[i],level[j],level[s])+1e-8)continue;
          const A=nodes[i],B=nodes[j],C=nodes[s],det=cross(A,B,C);
          for(let p=0;p<3;p++){
            const x=p===0?a:p===1?b:c,y=p===0?b:p===1?c:a;
            const dx=v[x]-A[0],dy=v[x+1]-A[1];
            const u=(dx*(C[1]-A[1])-dy*(C[0]-A[0]))/det;
            const w=(dy*(B[0]-A[0])-dx*(B[1]-A[1]))/det;
            if(u>=-1e-8&&w>=-1e-8&&u+w<=1+1e-8)lift(i,j,s,1-u-w,u,w,v[x+2]);
            crossEdge(i,j,x,y);crossEdge(j,s,x,y);crossEdge(s,i,x,y);
          }
        }
      }
    }
    const inner=level.slice();
    for(let i=0;i<inner.length;i++)inner[i]+=raise[i];
    return {inner,peak};
  }

  function complete({level,support},grid,scan,index,blockSlope){
    const {links,nodes,pitch}=grid;
    const n=level.length,queue=new Int32Array(n),depth=new Uint16Array(n);
    let used=0,peak=-Infinity,low=Infinity;
    for(let i=0;i<n;i++)if(support[i]){
      queue[used++]=i;peak=Math.max(peak,level[i]);low=Math.min(low,level[i]);
    }
    const estimated=n-used,coverage=used/n;
    check(coverage>=.8,"Not enough scan under the border. Move the border onto the scanned arch or check the axis.");
    check(peak-low<=45,"Unexpected height range. Isolate the working arch and check insertion direction.");
    if(estimated){
      // Fill short sampled dropouts by propagating the measured boundary
      // inward, then relaxing only interpolated values. Refuse wide spans.
      const fixed=used,maxSteps=Math.max(3,Math.ceil(4/pitch));
      for(let k=0;k<used;k++){
        const i=queue[k];
        for(const j of links[i])if(!Number.isFinite(level[j])){
          depth[j]=depth[i]+1;
          check(depth[j]<=maxSteps,"A large unscanned region is inside the outline. Bring the border closer to the arch.");
          queue[used++]=j;level[j]=level[i];
        }
      }
      check(used===n,"Disconnected splint footprint. Check the border.");
      for(let pass=0;pass<32;pass++)for(let k=fixed;k<n;k++){
        const i=queue[k];let total=0;
        for(const j of links[i])total+=level[j];
        level[i]=total/links[i].length;
      }
    }
    // Limit unnatural near-vertical leaps over scan seams and narrow
    // interproximal holes. This may raise the fitting surface, never lower it.
    const corrected=guardPeaks(scan,grid,index,level,peak);
    const inner=corrected.inner;peak=corrected.peak;
    check(peak-low<=45,"Unexpected scan spike. Inspect the preparation and trim the scan.");
    // Limit rise per lateral mm on each mesh edge. A lower slope carries
    // block-out farther from a high spot. Propagate only over connected
    // edges so narrow gaps in the outline do not bridge across the arch.
    // Keep the original sweep order and default slope for stored cases.
    // Broad ramps can need extra sweeps. Bound work and reject a partial
    // result rather than reporting a limit that the mesh does not satisfy.
    for(let pass=0;pass<128;pass++){
      let changes=0;
      for(let k=0;k<n;k++){
        const i=pass%2?n-1-k:k;
        const p=nodes[i];
        for(const j of links[i]){
          if(inner[i]<=inner[j])continue;
          const q=nodes[j],allow=blockSlope*Math.hypot(p[0]-q[0],p[1]-q[1]);
          if(inner[i]-inner[j]>allow+1e-8){inner[j]=inner[i]-allow;changes++}
        }
      }
      if(!changes)break;
      check(pass<127,"Block-out did not converge. Increase the slope or the sampling pitch.");
    }
    // Lift includes the between-sample cusp guard, before uniform axial
    // clearance. Interpolated scan holes lack a measured reference height.
    const lift=new Float32Array(n).fill(NaN);
    let blocked=0,lifted=0,maxLift=0,total=0;
    for(let i=0;i<n;i++){
      const raised=inner[i]>level[i]+.005;
      if(raised)blocked++;
      if(!support[i])continue;
      lift[i]=inner[i]-level[i];
      if(raised)lifted++;
      maxLift=Math.max(maxLift,lift[i]);total+=lift[i];
    }
    return {inner,peak,coverage,estimated,blocked,lift,lifted,maxLift,meanLift:total/(n-estimated)};
  }
  function design(grid,index,inner,peak,opt){
    const {nodes,w,h,pitch,rim,links}=grid,{head,after,col,row}=index;
    const {gap,thickness:t,flatness,smooth,edgeRound}=opt;
    const n=nodes.length,top=new Float64Array(n),bound=new Float64Array(n).fill(Infinity);
    let budget=150000000;
    // The outside envelope is the union of sampled balls. This thickens
    // cusp flanks more naturally than a pure Z translation. The rim can
    // still have less normal thickness than the requested vertical offset.
    for(let i=0;i<n;i++){
      const [x,y]=nodes[i];
      let z=inner[i]+t;
      if(flatness!==1){
        const a=Math.max(0,col(x-t)),b=Math.min(w-1,col(x+t));
        const c=Math.max(0,row(y-t)),d=Math.min(h-1,row(y+t));
        for(let j=c;j<=d;j++)for(let k=a+j*w;k<=b+j*w;k++){
          for(let q=head[k];q>=0;q=after[q]){
            if(--budget<0)throw Error("This offset requires too many samples. Increase the pitch.");
            if(inner[q]+t<=z)continue;
            const r=t*t-(nodes[q][0]-x)**2-(nodes[q][1]-y)**2;
            if(r>0)z=Math.max(z,inner[q]+Math.sqrt(r));
          }
        }
      }
      top[i]=z+flatness*(peak+t-z);
    }
    // Diffuse the outer surface while preserving the vertical clearance
    // and never allowing high spots above the selected plane.
    if(smooth&&flatness<1){
      const steps=Math.max(2,Math.ceil(.9/(pitch*pitch))),next=new Float64Array(n);
      for(let pass=0;pass<steps;pass++){
        for(let i=0;i<n;i++){
          let total=0;
          const near=links[i];
          for(const j of near)total+=top[j];
          next[i]=Math.max(inner[i]+t,top[i]+.65*smooth*(total/near.length-top[i]));
        }
        top.set(next);
      }
    }
    // Chamfer the occlusal edge as a function of distance from the single
    // boundary loop. Keep the XY footprint and inner face unchanged.
    const round=Math.min(t*.35,1.8)*edgeRound;
    if(round){
      const range=Math.max(1.5*pitch,round*1.35);
      for(const i of rim.keys()){
        const [x,y]=nodes[i];
        const a=Math.max(0,col(x-range)),b=Math.min(w-1,col(x+range));
        const c=Math.max(0,row(y-range)),d=Math.min(h-1,row(y+range));
        for(let j=c;j<=d;j++)for(let k=a+j*w;k<=b+j*w;k++){
          for(let q=head[k];q>=0;q=after[q]){
            bound[q]=Math.min(bound[q],Math.hypot(nodes[q][0]-x,nodes[q][1]-y));
          }
        }
      }
      for(let i=0;i<n;i++){
        const d=Math.min(1,bound[i]/range),rise=round*(1-Math.sqrt(d*(2-d)));
        top[i]=Math.max(inner[i]+.5,top[i]-rise);
      }
    }
    const v=new Float32Array(n*6),edge=new Uint8Array(n);
    let minThickness=Infinity,maxThickness=0;
    for(let i=0;i<n;i++){
      const [x,y,r]=nodes[i],k=i*6;
      v[k]=v[k+3]=x;v[k+1]=v[k+4]=y;v[k+2]=inner[i]+gap;v[k+5]=top[i]+gap;
      edge[i]=r;
      const thickness=v[k+5]-v[k+2];
      check(thickness>.48,"Collapsed guard at output precision. Recenter the scan.");
      minThickness=Math.min(minThickness,thickness);maxThickness=Math.max(maxThickness,thickness);
    }
    return {v,edge,minThickness,maxThickness};
  }

  function generate(scan,outline,settings={}){
    const opt=options(settings),grid=footprint(outline,opt.pitch),index=bins(grid);
    const {pitch,tri,rim,area}=grid;
    const sampled=heights(scan,grid,index);
    const {inner,peak,coverage,estimated,blocked,lift,lifted,maxLift,meanLift}=complete(sampled,grid,scan,index,opt.blockSlope);
    const {v,edge,minThickness,maxThickness}=design(grid,index,inner,peak,opt);
    // Even vertices form the fitting surface. Odd vertices form the exterior.
    // Identical XY projection/connectivity plus strictly positive axial
    // thickness keep the two graphs disjoint even across a steep ridge.
    const faces=new Uint32Array(2*tri.length+6*rim.size);
    let i=0;
    for(let j=0;j<tri.length;j+=3){
      const a=2*tri[j],b=2*tri[j+1],c=2*tri[j+2];
      faces[i++]=a;faces[i++]=c;faces[i++]=b;
      faces[i++]=a+1;faces[i++]=b+1;faces[i++]=c+1;
    }
    for(const [from,to] of rim){
      const a=2*from,b=2*to;
      faces[i++]=a;faces[i++]=b;faces[i++]=b+1;
      faces[i++]=a;faces[i++]=b+1;faces[i++]=a+1;
    }
    const mesh=surface.fromTriangles(v,faces,[87,202,213]);
    const metrics={coverage,estimated,area,minThickness,maxThickness,peak,blocked,lifted,maxLift,meanLift};
    return {kind:"splint",mesh,pitch,edge,support:sampled.support,lift,metrics,settings:opt};
  }
  return Object.freeze({generate,params,defaults});
})();
if(typeof module!=="undefined")module.exports=CadSplint;

