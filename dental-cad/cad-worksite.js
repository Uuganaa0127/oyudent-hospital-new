"use strict";
// Display-only region. Keep the original vertex IDs, normals, model frame
// and complete scan for the solver, checks and project serialization.
const CadWorksite=(()=>{
  const node=typeof module!=="undefined";
  const contacts=node?require("./cad-contacts"):CadContacts,analysis=node?require("./cad-analysis"):CadAnalysis;
  const cache=new WeakMap();
  function region(p){
    if(p.kind==="cast")return null;
    const sites=p.sites?.length?p.sites:p.sample==="molar"&&p.kind==="crown"&&p.tooth===16&&p.axis==="+Z"&&!p.tilt?.some(Boolean)?[[0,0,4.8]]:null;
    if(!sites)return null;
    const a=sites[0],b=sites.at(-1);
    const r=p.trace?Math.max(...p.trace.ring.map(v=>Math.hypot(v[0]-a[0],v[1]-a[1])))+1.35:
      p.kind==="veneer"?5.5:p.tooth%10<4?5.6:7.4;
    return {a,b,r};
  }
  function crop(mesh,zone){
    if(!zone||!mesh)return mesh;
    const {a,b,r}=zone,key=[...a,...b,r].join(",");
    const saved=cache.get(mesh);if(saved?.key===key)return saved.part;
    const dx=b[0]-a[0],dy=b[1]-a[1],l2=dx*dx+dy*dy||1,rr=r*r;
    const v=mesh.vertices,t=mesh.triangles;
    const indices=new Uint32Array(t.length);
    let n=0;
    for(let i=0;i<t.length;i+=3){
      const j=t[i]*3,k=t[i+1]*3,l=t[i+2]*3;
      const x=(v[j]+v[k]+v[l])/3-a[0],y=(v[j+1]+v[k+1]+v[l+1])/3-a[1];
      const u=Math.max(0,Math.min(1,(x*dx+y*dy)/l2));
      if((x-u*dx)**2+(y-u*dy)**2<=rr){indices[n++]=t[i];indices[n++]=t[i+1];indices[n++]=t[i+2]}
    }
    const part={...mesh,triangles:indices.slice(0,n)};
    cache.set(mesh,{key,part});return part;
  }
  function focus(cam,zone){
    const {a,b,r}=zone;
    Object.assign(cam,{center:a.map((v,i)=>(v+b[i])/2),span:(Math.hypot(a[0]-b[0],a[1]-b[1])+2*r)*1.26,
      x:0,y:0,zoom:1});
  }
  function rectangle([x,y,z],{width,depth,rotation}){
    const t=rotation*Math.PI/180,c=Math.cos(t),s=Math.sin(t);
    return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>
      [x+(c*i*width-s*j*depth)/2,y+(s*i*width+c*j*depth)/2,z]);
  }
  // A virtual articulator in the case frame. The axis is parallel to X
  // and offset from the restoration by a user-set distance, in millimetres.
  function articulate(mesh,pivot,{side=0,forward=0,vertical=0,angle=0,arm=80}={}){
    if(!Number.isFinite(angle)||Math.abs(angle)>12||!Number.isFinite(arm)||arm<20||arm>160||
      !pivot?.every(Number.isFinite))throw Error("Check the hinge settings.");
    let jaw=mesh;
    if(angle){
      const t=-angle*Math.PI/180,c=Math.cos(t),s=Math.sin(t);
      const y=pivot[1]+arm,z=pivot[2];
      const rotate=(src,y,z)=>{
        const v=Float32Array.from(src);
        for(let i=0;i<v.length;i+=3){
          const b=v[i+1]-y,d=v[i+2]-z;
          v[i+1]=y+c*b-s*d;v[i+2]=z+s*b+c*d;
        }
        return v;
      };
      jaw={...mesh,vertices:rotate(mesh.vertices,y,z),normals:mesh.normals&&rotate(mesh.normals,0,0)};
    }
    return contacts.pose(jaw,{side,forward,open:Math.max(0,vertical),close:Math.max(0,-vertical)});
  }
  function travel(result,mesh,pivot,motion){
    if(!mesh)throw Error("Load an aligned opposing arch first.");
    let worst,eligible=0;
    const route=[];
    for(const u of [0,.25,.5,.75,1]){
      const jaw=articulate(mesh,pivot,{...motion,angle:u*motion.angle,side:u*motion.side,forward:u*motion.forward,vertical:u*motion.vertical});
      const m=analysis.clearance(result.mesh,jaw,result);
      if(!worst)worst=m.values.slice();
      else for(let i=0;i<worst.length;i++){
        const v=m.values[i];
        if(Number.isFinite(v)&&(!Number.isFinite(worst[i])||v<worst[i]))worst[i]=v;
      }
      if(m.coverage>0)eligible=Math.max(eligible,Math.round(m.count/m.coverage));
      route.push({position:u,min:m.min,count:m.count});
    }
    let min=Infinity,max=-Infinity,count=0;
    for(const v of worst)if(Number.isFinite(v)){min=Math.min(min,v);max=Math.max(max,v);count++}
    return {values:worst,mode:"gap",min:count?min:null,max:count?max:null,count,route,coverage:eligible?Math.min(1,count/eligible):0};
  }
  // A double click contributes exactly one final sample, including when
  // its first press is the sixth point or the last point was already placed.
  function manualClick(points,point,last,click){
    const repeat=last&&click.time>=last.time&&click.time-last.time<440&&Math.hypot(click.x-last.x,click.y-last.y)<6;
    const same=points.length&&Math.hypot(...point.map((v,i)=>v-points.at(-1)[i]))<.035;
    if(!repeat&&!same)points.push(point);
    return {end:!!repeat,last:repeat?null:click};
  }
  function placement(options,dx,dy,scale,yaw){
    if(!(scale>0)||![dx,dy,scale,yaw].every(Number.isFinite))throw Error("Check the viewport scale.");
    // Drag in the occlusal plane at the selected camera yaw. The tooth
    // frame rotates with the body, so the neck stays on the original line.
    const a=yaw-(options.angle||0)*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
    const limit=v=>Math.max(-16,Math.min(16,Math.round(v*20)))/20;
    return {...options,moveMD:limit((options.moveMD||0)+(c*dx+s*dy)/scale),moveBL:limit((options.moveBL||0)+(s*dx-c*dy)/scale)};
  }
  return {crop,region,focus,rectangle,articulate,travel,manualClick,placement};
})();
if(typeof module!=="undefined")module.exports=CadWorksite;
