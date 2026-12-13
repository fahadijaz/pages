import assert from "node:assert/strict";
import { tapMode, tapAction, resumes, notePosition, resumeAt, kindOf, clampSpeed, speedLabel, rankLists, noteUse, RESUME_KEEP } from "../playback.js";
import { clock } from "../library.js";

assert.equal(tapAction("a", { mode: "ask", playing: false }), "play");
assert.equal(tapAction("a", { mode: "ask", playing: true, pending: "" }), "arm");
assert.equal(tapAction("a", { mode: "ask", playing: true, pending: "a" }), "play");
assert.equal(tapAction("b", { mode: "ask", playing: true, pending: "a" }), "arm");
assert.equal(tapMode("delay"), "ask"); assert.equal(tapMode("now"), "now"); assert.equal(tapMode("x"), "ask");
assert.equal(tapAction("a", { mode: "now", playing: true }), "play");
assert.equal(tapAction("a", { mode: "double", playing: true, lastTap: { id: "a", at: 1000 } }, 1200), "play");
assert.equal(tapAction("a", { mode: "double", playing: true, lastTap: { id: "a", at: 1000 } }, 1500), "wait");
assert.equal(tapAction("a", { mode: "double", playing: true, lastTap: { id: "b", at: 1000 } }, 1100), "wait");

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
console.log("playback: all checks passed");
