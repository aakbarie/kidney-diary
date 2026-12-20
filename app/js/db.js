// Local, encrypted storage. Nothing here ever leaves the device.
//
// - IndexedDB holds three stores: "keys", "settings", "entries".
// - Every settings and entry record is encrypted with AES-GCM.
// - The AES key is generated on this device as NON-EXTRACTABLE, so page
//   scripts can use it but can never read or export its bytes.
// - The phone's own screen lock protects the device; a later version adds an
//   app lock (passkey / WebAuthn) on top.

const DB_NAME = 'kidney-diary';
const DB_VERSION = 1;
const KEY_ID = 'main';

let dbPromise = null;
let keyPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of ['keys', 'settings', 'entries']) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(store, mode, fn) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const t = db.transaction(store, mode);
        const s = t.objectStore(store);
        let result;
        Promise.resolve(fn(s)).then((r) => (result = r));
        t.oncomplete = () => resolve(result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      })
  );
}

function reqP(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getKey() {
  if (keyPromise) return keyPromise;
  keyPromise = (async () => {
    const existing = await tx('keys', 'readonly', (s) => reqP(s.get(KEY_ID)));
    if (existing) return existing;
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ]);
    await tx('keys', 'readwrite', (s) => reqP(s.put(key, KEY_ID)));
    return key;
  })();
  return keyPromise;
}

const enc = new TextEncoder();
const dec = new TextDecoder();

async function seal(obj) {
  const key = await getKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(obj)));
  return { iv, data };
}

async function open(rec) {
  if (!rec) return null;
  const key = await getKey();
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: rec.iv }, key, rec.data);
  return JSON.parse(dec.decode(plain));
}

export async function getSettings() {
  const rec = await tx('settings', 'readonly', (s) => reqP(s.get('settings')));
  return open(rec);
}

export async function saveSettings(settings) {
  const rec = await seal(settings);
  await tx('settings', 'readwrite', (s) => reqP(s.put(rec, 'settings')));
}

// Entries are keyed by local date "YYYY-MM-DD"; each holds all fields logged that day.
export async function getEntry(date) {
  const rec = await tx('entries', 'readonly', (s) => reqP(s.get(date)));
  return (await open(rec)) || {};
}

export async function saveEntry(date, entry) {
  const rec = await seal(entry);
  await tx('entries', 'readwrite', (s) => reqP(s.put(rec, date)));
}

export async function allEntries() {
  // Issue both requests at once so the transaction stays active.
  const [keys, values] = await tx('entries', 'readonly', (s) =>
    Promise.all([reqP(s.getAllKeys()), reqP(s.getAll())])
  );
  const out = {};
  for (let i = 0; i < keys.length; i++) out[keys[i]] = await open(values[i]);
  return out;
}

export async function replaceAll(settings, entries) {
  await saveSettings(settings);
  for (const [date, entry] of Object.entries(entries)) await saveEntry(date, entry);
}

export async function eraseEverything() {
  const db = await openDb();
  db.close();
  dbPromise = null;
  keyPromise = null;
  await reqP(indexedDB.deleteDatabase(DB_NAME));
}

// Ask the browser not to evict our data. Safari grants this more readily for
// apps added to the Home Screen.
export async function requestPersistence() {
  if (!navigator.storage || !navigator.storage.persist) return false;
  if (await navigator.storage.persisted()) return true;
  return navigator.storage.persist();
}
