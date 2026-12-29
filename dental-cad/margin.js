"use strict";
// A top-down, single-valued view cannot observe undercuts or subgingival edges.
// A candidate must be supported by the actual oral surface on every ray.
const MarginLab=(()=>{
  const classifier=typeof module==="undefined"?MarginModel:require("./margin-model");
  const renderer=typeof module==="undefined"?Surface:require("./surface");
  const N=96,turn=Math.PI*2,step=.1;
  const index=i=>(i+N)%N;
  const dir=i=>[Math.cos(turn*i/N),Math.sin(turn*i/N)];
  const polar=(i,r,z)=>[...dir(i).map(v=>v*r),z];
  const adjacent=(faces,i,j,n)=>{
    for(let k=0;k<n;k++){
      const u=(k+1)%n;
      faces.push(i+k,i+u,j+k,i+u,j+u,j+k);
    }
  };
  function fixture(){
    const v=[0,0,classifier.demoHeight(0,0)],f=[];
    for(let j=1;j<=120;j++){
      const r=j*.06,start=v.length/3;
      for(let i=0;i<2*N;i++){
        const a=i*Math.PI/N;
        v.push(r*Math.cos(a),r*Math.sin(a),classifier.demoHeight(r,a));
        if(j===1)f.push(0,i+1,(i+1)%(2*N)+1);
      }
      if(j>1)adjacent(f,start,start-2*N,2*N);
    }
    return renderer.fromTriangles(v,f,[205,191,158]);
  }
  function surface(scan,convert=p=>p){
    if(!scan?.mesh || scan.reduced)throw Error("Select an unreduced STL with at most 150,000 triangles.");
    const input=scan.mesh.vertices,v=new Float32Array(input.length);
    const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
    for(let i=0;i<v.length;i+=3){
      const p=convert([input[i],input[i+1],input[i+2]]);
      v.set(p,i);
      for(let k=0;k<3;k++){
        lo[k]=Math.min(lo[k],p[k]);hi[k]=Math.max(hi[k],p[k]);
      }
    }
    const size=Math.max(hi[0]-lo[0],hi[1]-lo[1]);
    if(!Number.isFinite(size)||size<4||size>160)throw Error("Use an oral scan in millimetres, viewed from the biting surface.");
    return {mesh:renderer.fromTriangles(v,scan.mesh.triangles,[205,191,158]),
      center:lo.map((x,i)=>(hi[i]+x)/2),span:size*1.1};
  }
  // Rasterize only the chosen 16 mm window at 0.025 mm pitch. Multiple
  // triangle hits retain the nearest occlusal surface, never the back wall.
  function sample(mesh,center){
    const n=641,mid=320,pitch=40,depth=new Float32Array(n*n).fill(-Infinity);
    const proj=([x,y,z])=>[mid+(x-center[0])*pitch,mid+(y-center[1])*pitch,z];
    const {vertices:v,triangles:t}=mesh;
    const screen=new Float32Array(v.length);
    for(let i=0;i<v.length;i+=3)screen.set(proj(v.subarray(i,i+3)),i);
    for(let i=0;i<t.length;i+=3){
      const a=t[i]*3,b=t[i+1]*3,c=t[i+2]*3;
      const x=screen[a],y=screen[a+1],x1=screen[b],y1=screen[b+1],x2=screen[c],y2=screen[c+1];
      const minX=Math.max(0,Math.ceil(Math.min(x,x1,x2))),maxX=Math.min(n-1,Math.floor(Math.max(x,x1,x2)));
      const minY=Math.max(0,Math.ceil(Math.min(y,y1,y2))),maxY=Math.min(n-1,Math.floor(Math.max(y,y1,y2)));
      if(minX>maxX || minY>maxY)continue;
      const det=(x1-x)*(y2-y)-(y1-y)*(x2-x);
      if(Math.abs(det)<1e-8)continue;
      for(let j=minY;j<=maxY;j++)for(let k=minX;k<=maxX;k++){
        const u=((k-x)*(y2-y)-(j-y)*(x2-x))/det,w=((j-y)*(x1-x)-(k-x)*(y1-y))/det;
        if(u< -1e-5 || w< -1e-5 || u+w>1.00001)continue;
        const z=(1-u-w)*v[a+2]+u*v[b+2]+w*v[c+2];
        depth[j*n+k]=Math.max(depth[j*n+k],z);
      }
    }
    return Array.from({length:N},(_,i)=>{
      const [dx,dy]=dir(i);
      return Array.from({length:81},(_,j)=>{
        const z=depth[Math.round(mid+j*step*dy*pitch)*n+Math.round(mid+j*step*dx*pitch)];
        return Number.isFinite(z)?z:null;
      });
    });
  }
  function validate(profiles,indices){
    const ring=[];
    for(let i=0;i<N;i++){
      const j=indices[i],z=profiles[i][j];
      if(!Number.isFinite(z) || !Number.isInteger(j) || j<14 || j>72)
        throw Error("Missing oral surface. Choose a complete, visible shoulder.");
      if(Math.abs(j-indices[index(i-1)])>5 || Math.abs(z-profiles[index(i-1)][indices[index(i-1)]])>.65)
        throw Error("Discontinuous margin. Check the centre, orientation and scan coverage.");
      ring.push(polar(i,j*step,z));
    }
    return ring;
  }
  function detect(profiles){
    if(profiles.some(h=>!Number.isFinite(h[0])))throw Error("Pick the centre of a visible preparation.");
    const scores=profiles.map(h=>classifier.scores(h,step));
    // Optimise a closed trace, with bounded radial and vertical steps. Try
    // several possible starting peaks rather than forcing a seam at angle 0.
    const peaks=scores.map(row=>Math.max(...row));
    const first=peaks.indexOf(Math.max(...peaks));
    const starts=scores[first].map((v,i)=>({v,i})).filter(x=>x.v>=.5&&x.i>=14&&x.i<=72)
      .sort((a,b)=>b.v-a.v).slice(0,4);
    let best=Infinity,indices;
    for(const start of starts){
      let last=new Float64Array(81).fill(Infinity);
      last[start.i]=0;
      const prev=[];
      for(let k=1;k<=N;k++){
        const i=index(first+k),row=new Float64Array(81).fill(Infinity),back=new Int16Array(81);
        for(let j=14;j<=72;j++){
          const score=scores[i][j];
          if(score<.05 || (k===N && j!==start.i))continue;
          const cost=-Math.log(score);
          for(let l=j-5;l<=j+5;l++){
            if(!Number.isFinite(last[l]))continue;
            const dz=Math.abs(profiles[i][j]-profiles[index(i-1)][l]);
            if(dz>.65)continue;
            const value=last[l]+cost+.14*(j-l)**2+3*dz*dz;
            if(value<row[j]){row[j]=value;back[j]=l;}
          }
        }
        last=row;prev.push(back);
      }
      if(last[start.i]<best){
        best=last[start.i];indices=Array(N);
        let j=start.i;
        for(let k=N-1;k>=0;k--){j=prev[k][j];indices[index(first+k)]=j;}
      }
    }
    const error="No continuous shoulder found. Pick the prepared tooth centre, check the Z direction or try a clearer scan.";
    if(!indices || indices.filter((j,i)=>scores[i][j]>=.5).length<N*.85)throw Error(error);
    const ring=validate(profiles,indices);
    if(ring.filter((p,i)=>profiles[i][0]-p[2]>1.2).length<N*.85)throw Error(error);
    return {indices,scores,ring};
  }
  function edit(profiles,indices,i,radius){
    const delta=Math.round(radius/step)-indices[i];
    const next=indices.map((j,k)=>{
      const d=Math.min(Math.abs(i-k),N-Math.abs(i-k));
      return j+Math.round(delta*Math.max(0,1-d/6));
    });
    return {indices:next,ring:validate(profiles,next)};
  }
  // Build a closed crown around a single shared cervical loop. Both surfaces
  // approach that loop from opposite sides. No duplicate seam or flat plug.
  const mix=(a,b,t)=>a+(b-a)*t;
  const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
  const blend=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
  function smooth(values,n=4){
    return values.map((_,i)=>{
      let sum=0;
      for(let j=-n;j<=n;j++)sum+=values[index(i+j)]*(n+1-Math.abs(j));
      return sum/(n+1)**2;
    });
  }
  function profile(h,j){
    const low=Math.floor(j),high=Math.ceil(j);
    if(!Number.isFinite(h[low])||!Number.isFinite(h[high]))
      throw Error("Incomplete scan inside the selected tooth.");
    return mix(h[low],h[high],j-low);
  }
  function shell(rim,radii,outer,inner){
    const v=rim.flat(),f=[],bands=48;
    function loop(previous,at,inside=false){
      const next=v.length/3;
      for(let i=0;i<N;i++)v.push(...at(i));
      if(inside)adjacent(f,next,previous,N);
      else adjacent(f,previous,next,N);
      return next;
    }
    function close(last,z,inside=false){
      const center=v.length/3;
      v.push(0,0,z);
      for(let i=0;i<N;i++){
        const a=last+i,b=last+index(i+1);
        if(inside)f.push(b,a,center);
        else f.push(a,b,center);
      }
    }
    const neck=rim.map(p=>Math.hypot(p[0],p[1]));
    let last=0;
    for(let j=1;j<bands;j++){
      const r=1-j/bands;
      last=loop(last,i=>polar(i,r*neck[i],inner(i,r)),true);
    }
    close(last,inner(0,0),true);
    const shoulder=radii.map((_,i)=>outer(i,1));
    last=0;
    for(let j=1;j<=24;j++){
      const t=j/24;
      last=loop(last,i=>{
        const radius=mix(neck[i],radii[i],1-(1-t)**2)+
          .065*radii[i]*Math.sin(Math.PI*t)*(.58+.72*t);
        return polar(i,radius,mix(rim[i][2],shoulder[i],t));
      });
    }
    for(let j=1;j<bands;j++){
      const r=1-j/bands;
      last=loop(last,i=>polar(i,r*radii[i],outer(i,r)));
    }
    close(last,outer(0,0));
    if(!v.every(Number.isFinite))throw Error("Incomplete crown surface.");
    return renderer.fromTriangles(v,f,[242,232,204]);
  }
  const families=["incisor","canine","premolar","molar","five"];
  function anatomy(radii,kind,angle){
    if(!families.includes(kind)||!Number.isFinite(angle))throw Error("Select a crown anatomy.");
    // Local mesiodistal and facial axes follow the arch. Blend a rounded
    // family contour with each observed silhouette, keeping its asymmetry.
    const theta=radii.map((_,i)=>turn*i/N-angle);
    const u=theta.map(Math.cos),v=theta.map(Math.sin);
    const [w,h]=[u,v].map(a=>Math.max(...radii.map((r,i)=>Math.abs(r*a[i]))));
    const power={incisor:3.45,canine:2.35,premolar:2.38,molar:2.95,five:2.85}[kind];
    const target=radii.map((_,i)=>{
      const unit=(Math.abs(u[i]/w)**power+Math.abs(v[i]/h)**power)**(-1/power);
      return unit*(1+(kind==="incisor"?.11:kind==="canine"?.065:.035)*v[i]);
    });
    return {target,uv:(i,r)=>[r*target[i]*u[i]/w,r*target[i]*v[i]/h]};
  }

  // Continuous cusp, groove, marginal ridge and incisal profiles. The
  // profile supplies missing contour, while measured surfaces retain their
  // individual ridges. Local x spans the arch and y points to the cheek.
  function relief(kind,x,y){
    const g=(a,s)=>Math.exp(-(a*a)/(s*s));
    const hill=(u,v,w,h)=>g(x-u,w)*g(y-v,h);
    if(kind==="incisor"){
      const edge=.32-.14*x*x;
      return .66*g(y-edge,.25)*(1-.14*x*x+.04*Math.cos(8*x))
        -.88*(y-edge)**2-.3*hill(0,-.21,.57,.37)+.32*hill(0,-.73,.52,.24);
    }
    if(kind==="canine")
      return 1.42*hill(-.06,.28,.49,.56)+.42*hill(0,-.42,.21,.48)
        -.24*y*y-.13*hill(-.39,-.34,.21,.41)-.17*hill(.38,-.34,.22,.38);
    const groove=y-.05*Math.sin(5*x)-.025;
    const rim=.34*(g(x+.79,.16)+g(x-.79,.16))*g(y,.58);
    if(kind==="premolar")
      return 1.05*hill(-.05,.49,.46,.36)+.8*hill(.04,-.51,.48,.36)+rim
        -.14*g(groove,.072)*g(x,.65)-.1*(hill(-.42,0,.14,.12)+hill(.42,0,.12,.1));
    const five=kind==="five";
    const lingual=.98*hill(-.39,-.44,.35,.37)+.76*hill(.4,-.41,.36,.33);
    const buccal=five?
      .93*hill(-.52,.41,.32,.37)+.81*hill(.04,.52,.28,.32)+.65*hill(.56,.38,.28,.33):
      .92*hill(-.43,.43,.36,.34)+.78*hill(.41,.46,.36,.35);
    const transverse=mix(g(x+.07*Math.sin(6*y),.078),g(x+.22,.065)+g(x-.33,.065),
      five?blend((y+.1)/.2):0);
    return lingual+buccal+rim-.26*g(groove,.08)*g(x,.73)-.22*transverse*g(y,.65)
      -.16*hill(-.04,-.02,.155,.15)+.14*hill(.25,-.18,.25,.19);
  }
  const falloff=r=>Math.sqrt(1-r**8)-1;
  function correction(pred,x,y){
    if(!pred)return 0;
    const {width,height,offset}=pred;
    const u=12+x*25/width,v=12+y*25/height;
    let delta=0,support=0;
    for(let j=Math.floor(v)-1;j<=Math.ceil(v)+1;j++)for(let i=Math.floor(u)-1;i<=Math.ceil(u)+1;i++){
      if(i<0||j<0||i>=25||j>=25||!Number.isFinite(offset[j*25+i]))continue;
      const kernel=t=>Math.max(0,1-Math.abs(t)/2);
      const w=kernel(u-i)*kernel(v-j);
      delta+=offset[j*25+i]*w;support+=w;
    }
    return delta/Math.max(2,support);
  }
  function predict(mesh,center,ring,weights,copy=false){
    const [width,height]=[0,1].map(k=>2*Math.max(...ring.map(p=>Math.abs(p[k]))));
    const input=CrownGeometry.prepareMesh(mesh,{cx:center[0],cy:center[1],width,height},"crown");
    const {top,bottom}=CrownML.predict(weights,input);
    // A coarse learned residual controls contour, while high-frequency
    // grooves and cusp positions stay within the tooth's own local frame.
    const offset=top.map((z,i)=>{
      const lift=z-input.prep[i],depth=z-bottom[i];
      if(!Number.isFinite(lift+depth)||depth<=0)return NaN;
      return (copy?.44:.74)*Math.tanh((.72*lift+.28*depth-(copy?.35:1))/1.5);
    });
    const supported=offset.filter(Number.isFinite).length;
    if(supported<24)throw Error("Insufficient model support for this tooth.");
    return {offset,supported,width,height};
  }
  function validateContour(scale,detail){
    if(!Number.isFinite(scale+detail)||scale<.95||scale>1.15||detail<.5||detail>1.5)
      throw Error("Check the crown width and cusp relief.");
  }
  function crown(ring,profiles,extra,{kind="molar",angle=0,model=null,scale=1,detail=1}={}){
    validateContour(scale,detail);
    const radii=ring.map(([x,y])=>Math.hypot(x,y));
    const indices=radii.map(r=>Math.round(r/step));
    const peaks=profiles.map((h,i)=>Math.max(...h.slice(0,Math.floor(.75*indices[i])+1).filter(Number.isFinite)));
    const top=Math.max(...peaks)+extra;
    if(!Number.isFinite(top)||extra<.5||extra>2.5||ring.some(p=>top-.45<=p[2]))
      throw Error("Review the preparation height.");
    const filtered=smooth(radii),{target,uv}=anatomy(filtered,kind,angle);
    const body=filtered.map((r,i)=>Math.max(radii[i]+.12,mix(r,target[i],.48)*1.08*scale));
    const center=relief(kind,0,0);
    const outer=(i,r)=>{
      const [u,v]=uv(i,r),[x,y]=polar(i,r*body[i],0);
      const design=top+detail*(relief(kind,u,v)-center)+.91*falloff(r)+correction(model,x,y);
      const j=r*body[i]/step;
      // Keep the relief cavity on the measured preparation side. Avoid
      // incorporating any neighboring surfaces beyond the traced ring.
      const under=profile(profiles[i],Math.min(j,indices[i]));
      return Math.max(design,under+.27,ring[i][2]+.45);
    };
    // Inward radial rows follow the scan itself. Relief fades to exactly
    // zero at the manually editable finish line. It is not a verified fit.
    const inner=(i,r)=>profile(profiles[i],r*indices[i])+.065*blend((1-r)*8);
    return shell(ring,body,outer,inner);
  }
  // This path is exclusively for the installed teaching pair. Its AI tooth
  // correspondences identify the visible anatomy, never a preparation margin.
  function copySites(scan,mesh,upper){
    const votes=scan?.crownVotes,v=mesh?.vertices;
    if(!scan?.educational||!votes?.length||v?.length!==3*votes.length)
      throw Error("Missing DenCT tooth correspondences.");
    const groups=new Map();
    for(let i=0;i<votes.length;i++){
      const id=votes[i];
      if(id<11||id>42||(id<=26)!==upper)continue;
      if(!groups.has(id))groups.set(id,[]);
      groups.get(id).push([v[i*3],v[i*3+1],v[i*3+2]]);
    }
    const quantile=(a,f)=>a.sort((x,y)=>x-y)[Math.floor(a.length*f)];
    const sites=[];
    for(const [id,group] of groups){
      if(group.length<100)continue;
      const peak=quantile(group.map(p=>p[2]),.97);
      const cap=group.filter(p=>p[2]>=peak-3);
      if(cap.length<65)continue;
      const center=[0,1].map(i=>cap.reduce((v,p)=>v+p[i],0)/cap.length);
      // A segment may have sparse holes in one direction. Require angular
      // coverage before interpolating a contour around the visible cap.
      const xy=cap.map(p=>[p[0]-center[0],p[1]-center[1]]);
      const lengths=Array.from({length:N},(_,i)=>{
        const [u,v]=dir(i),along=[];
        for(const [x,y] of xy){
          const d=x*u+y*v;
          if(d>0 && Math.abs(x*v-y*u)<.34*d)along.push(d);
        }
        return quantile(along,.91);
      });
      if(lengths.some(r=>!(r>=1.1&&r<=8)))continue;
      const indices=lengths.map((_,i)=>{
        let sum=0;
        for(let j=-4;j<=4;j++)sum+=lengths[index(i+j)]*(5-Math.abs(j));
        return Math.round(Math.min(7.2,.95*sum/25)/step);
      });
      const fdi=ToothAI.fdi(id-10);
      sites.push({fdi,center,indices,peak,rank:Math.min(...indices)+Math.min(8,group.length/100)});
    }
    // Tangent from neighbouring estimated tooth centres, with FDI ordering
    // independent of scan rotation. It distinguishes incisors from posterior
    // teeth and orients relief along the actual dental arch.
    const position=fdi=>(fdi<20||fdi>=40?-1:1)*(fdi%10);
    const ordered=sites.slice().sort((a,b)=>position(a.fdi)-position(b.fdi));
    ordered.forEach((s,i)=>{
      const a=ordered[Math.max(0,i-1)].center,b=ordered[Math.min(i+1,ordered.length-1)].center;
      const unit=s.fdi%10;
      s.angle=Math.atan2(b[1]-a[1],b[0]-a[0])+(upper?0:Math.PI);
      s.kind=unit<=2?"incisor":unit===3?"canine":unit<=5?"premolar":!upper&&unit===6?"five":"molar";
    });
    return sites.sort((a,b)=>b.rank-a.rank||a.fdi-b.fdi);
  }

  function anatomicalCopy(mesh,site,weights){
    const {center,peak,kind,angle}=site;
    const rays=sample(mesh,center);
    const indices=site.indices.map((r,i)=>{
      let stop=0;
      while(stop<=r&&Number.isFinite(rays[i][stop])&&rays[i][stop]>=peak-4.5)stop++;
      if(stop<=9)throw Error("Insufficient visible anatomy for this tooth.");
      return stop-1;
    });
    for(let pass=0;pass<4;pass++){
      const prev=indices.slice();
      for(let i=0;i<N;i++)indices[i]=Math.min(prev[i],prev[index(i-1)]+4,prev[index(i+1)]+4);
    }
    const outline=indices.map((j,i)=>polar(i,j*step,rays[i][j]));
    const predicted=predict(mesh,center,outline,weights,true);
    const measured=smooth(indices.map(j=>j*step));
    const {target,uv}=anatomy(measured,kind,angle);
    const body=measured.map((r,i)=>mix(r,target[i],.46));
    // No prepared margin exists on the teaching teeth. Extrapolate a
    // scalloped cervical edge and mark the cavity as an illustrative relief.
    const anterior=kind==="incisor"||kind==="canine";
    const height=clamp(.5*Math.max(predicted.width,predicted.height)+(anterior?4:1.3),
      anterior?6.4:5.5,anterior?8.2:7.1);
    const ring=body.map((r,i)=>{
      const [u,v]=uv(i,1);
      return polar(i,r*(.78-.055*u*u+.035*v*v),peak-height+.68*u*u-.14*v);
    });
    return {ring,outline,indices,rays,body,uv,measured,angle,peak,kind,...predicted,copy:true};
  }
  function copyMesh(copy,extra,{kind=copy.kind,angle=0,scale=1,detail=1}={}){
    validateContour(scale,detail);
    if(!Number.isFinite(extra)||extra<.5||extra>2.5)throw Error("Check the added crown height.");
    const {indices,rays,peak,ring,measured}=copy;
    // Rebuild the exterior against the original tooth axes on each edit.
    // The measured contacts, inferred rim and inner cavity stay fixed.
    const {target,uv}=anatomy(measured,kind,copy.angle+angle);
    const body=measured.map((r,i)=>Math.max(Math.hypot(ring[i][0],ring[i][1])+.08,
      mix(r,target[i],.46)*scale));
    const anterior=kind==="incisor"||kind==="canine";
    const base=relief(kind,0,0);
    const outer=(i,r)=>{
      const [u,v]=uv(i,r),[x,y]=polar(i,r*body[i],0);
      // Preserve the sampled biting surface. Smooth neighbouring radial
      // profiles only toward the silhouette, where the scan is least stable.
      const at=k=>profile(rays[k],r*indices[k]);
      const measured=mix(at(i),.5*(at(index(i-1))+at(index(i+1))),.42*r*r);
      const crown=peak+(anterior?-1.05:-.65)+base+detail*(relief(kind,u,v)-base);
      const center=blend(r/.22);
      const anatomyWeight=(anterior?.33:.39)+.32*blend((r-.68)/.32);
      const filtered=mix(rays[0][0],measured,center);
      // The ridge blends into the measured bite instead of forming a
      // central dome. Round the cheek wall before turning onto the cap.
      const z=mix(filtered,crown,anatomyWeight);
      const shaped=z+extra+correction(copy,x,y)+(anterior?1.45:1.32)*falloff(r);
      return Math.max(peak-3.05,shaped);
    };
    const inner=(i,r)=>mix(peak-3.55,ring[i][2],r**9);
    return shell(ring,body,outer,inner);
  }
  return {fixture,surface,sample,detect,edit,crown,N,step,copySites,anatomicalCopy,copyMesh,predict};
})();
if(typeof module!=="undefined")module.exports=MarginLab;

// This workspace never writes a case or changes the scan used by Auto splint.
