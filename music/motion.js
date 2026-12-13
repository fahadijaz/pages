// Gestures that follow the finger: how far, how fast, and whether a release commits. No page access here;
// app.js moves the elements. Tested in dev/test_motion.mjs.

export const COMMIT_SHARE = 0.35;      // released past this share of the element's size: it goes
export const COMMIT_SPEED = 0.5;       // or flicked faster than this (px per ms) in that direction
export const RUBBER = 1 / 3;           // past the end (nothing that way) the element moves at this rate
export const SETTLE_MIN_MS = 120, SETTLE_MAX_MS = 320;
const SAMPLE_MS = 100;

/** Finger samples kept for the speed at release. */
export class Tracker {
  constructor() { this.s = []; }
  add(x, y, t) { this.s.push({ x, y, t }); while (this.s.length > 2 && t - this.s[0].t > SAMPLE_MS) this.s.shift(); }
  /** {vx, vy} in px per ms over the last SAMPLE_MS. */
  speed() {
    const a = this.s[0], b = this.s[this.s.length - 1];
    if (!a || !b || b.t === a.t) return { vx: 0, vy: 0 };
    return { vx: (b.x - a.x) / (b.t - a.t), vy: (b.y - a.y) / (b.t - a.t) };
  }
}
/** The distance to show for a finger offset: 1:1 where the gesture can go, slowed where it cannot. */
export function follow(d, canNeg, canPos) {
  return (d < 0 && !canNeg) || (d > 0 && !canPos) ? d * RUBBER : d;
}
/** On release: -1 or 1 to commit in that direction, 0 to go back. */
export function decide(d, v, size, canNeg = true, canPos = true) {
  const dir = Math.abs(d) >= COMMIT_SHARE * size ? Math.sign(d) : Math.abs(v) >= COMMIT_SPEED && Math.sign(v) === Math.sign(d) ? Math.sign(d) : 0;
  return (dir < 0 && !canNeg) || (dir > 0 && !canPos) ? 0 : dir;
}
/** How long the rest of the way takes: shorter when little is left. */
export function settleMs(left, size) {
  return Math.round(SETTLE_MIN_MS + (SETTLE_MAX_MS - SETTLE_MIN_MS) * Math.min(1, Math.abs(left) / Math.max(1, size)));
}
