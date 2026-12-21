// Run: node web/player/dev/test_voice.mjs
import assert from "node:assert/strict";
import { parseCommand, songsNamed, songsSince, spanWords } from "../voice.js";

const cmd = (t) => parseCommand(t);
assert.deepEqual(cmd("Next."), { do: "next" });
assert.deepEqual(cmd("skip this song"), { do: "next" });
assert.deepEqual(cmd("play the next song please"), { do: "next" });
assert.deepEqual(cmd("go back"), { do: "previous" });
assert.deepEqual(cmd("previous track"), { do: "previous" });
assert.deepEqual(cmd("Pause"), { do: "pause" });
assert.deepEqual(cmd("stop the music"), { do: "pause" });
assert.deepEqual(cmd("play"), { do: "resume" });
assert.deepEqual(cmd("continue"), { do: "resume" });
assert.deepEqual(cmd("like this song"), { do: "favourite" });
assert.deepEqual(cmd("favorite"), { do: "favourite" });
assert.deepEqual(cmd("show the lyrics"), { do: "lyrics" });
assert.deepEqual(cmd("shuffle"), { do: "shuffle" });
assert.deepEqual(cmd("play something"), { do: "shuffle" });
assert.deepEqual(cmd("shuffle my music"), { do: "shuffle" });
assert.deepEqual(cmd("play my favourites"), { do: "favourites" });
assert.deepEqual(cmd("Play something I tagged last week"), { do: "recent", days: 7 });
assert.deepEqual(cmd("play songs I added today"), { do: "recent", days: 1 });
assert.deepEqual(cmd("play the latest songs"), { do: "recent", days: 14 });
assert.deepEqual(cmd("play music from the last 3 days"), { do: "recent", days: 3 });
assert.deepEqual(cmd("play So High"), { do: "play", query: "so high" });
assert.deepEqual(cmd("Hey, play Pasoori by Ali Sethi please"), { do: "play", query: "pasoori by ali sethi" });
assert.deepEqual(cmd("play songs by Kygo"), { do: "play", query: "kygo" });
assert.deepEqual(cmd("play Last Christmas"), { do: "play", query: "last christmas" });      // a title with "last" in it is not a span of days
assert.deepEqual(cmd("what is the weather"), { do: "" });
assert.deepEqual(cmd(""), { do: "" });

const now = Date.UTC(2026, 11, 20), day = 86400000;
const songs = [
  { id: 1, title: "Firestone (feat. Conrad Sewell)", artist: "Kygo", album: "Cloud Nine", added: now - 2 * day },
  { id: 2, title: "Stargazing", artist: "Kygo, Justin Jesso", album: "", added: now - 40 * day },
  { id: 3, title: "Runaway", artist: "AURORA", album: "", added: now - 5 * day },
  { id: 4, title: "Runaway", artist: "Kanye West", album: "", added: now - 400 * day },
  { id: 5, title: "Pasoori", artist: "Ali Sethi & Shae Gill", album: "Coke Studio", added: now - 0.5 * day },
  { id: 6, title: "Élan", artist: "Nightwish", album: "", added: 0 },
];
const ids = (list) => list.map((s) => s.id);
assert.deepEqual(ids(songsNamed(songs, "firestone")), [1]);                  // the bracket is not part of the name
assert.deepEqual(ids(songsNamed(songs, "runaway")), [3, 4]);
assert.deepEqual(ids(songsNamed(songs, "runaway by aurora")), [3]);
assert.deepEqual(ids(songsNamed(songs, "Kygo")), [1, 2]);                    // one of several artists counts
assert.deepEqual(ids(songsNamed(songs, "shae gill")), [5]);
assert.deepEqual(ids(songsNamed(songs, "elan")), [6]);                       // accents do not matter
assert.deepEqual(ids(songsNamed(songs, "coke studio")), [5]);                // an album, when nothing else fits
assert.deepEqual(ids(songsNamed(songs, "nothing like this")), []);
assert.deepEqual(ids(songsSince(songs, 7, now)), [5, 1, 3]);                 // newest first; a song with no date is left out
assert.deepEqual(ids(songsSince(songs, 1, now)), [5]);
assert.equal(spanWords(7), "in the last week");
assert.equal(spanWords(3), "in the last 3 days");
console.log("voice: all checks passed");
