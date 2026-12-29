"use strict";
const assert=require("node:assert/strict"),test=require("node:test");
const O=require("./cad-outline"),G=require("./cad-splint"),I=require("./cad-import"),V=require("./cad-view");
const P=require("./cad-project"),E=require("./restoration-export");
const fs=require("node:fs"),path=require("node:path"),zlib=require("node:zlib");

function strip(angle=0,flat=false){
  const vertices=[],triangles=[];
  for(let i=0;i<=72;i++)for(let j=-6;j<=6;j++){
    const theta=Math.PI*Math.max(0,Math.min((i-12)/48,1));
    const x=-(22+j)*Math.cos(theta),y=-(22+j)*Math.sin(theta)+Math.max(0,12-i,i-60)*1.9;
    const z=flat?0:3*Math.exp(-j*j/12)+.9*Math.sin(i*.72)-.04*j;
    vertices.push(x*Math.cos(angle)-y*Math.sin(angle),y*Math.cos(angle)+x*Math.sin(angle),z);
    const k=vertices.length/3-1;if(i&&j>-6)triangles.push(k,k-13,k-14,k,k-14,k-1);
  }
  return {vertices:Float32Array.from(vertices),triangles:Uint32Array.from(triangles)};
}

const area=line=>Math.abs(line.reduce((sum,[x,y],i)=>{
  const [a,b]=line[(i+1)%line.length];return sum+x*b-y*a;
},0)/2);
function inside(line,[px,py]){
  let yes=false;
  for(let i=0;i<line.length;i++){
    const [ax,ay]=line[i],[bx,by]=line[(i+1)%line.length];
    if((ay>py)!==(by>py)&&px<ax+(bx-ax)*(py-ay)/(by-ay))yes=!yes;
  }
  return yes;
}
const flat={vertices:Float32Array.of(0,0,0,60,0,0,60,60,0,0,60,0),triangles:Uint32Array.of(0,1,2,0,2,3)};
const manual=[[5,50],[5,5],[55,5],[55,50],[45,50],[45,15],[15,15],[15,50]];
test("manual trim points pick the highest continuous face at the requested XY without changing the control coordinates",()=>{
  const sheet={vertices:Float32Array.of(...flat.vertices,0,0,1,60,0,2,60,60,3,0,60,2),
    triangles:Uint32Array.of(...flat.triangles,6,5,4,7,6,4)};
  const q=O.snap(sheet,manual);
  assert.equal(q.length,8);assert.equal(manual[0].length,2);
  for(const [x,y,z] of q)assert.ok(Math.abs(z-1-(x+y)/60)<1e-8);
  assert.deepEqual(O.point(sheet,[30,30,60]),[30,30,2]);
  assert.throws(()=>O.point(sheet,[72,30]),/outside/);
});

test("trim edits support either winding, maintain one open vault and use actual millimetres",()=>{
  for(const line of [manual,manual.slice().reverse()]){
    const draft=structuredClone(line),wider=O.offset(flat,line,1),narrower=O.offset(flat,line,-1);
    assert.ok(area(wider)>area(line)&&area(line)>area(narrower));
    assert.ok(!inside(wider,[30,35])&&!inside(narrower,[30,35]));
    assert.ok(inside(wider,[9,35])&&inside(narrower,[9,35]));
    assert.ok(area(O.smooth(flat,line))<area(line));
    assert.deepEqual(O.smooth(flat,line,0),O.snap(flat,line));
    assert.equal(O.resample(flat,line,24).length,24);
    assert.deepEqual(draft,line);
  }
});

const brushLine=[[5,25],[5,20],[5,15],[5,5],[55,5],[55,50],[49,50],[49,11],[11,11],[11,25],[11,50],[5,50],[5,35],[5,30]];
test("local pull wraps at the seam, falls off by arc length and never pulls the other side through the arch",()=>{
  const line=O.snap(flat,brushLine),before=structuredClone(line);
  const edited=O.pull(flat,line,0,[7,25,33],10);
  assert.equal(edited.length,line.length);
  assert.deepEqual(edited[0],[7,25,0]);
  assert.deepEqual(edited[1],[6,20,0]);
  assert.deepEqual(edited.at(-1),[6,30,0]);
  // The opposite edge is 6 mm away in XY but much farther along the line.
  assert.deepEqual(edited.slice(2,-1),line.slice(2,-1));
  assert.deepEqual(O.pull(flat,line.slice().reverse(),line.length-1,[7,25],10).reverse(),edited);
  const isolated=O.pull(flat,line,0,[7,25],0);
  assert.deepEqual(isolated.slice(1),line.slice(1));
  assert.deepEqual(isolated[0],edited[0]);
  assert.deepEqual(line,before);
});

test("fast brush moves stop before an opposite edge, a local fold or a disconnected scan island",()=>{
  const q=O.pull(flat,brushLine,0,[38,25],10);
  assert.ok(q[0][0]>5&&q[0][0]<11&&O.validate(q));
  const fold=O.pull(flat,brushLine,0,[5,1],0);
  assert.ok(fold[0][1]>20&&fold[0][1]<25&&O.validate(fold));
  const split={vertices:[...flat.vertices,...flat.vertices.map((v,i)=>i%3===0?v+65:v)],
    triangles:[...flat.triangles,...flat.triangles.map(v=>v+4)]};
  const edge=O.pull(split,brushLine,4,[78,5],10);
  assert.ok(edge[4][0]>55&&edge[4][0]<=60);
  assert.throws(()=>O.pull(flat,brushLine,0,[75,25],1),/outside/);
  assert.throws(()=>O.pull(flat,brushLine,0,[7,25],-1),/radius/);
  assert.throws(()=>O.pull(flat,brushLine,-1,[7,25],1),/Select/);
  assert.throws(()=>O.pull(flat,brushLine,3.5,[7,25],1),/Select/);
  assert.throws(()=>O.pull(flat,brushLine,0,[NaN,25],1),/point/);
});

test("invalid contours fail before mesh generation, including crossings and a user repeating the first point",()=>{
  assert.throws(()=>O.validate(null),/6/);
  assert.throws(()=>O.validate(manual.slice(0,5)),/6/);
  assert.throws(()=>O.validate(Array.from({length:257},()=>[0,0])),/256/);
  assert.throws(()=>O.validate([...manual,manual[0]]));
  assert.throws(()=>O.validate([...manual.slice(0,7),[NaN,1]]));
  const crossed=manual.slice();[crossed[2],crossed[3]]=[crossed[3],crossed[2]];
  assert.throws(()=>O.validate(crossed),/crosses/);
  assert.throws(()=>O.validate([[0,0],[20,0],[5,0],[5,20],[2,30],[0,20]]),/doubles back/);
  assert.throws(()=>O.smooth(flat,manual,-1));
  assert.throws(()=>O.offset(flat,manual,Infinity));
  assert.throws(()=>O.resample(flat,manual,999));
});

test("unsupported projected scans ask for a manual border and reject invalid input",()=>{
  assert.throws(()=>O.suggest(flat),/arch/);
  assert.throws(()=>O.suggest({vertices:[],triangles:[]}));
  assert.throws(()=>O.suggest({...flat,triangles:[1,2,3,1,-1,4]}),/triangle/);
  assert.throws(()=>O.suggest({...flat,vertices:[Infinity,...flat.vertices.slice(1)]}),/coordinates/);
  assert.throws(()=>O.suggest({...flat,vertices:Array.from(flat.vertices,v=>v/10)}),/arch/);
});

test("rotation and scan translation preserve both posterior arms and an unfilled central vault",()=>{
  for(const angle of [0,.83,1.73,3.7]){
    const scan=strip(angle);
    for(let i=0;i<scan.vertices.length;i+=3){
      scan.vertices[i]+=35;scan.vertices[i+1]-=40;scan.vertices[i+2]-=70;
    }
    const line=O.suggest(scan);
    assert.ok(O.validate(line));assert.ok(area(line)>750);
    const q=(x,y)=>[x*Math.cos(angle)-y*Math.sin(angle)+35,x*Math.sin(angle)+y*Math.cos(angle)-40];
    for(const p of [q(0,-22),q(22,12),q(-22,12)])assert.ok(inside(line,p));
    assert.ok(!inside(line,q(0,0))&&!inside(line,q(0,15)));
    assert.ok(line.every(p=>p[2]<-60));
  }
});

const root=process.env.OYUDENT_DENCT||"C:/workspace/oyudent-example";
for(const side of ["upper","lower"]){
  const file=path.join(root,side+"-jaw.ply.gz");
  test(side+" dental study generates an editable concave outline, supported anchors and a closed export",
    {skip:fs.existsSync(file)?false:"Optional DenCT study absent."},()=>{
      const raw=I.read(zlib.gunzipSync(fs.readFileSync(file)),"scan.ply").mesh;
      const scan=side==="upper"?I.orient(raw,"-Z"):raw;
      const before=scan.vertices.slice(),initial=O.suggest(scan);
      assert.deepEqual(initial,O.suggest(scan));
      assert.ok(initial.length>=30&&initial.length<=128);
      assert.ok(area(initial)>650&&area(initial)<1450);
      assert.ok(!inside(initial,[6,15]));
      const samples=side==="upper"?[[7.3,-22.7],[-15.1,12.6],[27.3,11.4]]:[[5,-17],[-25,18],[34,18]];
      for(const p of samples)assert.ok(inside(initial,p),"Expected the border to include "+p);
      const rows=V.basis(0,Math.PI/2);
      for(const [x,y,z] of initial){
        const hit=V.hit(scan,[x,y,0],rows);
        assert.ok(hit&&Math.abs(hit[2]-z)<1e-4);
      }
      const id=Math.floor(initial.length/4),center=initial[id];
      const target=[center[0],center[1]+1],pulled=O.pull(scan,initial,id,target,8);
      assert.ok(O.validate(pulled));
      assert.deepEqual(pulled[id],O.point(scan,target));
      for(const k of [id-1,id+1]){
        const move=pulled[k][1]-initial[k][1];
        assert.ok(move>0&&move<1);
        assert.deepEqual(pulled[k],O.point(scan,pulled[k]));
      }
      assert.deepEqual(pulled.at(-id-1),initial.at(-id-1));
      assert.ok(G.generate(scan,pulled).metrics.coverage>.985);
      const adjusted=O.smooth(scan,O.offset(scan,initial,-.6));
      assert.ok(area(adjusted)<area(initial));
      assert.ok(area(O.offset(scan,initial,.6))>area(initial));
      const q=G.generate(scan,adjusted);
      assert.ok(q.metrics.coverage>.985);
      assert.ok(E.encode(q.mesh).length>84);
      const tilted=P.work(scan,"+Z",[6,-7]);
      assert.ok(O.validate(O.suggest(tilted)));
      assert.deepEqual(scan.vertices,before);
    });
}

test("initial direction check rejects the backs of both DenCT arches",{
  skip:["upper","lower"].every(k=>fs.existsSync(path.join(root,k+"-jaw.ply.gz")))?false:"Optional DenCT studies absent."
},()=>{
  for(const side of ["upper","lower"]){
    const scan=I.read(zlib.gunzipSync(fs.readFileSync(path.join(root,side+"-jaw.ply.gz"))),"jaw.ply").mesh;
    assert.throws(()=>O.suggest(side==="upper"?scan:I.orient(scan,"-Z")),/steep|arch/);
  }
});
