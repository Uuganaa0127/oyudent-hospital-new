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
if(typeof document!=="undefined")(()=>{
  const lab=MarginLab,dlg=document.createElement("dialog");
  const params=new URLSearchParams(location.search);
  const mn=params.get("lang")==="mn",t=(en,mo)=>mn?mo:en;
  const linked=()=>location.hash==="#case"||location.hash==="#camera";
  const paired=()=>!linked()&&typeof PairedCase!=="undefined"&&PairedCase.installed(volume,arches);
  dlg.id="marginStudio";
  dlg.setAttribute("aria-labelledby","marginTitle");
  dlg.innerHTML=`
    <div class="panelhead">
      <div><h2 id="marginTitle">${t("AI Crown","AI бүрээс")} <span>· ${t("Research","Судалгаа")}</span></h2>
      <p class="hint" id="marginGuide"></p></div>
      <button id="marginClose">${t("Close","Хаах")}</button>
    </div>
    <div class="actions marginTools">
      <button id="marginExample">${t("Demo preparation","Зорсон шүдний жишээ")}</button>
      <label class="import">${t("Open preparation STL","Зорсон шүдний STL нээх")}<input id="marginFile" type="file" accept=".stl"></label>
      <button id="marginUpper">${t("Use upper","Дээд эрүү")}</button><button id="marginLower">${t("Use lower","Доод эрүү")}</button>
      <button id="marginFlip">${t("Flip Z","Z тэнхлэгийг эргүүлэх")}</button>
      <div class="actions" id="marginCopyTools" hidden>
        <select id="marginTooth" aria-label="${t("Estimated FDI tooth","Шүдний FDI дугаар")}"></select>
        <button id="marginCopy">${t("AI anatomical copy","AI анатомийн хуулбар")}</button>
        <button id="marginZoom"></button>
      </div>
      <output id="marginSource"></output>
    </div>
    <div class="actions marginTools" id="marginAnatomy">
      <label>${t("Anatomy","Анатоми")} <select id="marginForm">
        <option value="molar">${t("Molar · four cusps","Их араа · 4 төвгөр")}</option>
        <option value="five">${t("Molar · five cusps","Их араа · 5 төвгөр")}</option>
        <option value="premolar">${t("Premolar","Бага араа")}</option>
        <option value="canine">${t("Canine","Соёо")}</option>
        <option value="incisor">${t("Incisor","Үүдэн шүд")}</option>
      </select></label>
      <label for="marginAngle">${t("Orientation","Чиглэл")}</label>
      <input id="marginAngle" type="range" min="-180" max="180" value="0" step="5">
      <output id="marginDegrees"></output>
      <label for="marginWidth">${t("Width","Өргөн")}</label>
      <input id="marginWidth" type="range" min="95" max="115" value="100" step="1">
      <output id="marginWidthValue"></output>
      <label for="marginRelief">${t("Cusp relief","Төвгөрийн өндөр")}</label>
      <input id="marginRelief" type="range" min="50" max="150" value="100" step="5">
      <output id="marginReliefValue"></output>
      <button id="marginUndo">${t("Undo edit","Засварыг буцаах")}</button>
      <button id="marginRestore">${t("Reset edits","Анхны загвар")}</button>
    </div>
    <div class="marginViews">
      <div>
        <div class="panelhead"><h3 id="marginScanTitle"></h3>
          <button id="marginPick">${t("Pick centre","Төвийг сонгох")}</button>
          <button id="marginRetry">${t("Retrace","Дахин зурах")}</button></div>
        <canvas id="marginScan" aria-label="Top view of prepared tooth and proposed margin"></canvas>
        <p id="marginScanHelp" class="hint"></p>
      </div>
      <div>
        <div class="panelhead"><h3>02　${t("AI crown design","AI бүрээсний загвар")}</h3>
          <button id="marginLeft" aria-label="${t("Rotate left","Зүүн тийш эргүүлэх")}">↶</button>
          <button id="marginRight" aria-label="${t("Rotate right","Баруун тийш эргүүлэх")}">↷</button>
          <button id="marginTop">${t("Top","Дээрээс")}</button>
          <button id="marginInside">${t("Inside","Дотор тал")}</button>
          <button id="marginReset">${t("Reset view","Анхны харагдац")}</button></div>
        <canvas id="marginPreview" tabindex="0" aria-label="${t("Crown. Drag or use arrow keys to rotate. Use + and − to zoom.","Бүрээс. Чирж эсвэл сумтай товчоор эргүүлнэ. + болон − товчоор хэмжээг өөрчилнө.")}"></canvas>
        <div class="actions"><label for="marginHeight">${t("Added height","Нэмэх өндөр")}</label>
          <input type="range" id="marginHeight" min="0.5" max="2.5" value="1.0" step="0.1">
          <output id="marginAmount"></output><span class="hint">${t("Drag to rotate · Scroll to zoom","Чирж эргүүлнэ · Гүйлгэж томруулна")}</span>
          <button id="marginOut" aria-label="${t("Zoom out","Жижигрүүлэх")}">−</button>
          <button id="marginIn" aria-label="${t("Zoom in","Томруулах")}">+</button></div>
      </div>
    </div>
    <div class="panelhead marginTools"><output id="marginReport" role="status"></output>
      <label id="marginCheck"><input type="checkbox" id="marginReviewed"> ${t("I reviewed this line","Заагийн шугамыг шалгасан")}</label>
      <button id="marginGenerate">${t("Generate AI crown","AI бүрээс үүсгэх")}</button>
      <button id="marginExport" class="import" disabled>${t("Export STL · research only","STL хадгалах · зөвхөн судалгаанд")}</button>
    </div>
    <details id="marginLab">
      <summary>${t("Crown model","Бүрээсний загвар")} · <span id="marginModelInfo"></span></summary>
      <div class="actions marginTools">
        <label class="import">${t("Choose .oycrown","Файл сонгох")}<input id="marginWeights" type="file" accept=".oycrown"></label>
        <input type="password" id="marginPass" autocomplete="off" maxlength="256" aria-label="${t("Model passphrase","Загварын нууц үг")}" placeholder="${t("Passphrase","Нууц үг")}">
        <button id="marginUnlock">${t("Unlock model","Загвар нээх")}</button>
        <button id="marginLock" hidden>${t("Lock model","Загвар түгжих")}</button>
        <output id="marginModelStatus" role="status"></output>
      </div>
    </details>
    <p class="hint">${t("STL in mm · Up to 150,000 triangles · View along the preparation axis. Aligned arch buttons use the current oral scans.","STL файл мм-ээр · 150,000 хүртэл гурвалжин · Зорсон шүдний тэнхлэгийн дагуу харна. Эрүүг сонгоход одоогийн амны сканыг ашиглана.")}</p>
    <p class="caution" id="marginNotice"></p>`;
  document.body.append(dlg);
  const el=name=>document.getElementById("margin"+name);
  const left=el("Scan"),right=el("Preview");
  let data,source,origin,profiles,proposal,model,history=[],drag,rotation,token=0,backdrop,view;
  const initialPitch=-.65;
  let yaw=.5,pitch=initialPitch,zoom=1,framePending=false;
  const fields=["Form","Angle","Height","Width","Relief"];
  const viewTools=["Reset","Left","Right","Top","Inside","In","Out"];
  let generated=0,originalLine,lastEdit,sliding,preparedPrediction;
  const defaults=kind=>({Form:kind,Angle:"0",Height:"1",Width:"100",Relief:"100"});
  function values(){
    return Object.fromEntries(fields.map(key=>[key,el(key).value]));
  }
  function restoreValues(settings){
    for(const key of fields)el(key).value=settings[key];
  }
  function remember(){
    if(!lastEdit)return;
    history.push(lastEdit);
    if(history.length>40)history.shift();
  }
  function status(msg,bad=false){
    el("Report").textContent=msg;
    el("Report").classList.toggle("marginWarning",bad);
  }
  let fullArch=true,activeModel=null,unlockRevision=0;
  function clearModel(){
    activeModel=null;unlockRevision++;
    preparedPrediction=null;
    el("Pass").value=el("Weights").value="";
    el("ModelStatus").textContent="";
    el("Lab").open=false;
  }
  function controls(){
    const copy=!!proposal?.copy;
    el("Degrees").textContent=el("Angle").value+"°";
    el("WidthValue").textContent=el("Width").value+"%";
    el("ReliefValue").textContent=el("Relief").value+"%";
    el("Export").disabled=!proposal||!model||!origin||!source;
    el("Lab").hidden=!!source?.demo;
    el("Lock").hidden=!activeModel;
    el("Unlock").disabled=el("Weights").disabled=el("Pass").disabled=!!activeModel;
    el("ModelInfo").textContent=activeModel?
      activeModel.weights.count+t(" training cases · this dialog only"," сургалтын ажил · энэ цонхонд"):
      copy?t("Synthetic teaching model","Сургалтын жишиг загвар"):t("Optional lab model","Лабораторийн загвар сонгож болно");
    el("CopyTools").hidden=!source?.sites?.length;
    el("Zoom").hidden=!copy;
    el("Zoom").textContent=fullArch?t("Focus tooth","Шүдийг томруулах"):t("Whole arch","Бүх эрүү");
    el("Copy").hidden=copy;
    el("Check").hidden=copy;
    el("Flip").hidden=copy;
    el("Retry").hidden=copy;
    el("Example").hidden=linked()||paired();
    el("Guide").textContent=copy?
      t("DenCT anatomical copy from the CBCT tooth labels and the current oral scan. FDI positions are estimates.",
        "DenCT кейсийн CBCT ангилал, амны сканд тулгуурласан анатомийн хуулбар. FDI дугаар нь таамаглал."):
      t("Choose a prepared tooth to trace its visible shoulder and generate a crown.",
        "Зорсон шүдийг сонгож, харагдах заагийг тодорхойлон бүрээс үүсгэнэ.");
    el("ScanTitle").textContent=copy?t("01　AI tooth map","01　AI шүдний зураг"):t("01　Finish line","01　Захын шугам");
    el("ScanHelp").textContent=copy?
      t("Choose a highlighted tooth or change the FDI number. The outline shows the copied area only.",
        "Тэмдэглэсэн шүд эсвэл FDI дугаарыг сонгоно уу. Хүрээ нь зөвхөн хуулбарлах хэсгийг харуулна."):
      t("Click the centre of the preparation. Drag the line to adjust. Amber points have weak support.",
        "Зорсон шүдний төв дээр дарна уу. Шугамыг чирж засна. Шар цэгүүдийн үнэлгээ сул байна.");
    el("Notice").textContent=copy?
      activeModel?t("Research only · Laboratory model on a teaching scan. Inferred internal relief, no verified preparation margin, fit or bite. Do not fabricate.",
        "Зөвхөн судалгаанд · Сургалтын скан дээрх лабораторийн загвар. Дотор хэлбэр, шүдний зааг, суулт, зуултыг баталгаажуулаагүй. Үйлдвэрлэлд ашиглахгүй."):
      t("Teaching only · The AI crown model was trained on generated examples. No verified preparation margin, fitted interior or bite check. Do not fabricate.",
        "Зөвхөн сургалтад · AI загварыг зохиомол жишээгээр сургасан. Зорсон шүдний зааг, дотор талын тааралт, зуулт баталгаажаагүй. Үйлдвэрлэлд ашиглахгүй."):
      t("Research STL only · The margin detector uses synthetic training data. Inner relief, contacts and bite are unverified. Do not fabricate.",
        "Зөвхөн судалгаанд · Захын шугамын загварыг зохиомол жишээгээр сургасан. Дотор талын тааралт, хавьтлыг шалгаагүй. Үйлдвэрлэлд ашиглахгүй.");
    for(const key of ["Upper","Lower"]){
      const scan=arches[key.toLowerCase()];
      el(key).disabled=!!(oralReads.size || alignment || !scan?.aligned || scan.demo || !scan.mesh || scan.reduced);
    }
    for(const key of ["Pick","Flip"])el(key).disabled=!data;
    el("Undo").disabled=!history.length;
    el("Retry").disabled=!origin;
    el("Generate").disabled=!data;
    for(const key of ["Reviewed","Restore",...fields])el(key).disabled=!proposal;
    for(const key of viewTools)el(key).disabled=!model;
    el("Amount").textContent=Number(el("Height").value).toFixed(1)+" mm";
  }
  function emptyLine(){
    origin=profiles=proposal=model=drag=rotation=backdrop=null;
    originalLine=lastEdit=sliding=preparedPrediction=null;generated=0;
    history=[];el("Reviewed").checked=false;
  }
  function clear(){
    token++;unlockRevision++;emptyLine();data=source=null;fullArch=true;
    el("Weights").value=el("Pass").value=el("ModelStatus").textContent="";
    el("Tooth").replaceChildren();
    el("Source").textContent="";
    restoreValues(defaults("molar"));yaw=.5;pitch=initialPitch;zoom=1;
    controls();draw();
  }
  function mount(scan,convert,label,demo=false,flip=false,side=null){
    const toWorking=p=>{
      const [x,y,z]=convert(p);
      return flip?[x,-y,-z]:[x,y,z];
    };
    const loaded=lab.surface(scan,toWorking);
    source={scan,convert,label,flip,toWorking,demo,side};
    data=loaded;
    el("Source").textContent=label+(flip?" · Z flipped":"");
    if(demo)trace([0,0]);
    else pick();
  }
  function load(get){
    clear();
    try{get();}catch(e){status(e.message,true);}
  }
  function example(){load(()=>mount({mesh:lab.fixture()},p=>p,"Synthetic demo",true));}
  function pick(){
    emptyLine();
    restoreValues(defaults("molar"));
    status(t("Click the centre of a prepared tooth in the left view.","Зүүн талын зураг дээр зорсон шүдний төвийг сонгоно уу."));
    controls();draw();
  }
  function trace(point){
    emptyLine();origin=point;
    try{
      profiles=lab.sample(data.mesh,point);
      originalLine=lab.detect(profiles);
      preview(originalLine);
    }catch(e){
      status(e.message,true);
      controls();draw();
    }
  }
  function preview(next){
    const extra=el("Height").valueAsNumber;
    const weights=source.demo?CrownPractice.crown:activeModel?.weights;
    const params={kind:el("Form").value,angle:el("Angle").valueAsNumber*Math.PI/180,
      scale:el("Width").valueAsNumber/100,detail:el("Relief").valueAsNumber/100};
    // The prediction depends on the current margin and model only. Geometry
    // sliders reuse it. Generate, model switches and line edits recompute it.
    if(!next.copy&&weights){
      if(preparedPrediction?.line!==next||preparedPrediction.weights!==weights)
        preparedPrediction={line:next,weights,result:lab.predict(data.mesh,origin,next.ring,weights)};
      params.model=preparedPrediction.result;
    }
    const surface=next.copy?lab.copyMesh(next,extra,params):lab.crown(next.ring,profiles,extra,params);
    proposal=next;model=surface;
    lastEdit={line:next.copy?null:next,settings:values()};
    el("Reviewed").checked=false;
    report();controls();draw();
  }
  function report(){
    if(!proposal)return;
    if(proposal.copy){
      status("DenCT · FDI "+proposal.fdi+" ? · "+t("AI anatomical copy · no verified preparation margin","AI анатомийн хуулбар · зорсон шүдний зааг баталгаажаагүй"));
      return;
    }
    const weak=proposal.indices.filter((j,i)=>proposal.scores[i][j]<.5).length;
    const review=el("Reviewed").checked?t("Reviewed","Шалгасан"):t("Review needed","Шалгах шаардлагатай");
    status((history.length?t("Edited","Зассан"):t("Auto","Авто"))+" · "+lab.N+t(" points"," цэг")+" · "+weak+t(" weak"," сул")+" · "+review,!!weak);
  }
  function raster(canvas,mesh,project,light){
    const {width:w,height:h}=canvas,img=canvas.getContext("2d").createImageData(w,h);
    Surface.raster(mesh,img,new Float32Array(w*h).fill(Infinity),project,[],light);
    return img;
  }
  function stroke(ctx,points,markers){
    ctx.beginPath();
    for(const [x,y] of points)ctx.lineTo(x,y);
    ctx.closePath();
    ctx.lineWidth=5;ctx.strokeStyle="#102429";ctx.stroke();
    ctx.lineWidth=2.7;ctx.strokeStyle="#47f5d0";ctx.stroke();
    if(markers)points.forEach(([x,y],i)=>{
      const weak=proposal.scores[i][proposal.indices[i]]<.5;
      if(!weak && i%6!==0)return;
      ctx.beginPath();ctx.arc(x,y,weak?4:3,0,Math.PI*2);
      ctx.fillStyle=weak?"#ffab4e":"#ffffff";ctx.fill();
    });
  }
  function paintScan(){
    const {width:w,height:h}=left,ctx=left.getContext("2d");
    ctx.clearRect(0,0,w,h);
    if(!data)return;
    const overview=proposal?.copy&&fullArch;
    const [cx,cy]=proposal&&!overview?origin:data.center;
    const span=proposal&&!overview?Math.max(10,Math.max(...proposal.indices)*lab.step*2.6):data.span;
    const s=Math.min(w,h)/span;
    const project=([x,y,z])=>[w/2+(x-cx)*s,h/2-(y-cy)*s,-z];
    view={cx,cy,s};
    if(!backdrop || backdrop.span!==span){
      const img=raster(left,data.mesh,project,([x,y,z])=>.31+.69*Math.abs(.32*x-.25*y+.91*z));
      backdrop={img,span};
    }
    ctx.putImageData(backdrop.img,0,0);
    if(proposal)stroke(ctx,(proposal.outline||proposal.ring).map(([x,y,z])=>project([x+origin[0],y+origin[1],z])),!proposal.copy);
    if(overview){
      ctx.textAlign="center";ctx.font="bold 12px system-ui";
      for(const site of source.sites){
        const [x,y]=project([...site.center,0]);
        const active=site.fdi===proposal.fdi;
        ctx.fillStyle=active?"#99ffd2":"#052018cc";
        ctx.beginPath();ctx.arc(x,y,10,0,Math.PI*2);ctx.fill();
        ctx.fillStyle=active?"#082219":"#f2fffa";ctx.fillText(String(site.fdi),x,y+4);
      }
    }
  }
  function paintCrown(){
    const {width:w,height:h}=right,ctx=right.getContext("2d");
    ctx.clearRect(0,0,w,h);
    if(!model){
      ctx.textAlign="center";ctx.font="16px Segoe UI";ctx.fillStyle="#93aabd";
      ctx.fillText(t("Waiting for a continuous margin","Заагийн шугамыг хүлээж байна"),w/2,h/2);
      return;
    }
    let top=-Infinity,bottom=Infinity;
    for(let k=2;k<model.vertices.length;k+=3){
      top=Math.max(top,model.vertices[k]);bottom=Math.min(bottom,model.vertices[k]);
    }
    const mid=(top+bottom)/2,rad=Math.max(...proposal.indices)*lab.step;
    const s=.43*zoom*Math.min(w,h)/Math.hypot(rad*1.1,(top-bottom)/2+.5);
    const a=Math.cos(yaw),b=Math.sin(yaw),c=Math.cos(pitch),d=Math.sin(pitch);
    const project=([x,y,z])=>{
      const r=b*x+a*y;
      return [w/2+s*(a*x-b*y),h/2-s*(c*(z-mid)-d*r),c*r+d*(z-mid)];
    };
    const light=([x,y,z])=>{
      const r=b*x+a*y;
      return .32+.68*Math.max(0,-.36*(a*x-b*y)-.80*(c*r+d*z)+.48*(c*z-d*r));
    };
    ctx.putImageData(raster(right,model,project,light),0,0);
    if(!proposal.copy)stroke(ctx,proposal.ring.map(project),false);
  }
  function draw(){
    if(!dlg.open)return;
    for(const canvas of [left,right]){
      const w=Math.max(1,canvas.clientWidth),h=Math.max(1,canvas.clientHeight);
      if(canvas.width!==w||canvas.height!==h){
        canvas.width=w;canvas.height=h;
        if(canvas===left)backdrop=null;
      }
    }
    paintScan();paintCrown();
  }

  function coord(e){
    const rect=left.getBoundingClientRect();
    return [view.cx+(e.clientX-rect.left-rect.width/2)/view.s,view.cy-(e.clientY-rect.top-rect.height/2)/view.s];
  }
  left.onpointerdown=e=>{
    if(!data || !e.isPrimary || e.button!==0)return;
    const [x,y]=coord(e);
    if(proposal?.copy){
      if(fullArch){
        const distance=s=>Math.hypot(x-s.center[0],y-s.center[1]);
        const nearest=source.sites.reduce((a,b)=>distance(a)<distance(b)?a:b);
        if(distance(nearest)<=Math.max(11/view.s,3))copyTooth(nearest);
      }
      return;
    }
    if(!proposal){trace([x,y]);return;}
    const dx=x-origin[0],dy=y-origin[1];
    const i=(Math.round(Math.atan2(dy,dx)*lab.N/(Math.PI*2))+lab.N)%lab.N;
    if(Math.abs(Math.hypot(dx,dy)-proposal.indices[i]*lab.step)*view.s>18){
      status("Drag a point on the line, or choose Pick centre to start again.");return;
    }
    drag={base:proposal,i,id:e.pointerId,moved:false};
    left.setPointerCapture(e.pointerId);
  };
  left.onpointermove=e=>{
    if(!drag || drag.id!==e.pointerId)return;
    const [x,y]=coord(e);
    try{
      const edit=lab.edit(profiles,drag.base.indices,drag.i,Math.hypot(x-origin[0],y-origin[1]));
      if(!drag.moved){
        if(edit.indices[drag.i]===drag.base.indices[drag.i])return;
        remember();
        drag.moved=true;
      }
      preview({...drag.base,...edit});
    }catch(err){status("Edit skipped. "+err.message,true);}
  };
  left.onpointerup=left.onpointercancel=left.onlostpointercapture=()=>{drag=null;};
  function repaint(){
    if(framePending)return;
    if(typeof requestAnimationFrame!=="function"){paintCrown();return}
    framePending=true;
    requestAnimationFrame(()=>{framePending=false;if(dlg.open)paintCrown()});
  }
  function camera(horizontal,vertical,scale=zoom){
    if(!model)return;
    yaw=horizontal;pitch=vertical;zoom=Math.max(.45,Math.min(3.5,scale));
    repaint();
  }
  right.onpointerdown=e=>{
    if(!model||e.isPrimary===false||e.button!==0)return;
    e.preventDefault();right.focus?.({preventScroll:true});
    rotation={id:e.pointerId,x:e.clientX,y:e.clientY,yaw,pitch};
    try{right.setPointerCapture?.(e.pointerId)}catch{/* Some embedded views lack capture. */}
  };
  right.onpointermove=e=>{
    if(!rotation||e.pointerId!==rotation.id)return;
    e.preventDefault();
    camera(rotation.yaw+(e.clientX-rotation.x)*.012,rotation.pitch+(e.clientY-rotation.y)*.012);
  };
  right.onpointerup=right.onpointercancel=right.onlostpointercapture=e=>{
    if(rotation?.id!==e.pointerId)return;
    rotation=null;
    if(right.hasPointerCapture?.(e.pointerId))right.releasePointerCapture(e.pointerId);
  };
  right.onpointerleave=e=>{
    if(!right.hasPointerCapture?.(e.pointerId))right.onpointercancel(e);
  };
  right.onwheel=e=>{
    if(!model||e.ctrlKey)return;
    e.preventDefault();
    const rate=e.deltaMode===1?.04:e.deltaMode===2?.5:.0016;
    camera(yaw,pitch,zoom*Math.exp(-e.deltaY*rate));
  };
  const turn=Math.PI/8;
  el("Left").onclick=()=>camera(yaw-turn,pitch);
  el("Right").onclick=()=>camera(yaw+turn,pitch);
  el("Top").onclick=()=>camera(0,-Math.PI/2);
  el("Inside").onclick=()=>camera(0,Math.PI/2);
  el("In").onclick=()=>camera(yaw,pitch,zoom*1.2);
  el("Out").onclick=()=>camera(yaw,pitch,zoom/1.2);
  el("Reset").onclick=()=>camera(.5,initialPitch,1);
  right.onkeydown=e=>{
    if(!model||e.ctrlKey||e.metaKey||e.altKey)return;
    const control={ArrowLeft:"Left",ArrowRight:"Right","+":"In","=":"In","-":"Out","0":"Reset",Home:"Reset"}[e.key];
    if(control)el(control).onclick();
    else if(e.key==="ArrowUp"||e.key==="ArrowDown")camera(yaw,pitch+(e.key==="ArrowUp"?-turn:turn));
    else return;
    e.preventDefault();e.stopPropagation();
  };
  right.onlostpointercapture=()=>{rotation=null;};
  el("Flip").onclick=()=>{
    const {scan,convert,label,flip,side}=source;
    load(()=>mount(scan,convert,label,false,!flip,side));
  };
  el("Example").onclick=example;
  el("Pick").onclick=pick;
  el("Retry").onclick=()=>{if(origin&&!proposal?.copy)trace(origin);};
  el("Reviewed").onchange=report;
  function validateSource(){
    if(source.side&&(source.scan!==arches[source.side]||!source.scan.aligned||alignment||oralReads.size))
      throw Error(t("The study changed. Reopen the arch.","Кейс өөрчлөгдсөн. Эрүүг дахин сонгоно уу."));
    if(proposal?.copy&&!paired())throw Error(t("The teaching case changed.","Сургалтын кейс өөрчлөгдсөн."));
  }
  function regenerate(next=proposal,recompute=false){
    if(!next||!source)return false;
    model=null;
    try{
      validateSource();
      if(recompute){
        preparedPrediction=null;
        if(next.copy){
          const site=source.sites.find(s=>s.fdi===next.fdi);
          next=copyProposal(site);
        }
      }
      preview(next);
      return true;
    }catch(e){
      model=null;
      // An unsuccessful model change must not leave an old set of learned
      // offsets available to the sliders or the undo stack.
      if(recompute&&next.copy)emptyLine();
      controls();draw();status(e.message,true);return false;
    }
  }
  el("Generate").onclick=()=>{
    if(!data)return;
    if(!proposal){
      if(origin)trace(origin);
      else if(source.sites)el("Copy").onclick();
      // For a small, isolated preparation try the scan centre. The detector
      // still needs a continuous margin. Never guess a site on a full arch.
      else if(!source.side&&data.span<=18)trace(data.center.slice(0,2));
      else{
        status(t("Select a preparation centre in the left view to generate its crown.",
          "Бүрээс үүсгэхийн тулд зүүн талын зураг дээр зорсон шүдний төвийг сонгоно уу."),true);
        return;
      }
      if(!model)return;
    }else if(!regenerate(proposal,true))return;
    const mode=proposal.copy||source.demo||activeModel?t("Generated AI crown","AI бүрээс үүсгэлээ"):
      t("AI margin · geometric crown","AI зааг · геометрийн бүрээс");
    const tooth=proposal.copy?" · FDI "+proposal.fdi+" ?":"";
    status(mode+" #"+(++generated)+tooth+" · "+model.triangles.length/3+t(" triangles"," гурвалжин"));
  };
  el("Undo").onclick=()=>{
    if(!proposal||!history.length)return;
    const entry=history.pop();sliding=null;
    restoreValues(entry.settings);
    regenerate(entry.line||proposal);
  };
  el("Restore").onclick=()=>{
    if(!proposal)return;
    remember();sliding=null;
    restoreValues(defaults(proposal.kind||"molar"));
    regenerate(originalLine||proposal);
  };
  function applyChange(key){
    if(!proposal)return;
    const previous=lastEdit?.settings[key];
    if(previous===el(key).value&&model)return;
    if(sliding!==key)remember();
    sliding=key;
    regenerate();
  }
  for(const key of fields){
    const input=el(key);
    if(key!=="Form")input.oninput=()=>applyChange(key);
    input.onchange=()=>{applyChange(key);sliding=null};
  }
  el("Export").onclick=()=>{
    try{
      if(!dlg.open||!model||!proposal||!source||!origin)
        throw Error(t("Generate a crown first.","Эхлээд бүрээс үүсгэнэ үү."));
      validateSource();
      // The design uses local XY and absolute working-frame Z. Restore the
      // selected centre first, then undo the scan registration and bite flip.
      const [cx,cy]=origin,inverse=RestorationExport.inverse(source.toWorking);
      RestorationExport.download(model,([x,y,z])=>inverse([x+cx,y+cy,z]),"crown");
      status(t("Research STL generated in original scan coordinates · No fit or bite validation.",
        "Судалгааны STL файлыг сканы эх байрлалаар үүсгэлээ · Суулт, зуултыг баталгаажуулаагүй."));
    }catch(e){status(e.message,true)}
  };
  el("Weights").onchange=()=>{
    unlockRevision++;
    el("ModelStatus").textContent="";
    controls();
  };
  el("Unlock").onclick=async()=>{
    const file=el("Weights").files?.[0],password=el("Pass").value;
    el("Pass").value="";
    if(!file||source?.demo||activeModel){
      el("ModelStatus").textContent=t("Select a crown .oycrown file.","Бүрээсний .oycrown файлаа сонгоно уу.");
      return;
    }
    const request=++unlockRevision;
    el("Unlock").disabled=true;
    el("ModelStatus").textContent=t("Checking model…","Загварыг шалгаж байна…");
    try{
      const trained=await RestorationStudio.unlock("crown",file,password);
      if(!dlg.open||request!==unlockRevision)return;
      activeModel=trained;el("Weights").value="";
      el("ModelStatus").textContent="";controls();regenerate(proposal,true);
    }catch(error){
      if(request!==unlockRevision||!dlg.open)return;
      el("Unlock").disabled=false;el("ModelStatus").textContent=error.message;
    }
  };
  el("Lock").onclick=()=>{clearModel();controls();regenerate(proposal,true)};
  el("File").onchange=async e=>{
    const file=e.target.files[0];
    e.target.value="";
    if(!file)return;
    clear();
    const job=token;
    status(t("Reading STL…","STL файлыг уншиж байна…"));
    try{
      if(!/\.stl$/i.test(file.name)||file.size>100e6)throw Error("Select an STL file up to 100 MB.");
      const buf=await file.arrayBuffer();
      if(job!==token||!dlg.open)return;
      mount(Oral.read(buf,"stl",true),p=>p,"Imported STL");
    }catch(err){if(job===token)status(err.message,true);}
  };
  function copyProposal(site){
    if(!site||!paired()||source?.scan!==arches[source?.side]||!source.sites.includes(site))
      throw Error(t("Choose a tooth from the current DenCT scan.","Одоогийн DenCT сканаас шүд сонгоно уу."));
    const copy=lab.anatomicalCopy(data.mesh,site,activeModel?.weights||CrownPractice.crown);
    return {...copy,fdi:site.fdi};
  }
  function copyTooth(site){
    emptyLine();
    try{
      const copy=copyProposal(site);
      origin=site.center;
      el("Tooth").value=String(site.fdi);
      restoreValues(defaults(site.kind));
      preview(copy);
    }catch(err){
      emptyLine();controls();draw();status(err.message,true);
    }
  }
  function setArch(key){
    load(()=>{
      const side=key.toLowerCase(),scan=arches[side];
      if(oralReads.size||alignment||!scan?.aligned||scan.demo)throw Error("Accept the oral alignment first.");
      const frame=ToothLab.frame(volume,dental,$("bite").valueAsNumber);
      const active=paired(),upper=key==="Upper";
      const title=(active?"DenCT · ":"")+(upper?t("Upper","Дээд эрүү"):t("Lower","Доод эрүү"));
      mount(scan,p=>frame.local(scan.registration(p)),title,false,upper,side);
      if(!active)return;
      const sites=lab.copySites(scan,data.mesh,upper);
      if(!sites.length)throw Error("No supported AI tooth regions in this study.");
      source.sites=sites;source.side=side;
      const selector=el("Tooth");selector.replaceChildren();
      for(const site of [...sites].sort((a,b)=>a.fdi-b.fdi))
        selector.add(new Option("FDI "+site.fdi+" ?",String(site.fdi)));
      copyTooth(sites[0]);
    });
  }
  for(const key of ["Upper","Lower"])el(key).onclick=()=>setArch(key);
  el("Tooth").onchange=el("Copy").onclick=()=>copyTooth(source?.sites?.find(s=>String(s.fdi)===el("Tooth").value));
  el("Zoom").onclick=()=>{fullArch=!fullArch;backdrop=null;controls();draw()};
  el("Open").onclick=()=>{
    if(!dlg.open)dlg.showModal();
    if(paired())setArch(params.get("arch")==="lower"?"Lower":"Upper");
    else if(linked()||arches.upper&&!arches.upper.demo||arches.lower&&!arches.lower.demo){
      clear();status(t("Select an aligned arch or open a prepared-tooth STL.","Байрлалыг тохируулсан эрүү сонгох эсвэл зорсон шүдний STL нээнэ үү."));
    }else example();
  };
  el("Close").onclick=()=>dlg.close();
  dlg.addEventListener("close",()=>{clearModel();clear()});
  for(const name of ["studyreset","archupdate"])document.addEventListener(name,()=>{
    clearModel();
    if(dlg.open){clear();status(t("Study changed. Select your scan again.","Кейс өөрчлөгдсөн. Сканаа дахин сонгоно уу."));}
  });
  new ResizeObserver(()=>{if(dlg.open)draw();}).observe(left);
})();
