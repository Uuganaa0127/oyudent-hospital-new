// Only the two user-approved directory handles persist. Lists and file data
// stay in the current tab and are never copied into the settings database.
(() => {
  'use strict';

  const readOnly = {mode: 'read'};
  const store = 'folders';
  let connection;

  function database() {
    return connection ??= new Promise((resolve, reject) => {
      const request = indexedDB.open('oyudent-scan-folders', 1);
      request.onupgradeneeded = () => request.result.createObjectStore(store);
      request.onerror = () => {
        connection = null;
        reject(request.error);
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onclose = () => { connection = null; };
        db.onversionchange = () => { db.close(); connection = null; };
        resolve(db);
      };
    });
  }

  async function transaction(mode, run) {
    const db = await database();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, mode);
      const request = run(tx.objectStore(store));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  }

  const saved = kind => transaction('readonly', s => s.get(kind));

  // Return only known error codes across the Dart boundary. Browser errors
  // may contain a filename, which must not appear in logs or error notices.
  async function result(operation) {
    try {
      return {value: await operation()};
    } catch (error) {
      return {error: ['overlap', 'limit', 'changed'].includes(error) ? error : 'unavailable'};
    }
  }

  async function choose(kind) {
    let handle;
    try {
      // Open synchronously from the Flutter user's click.
      handle = await showDirectoryPicker({mode: 'read', id: 'oyudent-' + kind});
    } catch (error) {
      if (error.name === 'AbortError') return null;
      throw error;
    }
    const save = async () => {
      const other = await saved(kind === 'cbct' ? 'oral' : 'cbct');
      if (other && (await handle.isSameEntry(other) ||
          await handle.resolve(other) !== null || await other.resolve(handle) !== null)) {
        throw 'overlap';
      }
      await transaction('readwrite', s => s.put(handle, kind));
      return handle.name;
    };
    // Serialize overlapping selections made in separate tabs.
    return navigator.locks ? navigator.locks.request('oyudent-scan-folders', save) : save();
  }

  async function files(kind, accepts, maxItems, maxDepth) {
    const root = await saved(kind);
    if (!root || (await root.queryPermission(readOnly) !== 'granted' &&
        await root.requestPermission(readOnly) !== 'granted')) {
      throw 'unavailable';
    }
    const entries = [];
    let visited = 0;
    async function checkRoot() {
      const current = await saved(kind);
      if (!current || !await root.isSameEntry(current)) throw 'unavailable';
    }

    async function visit(folder, prefix, depth) {
      if (depth > maxDepth) throw 'limit';
      for await (const item of folder.values()) {
        if (++visited > maxItems) throw 'limit';
        const path = prefix + item.name;
        if (item.kind === 'directory') {
          await visit(item, path + '/', depth + 1);
        } else if (item.kind === 'file' && accepts(item.name)) {
          const {size, lastModified} = await item.getFile();
          async function verify() {
            await checkRoot();
            const parts = await root.resolve(item);
            if (!parts || parts.join('/') !== path) throw 'changed';
            const file = await item.getFile();
            if (file.size !== size || file.lastModified !== lastModified) throw 'changed';
            return file;
          }
          entries.push({
            path, size, modified: lastModified,
            check: () => result(async () => { await verify(); }),
            read: () => result(async () => {
              const file = await verify();
              const bytes = new Uint8Array(await file.arrayBuffer());
              await verify();
              return bytes;
            }),
          });
        }
      }
    }
    await visit(root, '', 0);
    await checkRoot();
    return entries;
  }

  globalThis.oyudentScanFolders = {
    get supported() {
      try {
        return typeof showDirectoryPicker === 'function' && !!globalThis.indexedDB;
      } catch (_) {
        return false;
      }
    },
    saved: kind => result(async () => (await saved(kind))?.name ?? null),
    choose: kind => result(() => choose(kind)),
    forget: kind => result(() => transaction('readwrite', s => s.delete(kind))),
    files: (...args) => result(() => files(...args)),
  };
})();
