// Render the same four treatment bays as the interactive demo. Node 22+.
const R=require('../web/hub/renderer.js'),S=require('../web/hub/scene.js');
const {crc32,deflateSync}=require('node:zlib'),fs=require('node:fs'),path=require('node:path');
const width=850,height=640;
const raw=R.raster(S.clinic(),R.camera(width*2,height*2,.47,.75,1.035));
const b=Buffer.alloc(height*(1+width*4));
let i=0;
for(let y=0;y<height;y++){
 i++;
 for(let x=0;x<width;x++){
  const p=(y*width*4+x*2)*4;
  for(let c=0;c<4;c++)b[i++]=Math.round((raw[p+c]+raw[p+c+4]+raw[p+c+width*8]+raw[p+c+width*8+4])/4);
 }
}
const u32=n=>{const buf=Buffer.alloc(4);buf.writeUInt32BE(n);return buf};
const chunk=(tag,payload)=>{const bytes=Buffer.concat([Buffer.from(tag),payload]);return Buffer.concat([u32(payload.length),bytes,u32(crc32(bytes))])};
fs.writeFileSync(path.join(__dirname,'../web/hub/clinic.png'),Buffer.concat([
 Buffer.from('89504e470d0a1a0a','hex'),
 chunk('IHDR',Buffer.concat([u32(width),u32(height),Buffer.from([8,6,0,0,0])])),
 chunk('IDAT',deflateSync(b)),chunk('IEND',Buffer.alloc(0))
]));
