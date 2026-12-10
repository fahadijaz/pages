// Run: node music/dev/test_library.mjs
import assert from "node:assert/strict";
import { view, nextId, previousId, clock, size, songKey, languageCounts, applyDesktopData } from "../library.js";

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

const L = [S("1", "A", "X", { langs: ["Punjabi"] }), S("2", "B", "Y", { langs: ["Punjabi", "Hindi"] }), S("3", "C", "Z", { langs: [] }), S("4", "D", "W", { langs: ["Norwegian"] })];
assert.deepEqual(view(L, "", "title", false, "Punjabi").map((s) => s.id), ["1", "2"]);
assert.deepEqual(view(L, "", "title", false, "?").map((s) => s.id), ["3"]);
assert.deepEqual(view(L, "norweg", "title", false).map((s) => s.id), ["4"]);              // search finds languages
assert.deepEqual(languageCounts(L), [["Punjabi", 2], ["Norwegian", 1], ["?", 1]]);

const lib = [S("1", "Firestone", "Kygo"), S("2", "Blå Øyne", "Åse", { plays: 9 }), S("3", "Other", "Nobody")];
let r = applyDesktopData(lib, { fav: ["kygo|firestone"], plays: { "kygo|firestone": 12, "åse|blå øyne": 3 }, last: { "kygo|firestone": "2026-12-09T21:14:03" } });
assert.deepEqual([r.favs, r.plays, r.langs, r.changed.map((s) => s.id)], [1, 1, 0, ["1"]]);
assert.ok(lib[0].fav && lib[0].plays === 12 && lib[0].lastPlayed > 0 && lib[1].plays === 9);
r = applyDesktopData(lib, { language_overrides: { "åse|blå øyne": "Norwegian", "nobody|missing": "Urdu" } });
assert.deepEqual([r.langs, lib[1].lang], [1, "Norwegian"]);
assert.deepEqual(applyDesktopData(lib, null).changed, []);
console.log("library: all checks passed");
