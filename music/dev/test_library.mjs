// Run: node web/player/dev/test_library.mjs
import assert from "node:assert/strict";
import { groupKeys, NO_LABEL, stationFrom, likeness, listenEvent, shuffleWeight, weightedPick, listeningSummary, groupsOf, groupKey, view, nextId, previousId, clock, size, songKey, languageCounts, applyDesktopData, byArtist, m3u, playlists, listsFromFiles, listsToFiles } from "../library.js";

const S = (id, title, artist, extra = {}) => ({ id, title, artist, album: "", added: 0, plays: 0, fav: false, ...extra });
const all = [S("1", "Blå Øyne", "Åse", { added: 3 }), S("2", "Firestone", "Kygo", { added: 5, fav: true, plays: 4 }), S("3", "Alone", "Alan Walker", { added: 1, plays: 9 })];
assert.deepEqual(view(all, { query: "", sort: "added", favOnly: false }).map((s) => s.id), ["2", "1", "3"]);
assert.deepEqual(view(all, { query: "", sort: "title", favOnly: false }).map((s) => s.id), ["3", "1", "2"]);
assert.deepEqual(view(all, { query: "bla oyne", sort: "added", favOnly: false }).map((s) => s.id), ["1"]);          // accents ignored
assert.deepEqual(view(all, { query: "walker al", sort: "added", favOnly: false }).map((s) => s.id), ["3"]);         // every word, any field
assert.deepEqual(view(all, { query: "", sort: "added", favOnly: true }).map((s) => s.id), ["2"]);
assert.deepEqual(view(all, { query: "", sort: "plays", favOnly: false }).map((s) => s.id), ["3", "2"]);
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
assert.deepEqual(view(L, { query: "", sort: "title", favOnly: false, language: "Punjabi" }).map((s) => s.id), ["1", "2"]);
assert.deepEqual(view(L, { query: "", sort: "title", favOnly: false, language: "?" }).map((s) => s.id), ["3"]);
assert.deepEqual(view(L, { query: "norweg", sort: "title", favOnly: false }).map((s) => s.id), ["4"]);              // search finds languages
assert.deepEqual(languageCounts(L), [["Punjabi", 2], ["Norwegian", 1], ["?", 1]]);

const lib = [S("1", "Firestone", "Kygo"), S("2", "Blå Øyne", "Åse", { plays: 9 }), S("3", "Other", "Nobody")];
let r = applyDesktopData(lib, { fav: ["kygo|firestone"], plays: { "kygo|firestone": 12, "åse|blå øyne": 3 }, last: { "kygo|firestone": "2026-12-09T21:14:03" } });
assert.deepEqual([r.favs, r.plays, r.langs, r.changed.map((s) => s.id)], [1, 1, 0, ["1"]]);
assert.ok(lib[0].fav && lib[0].plays === 12 && lib[0].lastPlayed > 0 && lib[1].plays === 9);
r = applyDesktopData(lib, { language_overrides: { "åse|blå øyne": "Norwegian", "nobody|missing": "Urdu" } });
assert.deepEqual([r.langs, lib[1].lang], [1, "Norwegian"]);
assert.deepEqual(applyDesktopData(lib, null).changed, []);

const P = [S("a", "One", "Kygo", { added: 1, lastPlayed: 50 }), S("b", "Two", "Kygo & Sia", { added: 2 }), S("c", "Three", "Alan Walker", { added: 3, lastPlayed: 90 })];
assert.deepEqual(view(P, { sort: "played" }).map((s) => s.id), ["c", "a"]);
assert.deepEqual(view(P, { artist: "kygo" }).map((s) => s.id), ["b", "a"]);
assert.ok(byArtist(P[1], "Sia") && !byArtist(P[2], "Kygo"));
assert.deepEqual(view(P, { playlist: ["c", "x", "a"], sort: "title" }).map((s) => s.id), ["c", "a"]);   // playlist order, missing ids dropped
assert.deepEqual(view(P, { playlist: ["c", "a"], query: "one" }).map((s) => s.id), ["a"]);
let pl = playlists.create([], "p1", "  Drive ");
pl = playlists.add(pl, "p1", ["a", "b", "a"]); pl = playlists.add(pl, "p1", ["b", "c"]);
assert.deepEqual(pl, [{ id: "p1", name: "Drive", ids: ["a", "b", "c"] }]);
assert.deepEqual(playlists.take(pl, "p1", "b")[0].ids, ["a", "c"]);
assert.equal(playlists.rename(pl, "p1", " ")[0].name, "Drive");
assert.equal(playlists.rename(pl, "p1", "Road")[0].name, "Road");
assert.deepEqual(playlists.prune(pl, new Set(["c"]))[0].ids, ["c"]);
assert.deepEqual(playlists.remove(pl, "p1"), []);
assert.equal(m3u([{ title: "Firestone", artist: "Kygo", duration: 271.4, file: "sub\\Firestone - Kygo.mp3" }, { title: "X", artist: "", file: "" }]),
  "#EXTM3U\n#EXTINF:271,Kygo - Firestone\nsub/Firestone - Kygo.mp3\n#EXTINF:-1,X\nX\n");

const songsA = [{ id: "a1", file: "Kygo/One.mp3" }, { id: "a2", file: "Two.mp3" }];
const stored = [{ id: "p1", name: "Drive", files: ["Two.mp3", "Gone.mp3", "Kygo/One.mp3"] }, { name: "bad" }, null];
const lists = listsFromFiles(stored, songsA);
assert.deepEqual(lists, [{ id: "p1", name: "Drive", ids: ["a2", "a1"], missing: ["Gone.mp3"] }]);
assert.deepEqual(listsToFiles(playlists.take(lists, "p1", "a2"), songsA), [{ id: "p1", name: "Drive", files: ["Kygo/One.mp3", "Gone.mp3"] }]);
assert.deepEqual(listsFromFiles("x", songsA), []);
{
  const lib = [{ id: "a", title: "A", artist: "x", added: 1, views: 10, uploaded: "20200101", year: "2019" },
               { id: "b", title: "B", artist: "x", added: 2, views: 5000, uploaded: "20240101", year: "2024" },
               { id: "c", title: "C", artist: "x", added: 3 }];
  assert.deepEqual(view(lib, { sort: "views" }).map((s) => s.id), ["b", "a", "c"]);
  assert.deepEqual(view(lib, { sort: "uploaded" }).map((s) => s.id), ["b", "a", "c"]);
  assert.deepEqual(view(lib, { sort: "year" }).map((s) => s.id), ["b", "a", "c"]);
}
{
  const lib = [{ id: "a", title: "A", artist: "X", album: "One", file: "Podcasts/a.mp3", langs: ["Punjabi"], year: "2020", added: 1 },
               { id: "b", title: "B", artist: "X", album: "", file: "b.mp3", langs: [], year: "", added: 2 },
               { id: "c", title: "C", artist: "Y", album: "One", file: "Podcasts\\c.mp3", langs: ["Punjabi"], year: "2024", added: 3 }];
  assert.deepEqual(groupsOf(lib, "artist").map((g) => [g.key, g.count]), [["X", 2], ["Y", 1]]);
  assert.deepEqual(groupsOf(lib, "folder").map((g) => [g.key, g.count]), [["Podcasts", 2], ["Main folder", 1]]);
  assert.deepEqual(groupsOf(lib, "year").map((g) => g.key), ["Unknown year", "2024", "2020"]);
  assert.equal(groupKey(lib[1], "language"), "Unknown");
  assert.deepEqual(view(lib, { group: { by: "album", key: "One" } }).map((s) => s.id), ["c", "a"]);
}
{
  let st = {};
  for (let i = 0; i < 4; i++) st = listenEvent(st, "a|x", "start", 0, 1000 + i);
  st = listenEvent(st, "a|x", "skip", 5); st = listenEvent(st, "a|x", "skip", 5); st = listenEvent(st, "a|x", "skip", 2); st = listenEvent(st, "a|x", "complete", 200);
  for (let i = 0; i < 3; i++) { st = listenEvent(st, "b|y", "start"); st = listenEvent(st, "b|y", "complete", 180); }
  assert.deepEqual(st["a|x"], { starts: 4, completes: 1, skips: 3, seconds: 212, last: 1003 });
  assert.ok(shuffleWeight(st["a|x"]) < 0.5 && shuffleWeight(st["b|y"]) === 1.3 && shuffleWeight(undefined) === 1 && shuffleWeight({ starts: 1, skips: 1 }) === 1);
  assert.equal(weightedPick(["p", "q"], [0, 1], () => 0.5), "q"); assert.equal(weightedPick(["p", "q"], [1, 1], () => 0.1), "p");
  const sum = listeningSummary(st, (k) => ({ artist: k.split("|")[0], title: k.split("|")[1] }));
  assert.equal(sum.seconds, 752); assert.deepEqual(sum.songs[0], ["b|y", 540]); assert.deepEqual(sum.artists, [["b", 540], ["a", 212]]); assert.deepEqual(sum.skipped, [["a|x", 3, 4]]);
  assert.equal(nextId(["1", "2", "3"], "1", { shuffle: true, repeat: "off", played: new Set(), weight: (id) => (id === "3" ? 1 : 0), random: () => 0.2 }), "3");
}
{
  const lib = [
    { id: "s", artist: "Kygo", title: "Firestone", lang: "English", genre: "Dance", year: "2014" },
    { id: "a", artist: "Kygo", title: "Stole the Show", lang: "English", genre: "Dance", year: "2015" },
    { id: "b", artist: "Avicii", title: "Wake Me Up", lang: "English", genre: "Dance", year: "2013" },
    { id: "c", artist: "Atif", title: "Tere Bin", lang: "Hindi/Urdu", genre: "Pop", year: "1990" },
    { id: "d", artist: "KYGO", title: "x1", lang: "English", genre: "Dance", year: "2016" },
    { id: "e", artist: "Kygo", title: "x2", lang: "English", genre: "Dance", year: "2016" },
    { id: "f", artist: "Kygo", title: "x3", lang: "English", genre: "Dance", year: "2016" },
  ];
  assert.equal(likeness(lib[0], lib[3]), 0); assert.ok(likeness(lib[0], lib[1]) > likeness(lib[0], lib[2]));
  const st = stationFrom(lib[0], lib, { random: () => 0 });
  assert.ok(!st.includes("s") && !st.includes("c"));                       // not the song itself, nothing unlike it
  assert.equal(st.filter((id) => id !== "b").length, 3);                   // at most three by one artist, whatever the spelling
  assert.ok(st.includes("b"));
  assert.deepEqual(stationFrom(lib[0], lib, { random: () => 0, skip: new Set(["a", "b", "d", "e", "f"]) }), []);
  assert.equal(stationFrom(lib[0], lib, { random: () => 0, weight: (s) => (s.id === "b" ? 5 : 1) })[0], "b");
}
{
  const songs = [{ id: "1", title: "A", labels: ["Slow", "Sad"] }, { id: "2", title: "B", labels: ["slow"] }, { id: "3", title: "C" }];
  assert.deepEqual(groupsOf(songs, "labels").map((g) => [g.key, g.count]), [["Sad", 1], ["Slow", 2], [NO_LABEL, 1]]);
  assert.deepEqual(view(songs, { group: { by: "labels", key: "SLOW" } }).map((s) => s.id).sort(), ["1", "2"]);
  assert.deepEqual(groupKeys(songs[2], "labels"), [NO_LABEL]);
}
console.log("library: all checks passed");

// letter rail, A–Z folders, playlist icons
{
  const { letterIndex, groupsOf, playlists, listsFromFiles, listsToFiles, cleanIcon } = await import("../library.js");
  const assert = (await import("node:assert")).strict;
  assert.deepEqual(letterIndex(["Adele", "aurora", "Ørjan", "Élan", "Kygo", "2Pac", "kent"]).map((l) => l.letter + l.index), ["A0", "O2", "E3", "K4", "#5"]);
  assert.deepEqual(letterIndex([]), []);
  const songs = [{ id: "1", artist: "Zed" }, { id: "2", artist: "Zed" }, { id: "3", artist: "abba" }];
  assert.deepEqual(groupsOf(songs, "artist").map((g) => g.key), ["Zed", "abba"]);
  assert.deepEqual(groupsOf(songs, "artist", true).map((g) => g.key), ["abba", "Zed"]);
  let lists = playlists.setIcon(playlists.create([], "p", "Car"), "p", " 🚗 ");
  assert.equal(lists[0].icon, "🚗");
  assert.equal(cleanIcon("Drive"), "Dr");
  const stored = listsToFiles(lists, []);
  assert.equal(stored[0].icon, "🚗");
  assert.equal(listsFromFiles(stored, [])[0].icon, "🚗");
  console.log("library extras: all checks passed");
}

// "not known" folders stay at the top of A–Z lists
{
  const { groupsOf, letterIndex } = await import("../library.js");
  const assert = (await import("node:assert")).strict;
  const songs = [{ album: "Zed" }, { album: "" }, { album: "Abba Gold" }, { album: "" }];
  assert.deepEqual(groupsOf(songs, "album", true).map((g) => g.key), ["No album", "Abba Gold", "Zed"]);
  assert.deepEqual(letterIndex(["No album", "Abba Gold", "Zed"]).map((l) => l.letter), ["?", "A", "Z"]);
  console.log("library not-known: all checks passed");
}
