// Storage for the music library, all inside the browser:
//   song details  -> IndexedDB store "songs"
//   cover thumbs  -> IndexedDB store "covers"
//   audio files   -> the browser's private file store (OPFS) when it can write there, else IndexedDB store "blobs"

const DB_NAME = "music-library";
const DB_VERSION = 1;
const AUDIO_DIR = "songs";
let dbPromise = null;
let opfsDir;          // undefined = not tried yet, null = not usable

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const name of ["songs", "covers", "blobs", "settings"]) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function run(store, mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req && req.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  }));
}

async function audioDir() {
  if (opfsDir !== undefined) return opfsDir;
  try {
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle(AUDIO_DIR, { create: true });
    const probe = await dir.getFileHandle(".probe", { create: true });
    if (typeof probe.createWritable !== "function") throw new Error("cannot write here");
    await dir.removeEntry(".probe");
    opfsDir = dir;
  } catch (e) { opfsDir = null; }
  return opfsDir;
}

export const songs = {
  all: () => run("songs", "readonly", (s) => s.getAll()),
  put: (song) => run("songs", "readwrite", (s) => s.put(song, song.id)),
  remove: (id) => run("songs", "readwrite", (s) => s.delete(id)),
};

export const covers = {
  get: (id) => run("covers", "readonly", (s) => s.get(id)),
  put: (id, blob) => run("covers", "readwrite", (s) => s.put(blob, id)),
  remove: (id) => run("covers", "readwrite", (s) => s.delete(id)),
};

export const settings = {
  get: (key, fallback) => run("settings", "readonly", (s) => s.get(key)).then((v) => (v === undefined ? fallback : v)),
  set: (key, value) => run("settings", "readwrite", (s) => s.put(value, key)),
};

export const audio = {
  /** Save a song's audio. Returns "files" or "database" (where it went). */
  async put(id, blob) {
    const dir = await audioDir();
    if (dir) {
      try {
        const handle = await dir.getFileHandle(id, { create: true });
        const w = await handle.createWritable();
        await w.write(blob);
        await w.close();
        return "files";
      } catch (e) { try { await dir.removeEntry(id); } catch (e2) { /* nothing was written */ } }
    }
    await run("blobs", "readwrite", (s) => s.put(blob, id));
    return "database";
  },
  /** Load a song's audio as a Blob, or null when it is missing. */
  async get(id) {
    const dir = await audioDir();
    if (dir) {
      try { return await (await dir.getFileHandle(id)).getFile(); } catch (e) { /* try the database */ }
    }
    return (await run("blobs", "readonly", (s) => s.get(id))) || null;
  },
  async remove(id) {
    const dir = await audioDir();
    if (dir) { try { await dir.removeEntry(id); } catch (e) { /* was not there */ } }
    await run("blobs", "readwrite", (s) => s.delete(id));
  },
};

/**
 * Delete every song kept at this address on this device: songs added here, their covers, and copies of Drive songs.
 * Settings (sign-in, look, who is listening) stay. Nothing in Google Drive or on the PC is touched.
 */
export async function wipeSongs() {
  for (const store of ["songs", "covers", "blobs"]) await run(store, "readwrite", (s) => s.clear());
  const dir = await audioDir();
  if (dir) {
    const names = [];
    for await (const name of dir.keys()) names.push(name);
    for (const name of names) { try { await dir.removeEntry(name); } catch (e) { /* gone already */ } }
  }
}

/** Space used and allowed, in bytes (0 when the browser does not say). */
export async function space() {
  try {
    const e = await navigator.storage.estimate();
    return { used: e.usage || 0, quota: e.quota || 0 };
  } catch (e) { return { used: 0, quota: 0 }; }
}

/** Ask the browser not to clear the library when space runs low. Returns true when granted. */
export async function protect() {
  try { return !!(navigator.storage.persist && await navigator.storage.persist()); } catch (e) { return false; }
}
