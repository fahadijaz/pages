// Playback rules that do not touch the page: how a tap starts a song, where a long item continues,
// what kind an item is, and the speeds offered. Tested in dev/test_playback.mjs.

export const ASK_MS = 5000;                // "Play …?" waits this long for a second tap, then goes away
export const DOUBLE_TAP_MS = 380;          // two taps on the same row within this count as a double tap
export const TAP_MODES = { ask: "Tap, then confirm", now: "Immediately", double: "Double tap" };

/** What a tap on a row does while music plays. An accidental tap must never change the song by itself.
 *  ask: the first tap only marks the song and offers Play; a second tap on it (or Play) starts it.
 *  @param {{mode: string, playing: boolean, pending: string, lastTap: {id: string, at: number}}} s
 *  @returns {"play"|"arm"|"wait"} play now, mark it and ask, or wait for a second quick tap */
export function tapAction(id, s, now = Date.now()) {
  if (s.mode === "now" || !s.playing) return "play";
  if (s.mode === "double") return s.lastTap && s.lastTap.id === id && now - s.lastTap.at <= DOUBLE_TAP_MS ? "play" : "wait";
  return s.pending === id ? "play" : "arm";
}
/** Old setting names to the current ones. */
export const tapMode = (v) => (v === "delay" ? "ask" : TAP_MODES[v] ? v : "ask");

// ---------- continue where I stopped ----------
export const RESUME_MIN_S = 720;           // "long items" start here (12 minutes)
export const RESUME_BACK_S = 3;            // continue this much earlier, to catch the thread
export const RESUME_KEEP = 500;            // positions kept per device
export const RESUME_MODES = { long: "Long items only", all: "Everything", off: "Off" };
const DONE_LEFT_S = 20, DONE_LEFT_SHARE = 0.03;

/** Whether an item of this length keeps its place. */
export function resumes(mode, duration, minS = RESUME_MIN_S) {
  return mode === "all" ? duration > 0 : mode === "long" ? duration >= minS : false;
}
/** The store after noting position t of an item lasting d. A finished item (little left) is dropped. */
export function notePosition(store, key, t, d, now = Date.now()) {
  const out = { ...store };
  if (!key) return out;
  if (!(d > 0) || t < 5 || d - t <= Math.max(DONE_LEFT_S, d * DONE_LEFT_SHARE)) delete out[key];
  else out[key] = { t: Math.round(t), d: Math.round(d), at: now };
  const keys = Object.keys(out);
  if (keys.length > RESUME_KEEP) for (const k of keys.sort((a, b) => out[a].at - out[b].at).slice(0, keys.length - RESUME_KEEP)) delete out[k];
  return out;
}
/** Where to start an item, or 0. */
export function resumeAt(store, key) {
  const r = store && store[key];
  return r ? Math.max(0, r.t - RESUME_BACK_S) : 0;
}

// ---------- kinds ----------
export const KINDS = { song: "Songs", long: "Long", video: "Videos", all: "Everything" };
const VIDEO_EXT = /\.(mp4|m4v|webm|mkv|mov)$/i;
/** "song", "long" or "video". A stored choice (song.kindSet) wins. */
export function kindOf(song, longS = RESUME_MIN_S) {
  if (song.kindSet === "song" || song.kindSet === "long" || song.kindSet === "video") return song.kindSet;
  if (VIDEO_EXT.test(song.name || song.file || "") || /^video\//.test(song.type || "")) return "video";
  return (song.duration || 0) >= longS ? "long" : "song";
}

// ---------- speed ----------
export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
export const SPEED_MIN = 0.25, SPEED_MAX = 4, SPEED_STEP = 0.05;
/** A speed kept inside the range and rounded to the step. */
export function clampSpeed(v) {
  const n = Math.round((Number(v) || 1) / SPEED_STEP) * SPEED_STEP;
  return Math.round(Math.min(SPEED_MAX, Math.max(SPEED_MIN, n)) * 100) / 100;
}
export const speedLabel = (v) => (v === 1 ? "1×" : `${Number(v.toFixed(2))}×`);

// ---------- playlists used most ----------
/** Playlist ids ordered for the quick sheet: last used first, then most used, then the rest by name. */
export function rankLists(lists, use = {}) {
  return [...lists].sort((a, b) => ((use[b.id] || {}).last || 0) - ((use[a.id] || {}).last || 0)
    || ((use[b.id] || {}).count || 0) - ((use[a.id] || {}).count || 0) || a.name.localeCompare(b.name)).map((l) => l.id);
}
export function noteUse(use, id, now = Date.now()) {
  return { ...use, [id]: { count: ((use[id] || {}).count || 0) + 1, last: now } };
}
