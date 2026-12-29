"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),vm=require("node:vm"),path=require("node:path"),zlib=require("node:zlib");
const L=require("./cad-learn"),P=require("./cad-project"),C=require("./cad-crown");
const original=P.demo();
const change=(p,values)=>P.generate({...p,options:{...p.options,...values}});
const vertices=p=>p.result.mesh.vertices;
const center=p=>Array.from(vertices(p).slice(-3));
const xyz=(p,i)=>Array.from(vertices(p).slice(3*i,3*i+3));
const sculpt=(p,mode="add")=>P.sculpt(p,{mode,center:center(p),strength:.15,radius:2});
const preview=(p,model)=>{
  const prediction=L.predict(model,p);
  return L.apply(change(p,prediction.options),prediction);
};
const roundTrip=p=>assert.deepEqual(P.exportSTL(P.load(P.save(p))),P.exportSTL(p));
const none={options:{},count:0,sculpt:null};

test("only an explicitly taught example changes the proposal, with no case identifiers and reversible corrections",()=>{
  const p=change(original,{extra:1.7,scale:1.05,detail:.8,gap:.1,angle:46});
  p.title="Example private ID";p.notes="Example notes";p.material="Example material";p.shade="Example shade";
  const before=L.empty(),state=L.add(before,p),data=JSON.stringify(state);
  assert.deepEqual(before,L.empty());
  assert.deepEqual(L.stats(state),{count:1,practice:1,local:0});
  assert.ok(!data.includes("Example")&&data.length<512&&state.rows[0].every(Number.isInteger));
  assert.deepEqual(L.predict(before,p),none);
  assert.deepEqual(L.predict(state,original),{options:{extra:1.65,scale:1.04,detail:.85},count:1,sculpt:null});
  assert.deepEqual(L.predict(state,{...original,tooth:11}),none);
  assert.deepEqual(L.predict(state,{...original,demo:false}),none);
  assert.deepEqual(L.predict(state,{...original,kind:"cast"}),none);
  assert.throws(()=>L.add(state,{...p,title:"Changed ID"}),/Already taught/);
  const unmarked=P.mark(original,[]);
  assert.throws(()=>L.add(state,unmarked),/Generate/);
  assert.equal(L.predict(state,unmarked).count,1);
  const next=L.add(state,change(p,{scale:.98}));
  assert.equal(L.stats(next).count,2);
  assert.deepEqual(L.undo(next),state);
  assert.deepEqual(L.undo(state),before);
  assert.equal(JSON.stringify(state),data);
  const restored=L.validate(JSON.parse(data)),copy=preview(original,restored);
  assert.equal(copy.options.gap,original.options.gap);
  assert.equal(copy.options.angle,original.options.angle);
  assert.notDeepEqual(vertices(copy),vertices(original));
  const inside=3*copy.result.outerStart;
  assert.deepEqual(vertices(copy).slice(0,inside),vertices(original).slice(0,inside));
  roundTrip(copy);
});

function example(dx,s){
  // Generate a different preparation for each trial. No trial is added to
  // the installed model. The test cases here are synthetic only.
  const source=C.fixture();
  const tx=(x,k)=>x*[1+s,1-s/2,1+s][k]+dx*[2,-1,3][k];
  const scan={vertices:source.mesh.vertices.map((x,i)=>tx(x,i%3)),triangles:source.mesh.triangles};
  const p=P.create(scan);
  p.sites=[source.center.map(tx)];
  return P.generate(P.suggest(p));
}
function rms(p,q){
  const a=vertices(p),b=vertices(q),start=3*(p.result.outerStart+24*p.result.rimCount);
  let error=0;
  for(let k=start+2;k<a.length;k+=3)error+=(a[k]-b[k])**2;
  return Math.sqrt(3*error/(a.length-start));
}
test("a learned cap adjustment reduces error on a held-out synthetic shape, preserving the entire fitting side and walls",t=>{
  let state=L.empty();
  for(const [dx,s] of [[0,0],[2,-.04],[-.5,.04]])state=L.add(state,sculpt(example(dx,s)));
  const hold=example(1,.075),expected=sculpt(hold),previous=vertices(hold).slice();
  assert.deepEqual(L.stats(state),{count:3,practice:0,local:3});
  assert.equal(L.predict(state,hold).count,3);
  assert.deepEqual(L.predict(state,original),none);
  const result=preview(hold,state),saved=L.validate(JSON.parse(JSON.stringify(state)));
  assert.deepEqual(vertices(result),vertices(preview(hold,saved)));
  assert.deepEqual(previous,vertices(hold));
  const a=rms(hold,expected),b=rms(result,expected);
  t.diagnostic("Synthetic held-out occlusal Z RMS in mm, baseline "+a.toFixed(5)+", learned "+b.toFixed(5));
  assert.ok(b<a*.4);
  const start=(hold.result.outerStart+24*hold.result.rimCount)*3,v=vertices(result);
  assert.deepEqual(v.slice(0,start),previous.slice(0,start));
  for(let k=start;k<v.length;k+=3){
    assert.ok(v[k]===previous[k]&&v[k+1]===previous[k+1]);
    assert.ok(v[k+2]>=previous[k+2]&&v[k+2]<=previous[k+2]+.151);
  }
  assert.equal(result.sculpted,true);
  assert.equal(result.result.edit.mode,"style");
  assert.equal(L.apply(result,L.predict(state,result)),result);
  roundTrip(result);
  roundTrip(sculpt(result,"remove"));
});

test("the learned correction moves with rotation and mirror, and never edits the opposite cusp",()=>{
  const p=original,index=p.result.outerStart+(24+23)*p.result.rimCount;
  const q=P.sculpt(p,{mode:"remove",center:xyz(p,index),radius:1.8,strength:.15});
  const model=L.add(L.empty(),q);
  for(const [angle,mirror,ray] of [[0,false,0],[90,false,24],[0,true,48],[-90,false,72]]){
    const h=change(p,{angle,mirror}),r=preview(h,model);
    const dz=id=>xyz(r,id)[2]-xyz(h,id)[2];
    assert.ok(dz(index+ray)<-.08);
    assert.ok(Math.abs(dz(index+(ray+48)%96))<.005);
    assert.ok(r.result.edit.maxChange<=.151);
  }
});

test("geometry similarity affects the prediction and remote crown shapes contribute no examples",()=>{
  const a=example(0,0),b=example(1,.14);
  const model=L.add(L.add(L.empty(),change(a,{extra:1.2})),change(b,{extra:1.8}));
  assert.ok(L.predict(model,a).options.extra<L.predict(model,b).options.extra);
  const wide={...a,trace:{...a.trace,ring:a.trace.ring.map(([x,y,z])=>[x*2,y*2,z])}};
  assert.deepEqual(L.predict(model,wide),none);
  const p=change(original,{extra:2.5,detail:.5,scale:1.15});
  const predicted=L.predict(L.add(L.empty(),p),original);
  assert.deepEqual(predicted.options,{extra:1.75,scale:1.04,detail:.8});
});

test("bridge, partial denture and veneer profiles learn independent thickness settings without changing support count or clasps",()=>{
  let model=L.empty();
  for(const kind of ["bridge","rpd","veneer"]){
    const p=P.demo(kind),delta=kind==="rpd"?-.2:.2;
    assert.deepEqual(L.predict(model,p),none);
    model=L.add(model,change(p,{thickness:p.options.thickness+delta}));
    const prediction=L.predict(model,p);
    assert.equal(prediction.count,1);assert.equal(prediction.sculpt,null);
    assert.deepEqual(Object.keys(prediction.options),["thickness"]);
    const r=preview(p,model);
    assert.ok(Math.abs(r.options.thickness-p.options.thickness-.15*Math.sign(delta))<1e-6);
    assert.equal(r.options.units,p.options.units);
    assert.equal(r.options.claspReach,p.options.claspReach);
    assert.notDeepEqual(vertices(p),vertices(r));
    roundTrip(r);
  }
});

test("bounded numeric schema rejects malformed, duplicated, oversized, or tampered models",()=>{
  const state=L.add(L.empty(),sculpt(original)),row=state.rows[0];
  const validate=a=>L.validate({version:1,rows:[a]});
  const bad=[null,[],{...state,version:2},{...state,other:"id"},{...state,rows:[row,row]},
    {...state,rows:Array(L.limit+1).fill(row)},{...state,rows:new Array(1)}];
  for(const value of bad)assert.throws(()=>L.validate(value));
  for(const [key,value] of [[0,2],[1,4],[2,-1],[3,9],[4,0],[5,0],[6,101],[7,120],[8,"170"],[9,116],[10,NaN],[11,-181],[15,1.1],[42,Infinity]]){
    const next=row.slice();next[key]=value;
    assert.throws(()=>validate(next));
  }
  assert.throws(()=>validate(row.slice(1)));
  const copy=L.validate(state);
  copy.rows[0][0]=0;
  assert.equal(state.rows[0][0],1);
  const full={version:1,rows:Array.from({length:L.limit},(_,i)=>row.map((x,k)=>k===8?50+i:x))};
  assert.equal(L.validate(full).rows.length,128);
  assert.throws(()=>L.add(full,change(original,{extra:2.5})),/full/);
  assert.throws(()=>L.apply(original,{sculpt:Array(81).fill(.181)}),/learned surface/);
  assert.throws(()=>L.apply(original,{sculpt:[0]}),/learned surface/);
  const max=L.apply(original,{sculpt:Array(81).fill(-.18)});
  assert.ok(max.result.edit.maxChange<=.180001);
  roundTrip(max);
});

test("classic browser scripts and Node learn and predict identically without file or network access",()=>{
  const context={CadCrown:C};
  const code=fs.readFileSync(path.join(__dirname,"cad-learn.js"),"utf8");
  vm.runInNewContext(code+"\nglobalThis.model=CadLearn;",context);
  const p=sculpt(original),node=L.add(L.empty(),p),browser=context.model.add(context.model.empty(),p);
  assert.equal(JSON.stringify(browser),JSON.stringify(node));
  assert.equal(JSON.stringify(context.model.predict(browser,original)),JSON.stringify(L.predict(node,original)));
});

test("optional scanned incisor and posterior studies keep learned edits through export and reload",t=>{
  const scans=process.env.OYUDENT_DENCT||"C:/workspace/oyudent-example";
  const src=process.env.OYUDENT_CAD_DATA||"C:/workspace/oyudent-cad-data";
  const files=[path.join(scans,"upper-jaw.ply.gz"),path.join(scans,"lower-jaw.ply.gz"),
    path.join(src,"incisor-21.ply"),path.join(src,"incisor-21-margin.json")];
  if(!files.every(f=>fs.existsSync(f)))return t.skip("Install the optional public studies.");
  const S=require("./cad-samples"),I=require("./cad-incisor");
  const [up,down,die,line]=files.map(f=>fs.readFileSync(f));
  S.install(zlib.gunzipSync(up),zlib.gunzipSync(down),die,JSON.parse(line.toString("utf8")));
  const studies=[S.posterior(),I.create(S.incisor,S.incisorLine,S.profiles.get(21).reference)];
  let model=L.empty();
  for(const p of studies){
    const expected=sculpt(p);
    model=L.add(model,expected);
    const result=preview(p,model);
    assert.equal(L.predict(model,p).count,1);
    assert.ok(rms(result,expected)<rms(p,expected));
    roundTrip(result);
  }
});
