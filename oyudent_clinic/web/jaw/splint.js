"use strict";
// Splint design always uses measured oral surfaces. The CBCT is a review layer.
const SplintLab=(()=>{
  const bite=typeof module==="undefined"?BiteLab:require("./bite");
  // Only the pinned DenCT meshes are known to be oriented this way. Their
  // registrations are independent, so no common bite plane can be inferred.
  function teachingArch(arch,key){
    if(!arch?.educational || !arch.mesh || !["upper","lower"].includes(key))
      throw Error("Expected a DenCT teaching surface.");
    const {vertices,triangles}=arch.mesh,sign=key==="upper"?1:-1;
    const heights=new Float32Array(vertices.length/3);
    const lo=[Infinity,Infinity],hi=[-Infinity,-Infinity];
    for(let i=0;i<vertices.length;i+=3){
      for(let k=0;k<2;k++){
        lo[k]=Math.min(lo[k],vertices[i+k]);hi[k]=Math.max(hi[k],vertices[i+k]);
      }
      heights[i/3]=sign*vertices[i+2];
    }
    // Use a robust near-tip reference for the trim, preserving every native
    // triangle. Cropping with the CBCT panoramic curve removed distal surfaces.
    const center=lo.map((v,k)=>(v+hi[k])/2);
    center.push(sign*heights.sort()[Math.floor(heights.length*.05)]);
    const xyz=vertices.map((v,i)=>v-center[i%3]);
    const raw={xyz,faces:triangles,educational:true,nativeCenter:center};
    if(key==="lower" && arch.guardSpans)
      raw.guardSpans=arch.guardSpans.map(span=>span.map(([x,y])=>[x-center[0],y-center[1]]));
    return {raw,spans:hi.map((v,k)=>v-lo[k]+14)};
  }
  function registered(arches,frame,synthetic){
    if(arches.upper?.educational || arches.lower?.educational)
      throw Error("These scans have independent fits. Use single-arch preview.");
    const demo=!!(arches.upper?.demo && arches.lower?.demo);
    if(!demo){
      for(const key of ["upper","lower"]){
        const scan=arches[key];
        if(!scan || scan.demo)throw Error("Open both STLs from the same recorded bite in Oral scans.");
        if(!scan.mesh || scan.reduced)throw Error("Use a full-resolution "+key+" STL with up to 150,000 triangles.");
        if(!scan.aligned || typeof scan.registration!=="function")
          throw Error("Review and accept the "+key+" fit in Oral scans first.");
      }
    }
    // Preserve the exported bite with one rigid transform for both STLs.
    // The independent lower alignment is a cross-check, never a second transform.
    const anchor=demo?p=>p:arches.upper.registration;
    function convert(key){
      const src=demo?synthetic(key==="lower"):arches[key].mesh;
      const vertices=new Float32Array(src.vertices.length);
      for(let i=0;i<vertices.length;i+=3){
        const p=[src.vertices[i],src.vertices[i+1],src.vertices[i+2]];
        vertices.set(frame.local(anchor(p)),i);
      }
      return {vertices,triangles:src.triangles};
    }
    const pair=bite.pair(convert("upper"),convert("lower"));
    const center=pair.world([0,0,0]);
    const local=p=>frame.local(p).map((v,k)=>v-center[k]);
    const world=p=>frame.world(pair.world(p));
    let rms=0;
    if(!demo){
      const points=arches.lower.points;
      if(!points?.length) throw Error("Missing lower registration samples.");
      for(const p of points){
        const q=anchor(p),r=arches.lower.registration(p);
        rms+=(q[0]-r[0])**2+(q[1]-r[1])**2+(q[2]-r[2])**2;
      }
      rms=Math.sqrt(rms/points.length);
      if(!Number.isFinite(rms))throw Error("Invalid lower registration.");
    }
    return {...pair,world,local,rms,demo};
  }

  // A bounded set of points keeps the reference interactive on large studies.
  // No reference sample is passed to the draft generator or written to STL.
  function reference(surface,local){
    const points=[],{vertices,sections,moving}=surface;
    const colors=[[201,215,239],[73,206,205],[185,158,247]];
    const stride=Math.max(1,Math.ceil(vertices.length/3/110000));
    let section=0;
    for(let i=0;i<vertices.length/3;i+=stride){
      while(sections && sections[section+1]?.vertex<=i)section++;
      const layer=sections?.[section];
      if(layer && (!layer.visible || !layer.alpha))continue;
      const p=local([vertices[i*3],vertices[i*3+1],vertices[i*3+2]]);
      if(Math.abs(p[2])>45 || Math.abs(p[0])>75 || Math.abs(p[1])>75)continue;
      const color=layer?layer.rgb.map(v=>255*v):colors[moving[i]] || colors[0];
      points.push({p,color,alpha:layer?Math.sqrt(layer.alpha):1});
    }
    return points;
  }
  function overlay(points,image,project,opacity){
    if(!opacity)return;
    const {width,height,data}=image;
    const depth=new Float32Array(width*height).fill(Infinity);
    const owner=new Int32Array(depth.length).fill(-1);
    const radius=Math.max(1,Math.round(width/430));
    for(let i=0;i<points.length;i++){
      const [u,v,d]=project(points[i].p),x=Math.round(u),y=Math.round(v);
      for(let j=Math.max(0,y-radius);j<=Math.min(height-1,y+radius);j++)
        for(let k=Math.max(0,x-radius);k<=Math.min(width-1,x+radius);k++){
          const n=j*width+k;
          if(d<depth[n]){depth[n]=d;owner[n]=i;}
        }
    }
    for(let n=0;n<owner.length;n++){
      if(owner[n]<0)continue;
      const {color,alpha}=points[owner[n]],a=opacity*alpha,off=n*4;
      const back=data[off+3]/255*(1-a),total=a+back;
      for(let j=0;j<3;j++)data[off+j]=(a*color[j]+back*data[off+j])/total;
      data[off+3]=255*total;
    }
  }
  // Blend the seated draft with the original arch. Missed grid samples are
  // always visible so rotation cannot hide a gap behind the outer shell.
  function showCoverage({width,height,data},scan,{missed},project){
    for(let i=0;i<data.length;i+=4){
      if(scan[i+3]){
        for(let j=i;j<i+3;j++)data[j]=.48*data[j]+.52*scan[j];
      }else data[i+3]*=.72;
    }
    for(let i=0;i<missed.length;i+=3){
      const [u,v]=project(missed.subarray(i,i+3)),x=Math.round(u),y=Math.round(v);
      for(let r=-3;r<=3;r++)for(let c=-3;c<=3;c++){
        if(r*r+c*c>9||x+c<0||y+r<0||x+c>=width||y+r>=height)continue;
        const j=((y+r)*width+x+c)*4;
        data[j]=255;data[j+1]=84;data[j+2]=97;data[j+3]=255;
      }
    }
  }
  return {registered,teachingArch,reference,overlay,showCoverage};
})();
if(typeof module!=="undefined")module.exports=SplintLab;
