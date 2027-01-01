// Local fiscal receipt rendering. No link conversion, network, cache or shared
// pairing/certificate entry point. QR Model 2 byte mode, error correction M.
(function(root){
'use strict';
// Version, total data bytes, number of RS blocks, parity per block, alignment positions.
const layouts=[
  [4,64,2,18,[6,26]],             [6,108,4,16,[6,34]],
  [8,154,4,22,[6,24,42]],         [10,216,5,26,[6,28,50]],
  [12,290,8,22,[6,32,58]],        [13,334,9,22,[6,34,62]],
  [16,453,10,28,[6,26,50,74]],    [20,669,16,26,[6,34,62,90]]
];
function multiply(a,b){
  let product=0;
  while(b){
    if(b&1)product^=a;
    b>>=1;
    a=(a<<1)^((a&128)?0x11d:0);
  }
  return product;
}
function codewords(value,[version,capacity,blocks,ecc]){
  // A four-bit mode, 8 or 16 length bits, the bytes and a 4-bit terminator.
  const data=version<10?[0x40|(value.length>>4)]:
    [0x40|(value.length>>12),(value.length>>4)&255];
  let low=value.length&15;
  for(const ch of value){
    const byte=ch.charCodeAt(0);
    data.push((low<<4)|(byte>>4));
    low=byte&15;
  }
  data.push(low<<4);
  for(let i=0;data.length<capacity;i++)data.push(i%2?0x11:0xec);
  const polynomial=[1];
  let power=1;
  for(let n=0;n<ecc;n++){
    polynomial.push(0);
    for(let i=n+1;i>0;i--)polynomial[i]^=multiply(polynomial[i-1],power);
    power=multiply(power,2);
  }
  const groups=[],checks=[],short=Math.floor(capacity/blocks);
  let offset=0;
  for(let i=0;i<blocks;i++){
    const size=short+Number(i>=blocks-capacity%blocks);
    const group=data.slice(offset,offset+size),parity=Array(ecc).fill(0);
    offset+=size;
    for(const byte of group){
      const lead=byte^parity.shift();parity.push(0);
      for(let j=0;j<ecc;j++)parity[j]^=multiply(lead,polynomial[j+1]);
    }
    groups.push(group);checks.push(parity);
  }
  const interleaved=[];
  for(const list of [groups,checks])
    for(let k=0;k<list[list.length-1].length;k++)
      for(const group of list)if(k<group.length)interleaved.push(group[k]);
  return interleaved;
}
function bch(value,degree,poly){
  let rest=value<<degree;
  for(let i=degree+5;i>=degree;i--)if((rest>>>i)&1)rest^=poly<<(i-degree);
  return (value<<degree)|rest;
}
const masks=[
  (x,y)=>(x+y)%2, (x,y)=>y%2, x=>x%3, (x,y)=>(x+y)%3,
  (x,y)=>(Math.floor(y/2)+Math.floor(x/3))%2,
  (x,y)=>x*y%2+x*y%3, (x,y)=>(x*y%2+x*y%3)%2,
  (x,y)=>((x+y)%2+x*y%3)%2
];
function symbol([version,,,,centers],bytes,mask){
  const side=17+version*4,last=side-1;
  const grid=Array.from({length:side},()=>Array(side).fill(null));
  const set=(x,y,dark)=>{grid[y][x]=!!dark};
  for(const [cx,cy] of [[3,3],[last-3,3],[3,last-3]]){
    for(let y=-4;y<=4;y++)for(let x=-4;x<=4;x++){
      const r=Math.max(Math.abs(x),Math.abs(y));
      if(grid[cy+y]?.[cx+x]===null)set(cx+x,cy+y,r===3||r<=1);
    }
  }
  for(const cy of centers)for(const cx of centers){
    if(grid[cy][cx]!==null)continue;
    for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++)
      set(cx+x,cy+y,Math.max(Math.abs(x),Math.abs(y))!==1);
  }
  for(let i=8;i<side-8;i++){
    if(grid[i][6]===null)set(6,i,i%2===0);
    if(grid[6][i]===null)set(i,6,i%2===0);
  }
  if(version>=7){
    const bits=bch(version,12,0x1f25);
    for(let i=0;i<18;i++){
      const x=side-11+i%3,y=Math.floor(i/3),bit=(bits>>>i)&1;
      set(x,y,bit);set(y,x,bit);
    }
  }
  const format=bch(mask,10,0x537)^0x5412;
  for(let i=0;i<15;i++){
    const bit=(format>>i)&1;
    if(i<8)set(8,i<6?i:i+1,bit);else set(i===8?7:14-i,8,bit);
    if(i<8)set(last-i,8,bit);else set(8,i+side-15,bit);
  }
  set(8,side-8,true);
  let bit=0,up=true;
  for(let right=last;right>0;right-=2){
    if(right===6)right--;
    for(let j=0;j<side;j++){
      const y=up?last-j:j;
      for(let x=right;x>=right-1;x--)if(grid[y][x]===null){
        const raw=((bytes[bit>>3]||0)>>(7-(bit&7)))&1;
        set(x,y,raw^(masks[mask](x,y)===0));bit++;
      }
    }
    up=!up;
  }
  return grid;
}
// Prefer balanced ink coverage with fewer long runs and false finder patterns.
function penalty(grid){
  const n=grid.length;
  let points=0,dark=0;
  for(let y=0;y<n;y++){
    for(let x=0;x<n;x++){
      const bit=grid[y][x];
      if(bit)dark++;
      if(y&&x&&bit===grid[y-1][x]&&bit===grid[y][x-1]&&bit===grid[y-1][x-1])points+=3;
    }
    for(const vertical of [false,true]){
      let last=null,run=0,bits=0;
      for(let i=0;i<n;i++){
        const bit=vertical?grid[i][y]:grid[y][i];
        run=bit===last?run+1:1;last=bit;
        if(run>=5)points+=run===5?3:1;
        bits=((bits<<1)|Number(bit))&2047;
        if(i>=10&&(bits===0x05d||bits===0x5d0))points+=40;
      }
    }
  }
  return points+10*Math.floor(Math.abs(dark*20/(n*n)-10));
}
function matrix(value){
  if(typeof value!=='string'||value.length>666||!value.trim()||/[^\x20-\x7e]/.test(value)
     ||/^\s*(?:[a-z][\w+.-]*:|\/\/)/i.test(value))return null;
  const layout=layouts.find(([v,n])=>value.length+(v<10?2:3)<=n);
  if(!layout)return null;
  const bytes=codewords(value,layout);
  let best=null,score=Infinity;
  for(let i=0;i<masks.length;i++){
    const grid=symbol(layout,bytes,i),cost=penalty(grid);
    if(cost<score){best=grid;score=cost}
  }
  return best;
}
function draw(value,node){
  if(!node)return false;
  node.replaceChildren();
  const grid=matrix(value);
  if(!grid)return false;
  const make=tag=>document.createElementNS('http://www.w3.org/2000/svg',tag);
  const svg=make('svg'),bg=make('rect'),path=make('path'),extent=grid.length+8;
  svg.setAttribute('viewBox','0 0 '+extent+' '+extent);
  svg.setAttribute('role','img');svg.setAttribute('aria-label','eBarimt QR');
  svg.setAttribute('width',String(extent*4));svg.setAttribute('height',String(extent*4));
  svg.setAttribute('shape-rendering','crispEdges');
  bg.setAttribute('stroke','none');bg.setAttribute('width',String(extent));bg.setAttribute('height',String(extent));bg.setAttribute('fill','#fff');
  let d='';
  grid.forEach((row,y)=>row.forEach((cell,x)=>{if(cell)d+='M'+(x+4)+' '+(y+4)+'h1v1h-1z'}));
  path.setAttribute('stroke','none');path.setAttribute('d',d);path.setAttribute('fill','#000');
  svg.append(bg,path);node.append(svg);
  return true;
}
if(typeof module!=='undefined'&&module.exports)module.exports={matrix,draw};
else root.OyudentReceiptQR=draw;
})(globalThis);
