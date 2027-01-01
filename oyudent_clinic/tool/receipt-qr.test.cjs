'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const vm=require('node:vm');
const fs=require('node:fs');
const script=require.resolve('../web/hub/receipt-qr.js');
const {matrix,draw}=require(script);
const example=n=>('0123456789ABCDEF0123+/mnopqrstuv=').repeat(32).slice(0,n);

// Generated independently via qrcode-terminal/vendor/QRCode(version, 0=M),
// addData(example(n)), makeImpl(false, mask). SHA-256 of row-major ASCII
// '0'/'1' preserves exact comparison of every module without vendoring npm.
const samples=[
  [1,4,2,"ab3b70fc8262767b6076d80755ac1d6b2fedb79040d67673617873839255631e"],
  [62,4,2,"685a083f53c15319bf1fdbc17c4961fe348d30a925899e8f50b348728bb86aca"],
  [63,6,4,"1c3187eb7f37e047a789183ddbff46547c0cc6bda0cad8ca68de0baf2cd58e19"],
  [106,6,2,"ded28a0a91292daf01d6bd9c93e9e61e465f91e224b4787b11c7af59c85616ff"],
  [107,8,2,"c04f267aad2c4e737821de0693f01d0446781c68eb3fde391ae73ec43277af58"],
  [152,8,6,"d3c74db94f3c52213668776dba55169c5ea2043558f16ce91ce4733f1325da2e"],
  [153,10,2,"2567f3a401ca7973321d6ed77c023b95b2c1274c606c3fef331da683a7e65ebd"],
  [213,10,2,"8c56c733160fec63ec4b325f67def6ade494ff81567aab5319edbd7f0233dc60"],
  [214,12,2,"5d35d04ca5e3ea245f2a9d7b7285d4bc26cbd76a2a6af5eab7fb6f6380ec4f47"],
  [287,12,2,"3e6f1e2b0c3d1bc9dc1f5e562bce048e1b23d0f4d71e2969b1686bc8d5d4016c"],
  [288,13,2,"9cc5cecf8f58713d7c24be8dfa32a361dd4c49c76f1fae215cb55bcc7205b051"],
  [331,13,2,"6ddef2734f414f45d93145f6e94abb14e56a44802e59e31afccaf0ead46839c5"],
  [332,16,2,"73719d120e674d46f2054babdc28cc4587b9eab7904bb162871982d522136761"],
  [450,16,2,"f4eecdbbafdaa62cc7a1a20b8d6f85256f5f22770db3e6880084567f3e057e73"],
  [451,20,2,"c15a10f09870e8c839bb6c368d3d39458fb89b9691097d95b09be63234cab2fd"],
  [666,20,2,"888f31ae8ee7b5e8adc5982f4eb938516cccae6089aea0bc56deceb2a07fe32b"],
];
test('receipt size transitions match independent QR symbols including interleaving and version bits',()=>{
  for(const [n,v,mask,expected] of samples){
    const grid=matrix(example(n)),side=v*4+17;
    assert.equal(grid.length,side);
    assert.ok(grid.every(row=>row.length===side&&row.every(bit=>typeof bit==='boolean')));
    const digest=createHash('sha256').update(grid.flat().map(Number).join('')).digest('hex');
    assert.equal(digest,expected,'version '+v+' mask '+mask+' at '+n+' bytes');
  }
});
test('invalid receipts clear old codes, reject control characters and cannot act as a link encoder',()=>{
  for(const value of [false,null,{},42,'','   ','a\n','b\0','Ө','http://local/phone',
      '//test','  https://example.com/p/o','javascript:alert(1)','data:text/plain,abc','0'.repeat(667)]){
    const node={old:true,replaceChildren(){this.old=false}};
    assert.equal(draw(value,node),false);
    assert.equal(node.old,false);
  }
  assert.equal(draw(example(130),null),false);
});
test('browser renderer emits only an inline SVG with a four-module margin, no readable receipt payload',()=>{
  const element=tag=>({tag,attrs:{},children:[],
    append(...nodes){this.children.push(...nodes)},replaceChildren(){this.children=[]},
    setAttribute(key,v){this.attrs[key]=v}});
  // Sandbox deliberately has no networking, clipboard or storage.
  const context={document:{createElementNS(ns,tag){
    assert.equal(ns,'http://www.w3.org/2000/svg');
    return element(tag);
  }}};
  vm.runInNewContext(fs.readFileSync(script,'utf8'),context);
  const node=element('div'),value=example(300);
  assert.equal(context.OyudentReceiptQR(value,node),true);
  assert.equal(node.children.length,1);
  const [svg]=node.children,[bg,path]=svg.children,grid=matrix(value),extent=grid.length+8;
  assert.equal(svg.tag,'svg');
  assert.equal(svg.attrs.viewBox,'0 0 '+extent+' '+extent);
  assert.equal(bg.attrs.fill,'#fff');
  assert.equal(path.attrs.fill,'#000');
  const dark=[...path.attrs.d.matchAll(/M(\d+) (\d+)h1v1h-1z/g)];
  assert.equal(dark.length,grid.flat().filter(Boolean).length);
  for(const [,x,y] of dark)assert.equal(grid[y-4][x-4],true);
  assert.ok(!JSON.stringify(node).includes(value));
  assert.equal(context.OyudentReceiptQR('',node),false);
  assert.equal(node.children.length,0);
});
