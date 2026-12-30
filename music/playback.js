// Playback rules that do not touch the page: how a tap starts a song, where a long item continues,
// what kind an item is, and the speeds offered. Tested in dev/test_playback.mjs.

export const TAP_GUARD_MS = 400;           // a tap on a song this soon after a scroll or another control is taken as a slip
/** Whether a tap on a song row counts. A tap right after the list moved, or right after another button, a window
 *  closing or a swipe, is most likely a finger that was still on its way: it is ignored. */
export function tapCounts(now, lastScroll, lastAction, guard = TAP_GUARD_MS) {
  return now - lastScroll >= guard && now - lastAction >= guard;
}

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

// ---------- loudness: how far a song is turned down ----------
export const TARGET_LUFS = -14;            // songs louder than this are turned down to it (quieter ones play at full volume)
export const TYPICAL_MIN = 5;              // this many measured songs make a "typical" level
export const UNMEASURED_LEVEL = 0.6;       // ≈ −4.4 dB, what most current songs get: used when nothing better is known
/** The share of the chosen volume a song with this loudness plays at (never above 1). */
export const levelFrom = (lufs) => Math.min(1, Math.pow(10, (TARGET_LUFS - lufs) / 20));
/**
 * The usual level of a library: the middle of its measured songs. With too few measured (a new device, a list that
 * could not be read) the level remembered from last time, else UNMEASURED_LEVEL. Never 1 by default.
 */
export function typicalLevel(lufsValues, remembered) {
  const known = (lufsValues || []).filter((v) => typeof v === "number" && isFinite(v)).map(levelFrom).sort((a, b) => a - b);
  if (known.length >= TYPICAL_MIN) return known[Math.floor(known.length / 2)];
  return typeof remembered === "number" && remembered > 0 && remembered <= 1 ? remembered : UNMEASURED_LEVEL;
}
/**
 * The level for the item that is playing.
 *
 * `song` is what the library knows about it now, or null when the library no longer lists it (signed out, a list that
 * could not be read, a file removed while it plays). `held` is the level this same item started with. A playing item
 * keeps its level; an unknown item gets the typical level. Only "levelling off" gives 1.
 */
export function levelFor(on, song, typical, held) {
  if (!on) return 1;
  if (song && typeof song.lufs === "number" && isFinite(song.lufs)) return levelFrom(song.lufs);
  if (typeof held === "number" && held > 0 && held <= 1) return held;
  return typical;
}
/** Places in long items that travel in the link: the newest ones (a link cannot hold hundreds). */
export const CARRY_PLACES = 20;
/** What a device carries to a new address so it sounds and looks the same there. Only known keys, checked values. */
export function deviceCarry(o) {
  const out = {};
  if (!o || typeof o !== "object") return out;
  if (typeof o.volume === "number" && o.volume >= 0 && o.volume <= 1) out.volume = Math.round(o.volume * 100) / 100;
  if (typeof o.muted === "boolean") out.muted = o.muted;
  if (o.strong === true) out.strong = true;
  if (o.level === "on" || o.level === "off") out.level = o.level;
  if (["auto", "dark", "light"].includes(o.theme)) out.theme = o.theme;
  if (o.controls === "full" || o.controls === "calm") out.controls = o.controls;
  if (typeof o.size === "string" && /^[a-z]{1,12}$/.test(o.size)) out.size = o.size;
  if (typeof o.name === "string" && o.name.trim()) out.name = o.name.trim().slice(0, 40);
  if (o.person && /^[a-z0-9]{4,32}$/.test(o.person.id || "") && typeof o.person.name === "string" && o.person.name.trim())
    out.person = { id: o.person.id, name: o.person.name.trim().slice(0, 40), ...(/^#[0-9a-f]{6}$/i.test(o.person.colour || "") ? { colour: o.person.colour } : {}) };
  if (Object.hasOwn(RESUME_MODES, o.resume)) out.resume = o.resume;
  const places = Object.entries(o.places && typeof o.places === "object" ? o.places : {}).filter(([k, r]) => k.length <= 200 && r && r.t > 0 && r.d > 0 && r.at > 0)
    .sort((a, b) => b[1].at - a[1].at).slice(0, CARRY_PLACES);
  if (places.length) out.places = Object.fromEntries(places.map(([k, r]) => [k, { t: Number(r.t), d: Number(r.d), at: Number(r.at) }]));
  return out;
}
