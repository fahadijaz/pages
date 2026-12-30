import assert from "node:assert/strict";
import { levelFrom, typicalLevel, levelFor, deviceCarry, UNMEASURED_LEVEL } from "../playback.js";
import { tapCounts, resumes, notePosition, resumeAt, kindOf, clampSpeed, speedLabel, rankLists, noteUse, RESUME_KEEP } from "../playback.js";
import { clock } from "../library.js";

assert.ok(tapCounts(10000, 9000, 9000) && !tapCounts(10000, 9800, 0) && !tapCounts(10000, 0, 9700) && tapCounts(10000, 9600, 9600));
assert.ok(tapCounts(500, 0, 0, 300) && !tapCounts(200, 0, 0, 300));

assert.ok(resumes("long", 900) && !resumes("long", 300) && resumes("all", 300) && !resumes("off", 9000) && resumes("long", 300, 200));
let st = notePosition({}, "k", 600, 3600, 1);
assert.deepEqual(st.k, { t: 600, d: 3600, at: 1 }); assert.equal(resumeAt(st, "k"), 597); assert.equal(resumeAt(st, "x"), 0);
assert.equal(notePosition(st, "k", 3590, 3600).k, undefined);           // finished
assert.equal(notePosition(st, "k", 2, 3600).k, undefined);              // barely started
let many = {}; for (let i = 0; i < RESUME_KEEP + 5; i++) many = notePosition(many, "k" + i, 100, 3600, i);
assert.equal(Object.keys(many).length, RESUME_KEEP); assert.ok(!many.k0 && many["k" + (RESUME_KEEP + 4)]);

assert.equal(kindOf({ duration: 200 }), "song"); assert.equal(kindOf({ duration: 3000 }), "long");
assert.equal(kindOf({ duration: 200, name: "x.mp4" }), "video"); assert.equal(kindOf({ duration: 3000, kindSet: "song" }), "song");
assert.equal(kindOf({ duration: 500 }, 400), "long");

assert.equal(clampSpeed(1.234), 1.25); assert.equal(clampSpeed(9), 4); assert.equal(clampSpeed(0), 1); assert.equal(clampSpeed(0.1), 0.25);
assert.equal(speedLabel(1), "1×"); assert.equal(speedLabel(1.5), "1.5×");

const lists = [{ id: "a", name: "Zed" }, { id: "b", name: "Alpha" }, { id: "c", name: "Mid" }];
let use = noteUse({}, "c", 10); use = noteUse(use, "a", 20);
assert.deepEqual(rankLists(lists, use), ["a", "c", "b"]);
assert.deepEqual(rankLists(lists, {}), ["b", "c", "a"]);

assert.equal(clock(59), "0:59"); assert.equal(clock(3599), "59:59"); assert.equal(clock(3600), "1:00:00"); assert.equal(clock(4525), "1:15:25");
// loudness: a level is 1 only when levelling is off; an unknown song is never played at full
const near = (a, b) => Math.abs(a - b) < 0.001;
assert.ok(near(levelFrom(-14), 1) && near(levelFrom(-8), 0.501) && levelFrom(-20) === 1);
assert.equal(typicalLevel([], null), UNMEASURED_LEVEL);
assert.equal(typicalLevel([-8, -8, null, undefined], 0.4), 0.4);                 // too few measured: what the device remembered
assert.equal(typicalLevel([], 7), UNMEASURED_LEVEL);                              // a remembered value that makes no sense is not used
assert.ok(near(typicalLevel([-8, -8, -8, -14, -14], 0.2), 0.501));                // the middle of the measured songs
assert.equal(levelFor(false, null, 0.6, null), 1);                                // levelling off
assert.ok(near(levelFor(true, { lufs: -8 }, 0.6, null), 0.501));
assert.equal(levelFor(true, { lufs: null }, 0.6, null), 0.6);                     // not measured: typical
assert.equal(levelFor(true, null, 0.6, 0.3), 0.3);                                // the library lost the playing song: it keeps its level
assert.equal(levelFor(true, null, 0.6, null), 0.6);                               // never known: typical, not full
assert.equal(levelFor(true, { lufs: null }, 0.6, 0.3), 0.3);
assert.ok(near(levelFor(true, { lufs: -8 }, 0.6, 0.3), 0.501));                   // a measurement that arrives wins
for (const song of [null, undefined, {}, { lufs: NaN }, { lufs: "x" }]) assert.ok(levelFor(true, song, 0.6, null) < 1);
// what a device carries to a new address: only checked values
assert.deepEqual(deviceCarry({ volume: 0.304, muted: false, level: "off", theme: "dark", size: "large", other: 1 }), { volume: 0.3, muted: false, level: "off", theme: "dark", size: "large" });
assert.deepEqual(deviceCarry({ volume: 3, muted: "yes", level: "loud", theme: "<x>", size: "a b" }), {});
assert.deepEqual(deviceCarry(null), {});
assert.deepEqual(deviceCarry({ name: " Car ", resume: "all", person: { id: "abcd1234", name: "Anna", colour: "#e5484d", extra: 1 } }),
  { name: "Car", person: { id: "abcd1234", name: "Anna", colour: "#e5484d" }, resume: "all" });
assert.deepEqual(deviceCarry({ name: 5, resume: "toString", person: { id: "../x", name: "A" }, places: { a: { t: 0, d: 1, at: 1 }, b: null } }), {});
const places = Object.fromEntries(Array.from({ length: 30 }, (_, i) => ["k" + i, { t: 60, d: 3600, at: i + 1 }]));
assert.deepEqual(Object.keys(deviceCarry({ places }).places).length, 20); assert.ok(deviceCarry({ places }).places.k29 && !deviceCarry({ places }).places.k0);
console.log("playback: all checks passed");
