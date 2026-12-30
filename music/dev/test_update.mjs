import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseVersion, compareVersions, isNewer, cleanNotes, releasesBetween, versionBefore, sinceLastRun, releaseTag, prettyDate,
         makeSnapshot, readSnapshot, updateArrived, RELOAD_FRESH_MS, UPDATE_FRESH_MS } from "../update.js";
import { VERSION, RELEASED } from "../version.js";

// ---- versions
assert.deepEqual(parseVersion("2.31.0"), [2, 31, 0]);
assert.deepEqual(parseVersion("v2.21.0+b3"), [2, 21, 0]);
assert.equal(parseVersion("soon"), null); assert.equal(parseVersion(null), null);
assert.equal(compareVersions("2.9.0", "2.10.0"), -1);            // numbers, not letters
assert.equal(compareVersions("2.10.0", "2.10.0+b2"), 0);
assert.equal(compareVersions("3.0.0", "2.99.99"), 1);
assert.equal(compareVersions("x", "1.0.0"), -1); assert.equal(compareVersions("1.0.0", ""), 1); assert.equal(compareVersions("", "x"), 0);
assert.ok(isNewer("2.30.1", "2.30.0")); assert.ok(!isNewer("2.30.0", "2.30.0"));

// ---- the notes file: only what can be trusted, newest first
const notes = cleanNotes({ version: "2.31.0", date: "2026-12-30", files: ["app.js", "../x.js", ".hidden", 7, "sw.js"], releases: [
  { version: "2.29.0", date: "2026-12-30", notes: ["Playlists are safe"] },
  { version: "2.31.0", date: "2026-12-31", lead: "About", notes: ["About", "", 5, "Refresh"] },
  { version: "broken", notes: ["x"] }, null,
  { version: "2.30.0", date: "tomorrow", notes: "none" }] });
assert.deepEqual(notes.releases.map((r) => r.version), ["2.31.0", "2.30.0", "2.29.0"]);
assert.deepEqual(notes.releases[0].notes, ["About", "Refresh"]);
assert.equal(notes.releases[1].date, ""); assert.deepEqual(notes.releases[1].notes, []);
assert.deepEqual(notes.files, ["app.js", "sw.js"]);
assert.deepEqual(cleanNotes(null), { version: "", date: "", files: [], releases: [] });
assert.equal(cleanNotes({ releases: [{ version: "1.2.3", date: "2026-01-02", notes: ["a"] }] }).version, "1.2.3");

assert.deepEqual(releasesBetween(notes.releases, "2.29.0").map((r) => r.version), ["2.31.0", "2.30.0"]);
assert.deepEqual(releasesBetween(notes.releases, "2.29.0", "2.30.0").map((r) => r.version), ["2.30.0"]);
assert.deepEqual(releasesBetween(notes.releases, "2.31.0"), []);
assert.equal(versionBefore(notes.releases, "2.31.0"), "2.30.0"); assert.equal(versionBefore(notes.releases, "2.29.0"), "");

// ---- what a device is told when it opens
assert.deepEqual(sinceLastRun("", "2.31.0", notes.releases), { from: "", news: [] });                       // first run ever: nothing
assert.deepEqual(sinceLastRun("2.31.0", "2.31.0", notes.releases).news, []);                                // nothing changed
assert.deepEqual(sinceLastRun("2.29.0", "2.31.0", notes.releases).news.map((r) => r.version), ["2.31.0", "2.30.0"]);   // everything in between
assert.deepEqual(sinceLastRun("2.31.0", "2.30.0", notes.releases).news, []);                                // an older copy came back: no notice
assert.deepEqual(sinceLastRun("", "2.31.0", notes.releases, true), { from: "2.30.0", news: [notes.releases[0]] });   // used before notes were kept
assert.deepEqual(sinceLastRun("", "2.29.0", notes.releases, true).news, []);                                // nothing older to name

// ---- labels in the history
const at = { running: "2.30.0", seenBefore: "2.28.0", ready: "2.31.0" };
assert.equal(releaseTag("2.30.0", at), "This version");
assert.equal(releaseTag("2.31.0", at), "Ready to load");
assert.equal(releaseTag("2.32.0", at), "");
assert.equal(releaseTag("2.29.0", at), "New since your last visit");
assert.equal(releaseTag("2.28.0", at), ""); assert.equal(releaseTag("2.29.0", { running: "2.30.0" }), "");

assert.equal(prettyDate("2026-12-30"), "30 December 2026"); assert.equal(prettyDate("2026-01-05"), "5 January 2026");
assert.equal(prettyDate("soon"), "soon"); assert.equal(prettyDate(""), "");

// ---- the note a page leaves before it reloads
const T = 1_800_000_000_000;
const snap = makeSnapshot({ now: T, version: "2.30.0", id: "s1", position: 73.4, playing: true, order: ["s1", "s2"], played: ["s1"], upNext: ["s9"], panel: true, lyrics: false, scroll: 420 });
assert.equal(snap.update, false); assert.equal(snap.playing, true); assert.equal(snap.position, 73.4);
assert.equal(makeSnapshot({ now: T, playing: true }).playing, false);                       // nothing loaded: nothing to go on with
assert.equal(makeSnapshot({ now: T, id: "a", position: -3 }).position, 0);
const text = JSON.stringify(snap);
assert.deepEqual(readSnapshot(text, { now: T + 2000, navigation: "reload" }), snap);
assert.equal(readSnapshot(text, { now: T + 2000, navigation: "navigate" }), null);          // a copied tab or a new visit never starts by itself
assert.equal(readSnapshot(text, { now: T + 2000, navigation: "back_forward" }), null);
assert.equal(readSnapshot(text, { now: T + RELOAD_FRESH_MS + 1, navigation: "reload" }), null);   // too old
assert.equal(readSnapshot(text, { now: T - 5, navigation: "reload" }), null);               // the clock went back
const up = JSON.stringify({ ...snap, update: true });
assert.equal(readSnapshot(up, { now: T + 90_000, navigation: "navigate" }).playing, true);  // an update: also after a sign-in in between
assert.equal(readSnapshot(up, { now: T + UPDATE_FRESH_MS + 1, navigation: "reload" }), null);
for (const bad of ["", "{", "null", "[]", '{"v":2,"at":1}', '{"v":1}', 7, null, undefined]) assert.equal(readSnapshot(bad, { now: T, navigation: "reload" }), null);
const odd = readSnapshot(JSON.stringify({ v: 1, at: T, update: true, id: 5, position: "x", playing: 1, order: "s1", played: [1, "a"], scroll: -4 }), { now: T });
assert.deepEqual([odd.id, odd.position, odd.playing, odd.order, odd.played, odd.upNext, odd.scroll], ["", 0, false, [], ["a"], [], 0]);

assert.ok(updateArrived("2.31.0", "2.31.0")); assert.ok(updateArrived("2.32.0", "2.31.0")); assert.ok(!updateArrived("2.30.0", "2.31.0")); assert.ok(updateArrived("2.30.0", ""));

// ---- the files written by tools/release_notes.py agree with each other
const file = cleanNotes(JSON.parse(readFileSync(new URL("../releases.json", import.meta.url), "utf8")));
assert.equal(file.version, VERSION); assert.equal(file.date, RELEASED); assert.equal(file.releases[0].version, VERSION);
assert.ok(file.files.includes("app.js") && file.files.includes("version.js") && file.files.includes("update.js") && file.files.includes("sw.js"));
assert.ok(file.releases.length > 20 && file.releases.every((r) => r.notes.length || r.lead));
console.log("update.js: ok");
