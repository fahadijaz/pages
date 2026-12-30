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
