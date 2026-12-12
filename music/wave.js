// The big player's seek bar: the song's loudness as bars, the playing position fixed in the middle.
// Pure helpers here (testable in node); app.js draws and handles the finger.

export const WAVE_BARS = 220;          // bars for a whole song
export const BAR = 3, GAP = 1.5;       // px
export const WAVE_WIDTH = WAVE_BARS * (BAR + GAP);

/** n loudness values 0..1 from audio samples (the loudest sample of each slice, scaled so the loudest slice is 1). */
export function peaksFrom(samples, n = WAVE_BARS) {
  const out = new Array(n).fill(0), step = samples.length / n;
  if (!samples.length) return out;
  const stride = Math.max(1, Math.floor(step / 400));          // enough samples per slice; a long song stays quick
  for (let i = 0; i < n; i++) {
    let max = 0;
    for (let j = Math.floor(i * step), end = Math.min(samples.length, Math.floor((i + 1) * step)); j < end; j += stride) {
      const v = Math.abs(samples[j]); if (v > max) max = v;
    }
    out[i] = max;
  }
  const top = Math.max(...out) || 1;
  return out.map((v) => Math.round((v / top) * 100) / 100);
}
/** Bars to show before the real ones are known: the same for the same song, shaped like music (never flat, never random noise). */
export function fakePeaks(seed, n = WAVE_BARS) {
  let h = 2166136261;
  for (const ch of String(seed)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const rnd = () => ((h = (Math.imul(h, 1664525) + 1013904223) >>> 0) / 4294967296);
  const a = 3 + rnd() * 4, b = 9 + rnd() * 9, p = rnd() * 6;
  return Array.from({ length: n }, (_, i) => {
    const x = i / n, edge = Math.min(1, x * 12, (1 - x) * 12);
    return Math.round(Math.max(0.12, edge * (0.55 + 0.22 * Math.sin(a * x * 6.28 + p) + 0.13 * Math.sin(b * x * 6.28) + 0.1 * rnd())) * 100) / 100;
  });
}
/** Peaks as a short string for storage, and back. */
export const packPeaks = (peaks) => peaks.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 35).toString(36)).join("");
export const unpackPeaks = (text) => [...String(text || "")].map((c) => parseInt(c, 36) / 35);

/** Where each bar is drawn: the bar at `progress` (0..1) sits at the middle of a `width` px canvas.
 *  Returns {first, last, x(i)} for the bars that are in view. */
export function waveLayout(progress, width, n = WAVE_BARS) {
  const pitch = BAR + GAP, mid = width / 2, at = progress * n;
  const first = Math.max(0, Math.floor(at - mid / pitch) - 1), last = Math.min(n - 1, Math.ceil(at + mid / pitch) + 1);
  return { first, last, x: (i) => mid + (i - at) * pitch };
}
/** The time a drag leads to: the wave follows the finger, so dragging left goes forward. */
export function scrubTime(startTime, dx, duration, n = WAVE_BARS) {
  if (!(duration > 0)) return 0;
  return Math.max(0, Math.min(duration, startTime - (dx / (n * (BAR + GAP))) * duration));
}
