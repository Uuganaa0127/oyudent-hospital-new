// node --test test/scan/scan_folders_web.test.cjs
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const bridge = require('node:fs').readFileSync(
  require.resolve('../../web/scan-folders.js'), 'utf8');

function browser(saved = new Map()) {
  const indexedDB = {
    open() {
      const result = {
        transaction() {
          const tx = {
            objectStore: () => ({
              get: key => ({result: saved.get(key)}),
              put: (value, key) => { saved.set(key, value); return {result: key}; },
              delete: key => { saved.delete(key); return {}; },
            }),
          };
          queueMicrotask(() => tx.oncomplete());
          return tx;
        },
      };
      const request = {result};
      queueMicrotask(() => request.onsuccess());
      return request;
    },
  };
  const context = {indexedDB, navigator: {}};
  vm.runInNewContext(bridge, context);
  const api = context.oyudentScanFolders;
  assert.equal(api.supported, false);
  context.showDirectoryPicker = async options => {
    assert.equal(options.mode, 'read');
    if (!context.next) throw new DOMException('cancel', 'AbortError');
    return context.next;
  };
  assert.equal(api.supported, true);
  return {
    ...api,
    choose: (kind, next) => { context.next = next; return api.choose(kind); },
  };
}

function folder(name, ...items) {
  return {
    name, kind: 'directory', prompts: 0,
    isSameEntry: async function(other) { return this === other; },
    async resolve(other) {
      if (other === this) return [];
      for (const item of items) {
        if (item === other) return [item.name];
        const sub = await item.resolve?.(other);
        if (sub) return [item.name, ...sub];
      }
      return null;
    },
    async *values() { yield* items; },
    async queryPermission() { return 'prompt'; },
    async requestPermission({mode}) {
      assert.equal(mode, 'read');
      this.prompts++;
      return this.denied ? 'denied' : 'granted';
    },
  };
}

test('separate roots persist across tabs, cancel and overlap preserve both choices', async () => {
  const handles = new Map();
  const api = browser(handles);
  const subfolder = folder('CBCT child');
  const cbct = folder('CBCT', subfolder);
  const oral = folder('Oral');
  assert.equal((await api.choose('cbct', cbct)).value, 'CBCT');
  assert.equal((await api.choose('oral', oral)).value, 'Oral');
  assert.equal((await api.choose('oral')).value, null);
  for (const invalid of [cbct, subfolder, folder('Parent', cbct)]) {
    assert.equal((await api.choose('oral', invalid)).error, 'overlap');
  }
  const reopened = browser(handles);
  assert.equal((await reopened.saved('cbct')).value, 'CBCT');
  assert.equal((await reopened.saved('oral')).value, 'Oral');
  assert.equal(cbct.prompts + oral.prompts, 0);
  oral.denied = true;
  assert.equal((await reopened.files('oral', () => true, 10, 2)).error, 'unavailable');
  assert.equal(oral.prompts, 1);
  await reopened.forget('oral');
  assert.equal((await api.saved('oral')).value, null);
  assert.equal((await api.saved('cbct')).value, 'CBCT');
});

test('metadata only until read, with depth, item, change and revocation checks', async () => {
  const api = browser();
  let reads = 0;
  const scan = {
    name: '001.dcm', kind: 'file', lastModified: 88, size: 2,
    async getFile() { return this; },
    async arrayBuffer() { reads++; return new Uint8Array([1, 2]).buffer; },
  };
  const cbct = folder('CBCT', folder('Series', scan), {kind: 'file', name: 'notes.txt'});
  await api.choose('cbct', cbct);
  const list = (count, depth) => api.files('cbct', s => s.endsWith('.dcm'), count, depth);
  assert.equal((await list(2, 1)).error, 'limit');
  assert.equal((await list(3, 0)).error, 'limit');
  const rows = (await list(3, 1)).value;
  assert.equal(rows.length, 1);
  const row = rows[0];
  assert.equal(row.path, 'Series/001.dcm');
  assert.equal((await row.check()).error, undefined);
  assert.equal(reads, 0);
  assert.deepEqual([...(await row.read()).value], [1, 2]);
  scan.lastModified++;
  assert.equal((await row.read()).error, 'changed');
  scan.lastModified--;
  scan.size++;
  assert.equal((await row.check()).error, 'changed');
  await api.forget('cbct');
  assert.equal((await row.read()).error, 'unavailable');
  assert.equal(reads, 1);
});
