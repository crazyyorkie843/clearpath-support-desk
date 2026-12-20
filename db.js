// Local database (IndexedDB). Everything is saved on the device first, so the app works offline.
const DB_NAME = 'clearpath-desk';
const DB_VERSION = 1;
// Synced collections. Every record has id, createdAt, updatedAt and an optional deleted flag.
const STORES = ['tasks', 'conversations', 'contacts', 'owners', 'categories', 'recordings', 'templates', 'board'];
let _db;

function openDB() {
  if (_db) return Promise.resolve(_db);
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');      // local-only settings
      if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs');    // audio files, local-only
    };
    req.onsuccess = () => { _db = req.result; resolve(_db); };
    req.onerror = () => reject(req.error);
  });
}

function tx(store, mode, fn) {
  return openDB().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let out;
    Promise.resolve(fn(s)).then(v => { out = v; });
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  }));
}
const reqP = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const nowISO = () => new Date().toISOString();

const DB = {
  STORES,
  uid,
  async all(store, includeDeleted = false) {
    const rows = await tx(store, 'readonly', s => reqP(s.getAll()));
    return includeDeleted ? rows : rows.filter(r => !r.deleted);
  },
  get(store, id) { return tx(store, 'readonly', s => reqP(s.get(id))); },
  async put(store, rec, { touch = true } = {}) {
    const r = { ...rec };
    if (!r.id) r.id = uid();
    if (!r.createdAt) r.createdAt = nowISO();
    if (touch) { r.updatedAt = nowISO(); r.device = await DB.deviceId(); }
    await tx(store, 'readwrite', s => reqP(s.put(r)));
    DB.changed();
    return r;
  },
  async putRaw(store, rec) { await tx(store, 'readwrite', s => reqP(s.put(rec))); },
  async remove(store, id) {
    const r = await DB.get(store, id);
    if (!r) return;
    // Soft delete so the deletion can sync to the other device.
    await DB.put(store, { id: r.id, createdAt: r.createdAt, deleted: true, title: r.title || r.name || '' });
  },
  async clearStore(store) { await tx(store, 'readwrite', s => reqP(s.clear())); },
  async meta(key, value) {
    if (value === undefined) return tx('meta', 'readonly', s => reqP(s.get(key)));
    await tx('meta', 'readwrite', s => reqP(s.put(value, key)));
    return value;
  },
  async deviceId() {
    if (DB._dev) return DB._dev;
    let d = await DB.meta('deviceId');
    if (!d) { d = uid(); await DB.meta('deviceId', d); }
    return (DB._dev = d);
  },
  blobPut(key, blob) { return tx('blobs', 'readwrite', s => reqP(s.put(blob, key))); },
  blobGet(key) { return tx('blobs', 'readonly', s => reqP(s.get(key))); },
  blobDel(key) { return tx('blobs', 'readwrite', s => reqP(s.delete(key))); },

  // Full snapshot of synced data (no audio blobs) for backups and device sync.
  async snapshot() {
    const data = {};
    for (const s of STORES) data[s] = await DB.all(s, true);
    return {
      app: 'clearpath-desk', version: 1,
      exportedAt: nowISO(),
      device: await DB.deviceId(),
      deviceName: (await DB.meta('deviceName')) || '',
      data
    };
  },

  // Merge another device's snapshot. Newest edit wins, except records changed on BOTH
  // devices since the last sync with that device: those come back as conflicts to decide.
  async merge(snap) {
    if (!snap || snap.app !== 'clearpath-desk') throw new Error('This file is not a ClearPath Support Desk backup.');
    const syncLog = (await DB.meta('syncLog')) || {};
    const lastSync = syncLog[snap.device] || '1970-01-01T00:00:00.000Z';
    const result = { added: 0, updated: 0, kept: 0, conflicts: [] };
    for (const store of STORES) {
      const incoming = (snap.data && snap.data[store]) || [];
      for (const theirs of incoming) {
        const mine = await DB.get(store, theirs.id);
        if (!mine) { await DB.putRaw(store, theirs); result.added++; continue; }
        if (mine.updatedAt === theirs.updatedAt) continue;
        const mineChanged = mine.updatedAt > lastSync;
        const theirsChanged = theirs.updatedAt > lastSync;
        if (mineChanged && theirsChanged && snap.device !== (await DB.deviceId()) && !mine.deleted && !theirs.deleted && JSON.stringify(strip(mine)) !== JSON.stringify(strip(theirs))) {
          result.conflicts.push({ store, mine, theirs });
        } else if (theirs.updatedAt > mine.updatedAt) {
          await DB.putRaw(store, theirs); result.updated++;
        } else result.kept++;
      }
    }
    syncLog[snap.device] = snap.exportedAt;
    await DB.meta('syncLog', syncLog);
    if (snap.deviceName) {
      const names = (await DB.meta('deviceNames')) || {};
      names[snap.device] = snap.deviceName;
      await DB.meta('deviceNames', names);
    }
    DB.changed();
    return result;
  },
  async resolveConflict(c, keep) {
    const rec = keep === 'theirs' ? c.theirs : c.mine;
    // Re-stamp so the chosen version wins on the next sync too.
    await DB.put(c.store, rec);
  },

  _listeners: new Set(),
  onChange(fn) { DB._listeners.add(fn); },
  changed() { for (const fn of DB._listeners) try { fn(); } catch (e) { console.error(e); } }
};

function strip(r) { const { updatedAt, device, ...rest } = r; return rest; }

window.DB = DB;
