import assert from "node:assert/strict";
import { peaksFrom, fakePeaks, packPeaks, unpackPeaks, waveLayout, scrubTime, WAVE_BARS, BAR, GAP } from "../wave.js";

const s = new Float32Array(4000); for (let i = 0; i < 4000; i++) s[i] = i < 2000 ? 0.25 * Math.sin(i) : -0.5 * Math.cos(i * 0.3);
const p = peaksFrom(s, 4);
assert.equal(p.length, 4); assert.ok(p[0] < p[3] && p[3] === 1 && p[0] > 0.4 && p[0] < 0.6);
assert.deepEqual(peaksFrom(new Float32Array(0), 3), [0, 0, 0]);
assert.deepEqual(fakePeaks("abc"), fakePeaks("abc")); assert.notDeepEqual(fakePeaks("abc"), fakePeaks("abd"));
assert.ok(fakePeaks("x").every((v) => v >= 0.12 && v <= 1) && fakePeaks("x").length === WAVE_BARS);
const round = unpackPeaks(packPeaks([0, 0.5, 1, 0.26]));
assert.ok(round.length === 4 && round[0] === 0 && round[2] === 1 && Math.abs(round[1] - 0.5) < 0.02 && Math.abs(round[3] - 0.26) < 0.02);
assert.equal(packPeaks(fakePeaks("y")).length, WAVE_BARS);
const lay = waveLayout(0.5, 400, 200);
assert.equal(lay.x(100), 200); assert.equal(lay.x(101), 200 + BAR + GAP); assert.ok(lay.first > 50 && lay.last < 150);
assert.equal(waveLayout(0, 400, 200).first, 0); assert.equal(waveLayout(1, 400, 200).last, 199);
const W = WAVE_BARS * (BAR + GAP);
assert.equal(scrubTime(60, -W / 10, 300), 90);           // a tenth of the wave to the left: a tenth of the song forward
assert.equal(scrubTime(10, W, 300), 0); assert.equal(scrubTime(290, -W, 300), 300); assert.equal(scrubTime(5, 10, 0), 0);
console.log("wave: all checks passed");
