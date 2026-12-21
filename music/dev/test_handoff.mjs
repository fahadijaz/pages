// Run: node web/player/dev/test_handoff.mjs
import assert from "node:assert/strict";
import { nowNote, positionNow, noteToOffer, offerText, startAt, ago, STALE_MS } from "../handoff.js";

const t0 = Date.UTC(2026, 11, 20, 18, 0, 0), min = 60000;
const song = { id: "f1", title: "So High", artist: "Sidhu Moose Wala", duration: 234.4 };
const car = { id: "car1", name: "Car" }, phone = { id: "ph1", name: "Phone" };
const note = nowNote(car, song, "sidhu moose wala|so high", 84.2, true, ["a|b", "c|d"], t0);
assert.deepEqual(note, { v: 1, device: { id: "car1", name: "Car" }, id: "f1", key: "sidhu moose wala|so high", title: "So High", artist: "Sidhu Moose Wala",
                         duration: 234, position: 84, playing: true, at: t0, next: ["a|b", "c|d"] });
assert.equal(nowNote(car, song, "k", 5, true, Array.from({ length: 80 }, (_, i) => "k" + i), t0).next.length, 30);

assert.equal(positionNow(note, t0 + 20000), 104);                         // a playing song moves on
assert.equal(positionNow({ ...note, playing: false }, t0 + 20000), 84);   // a paused one stays

// which note is offered
const paused = { ...note, playing: false };
assert.equal(noteToOffer([note], "ph1", t0 + 20000), note);
assert.equal(noteToOffer([note], "car1", t0 + 20000), null);              // never this device's own
assert.equal(noteToOffer([paused], "ph1", t0 + STALE_MS + 1), null);      // too old
assert.equal(noteToOffer([paused], "ph1", t0 + 5 * min, t0), null);       // said "not now" to this very note
assert.equal(noteToOffer([paused], "ph1", t0 + 5 * min, t0 - 1), paused);
assert.equal(noteToOffer([note], "ph1", t0 + 4 * min), null);             // it was playing and has ended by now
assert.equal(noteToOffer([paused], "ph1", t0 + 4 * min), paused);         // paused: still there
const older = nowNote({ id: "tab", name: "Tablet" }, { id: "f2", title: "Runaway", artist: "AURORA", duration: 200 }, "aurora|runaway", 10, false, [], t0 - 30 * min);
assert.equal(noteToOffer([older, paused, { junk: true }, null], "ph1", t0 + min), paused);   // the newest; junk is ignored
assert.equal(noteToOffer([], "ph1", t0), null);

// the words
assert.equal(offerText(note, t0 + 20000), "Car is playing So High · Sidhu Moose Wala");
assert.equal(offerText(paused, t0 + 12 * min), "Car stopped at 1:24 in So High · Sidhu Moose Wala, 12 min ago");
assert.equal(offerText(note, t0 + 3 * min), "Car stopped at 1:24 in So High · Sidhu Moose Wala, 3 min ago");   // its notes stopped coming: the page was closed
assert.equal(offerText({ ...paused, device: { id: "x", name: "" }, artist: "" }, t0 + 30000), "Another device stopped at 1:24 in So High");
assert.equal(ago(30000), ""); assert.equal(ago(45 * min), "45 min ago"); assert.equal(ago(180 * min), "3 h ago");

// where to start here
assert.equal(startAt(note, t0 + 20000), 102);                             // where it is now, less two seconds
assert.equal(startAt(paused, t0 + 20 * min), 82);
assert.equal(startAt(note, t0 + 3 * min), 82);                            // gone quiet: from where it last was
assert.equal(startAt({ ...paused, position: 1 }, t0), 0);
assert.equal(phone.id, "ph1");
console.log("handoff: all checks passed");
