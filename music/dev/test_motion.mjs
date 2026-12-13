import assert from "node:assert/strict";
import { Tracker, follow, decide, settleMs, SETTLE_MIN_MS, SETTLE_MAX_MS } from "../motion.js";

const t = new Tracker(); t.add(0, 0, 0); t.add(30, 0, 50); t.add(80, 10, 100);
assert.deepEqual(t.speed(), { vx: 0.8, vy: 0.1 });
t.add(90, 10, 300); assert.equal(t.speed().vx, 10 / 200);        // older samples dropped
assert.deepEqual(new Tracker().speed(), { vx: 0, vy: 0 });
assert.equal(follow(-90, true, true), -90); assert.equal(follow(-90, false, true), -30); assert.equal(follow(90, true, false), 30);
assert.equal(decide(-150, 0, 390), -1);                            // past 35 %
assert.equal(decide(-100, -0.1, 390), 0);                          // short and slow: back
assert.equal(decide(-60, -0.9, 390), -1);                          // short and fast: goes
assert.equal(decide(-60, 0.9, 390), 0);                            // flicked the other way: back
assert.equal(decide(200, 0, 390, true, false), 0);                 // nothing that way
assert.equal(settleMs(0, 400), SETTLE_MIN_MS); assert.equal(settleMs(400, 400), SETTLE_MAX_MS); assert.equal(settleMs(200, 400), 220);
console.log("motion: all checks passed");
