"use strict";
// Study cast in the scan's +Z work frame, dimensions in mm. This samples
// the upper envelope and fills down to a flat base. Undercuts, fine edges
// and the distinction between superimposed structures are not preserved.
const CadCast=(()=>{
  const surface=typeof module==="undefined"?Surface:require("./surface");
  const rust=typeof module==="undefined"?
    (typeof JawEngine==="undefined"?null:JawEngine):require("./rust-engine");
  const maxFaces=84000;
  function bounds(mesh){
    const v=mesh?.vertices,t=mesh?.triangles;
    if(!(v?.length>=9&&v.length%3===0&&t?.length>=3&&t.length%3===0))
      throw Error("Open a triangulated scan before making a cast.");
    const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
    for(let i=0;i<t.length;i++){
      const id=t[i];
      if(!Number.isInteger(id)||id<0||id>=v.length/3)throw Error("Invalid scan triangle.");
      for(let k=0;k<3;k++){
        const x=v[3*id+k];
        if(!Number.isFinite(x)||Math.abs(x)>100000)throw Error("Invalid scan coordinates.");
        lo[k]=Math.min(lo[k],x);hi[k]=Math.max(hi[k],x);
      }
    }
    const span=hi.map((x,i)=>x-lo[i]);
    if(Math.min(span[0],span[1])<2||Math.max(...span)>180)
      throw Error("Check the scan orientation and scale in millimetres.");
    return {lo,hi,span};
  }

  // Each non-empty column stores its continuous upper crossing in grid
  // coordinates. k=1.5 is the lower crossing for every occupied column.
  function project({vertices:v,triangles:t},w,h,origin,pitch,dz){
    const columns=new Float64Array(w*h),xyz=new Float64Array(v.length);
    for(let i=0;i<v.length;i+=3){
      xyz[i]=(v[i]-origin[0])/pitch;
      xyz[i+1]=(v[i+1]-origin[1])/pitch;
      xyz[i+2]=(v[i+2]-origin[2])/dz;
    }
    let budget=40000000,covered=0;
    for(let i=0;i<t.length;i+=3){
      const a=t[i]*3,b=t[i+1]*3,c=t[i+2]*3;
      const x=xyz[a],y=xyz[a+1],x1=xyz[b],y1=xyz[b+1],x2=xyz[c],y2=xyz[c+1];
      const u=x1-x,v1=y1-y,p=x2-x,q=y2-y,det=u*q-v1*p;
      if(Math.abs(det)<1e-12)continue;
      const left=Math.ceil(Math.min(x,x1,x2)),right=Math.floor(Math.max(x,x1,x2));
      const bottom=Math.ceil(Math.min(y,y1,y2)),top=Math.floor(Math.max(y,y1,y2));
      if(left>right||bottom>top)continue;
      budget-=(right-left+1)*(top-bottom+1);
      if(budget<0)throw Error("Too many overlapping faces. Select a single scan.");
      for(let j=bottom;j<=top;j++)for(let k=left;k<=right;k++){
        const s=((k-x)*q-(j-y)*p)/det,r=((j-y)*u-(k-x)*v1)/det;
        if(s< -1e-8||r< -1e-8||s+r>1+1e-8)continue;
        const level=xyz[a+2]+s*(xyz[b+2]-xyz[a+2])+r*(xyz[c+2]-xyz[a+2]);
        const id=j*w+k;
        if(!columns[id])covered++;
        columns[id]=Math.max(columns[id],level);
      }
    }
    if(covered<9)throw Error("Too little projected scan area. Check the bite axis and sampling pitch.");
    return columns;
  }

  function support(columns,w,ledge){
    // One sampling-cell ledge supports the scan edge and narrow dropouts.
    const raw=columns.slice();
    for(let i=w+1;i<columns.length-w-1;i++)if(raw[i]){
      for(let j=i-w;j<=i+w;j+=w)for(let k=j-1;k<=j+1;k++)
        if(!columns[k])columns[k]=ledge;
    }
    // Checkerboard occupancy on an XY cell would create an edge shared
    // by four faces. Raise the shallower notch to join the diagonal pair.
    // Solid columns sharing a bottom cannot have this ambiguity in XZ/YZ.
    for(let pass=0;pass<64;pass++){
      let changed=false;
      for(let i=w+1;i<columns.length-w-1;i++){
        const a=i,b=i+1,c=i+w,d=c+1;
        const lowAD=Math.min(columns[a],columns[d]),lowBC=Math.min(columns[b],columns[c]);
        if(Math.floor(lowAD)>Math.max(columns[b],columns[c])){
          columns[columns[b]>=columns[c]?b:c]=lowAD;changed=true;
        }else if(Math.floor(lowBC)>Math.max(columns[a],columns[d])){
          columns[columns[a]>=columns[d]?a:d]=lowBC;changed=true;
        }
      }
      if(!changed)return;
    }
    throw Error("Ambiguous scan boundary. Review the orientation or increase the sampling pitch.");
  }

  function faceCount(columns,w){
    // Surface nets emit two triangles per sign-changing grid edge. Count
    // those edges before allocating a volume or generating a dense mesh.
    let crossings=0;
    for(let i=w+1;i<columns.length;i++){
      const top=Math.floor(columns[i]),count=Math.max(0,top-1);
      if(count)crossings+=2;
      crossings+=Math.abs(count-Math.max(0,Math.floor(columns[i-1])-1))+
        Math.abs(count-Math.max(0,Math.floor(columns[i-w])-1));
    }
    return 2*crossings;
  }
  function connected(columns,w){
    const queue=new Uint32Array(columns.length),seen=new Uint8Array(columns.length);
    queue[0]=columns.findIndex(x=>x>0);seen[queue[0]]=1;
    let count=1;
    for(let i=0;i<count;i++){
      const id=queue[i];
      for(const j of [id+1,id-1,id+w,id-w])if(columns[j]&&!seen[j]){
        queue[count++]=j;seen[j]=1;
      }
    }
    if(columns.some((x,i)=>x&&!seen[i]))
      throw Error("The scan projects to separate islands. Use one continuous arch for the cast.");
  }

  function volume(columns,dims,origin,pitch,dz){
    const plane=columns.length,data=new Float32Array(plane*dims[2]).fill(-1);
    for(let i=0;i<plane;i++){
      const level=columns[i];
      if(!level)continue;
      // Keep every crossing away from exact grid corners. This bounds
      // the effect of rounding to float32 at the cost of sub-cell detail.
      for(let k=2;k<=Math.ceil(level);k++){
        const d=level-k;
        data[i+k*plane]=Math.sign(d||1)*Math.max(.125,Math.min(1,Math.abs(d)));
      }
      // Even a shallow ledge on a tall scan must cross at k=1.5.
      data[i+plane]=-data[i+2*plane];
    }
    return {dims,origin,basis:[[pitch,0,0],[0,pitch,0],[0,0,dz]],data};
  }

  function generate(mesh,{base=3,pitch=.25}={}){
    if(!Number.isFinite(base)||base<1||base>12)throw Error("Choose a cast base from 1 to 12 mm.");
    if(!Number.isFinite(pitch)||pitch<.15||pitch>1)throw Error("Choose a pitch from 0.15 to 1 mm.");
    const {lo,hi,span}=bounds(mesh),floorZ=lo[2]-base;
    const ceilPitch=x=>Math.ceil(x*100)/100;
    pitch=Math.max(pitch,ceilPitch(Math.max(span[0],span[1])/250),ceilPitch((span[2]+base)/250));
    for(let pass=0;pass<5;pass++){
      const dz=Math.min(pitch,Math.max(base/2,(span[2]+base)/250));
      const w=Math.ceil(span[0]/pitch)+7,h=Math.ceil(span[1]/pitch)+7;
      const d=Math.ceil((span[2]+base)/dz)+5;
      const origin=[(lo[0]+hi[0]-(w-1)*pitch)/2,(lo[1]+hi[1]-(h-1)*pitch)/2,floorZ-1.5*dz];
      const columns=project(mesh,w,h,origin,pitch,dz);
      support(columns,w,1.5+base/dz);
      const faces=faceCount(columns,w);
      if(faces>maxFaces){
        pitch=ceilPitch(pitch*Math.sqrt(faces/maxFaces)*1.05);
        continue;
      }
      connected(columns,w);
      const scan=volume(columns,[w,h,d],origin,pitch,dz);
      const native=rust?.surface(scan,0,()=>0);
      if(native)rust.reset();
      const output=native||surface.extract(scan,0);
      if(output.triangles.length!==faces*3)throw Error("Incomplete cast surface. Check the input scan.");
      const cast=surface.fromTriangles(output.vertices,output.triangles,[222,215,194]);
      return {kind:"cast",mesh:cast,pitch,base,floorZ,engine:native?"Rust":"JS"};
    }
    throw Error("This scan is too complex for a single cast. Choose a smaller area.");
  }
  return Object.freeze({generate});
})();
if(typeof module!=="undefined")module.exports=CadCast;
