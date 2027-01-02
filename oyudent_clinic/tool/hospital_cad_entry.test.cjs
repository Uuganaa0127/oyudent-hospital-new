'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const transform = require('./hospital_cad_entry.cjs');
const asset = fs.readFileSync(path.join(__dirname, '../assets/studios/splint.html'), 'utf8');
const html = transform(asset);

// Run the bundled CAD parser, transforms, order and setup on synthetic scans.
// Only the browser controls and the 3D canvas are replaced.
function fixture(search = '?mode=cad', hash = '#case') {
  const nodes = new Map();
  const element = () => ({
    children: [], dataset: {}, classList: {toggle() {}},
    append(child) {this.children.push(child); nodes.set(child.id, child);},
    querySelectorAll() {return this.children;},
    replaceChildren(...a) {this.children = a;},
    setAttribute(k, v) {this[k] = String(v);},
    getAttribute(k) {return this[k];},
    showModal() {this.open = true;},
    close() {this.open = false;}
  });
  const document = {
    createElement: element, body: element(),
    getElementById(id) {
      if (!nodes.has(id) && id !== 'setupSwapArch' && id !== 'setupDialog') nodes.set(id, element());
      return nodes.get(id);
    }
  };
  const $ = id => document.getElementById('setup' + id);
  const select = n => $('Chart').onclick({target: {closest: () => ({dataset: {fdi: String(n)}})}});
  const upper = element(), lower = element();
  upper.dataset.fdi = '16'; lower.dataset.fdi = '36';
  $('Chart').children = [upper, lower];
  const ctx = vm.createContext({
    TextDecoder, TextEncoder, atob, URLSearchParams, location: {search, hash},
    document, Option: class {}, CadSamples: {init() {}, available() {return false;}}
  });
  ctx.window = ctx;
  for (const [,attrs,key,src] of html.matchAll(/<script([^>]*)>\s*\/\/ ([^\r\n]+)\r?\n([\s\S]*?)<\/script>/g)) {
    if (!attrs.includes('data-cad-kernel') && !['cad-setup.js','cad-order.js'].includes(key)) continue;
    vm.runInContext(src, ctx, {filename:key});
    if (key === 'cad-setup.js') break;
  }
  const {entry,setup} = vm.runInContext('CadView.create=()=>({cam:{},fit(){},update(){}});({entry:HospitalCADEntry,setup:CadSetup})',ctx);
  const result = {entry, document, $, select, upper, lower, async open(files) {
    ctx.hospitalCase = files;
    await entry.launch(project => {
      result.project = project;
      setup.open({project,first:true,apply: q => {result.applied = q;}});
    });
  }};
  return result;
}
function scan(kind, z, width = 24) {
  const obj = ['v 0 0 '+z,'v '+width+' 0 '+z,'v 0 '+width+' '+z,'f 1 2 3'].join('\n');
  return {kind, name: kind + '.obj', async arrayBuffer() {return new TextEncoder().encode(obj).buffer;}};
}

test('CAD entry stays isolated from splint, night guard and legacy startup', () => {
  assert.equal(transform(html),html);
  assert.match(html,/if\(HospitalCADEntry\.active\)\{HospitalCADEntry\.launch\(caseSetup\);return;\}/);
  for (const search of ['', '?mode=splint', '?mode=nightguard']) assert.equal(fixture(search).entry.active,false);
});

test('CAD accepts a linked pair in either order and swaps native meshes before manual design', async () => {
  const h = fixture();
  await h.open([scan('lower',1), scan('upper',5)]);
  assert.equal(h.document.getElementById('switchSplint').hidden,true);
  assert.equal(h.$('Dialog').open,true);
  assert.equal(h.$('Splints').hidden,true);
  assert.equal(h.$('Study').hidden,true);
  assert.equal(h.$('Create').disabled,true);
  assert.equal(h.upper.disabled,false); assert.equal(h.lower.disabled,true);
  assert.equal(h.project.axis,'-Z');
  assert.equal(h.project.scan.vertices[2],-5);
  assert.equal(h.project.opposing.vertices[2],-1);
  h.select(16);
  assert.equal(h.$('Create').disabled,false);
  h.$('SwapArch').onclick();
  assert.equal(h.$('Create').disabled,true);
  assert.equal(h.upper.disabled,true); assert.equal(h.lower.disabled,false);
  h.select(36);
  h.$('Create').onclick();
  assert.equal(h.applied.tooth,36);
  assert.equal(h.applied.raw,h.project.other);
  assert.equal(h.applied.other,h.project.raw);
  assert.equal(h.applied.axis,'+Z');
  assert.equal(h.applied.scan.vertices[2],1);
  assert.equal(h.applied.opposing.vertices[2],5);
  assert.equal(h.applied.demo,false);
});

test('one lower scan keeps the lower arch without fabricating an antagonist', async () => {
  const h = fixture();
  await h.open([scan('lower',1)]);
  assert.equal(h.project.axis,'+Z');
  assert.equal(h.project.opposing,null);
  assert.equal(h.$('SwapArch').hidden,true);
  assert.equal(h.upper.disabled,true);
  h.select(16);
  h.$('Create').onclick();
  assert.equal(h.applied,undefined);
  assert.match(h.$('Info').textContent,/working arch/);
});

test('an invalid linked scan cannot fall back to a study or open a partial pair', async () => {
  for (const files of [undefined, [], [scan('photo',0)], [scan('lower',1),scan('lower',2)],
    [scan('upper',2),scan('lower',0,400)], [scan('upper',0),{kind:'lower',name:'bad.stl',arrayBuffer: async () => new ArrayBuffer(0)}]]) {
    const h = fixture();
    await h.open(files);
    assert.equal(h.$('Dialog'),undefined);
    assert.equal(h.project,undefined);
    assert.match(h.document.body.children.at(-1).textContent,/CAD could not open/);
  }
});

test('practice CAD keeps its explicit study choice and suppresses duplicate splint links', async () => {
  const h = fixture('?mode=cad','');
  await h.open();
  assert.equal(h.$('Dialog').open,true);
  assert.equal(h.$('Splints').hidden,true);
  assert.equal(h.$('Study')['aria-pressed'],'true');
  assert.match(h.$('Badge').textContent,/Teaching/);
});
