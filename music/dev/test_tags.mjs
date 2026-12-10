// Run: node music/dev/test_tags.mjs <folder with a.mp3 b.mp3 c.m4a d.flac made by ffmpeg>
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { readTags, fromFileName } from "../tags.js";

const dir = process.argv[2];
const blob = (n) => new Blob([readFileSync(`${dir}/${n}`)]);
for (const n of ["a.mp3", "b.mp3"]) {
  const t = await readTags(blob(n));
  assert.deepEqual([t.title, t.artist, t.album, t.year, t.genre], ["Blå Øyne ñ", "Åse Test", "Album Én", "2019", "Pop"], n);
  assert.ok(t.picture && t.picture.mime === "image/jpeg" && t.picture.data[0] === 0xff && t.picture.data[1] === 0xd8, n + " cover");
}
let t = await readTags(blob("c.m4a"));
assert.deepEqual([t.title, t.artist, t.album, t.year], ["M4A Title", "M4A Artist", "M4A Album", "2021"]);
assert.ok(t.picture && t.picture.data[0] === 0xff, "m4a cover");
t = await readTags(blob("d.flac"));
assert.deepEqual([t.title, t.artist, t.album, t.year], ["Flac Title", "Flac Artist", "Flac Album", "2020"]);
assert.ok(t.picture && t.picture.data[0] === 0xff, "flac cover");
t = await readTags(blob("Plain Song - Some Artist.mp3"));
assert.equal(t.title, "");
t = await readTags(new Blob([new Uint8Array([1, 2, 3])]));
assert.equal(t.title, "");
assert.deepEqual(fromFileName("Firestone - Kygo.mp3"), { title: "Firestone", artist: "Kygo" });
assert.deepEqual(fromFileName("03 - Kygo - Firestone (Official Video).mp3", "artist-title"), { artist: "Kygo", title: "Firestone" });
assert.deepEqual(fromFileName("Solo.flac"), { title: "Solo", artist: "" });
console.log("tags: all checks passed");
