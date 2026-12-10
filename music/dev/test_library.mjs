// Run: node music/dev/test_library.mjs
import assert from "node:assert/strict";
import { view, nextId, previousId, clock, size, songKey } from "../library.js";

const S = (id, title, artist, extra = {}) => ({ id, title, artist, album: "", added: 0, plays: 0, fav: false, ...extra });
const all = [S("1", "Blå Øyne", "Åse", { added: 3 }), S("2", "Firestone", "Kygo", { added: 5, fav: true, plays: 4 }), S("3", "Alone", "Alan Walker", { added: 1, plays: 9 })];
assert.deepEqual(view(all, "", "added", false).map((s) => s.id), ["2", "1", "3"]);
assert.deepEqual(view(all, "", "title", false).map((s) => s.id), ["3", "1", "2"]);
assert.deepEqual(view(all, "bla oyne", "added", false).map((s) => s.id), ["1"]);          // accents ignored
assert.deepEqual(view(all, "walker al", "added", false).map((s) => s.id), ["3"]);         // every word, any field
assert.deepEqual(view(all, "", "added", true).map((s) => s.id), ["2"]);
assert.deepEqual(view(all, "", "plays", false).map((s) => s.id), ["3", "2"]);
assert.equal(songKey("KYGO", "Firestone!"), songKey("Kygo", "firestone"));

const order = ["a", "b", "c"], opt = (o) => ({ shuffle: false, repeat: "off", manual: false, played: new Set(), ...o });
assert.equal(nextId(order, "a", opt()), "b");
assert.equal(nextId(order, "c", opt()), null);
assert.equal(nextId(order, "c", opt({ repeat: "all" })), "a");
assert.equal(nextId(order, "c", opt({ manual: true })), "a");
assert.equal(nextId(order, "b", opt({ repeat: "one" })), "b");
assert.equal(nextId(order, "b", opt({ repeat: "one", manual: true })), "c");
assert.equal(nextId(order, "a", opt({ shuffle: true, played: new Set(["b"]), random: () => 0 })), "c");
assert.equal(nextId(order, "a", opt({ shuffle: true, played: new Set(["b", "c"]) })), null);
assert.ok(["b", "c"].includes(nextId(order, "a", opt({ shuffle: true, repeat: "all", played: new Set(["b", "c"]) }))));
assert.equal(nextId([], "a", opt()), null);
assert.equal(previousId(order, "a"), "c");
assert.equal(previousId(order, "c"), "b");
assert.equal(clock(125.4), "2:05");
assert.equal(size(5 * 1048576), "5 MB");
assert.equal(size(3.5 * 1073741824), "3.5 GB");
console.log("library: all checks passed");
