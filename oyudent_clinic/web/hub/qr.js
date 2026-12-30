// A single fixed QR format for the clinic's public phone endpoint.
// Version 3-L, byte mode, 55 data + 15 parity bytes, mask 0, 4-module margin.
(function(root){
'use strict';
const side=29;
function multiply(a,b){
  let product=0;
  while(b){
    if(b&1)product^=a;
    b>>=1;
    a=(a<<1)^((a&128)?0x11d:0);
  }
  return product;
}
function codewords(value){
  const data=[0x40|(value.length>>4)];
  let low=value.length&15;
  for(const ch of value){
    const byte=ch.charCodeAt(0);
    data.push((low<<4)|(byte>>4));
    low=byte&15;
  }
  data.push(low<<4);
  for(let i=0;data.length<55;i++)data.push(i%2?0x11:0xec);
  let polynomial=[1], power=1;
  for(let n=0;n<15;n++){
    polynomial.push(0);
    for(let i=n+1;i>0;i--)polynomial[i]^=multiply(polynomial[i-1],power);
    power=multiply(power,2);
  }
  const parity=new Array(15).fill(0);
  for(const byte of data){
    const lead=byte^parity.shift();parity.push(0);
    for(let i=0;i<15;i++)parity[i]^=multiply(lead,polynomial[i+1]);
  }
  return data.concat(parity);
}
function matrix(url){
  // Display a manual link for long hostnames. Never encode a pairing code,
  // query, user information, patient name or fragment in the symbol.
  if(typeof url!=='string'||url.length>53||!/^https?:\/\/[a-zA-Z0-9.\-\[\]:]+\/phone$/.test(url))return null;
  try{new URL(url)}catch{return null}
  const grid=Array.from({length:side},()=>Array(side).fill(null));
  const set=(x,y,dark)=>{grid[y][x]=!!dark};
  for(const [cx,cy] of [[3,3],[25,3],[3,25]]){
    for(let y=-4;y<=4;y++)for(let x=-4;x<=4;x++){
      const r=Math.max(Math.abs(x),Math.abs(y));
      if(grid[cy+y]?.[cx+x]===null)set(cx+x,cy+y,r===3||r<=1);
    }
  }
  for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++)
    set(22+x,22+y,Math.max(Math.abs(x),Math.abs(y))!==1);
  for(let i=8;i<=20;i++){set(6,i,i%2===0);set(i,6,i%2===0)}
  for(let i=0;i<15;i++){
    const bit=(0x77c4>>i)&1;
    if(i<8)set(8,i<6?i:i+1,bit);
    else set(i===8?7:14-i,8,bit);
    if(i<8)set(28-i,8,bit);
    else set(8,i+14,bit);
  }
  set(8,21,true);
  const bytes=codewords(url);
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
function draw(url,element){
  if(!element)return false;
  element.replaceChildren();
  const grid=matrix(url);
  if(!grid)return false;
  const make=tag=>document.createElementNS('http://www.w3.org/2000/svg',tag);
  const svg=make('svg'),bg=make('rect'),path=make('path');
  svg.setAttribute('viewBox','0 0 37 37');svg.setAttribute('aria-hidden','true');
  svg.setAttribute('width','222');svg.setAttribute('height','222');
  svg.setAttribute('shape-rendering','crispEdges');
  bg.setAttribute('stroke','none');bg.setAttribute('width','37');bg.setAttribute('height','37');bg.setAttribute('fill','#fff');
  let d='';
  grid.forEach((row,y)=>row.forEach((cell,x)=>{if(cell)d+='M'+(x+4)+' '+(y+4)+'h1v1h-1z'}));
  path.setAttribute('stroke','none');path.setAttribute('d',d);path.setAttribute('fill','#000');svg.append(bg,path);
  element.append(svg);
  return true;
}
if(typeof module!=='undefined'&&module.exports)module.exports={matrix,draw};
else root.oyudentQR=draw;
})(globalThis);
