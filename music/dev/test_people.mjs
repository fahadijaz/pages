import assert from "node:assert/strict";
import * as P from "../people.js";

assert.match(P.newProfileId(), /^[a-z0-9]{10}$/);
assert.equal(P.initialOf(" sara"), "S");
const both = P.DEFAULT_POLICY, shared = { ...both, favourites: "shared" }, priv = { ...both, favourites: "private" };
assert.ok(P.ownHearts(both, "a") && !P.ownHearts(both, "") && !P.ownHearts(shared, "a"));
assert.ok(P.sharedHearts(both, "a") && !P.sharedHearts(priv, "a") && P.sharedHearts(priv, ""));
const song = { file: "a.mp3", fav: true }, mine = new Set(["b.mp3"]);
assert.ok(!P.isFav(song, mine, "mine") && P.isFav(song, mine, "all") && P.isFav(song, mine, "both"));
assert.ok(P.isFav({ file: "b.mp3" }, mine, "mine"));
assert.deepEqual(["", "mine", "all", "both"].map((f) => P.nextFavFilter(f, both, "a")), ["mine", "all", "both", ""]);
assert.equal(P.nextFavFilter("", shared, "a"), "all");
assert.equal(P.nextFavFilter("", priv, "a"), "mine");
assert.equal(P.nextFavFilter("", both, ""), "all");
const a = { owner: "a", share: "all" }, x = { owner: "a", share: "private" }, e = { owner: "a", share: "edit" }, old = {};
assert.ok(P.canSee(a, "b") && !P.canSee(x, "b") && P.canSee(x, "a") && P.canSee(x, "b", true) && P.canSee(old, "b"));
assert.ok(!P.canEdit(a, "b") && P.canEdit(e, "b") && P.canEdit(a, "a") && P.canEdit(old, "b") && P.canEdit(a, "b", true));
assert.equal(P.newShare({ ...both, playlists: "private" }), "private");
assert.deepEqual(P.sharesAllowed({ ...both, playlists: "shared" }), ["all", "edit"]);
const pc = { fav: ["x"], hidden: [], updated: "2026-12-13T10:00:00" };
assert.equal(P.mergeMine(pc, { data: { fav: [], hidden: [] }, at: Date.parse("2026-12-13T09:00:00") }), pc);
assert.deepEqual(P.mergeMine(pc, { data: { fav: [], hidden: ["y"] }, at: Date.parse("2026-12-13T11:00:00") }).hidden, ["y"]);
let m = P.applyMine(pc, { fav: { file: "x", on: false }, hide: { file: "z", on: true } });
assert.deepEqual([m.fav, m.hidden], [[], ["z"]]);
m = P.applyMine(m, { mark: { file: "q" } });
assert.deepEqual(m.hidden, ["z", "q"]);
// who this device is: an answer that could not be read never forgets the person
const anna = { id: "aaaa1111", name: "Anna" };
assert.deepEqual(P.whoAmI(null, { profiles: [anna] }, null), { me: null, forget: false });
assert.deepEqual(P.whoAmI(anna, null, null), { me: anna, forget: false });                       // signed out, offline, PC off
assert.deepEqual(P.whoAmI(anna, { mine: null, admin: false }, null), { me: anna, forget: false }); // an answer without a list
assert.deepEqual(P.whoAmI(anna, { profiles: [], noFile: true }, null), { me: anna, forget: false }); // nobody written down yet
assert.deepEqual(P.whoAmI(anna, { profiles: [{ id: "aaaa1111", name: "Anna B" }] }, null), { me: { id: "aaaa1111", name: "Anna B" }, forget: false });
assert.deepEqual(P.whoAmI(anna, { profiles: [] }, { newProfile: "aaaa1111" }), { me: anna, forget: false });  // added here, the PC has not seen it yet
assert.deepEqual(P.whoAmI(anna, { profiles: [{ id: "bbbb2222", name: "Ben" }] }, null), { me: null, forget: true });   // really removed on the PC
// a change of mine keeps the "new person" mark until the PC knows them
assert.deepEqual(P.pendingMine({ profile: "aaaa1111", newProfile: "aaaa1111" }, "aaaa1111", { fav: ["x"] }, 5), { profile: "aaaa1111", data: { fav: ["x"] }, at: 5, newProfile: "aaaa1111" });
assert.deepEqual(P.pendingMine(null, "aaaa1111", { fav: [] }, 5), { profile: "aaaa1111", data: { fav: [] }, at: 5 });
assert.deepEqual(P.pendingMine({ newProfile: "other" }, "aaaa1111", {}, 5), { profile: "aaaa1111", data: {}, at: 5 });
console.log("people: all checks passed");
