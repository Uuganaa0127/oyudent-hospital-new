const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// This is the same pure function used by both camera pages. Simulate
// movement in an otherwise still camera image without opening a webcam.
const source = readFileSync(path.join(__dirname, '../lib/handcue/camera_document.dart'), 'utf8');
const body = source.slice(source.indexOf('function foreground('), source.indexOf('async function sample('));
const measure = vm.runInNewContext(body + '\nforeground');
const reference = new Uint8ClampedArray(96 * 54 * 4).fill(32);
const capture = (frame) => Array.from(measure(frame, reference));

test('mirrored camera maps the right side of an input frame to the left control', () => {
  for (const [x, expected] of [[68,[100,0,0]], [36,[0,100,0]], [4,[0,0,100]]]) {
    const frame = reference.slice();
    for(let y=11;y<43;y++) {
      frame.fill(210, (y*96+x)*4, (y*96+x+24)*4);
    }
    assert.deepEqual(capture(frame), expected);
  }
});

test('small light changes and motion outside zones are ignored', () => {
  const frame = reference.slice().fill(40);
  frame.fill(200, 0, 96*11*4);
  assert.deepEqual(capture(frame), [0,0,0]);
  assert.deepEqual(capture(reference.slice().fill(220)), [100,100,100]);
});
