// Pure helpers for the library view: searching, sorting, play order, formatting. No page access.

export const SORTS = { added: "Recently added", title: "Title", artist: "Artist", album: "Album", plays: "Most played" };

// Letters that do not split into a base letter plus an accent, so "oyne" still finds "Øyne".
const PLAIN = { "ø": "o", "æ": "ae", "œ": "oe", "ß": "ss", "đ": "d", "ð": "d", "ł": "l", "þ": "th", "ı": "i" };
const fold = (s) => (s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[øæœßđðłþı]/g, (c) => PLAIN[c]);

/** Key used to spot the same song added twice. */
export function songKey(artist, title) {
  return fold(artist).replace(/[^a-z0-9À-￿]+/g, " ").trim() + "|" + fold(title).replace(/[^a-z0-9À-￿]+/g, " ").trim();
}

/**
 * Filter and order songs for display.
 * @param {object[]} all     Every song.
 * @param {string} query     Search text; every word must appear in title, artist or album.
 * @param {string} sort      A key of SORTS.
 * @param {boolean} favOnly  Show favourites only.
 * @param {string} language  Show only songs whose first language is this; "?" = unknown; "" = all.
 */
export function view(all, query, sort, favOnly, language = "") {
  const words = fold(query).split(/\s+/).filter(Boolean);
  let list = all.filter((s) => {
    if (favOnly && !s.fav) return false;
    if (language && !(language === "?" ? !(s.langs || []).length : (s.langs || [])[0] === language)) return false;
    if (!words.length) return true;
    const hay = fold(s.title + " " + s.artist + " " + s.album + " " + (s.langs || []).join(" "));
    return words.every((w) => hay.includes(w));
  });
  const text = (k) => (a, b) => fold(a[k]).localeCompare(fold(b[k])) || fold(a.title).localeCompare(fold(b.title));
  if (sort === "title") list.sort(text("title"));
  else if (sort === "artist") list.sort(text("artist"));
  else if (sort === "album") list.sort(text("album"));
  else if (sort === "plays") list = list.filter((s) => s.plays > 0).sort((a, b) => b.plays - a.plays);
  else list.sort((a, b) => b.added - a.added);
  return list;
}

/**
 * Pick the song to play after the current one.
 * @param {string[]} order    Song ids in display order.
 * @param {string} current    Id playing now.
 * @param {{shuffle:boolean, repeat:"off"|"all"|"one", manual:boolean, played:Set<string>, random?:()=>number}} opt
 * @returns {string|null}     Next id, or null to stop.
 */
export function nextId(order, current, opt) {
  if (!order.length) return null;
  if (opt.repeat === "one" && !opt.manual) return current;
  if (opt.shuffle) {
    let pool = order.filter((id) => id !== current && !opt.played.has(id));
    if (!pool.length) {
      if (opt.repeat !== "all" && !opt.manual) return null;
      opt.played.clear();
      pool = order.filter((id) => id !== current);
      if (!pool.length) return current;
    }
    return pool[Math.floor((opt.random || Math.random)() * pool.length)];
  }
  const at = order.indexOf(current);
  if (at < 0) return order[0];
  if (at + 1 < order.length) return order[at + 1];
  return opt.repeat === "all" || opt.manual ? order[0] : null;
}

export function previousId(order, current) {
  const at = order.indexOf(current);
  return order.length ? order[(at > 0 ? at : order.length) - 1] : null;
}

export function clock(seconds) {
  const s = Math.max(0, Math.round(seconds || 0));
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}

export function size(bytes) {
  if (bytes >= 1073741824) return (bytes / 1073741824).toFixed(1) + " GB";
  if (bytes >= 1048576) return Math.round(bytes / 1048576) + " MB";
  return Math.round((bytes || 0) / 1024) + " KB";
}

/**
 * Count songs per first language, most songs first. Unknown is counted under "?".
 * @returns {[string, number][]}
 */
export function languageCounts(all) {
  const m = new Map();
  for (const s of all) { const k = (s.langs || [])[0] || "?"; m.set(k, (m.get(k) || 0) + 1); }
  return [...m].sort((a, b) => (a[0] === "?") - (b[0] === "?") || b[1] - a[1] || a[0].localeCompare(b[0]));
}

/**
 * Bring favourites, play counts and hand-set languages over from the desktop collector's files.
 * @param {object[]} songs  Library songs; changed in place.
 * @param {object} data     Parsed library_stats.json ({fav, plays, last}) or app_state.json ({language_overrides}).
 * @returns {{favs:number, plays:number, langs:number, changed:object[]}} What was applied, and the songs to save.
 */
export function applyDesktopData(songs, data) {
  const out = { favs: 0, plays: 0, langs: 0, changed: [] };
  if (!data || typeof data !== "object") return out;
  const norm = (k) => { const at = String(k).indexOf("|"); return at < 0 ? "" : songKey(String(k).slice(0, at), String(k).slice(at + 1)); };
  const favs = new Set((Array.isArray(data.fav) ? data.fav : []).map(norm));
  const plays = new Map(Object.entries(data.plays || {}).map(([k, v]) => [norm(k), Number(v) || 0]));
  const last = new Map(Object.entries(data.last || {}).map(([k, v]) => [norm(k), Date.parse(v) || 0]));
  const langs = new Map(Object.entries(data.language_overrides || {}).map(([k, v]) => [norm(k), String(v || "").trim()]));
  for (const s of songs) {
    const key = songKey(s.artist, s.title);
    let touched = false;
    if (favs.has(key) && !s.fav) { s.fav = true; out.favs++; touched = true; }
    if ((plays.get(key) || 0) > (s.plays || 0)) { s.plays = plays.get(key); out.plays++; touched = true; }
    if ((last.get(key) || 0) > (s.lastPlayed || 0)) { s.lastPlayed = last.get(key); touched = true; }
    if (langs.get(key) && s.lang !== langs.get(key)) { s.lang = langs.get(key); out.langs++; touched = true; }
    if (touched) out.changed.push(s);
  }
  return out;
}
