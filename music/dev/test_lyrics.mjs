import assert from "node:assert/strict";
import { lrclibUrls, parseLrc, fromLrclib, lyricIndex, similarity } from "../lyrics.js";

const [get, search] = lrclibUrls("Kygo", "Firestone", "Cloud Nine", 271.4);
assert.ok(get.startsWith("https://lrclib.net/api/get?") && get.includes("album_name=Cloud+Nine") && get.includes("duration=271"));
assert.ok(search.includes("track_name=Firestone") && !search.includes("duration"));
assert.deepEqual(parseLrc("[00:12.50] b\n[00:01.00][01:00.00] a\nno stamp"), [[1, "a"], [12.5, "b"], [60, "a"]]);
assert.equal(fromLrclib({}), null);
assert.deepEqual(fromLrclib({ syncedLyrics: "[00:01.00] hi" }), { synced: [[1, "hi"]], plain: "hi" });
const best = fromLrclib([{ trackName: "Other", artistName: "X", plainLyrics: "no" }, { trackName: "Firestone (feat. Conrad)", artistName: "Kygo", plainLyrics: "yes" }], "Kygo", "Firestone");
assert.equal(best.plain, "yes");
assert.equal(lyricIndex([[1, "a"], [5, "b"]], 0.5), -1);
assert.equal(lyricIndex([[1, "a"], [5, "b"]], 5), 1);
assert.ok(similarity("Øyne", "oyne") === 1 && similarity("", "x") === 0);
console.log("lyrics: all checks passed");
