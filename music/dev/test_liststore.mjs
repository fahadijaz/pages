import assert from "node:assert/strict";
import { createListStore, fileSafety, RETRY_MS, RECHECK_MS, SETTLED_MS, SENT_KEEP_MS } from "../liststore.js";

const copy = (x) => JSON.parse(JSON.stringify(x));
const base = [{ id: "a", name: "Road", files: ["1", "2"] }, { id: "b", name: "Calm", files: ["3"] }];

/** A device: its own settings, timers that run only when told, and a view of what the page was shown. */
function device(shared, name = "Phone", kept = new Map()) {
  const d = { kept, timers: [], shown: null, status: null, outside: 0, said: [], clock: shared.clock, quiet: true };
  const safety = fileSafety(async () => { if (shared.safetyFails) throw new Error("no safety"); return { data: copy(shared.safety) }; },
                            async (data) => { shared.safety = copy(data); shared.safetyWrites++; });
  d.source = {
    listsKey: "files", listsWhere: () => "drive:x", listsFrom: (s) => s.filter((p) => p && p.id).map((p) => ({ ...p })), listsTo: (l) => l,
    async readLists() { shared.reads++; if (shared.failRead > 0) { shared.failRead--; throw new Error("not readable"); } return { lists: copy(shared.lists), stamp: "s" + shared.rev }; },
    async writeLists(lists) { if (shared.failWrite > 0) { shared.failWrite--; throw new Error("not written"); } shared.lists = copy(lists); shared.rev++; shared.writes++; },
    listsQuiet: () => d.quiet, listsStamp: async () => { shared.stamps++; return "s" + shared.rev; }, ...safety,
  };
  d.store = createListStore({
    settings: { get: async (k, f) => (kept.has(k) ? copy(kept.get(k)) : f), set: async (k, v) => { kept.set(k, copy(v)); } },
    source: () => d.source, device: () => name, now: () => shared.clock.t,
    show: (lists, outside, status) => { d.shown = lists; d.status = status; if (outside) d.outside++; },
    say: (t) => d.said.push(t),
    timer: { set: (fn, ms) => { const t = { fn, ms }; d.timers.push(t); return t; }, clear: (t) => { d.timers = d.timers.filter((x) => x !== t); } },
  });
  /** Let the time pass: run the timers that are due, in order. */
  d.wait = async (ms) => { shared.clock.t += ms; for (const t of d.timers.filter((x) => (x.ms -= ms) <= 0)) { d.timers = d.timers.filter((x) => x !== t); await t.fn(); } };
  d.names = () => d.shown.map((p) => p.name);
  return d;
}
const world = (lists = base) => ({ lists: copy(lists), safety: {}, rev: 1, reads: 0, writes: 0, stamps: 0, safetyWrites: 0, failRead: 0, failWrite: 0, safetyFails: false, clock: { t: new Date(2026, 11, 30, 9).getTime() } });
const names = (w) => w.lists.map((p) => p.name);
const plus = (d, name, id = name) => d.store.save([...d.shown, { id, name, files: [] }]);

// ---- start, a change, and what is kept on the device
let w = world(), phone = device(w);
assert.equal(await phone.store.load(), null); assert.deepEqual(phone.names(), ["Road", "Calm"]); assert.deepEqual(phone.status, { waiting: 0, read: true }); assert.equal(w.writes, 0);
assert.equal(await plus(phone, "New"), true); assert.deepEqual(names(w), ["Road", "Calm", "New"]); assert.deepEqual(phone.status, { waiting: 0, read: true });
assert.deepEqual(phone.kept.get("listsSeen:drive:x").map((p) => p.name), ["Road", "Calm", "New"]);
assert.equal(w.safety.versions.length, 1); assert.deepEqual([w.safety.versions[0].why, w.safety.versions[0].device, w.safety.versions[0].lists.length], ["day", "Phone", 2]);   // P5: before the first change of the day

// ---- P1 and P6: a read fails at start; the change waits, shows as waiting, and goes out by itself
w = world(); w.failRead = 1; phone = device(w);
const failed = await phone.store.load();
assert.match(failed.message, /not readable/); assert.deepEqual(phone.names(), []); assert.deepEqual(phone.status, { waiting: 0, read: false });
w.failRead = 1;
assert.equal(await plus(phone, "Kept"), false); assert.equal(w.writes, 0); assert.deepEqual(phone.status, { waiting: 1, read: false }); assert.match(phone.said[0], /not saved yet/);
assert.deepEqual(phone.names(), ["Kept"]);
await phone.wait(RETRY_MS[1]);                                   // the second wait (the start already failed once): the retry, with nobody doing anything
assert.deepEqual(names(w), ["Road", "Calm", "Kept"]); assert.deepEqual(phone.names(), ["Road", "Calm", "Kept"]); assert.deepEqual(phone.status, { waiting: 0, read: true });
assert.equal(phone.outside, 1);                                  // the page is told to draw again
// the waits grow, and the last one repeats
w = world(); phone = device(w); await phone.store.load(); w.failWrite = 3; await plus(phone, "Slow");
assert.equal(phone.timers.at(-1).ms, RETRY_MS[0]); await phone.wait(RETRY_MS[0]); assert.equal(phone.timers.at(-1).ms, RETRY_MS[1]); await phone.wait(RETRY_MS[1]);
assert.equal(phone.timers.at(-1).ms, RETRY_MS[2]); await phone.wait(RETRY_MS[2]); assert.deepEqual(names(w), ["Road", "Calm", "Slow"]);
// P6: TAPE is closed with the change waiting; the next start sends it
w = world(); phone = device(w); await phone.store.load(); w.failWrite = 1; await plus(phone, "Offline");
let reopened = device(w, "Phone", phone.kept);
assert.equal(await reopened.store.load(), null); assert.deepEqual(names(w), ["Road", "Calm", "Offline"]); assert.deepEqual(reopened.status, { waiting: 0, read: true });
// a round nobody asked for does not run when the source says not now (signed out), and nothing is lost
w = world(); phone = device(w); await phone.store.load(); w.failWrite = 1; await plus(phone, "Later"); phone.quiet = false;
await phone.wait(RETRY_MS[0]); assert.equal(w.writes, 0); assert.deepEqual(phone.status, { waiting: 1, read: true });
phone.quiet = true; await phone.store.poll(); assert.deepEqual(phone.status, { waiting: 0, read: true }); assert.deepEqual(names(w), ["Road", "Calm", "Later"]);

// ---- P4: another device's change appears; the cheap stamp is asked, the playlists are read only when it changed
w = world(); phone = device(w); const car = device(w, "Car"); await phone.store.load(); await car.store.load();
await plus(phone, "From phone"); await phone.wait(SETTLED_MS + RECHECK_MS); await phone.wait(SETTLED_MS);      // settled: nothing sent is waiting for a check
let reads = w.reads, stamps = w.stamps;
assert.equal(await car.store.poll(), true); assert.deepEqual(car.names(), ["Road", "Calm", "From phone"]); assert.equal(car.outside, 1);
reads = w.reads;
assert.equal(await car.store.poll(), false); assert.equal(w.reads, reads); assert.ok(w.stamps > stamps); assert.equal(car.outside, 1);
assert.equal(w.safetyWrites, 1);                                 // looking never writes

// ---- P3: the car writes between the phone's read and write; the car's recheck puts its change back
w = world(); phone = device(w); const car2 = device(w, "Car"); await phone.store.load(); await car2.store.load();
const realWrite = phone.source.writeLists;
phone.source.writeLists = async (lists) => { phone.source.writeLists = realWrite; await plus(car2, "From car"); await realWrite(lists); };
await plus(phone, "From phone"); assert.deepEqual(names(w), ["Road", "Calm", "From phone"]);
await car2.wait(RECHECK_MS); assert.deepEqual(names(w), ["Road", "Calm", "From phone", "From car"]);
assert.ok(w.safety.versions.some((v) => v.why === "combine"));   // P5: before every combine
// sent steps are dropped after SETTLED_MS, and at start when older than SENT_KEEP_MS
await car2.wait(SETTLED_MS); await car2.wait(SETTLED_MS); assert.deepEqual(car2.kept.get("listSent:drive:x"), []);
w = world(); phone = device(w); await phone.store.load(); await plus(phone, "X"); w.lists = copy(base); w.clock.t += SENT_KEEP_MS + 1;
reopened = device(w, "Phone", phone.kept); await reopened.store.load(); assert.deepEqual(names(w), ["Road", "Calm"]);        // deleted elsewhere meanwhile: an old step does not bring it back

// ---- P7: a deleted playlist is kept and can be brought back; P5: restore goes back to a version
w = world(); phone = device(w); await phone.store.load();
await phone.store.save(phone.shown.filter((p) => p.id !== "b"));
assert.deepEqual(names(w), ["Road"]);
let sf = await phone.store.safety();
assert.deepEqual(sf.deleted.map((d) => [d.list.name, d.device, d.list.files]), [["Calm", "Phone", ["3"]]]);
assert.equal(await phone.store.bringBack(sf.deleted[0].list), true);
assert.deepEqual(names(w), ["Road", "Calm"]); assert.deepEqual((await phone.store.safety()).deleted, []);
// no bin, no delete: when the deleted playlist cannot be kept, it is not deleted
w.safetyFails = true;
assert.equal(await phone.store.save(phone.shown.filter((p) => p.id !== "a")), false); assert.deepEqual(names(w), ["Road", "Calm"]); assert.match(phone.said.at(-1), /copy to go back to/);
w.safetyFails = false; await phone.wait(RETRY_MS[0]); assert.deepEqual(names(w), ["Calm"]); assert.equal((await phone.store.safety()).deleted[0].list.name, "Road");
// an ordinary change is not held up when the version cannot be kept
w.safetyFails = true; assert.equal(await plus(phone, "Anyway"), true); w.safetyFails = false;
// restore: back to the first version of the day (Road and Calm); what was there is kept as a version, what goes is kept as deleted
sf = await phone.store.safety();
const first = sf.versions.at(-1);
assert.deepEqual(first.lists.map((p) => p.name), ["Road", "Calm"]);
assert.equal(await phone.store.restore(first.lists), true);
assert.deepEqual(names(w).sort(), ["Calm", "Road"]); assert.deepEqual(phone.names().sort(), ["Calm", "Road"]);
sf = await phone.store.safety();
assert.equal(sf.versions[0].why, "restore"); assert.deepEqual(sf.versions[0].lists.map((p) => p.name), ["Calm", "Anyway"]);
assert.deepEqual(sf.deleted.map((d) => d.list.name), ["Anyway"]);

// ---- playlists kept the earlier way come in as new playlists, once
w = world([]); phone = device(w); let done = 0;
phone.source.listsOld = async () => [{ id: "o", name: "Old PC list", files: ["9"] }]; phone.source.listsOldDone = async () => { done++; };
await phone.store.load(); assert.deepEqual(names(w), ["Old PC list"]); assert.equal(done, 1);

console.log("liststore: all checks passed");
