"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const Shapes=require("./restoration-shapes"),Export=require("./restoration-export");

function verifyShell({mesh,anatomy:{teeth,unit,u,v,weight}}){
  const p=mesh.vertices,t=mesh.triangles;
  const counts=teeth.map(()=>0);
  for(const values of [unit,u,v,weight])assert.equal(values.length,p.length/6);
  for(let id=0;id<unit.length;id++){
    const k=6*id;
    assert.equal(p[k],p[k+3]);
    assert.equal(p[k+1],p[k+4]);
    assert(p[k+5]>p[k+2],"Outer face crosses the contact face");
    assert(Math.abs(u[id])<=1&&Math.abs(v[id])<=1);
    assert(weight[id]>=0&&weight[id]<=1);
    if(unit[id]<0)assert.equal(weight[id],0,"Support arm or saddle treated as enamel");
    else{
      assert(teeth[unit[id]]);
      if(weight[id]>.8)counts[unit[id]]++;
    }
  }
  assert(counts.every(n=>n>100),"Each tooth needs its own sampled crown");
  // Within each shell, projecting the triangles onto the occlusal plane
  // must give a positive outer area and a negative inner area. The vertical
  // rim connects the two surfaces and is checked by the STL encoder.
  for(let i=0;i<t.length;i+=3){
    const parity=t[i]%2;
    if(parity!==t[i+1]%2||parity!==t[i+2]%2)continue;
    const a=t[i]*3,b=t[i+1]*3,c=t[i+2]*3;
    const det=(p[b]-p[a])*(p[c+1]-p[a+1])-(p[c]-p[a])*(p[b+1]-p[a+1]);
    assert(parity?det>0:det<0,"Folded triangle "+i/3);
  }
  assert.equal(Export.encode(mesh).byteLength,84+t.length/3*50);
}

test("RPD has four individually welded clasp strips and a blended gingival boundary",()=>{
  const {mesh,anatomy}=Shapes.generate(Shapes.fixture(),{kind:"rpd",units:2});
  const {moving,triangles:t,tone}=mesh;
  assert.equal(tone.length,moving.length);
  assert.equal(mesh.crownTone.length,3);
  assert(tone.every(x=>x>=0&&x<=1));
  assert(tone.some((v,i)=>v>0&&v<1&&moving[i]!==2));
  // Each arm is connected to the saddle but has no shared triangles with
  // another arm. Count components in the arm-only subgraph.
  const arms=new Map();
  for(let i=0;i<moving.length;i++)if(moving[i]===2){
    assert.equal(anatomy.unit[i>>1],-1);
    arms.set(i,[]);
  }
  const attached=new Set();
  for(let i=0;i<t.length;i+=3)for(let j=0;j<3;j++){
    const a=t[i+j],b=t[i+(j+1)%3];
    if(arms.has(a)&&arms.has(b)){arms.get(a).push(b);arms.get(b).push(a)}
    else if(arms.has(a))attached.add(a);
  }
  let components=0;
  while(arms.size){
    const stack=[arms.keys().next().value];
    let size=0,joins=0;
    while(stack.length){
      const p=stack.pop();
      if(!arms.has(p))continue;
      stack.push(...arms.get(p));arms.delete(p);
      if(attached.has(p))joins++;
      size++;
    }
    assert(size>100&&joins>=4,"Missing curved arm or unwelded root");
    components++;
  }
  assert.equal(components,4);
});

test("RPD underside follows the measured ridge independently of the end supports",()=>{
  const generator=require("./span-generator");
  function seat(depth){
    const z=(x,y)=>Math.max(8-depth-.09*y*y,8-.44*Math.min(x*x,(x-22)**2)-.27*y*y);
    const surface={z,lo:[-6,-10,0],hi:[28,14,9]};
    const {mesh}=generator.generate(surface,[[0,0],[22,0]],"rpd",2,1);
    const p=mesh.vertices,mid=[];
    for(let i=0;i<p.length;i+=6){
      if(Math.abs(p[i]-11)<1&&Math.abs(p[i+1])<.4)mid.push(p[i+2]);
      assert(p[i+2]>=z(p[i],p[i+1])+.119,"Underside violated measured vertex clearance");
    }
    assert(mid.length>0);
    return mid.reduce((a,b)=>a+b,0)/mid.length;
  }
  assert(seat(7)-seat(9)>1.65);
});

for(const kind of ["bridge","rpd"]){
  test(kind+" has separate cusp groups with a central fossa, narrow contacts and a closed export",()=>{
    const proposal=Shapes.generate(Shapes.fixture(),{kind});
    verifyShell(proposal);
    const {teeth,unit,u,v}=proposal.anatomy,p=proposal.mesh.vertices;
    const toothIds=teeth.map((_,id)=>id).filter(id=>teeth[id].role!=="abutment");
    assert.deepEqual(toothIds.map(id=>teeth[id].type),["premolar","molar"]);
    for(const id of toothIds){
      const highest=select=>{
        let high=-Infinity;
        for(let i=0;i<unit.length;i++)if(unit[i]===id&&select(u[i],v[i]))high=Math.max(high,p[i*6+5]);
        assert(Number.isFinite(high));
        return high;
      };
      const buccal=highest((x,y)=>y>.3),lingual=highest((x,y)=>y<-.3);
      const center=highest((x,y)=>Math.abs(x)<.1&&Math.abs(y)<.05);
      const edge=highest(x=>Math.abs(x)>.96);
      assert(Math.min(buccal,lingual)>center+.08,"Cusp group missing");
      assert(Math.min(buccal,lingual)>edge+.5,"Missing interproximal separation");
    }
    if(kind==="rpd")assert.deepEqual(new Set(proposal.mesh.moving),new Set([0,1,2]));
    else assert.equal(teeth.filter(t=>t.role==="abutment").length,2);
  });
  test(kind+" keeps the same contact surface across thickness changes and supports reversed site order",()=>{
    const mesh=Shapes.fixture(),points=Shapes.suggest(mesh,kind).reverse();
    const options={kind,points,units:kind==="bridge"?3:1};
    const thin=Shapes.generate(mesh,{...options,thickness:.5});
    const thick=Shapes.generate(mesh,{...options,thickness:1.7});
    verifyShell(thin);
    const a=thin.mesh.vertices,b=thick.mesh.vertices;
    let changed=0;
    for(let i=0;i<a.length;i+=6){
      for(let k=0;k<3;k++)assert.equal(a[i+k],b[i+k]);
      assert(b[i+5]>=a[i+5]);
      if(b[i+5]>a[i+5]+.5)changed++;
    }
    assert(changed>100);
  });
}

test("clasp reach changes only the RPD configuration and each option exports a closed solid",()=>{
  const scan=Shapes.fixture(),options={kind:"rpd",units:2};
  const shapes=[.75,1,1.15].map(claspReach=>Shapes.generate(scan,{...options,claspReach}));
  for(const r of shapes)verifyShell(r);
  for(const r of [shapes[0],shapes[2]]){
    assert.deepEqual(r.anatomy.teeth,shapes[1].anatomy.teeth);
    assert.notDeepEqual(r.mesh.vertices,shapes[1].mesh.vertices);
  }
  assert.throws(()=>Shapes.generate(scan,{...options,claspReach:2}),/clasp length/);
});
