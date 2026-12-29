"use strict";

// Decoder for the bundled DenCT example only. Generic user imports stay in Oral.read.
const PairedArch=(()=>{
  const surface=typeof module==="undefined"?Surface:require("./surface");
  const headerLimit=4096,vertexLimit=50000,faceLimit=100000;
  const vertexStride=24,faceStride=13;

  function registrationFor(transform){
    const invalid=()=>{throw Error("Invalid example arch registration.")};
    if(!(Array.isArray(transform)||ArrayBuffer.isView(transform)) || transform.length!==16)invalid();
    // Keep a fixed copy. The input is a column-major, rigid local-to-study transform.
    const m=Array.from(transform);
    if(!m.every(v=>Number.isFinite(v) && Math.abs(v)<=1000) ||
       m[3]!==0 || m[7]!==0 || m[11]!==0 || m[15]!==1)invalid();
    const [a,b,c]=[0,4,8].map(i=>m.slice(i,i+3));
    const dot=(u,v)=>u[0]*v[0]+u[1]*v[1]+u[2]*v[2];
    const cross=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
    // The published coefficients are rounded to six decimals.
    if([a,b,c].some(axis=>Math.abs(dot(axis,axis)-1)>1e-4) ||
       Math.abs(dot(a,b))>1e-4 || cross.some((v,k)=>Math.abs(v-c[k])>1e-4))invalid();
    return ([x,y,z])=>[
      m[0]*x+m[4]*y+m[8]*z+m[12],
      m[1]*x+m[5]*y+m[9]*z+m[13],
      m[2]*x+m[6]*y+m[10]*z+m[14]
    ];
  }

  function decode(buffer,transform,key){
    if(key!=="upper" && key!=="lower")throw Error("Unknown example arch.");
    const registration=registrationFor(transform);
    const view=new DataView(buffer);
    if(view.byteLength>headerLimit+vertexStride*vertexLimit+faceStride*faceLimit)
      throw Error("Example arch exceeds the size limit.");
    const prefix=String.fromCharCode(...new Uint8Array(buffer,0,Math.min(headerLimit,view.byteLength)));
    const header=prefix.match(/^ply\r?\n(?:[ -~]*\r?\n)*?end_header\r?\n/)?.[0];
    if(!header)throw Error("Invalid example PLY header.");
    const lines=header.trimEnd().split(/\r?\n/).filter(line=>!line.startsWith("comment "));
    const n=Number(/^element vertex (\d+)$/.exec(lines[2])?.[1]);
    const faces=Number(/^element face (\d+)$/.exec(lines[9])?.[1]);
    if(lines.length!==12 || lines[1]!=="format binary_little_endian 1.0" ||
       ["x","y","z","nx","ny","nz"].some((name,i)=>lines[3+i]!=="property float "+name) ||
       lines[10]!=="property list uchar int vertex_indices")
      throw Error("Unsupported example PLY layout.");
    if(!(n>=3 && n<=vertexLimit && faces>=1 && faces<=faceLimit) ||
       header.length+n*vertexStride+faces*faceStride!==view.byteLength)
      throw Error("Invalid example PLY counts or length.");

    const vertices=new Float32Array(n*3),triangles=new Uint32Array(faces*3);
    const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
    const points=new Array(n);
    let offset=header.length;
    for(let i=0;i<n;i++,offset+=vertexStride){
      const point=[];
      for(let k=0;k<3;k++){
        const value=view.getFloat32(offset+4*k,true);
        if(!Number.isFinite(value) || Math.abs(value)>1000 ||
           !Number.isFinite(view.getFloat32(offset+12+4*k,true)))
          throw Error("Invalid example PLY vertex.");
        vertices[3*i+k]=value;
        point.push(value);
        min[k]=Math.min(min[k],value);
        max[k]=Math.max(max[k],value);
      }
      points[i]=point;
    }
    for(let i=0;i<faces;i++,offset+=faceStride){
      if(view.getUint8(offset)!==3)throw Error("Expected triangular example PLY faces.");
      const a=view.getUint32(offset+1,true),b=view.getUint32(offset+5,true),c=view.getUint32(offset+9,true);
      if(a>=n || b>=n || c>=n || a===b || b===c || c===a)
        throw Error("Invalid example PLY triangle indices.");
      const x=points[b][0]-points[a][0],y=points[b][1]-points[a][1],z=points[b][2]-points[a][2];
      const u=points[c][0]-points[a][0],v=points[c][1]-points[a][1],w=points[c][2]-points[a][2];
      if(y*w===z*v && z*u===x*w && x*v===y*u)throw Error("Degenerate example PLY triangle.");
      triangles[3*i]=a;triangles[3*i+1]=b;triangles[3*i+2]=c;
    }
    const center=min.map((v,k)=>(v+max[k])/2);
    const extent=Math.hypot(...max.map((v,k)=>v-min[k]));
    if(!extent)throw Error("Empty example PLY surface.");
    // Keep the source mesh in local millimetres. CaseLayers applies registration
    // once to the full geometry, while the scan overlay consumes aligned points.
    return {
      educational:true,label:"DenCT "+key+" sample · supplied registration",
      points,center,extent,registration,aligned:points.map(registration),
      mesh:surface.fromTriangles(vertices,triangles,[253,238,212]),reduced:false
    };
  }

  return {decode};
})();
if(typeof module!=="undefined")module.exports=PairedArch;
else globalThis.PairedArch=PairedArch;
