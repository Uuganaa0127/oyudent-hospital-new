"use strict";

// A prepared tooth is sampled in the work frame, with +Z pointing out of
// the preparation. MarginLab uses local X/Y and absolute Z internally. CAD
// tools, overlays, edits and export all share the original work coordinates.
const CadCrown=(()=>{
  const lab=typeof module==="undefined"?MarginLab:require("./margin.js");
  const classifier=typeof module==="undefined"?MarginModel:require("./margin-model.js");
  const surface=typeof module==="undefined"?Surface:require("./surface.js");
  const {N,step}=lab,turn=Math.PI*2;
  // Layout of MarginLab.shell: shared rim, 47 inner rings, pole, 24 wall
  // rings, 47 occlusal rings, pole. Reject a changed layout before editing.
  const bands=48,wall=24,outerStart=bands*N+1,count=outerStart+(wall+bands-1)*N+1;
  const sources=new WeakMap(),originals=new WeakMap();
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  const ramp=x=>{x=clamp(x,0,1);return x*x*(3-2*x)};
  const check=(ok,message)=>{if(!ok)throw Error(message)};
  const point=(p,xy=false)=>(Array.isArray(p)||ArrayBuffer.isView(p))&&
    (p.length===3||xy&&p.length===2)&&p.every(Number.isFinite);
  const between=(value,a,b)=>Number.isFinite(value)&&value>=a&&value<=b;

  function absolute(line,center,profiles,mesh){
    // A line that can be edited and saved must also be reloadable. Use
    // the same scan coverage and visible shoulder checks on every path.
    check(profiles.every((h,i)=>h.slice(0,line.indices[i]+1).every(Number.isFinite)),
      "Missing scan inside this margin. Check the centre and scan coverage.");
    check(line.ring.filter(p=>profiles[0][0]-p[2]>1.2).length>=N*.85,
      "Choose the lower shoulder around a visible preparation.");
    const ring=line.ring.map(([x,y,z])=>[x+center[0],y+center[1],z]);
    const trace={...line,ring,center,profiles};
    sources.set(trace,mesh);
    return trace;
  }

  function sample(mesh,center){
    check(point(center,true),"Pick a preparation centre on the scan.");
    const v=mesh?.vertices,t=mesh?.triangles;
    check(v?.length>=9&&v.length%3===0&&v.every(Number.isFinite)&&
      t?.length>=3&&t.length%3===0&&t.every(i=>Number.isInteger(i)&&i>=0&&i<v.length/3),
      "Choose a valid preparation mesh.");
    const scan=v.subarray?mesh:{...mesh,vertices:Float32Array.from(v)};
    const profiles=lab.sample(scan,center);
    check(Number.isFinite(profiles[0][0]),"Pick the centre of a visible preparation.");
    return {scan,center:[center[0],center[1],center[2]??profiles[0][0]],profiles};
  }

  function trace(mesh,center){
    const data=sample(mesh,center);
    return absolute(lab.detect(data.profiles),data.center,data.profiles,data.scan);
  }

  // Detection uses 0.1 mm radial samples. A single sample can be a large
  // height step on the axial wall. Nudge edits can also lie between two
  // adjacent samples. This is interpolation, not extra scanner resolution.
  const fine=j=>Math.round(j*100)/100;
  function height(row,j){
    const low=Math.floor(j),a=row[low],b=row[Math.ceil(j)];
    // Never infer a line across a hole or an abrupt depth discontinuity.
    if(!Number.isFinite(a)||!Number.isFinite(b)||Math.abs(b-a)>.85)return NaN;
    return a+(j-low)*(b-a);
  }
  const continuous=(a,b)=>Math.abs(a.j-b.j)<=5+1e-9&&Math.abs(a.h-b.h)<=.65;
  function validIndices(indices){
    check(indices?.length===N&&Array.from(indices).every(j=>between(j,14,72)&&fine(j)===j),
      "Invalid margin indices. Trace the preparation again.");
  }
  function project(profiles,indices){
    validIndices(indices);
    indices=Array.from(indices);
    if(indices.every(Number.isInteger))return lab.edit(profiles,indices,0,indices[0]*step);
    const vertices=indices.map((j,i)=>({j,h:height(profiles[i],j)}));
    check(vertices.every(p=>Number.isFinite(p.h)),"Missing oral surface. Choose a complete, visible shoulder.");
    check(vertices.every((p,i)=>continuous(p,vertices[(i+N-1)%N])),
      "Discontinuous margin. Check the centre, orientation and scan coverage.");
    const ring=vertices.map(({j,h},i)=>[j*step*Math.cos(i*turn/N),j*step*Math.sin(i*turn/N),h]);
    return {indices,ring};
  }

  // Re-sample the actual scan on load. A saved line contributes radial
  // indices only, never trusted vertex heights or substituted scan geometry.
  function restore(mesh,center,indices){
    validIndices(indices);
    const data=sample(mesh,center),{profiles}=data;
    const line=project(profiles,indices);
    const scores=profiles.map(h=>classifier.scores(h,step));
    return absolute({...line,scores,manual:true},data.center,profiles,data.scan);
  }

  function manual(mesh,center,points){
    check(point(center,true)&&Array.isArray(points)&&points.length>=6&&points.every(p=>point(p,true)),
      "Choose a centre and at least six margin points around the tooth.");
    // A double click can dispatch two point selections before the close
    // event. Collapse only that trailing pair and the optional closing
    // point. Interior duplicates and backtracking remain invalid.
    const near=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])<.05;
    let count=points.length;
    if(near(points[count-2],points[count-1]))count--;
    if(near(points[0],points[count-1]))count--;
    check(count>=6,"Choose at least six distinct margin points around the tooth.");
    const polar=points.slice(0,count).map(p=>{
      const x=p[0]-center[0],y=p[1]-center[1];
      return {a:Math.atan2(y,x),r:Math.hypot(x,y)};
    });
    const angle=(a,b)=>Math.atan2(Math.sin(b.a-a.a),Math.cos(b.a-a.a));
    if(angle(polar[0],polar[1])<0)polar.reverse();
    let sum=0;
    for(let i=0;i<polar.length;i++){
      const arc=angle(polar[i],polar[(i+1)%polar.length]);
      check(arc>.001,"Place margin points in order around the centre without doubling back.");
      check(arc<=turn/3,"Add more margin points between widely spaced clicks.");
      sum+=arc;
    }
    check(Math.abs(sum-turn)<1e-5,"Trace the margin once around the centre.");
    // Interpolate radius around the full circle, including the final arc
    // across the angular seam. Heights always come from the visible scan.
    polar.sort((a,b)=>a.a-b.a);
    polar.push({...polar[0],a:polar[0].a+turn});
    const indices=Array.from({length:N},(_,i)=>{
      let theta=i*turn/N;
      if(theta<polar[0].a)theta+=turn;
      if(theta>=polar[0].a+turn)theta-=turn;
      let j=1;
      while(polar[j].a<theta)j++;
      const a=polar[j-1],b=polar[j],u=(theta-a.a)/(b.a-a.a);
      return Math.round((a.r+u*(b.r-a.r))/step);
    });
    return restore(mesh,center,indices);
  }

  function edit(line,target){
    check(sources.has(line)&&point(target,true),"Choose a point on the preparation margin.");
    const {center,profiles,indices,scores}=line;
    const x=target[0]-center[0],y=target[1]-center[1];
    const ray=(N+Math.round(N*Math.atan2(y,x)/turn))%N;
    const delta=Math.hypot(x,y)/step-indices[ray];
    const next=indices.every(Number.isInteger)?lab.edit(profiles,indices,ray,Math.hypot(x,y)):
      project(profiles,indices.map((j,i)=>{
        const d=Math.abs(i-ray);
        return fine(j+delta*Math.max(0,1-Math.min(d,N-d)/6));
      }));
    return absolute({...next,scores,manual:line.manual},center,profiles,sources.get(line));
  }

  function footprint(ring,focus,radius){
    if(focus===null)return ring.map(()=>1);
    const distance=ring.map(p=>Math.hypot(...Array.from(focus,(v,k)=>v-p[k])));
    const closest=Math.min(...distance),seed=distance.indexOf(closest);
    check(closest<=Math.max(.6,radius),"Pick a point on the margin to move a local segment.");
    // Weight by distance along the closed line, including across the seam.
    // A nearby fold on the other side of the tooth stays fixed.
    const weight=ring.map(()=>0);
    weight[seed]=1;
    for(const sign of [-1,1]){
      let d=0,last=seed;
      for(let n=1;n<N;n++){
        const i=(seed+sign*n+N)%N;
        d+=Math.hypot(...ring[i].map((v,k)=>v-ring[last][k]));
        if(d>=radius)break;
        weight[i]=Math.max(weight[i],ramp(1-d/radius));
        last=i;
      }
    }
    return weight;
  }

  // Local translation can change each vertex's angle as well as its
  // distance. Intersect the displaced polygon with the original 96 rays.
  function movedRadii(line,weight,x,y,radial){
    const v=line.indices.map((j,i)=>{
      const r=j*step+radial*weight[i],a=i*turn/N;
      return [r*Math.cos(a)+weight[i]*x,r*Math.sin(a)+weight[i]*y];
    });
    const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
    check(v.every((a,i)=>cross(a,v[(i+1)%N])>1e-6),
      "The local move folds the line. Try a wider brush or a smaller step.");
    return line.indices.map((j,i)=>{
      if(!weight[i])return j;
      const ray=[Math.cos(i*turn/N),Math.sin(i*turn/N)];
      for(let k=0;k<N;k++){
        const a=v[k],b=v[(k+1)%N],l=cross(a,ray),r=cross(ray,b);
        if(l>=-1e-9&&r>=-1e-9&&l+r>1e-8)return fine(cross(a,b)/(l+r)/step);
      }
      throw Error("Cannot project this move. Reduce the step.");
    });
  }

  // A constrained circular shortest path keeps both ends connected even if
  // an intended radius falls into a scan hole. Starting at the row with the
  // fewest candidates makes local edits cheap and fixes all untouched rays.
  function follow(rows){
    const first=rows.reduce((at,row,i)=>row.length<rows[at].length?i:at,0);
    let best=Infinity,indices;
    for(const start of rows[first]){
      let prev=[{p:start,total:start.cost}];
      for(let k=1;k<N&&prev.length;k++){
        const next=[];
        for(const p of rows[(first+k)%N]){
          let total=best,parent;
          for(const old of prev){
            if(!continuous(old.p,p))continue;
            const cost=old.total+p.cost;
            if(cost<total){total=cost;parent=old}
          }
          if(parent)next.push({p,total,parent});
        }
        prev=next;
      }
      for(let end of prev){
        if(end.total>=best||!continuous(end.p,start))continue;
        best=end.total;indices=new Array(N);
        for(let k=N-1;k>=0;k--,end=end.parent)indices[(first+k)%N]=end.p.j;
      }
    }
    check(indices,"No continuous path for this move. Try a smaller step or inspect the scan.");
    return indices;
  }

  function move(line,options={}){
    check(sources.has(line)&&options&&typeof options==="object","Choose a traced margin first.");
    const {x=0,y=0,z=0,radial=0,focus=null,radius=2}=options;
    check([x,y,z,radial].every(Number.isFinite)&&Math.hypot(x,y,z)+Math.abs(radial)<=1&&between(radius,.2,12)&&
      (focus===null||point(focus,true)),"Use a move of up to 1 mm and a brush radius of 0.2–12 mm.");
    const size=Math.hypot(x,y,z)+Math.abs(radial);
    if(!size)return line;
    const scan=sources.get(line),{ring,indices}=line,weight=footprint(ring,focus,radius);
    const whole=focus===null,shift=whole&&(x!==0||y!==0);
    const {center,profiles}=shift?sample(scan,[line.center[0]+x,line.center[1]+y]):line;
    const goal=!whole&&(x||y)?movedRadii(line,weight,x,y,radial):
      indices.map((j,i)=>fine(j+weight[i]*radial/step));
    const rows=profiles.map((row,i)=>{
      const w=weight[i],base=indices[i],target=goal[i],old=ring[i][2],requested=old+w*z;
      if(!w)return [{j:base,h:old,cost:0}];
      const firstHole=row.findIndex(v=>!Number.isFinite(v));
      let lower=14,upper=firstHole<0?72:Math.min(72,firstHole-1);
      // Do not jump past a ledge in search of the same height on a
      // neighbouring tooth. On shifted rays only the new profile is known.
      if(!shift){
        lower=Math.floor(base);
        while(lower>14&&Math.abs(row[lower]-row[lower-1])<=.85)lower--;
        let end=Math.ceil(base);
        while(end<upper&&Math.abs(row[end+1]-row[end])<=.85)end++;
        upper=end;
      }
      const reach=z?Math.min(10,3+10*Math.abs(z)):Math.min(4,1+10*size);
      const candidates=new Set([base,target]);
      for(const d of [.05,.1,.25,.5,.75,1,1.5,2,3,4]){
        candidates.add(fine(target-d));candidates.add(fine(target+d));
      }
      for(let k=Math.max(14,Math.floor(target-reach));k<=Math.min(upper,Math.ceil(target+reach));k++){
        candidates.add(k);
        if(!z||k>=upper)continue;
        const t=(requested-row[k])/(row[k+1]-row[k]);
        if(t>0&&t<1)candidates.add(fine(k+t));
      }
      const choices=[];
      for(const j of candidates){
        if(j<lower||j>upper||Math.abs(j-target)>reach)continue;
        const h=height(row,j),dist=(j-target)*step;
        if(!Number.isFinite(h)||Math.abs(h-old)>Math.max(.65,1.5*size))continue;
        if(z&&!x&&!y&&!radial&&(h-old)*z<0)continue;
        const cost=z?(h-requested)**2+.012*dist**2:dist**2;
        choices.push({j,h,cost});
      }
      choices.sort((a,b)=>a.cost-b.cost);
      // Keep the unchanged node even if a steep section forced its
      // neighbours to fall back to their original positions.
      const short=choices.slice(0,12),origin=choices.find(c=>c.j===base);
      if(origin&&!short.includes(origin))short.push(origin);
      return short;
    });
    const next=project(profiles,follow(rows));
    const scores=shift?profiles.map(h=>classifier.scores(h,step)):line.scores;
    const result=absolute({...next,scores,manual:true},center,profiles,scan);
    const mean=[0,0,0];
    let mass=0,active=0,changed=0,dr=0,error=0,power=0;
    for(let i=0;i<N;i++){
      const w=weight[i];
      if(!w)continue;
      const offset=result.ring[i].map((v,k)=>v-ring[i][k]);
      if(Math.hypot(...offset)>.0005)changed++;
      for(let k=0;k<3;k++)mean[k]+=offset[k];
      mass+=w;active++;dr+=(next.indices[i]-indices[i])*step;
      const lateral=(next.indices[i]-goal[i])*step;
      error+=(z?(offset[2]-z*w)**2+.012*lateral**2:lateral**2);
      power+=z?(z*w)**2:shift?(x*x+y*y+radial*radial):((goal[i]-indices[i])*step)**2;
    }
    check(changed&&error<.85*power,"Move limited by the visible scan. Try a different direction or brush.");
    const along=mean[0]*x+mean[1]*y+mean[2]*z+dr*radial;
    const limited=error>power*.01||along<.9*mass*(x*x+y*y+z*z+radial*radial);
    result.motion={changed,limited,mean:mean.map(v=>v/active),radial:dr/active};
    return result;
  }

  // Record the visible +Z envelope of a single tooth. A pre-op or opposite
  // tooth can instead be captured in a rotated rectangle on an entire arch.
  // Only relative heights in micrometres enter the saved JSON, with null
  // denoting absent surface. The donor's underside and scan origin do not.
  const side=97,half=(side-1)/2;
  const core=i=>(i%side-half)**2+(Math.floor(i/side)-half)**2<=(.62*half)**2;
  const dimension=n=>between(n,2,24);
  function validateReference(profile){
    const {version,width,depth,coverage,heights}=profile||{};
    check(version===1&&dimension(width)&&dimension(depth)&&Array.isArray(heights)&&
      heights.length===side*side,"Invalid tooth reference. Capture one tooth in millimetres.");
    let valid=0,total=0;
    const middle=[];
    for(let i=0;i<heights.length;i++){
      const z=heights[i];
      check(z===null||Number.isInteger(z)&&Math.abs(z)<=4000,"Invalid tooth reference height.");
      if(core(i)){total++;if(z!==null)middle.push(z)}
      if(z!==null)valid++;
    }
    check(coverage===valid/heights.length&&coverage>=.4&&middle.length>=.84*total,
      "Incomplete reference surface. Centre the crop on one visible tooth and check the bite axis.");
    middle.sort((a,b)=>a-b);
    check(middle[Math.floor(.95*middle.length)]-middle[Math.floor(.05*middle.length)]>=30,
      "The reference has no visible tooth relief. Check the bite axis and crop.");
    return profile;
  }
  function reference(mesh,center=null,width=null,depth=null,cropAngle=0){
    const v=mesh?.vertices,t=mesh?.triangles;
    check(v?.length>=9&&v.length%3===0&&v.length<=6000000&&t?.length>=3&&
      t.length%3===0&&t.length<=6000000,"Choose a triangulated tooth reference.");
    check((center===null||point(center,true))&&between(cropAngle,-180,180),
      "Choose a reference centre and crop angle.");
    const c=Math.cos(cropAngle*turn/360),s=Math.sin(cropAngle*turn/360);
    let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
    const xy=new Float64Array(2*v.length/3);
    for(let i=0,k=0;i<v.length;i+=3){
      check(Number.isFinite(v[i])&&Number.isFinite(v[i+1])&&Number.isFinite(v[i+2]),
        "Invalid reference coordinates.");
      const x=c*v[i]+s*v[i+1],y=c*v[i+1]-s*v[i];
      xy[k++]=x;xy[k++]=y;
      x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
    }
    const cx=center?c*center[0]+s*center[1]:(x0+x1)/2;
    const cy=center?c*center[1]-s*center[0]:(y0+y1)/2;
    width??=x1-x0;depth??=y1-y0;
    check(dimension(width)&&dimension(depth),
      "Use a single tooth or a 2–24 mm reference crop. Check scale and bite direction.");
    for(let k=0;k<xy.length;k+=2){
      xy[k]=half+(xy[k]-cx)*(side-1)/width;
      xy[k+1]=half+(xy[k+1]-cy)*(side-1)/depth;
    }
    const z=new Float64Array(side*side).fill(-Infinity);
    let budget=32000000;
    for(let i=0;i<t.length;i+=3){
      const a=t[i],b=t[i+1],d=t[i+2];
      check(Number.isInteger(a)&&Number.isInteger(b)&&Number.isInteger(d)&&
        Math.min(a,b,d)>=0&&Math.max(a,b,d)<v.length/3,"Invalid reference triangle.");
      const x=xy[2*a],y=xy[2*a+1],u=xy[2*b],w=xy[2*b+1],p=xy[2*d],q=xy[2*d+1];
      const left=Math.max(0,Math.ceil(Math.min(x,u,p)-1e-7)),right=Math.min(side-1,Math.floor(Math.max(x,u,p)+1e-7));
      const low=Math.max(0,Math.ceil(Math.min(y,w,q)-1e-7)),high=Math.min(side-1,Math.floor(Math.max(y,w,q)+1e-7));
      if(left>right||low>high)continue;
      const det=(u-x)*(q-y)-(p-x)*(w-y);
      if(Math.abs(det)<1e-10)continue;
      budget-=(right-left+1)*(high-low+1);
      check(budget>=0,"Too many overlapping reference faces. Crop to a single tooth.");
      for(let j=low;j<=high;j++)for(let k=left;k<=right;k++){
        const r=((k-x)*(q-y)-(j-y)*(p-x))/det,h=((j-y)*(u-x)-(k-x)*(w-y))/det;
        if(r< -1e-7||h< -1e-7||r+h>1.0000001)continue;
        const id=j*side+k;
        z[id]=Math.max(z[id],(1-r-h)*v[3*a+2]+r*v[3*b+2]+h*v[3*d+2]);
      }
    }
    // A low central percentile anchors the detail to the added height.
    // Discard deep side walls, bases and isolated peaks outside the cap.
    const middle=z.filter((n,i)=>core(i)&&Number.isFinite(n)).sort();
    const anchor=middle[Math.floor(middle.length*.1)];
    const heights=Array.from(z,h=>Math.abs(h-anchor)<=4?Math.round((h-anchor)*1000):null);
    const coverage=heights.filter(h=>h!==null).length/heights.length;
    return validateReference({version:1,width,depth,coverage,heights});
  }

  // A short distance ramp near missing samples keeps the visible contour
  // continuous where the reference ends. Bilinear interpolation retains
  // local pits and ridges without copying disconnected donor triangles.
  function donorField({heights}){
    const weights=Uint8Array.from(heights,(h,i)=>h===null?0:
      Math.min(6,i%side,side-1-i%side,Math.floor(i/side),side-1-Math.floor(i/side)));
    for(let i=side;i<weights.length;i++)weights[i]=Math.min(weights[i],1+weights[i-side],1+weights[i-1]);
    for(let i=weights.length-side-1;i>=0;i--)weights[i]=Math.min(weights[i],1+weights[i+side],1+weights[i+1]);
    return (x,y)=>{
      const u=half*(1+x),v=half*(1+y),i=Math.floor(u),j=Math.floor(v);
      if(i<0||i>=side-1||j<0||j>=side-1)return null;
      let h=0,w=0;
      for(let a=i;a<=i+1;a++)for(let b=j;b<=j+1;b++){
        const id=b*side+a,k=(1-Math.abs(a-u))*(1-Math.abs(b-v))*ramp(weights[id]/6);
        if(k){h+=heights[id]*k;w+=k}
      }
      return w?{height:h/(1000*w),weight:w}:null;
    };
  }

  // An anterior reference often ends almost vertically at the incisal
  // edge. A straight grid blend there leaves a step where the donor runs
  // out of pixels. Follow the measured crest across the tooth instead,
  // mapping the visible slope relative to that edge. The unobserved face
  // transitions continuously from the rounded edge to the receiving die.
  function incisalField(profile,read,mirror){
    const columns=[],{heights}=profile;
    for(let i=0;i<side;i++){
      let peak=-Infinity;
      for(let j=0;j<side;j++){
        const z=heights[j*side+i];
        if(z!==null)peak=Math.max(peak,z);
      }
      if(!Number.isFinite(peak))continue;
      let sum=0,mass=0;
      for(let j=0;j<side;j++){
        const z=heights[j*side+i];
        if(z===null||z<peak-150)continue;
        const w=1-(peak-z)/151;
        sum+=w*(j/half-1);mass+=w;
      }
      columns.push({i,h:peak/1000,y:sum/mass});
    }
    const top=columns.map(q=>q.h).sort((a,b)=>a-b)[Math.floor(.9*columns.length)];
    const face=columns.reduce((sum,q)=>sum+q.y,0)<0?-1:1;
    // A narrow kernel removes isolated extrema and bridges small missing
    // strips. Sample the smoothed curve between, not just at, grid columns.
    const curve=Array.from({length:side},(_,i)=>{
      let h=0,y=0,m=0;
      for(const q of columns){
        const w=Math.exp(-.5*((i-q.i)/3.3)**2);
        h+=q.h*w;y+=q.y*w;m+=w;
      }
      return {h:h/m,y:y/m};
    });
    return (u,v)=>{
      const x=clamp(mirror?-u:u,-1,1),col=half*(1+x),a=Math.floor(col),b=Math.ceil(col);
      const h=curve[a].h+(col-a)*(curve[b].h-curve[a].h);
      const y=curve[a].y+(col-a)*(curve[b].y-curve[a].y);
      const edge=.265+.145*face*y-.15*x*x;
      const d=face*v-edge;
      // Round the crest at its apex and broaden the middle of the visible
      // face. Keep the mesial and distal marginal ridges from the scan.
      const t=(Math.sqrt(d*d+.0064)-.08)/(d>0?1-edge:1+edge);
      // Most of the facial wall is behind the observed edge. Use only
      // the short visible strip on that side to shape its initial roll.
      const sample=read(x,y+(d<0?-face-y:.16*(face-y))*Math.min(1,t));
      const facial=2.65*t+.68*t*t;
      const lingual=3.05*t+.58*Math.sin(Math.PI*Math.min(1,t));
      let fall=d>=0?facial:lingual;
      if(d<0&&sample){
        const delta=clamp(h-sample.height,0,4)-lingual;
        fall+=.55*sample.weight*ramp(t/.25)*.85*Math.tanh(delta/.85);
      }else if(d>0){
        const edgeRoll=sample?sample.weight*.11*Math.tanh(2*(h-sample.height)):0;
        fall+=Math.sin(Math.PI*Math.min(1,t))*(edgeRoll+.04*Math.cos(8.6*x-.3*t));
      }
      return {fall,crest:clamp(h-top,-.85,.22),observed:!!sample};
    };
  }

  function anterior(v,profile,angle,detail,mirror,blend,shiftX,shiftY,rx,ry,read){
    const field=incisalField(profile,read,mirror),shoulder=outerStart+(wall-1)*N;
    const c=Math.cos(angle),s=Math.sin(angle),anchor=v[v.length-1];
    const width=rx*1.13,depth=ry*.90;
    let supported=0;
    for(let i=0;i<N;i++){
      const rim=3*i,neck=Math.hypot(v[rim],v[rim+1]),start=3*(shoulder+i);
      const radius=Math.hypot(v[start],v[start+1]),x=v[start]/radius,y=v[start+1]/radius;
      // Grow a rounded, wider incisal outline from the measured cervical
      // contour. Keep every ray outside the preparation at the shoulder.
      const outline=(Math.abs((x*c+y*s)/width)**3.8+Math.abs((y*c-x*s)/depth)**3.8)**(-1/3.8);
      const body=radius+blend*(Math.max(neck+.12,.18*radius+.82*outline)-radius);
      for(let j=0;j<bands+(i===0?1:0);j++){
        const k=start+3*j*N,r=1-j/bands,distance=body*r;
        const a=x*distance-shiftX,b=y*distance-shiftY;
        const u=(a*c+b*s)/width,q=(b*c-a*s)/depth;
        const {fall,crest,observed}=field(u,q);
        const corner=.74*ramp((Math.abs(u)-.74)/.28)+.15*u*u;
        const turnDown=.55*(1-Math.sqrt(1-r**8));
        const target=anchor+detail*(.60+crest)-fall*clamp(ry/3.55,.75,1.3)-corner-turnDown;
        const f=clamp(bands*(1-distance/neck),0,bands),lo=Math.floor(f);
        const inner=n=>v[3*(n===bands?outerStart-1:n*N+i)+2];
        const floor=Math.max(v[rim+2]+.5,inner(lo)+(f-lo)*(inner(Math.ceil(f))-inner(lo))+.28);
        const z=.5*(target+floor+Math.hypot(target-floor,.16));
        v[k]=x*distance;v[k+1]=y*distance;v[k+2]+=blend*(z-v[k+2]);
        if(j>0&&observed)supported++;
      }
      // Match the wall to the new shoulder exactly. Radial motion fades
      // to zero at the shared margin, including on asymmetric preparations.
      for(let j=1;j<wall;j++){
        const k=3*(outerStart+(j-1)*N+i),t=j/wall;
        const d=neck+(body-neck)*(t+.3*t*(1-t))+
          (.012+.035*(y*c-x*s)**2)*body*Math.sin(Math.PI*t);
        v[k]+=blend*(x*d-v[k]);v[k+1]+=blend*(y*d-v[k+1]);
        v[k+2]=v[rim+2]+t*(v[start+2]-v[rim+2]);
      }
    }
    // The wall and edge have different sampling pitches. Round their join
    // in the radial section on each ray. Use fixed end points and leave
    // the measured crest, cervical rings and entire fitting surface alone.
    const tmp=v.slice();
    for(let pass=0;pass<10;pass++){
      for(let i=0;i<N;i++){
        const neck=Math.hypot(v[3*i],v[3*i+1]);
        for(let j=wall-7;j<=wall+6;j++){
          const k=3*(outerStart+(j-1)*N+i);
          const w=.25*blend*ramp((7-Math.abs(j-wall))/4);
          for(let q=k;q<k+3;q++)tmp[q]=v[q]+w*(v[q-3*N]+v[q+3*N]-2*v[q]);
          const r=Math.hypot(tmp[k],tmp[k+1]);
          if(j<=wall&&r<neck+.035){
            tmp[k]*=(neck+.035)/r;tmp[k+1]*=(neck+.035)/r;
          }
        }
      }
      v.set(tmp.subarray(3*(shoulder-7*N),3*(shoulder+7*N)),3*(shoulder-7*N));
    }
    return supported;
  }

  function transfer(v,profile,angle,detail,mirror,blend,shiftX,shiftY,kind){
    validateReference(profile);
    if(!blend)return 0;
    const read=donorField(profile),c=Math.cos(angle),s=Math.sin(angle);
    const shoulder=outerStart+(wall-1)*N;
    let rx=0,ry=0,highest=-Infinity;
    for(let j=0;j<outerStart;j++)highest=Math.max(highest,v[3*j+2]);
    for(let j=shoulder;j<shoulder+N;j++){
      const x=v[3*j],y=v[3*j+1];
      rx=Math.max(rx,Math.abs(x*c+y*s));ry=Math.max(ry,Math.abs(y*c-x*s));
    }
    if(kind==="incisor")return anterior(v,profile,angle,detail,mirror,blend,shiftX,shiftY,rx,ry,read);
    // The generated shoulder already accounts for width, anatomy and
    // rotation. Match its footprint in the tooth's local axes. Preserve
    // the rim, wall, fitting surface, topology and X/Y of every cap vertex.
    const heightScale=detail*clamp(Math.sqrt(4*rx*ry/(profile.width*profile.depth)),.7,1.35);
    const anchor=v[v.length-1];
    const heights=new Float64Array(count-shoulder);
    let supported=0;
    for(let j=shoulder+N;j<count;j++){
      const k=j*3,x=v[k]-shiftX,y=v[k+1]-shiftY;
      heights[j-shoulder]=v[k+2];
      const value=read((mirror?-1:1)*(x*c+y*s)/rx,(y*c-x*s)/ry);
      if(!value)continue;
      const inset=Math.floor((j-shoulder)/N)/bands;
      const w=value.weight*ramp(inset/.27);
      // At an oblique donor edge, an almost vertical side can project
      // into the cap. Roll off deep negative heights at the perimeter so
      // they do not form a second cervical groove inside the new crown.
      const low=Math.min(0,value.height+.2);
      const h=value.height+(.4*Math.tanh(low/.4)-low)*ramp((.41-inset)/.22);
      let target=Math.max(highest+.22,anchor+clamp(h*heightScale,-3.5,3.5));
      // A donor wall projected onto the table can leave a peripheral
      // trench. Limit downward transfer there, leaving the cusps intact.
      const down=Math.min(0,target-v[k+2]);
      target+=(.16*Math.tanh(down/.16)-down)*ramp((.46-inset)/.28);
      heights[j-shoulder]+=w*(target-v[k+2]);
      supported++;
    }
    // Round the approach to the measured table. Spread the height change
    // along each outside ray before blending with the unmodified crown.
    for(let j=shoulder+N;j<count;j++){
      const k=3*j+2,i=j-shoulder,ray=i%N,row=Math.floor(i/N);
      let h=heights[i];
      if(row<15){
        const start=v[3*(shoulder+ray)+2];
        const goal=start+(heights[15*N+ray]-start)*(row/15)**.64;
        h+=.84*ramp((15-row)/6)*(goal-h);
      }
      v[k]+=blend*(h-v[k]);
    }
    check(supported>N,"Reference misses the crown. Adjust the crop and offsets.");
    return supported;
  }

  function generate(line,options={}){
    check(sources.has(line),"Trace the preparation before generating a crown.");
    const {kind="molar",angle=0,extra=1.5,scale=1,detail=1,gap=.06,weights=null}=options;
    const {reference:profile=null,mirror=false,blend=1,shiftX=0,shiftY=0}=options;
    check(typeof mirror==="boolean"&&between(blend,0,1)&&between(shiftX,-1,1)&&between(shiftY,-1,1),
      "Check the reference blend, mirror and offsets.");
    check(between(angle,-180,180)&&between(extra,.5,2.5)&&between(scale,.95,1.15)&&
      between(detail,.5,1.5)&&between(gap,0,.15),"Check crown angle, height, width, detail and axial gap.");
    const {center,profiles,ring,indices}=line;
    const local=ring.map(([x,y,z])=>[x-center[0],y-center[1],z]);
    const model=weights?lab.predict(sources.get(line),center,local,weights):null;
    const base=lab.crown(local,profiles,extra,{kind,scale,detail,angle:angle*turn/360,model});
    const v=base.vertices;
    check(v.length===3*count,"Unsupported crown shell layout.");
    // Reconstruct axial relief directly from the sampled surface. The
    // clearance tapers smoothly to exactly zero at the shared margin.
    for(let j=N;j<outerStart;j++){
      const i=j%N,depth=Math.floor(j/N)/bands;
      const s=(1-depth)*indices[i],lo=Math.floor(s),hi=Math.ceil(s),h=profiles[i];
      check(Number.isFinite(h[lo])&&Number.isFinite(h[hi]),"Missing preparation surface inside the margin.");
      v[3*j+2]=h[lo]+(s-lo)*(h[hi]-h[lo])+gap*ramp(8*depth);
    }
    const referenceSupport=profile===null?0:transfer(v,profile,angle*turn/360,detail,mirror,blend,shiftX,shiftY,kind);
    if(options.shapeExterior)options.shapeExterior(v,{N,outerStart,wall,bands,options});
    // Write the shared line directly to avoid rounding local positions twice.
    for(let i=0;i<N;i++)v.set(ring[i],i*3);
    for(let i=3*N;i<v.length;i+=3){v[i]+=center[0];v[i+1]+=center[1]}
    const mesh=surface.fromTriangles(v,base.triangles,base.colors[0]);
    originals.set(mesh,{vertices:v,center});
    return {mesh,kind:"crown",rimCount:N,outerStart,modelSupport:model?.supported??0,referenceSupport};
  }

  // Smooth toward adjacent exterior vertices, using a read-only snapshot so
  // the brush footprint does not depend on the order of the triangles.
  function neighbors({vertices:v,triangles:t}){
    const sums=new Float64Array(v.length),mass=new Float64Array(count);
    for(let k=0;k<t.length;k++){
      const a=t[k],b=t[k%3===2?k-2:k+1];
      if(a<outerStart)continue;
      const i=3*a,j=3*b;
      const w=1/Math.max(.02,Math.hypot(v[j]-v[i],v[j+1]-v[i+1],v[j+2]-v[i+2]));
      mass[a]+=w;
      for(let axis=0;axis<3;axis++)sums[i+axis]+=w*(v[j+axis]-v[i+axis]);
    }
    return (i,x,y,z)=>(sums[i]*x+sums[i+1]*y+sums[i+2]*z)/mass[i/3];
  }

  function brushAxis(j,base,cx,cy){
    const k=j*3,row=1+Math.floor((j-outerStart)/N),ray=(j-outerStart)%N,rim=ray*3;
    const r=Math.hypot(base[k]-cx,base[k+1]-cy),neck=Math.hypot(base[rim]-cx,base[rim+1]-cy);
    if(row<wall){
      // Move side walls radially. Keep each row outside the original
      // finish line, and blend out at the turn onto the biting surface.
      const weight=ramp(row/5)*ramp((wall-row)/4);
      const limit=Math.max(0,Math.min(.8,.55*(r-neck)));
      return {x:(base[k]-cx)/r,y:(base[k+1]-cy)/r,z:0,weight,limit};
    }
    // The cap moves vertically over a fixed polar mesh. Bound repeated
    // strokes against its original distance to the inner profile.
    const s=clamp(bands*(1-r/neck),0,bands);
    const inner=b=>base[3*(b===bands?outerStart-1:b*N+ray)+2];
    const low=Math.floor(s),h=inner(low)+(s-low)*(inner(Math.ceil(s))-inner(low));
    const weight=ramp((row-wall)/5),limit=Math.max(0,Math.min(1.5,.45*(base[k+2]-h)));
    return {x:0,y:0,z:1,weight,limit};
  }

  function apply(result,{mode,center,radius=2,strength=.12}={}){
    const mesh=result?.mesh,source=originals.get(mesh);
    check(source,"Generate a crown before editing.");
    check(["add","remove","smooth"].includes(mode)&&point(center)&&between(radius,.2,12)&&
      between(strength,0,1.5)&&strength>0,"Choose a crown brush, size, strength and surface point.");
    const {vertices:base,center:[cx,cy]}=source,v=mesh.vertices,out=v.slice();
    const smooth=mode==="smooth"?neighbors(mesh):null;
    let changed=0,maxChange=0;
    for(let j=outerStart;j<count;j++){
      const k=j*3;
      const d2=((v[k]-center[0])**2+(v[k+1]-center[1])**2+(v[k+2]-center[2])**2)/(radius*radius);
      if(d2>=1)continue;
      const {x,y,z,weight,limit}=brushAxis(j,base,cx,cy);
      if(!weight||!limit)continue;
      const current=(v[k]-base[k])*x+(v[k+1]-base[k+1])*y+(v[k+2]-base[k+2])*z;
      const delta=smooth?clamp(smooth(k,x,y,z),-strength,strength):mode==="remove"?-strength:strength;
      const offset=clamp(current+delta*weight*(1-d2)**2,-limit*weight,limit*weight);
      out[k]=base[k]+offset*x;out[k+1]=base[k+1]+offset*y;out[k+2]=base[k+2]+offset*z;
      const movement=Math.hypot(out[k]-v[k],out[k+1]-v[k+1],out[k+2]-v[k+2]);
      if(movement){changed++;maxChange=Math.max(maxChange,movement)}
    }
    if(!changed)return result;
    const edited=surface.fromTriangles(out,mesh.triangles,mesh.colors[0]);
    originals.set(edited,source);
    return {...result,mesh:edited,edit:{mode,changed,maxChange}};
  }

  // Resume never trusts saved indices or topology. The generated shell
  // supplies both, plus an independent copy of all protected coordinates.
  function resume(result,baseVertices,finalVertices){
    const mesh=result?.mesh,source=originals.get(mesh);
    check(source,"Generate a crown before restoring saved edits.");
    for(const v of [baseVertices,finalVertices]){
      check(v?.length===count*3&&v.every(Number.isFinite),"Invalid saved crown vertices.");
      for(let k=0;k<3*outerStart;k++)
        check(v[k]===source.vertices[k],"Saved crown changed the margin or fitting surface.");
    }
    const base=Float32Array.from(baseVertices),final=Float32Array.from(finalVertices);
    const {vertices:plain,center:[cx,cy]}=source;
    for(let j=outerStart;j<count;j++){
      const k=3*j,tol=1e-6+2e-7*Math.max(Math.abs(base[k]),Math.abs(base[k+1]),Math.abs(base[k+2]));
      // The reference is regenerated from its saved profile. Its blend
      // cannot amplify MarginLab.predict's bounded, axial-only correction.
      check(base[k]===plain[k]&&base[k+1]===plain[k+1]&&Math.abs(base[k+2]-plain[k+2])<=.74+tol,
        "Saved crown does not match this preparation or anatomy.");
      const {x,y,z,weight,limit}=brushAxis(j,base,cx,cy);
      const a=final[k]-base[k],b=final[k+1]-base[k+1],c=final[k+2]-base[k+2];
      const delta=a*x+b*y+c*z;
      check(Math.abs(delta)<=weight*limit+tol&&Math.hypot(a-delta*x,b-delta*y,c-delta*z)<=tol,
        "Invalid saved crown stroke.");
    }
    const edited=surface.fromTriangles(final,mesh.triangles,mesh.colors[0]);
    originals.set(edited,{vertices:base,center:source.center});
    return {...result,mesh:edited};
  }

  // An open synthetic quadrant. Preserve the original preparation through
  // its visible shoulder, then sink its perimeter into a scalloped base.
  // Neighbours use the same anatomy engine as the working restoration.
  function fixture(){
    const die=lab.fixture(),line=trace(die,[0,0]);
    const stride=2*N,end=1+94*stride;
    const v=Array.from(die.vertices.subarray(0,end*3)),t=[];
    for(let i=0;i<die.triangles.length&&die.triangles[i]<end;i+=3)
      t.push(die.triangles[i],die.triangles[i+1],die.triangles[i+2]);
    for(let i=1;i<end;i++)v[3*i+2]-=2.8*ramp((Math.ceil(i/stride)-86)/8);
    const path=x=>.006*x*x,mound=(d,s)=>Math.exp(-((d/s)**2));
    function tooth(x,kind,width,depth,height,rotation,lean){
      const base=lab.crown(line.ring,line.profiles,1.5,{kind,angle:rotation,detail:1.18});
      const offset=v.length/3,verts=base.vertices,faces=base.triangles;
      // Skip the fitting surface and extend the cervical profile under
      // the gum. Vary taper, inclination and proportions along the arch.
      const reindex=j=>offset+(j<N?j:j-outerStart+N);
      for(let j=0;j<count;j++){
        if(j>=N&&j<outerStart)continue;
        const a=verts[3*j],b=verts[3*j+1],z=verts[3*j+2];
        const u=clamp(z/5.6,0,1),taper=.74+.26*ramp(u/.84);
        const pit=kind==="premolar"?mound(a+.8,1.6):mound(a+.35*Math.sin(z),.62);
        const lobe=.04*(1-2.1*pit)*ramp(u+.1);
        const dx=width*a*taper/5.18,dy=depth*b*taper*(1+lobe)/4.47;
        const px=x+dx-.012*x*dy+lean*u;
        const py=path(x)+dy+.012*x*dx-.25*u;
        const pz=z+height-2.1*(1-ramp(u))+.04*dx+.08*dy+
          ramp((z-3.6)/2)*(.14*Math.cos(1.5*b+.3*a)-.28*pit*mound(b+3,1.6));
        v.push(px,py,pz);
      }
      for(let i=0;i<faces.length;i+=3){
        const a=faces[i],b=faces[i+1],c=faces[i+2];
        if(Math.max(a,b,c)<outerStart)continue;
        t.push(reindex(a),reindex(b),reindex(c));
      }
    }
    tooth(-15.85,"premolar",3.44,4.08,.12,-.09,.18);
    tooth(-8.7,"premolar",3.52,4.46,.02,.08,.06);
    tooth(10.46,"five",5.03,4.97,-.25,-.05,-.13);
    tooth(20.08,"molar",4.28,4.33,-.62,.14,-.07);
    const gingiva=v.length/3,rows=236,edges=80;
    const curve=x=>Math.sign(x)*Math.abs(x)**.58;
    for(let j=0;j<=rows;j++){
      const x=-22+49*j/rows,taper=Math.sqrt(ramp(Math.min(j+1,rows+1-j)/20));
      const spread=6.2+.58*Math.tanh(x/8)+.28*Math.cos(.69*x);
      const rise=[-12.14,-5.28,5.34,15.52].reduce((h,q)=>h+1.9*mound(x-q,1.8),0);
      for(let k=0;k<edges;k++){
        const a=turn*k/edges,c=curve(Math.cos(a)),s=curve(Math.sin(a));
        const y=path(x)+spread*taper*s;
        const tissue=ramp((Math.hypot(x,y)-4.87)/1.45);
        const papilla=(rise+.42*mound(Math.abs(s)-.63,.22)+.46)*tissue;
        const z=-3.86+taper*(2.94*c+(papilla-.72*mound(x,7))*Math.max(0,c)**3);
        const i=v.length/3,next=i+(k===edges-1?1-edges:1);
        v.push(x,y,z);
        if(j)t.push(i-edges,i,next,i-edges,next,next-edges);
      }
    }
    const mesh=surface.fromTriangles(v,t,[230,219,197]);
    mesh.colors.push([201,125,119]);mesh.moving.fill(1,gingiva);
    for(let i=1;i<end;i++){
      const r=.06*Math.ceil(i/stride),a=turn*((i-1)%stride)/stride;
      if(r>classifier.demoRadius(a)+.19)mesh.moving[i]=1;
    }
    return {mesh,center:line.center};
  }

  return Object.freeze({trace,edit,move,manual,restore,reference,validateReference,generate,apply,resume,fixture,brushAxis});
})();
if(typeof module!=="undefined")module.exports=CadCrown;
