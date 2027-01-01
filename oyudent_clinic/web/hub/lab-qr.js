// Isolated phone pairing on a private lab LAN. Byte mode, mask 0, 4-module margin.
// Version 3-L (55 data + 15 parity) or 4-L (80 + 20), both single block.
(function(root){
'use strict';
function multiply(a,b){
  let product=0;
  while(b){
    if(b&1)product^=a;
    b>>=1;
    a=(a<<1)^((a&128)?0x11d:0);
  }
  return product;
}
function codewords(value,capacity,ecc){
  const data=[0x40|(value.length>>4)];
  let low=value.length&15;
  for(const ch of value){
    const byte=ch.charCodeAt(0);
    data.push((low<<4)|(byte>>4));
    low=byte&15;
  }
  data.push(low<<4);
  for(let i=0;data.length<capacity;i++)data.push(i%2?0x11:0xec);
  let polynomial=[1], power=1;
  for(let n=0;n<ecc;n++){
    polynomial.push(0);
    for(let i=n+1;i>0;i--)polynomial[i]^=multiply(polynomial[i-1],power);
    power=multiply(power,2);
  }
  const parity=new Array(ecc).fill(0);
  for(const byte of data){
    const lead=byte^parity.shift();parity.push(0);
    for(let i=0;i<ecc;i++)parity[i]^=multiply(lead,polynomial[i+1]);
  }
  return data.concat(parity);
}
function matrix(url,channel='wifi'){
  if(typeof url!=='string'||url.length>78)return null;
  let link;
  try{link=new URL(url)}catch{return null}
  const [first,second]=link.hostname.split('.').map(Number);
  if(channel==='telegram'){
    if(!/^https:\/\/t\.me\/[a-zA-Z0-9_]{5,32}\?start=[a-zA-Z0-9_-]{12,32}$/.test(url)||link.href!==url)return null;
  }else if(link.protocol!=='http:'||!link.port||link.search||link.username||link.password||
     !/^\d{1,3}(?:\.\d{1,3}){3}$/.test(link.hostname)||
     !(first===10||first===192&&second===168||first===172&&second>=16&&second<=31)||
     link.pathname!=='/phone'||!/^#[a-zA-Z0-9_-]{12,48}$/.test(link.hash)||link.href!==url)return null;
  const large=url.length>53;

  const side=large?33:29, last=side-1, align=side-7;
  const grid=Array.from({length:side},()=>Array(side).fill(null));
  const set=(x,y,dark)=>{grid[y][x]=!!dark};
  for(const [cx,cy] of [[3,3],[last-3,3],[3,last-3]]){
    for(let y=-4;y<=4;y++)for(let x=-4;x<=4;x++){
      const r=Math.max(Math.abs(x),Math.abs(y));
      if(grid[cy+y]?.[cx+x]===null)set(cx+x,cy+y,r===3||r<=1);
    }
  }
  for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++)
    set(align+x,align+y,Math.max(Math.abs(x),Math.abs(y))!==1);
  for(let i=8;i<side-8;i++){set(6,i,i%2===0);set(i,6,i%2===0)}
  for(let i=0;i<15;i++){
    const bit=(0x77c4>>i)&1;
    if(i<8)set(8,i<6?i:i+1,bit);
    else set(i===8?7:14-i,8,bit);
    if(i<8)set(last-i,8,bit);
    else set(8,i+side-15,bit);
  }
  set(8,side-8,true);
  const bytes=large?codewords(url,80,20):codewords(url,55,15);
  let bit=0,up=true;
  for(let right=side-1;right>0;right-=2){
    if(right===6)right--;
    for(let j=0;j<side;j++){
      const y=up?side-1-j:j;
      for(let x=right;x>=right-1;x--)if(grid[y][x]===null){
        const raw=((bytes[bit>>3]||0)>>(7-(bit&7)))&1;
        set(x,y,raw^((x+y)%2===0));bit++;
      }
    }
    up=!up;
  }
  return grid;
}
function draw(url,element,channel){
  if(!element)return false;
  element.replaceChildren();
  const grid=matrix(url,channel);
  if(!grid)return false;
  const make=tag=>document.createElementNS('http://www.w3.org/2000/svg',tag);
  const svg=make('svg'),bg=make('rect'),path=make('path');
  const extent=grid.length+8;
  svg.setAttribute('viewBox','0 0 '+extent+' '+extent);svg.setAttribute('aria-hidden','true');
  svg.setAttribute('width',String(extent*6));svg.setAttribute('height',String(extent*6));
  svg.setAttribute('shape-rendering','crispEdges');
  bg.setAttribute('stroke','none');bg.setAttribute('width',String(extent));bg.setAttribute('height',String(extent));bg.setAttribute('fill','#fff');
  let d='';
  grid.forEach((row,y)=>row.forEach((cell,x)=>{if(cell)d+='M'+(x+4)+' '+(y+4)+'h1v1h-1z'}));
  path.setAttribute('stroke','none');path.setAttribute('d',d);path.setAttribute('fill','#000');svg.append(bg,path);
  element.append(svg);
  return true;
}
if(typeof module!=='undefined'&&module.exports)module.exports={matrix,draw};
else root.labPairQR=draw;
})(globalThis);
