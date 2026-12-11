// Song lyrics from LRCLIB (free, no key): exact match first, then a search.
// Same rules as engine.lrclib_urls / lyrics_from_lrclib / parse_lrc / lyric_index in the desktop app.
import { fold } from "./library.js";

export const LRCLIB_GET = "https://lrclib.net/api/get";
export const LRCLIB_SEARCH = "https://lrclib.net/api/search";

/** Lookup addresses: exact match (with album and length when known), then a search. */
export function lrclibUrls(artist, title, album = "", duration = 0) {
  const q = new URLSearchParams({ artist_name: artist || "", track_name: title || "" });
  if (album) q.set("album_name", album);
  if (duration) q.set("duration", String(Math.round(duration)));
  return [`${LRCLIB_GET}?${q}`, `${LRCLIB_SEARCH}?${new URLSearchParams({ track_name: title || "", artist_name: artist || "" })}`];
}

const words = (s) => fold(s).replace(/[\(\[].*?[\)\]]/g, " ")
  .split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** 0..1: how alike two names are (shared words). */
export function similarity(a, b) {
  const x = new Set(words(a)), y = new Set(words(b));
  if (!x.size || !y.size) return 0;
  let both = 0;
  for (const w of x) if (y.has(w)) both++;
  return (2 * both) / (x.size + y.size);
}

/** "[mm:ss.xx] line" text to sorted [seconds, line] pairs. */
export function parseLrc(text) {
  const out = [];
  for (const raw of (text || "").split(/\r?\n/)) {
    const stamps = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    const line = raw.replace(/\[(\d+):(\d+(?:\.\d+)?)\]/g, "").trim();
    for (const m of stamps) out.push([Number(m[1]) * 60 + Number(m[2]), line]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

/** {synced: [[sec, line]], plain} from an LRCLIB answer (object or search list), or null when there are none. */
export function fromLrclib(payload, artist = "", title = "") {
  if (Array.isArray(payload)) {
    const ranked = payload.filter((p) => p && typeof p === "object")
      .map((p) => [similarity(title, p.trackName) + similarity(artist, p.artistName), p]).sort((a, b) => b[0] - a[0]);
    payload = ranked.length ? ranked[0][1] : null;
  }
  if (!payload || typeof payload !== "object") return null;
  const synced = parseLrc(payload.syncedLyrics || "");
  const plain = (payload.plainLyrics || "").trim();
  if (!synced.length && !plain) return null;
  return { synced, plain: plain || synced.map((x) => x[1]).join("\n") };
}

/** Index of the synced line playing at position (-1 before the first). */
export function lyricIndex(synced, position) {
  let lo = 0, hi = synced.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (synced[mid][0] <= position) lo = mid + 1; else hi = mid; }
  return lo - 1;
}
