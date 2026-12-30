// The playlists of this device: what is shown, what is waiting to be saved, and the rounds that bring both
// together with the stored playlists. No page here: the page gives a source to read and write through, a place
// to keep things on the device, and two functions to show the result. The rules themselves are in listsync.js.
// Tested with Node (dev/test_liststore.mjs).
//
// A source gives: listsKey, listsWhere(), listsFrom(stored), listsTo(lists), readLists() (throws when the playlists
// could not be read; may give a stamp that changes when the stored playlists change), writeLists(lists, seen),
// changeSafety(change, stored, now) and readSafety() (versions and deleted playlists), and optionally
// listsQuiet() (false: a round nobody asked for must not run now), listsStamp() (cheap: the stamp only),
// listsOld() / listsOldDone() (playlists kept the earlier way).

import { diff, apply, push, changeSafety, cleanSafety } from "./listsync.js";

/** Steps that were sent are checked again this long after a save, and are settled after SETTLED_MS. */
export const RECHECK_MS = 4000, SETTLED_MS = 20000;
/** Sent steps older than this at start are dropped: an old step must not undo a later, deliberate change. */
export const SENT_KEEP_MS = 600000;
/** A save that failed is tried again by itself after these waits (the last one repeats). */
export const RETRY_MS = [5000, 15000, 60000];

/** Versions and deleted playlists kept in one file: read it, change it, write it when it changed. */
export function fileSafety(read, write) {
  return {
    readSafety: async () => (await read()).data,
    async changeSafety(change, stored, now) {
      const seen = await read(), next = changeSafety(seen.data, stored, change, now);
      if (next.changed) await write(next.safety, seen);
    },
  };
}

/**
 * @param {object} o
 * @param {{get: Function, set: Function}} o.settings  The device's own store.
 * @param {() => object} o.source  The source in use now.
 * @param {() => string} o.device  This device's name, for versions and deleted playlists.
 * @param {(lists: object[], outside: boolean, status: {waiting: number, read: boolean}) => void} o.show
 *   Called whenever the playlists or their state changed. outside: the change came from the stored playlists
 *   (another device), not from what the person just did here.
 * @param {(text: string) => void} o.say  A short message for the person.
 */
export function createListStore({ settings, source, device, show, say, now = () => Date.now(),
                                  timer = { set: (fn, ms) => setTimeout(fn, ms), clear: (t) => clearTimeout(t) } }) {
  const st = { ops: [], sent: [], read: false, where: "", lists: [], seen: null, stamp: "", restore: false, fails: 0 };
  let chain = Promise.resolve(), recheck = 0, retry = 0;
  const keys = () => ({ ops: "listOps:" + st.where, sent: "listSent:" + st.where, seen: "listsSeen:" + st.where });
  const status = () => ({ waiting: st.ops.length, read: st.read });
  const put = (lists, outside) => { st.lists = lists; show(lists, outside, status()); };
  const quietOk = (src) => !src.listsQuiet || src.listsQuiet();

  /** One round: read the stored playlists, bring in this device's steps, take the result. Rounds never overlap. */
  function round() {
    const run = async () => {
      const src = source(), key = src.listsKey, sending = st.ops.slice(), at = now(), restore = st.restore;
      const bin = sending.filter((o) => o.t === "delete").map((o) => o.id), unbin = sending.filter((o) => o.t === "create").map((o) => o.list.id);
      let stamp = "";
      const got = await push({
        read: async () => { const r = await src.readLists(); stamp = r.stamp || ""; return r; },
        write: async (lists, seen) => {
          const change = { device: device(), combine: !!st.seen && JSON.stringify(st.seen) !== JSON.stringify(seen.lists), restore, bin, unbin };
          try { await src.changeSafety(change, seen.lists, at); }
          catch (e) { if (bin.length || restore) throw new Error("the copy to go back to could not be saved: " + e.message); }
          await src.writeLists(lists, seen);
        } }, [...st.sent.flatMap((x) => x.ops), ...sending], key);
      st.read = true; st.fails = 0; st.seen = got.lists; st.stamp = stamp;
      if (restore) st.restore = false;
      st.ops = st.ops.slice(sending.length);
      st.sent = got.refused ? [] : st.sent.filter((x) => at - x.at < SETTLED_MS).concat(sending.length ? [{ ops: sending, at }] : []);
      const k = keys();
      await Promise.all([settings.set(k.ops, st.ops), settings.set(k.sent, st.sent), settings.set(k.seen, got.lists)]);
      const shown = JSON.stringify(st.lists);
      st.lists = src.listsFrom(apply(got.lists, st.ops, key));
      if (got.refused) say("The PC did not take that playlist change");
      timer.clear(recheck); timer.clear(retry);
      if (st.sent.length) recheck = timer.set(quiet, st.sent.some((x) => now() - x.at < RECHECK_MS) ? RECHECK_MS : SETTLED_MS);
      return JSON.stringify(st.lists) !== shown;
    };
    const next = chain.then(run, run);
    chain = next.catch(() => {});
    return next;
  }
  function tryLater() {
    timer.clear(retry);
    if (st.where && (st.ops.length || st.sent.length || !st.read)) retry = timer.set(quiet, RETRY_MS[Math.min(st.fails++, RETRY_MS.length - 1)]);
  }
  /** A round nobody asked for: no message, and never when the source says not now (signed out). */
  function quiet() {
    if (!st.where || !quietOk(source())) return Promise.resolve(false);
    return round().then((changed) => { put(st.lists, changed); return changed; }, () => { put(st.lists, false); tryLater(); return false; });
  }
  async function queue(ops, lists) {
    // A playlist that comes back: its earlier delete must not be sent again by a check of what was sent.
    const back = new Set(ops.filter((o) => o.t === "create").map((o) => o.list.id));
    if (back.size) st.sent = st.sent.map((x) => ({ ...x, ops: x.ops.filter((o) => !(o.t === "delete" && back.has(o.id))) })).filter((x) => x.ops.length);
    st.ops.push(...ops); put(lists, false);
    try { await settings.set(keys().ops, st.ops); } catch (e) { /* kept in memory for this visit */ }
    try { await round(); put(st.lists, false); return true; }
    catch (e) {
      put(st.lists, false); tryLater();
      say("Playlists not saved yet (" + e.message + "). The change is kept on this device and sent later.");
      return false;
    }
  }

  return {
    status,
    /** At start, and when the music folder changes. Gives null, or the error when the playlists could not be read. */
    async load() {
      const src = source();
      timer.clear(recheck); timer.clear(retry);
      Object.assign(st, { where: src.listsWhere(), read: false, seen: null, stamp: "", restore: false, fails: 0 });
      const k = keys();
      st.ops = await settings.get(k.ops, []).catch(() => []);
      st.sent = (await settings.get(k.sent, []).catch(() => [])).filter((x) => now() - x.at < SENT_KEEP_MS);
      const old = src.listsOld ? await src.listsOld().catch(() => []) : [];
      if (old.length) { st.ops.push(...diff([], src.listsTo(old), src.listsKey)); await settings.set(k.ops, st.ops); await src.listsOldDone(); }
      try { await round(); put(st.lists, false); return null; }
      catch (e) {                                           // not read: show what this device saw last, and write nothing until a read works
        const last = await settings.get(k.seen, []).catch(() => []);
        put(src.listsFrom(apply(last, st.ops, src.listsKey)), false); tryLater();
        return e;
      }
    },
    /** The person changed the playlists here: lists is the whole new list as the page holds it. */
    save(lists) {
      const src = source(), ops = diff(src.listsTo(st.lists), src.listsTo(lists), src.listsKey);
      if (!ops.length) { put(lists, false); return Promise.resolve(true); }
      return queue(ops, lists);
    },
    /** Look whether another device changed the playlists (P4). Cheap when the source can tell without reading them. */
    async poll() {
      const src = source();
      if (!st.where || !quietOk(src)) return false;
      if (st.read && !st.ops.length && !st.sent.length && src.listsStamp) {
        try { const stamp = await src.listsStamp(); if (stamp && stamp === st.stamp) return false; } catch (e) { return false; }
      }
      return quiet();
    },
    /** Versions to go back to and deleted playlists, newest first. Throws when they cannot be read. */
    async safety() { return cleanSafety(await source().readSafety()); },
    /** Go back to a version: its playlists (stored form) become the playlists. What is stored now is kept as a version first. */
    restore(lists) {
      const src = source(), key = src.listsKey;
      if (!st.read) return Promise.reject(new Error("the playlists were not read yet"));
      const ops = diff(apply(st.seen, st.ops, key), lists, key);
      if (!ops.length) return Promise.resolve(true);
      st.restore = true;
      return queue(ops, src.listsFrom(lists));
    },
    /** Bring a deleted playlist back (stored form, from safety().deleted). */
    bringBack(list) {
      const src = source(), op = { t: "create", list };
      return queue([op], src.listsFrom(apply(src.listsTo(st.lists), [op], src.listsKey)));
    },
  };
}
