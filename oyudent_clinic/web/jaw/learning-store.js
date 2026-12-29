"use strict";

// Each scope is one bounded record. IndexedDB serializes overlapping read/write
// transactions across tabs, including the read that precedes an upsert.
const LearningStore = (() => {
  const database = "cbct-jaw-studio-learning";
  const table = "examples";
  const limit = 128;
  const demos = new Map();
  const invalid = "Invalid learning data. Clear this group to start again.";
  const unavailable = "Local learning storage unavailable. Check browser storage permissions and free space.";
  let channel;
  const subscriptions = new Set();

  function validId(id) {
    return typeof id === "string" && /^[a-f0-9]{64}$/.test(id);
  }

  function numbers(values, length, bound) {
    if (!Array.isArray(values) || values.length !== length || Object.keys(values).length !== length) {
      throw new Error(invalid);
    }
    for (const value of values) {
      if (!Number.isFinite(value) || Math.abs(value) > bound) throw new Error(invalid);
    }
    return [...values];
  }

  function copyRow(row) {
    if (!row || !validId(row.id) || Object.keys(row).length !== 4 ||
        !["id","x","y","base"].every(key => Object.hasOwn(row, key))) {
      throw new Error(invalid);
    }
    return {id:row.id, x:numbers(row.x, 6, 200), y:numbers(row.y, 3, 10), base:numbers(row.base, 3, 10)};
  }

  function copyRows(rows) {
    if (!Array.isArray(rows) || rows.length > limit || Object.keys(rows).length !== rows.length) {
      throw new Error(invalid);
    }
    const copy = Array.from(rows, copyRow);
    if (new Set(copy.map(row => row.id)).size !== copy.length) throw new Error(invalid);
    return copy;
  }

  function open() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(database, 1);
      let blocked = false;
      request.onupgradeneeded = () => request.result.createObjectStore(table);
      request.onerror = request.onblocked = () => {
        blocked = true;
        reject(new Error(unavailable));
      };
      request.onsuccess = () => {
        if (blocked) request.result.close();
        else resolve(request.result);
      };
    });
  }

  async function access(scope, update) {
    if (typeof scope !== "string" || !scope.length) throw new Error("Missing learning group.");
    // A null update means clear. It must work even when a record is corrupt.
    const clearing = update === null;
    const writing = update !== undefined;
    if (scope.startsWith("demo:")) {
      if (clearing) demos.delete(scope);
      const rows = copyRows(demos.get(scope) || []);
      if (!update) return rows;
      const result = update(rows);
      demos.set(scope, copyRows(result));
      return result;
    }

    let db;
    try {
      db = await open();
      const result = await new Promise((resolve, reject) => {
        const tx = db.transaction(table, writing ? "readwrite" : "readonly");
        const store = tx.objectStore(table);
        let rows = [], failure;
        tx.oncomplete = () => resolve(rows);
        tx.onabort = () => reject(failure || new Error(unavailable));
        if (clearing) {
          store.delete(scope);
          return;
        }
        const read = store.openCursor(scope);
        read.onsuccess = () => {
          try {
            if (read.result) rows = copyRows(read.result.value);
            if (update) {
              rows = update(rows);
              store.put(rows, scope);
            }
          } catch (error) {
            failure = error;
            tx.abort();
          }
        };
      });
      if (writing && channel) {
        try { channel.postMessage(scope); } catch { /* The write already committed. */ }
      }
      return result;
    } catch (error) {
      throw error.message === invalid ? error : new Error(unavailable);
    } finally {
      db?.close();
    }
  }

  return {
    read: scope => access(scope),
    async save(scope, row) {
      const example = copyRow(row);
      return access(scope, rows => [...rows.filter(item => item.id !== example.id), example].slice(-limit));
    },
    async remove(scope, id) {
      if (!validId(id)) throw new Error(invalid);
      return access(scope, rows => rows.filter(row => row.id !== id));
    },
    clear: scope => access(scope, null),
    subscribe(listener) {
      if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return () => {};
      try {
        channel ??= new BroadcastChannel(database);
      } catch { return () => {}; } // Cross-tab refresh is optional.
      const receive = event => listener(event.data);
      subscriptions.add(receive);
      channel.addEventListener("message", receive);
      return () => {
        if (!subscriptions.delete(receive)) return;
        channel.removeEventListener("message", receive);
        if (!subscriptions.size) {
          channel.close();
          channel = null;
        }
      };
    }
  };
})();
if (typeof module !== "undefined") module.exports = LearningStore;
