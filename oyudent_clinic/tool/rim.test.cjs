'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const folder = path.join(__dirname,'../web/jaw');
const {orientation,measure,viewport} = require(path.join(folder,'rim-geometry.js'));
const p = (x,y) => ({x,y});
const at = angle => p(100*Math.cos(angle*Math.PI/180),100*Math.sin(angle*Math.PI/180));
const origin = p(0,0);
const near = (actual,expected,eps=1e-8) => assert.ok(Math.abs(actual-expected)<eps,actual+' vs '+expected);
const front = [p(399,308),p(601,308),p(207,487),p(793,509)];
const profile = y => [p(318,434),p(651,y),p(120,529),p(750,464)];

test('angle is not reported with missing or superimposed points',()=>{
  for(const q of [p(0,0),p(1,1),null,p(NaN,0),p(Infinity,0),undefined]) {
    assert.equal(orientation(origin,q),null);
    assert.equal(measure([origin,q,origin,at(0)]).absolute,null);
    assert.equal(measure([origin,at(0),q,origin]).delta,null);
  }
});
test('angles use undirected lines, measured in source pixels, positive clockwise',()=>{
  const result=(r,f)=>measure([origin,at(r),origin,at(f)]);
  for(const [r,f,expected] of [[0,0,0],[0,180,0],[0,45,45],[89,-89,2],[-89,89,-2],[90,90,0],[56,46,-10]]) {
    near(result(r,f).delta,expected);
  }
  near(result(0,90).absolute,90);
});
test('sample landmarks, all tragus options and reflected profile',()=>{
  near(measure(front).absolute,2.150,.001);
  for(const [y,angle] of [[367,5.49],[380,3.32],[393,1.13]]){
    const points=profile(y);
    const result=measure(points);
    near(result.absolute,angle,.005);
    near(measure(points.map(({x,y})=>p(1000-x,y))).delta,-result.delta);
  }
});
test('order, translation, zoom and a common rotation preserve parallelism error',()=>{
  for(let i=0;i<360;i++){
    const a=i*Math.PI/180, b=Math.sin(a),c=Math.cos(a);
    const [p1,p2,p3,p4]=profile(380).map(({x,y})=>p(93+2*(x*c-y*b),444+2*(x*b+y*c)));
    for(const list of [[p1,p2,p3,p4],[p2,p1,p3,p4],[p1,p2,p4,p3],[p2,p1,p4,p3]]){
      near(measure(list).delta,measure(profile(380)).delta);
    }
  }
});
test('viewport rejects letterboxes, clamps drags and reverses virtual zoom/pan',()=>{
  const vp=viewport(1000,760,1400,760);
  assert.equal(vp.local(p(100,10)),null);
  assert.deepEqual(vp.local(p(-10,790),true),p(0,760));
  for(const zoom of [1,1.1,2,4,6]){
    const v=viewport(1000,760,491,650,zoom,32,-81);
    near(measure(front.map(v.project)).absolute,measure(front).absolute);
    for(const q of front){
      const roundTrip=v.local(v.project(q));
      near(roundTrip.x,q.x);near(roundTrip.y,q.y);
    }
  }
});
test('local references exist and diagrams match the landmark frame',()=>{
  const read=name=>fs.readFileSync(path.join(folder,name));
  const html=read('rim.html').toString();
  const js=read('rim.js').toString();
  assert.match(html,/connect-src 'none'/);
  for(const [,file] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    assert.match(file,/^rim[-\w]*\.(css|js)$/);assert.ok(read(file).length>0);
  }
  for(const [,id] of js.matchAll(/\$\('(\w+)'\)/g))assert.ok(html.includes('id="'+id+'"'),id);
  for(const name of ['rim-front.png','rim-profile.png']) {
    const image=read(name);
    assert.equal(image.readUInt32BE(16),1000);assert.equal(image.readUInt32BE(20),760);
    assert.ok(js.includes(name));
  }
  assert.match(read('index.html').toString(),/src="rim-launch.js"/);
  assert.match(read('../index.html').toString(),/src="jaw\/rim-launch.js"/);
});
