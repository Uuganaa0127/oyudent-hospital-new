"use strict";
// Point-to-surface sample registration in mm. Never scale or mirror the oral scan.
const Registration=(()=>{
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const plus=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
  const minus=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
  const mult=(p,s)=>p.map(v=>v*s);
  const rotate=(m,p)=>[dot(m[0],p),dot(m[1],p),dot(m[2],p)];
  const trans=m=>m[0].map((_,i)=>m.map(row=>row[i]));
  const center=points=>mult(points.reduce(plus,[0,0,0]),1/points.length);
  const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
  const spread=(points,limit)=>points.length<=limit?points:Array.from({length:limit},(_,i)=>points[Math.floor(i*points.length/limit)]);
  // Jacobi eigensolver for 3x3 covariance and 4x4 quaternion matrices.
  function eigen(m) {
    const n=m.length,v=m.map((row,i)=>row.map((_,j)=>+(i===j)));
    for(let k=0;k<60;k++) {
      let a=0,b=1;
      for(let i=0;i<n;i++) for(let j=i+1;j<n;j++) if(Math.abs(m[i][j])>Math.abs(m[a][b])) {a=i;b=j;}
      if(Math.abs(m[a][b])<1e-9) break;
      const t=.5*Math.atan2(2*m[a][b],m[b][b]-m[a][a]),c=Math.cos(t),s=Math.sin(t);
      function turn(row) {
        const p=row[a],q=row[b];row[a]=c*p-s*q;row[b]=s*p+c*q;
      }
      for(const row of m) turn(row);
      for(let i=0;i<n;i++) {
        const p=m[a][i],q=m[b][i];m[a][i]=c*p-s*q;m[b][i]=s*p+c*q;
      }
      for(const row of v) turn(row);
    }
    return trans(v).map((axis,i)=>({axis,value:m[i][i]})).sort((a,b)=>b.value-a.value);
  }
  function covariance(a,b) {
    const m=[[0,0,0],[0,0,0],[0,0,0]];
    for(let i=0;i<a.length;i++) for(let j=0;j<3;j++) for(let k=0;k<3;k++) m[j][k]+=a[i][j]*b[i][k];
    return m;
  }
  function basis(points) {
    const mean=center(points),p=points.map(q=>minus(q,mean));
    const eig=eigen(covariance(p,p));
    if(eig[1].value/points.length<18 || eig[2].value/points.length<.25) throw Error("Scan is too narrow or flat for automatic alignment.");
    const [u,v]=eig.map(e=>e.axis);
    return [u,v,cross(u,v)];
  }
  function rigid(from,to,weights) {
    const total=weights?.reduce((s,w)=>s+w,0);
    const mean=points=>weights?
      mult(points.reduce((s,v,i)=>plus(s,mult(v,weights[i])),[0,0,0]),1/total):center(points);
    const p=mean(from),q=mean(to);
    const [[a,b,c],[d,e,f],[g,h,i]]=covariance(
      from.map((x,j)=>mult(minus(x,p),weights?.[j]??1)),to.map(x=>minus(x,q)));
    const [s,x,y,z]=eigen([[a+e+i,f-h,g-c,b-d],[f-h,a-e-i,b+d,c+g],
      [g-c,b+d,e-a-i,f+h],[b-d,c+g,f+h,i-a-e]])[0].axis;
    const r=[[1-2*(y*y+z*z),2*(x*y-z*s),2*(x*z+y*s)],
      [2*(x*y+z*s),1-2*(x*x+z*z),2*(y*z-x*s)],
      [2*(x*z-y*s),2*(y*z+x*s),1-2*(x*x+y*y)]];
    return {r,t:minus(q,rotate(r,p))};
  }
  function tree(points,axis=0) {
    if(points.length<14) return {points};
    points.sort((a,b)=>a[axis]-b[axis]);
    const m=points.length>>1,next=(axis+1)%3;
    return {axis,split:points[m][axis],left:tree(points.slice(0,m),next),right:tree(points.slice(m),next)};
  }
  function nearest(root,p) {
    let q=null,d=Infinity;
    function visit(node) {
      if(node.points) {
        for(const x of node.points) {
          const dist=(x[0]-p[0])**2+(x[1]-p[1])**2+(x[2]-p[2])**2;
          if(dist<d) {d=dist;q=x;}
        }
      } else {
        const delta=p[node.axis]-node.split;
        visit(delta<0?node.left:node.right);
        if(delta*delta<d) visit(delta<0?node.right:node.left);
      }
    }
    visit(root);return {d,q};
  }
  function unique(points,step) {
    const bins=new Map();
    for(const p of points) {
      const key=p.map(x=>Math.round(x/step)).join(",");
      if(!bins.has(key)) bins.set(key,p);
    }
    return [...bins.values()];
  }
  function crowns(mesh,frame,path,lower) {
    const target=[],{vertices:v,moving}=mesh;
    const near=new Map(),cell=x=>Math.floor(x/8.5);
    for(const a of path) {
      for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++) {
        const bin=(cell(a.x)+i)+","+(cell(a.y)+j);
        if(!near.has(bin)) near.set(bin,[]);
        near.get(bin).push(a);
      }
    }
    for(let i=0;i<moving.length;i++) {
      if(moving[i]!== (lower?1:2)) continue;
      const p=frame.local([v[3*i],v[3*i+1],v[3*i+2]]),z=p[2]*(lower?-1:1);
      if(z<0 || z>6.5) continue;
      const neighbors=near.get(cell(p[0])+","+cell(p[1]));
      if(neighbors?.some(a=>(a.x-p[0])**2+(a.y-p[1])**2<8.5**2)) target.push(p);
    }
    return target;
  }
  // Split only after spatial deduplication. Even on exports ordered by tooth
  // or slice, reserve a reproducible 20% before choosing an orientation.
  function splitCrowns(target) {
    const all=unique(target,.48);
    let seed=1307;
    for(let i=all.length-1;i>0;i--) {
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const j=Math.floor(seed*(i+1)/4294967296);
      [all[i],all[j]]=[all[j],all[i]];
    }
    const n=Math.floor(all.length/5);
    return {dst:all.slice(n),check:spread(all.slice(0,n),4800)};
  }
  // Report distances from unused CBCT crown samples to the nearest oral
  // sample. These one-way residuals include discretization and segmentation
  // errors and cannot establish patient identity or bite accuracy.
  function quality(matches) {
    const samples=matches.map(({p,d})=>({p,d:Math.sqrt(d)}));
    const count=samples.length,keep=Math.floor(.9*count);
    const rms=Math.sqrt(matches.slice(0,keep).reduce((s,p)=>s+p.d,0)/keep);
    const range=samples.map(({p})=>p[0]).sort((a,b)=>a-b);
    const lo=range[Math.floor(.015*count)],hi=range[Math.floor(.985*count)];
    const edges=[(hi+2*lo)/3,(2*hi+lo)/3];
    const bins=[[],[],[]];
    for(const point of samples) {
      const x=point.p[0];
      bins[x<edges[0]?0:x<edges[1]?1:2].push(point);
    }
    function stats(data) {
      const n=data.length;
      const at=q=>data[Math.floor(q*n)];
      return {count:n,coverage:n?data.filter(s=>s.d<=1.5).length/n:0,
        median:at(.5)?.d??Infinity,p90:at(.9)?.d??Infinity,focus:at(.9)};
    }
    const overall=stats(samples),regions=bins.map(stats);
    const issues=[];
    if(overall.coverage<.90 || rms>.8 || overall.median>.60) issues.push("distance");
    for(const r of regions) r.warn=r.count<15 || r.coverage<.80 || r.median>.80;
    if(regions.some(r=>r.warn)) issues.push("region");
    return {...overall,regions,edges,samples,rms,issues};
  }
  function inverse({r,t}) {
    const inv=trans(r);
    return p=>rotate(inv,minus(p,t));
  }
  // Fit CBCT -> oral surface to avoid attracting gum or base points to the crowns.
  // Invert the final proper rotation for the full oral STL and viewer overlay.
  function fit(oral,target,lower,{seed,alternative}={}) {
    const src=unique(oral,.30),{dst,check}=splitCrowns(target);
    if(src.length<350 || dst.length<280) throw Error("Insufficient crown coverage. Check the jaw and bite level.");
    const treeSrc=tree(src.slice()),base=basis(src);
    const dstXY=basis(dst);
    const tangent=dstXY[0].slice();tangent[2]=0;
    if(Math.hypot(...tangent)<.5) throw Error("Check scan orientation and the bite level.");
    const x=mult(tangent,1/Math.hypot(...tangent)),axes=[x,[-x[1],x[0],0],[0,0,1]];
    const rough=spread(dst,520),fine=spread(dst,2850);
    const range=(pts,ax)=>{
      const a=pts.map(p=>dot(p,ax)).sort((a,b)=>a-b);
      return [a[Math.floor(.015*a.length)],a[Math.floor(.985*a.length)]];
    };
    const spans=axes.map(a=>range(dst,a));
    if(spans[0][1]-spans[0][0]<30 || spans[1][1]-spans[1][0]<13) throw Error("Automatic alignment requires broad arch coverage.");
    function matches(pose,points) {
      return points.map(p=>({...nearest(treeSrc,plus(rotate(pose.r,p),pose.t)),p})).sort((a,b)=>a.d-b.d);
    }
    function refine(pose,points,count,robust=false) {
      for(let i=0;i<count;i++) {
        const pairs=matches(pose,points).slice(0,Math.floor(points.length*(robust ? .97 : .82)));
        // After coarse attraction, continuously reduce the influence of distant
        // points. Use a scale floor for noiseless or sparsely sampled surfaces.
        const cutoff=Math.max(.95**2,9*pairs[Math.floor(pairs.length/2)].d);
        const weights=robust?pairs.map(({d})=>Math.max(0,1-d/cutoff)**2):null;
        const next=rigid(pairs.map(p=>p.p),pairs.map(p=>p.q),weights);
        const shift=Math.hypot(...minus(next.t,pose.t));
        const turn=Math.max(...next.r.map((row,j)=>Math.hypot(...minus(row,pose.r[j]))));
        pose=next;
        if(shift<.0005 && turn<.00001) break;
      }
      const all=matches(pose,points);
      const score=all.reduce((a,v)=>a+Math.min(v.d,9),0)/all.length;
      return {...pose,score};
    }
    const seeds=[];
    if(seed) {
      // Previous three-point rigid fit from local CBCT mm to the oral scan.
      seeds.push(refine(seed,fine,15));
    } else for(const u of [1,-1]) for(const v of [1,-1]) {
      const oriented=[mult(base[0],u),mult(base[1],v),mult(base[2],u*v)];
      const r=trans(trans(axes).map(a=>rotate(trans(oriented),a)));
      const spansSrc=oriented.map(a=>range(src,a));
      const shift=spans.map(([a,b],i)=>{
        const [c,d]=spansSrc[i];
        if(i===2) return lower?d-b:c-a;
        return (c+d-a-b)/2;
      });
      // The bite level can clip a few extreme cusps. Try two occlusal
      // starting depths, keeping one candidate per distinct orientation.
      const trials=[0,lower?1:-1].map(dz=>{
        const t=rotate(trans(oriented),plus(shift,[0,0,dz]));
        return refine({r,t},rough,15);
      });
      seeds.push(trials.sort((a,b)=>a.score-b.score)[0]);
    }
    seeds.sort((a,b)=>a.score-b.score);
    const coarse=refine(seeds[0],fine,24);
    const best=refine(coarse,spread(dst,4500),21,true);
    const report=quality(matches(best,check));
    const transform=inverse(best);
    if(!seed && seeds[1].score<=seeds[0].score*1.12+.002) report.issues.push("orientation");
    if(seed) {
      const start=inverse(seed);
      if(spread(src,120).some(p=>Math.hypot(...minus(start(p),transform(p)))>3))
        report.issues.push("drift");
    }
    // A scan of the opposite arch can also achieve a superficially good
    // residual. Never swap it automatically. Compare training scores only.
    if(alternative?.length>=350 && !report.issues.length) {
      let other;
      try { other=fit(oral,alternative,!lower); }
      catch { /* A partial opposing jaw may have no usable crown surface. */ }
      if(other && other.score<=best.score*1.1+.002) report.issues.push("arch");
    }
    return {transform,pose:best,score:best.score,...report,weak:report.issues.length>0};
  }
  // Keep the viewer responsive during ICP. A local file or embedded WebKit
  // installation may disallow worker scripts, so retain the same CPU path.
  async function propose(job,signal) {
    if(signal.aborted) return null;
    if(typeof Worker==="undefined" || location.protocol==="file:") return fit(...job);
    return new Promise((resolve,reject)=>{
      let worker,timer;
      const finish=()=>{
        clearTimeout(timer);
        signal.removeEventListener("abort",cancel);
        worker?.terminate();
      };
      const cancel=()=>{finish();resolve(null);};
      const local=()=>{
        finish();
        try { resolve(signal.aborted?null:fit(...job)); } catch(error) {reject(error);}
      };
      try {
        worker=new Worker("registration.js");
        signal.addEventListener("abort",cancel,{once:true});
        timer=setTimeout(()=>{finish();reject(Error("Alignment timed out. Try fewer samples."));},60000);
        worker.onerror=local;
        worker.onmessage=({data})=>{
          finish();
          if(data.error) return reject(Error(data.error));
          resolve({...data,transform:inverse(data.pose)});
        };
        worker.postMessage(job);
      } catch {local();}
    });
  }
  return {fit,crowns,rigid,propose};
})();
if(typeof WorkerGlobalScope!=="undefined" && self instanceof WorkerGlobalScope) {
  self.onmessage=({data})=>{
    try {
      const {transform,...report}=Registration.fit(...data);
      self.postMessage(report);
    } catch(error) {self.postMessage({error:error.message});}
  };
}
if(typeof module!=="undefined") module.exports=Registration;
