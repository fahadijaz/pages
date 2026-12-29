import assert from "node:assert/strict";
import { limitOf, startVolume, frameSite, START_VOLUME, UNKNOWN_LEVEL } from "../volume.js";

assert.equal(limitOf({ master: 0.5, muted: false, level: 1 }), 0.5);              // device at 50% × this = 25%
assert.equal(limitOf({ master: 0.5, muted: true, level: 1 }), 0);
const odd = [undefined, null, NaN, Infinity, -1, 2, "1", {}, true];
for (const m of odd) for (const l of odd) assert.ok(limitOf({ master: m, muted: false, level: l }) <= START_VOLUME * UNKNOWN_LEVEL);
for (const e of odd.slice(1)) assert.equal(limitOf({ master: 1, muted: false, level: 1, ease: e }), 0);
assert.equal(startVolume(null, 0.4, 0.2), 0.2); assert.equal(startVolume("1", 9, NaN), START_VOLUME); assert.equal(startVolume(0), 0);
const yt = frameSite("https://www.youtube-nocookie.com/embed/abc?autoplay=1"), sc = frameSite("https://w.soundcloud.com/player/?url=x&auto_play=true");
assert.ok(yt.src.includes("mute=1") && yt.src.includes("enablejsapi=1") && sc.src.includes("auto_play=false"));
assert.equal(frameSite("https://evil.example/youtube.com"), null); assert.equal(frameSite("https://notyoutube.com/x"), null); assert.equal(frameSite(""), null);
assert.equal(yt.volume({ info: {} }), null); assert.equal(yt.volume({ info: { volume: 30 } }), 30); assert.equal(sc.volume({ method: "getVolume", value: 12 }), 12);
console.log("volume: all checks passed");
