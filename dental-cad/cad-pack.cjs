"use strict";
// Rebuild the two optional teaching libraries from the original DenCT
// public/sample-io PLY files. No voxel data, predictions or client studies
// go into a library. Run with node cad-pack.cjs [sample-dir] [output-dir].
const path=require("node:path"),fs=require("node:fs"),zlib=require("node:zlib");
const {createHash}=require("node:crypto");
const Import=require("./cad-import"),Crown=require("./cad-crown"),Surface=require("./surface");
const license=`MIT License

Copyright (c) 2026 Zoltán Dul

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;
const upstream="https://github.com/ZoliQua/Dental-CBCT-Viewer/tree/325103206c216042d1c1c627712e6e5e4457f883/public/sample-io";
const study=process.env.OYUDENT_DENCT||"C:/workspace/oyudent-example";
const target="C:/workspace/oyudent-cad-release";
const hashes={
  upper:"9790ae534b0f1afc315323b60971d91c0b6eb975dfb610f92f5671db20370650",
  lower:"2053592b0e2d781b59788141f9c6b9b0d44346c96c2207fdbdfa44abc48ec2e6"
};

// Estimated teaching labels only. The native XY sites were selected using
// the archived study's crown correspondences. The tangent defines local X,
// and -Y points toward the visible facial side. Each entry contains the
// FDI label, XY in mm, crop width and depth, angle in degrees, and local
// top-of-tooth Z estimate after orientation. These are open surface crops.
const regions={
  lower:[
    [31,6.67,-18.60,4.6,4.7,2,5.29],
    [32,11.64,-17.78,5.2,4.9,18,4.94],
    [33,17.35,-15.16,6.1,5.8,32,3.58],
    [34,22.85,-10.73,6.8,6.8,66,2.20],
    [38,32.84,18.87,9.7,7.0,71,3.57],
    [41,1.81,-18.10,4.8,4.5,-12,5.63],
    [42,-3.40,-16.43,5.7,4.6,-37,5.52],
    [43,-7.12,-11.47,5.9,5.8,-52,4.45],
    [44,-11.43,-6.27,6.2,6.7,-65,2.40],
    [47,-19.39,14.32,9.1,10.3,-70,2.09],
    [48,-22.61,23.65,9.8,9.2,-71,4.15]
  ],
  upper:[
    [11,-1.32,-21.81,8.1,6.3,-32,-2.38],
    [13,-11.48,-10.66,7.2,7.5,-59,-1.04],
    [14,-12.45,-3.50,6.5,8.3,-82,-.33],
    [15,-13.51,3.87,6.5,8.9,-81,.54],
    [16,-15.12,12.60,10.1,10.6,-74,.07],
    [17,-18.66,21.99,9.5,10.4,-69,-.33],
    [21,7.33,-22.67,8.1,6.3,23,-2.22],
    [23,19.99,-12.45,7.5,8.0,48,-1.74],
    [24,22.46,-5.67,7.0,8.8,69,.13],
    [25,25.17,1.33,6.9,8.7,74,.69],
    [26,27.26,11.38,10.3,10.8,79,.57],
    [28,29.51,23.82,9.2,7.8,80,.76]
  ]
};
const toothNames=["","Central incisor","Lateral incisor","Canine","First premolar","Second premolar",
  "First molar","Second molar","Third molar"];
function original(side,dir=study){
  if(!Object.hasOwn(hashes,side))throw Error("Unknown study arch.");
  const name=side+"-jaw.ply",compressed=fs.readFileSync(path.join(dir,name+".gz"));
  if(createHash("sha256").update(compressed).digest("hex")!==hashes[side])
    throw Error("Unexpected DenCT PLY file. Check "+name+".gz.");
  const raw=Import.read(zlib.gunzipSync(compressed),name).mesh;
  return side==="upper"?Import.orient(raw,"-Z"):raw;
}

// Each triangle remains an actual, unscaled scanner triangle. Filter
// peripheral slivers or nearby anatomy by retaining only the largest
// edge-connected patch. There are no artificial caps or filled holes.
function largest(t,n){
  const adjacent=new Map(),parent=Int32Array.from({length:t.length/3},(_,i)=>i);
  const root=i=>{while(i!==parent[i]){parent[i]=parent[parent[i]];i=parent[i]}return i};
  for(let i=0;i<t.length;i++){
    const a=t[i],b=t[i%3===2?i-2:i+1],f=Math.floor(i/3);
    const key=Math.min(a,b)*n+Math.max(a,b),other=adjacent.get(key);
    if(other===undefined)adjacent.set(key,f);
    else parent[root(f)]=root(other);
  }
  const groups=new Map();
  let best=[];
  for(let i=0;i<t.length;i+=3){
    const r=root(i/3);
    if(!groups.has(r))groups.set(r,[]);
    const face=groups.get(r);
    face.push(t[i],t[i+1],t[i+2]);
    if(face.length>best.length)best=face;
  }
  return best;
}

function crop(mesh,[fdi,cx,cy,width,depth,angle,peak]){
  const {vertices:v,triangles:t}=mesh,c=Math.cos(angle*Math.PI/180),s=Math.sin(angle*Math.PI/180);
  const local=new Float64Array(v.length),mask=new Uint8Array(v.length/3);
  for(let i=0;i<v.length;i+=3){
    const dx=v[i]-cx,dy=v[i+1]-cy,x=dx*c+dy*s,y=dy*c-dx*s,z=v[i+2]-peak;
    if(z< -4.1||z>1.1||(2*x/width)**6+(2*y/depth)**6>1)continue;
    mask[i/3]=1;
    local[i]=x;local[i+1]=y;local[i+2]=z;
  }
  const candidates=[];
  for(let i=0;i<t.length;i+=3){
    const a=t[i],b=t[i+1],d=t[i+2];
    if(mask[a]&&mask[b]&&mask[d])candidates.push(a,b,d);
  }
  const patch=largest(candidates,mask.length);
  if(patch.length<90)throw Error("Too few connected triangles for "+fdi);
  const ids=new Map(),positions=[],indices=[];
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  for(const id of patch){
    if(!ids.has(id)){
      ids.set(id,ids.size);
      for(let k=0;k<3;k++){
        const q=local[3*id+k];
        positions.push(q);lo[k]=Math.min(lo[k],q);hi[k]=Math.max(hi[k],q);
      }
    }
    indices.push(ids.get(id));
  }
  for(let i=0;i<positions.length;i++)positions[i]-=(lo[i%3]+hi[i%3])/2;
  const out=Surface.fromTriangles(positions,indices,[240,228,204]);
  Crown.reference(out);
  return {fdi,label:toothNames[fdi%10],mesh:out};
}

function items(side,dir=study){
  const scan=original(side,dir);
  return regions[side].map(region=>crop(scan,region));
}

function make(side,dir=study){
  const library=require("./cad-library");
  const name=side==="upper"?"Upper":"Lower";
  const source="DenCT by Zoltán Dul (2026), "+side+"-jaw.ply.gz. "+upstream+
    ". Cropped and reoriented surface patches in mm. FDI labels are estimates for teaching only. Not for clinical use or fabrication.";
  const pack=library.create("DenCT · "+name+" study",items(side,dir),{source,license});
  return pack;
}
function build(side,dir=study,out=target){
  const library=require("./cad-library"),name=side==="upper"?"Upper":"Lower";
  const pack=make(side,dir),source=pack.source;
  const data=library.encode(pack),check=library.decode(data);
  if(check.items.length!==regions[side].length||check.source!==source||check.license!==license)
    throw Error("Incomplete anatomy library.");
  fs.mkdirSync(out,{recursive:true});
  const file=path.join(out,"Oyudent-"+name+"-Study.oylib");
  fs.writeFileSync(file,data);
  const saved=library.decode(fs.readFileSync(file));
  return {file,count:saved.items.length,bytes:data.byteLength,fdi:saved.items.map(item=>item.fdi)};
}
if(require.main===module){
  for(const side of ["upper","lower"])console.log(build(side,process.argv[2],process.argv[3]));
}
module.exports={crop,items,build,make};
