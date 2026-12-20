// Local database (IndexedDB). Everything is saved on the device first, so the app works offline.
//
// Optional encryption ("lock"): a random 256-bit data key encrypts every record and audio file
// with AES-GCM. The data key itself is stored only in wrapped (encrypted) form, twice:
//   1. wrapped with a key derived from the passphrase (PBKDF2-SHA256, 600,000 rounds)
//   2. wrapped with a key derived from the recovery key (a random 120-bit code the user saves)
// Either one unlocks the data. Nothing secret is stored unencrypted, and the data key only lives
// in memory while the app is unlocked. Sync and backup files carry the encrypted records plus the
// wrapped keys, so the other device opens them with the same passphrase or recovery key.
const DB_NAME = 'clearpath-desk';
const DB_VERSION = 1;
// Synced collections. Every record has id, createdAt, updatedAt and an optional deleted flag.
const STORES = ['tasks', 'conversations', 'contacts', 'owners', 'categories', 'recordings', 'templates', 'board'];
const PLAIN_FIELDS = ['id', 'createdAt', 'updatedAt', 'device', 'deleted'];
const PASS_ITER = 600000, RECOVERY_ITER = 100000;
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

// ---------- crypto helpers ----------
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = buf => { const b = new Uint8Array(buf); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const rand = n => crypto.getRandomValues(new Uint8Array(n));
const RC_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford base32: no I, L, O, U
function newRecoveryCode() {
  const bytes = rand(24);
  const chars = [...bytes].map(x => RC_ALPHABET[x % 32]).join(''); // 24 chars × 5 bits = 120 bits
  return chars.match(/.{4}/g).join('-');
}
function normRecovery(code) {
  return String(code || '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1').replace(/U/g, 'V');
}
async function kdf(secret, salt, iterations) {
  const base = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['wrapKey', 'unwrapKey']);
}
async function wrapWith(dataKey, secret, iterations) {
  const salt = rand(16), iv = rand(12);
  const kek = await kdf(secret, salt, iterations);
  const wrapped = await crypto.subtle.wrapKey('raw', dataKey, kek, { name: 'AES-GCM', iv });
  return { salt: b64(salt), iv: b64(iv), iter: iterations, key: b64(wrapped) };
}
async function unwrapWith(w, secret) {
  const kek = await kdf(secret, unb64(w.salt), w.iter);
  return crypto.subtle.unwrapKey('raw', unb64(w.key), kek, { name: 'AES-GCM', iv: unb64(w.iv) }, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}
async function sealRec(rec, key) {
  if (!key || rec.enc) return rec;
  const out = {};
  for (const f of PLAIN_FIELDS) if (rec[f] !== undefined) out[f] = rec[f];
  const iv = rand(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(rec.id) }, key, enc.encode(JSON.stringify(rec)));
  out.enc = { iv: b64(iv), ct: b64(ct) };
  return out;
}
async function openRec(raw, key) {
  if (!raw || !raw.enc) return raw;
  if (!key) throw new Error('locked');
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(raw.enc.iv), additionalData: enc.encode(raw.id) }, key, unb64(raw.enc.ct));
  return { ...JSON.parse(dec.decode(pt)), ...Object.fromEntries(PLAIN_FIELDS.filter(f => raw[f] !== undefined).map(f => [f, raw[f]])) };
}
async function sealBlob(blob, key) {
  if (!key || !(blob instanceof Blob)) return blob;
  const iv = rand(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, await blob.arrayBuffer());
  return { enc: 1, iv, ct, type: blob.type };
}
async function openBlob(v, key) {
  if (!v || !v.enc) return v;
  if (!key) throw new Error('locked');
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: v.iv }, key, v.ct);
  return new Blob([pt], { type: v.type });
}

const DB = {
  STORES,
  uid,
  _key: null,
  // ----- records (decrypted view) -----
  async all(store, includeDeleted = false) {
    const raw = await DB.allRaw(store);
    const rows = [];
    for (const r of raw) rows.push(await openRec(r, DB._key));
    return includeDeleted ? rows : rows.filter(r => !r.deleted);
  },
  async get(store, id) { return openRec(await DB.getRaw(store, id), DB._key); },
  async put(store, rec, { touch = true } = {}) {
    const r = { ...rec };
    delete r.enc;
    if (!r.id) r.id = uid();
    if (!r.createdAt) r.createdAt = nowISO();
    if (touch) { r.updatedAt = nowISO(); r.device = await DB.deviceId(); }
    await DB.putRaw(store, r);
    DB.changed();
    return r;
  },
  // Write a record as given. Plain records are encrypted when the lock is on; sealed ones pass through.
  async putRaw(store, rec) {
    if (DB.isLocked()) throw new Error('locked');
    const r = await sealRec(rec, DB._key);
    await tx(store, 'readwrite', s => reqP(s.put(r)));
  },
  allRaw(store) { return tx(store, 'readonly', s => reqP(s.getAll())); },
  getRaw(store, id) { return tx(store, 'readonly', s => reqP(s.get(id))); },
  async remove(store, id) {
    const r = await DB.get(store, id);
    if (!r) return;
    // Soft delete so the deletion can sync to the other device.
    await DB.put(store, { id: r.id, createdAt: r.createdAt, deleted: true });
  },
  async clearStore(store) { await tx(store, 'readwrite', s => reqP(s.clear())); },
  async meta(key, value) {
    if (value === undefined) return tx('meta', 'readonly', s => reqP(s.get(key)));
    await tx('meta', 'readwrite', s => reqP(s.put(value, key)));
    return value;
  },
  async metaDel(key) { await tx('meta', 'readwrite', s => reqP(s.delete(key))); },
  async deviceId() {
    if (DB._dev) return DB._dev;
    let d = await DB.meta('deviceId');
    if (!d) { d = uid(); await DB.meta('deviceId', d); }
    return (DB._dev = d);
  },
  async blobPut(key, blob) { const v = await sealBlob(blob, DB._key); return tx('blobs', 'readwrite', s => reqP(s.put(v, key))); },
  async blobGet(key) { return openBlob(await tx('blobs', 'readonly', s => reqP(s.get(key))), DB._key); },
  blobDel(key) { return tx('blobs', 'readwrite', s => reqP(s.delete(key))); },

  // ----- lock / vault -----
  _vault: undefined,
  async loadVault() { DB._vault = (await DB.meta('vault')) || null; return DB._vault; },
  vault() { return DB._vault; },
  isLocked() { return !!DB._vault && !DB._key; },
  lock() { DB._key = null; },
  async unlock(passphrase) {
    try { DB._key = await unwrapWith(DB._vault.pass, passphrase); return true; } catch { return false; }
  },
  async unlockWithRecovery(code) {
    try { DB._key = await unwrapWith(DB._vault.recovery, normRecovery(code)); return true; } catch { return false; }
  },
  // Unwrap another vault's data key (from a sync file) with a passphrase or recovery code.
  async keyFor(vault, secret) {
    try { return await unwrapWith(vault.pass, secret); } catch {}
    try { return await unwrapWith(vault.recovery, normRecovery(secret)); } catch {}
    return null;
  },
  // Turn the lock on: new data key, wrapped by passphrase and recovery key, then encrypt everything.
  async enableLock(passphrase) {
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
    const code = newRecoveryCode();
    const vault = { id: uid(), v: 1, createdAt: nowISO(), updatedAt: nowISO(), pass: await wrapWith(key, passphrase, PASS_ITER), recovery: await wrapWith(key, normRecovery(code), RECOVERY_ITER) };
    await DB._adopt(vault, key);
    return code;
  },
  async _adopt(vault, key) {
    DB._key = key;
    await DB._reencryptAll(null, key);
    await DB.meta('vault', vault);
    DB._vault = vault;
  },
  async changePassphrase(newPass) {
    const v = { ...DB._vault, updatedAt: nowISO(), pass: await wrapWith(DB._key, newPass, PASS_ITER) };
    await DB.meta('vault', v); DB._vault = v;
  },
  async newRecoveryKey() {
    const code = newRecoveryCode();
    const v = { ...DB._vault, updatedAt: nowISO(), recovery: await wrapWith(DB._key, normRecovery(code), RECOVERY_ITER) };
    await DB.meta('vault', v); DB._vault = v;
    return code;
  },
  async disableLock() {
    await DB._reencryptAll(DB._key, null);
    await DB.metaDel('vault'); DB._vault = null; DB._key = null;
  },
  // Decrypt with `from` (or plain) and write back encrypted with `to` (or plain).
  async _reencryptAll(from, to) {
    for (const s of STORES) {
      for (const raw of await DB.allRaw(s)) {
        const plain = await openRec(raw, from);
        const out = await sealRec(plain, to);
        await tx(s, 'readwrite', st => reqP(st.put(out)));
      }
    }
    const keys = await tx('blobs', 'readonly', s => reqP(s.getAllKeys()));
    for (const k of keys) {
      const v = await tx('blobs', 'readonly', s => reqP(s.get(k)));
      const blob = await openBlob(v, from);
      const out = await sealBlob(blob, to);
      await tx('blobs', 'readwrite', s => reqP(s.put(out, k)));
    }
  },

  // Full snapshot of synced data (no audio) for backups and device sync. Encrypted when locked.
  async snapshot() {
    const data = {};
    for (const s of STORES) data[s] = DB._vault ? await DB.allRaw(s) : await DB.all(s, true);
    return {
      app: 'clearpath-desk', version: 2,
      exportedAt: nowISO(),
      device: await DB.deviceId(),
      deviceName: (await DB.meta('deviceName')) || '',
      encrypted: !!DB._vault,
      vault: DB._vault || null,
      data
    };
  },

  // What a sync file needs before it can be merged: null, or {needSecret, vault} when it is
  // encrypted with a lock this device doesn't share yet.
  needsSecret(snap) {
    if (!snap.vault) return null;
    if (DB._vault && DB._vault.id === snap.vault.id) return null;
    return { vault: snap.vault, join: !DB._vault };
  },

  // Merge another device's snapshot. Newest edit wins, except records changed on BOTH
  // devices since the last sync with that device: those come back as conflicts to decide.
  // theirKey: the data key for an encrypted file from a different lock (see needsSecret).
  async merge(snap, { theirKey } = {}) {
    if (!snap || snap.app !== 'clearpath-desk') throw new Error('This file is not a ClearPath Support Desk backup.');
    if (DB.isLocked()) throw new Error('Unlock the app first.');
    let incomingKey = null;
    if (snap.vault) {
      if (DB._vault && DB._vault.id === snap.vault.id) {
        incomingKey = DB._key;
        // Same lock: take the newer passphrase / recovery wrapping (e.g. passphrase changed on the other device).
        if (snap.vault.updatedAt > DB._vault.updatedAt) { await DB.meta('vault', snap.vault); DB._vault = snap.vault; }
      } else {
        if (!theirKey) throw Object.assign(new Error('This file is locked with a passphrase.'), { code: 'NEED_SECRET' });
        incomingKey = theirKey;
        if (!DB._vault) await DB._adopt(snap.vault, theirKey); // join the other device's lock
      }
    }
    const sameKey = incomingKey && incomingKey === DB._key;
    const syncLog = (await DB.meta('syncLog')) || {};
    const lastSync = syncLog[snap.device] || '1970-01-01T00:00:00.000Z';
    const me = await DB.deviceId();
    const result = { added: 0, updated: 0, kept: 0, conflicts: [] };
    for (const store of STORES) {
      const incoming = (snap.data && snap.data[store]) || [];
      for (const theirsRaw of incoming) {
        // Records from a different lock are decrypted here and re-encrypted with ours by putRaw.
        const theirs = sameKey ? theirsRaw : await openRec(theirsRaw, incomingKey);
        const mineRaw = await DB.getRaw(store, theirs.id);
        if (!mineRaw) { await DB.putRaw(store, theirs); result.added++; continue; }
        if (mineRaw.updatedAt === theirs.updatedAt) continue;
        const mineChanged = mineRaw.updatedAt > lastSync;
        const theirsChanged = theirs.updatedAt > lastSync;
        if (mineChanged && theirsChanged && snap.device !== me && !mineRaw.deleted && !theirs.deleted) {
          const mine = await openRec(mineRaw, DB._key), theirsPlain = await openRec(theirs, incomingKey);
          if (JSON.stringify(strip(mine)) !== JSON.stringify(strip(theirsPlain))) { result.conflicts.push({ store, mine, theirs: theirsPlain }); continue; }
        }
        if (theirs.updatedAt > mineRaw.updatedAt) { await DB.putRaw(store, theirs); result.updated++; }
        else result.kept++;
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

function strip(r) { const { updatedAt, device, enc: _e, ...rest } = r; return rest; }

window.DB = DB;
