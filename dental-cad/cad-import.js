"use strict";
// Full-resolution scan import for the CAD workspace. Files already use mm.
// No recentering, rescaling, texture fetches or point-cloud triangulation.
const CadImport=(()=>{
  const limits=Object.freeze({bytes:128*1024*1024,vertices:2000000,triangles:2000000,polygon:128});
  const check=(ok,message)=>{if(!ok)throw Error(message)};
  const number=s=>{
    check(s?.length<=64&&/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s)&&
      Number.isFinite(+s),"Invalid numeric scan data.");
    return +s;
  };
  // Bound both the decoded text and each record, including when an incorrect
  // extension sends a binary stream through one of the ASCII parsers.
  function* lines(bytes){
    const decoder=new TextDecoder(),chunk=65536;
    let tail="";
    for(let i=0;i<bytes.length;i+=chunk){
      const text=tail+decoder.decode(bytes.subarray(i,i+chunk),{stream:i+chunk<bytes.length});
      const rows=text.split(/[\r\n]+/);
      tail=rows.pop();
      for(const line of rows){
        check(line.length<=chunk,"Scan record too long.");
        if(line.trim())yield line.trim();
      }
      check(tail.length<=chunk,"Scan record too long.");
    }
    if(tail.trim())yield tail.trim();
  }
  function grow(a,cap){
    const next=new a.constructor(Math.min(3*cap,a.length*2));
    next.set(a);return next;
  }
  function builder(){
    let v=new Float32Array(3*2048),t=new Uint32Array(3*2048),rgb=null,scale=1;
    let vertices=0,faces=0,work=0;
    function vertex(x,y,z,color=null,colorScale=0){
      check(vertices<limits.vertices,"Scan exceeds 2,000,000 vertices.");
      check(Math.max(Math.abs(x),Math.abs(y),Math.abs(z))<1e5,"Invalid scan coordinates. Use millimetres.");
      const i=3*vertices;
      if(i===v.length){
        v=grow(v,limits.vertices);
        if(rgb)rgb=grow(rgb,limits.vertices);
      }
      v[i]=x;v[i+1]=y;v[i+2]=z;
      if(color){
        if(!rgb)rgb=new Float32Array(v.length).fill(-1);
        for(let k=0;k<3;k++){
          check(color[k]>=0&&color[k]<=(colorScale||255),"Invalid scan vertex color.");
          if(!colorScale&&color[k]>1)scale=255;
          rgb[i+k]=color[k]/(colorScale||1);
        }
      }else if(rgb)rgb.fill(-1,i,i+3);
      return vertices++;
    }
    function triangle(a,b,c){
      check(faces<limits.triangles,"Scan exceeds 2,000,000 triangles.");
      const i=3*faces++;
      if(i===t.length)t=grow(t,limits.triangles);
      t[i]=a;t[i+1]=b;t[i+2]=c;
    }
    function polygon(ids){
      const n=ids.length;
      check(n>=3&&n<=limits.polygon,"Expected 3 to 128 indices per face.");
      for(const i of ids)check(Number.isInteger(i)&&i>=0&&i<vertices,"Invalid scan face index.");
      if(n===3)return triangle(ids[0],ids[1],ids[2]);
      // Clip ears in the dominant projection. A plain triangle fan can fill
      // space outside a concave boundary on an imported die.
      const area=[0,0,0];
      for(let i=0;i<n;i++){
        const a=3*ids[i],b=3*ids[(i+1)%n];
        for(let k=0;k<3;k++){
          const u=(k+1)%3,w=(k+2)%3;
          area[k]+=v[a+u]*v[b+w]-v[a+w]*v[b+u];
        }
      }
      const axis=area.map(Math.abs).indexOf(Math.max(...area.map(Math.abs)));
      const sign=Math.sign(area[axis]),u=(axis+1)%3,w=(axis+2)%3;
      const side=(a,b,c)=>sign*((v[3*b+u]-v[3*a+u])*(v[3*c+w]-v[3*a+w])-
        (v[3*b+w]-v[3*a+w])*(v[3*c+u]-v[3*a+u]));
      while(ids.length>3){
        const m=ids.length;
        let found=false;
        for(let i=0;i<m&&!found;i++){
          work+=m;
          check(work<=50000000,"Complex scan polygons. Export a triangulated mesh.");
          const a=ids[i],b=ids[(i+1)%m],c=ids[(i+2)%m];
          if(side(a,b,c)<=0)continue;
          if(ids.some(p=>p!==a&&p!==b&&p!==c&&side(a,b,p)>=0&&side(b,c,p)>=0&&side(c,a,p)>=0))continue;
          triangle(a,b,c);ids.splice((i+1)%m,1);found=true;
        }
        check(found,"Cannot triangulate scan polygon.");
      }
      triangle(ids[0],ids[1],ids[2]);
    }
    function finish(){
      // Remove only zero-area triangles and unreferenced vertices. Compute
      // area-weighted normals without trusting the scanner's facet normals.
      const used=new Uint32Array(vertices),sums=new Float32Array(vertices*3);
      let end=0;
      for(let i=0;i<faces*3;i+=3){
        const a=3*t[i],b=3*t[i+1],c=3*t[i+2];
        const x=v[b]-v[a],y=v[b+1]-v[a+1],z=v[b+2]-v[a+2];
        const r=v[c]-v[a],s=v[c+1]-v[a+1],h=v[c+2]-v[a+2];
        const nx=y*h-z*s,ny=z*r-x*h,nz=x*s-y*r;
        if(!nx&&!ny&&!nz)continue;
        for(let j=i;j<i+3;j++){
          const id=t[j],k=id*3;
          used[id]=1;t[end++]=id;
          sums[k]+=nx;sums[k+1]+=ny;sums[k+2]+=nz;
        }
      }
      check(end,"No usable scan triangles. Export a mesh with faces.");
      let size=0;
      for(let i=0;i<vertices;i++)if(used[i]){
        used[i]=size/3;
        const j=i*3,length=Math.hypot(sums[j],sums[j+1],sums[j+2])||1;
        for(let k=j;k<j+3;k++,size++){
          v[size]=v[k];sums[size]=sums[k]/length;
          if(rgb)rgb[size]=rgb[k]<0?1:rgb[k]/scale;
        }
      }
      for(let i=0;i<end;i++)t[i]=used[t[i]];
      const exact=(a,n)=>a.length===n?a:a.slice(0,n);
      const mesh={vertices:exact(v,size),triangles:exact(t,end),normals:exact(sums,size)};
      if(rgb)mesh.rgb=exact(rgb,size);
      return {mesh,skipped:faces-end/3,reduced:false};
    }
    return {vertex,triangle,polygon,finish,get vertices(){return vertices},get positions(){return v}};
  }
  function stl(bytes,out){
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
    const count=bytes.length>=84?view.getUint32(80,true):0;
    const binary=84+50*count===bytes.length;
    const error="Invalid or truncated STL. Check the triangle count and file format.";
    if(binary)check(count<=limits.triangles,"STL exceeds 2,000,000 triangles.");
    else check(!bytes.includes(0),error);
    // Weld only identical float32 coordinates. Treat both signs of zero
    // equally. Typed collision chains avoid millions of string keys.
    const estimate=binary?count:bytes.length/140;
    const buckets=new Uint32Array(2**Math.ceil(Math.log2(Math.max(1024,estimate))));
    const next=new Uint32Array(Math.min(limits.vertices,binary?3*count:bytes.length>>3));
    const xyz=new Float32Array(3),bits=new Uint32Array(xyz.buffer);
    function index(x,y,z){
      xyz[0]=x;xyz[1]=y;xyz[2]=z;
      for(let i=0;i<3;i++)if(xyz[i]===0)xyz[i]=0;
      let h=Math.imul(bits[0],73856093)^Math.imul(bits[1],19349663)^Math.imul(bits[2],83492791);
      h=Math.imul(h^(h>>>16),0x45d9f3b);
      const key=(h^(h>>>16))&(buckets.length-1),v=out.positions;
      let checks=0;
      for(let p=buckets[key];p;p=next[p-1]){
        const j=3*(p-1);
        if(v[j]===xyz[0]&&v[j+1]===xyz[1]&&v[j+2]===xyz[2])return p-1;
        check(++checks<1024,"STL needs re-indexing. Export OBJ or PLY.");
      }
      const id=out.vertex(xyz[0],xyz[1],xyz[2]);
      next[id]=buckets[key];buckets[key]=id+1;return id;
    }
    if(binary){
      const point=i=>index(view.getFloat32(i,true),view.getFloat32(i+4,true),view.getFloat32(i+8,true));
      for(let i=96;i<bytes.length;i+=50)out.triangle(point(i),point(i+12),point(i+24));
      return;
    }
    let state=0,face=[];
    for(const line of lines(bytes)){
      const row=line.toLowerCase().split(/\s+/),word=row[0];
      if(!state&&(word==="solid"||word==="endsolid"))continue;
      if(state===0)check(word==="facet",error);
      else if(state===1)check(word==="outer"&&row[1]==="loop",error);
      else if(state<=4){
        check(word==="vertex"&&row.length===4,error);
        face.push(index(number(row[1]),number(row[2]),number(row[3])));
      }else if(state===5)check(word==="endloop",error);
      else{
        check(word==="endfacet",error);
        out.triangle(...face);face=[];
      }
      state=(state+1)%7;
    }
    check(!state,error);
  }
  function obj(bytes,out){
    for(const line of lines(bytes)){
      const row=line.split("#",1)[0].trim().split(/\s+/);
      if(row[0]==="v"){
        check([4,5,7,8].includes(row.length),"Expected OBJ vertices with XYZ and optional RGB.");
        out.vertex(number(row[1]),number(row[2]),number(row[3]),row.length>=7?row.slice(4,7).map(number):null);
      }else if(row[0]==="f"){
        out.polygon(row.slice(1).map(token=>{
          check(/^[+-]?\d+(?:\/[+-]?\d*)?(?:\/[+-]?\d+)?$/.test(token),"Invalid OBJ face.");
          const n=parseInt(token,10);
          return n<0?out.vertices+n:n-1;
        }));
      }
    }
  }
  const types=new Map();
  for(const [name,type] of Object.entries({char:"Int8",uchar:"Uint8",short:"Int16",ushort:"Uint16",
    int:"Int32",uint:"Uint32",float:"Float32",double:"Float64"})){
    const bits=+type.match(/\d+/)[0],integer=!type.startsWith("Float"),signed=type.startsWith("Int");
    const field={bytes:bits/8,get:"get"+type,integer,min:signed?-(2**(bits-1)):0,max:2**(bits-Number(signed))-1};
    types.set(name,field);types.set(type.toLowerCase(),field);
  }
  function ply(bytes,out){
    // A single-byte decoder keeps offsets correct even for non-ASCII comments.
    const prefix=new TextDecoder("latin1").decode(bytes.subarray(0,65536));
    const header=prefix.match(/^ply[ \t]*\r?\n[\s\S]*?\n[ \t]*end_header[ \t]*\r?\n/);
    check(header,"Invalid PLY header (64 KiB maximum).");
    const elements=[];
    let format,current;
    for(const line of header[0].trim().split(/\r?\n/)){
      const [tag,a,b,c,d]=line.trim().split(/\s+/);
      if(tag==="format"){
        check(!format&&b==="1.0"&&["ascii","binary_little_endian","binary_big_endian"].includes(a),
          "Unsupported PLY format.");
        format=a;
      }else if(tag==="element"){
        const count=number(b);
        check(a&&!elements.some(e=>e.name===a)&&Number.isInteger(count)&&count>=0&&count<=limits.vertices,
          "Invalid PLY element or count (2,000,000 maximum).");
        current={name:a,count,props:[]};elements.push(current);
      }else if(tag==="property"){
        const list=a==="list",name=list?d:b,type=types.get(list?c:a),length=list?types.get(b):null;
        check(current&&type&&name&&(!list||length?.integer)&&!current.props.some(p=>p.name===name),
          "Invalid PLY property.");
        current.props.push({name,type,length});
      }
    }
    const vi=elements.findIndex(e=>e.name==="vertex"),fi=elements.findIndex(e=>e.name==="face");
    check(format&&vi>=0&&fi>vi,"PLY must contain vertices followed by faces.");
    const fields=elements[vi].props;
    const xyz=["x","y","z"].map(k=>fields.findIndex(p=>p.name===k&&!p.length));
    check(!xyz.includes(-1),"PLY is missing XYZ coordinates.");
    const rgb=["red","green","blue"].map(k=>fields.findIndex(p=>p.name===k&&!p.length));
    const colored=!rgb.includes(-1),colorType=colored&&fields[rgb[0]].type;
    const colorScale=colorType?.integer&&colorType.max<=65535?colorType.max:0;
    const face=elements[fi].props.find(p=>["vertex_indices","vertex_index"].includes(p.name));
    check(face?.length&&face.type.integer,"PLY is missing a face index list.");
    const ascii=format==="ascii",little=format==="binary_little_endian";
    let offset=header[0].length,col=0,row;
    const rows=ascii?lines(bytes.subarray(offset)):null,view=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
    function scalar(type){
      if(!ascii){
        check(offset+type.bytes<=view.byteLength,"Truncated binary PLY data.");
        const x=view[type.get](offset,little);offset+=type.bytes;return x;
      }
      const x=number(row[col++]);
      check(!type.integer||Number.isInteger(x)&&x>=type.min&&x<=type.max,"Invalid PLY integer.");
      return x;
    }
    for(const element of elements){
      const {props,count}=element,values=[];
      check(!count||props.length,"Empty PLY element definition.");
      for(let i=0;i<count;i++){
        if(ascii){
          row=rows.next().value?.split(/\s+/);col=0;
          check(row,"Truncated ASCII PLY data.");
        }
        for(let j=0;j<props.length;j++){
          const p=props[j];
          if(!p.length){values[j]=scalar(p.type);continue}
          const n=scalar(p.length);
          check(n>=0&&n<=(p===face?limits.polygon:4096),"Invalid PLY list length.");
          if(p===face)out.polygon(Array.from({length:n},()=>scalar(p.type)));
          else for(let k=0;k<n;k++)scalar(p.type);
        }
        if(ascii)check(col===row.length,"Unexpected PLY record length.");
        if(element.name==="vertex")out.vertex(values[xyz[0]],values[xyz[1]],values[xyz[2]],
          colored?rgb.map(k=>values[k]):null,colorScale);
      }
    }
    check(ascii?rows.next().done:offset===bytes.length,"Unexpected trailing PLY data.");
  }
  function read(buffer,filename){
    const format=String(filename).split(".").pop().toLowerCase();
    check(["stl","obj","ply"].includes(format),"Choose an STL, OBJ or PLY mesh.");
    check(buffer?.byteLength>0&&buffer.byteLength<=limits.bytes,"Choose a nonempty scan up to 128 MiB.");
    const bytes=ArrayBuffer.isView(buffer)?new Uint8Array(buffer.buffer,buffer.byteOffset,buffer.byteLength):
      new Uint8Array(buffer);
    const out=builder();
    ({stl,obj,ply})[format](bytes,out);
    return {format,...out.finish()};
  }
  // Same axis order as RestorationStudio.workingFrame. A reflection changes
  // handedness, so swap two triangle indices to keep outward normals outward.
  function axes(axis){
    check(/^[-+][XYZ]$/.test(axis),"Select a valid bite axis.");
    const w="XYZ".indexOf(axis[1]),sign=axis[0]==="-"?-1:1;
    return {u:w===0?1:0,v:w===2?1:2,w,sign,flip:(w===1)!==(sign<0)};
  }
  function orient(mesh,axis){
    const {u,v,w,sign,flip}=axes(axis);
    function transform(a){
      const result=new Float32Array(a.length);
      for(let i=0;i<a.length;i+=3){
        result[i]=a[i+u];result[i+1]=a[i+v];result[i+2]=sign*a[i+w];
      }
      return result;
    }
    const triangles=Uint32Array.from(mesh.triangles);
    if(flip)for(let i=0;i<triangles.length;i+=3){
      const b=triangles[i+1];triangles[i+1]=triangles[i+2];triangles[i+2]=b;
    }
    const out={...mesh,vertices:transform(mesh.vertices),triangles};
    if(mesh.normals)out.normals=transform(mesh.normals);
    return out;
  }
  function native(axis){
    const {u,v,w,sign}=axes(axis);
    return ([x,y,z])=>{
      const p=[];p[u]=x;p[v]=y;p[w]=sign*z;return p;
    };
  }
  return Object.freeze({read,orient,native,limits});
})();
if(typeof module!=="undefined")module.exports=CadImport;
