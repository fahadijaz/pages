// Run: node web/player/dev/test_tags.mjs [folder with a.mp3 b.mp3 c.m4a d.flac]
// Without a folder the sample files are made with ffmpeg in a temporary folder; without ffmpeg the file checks are skipped.
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { readTags, fromFileName } from "../tags.js";

/** Makes the sample files: a.mp3 (ID3v2.4) and b.mp3 (ID3v2.3) with the same tags, an M4A and a FLAC, each with a JPEG cover. */
function makeSamples() {
  const dir = mkdtempSync(join(tmpdir(), "tags-"));
  const ff = (...args) => execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { cwd: dir });
  ff("-f", "lavfi", "-i", "color=c=teal:s=64x64", "-frames:v", "1", "cover.jpg");
  const tone = ["-f", "lavfi", "-i", "sine=frequency=440:duration=1"];
  const withCover = ["-i", "cover.jpg", "-map", "0:a", "-map", "1:v", "-c:v", "mjpeg", "-disposition:v", "attached_pic"];
  const meta = (o) => Object.entries(o).flatMap(([k, v]) => ["-metadata", `${k}=${v}`]);
  const nordic = meta({ title: "Blå Øyne ñ", artist: "Åse Test", album: "Album Én", date: "2019", genre: "Pop" });
  ff(...tone, ...withCover, "-c:a", "libmp3lame", "-id3v2_version", "4", ...nordic, "a.mp3");
  ff(...tone, ...withCover, "-c:a", "libmp3lame", "-id3v2_version", "3", ...nordic, "b.mp3");
  ff(...tone, ...withCover, "-c:a", "aac", ...meta({ title: "M4A Title", artist: "M4A Artist", album: "M4A Album", date: "2021" }), "c.m4a");
  ff(...tone, ...withCover, "-c:a", "flac", ...meta({ title: "Flac Title", artist: "Flac Artist", album: "Flac Album", date: "2020" }), "d.flac");
  ff(...tone, "-map_metadata", "-1", "-id3v2_version", "0", "-c:a", "libmp3lame", "Plain Song - Some Artist.mp3");
  return dir;
}

let dir = process.argv[2], made = false;
if (!dir) {
  try { dir = makeSamples(); made = true; } catch (e) { dir = ""; }
}
if (!dir) {
  assert.deepEqual(fromFileName("Firestone - Kygo.mp3"), { title: "Firestone", artist: "Kygo" });
  console.log("tags: ffmpeg not found, file checks skipped");
  process.exit(0);
}
process.on("exit", () => { if (made) rmSync(dir, { recursive: true, force: true }); });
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
