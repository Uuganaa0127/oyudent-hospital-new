"use strict";
// Optional public teaching set, assembled from verified, deidentified meshes.
// The volume, labels and any patient or local project files are excluded.
const CadSamples=(()=>{
  const node=typeof module!=="undefined";
  const parse=node?require("./cad-import"):CadImport,crown=node?require("./cad-crown"):CadCrown;
  const surfaces=node?require("./surface"):Surface,margin=node?require("./margin"):MarginLab;
  const project=node?require("./cad-project"):CadProject;
  const assets={}; // replaced at build time
  let upper,lower,incisor,incisorLine,rawUpper,rawLower,standard,mandibular;
  const profiles=new Map(),exercises=new Map();
  const labels=new WeakMap();
  const entries=[
    [16,-15.1,12.6,10.1,10.6,-74,"Molar"],[26,27.3,11.4,10.3,10.8,79,"Molar"],
    [17,-18.7,22.0,9.5,10.4,-69,"Molar"],[25,25.2,1.3,6.9,8.7,74,"Premolar"],
    [14,-12.4,-3.5,6.5,8.3,-82,"Premolar"],[13,-11.5,-10.7,7.2,7.5,-59,"Canine"],
    [21,7.3,-22.7,8.1,6.3,23,"Incisor"],[11,-1.3,-21.8,8.1,6.3,-32,"Incisor"]
  ];
  // Specific to the supplied DenCT arch pair. Transform the opposing scan
  // into upper local coordinates using the two independent teaching fits.
  const U=[.9995895,-.0170386,.0230333,.0151951,.9968389,.0779795,-.0242893,-.0775975,.9966888,-5.3659725,-8.1532625,31.8929077];
  const L=[.9990987,.0284802,.0314726,-.0321469,.9918966,.1229154,-.0277172,-.1238162,.9919178,-3.1986097,-13.2722873,24.334568];
  function local(m,other){
    const v=m.vertices.slice(),theta=-74*Math.PI/180,c=Math.cos(theta),s=Math.sin(theta);
    for(let i=0;i<v.length;i+=3){
      let x=v[i],y=v[i+1],z=v[i+2];
      if(other){
        const a=[0,1,2].map(k=>x*L[k]+y*L[k+3]+z*L[k+6]+L[9+k]-U[9+k]);
        [x,y,z]=[0,3,6].map(k=>a[0]*U[k]+a[1]*U[k+1]+a[2]*U[k+2]);
      }
      x+=15.1;y-=12.6;
      v[i]=x*c+y*s;v[i+1]=y*c-x*s;v[i+2]=6.9-z;
    }
    const t=m.triangles.slice();
    for(let i=0;i<t.length;i+=3){const b=t[i+1];t[i+1]=t[i+2];t[i+2]=b}
    return surfaces.fromTriangles(v,t,[238,224,201]);
  }
  function install(a,b,real,line,second,secondLine){
    const native=parse.read(a,"arch.ply").mesh;
    const up=parse.orient(native,"-Z");
    rawUpper=native;rawLower=parse.read(b,"arch.ply").mesh;
    upper=local(native,false);lower=local(rawLower,true);
    for(const [id,x,y,w,d,angle,label] of entries){
      try{profiles.set(id,{label,reference:crown.reference(up,[x,y],w,d,angle)})}
      catch(e){console.warn("Skipped incomplete anatomy",id,e.message)}
    }
    if(real){
      incisor=parse.read(real,"prep.ply").mesh;incisorLine=line;
      exercises.set(21,incisor);labels.set(incisor,line);
    }
    if(second){
      const raw=parse.read(second,"prep.ply").mesh;
      exercises.set(11,raw);labels.set(raw,secondLine);
    }
  }
  async function init(){
    if(!assets.upper)return;
    async function bytes(data){
      const b=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
      return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    }
    if(assets.mandibular)mandibular=CadLibrary.decode(await bytes(assets.mandibular));
    if(assets.standard)standard=CadLibrary.decode(await bytes(assets.standard));
    install(await bytes(assets.upper),await bytes(assets.lower),assets.incisor?await bytes(assets.incisor):null,assets.line,
      assets.rightIncisor?await bytes(assets.rightIncisor):null,assets.rightLine);
  }
  // Only the untouched teaching mesh is sent for detection. Look up the
  // annotation by the original mesh identity after the worker has returned.
  function exercise(fdi){
    const raw=exercises.get(fdi);
    if(!raw)throw Error("Teaching scan missing.");
    const p=project.create(raw);
    Object.assign(p,{title:"Unmarked incisor · "+fdi,tooth:fdi,demo:true,sample:"incisor"});
    p.options.kind="incisor";
    return p;
  }
  function compare(p){
    const line=labels.get(p.raw);
    if(!p.trace?.ring||!line?.ring)return null;
    const a=project.work({vertices:Float32Array.from(line.ring.flat()),triangles:[]},p.axis,p.tilt).vertices;
    const ring=line.ring.map((_,i)=>Array.from(a.subarray(3*i,3*i+3)));
    const distances=p.trace.ring.map(([x,y,z])=>{
      let best=Infinity;
      for(let i=0;i<a.length;i+=3){
        const j=(i+3)%a.length,dx=a[j]-a[i],dy=a[j+1]-a[i+1],dz=a[j+2]-a[i+2];
        const u=x-a[i],v=y-a[i+1],w=z-a[i+2];
        const t=Math.max(0,Math.min(1,(u*dx+v*dy+w*dz)/(dx*dx+dy*dy+dz*dz||1)));
        best=Math.min(best,Math.hypot(u-t*dx,v-t*dy,w-t*dz));
      }
      return best;
    }).sort((x,y)=>x-y);
    const n=distances.length;
    return {ring,median:(distances[n/2-1]+distances[n/2])/2,p95:distances[Math.ceil(.95*n)-1],max:distances.at(-1)};
  }
  // A simulated preparation at 16, surrounded by the native upper arch.
  // Preserve the actual pre-op patch as a separate morphology source.
  function posterior(empty=false){
    if(!upper)return project.demo("crown");
    const die=margin.fixture(),v=Array.from(upper.vertices),t=[],n=v.length/3;
    // Depress the original tooth under the simulated die, retaining the
    // continuous scan boundary. The lingual and facial sides curve farther
    // out than the contact areas on this specific teaching molar.
    for(let i=0;i<v.length;i+=3){
      const x=v[i],y=v[i+1],z=v[i+2];
      const r=((x/4.85)**4+(y/(y<0?6.4:5.75))**4)**.25;
      const u=Math.min(1,Math.max(0,(r-.91)/.35));
      const w=u*u*(3-2*u);
      v[i+2]=Math.min(z,-1.18+w*(z+1.18));
    }
    for(const j of upper.triangles)t.push(j);
    for(let i=0;i<die.vertices.length;i+=3){
      const x=die.vertices[i]*.93,y=die.vertices[i+1]*1.16,r=Math.hypot(x,y);
      v.push(x,y,die.vertices[i+2]+.12-2*Math.max(0,r-5));
    }
    for(const j of die.triangles)t.push(j+n);
    const m=surfaces.fromTriangles(v,t,[239,226,202]);
    const p=project.create(m,"crown","+Z",lower);
    Object.assign(p,{tooth:16,title:"Molar study · 16",sample:"molar",demo:true,sites:[[0,0,4.67]]});
    if(empty){p.sites=[];return p}
    Object.assign(p.options,{reference:profiles.get(16).reference,donor:"16",detail:1,extra:1.45});
    return project.generate(project.suggest(p));
  }
  function arch(kind){
    if(!upper)return project.demo(kind);
    if(kind==="crown")return posterior();
    return (node?require("./cad-arch"):CadArch).create(kind,rawUpper,rawLower);
  }
  const license="MIT License · Copyright (c) 2026 Zoltán Dul and Copyright (c) 2024 intellident-ai. "+
    "Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the \"Software\"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: "+
    "The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. "+
    "THE SOFTWARE IS PROVIDED \"AS IS\", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.";
  // For teaching only. Map the second study into the chosen jaw's original
  // coordinates using the independent DenCT fits. Never infer a registration
  // for user scans or pair them with either study mesh.
  function studyPair(arch="upper"){
    const low=arch==="lower",a=low?L:U,b=low?U:L;
    const raw=low?rawLower:rawUpper,m=low?rawUpper:rawLower;
    if(!raw||!m)throw Error("Both study arches are required.");
    const v=m.vertices.slice();
    for(let i=0;i<v.length;i+=3){
      const world=[0,1,2].map(k=>v[i]*b[k]+v[i+1]*b[k+3]+v[i+2]*b[k+6]+b[k+9]-a[k+9]);
      for(let j=0;j<3;j++)v[i+j]=world[0]*a[3*j]+world[1]*a[3*j+1]+world[2]*a[3*j+2];
    }
    return {raw,other:surfaces.fromTriangles(v,m.triangles.slice(),[172,191,230]),axis:low?"+Z":"-Z"};
  }
  function natural(lowerArch=false){
    const raw=lowerArch?rawLower:rawUpper;
    if(!raw)throw Error("Teaching arch unavailable.");
    const p=project.create(raw,"crown",lowerArch?"+Z":"-Z");
    return {...p,title:"Natural arch",demo:true,sample:"scan"};
  }
  return {profiles,install,init,natural,studyPair,posterior,arch,license,exercise,compare,available:fdi=>exercises.has(fdi),get mandibular(){return mandibular},get standard(){return standard},get upper(){return upper},get lower(){return lower},
    get incisor(){return incisor},get incisorLine(){return incisorLine}};
})();
if(typeof module!=="undefined")module.exports=CadSamples;
