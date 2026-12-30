'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const G=require('../web/jaw/rim-geometry.js');
const point=(x,y)=>({x,y});
const near=(a,b,eps=1e-8)=>assert.ok(Math.abs(a-b)<=eps,a+' vs '+b);
const rng=seed=>()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const ray=(p,degrees,len=100)=>point(p.x+len*Math.cos(degrees*Math.PI/180),p.y+len*Math.sin(degrees*Math.PI/180));
const trace=(angle,site='')=>({site,points:[point(0,0),point(100,0),point(0,100),ray(point(0,100),angle)]});

test('two tracings on the same reference compare signed tilt modulo 180°',()=>{
  near(G.repeatGap(trace(89),trace(-89)),2);
  near(G.repeatGap(trace(-5),trace(5)),10);
  assert.equal(G.repeatGap(trace(3,'superior'),trace(3,'middle')),null);
  assert.equal(G.repeatGap(trace(1),{site:'',points:[]}),null);
  const b=trace(23);
  b.points.splice(2,2,...b.points.slice(2).reverse());
  near(G.repeatGap(trace(23),b),0);
});

test('point sensitivity covers 5,000 random bounded displacements in source pixels',()=>{
  const random=rng(58);
  for(let i=0;i<5000;i++){
    const points=trace(180*random()-90).points;
    const r=.01+25*random();
    const moved=points.map(p=>ray(p,360*random(),Math.sqrt(random())*r));
    const actual=G.measure(moved).absolute;
    const result=G.sensitivity(points,r);
    assert.ok(actual>=result.low&&actual<=result.high);
  }
  const a=trace(10).points,s=G.sensitivity(a,2);
  near(s.limit,2*Math.asin(.04)*180/Math.PI);
  assert.equal(G.sensitivity(a,50).saturated,true);
  assert.equal(G.sensitivity(a,-2),null);
  assert.equal(G.sensitivity([null,null,null,null]),null);
});

test('projected iris centers and lip corners sort by image left, reject incomplete and invalid points',()=>{
  const face=new Array(478);
  face[468]=point(.7,.34);face[473]=point(.3,.34);
  face[61]=point(.4,.68);face[291]=point(.6,.7);
  const eyes=[point(700,.34*800),point(300,.34*800)].reverse();
  assert.deepEqual(G.facePoints(face,1000,800),eyes);
  assert.deepEqual(G.facePoints(face,1000,800,true),[...eyes,point(400,.68*800),point(600,560)]);
  face[291]=point(.65,.1);
  assert.equal(G.facePoints(face,1000,800,true),null);
  face[473].y=-.1;
  assert.equal(G.facePoints(face,1000,800),null);
  assert.equal(G.facePoints([],1000,800),null);
});

function strip(frame,value){
  const {width,height}=frame;
  const bytes=new Uint8ClampedArray(width*height*4);
  for(let x=0;x<width;x++)for(let y=0;y<height;y++){
    const i=(y*width+x)*4;
    bytes[i]=bytes[i+1]=bytes[i+2]=value((x+.5)/width,y+.5-height/2);
    bytes[i+3]=255;
  }
  return bytes;
}

test('strip projection maps both endpoints and normal displacement correctly even for reversed edges',()=>{
  for(const angle of [0,90,-90,180,202.5,310]){
    const p=point(101,320),q=ray(p,angle,225);
    const {transform:[a,b,c,d,e,f],offset,width,height}=G.stripFrame(p,q);
    for(const [end,x] of [[p,0],[q,width]]){
      const pos=offset(end,3);
      near(a*pos.x+c*pos.y+e,x);near(b*pos.x+d*pos.y+f,height/2+3);
    }
  }
});

test('synthetic strip benchmark with noise, blur, occlusion and both contrast polarities',t=>{
  const random=rng(3478992),n=120;
  const a=point(900,900);
  let seedSum=0,fitSum=0,accepted=0,worst=0;
  for(let i=0;i<n;i++){
    const length=320+400*random(),angle=360*random()-180;
    const b=ray(a,angle,length),frame=G.stripFrame(a,b);
    const d0=10*random()-5,d1=10*random()-5;
    const actual=angle+Math.atan((d1-d0)/length)*180/Math.PI;
    const amplitude=(i%2?1:-1)*(36+random()*54),blur=.7+1.15*random();
    const pixels=strip(frame,(x,y)=>{
      const noise=(random()-.5)*10;
      if(x>.42&&x<.54)return 112+noise;
      return 128+amplitude*Math.tanh((y-d0-(d1-d0)*x)/blur)+noise;
    });
    const fit=G.fitEdge(a,b,pixels,1800,1800);
    if(!fit)continue;
    const error=Math.abs(G.normalize(G.orientation(...fit.points)-actual));
    accepted++;seedSum+=Math.abs(G.normalize(angle-actual));fitSum+=error;worst=Math.max(error,worst);
  }
  t.diagnostic('Synthetic strips accepted '+accepted+'/'+n+', MAE seed '+(seedSum/accepted).toFixed(4)+'°, fit '+(fitSum/accepted).toFixed(4)+'°, max fit '+worst.toFixed(4)+'°');
  assert.equal(accepted,n);
  assert.ok(fitSum/accepted<.025&&fitSum<seedSum*.1&&worst<.075);
});

test('rejects indistinct, short, competing, occluded or truncated proposals',()=>{
  const a=point(50,120),b=point(580,120),frame=G.stripFrame(a,b),random=rng(144);
  assert.equal(G.stripFrame(a,point(70,120)),null);
  assert.equal(G.fitEdge(a,b,new Uint8ClampedArray(4),600,400),null);
  for(const f of [()=>123,()=>random()*12+60,(x,y)=>120+70*Math.tanh(Math.abs(y)-5),
    (x,y)=>x<.40&&y>0?220:30, (x,y)=>y>0?101:90]){
    assert.equal(G.fitEdge(a,b,strip(frame,f),600,400),null);
  }
  assert.equal(G.fitEdge(a,b,strip(frame,(x,y)=>y>0?255:0),300,200),null);
});
