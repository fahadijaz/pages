// Playlists that several devices change: never write the whole list from memory. A device's change is kept as
// small steps (created, deleted, a field set, songs added, songs taken out, order), and a save reads the stored
// playlists again, applies only those steps, writes, and reads once more in case another device wrote in between.
// Pure: no page, no network. Tested with Node (dev/test_listsync.mjs).
//
// A stored playlist is {id, name, …, [key]: [song references]}. key is "files" for a shared file (paths in the
// music folder) and "ids" in this browser's own storage. Nothing here looks inside a reference, and fields this
// version does not know are carried along untouched.

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const refs = (p, key) => (Array.isArray(p[key]) ? p[key] : []);
const valid = (p) => p && typeof p === "object" && p.id;

/** The steps that turn before into after. Both are lists of stored playlists. */
export function diff(before, after, key) {
  const ops = [], old = new Map(before.filter(valid).map((p) => [p.id, p])), now = new Map(after.filter(valid).map((p) => [p.id, p]));
  for (const [id] of old) if (!now.has(id)) ops.push({ t: "delete", id });
  for (const [id, a] of now) {
    const b = old.get(id);
    if (!b) { ops.push({ t: "create", list: a }); continue; }
    for (const field of new Set([...Object.keys(b), ...Object.keys(a)])) {
      if (field === "id" || field === key || same(b[field], a[field])) continue;
      ops.push(field in a ? { t: "set", id, field, value: a[field] } : { t: "set", id, field });
    }
    const was = refs(b, key), is = refs(a, key);
    const added = is.filter((r) => !was.includes(r)), taken = was.filter((r) => !is.includes(r));
    if (taken.length) ops.push({ t: "take", id, refs: taken });
    if (added.length) ops.push({ t: "add", id, refs: added });
    if (!added.length && !taken.length && !same(was, is)) ops.push({ t: "order", id, refs: is });
  }
  return ops;
}

/**
 * Stored playlists with a device's steps applied. A step for a playlist that is no longer there is dropped
 * (another device deleted it). Applying the same steps twice gives the same result.
 */
export function apply(stored, ops, key) {
  let out = stored.slice();
  const change = (id, fn) => { out = out.map((p) => (valid(p) && p.id === id ? fn(p) : p)); };
  for (const op of ops) {
    if (op.t === "create") {
      if (out.some((p) => valid(p) && p.id === op.list.id)) change(op.list.id, (p) => ({ ...p, [key]: [...refs(p, key), ...refs(op.list, key).filter((r) => !refs(p, key).includes(r))] }));
      else out.push(op.list);
    } else if (op.t === "delete") out = out.filter((p) => !(valid(p) && p.id === op.id));
    else if (op.t === "set") change(op.id, (p) => { const q = { ...p }; if ("value" in op) q[op.field] = op.value; else delete q[op.field]; return q; });
    else if (op.t === "add") change(op.id, (p) => ({ ...p, [key]: [...refs(p, key), ...op.refs.filter((r, i, a) => !refs(p, key).includes(r) && a.indexOf(r) === i)] }));
    else if (op.t === "take") change(op.id, (p) => ({ ...p, [key]: refs(p, key).filter((r) => !op.refs.includes(r)) }));
    else if (op.t === "order") change(op.id, (p) => {
      const have = refs(p, key);
      return { ...p, [key]: [...op.refs.filter((r) => have.includes(r)), ...have.filter((r) => !op.refs.includes(r))] };
    });
  }
  return out;
}

/** How often a save writes again when other devices keep writing in between. */
export const TRIES = 4;

/**
 * Bring a device's steps into the stored playlists.
 * @param {{read: () => Promise<{lists: object[]}>, write: (lists: object[], seen: object) => Promise<void>}} io
 *   read throws when the playlists could not be read (never answers "none" for that); write gets what read gave.
 * @returns {Promise<{lists: object[], wrote: number, refused: boolean}>} The stored playlists as last read.
 *   refused: the store took the write but would not keep the change (the PC guards other people's playlists).
 * @throws when reading or writing fails, or other devices kept writing: the steps then stay with the device.
 */
export async function push(io, ops, key, tries = TRIES) {
  let seen = await io.read(), wrote = 0;
  for (;;) {
    const want = apply(seen.lists, ops, key);
    if (same(want, seen.lists)) return { lists: seen.lists, wrote, refused: false };
    if (wrote >= tries) throw new Error("other devices kept changing the playlists");
    const before = seen.lists;
    await io.write(want, seen);
    wrote++;
    seen = await io.read();
    if (wrote > 1 && same(seen.lists, before)) return { lists: seen.lists, wrote, refused: true };
  }
}

// ---------------------------------------------------------------- going back: versions and deleted playlists
// Kept beside the playlists as {versions: [{at, device, why, lists}], deleted: [{at, device, list}]}:
// the stored playlists as they were before the first change of a day, before a combine and before a restore
// (the newest VERSIONS of them), and every deleted playlist for BIN_DAYS. desktop_api.py does the same on the PC.

export const VERSIONS = 20, BIN_DAYS = 30;
const DAY_MS = 86400000;
const pad = (n) => String(n).padStart(2, "0");
/** The calendar day of a time on this device, "2026-12-30". */
export const dayOf = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

/** What was read, in the expected form; anything else in it is dropped. */
export function cleanSafety(s) {
  return { versions: Array.isArray(s?.versions) ? s.versions.filter((v) => v && Number(v.at) > 0 && Array.isArray(v.lists)) : [],
           deleted: Array.isArray(s?.deleted) ? s.deleted.filter((d) => d && Number(d.at) > 0 && valid(d.list)) : [] };
}

/**
 * The safety record after one save. stored: the playlists as stored right now, before the save writes.
 * @param {{device?: string, combine?: boolean, restore?: boolean, bin?: string[], unbin?: string[]}} change
 *   combine: another device changed the playlists since this device last read them. restore: this save goes back
 *   to a version. bin: ids this save deletes. unbin: ids this save brings back.
 * @returns {{safety: object, changed: boolean}}
 */
export function changeSafety(safety, stored, change, now) {
  const s = cleanSafety(safety), before = JSON.stringify(s), device = String(change.device || "").slice(0, 40);
  const why = change.restore ? "restore" : change.combine ? "combine" : s.versions.some((v) => dayOf(v.at) === dayOf(now)) ? "" : "day";
  const newest = s.versions.reduce((a, v) => (!a || v.at > a.at ? v : a), null);
  if (why && stored.some(valid) && !(newest && same(newest.lists, stored))) s.versions.push({ at: now, device, why, lists: stored });
  s.versions = s.versions.sort((a, b) => b.at - a.at).slice(0, VERSIONS);
  for (const id of change.bin || []) {
    const list = stored.find((p) => valid(p) && p.id === id);
    if (list) s.deleted = [...s.deleted.filter((d) => d.list.id !== id), { at: now, device, list }];
  }
  s.deleted = s.deleted.filter((d) => !(change.unbin || []).includes(d.list.id) && now - d.at < BIN_DAYS * DAY_MS).sort((a, b) => b.at - a.at);
  return { safety: s, changed: JSON.stringify(s) !== before };
}
