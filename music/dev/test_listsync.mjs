import assert from "node:assert/strict";
import { diff, apply, push, TRIES } from "../listsync.js";

const K = "files";
const base = [{ id: "a", name: "Road", files: ["1", "2"] }, { id: "b", name: "Calm", files: ["3"], icon: "🌙", later: { x: 1 } }];
const copy = (x) => JSON.parse(JSON.stringify(x));

// ---- diff: one step per kind of change
assert.deepEqual(diff(base, base, K), []);
assert.deepEqual(diff(base, [...base, { id: "c", name: "New", files: [] }], K), [{ t: "create", list: { id: "c", name: "New", files: [] } }]);
assert.deepEqual(diff(base, [base[0]], K), [{ t: "delete", id: "b" }]);
assert.deepEqual(diff(base, [{ ...base[0], name: "Trip" }, base[1]], K), [{ t: "set", id: "a", field: "name", value: "Trip" }]);
assert.deepEqual(diff(base, [base[0], { id: "b", name: "Calm", files: ["3"], later: { x: 1 } }], K), [{ t: "set", id: "b", field: "icon" }]);
assert.deepEqual(diff(base, [{ ...base[0], files: ["1", "2", "9"] }, base[1]], K), [{ t: "add", id: "a", refs: ["9"] }]);
assert.deepEqual(diff(base, [{ ...base[0], files: ["2"] }, base[1]], K), [{ t: "take", id: "a", refs: ["1"] }]);
assert.deepEqual(diff(base, [{ ...base[0], files: ["2", "1"] }, base[1]], K), [{ t: "order", id: "a", refs: ["2", "1"] }]);
assert.deepEqual(diff([{ id: "a", name: "x", ids: ["1"] }], [{ id: "a", name: "x", ids: ["1", "2"] }], "ids"), [{ t: "add", id: "a", refs: ["2"] }]);

// ---- apply: only the device's change, on whatever is stored now
const other = [...copy(base), { id: "z", name: "From car", files: ["7"] }];             // another device added a playlist and a song
other[0].files.push("8");
let got = apply(other, [{ t: "create", list: { id: "c", name: "From phone", files: [] } }, { t: "add", id: "a", refs: ["9"] }], K);
assert.deepEqual(got.map((p) => p.name), ["Road", "Calm", "From car", "From phone"]);
assert.deepEqual(got[0].files, ["1", "2", "8", "9"]);
assert.deepEqual(got[1], base[1]);                                                       // fields this version does not know stay
assert.deepEqual(apply(other, [{ t: "take", id: "a", refs: ["1"] }], K)[0].files, ["2", "8"]);
assert.deepEqual(apply(other, [{ t: "delete", id: "b" }], K).map((p) => p.id), ["a", "z"]);
assert.equal(apply(other, [{ t: "set", id: "a", field: "name", value: "Trip" }], K)[0].name, "Trip");
assert.equal("icon" in apply(other, [{ t: "set", id: "b", field: "icon" }], K)[1], false);
assert.deepEqual(apply(other, [{ t: "order", id: "a", refs: ["2", "1"] }], K)[0].files, ["2", "1", "8"]);
// a playlist another device deleted: steps for it are dropped, nothing comes back by accident
assert.deepEqual(apply([base[1]], [{ t: "add", id: "a", refs: ["9"] }, { t: "set", id: "a", field: "name", value: "T" }], K), [base[1]]);
// twice is the same as once (a save that was cut off and sent again)
for (const ops of [[{ t: "create", list: { id: "c", name: "N", files: ["1"] } }], [{ t: "add", id: "a", refs: ["9", "9"] }], [{ t: "take", id: "a", refs: ["1"] }], [{ t: "delete", id: "b" }]]) {
  assert.deepEqual(apply(apply(other, ops, K), ops, K), apply(other, ops, K));
}
assert.deepEqual(apply(other, [{ t: "add", id: "a", refs: ["9", "9", "1"] }], K)[0].files, ["1", "2", "8", "9"]);
// entries that are not playlists are carried along, never dropped
const odd = [{ note: "no id" }, null, ...copy(base)];
assert.deepEqual(apply(odd, [{ t: "delete", id: "a" }], K), [{ note: "no id" }, null, base[1]]);
assert.deepEqual(apply(other, diff(base, base, K), K), other);
assert.deepEqual(copy(other[0].files), ["1", "2", "8"]);                                 // the input is not changed

// ---- push: read, apply, write, read once more
function store(lists) {
  const s = { lists: copy(lists), reads: 0, writes: 0, failRead: 0, failWrite: 0, between: null, keep: null,
    io: {
      async read() { s.reads++; if (s.failRead-- > 0) throw new Error("not readable"); return { lists: copy(s.lists), mark: s.reads }; },
      async write(lists, seen) {
        assert.ok(seen && seen.mark, "write gets what read gave");
        if (s.failWrite-- > 0) throw new Error("not written");
        if (s.between) { const fn = s.between; s.between = null; fn(s); }
        s.writes++; s.lists = s.keep ? s.keep(copy(lists)) : copy(lists);
      } } };
  return s;
}
const mine = [{ t: "create", list: { id: "c", name: "From phone", files: [] } }];
let s = store(base), r = await push(s.io, mine, K);
assert.deepEqual(s.lists.map((p) => p.name), ["Road", "Calm", "From phone"]); assert.equal(r.wrote, 1); assert.equal(s.reads, 2); assert.deepEqual(r.lists, s.lists);
// nothing to change: no write
s = store(base); r = await push(s.io, [], K); assert.equal(s.writes, 0); assert.equal(r.wrote, 0);
s = store(base); await push(s.io, [{ t: "add", id: "a", refs: ["1"] }], K); assert.equal(s.writes, 0);
// P1: a read that fails is never taken as "no playlists", and nothing is written
s = store(base); s.failRead = 1;
await assert.rejects(push(s.io, mine, K), /not readable/); assert.equal(s.writes, 0); assert.deepEqual(s.lists, base);
// a write that fails leaves the stored playlists as they were
s = store(base); s.failWrite = 1;
await assert.rejects(push(s.io, mine, K), /not written/); assert.deepEqual(s.lists, base);
// P3: another device's write lands just after ours (it had read before us): seen on reading once more, and combined again
s = store(base);
const realWrite = s.io.write;
s.io.write = async (lists, seen) => { await realWrite(lists, seen); if (s.writes === 1) s.lists = [...copy(base), { id: "z", name: "From car", files: [] }]; };
r = await push(s.io, mine, K);
assert.deepEqual(s.lists.map((p) => p.name), ["Road", "Calm", "From car", "From phone"]); assert.equal(r.wrote, 2);
// the other order: the car writes between our read and our write, so ours lands on top of the car's and the car's is gone.
// No read of ours can see that. The car finds out when it pushes the steps it sent once more, which the player does a few seconds later.
s = store(base);
const cars = [{ t: "create", list: { id: "z", name: "From car", files: [] } }];
s.between = (st) => { st.lists = apply(st.lists, cars, K); };
await push(s.io, mine, K);
assert.deepEqual(s.lists.map((p) => p.name), ["Road", "Calm", "From phone"]);
r = await push(s.io, cars, K);
assert.deepEqual(s.lists.map((p) => p.name), ["Road", "Calm", "From phone", "From car"]); assert.equal(r.wrote, 1);
// other devices that never stop: give up after TRIES writes, and say so
s = store(base);
s.io.write = async (lists, seen) => { await realWriteOf(s)(lists, seen); s.lists = copy(base); };
function realWriteOf(st) { return async (lists) => { assert.ok(st.writes < TRIES, "more writes than TRIES"); st.writes++; st.lists = copy(lists); }; }
let n = 0; s.io.read = async () => ({ lists: [...copy(base), { id: "n" + n++, name: "noise", files: [] }], mark: 1 });
await assert.rejects(push(s.io, mine, K), /kept changing/); assert.equal(s.writes, TRIES);
// a store that will not keep the change (the PC guarding someone else's playlist): stop, report, do not loop
s = store(base); s.keep = (lists) => lists.filter((p) => p.id !== "c");
r = await push(s.io, mine, K); assert.equal(r.refused, true); assert.equal(s.writes, 2); assert.deepEqual(r.lists, base);

console.log("listsync: all checks passed");
