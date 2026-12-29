"use strict";
// Exploratory regions on existing mandibular triangles only. No template,
// estimated hinge or soft-tissue reconstruction is added to the study.
const TMJRegions=(()=>{
  const sides=["left","right"];
  const distance=(p,q)=>(p[0]-q[0])**2+(p[1]-q[1])**2+(p[2]-q[2])**2;
  const quantile=(values,f)=>{
    values.sort((a,b)=>a-b);
    return values[Math.floor((values.length-1)*f)];
  };
  function mandible(mesh){
    const i=mesh.sections.findIndex(s=>s.name==="ai-1" || s.name==="cbct-1");
    if(i<0)return null;
    const {name,start,vertex}=mesh.sections[i],next=mesh.sections[i+1];
    return {name,start,vertex,end:next?.start??mesh.triangles.length,
      limit:next?.vertex??mesh.vertices.length/3};
  }
  // Project into the acquired volume, including reversed and oblique axes.
  function margin(scan){
    if(!scan || scan.basis?.length!==3 || scan.dims?.length!==3 ||
       scan.origin?.length!==3 || !scan.origin.every(Number.isFinite))return null;
    const axes=scan.basis.map(axis=>{
      const s=Math.hypot(...axis);
      return axis.map(v=>v/s);
    });
    const span=scan.basis.map((axis,i)=>Math.hypot(...axis)*(scan.dims[i]-1));
    if(!span.every(v=>Number.isFinite(v)&&v>0))return null;
    const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
    if(!axes.every((a,i)=>axes.every((b,j)=>Math.abs(dot(a,b)-Number(i===j))<.005)))return null;
    return p=>{
      const q=p.map((v,i)=>v-scan.origin[i]);
      let edge=Infinity;
      for(let i=0;i<3;i++){
        const d=dot(q,axes[i]);
        edge=Math.min(edge,d,span[i]-d);
      }
      return edge;
    };
  }

  // DICOM LPS: x increases toward the patient's left, y posterior, z superior.
  // Only propose bilateral, posterior high points on a broad AI mandible.
  // The gates here reject ambiguous geometry, they are not diagnostic limits.
  function suggest(mesh,scan,extent){
    const jaw=mandible(mesh);
    const skipped=reason=>({reason,regions:{}});
    if(!jaw)return skipped("absent");
    if(jaw.name!=="ai-1")return skipped("manual");
    const outer=margin(scan),crop=margin(extent);
    if(!outer||!crop)return skipped("orientation");
    const edge=v=>Math.min(outer(v),crop(v));
    const sample=[],p=mesh.vertices;
    const stride=Math.max(1,Math.floor((jaw.limit-jaw.vertex)/50000));
    for(let i=jaw.vertex*3;i<jaw.limit*3;i+=3*stride)sample.push([p[i],p[i+1],p[i+2]]);
    if(sample.length<400)return skipped("partial");
    const low=[],high=[];
    for(let k=0;k<3;k++){
      const values=sample.map(v=>v[k]);
      low.push(quantile(values,.005));high.push(quantile(values,.995));
    }
    const width=high[0]-low[0],depth=high[1]-low[1],height=high[2]-low[2];
    if(width<90 || depth<52 || height<36)return skipped("partial");
    const mid=(low[0]+high[0])/2;
    const regions={};
    for(const side of sides){
      const sign=side==="left"?1:-1;
      const ramus=sample.filter(v=>sign*(v[0]-mid)>.27*width && v[1]>low[1]+depth*.68);
      if(ramus.length<60)return skipped("weak");
      const back=quantile(ramus.map(v=>v[1]),.98);
      const rear=ramus.filter(v=>v[1]>back-14);
      if(rear.length<30)return skipped("weak");
      const top=quantile(rear.map(v=>v[2]),.98);
      if(top<low[2]+height*.74)return skipped("weak");
      const cap=rear.filter(v=>v[2]>=top-4);
      if(cap.length<12 || cap.some(v=>edge(v)<3))return skipped("partial");
      const center=[0,1,2].map(k=>quantile(cap.map(v=>v[k]),.5));
      // Require a compact cap with underlying support in multiple height bands.
      if(cap.filter(v=>distance(v,center)<13**2).length<.85*cap.length ||
         ![5,10,15].every(h=>ramus.some(v=>Math.abs(top-v[2]-h)<2.5 &&
           Math.hypot(v[0]-center[0],v[1]-center[1])<13)))return skipped("weak");
      const point=cap.reduce((a,b)=>distance(a,center)<distance(b,center)?a:b);
      if(ramus.some(v=>distance(point,v)<12**2 && edge(v)<2))return skipped("partial");
      regions[side]={point,radius:12,manual:false};
    }
    const a=regions.left.point,b=regions.right.point;
    if(a[0]-b[0]<70 || Math.abs(a[1]-b[1])>18 || Math.abs(a[2]-b[2])>16)return skipped("weak");
    return {regions,reason:"suggested"};
  }

  function place(regions,side,point,radius){
    if(!sides.includes(side) || !Array.isArray(point) || point.length!==3 ||
        !point.every(Number.isFinite) || !Number.isFinite(radius) || radius<4 || radius>18)return null;
    const other=regions[side==="left"?"right":"left"];
    if(other && (distance(point,other.point)<(radius+other.radius)**2 ||
       (point[0]-other.point[0])*(side==="left"?1:-1)<=0))return null;
    return {...regions,[side]:{point:point.slice(),radius,manual:true}};
  }

  // Surface-connected patch inside a radius. A disconnected piece of bone,
  // even inside the same sphere, cannot be included in the selected patch.
  function patch(mesh,jaw,{point,radius}){
    const {vertices:p,triangles:t}=mesh;
    const parent=new Int32Array(jaw.limit-jaw.vertex);
    for(let i=0;i<parent.length;i++)parent[i]=i;
    function root(v){
      while(parent[v]!==v){parent[v]=parent[parent[v]];v=parent[v];}
      return v;
    }
    const faces=[];
    let best=Infinity,seed;
    for(let i=jaw.start;i<jaw.end;i+=3){
      const a=t[i]*3,b=t[i+1]*3,c=t[i+2]*3;
      let d=0;
      for(let k=0;k<3;k++)d+=((p[a+k]+p[b+k]+p[c+k])/3-point[k])**2;
      if(d>radius*radius)continue;
      const v=root(t[i]-jaw.vertex);
      parent[root(t[i+1]-jaw.vertex)]=v;
      parent[root(t[i+2]-jaw.vertex)]=v;
      if(d<best){best=d;seed=v;}
      faces.push(i);
    }
    if(!faces.length)return [];
    seed=root(seed);
    return faces.filter(i=>root(t[i]-jaw.vertex)===seed);
  }

  // Independent view of the mandible. Preserve triangle positions exactly,
  // splitting shared boundary vertices only between the three materials.
  function split(mesh,regions){
    const jaw=mandible(mesh);
    if(!jaw)return null;
    const {vertices:p,triangles:t,normals:n}=mesh;
    const labels=new Uint8Array((jaw.end-jaw.start)/3);
    for(const [i,side] of sides.entries()){
      if(!regions[side])continue;
      const faces=patch(mesh,jaw,regions[side]);
      if(faces.length<3)return null;
      for(const j of faces)labels[(j-jaw.start)/3]=i+1;
    }
    const seen=new Uint8Array(jaw.limit-jaw.vertex);
    let count=0;
    for(let i=jaw.start;i<jaw.end;i++){
      const v=t[i]-jaw.vertex,bit=1<<labels[Math.floor((i-jaw.start)/3)];
      if(!(seen[v]&bit)){seen[v]|=bit;count++;}
    }
    if(count>3000000)return null;
    const out={sections:[],vertices:new Float32Array(count*3),normals:new Float32Array(count*3),
      moving:new Uint8Array(count).fill(1),triangles:new Uint32Array(jaw.end-jaw.start),
      projected:new Float32Array(count*4)};
    let vertex=0,start=0;
    const map=new Int32Array(seen.length);
    for(const label of [0,1,2]){
      const side=sides[label-1],first=start;
      map.fill(-1);
      for(let i=0;i<labels.length;i++){
        if(labels[i]!==label)continue;
        if(start===first)out.sections.push({start,vertex,
          name:label?"condyle-region-"+side:jaw.name,
          source:label?(regions[side].manual?"manualROI":"proposal"):jaw.name==="ai-1"?"ai":"cbct"});
        for(let j=jaw.start+i*3;j<jaw.start+i*3+3;j++){
          const v=t[j],key=v-jaw.vertex;
          if(map[key]===-1){
            map[key]=vertex;
            for(let k=0;k<3;k++){
              out.vertices[vertex*3+k]=p[v*3+k];
              out.normals[vertex*3+k]=n[v*3+k];
            }
            vertex++;
          }
          out.triangles[start++]=map[key];
        }
      }
    }
    return out;
  }
  return {suggest,place,split,mandible};
})();
if(typeof module!=="undefined")module.exports=TMJRegions;
