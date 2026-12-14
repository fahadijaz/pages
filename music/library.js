// Pure helpers for the library view: searching, sorting, play order, formatting. No page access.

export const SORTS = { added: "Recently added", played: "Recently played", title: "Title", artist: "Artist", album: "Album", plays: "Most played",
                       views: "Most viewed online", uploaded: "Newest online", year: "Newest release" };

// Letters that do not split into a base letter plus an accent, so "oyne" still finds "Øyne".
const PLAIN = { "ø": "o", "æ": "ae", "œ": "oe", "ß": "ss", "đ": "d", "ð": "d", "ł": "l", "þ": "th", "ı": "i" };
export const fold = (s) => (s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[øæœßđðłþı]/g, (c) => PLAIN[c]);

/** Key used to spot the same song added twice. */
export function songKey(artist, title) {
  return fold(artist).replace(/[^a-z0-9À-￿]+/g, " ").trim() + "|" + fold(title).replace(/[^a-z0-9À-￿]+/g, " ").trim();
}

/** True when the song is by this artist (also as one of several credited artists). */
export function byArtist(song, artist) {
  const want = fold(artist).trim();
  if (!want) return true;
  if (fold(song.artist).trim() === want) return true;
  return fold(song.artist).split(/\s*(?:,|&|\bfeat\.?|\bft\.?|\bx\b|\band\b|\bvs\.?)\s*/).some((p) => p.trim() === want);
}

/**
 * Filter and order songs for display.
 * @param {object[]} all  Every song.
 * @param {{query?:string, sort?:string, favOnly?:boolean, language?:string, artist?:string, playlist?:string[]}} o
 *   query: every word must appear in title, artist, album or language. sort: a key of SORTS.
 *   language: first language must match; "?" = unknown. artist: songs by this artist.
 *   playlist: song ids; shows those songs in that order (sort is ignored).
 */
/** Ways to show the library as folders. */
export const GROUPS = { artist: "Artists", album: "Albums", labels: "Labels", language: "Languages", genre: "Genres", folder: "Folders", year: "Years" };
export const NO_LABEL = "No label";
/** Folder names that mean "not known": kept at the top of A–Z lists, so they are never lost in the middle. */
export const NOT_KNOWN = new Set(["Unknown artist", "No album", "Unknown", "No genre", "Unknown year", NO_LABEL, "Main folder"]);
/** All folders a song is in: one for most groupings; one per label (or "No label") for labels. */
export function groupKeys(song, by) {
  if (by === "labels") return song.labels && song.labels.length ? song.labels : [NO_LABEL];
  return [groupKey(song, by)];
}
/** The folder a song belongs to when grouped by `by`. */
export function groupKey(song, by) {
  if (by === "artist") return song.artist || "Unknown artist";
  if (by === "album") return song.album || "No album";
  if (by === "language") return (song.langs || [])[0] || "Unknown";
  if (by === "genre") return song.genre || "No genre";
  if (by === "year") return String(song.year || "").slice(0, 4) || "Unknown year";
  if (by === "labels") return (song.labels || [])[0] || NO_LABEL;
  if (by === "folder") { const f = String(song.file || "").replace(/\\/g, "/"); return f.includes("/") ? f.slice(0, f.lastIndexOf("/")) : "Main folder"; }
  return "";
}
/** Folders of a song list: [{key, count, sample (first song)}], biggest first (years: newest first). */
/** Sorts that put names in A–Z order; with one of them folders are A–Z too and the letter rail shows. */
export const ALPHA_SORTS = { title: "title", artist: "artist", album: "album" };
/** Folder views kept in A–Z order (unless sorted by plays); languages stay biggest first, years newest first. */
export const FOLDERS_AZ = ["artist", "album", "genre", "folder", "labels"];
/** Fewest items for the letter rail to be worth showing. */
export const LETTERS_FROM = 30;
/**
 * The letters a sorted list of names starts with, each with the place of its first name:
 * [{ letter, index }]. Only letters that occur; names starting with anything else go under "#".
 */
export function letterIndex(names) {
  const out = []; let last = "";
  names.forEach((n, i) => {
    const c = fold(String(n || "")).trim().charAt(0).toUpperCase(), letter = NOT_KNOWN.has(n) ? "?" : c >= "A" && c <= "Z" ? c : c > "Z" ? c : "#";
    if (letter !== last && !out.some((o) => o.letter === letter)) { out.push({ letter, index: i }); last = letter; }
  });
  return out;
}
/** Icons offered for playlists (any emoji can be typed instead). */
export const LIST_ICONS = ["🎵", "❤️", "🚗", "🏃", "🧘", "🎉", "😴", "🕌", "📚", "☕", "🌙", "🔥", "🎸", "🎹", "🎤", "💃", "🌧️", "🏖️", "👶", "⭐"];
/** A playlist icon as typed: one emoji or up to two letters. */
export const cleanIcon = (v) => [...String(v || "").trim()].slice(0, /^[\p{L}\p{N}]/u.test(String(v || "").trim()) ? 2 : 4).join("");
export function groupsOf(list, by, alpha = false) {
  const map = new Map();
  for (const s of list) for (const k of groupKeys(s, by)) {    // a song with two labels is in two folders
    const g = map.get(fold(k));                                 // "AURORA" and "Aurora" are one folder
    if (g) g.count++; else map.set(fold(k), { key: k, count: 1, sample: s });
  }
  const out = [...map.values()];
  if (by === "labels" && !alpha) return out.sort((a, b) => (a.key === NO_LABEL) - (b.key === NO_LABEL) || fold(a.key).localeCompare(fold(b.key)));
  if (by === "year") return out.sort((a, b) => b.key.localeCompare(a.key));
  if (alpha) return out.sort((a, b) => NOT_KNOWN.has(b.key) - NOT_KNOWN.has(a.key) || fold(a.key).localeCompare(fold(b.key)));
  return out.sort((a, b) => b.count - a.count || fold(a.key).localeCompare(fold(b.key)));
}

export function view(all, o = {}) {
  const words = fold(o.query).split(/\s+/).filter(Boolean);
  const keep = (s) => {
    if (o.favOnly && !(o.isFav ? o.isFav(s) : s.fav)) return false;
    if (o.language && !(o.language === "?" ? !(s.langs || []).length : (s.langs || [])[0] === o.language)) return false;
    if (o.artist && !byArtist(s, o.artist)) return false;
    if (o.group && !groupKeys(s, o.group.by).some((k) => fold(k) === fold(o.group.key))) return false;
    if (!words.length) return true;
    const hay = fold(s.title + " " + s.artist + " " + s.album + " " + (s.langs || []).join(" "));
    return words.every((w) => hay.includes(w));
  };
  if (o.playlist) {
    const byId = new Map(all.map((s) => [s.id, s]));
    return o.playlist.map((id) => byId.get(id)).filter((s) => s && keep(s));
  }
  let list = all.filter(keep);
  const text = (k) => (a, b) => fold(a[k]).localeCompare(fold(b[k])) || fold(a.title).localeCompare(fold(b.title));
  const sort = o.sort || "added";
  if (sort === "title") list.sort(text("title"));
  else if (sort === "artist") list.sort(text("artist"));
  else if (sort === "album") list.sort(text("album"));
  else if (sort === "plays") list = list.filter((s) => s.plays > 0).sort((a, b) => b.plays - a.plays);
  else if (sort === "played") list = list.filter((s) => s.lastPlayed > 0).sort((a, b) => b.lastPlayed - a.lastPlayed);
  else if (sort === "views") list.sort((a, b) => (b.views || 0) - (a.views || 0) || b.added - a.added);          // unknown views last
  else if (sort === "uploaded") list.sort((a, b) => String(b.uploaded || "").localeCompare(String(a.uploaded || "")) || b.added - a.added);
  else if (sort === "year") list.sort((a, b) => String(b.year || "").localeCompare(String(a.year || "")) || b.added - a.added);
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
// ---------- station: songs like one song, from the library ----------
export const STATION_BATCH = 25;
/** How alike two songs are (0 = nothing in common). Same language and genre count most; the same artist helps but must not take over. */
export function likeness(seed, s) {
  const langs = new Set(seed.langs || (seed.lang ? [seed.lang] : []));
  let n = 0;
  if ((s.langs || (s.lang ? [s.lang] : [])).some((l) => langs.has(l))) n += 3;
  if (seed.genre && s.genre && fold(seed.genre) === fold(s.genre)) n += 3;
  if (seed.artist && fold(seed.artist) === fold(s.artist)) n += 2;
  if (seed.album && s.album && fold(seed.album) === fold(s.album)) n += 1;
  const a = Number(seed.year), b = Number(s.year);
  if (a && b) n += Math.abs(a - b) <= 3 ? 2 : Math.abs(a - b) <= 8 ? 1 : 0;
  return n;
}
/** Ids for a station that starts from `seed`: the most alike songs first, a little luck mixed in, never more than
 *  `perArtist` by one artist, none from `skip`. `weight(song)` (listening habits) scales the score. */
export function stationFrom(seed, songs, { n = STATION_BATCH, skip = new Set(), weight = () => 1, random = Math.random, perArtist = 3 } = {}) {
  const scored = songs.filter((s) => s.id !== seed.id && !skip.has(s.id))
    .map((s) => ({ s, score: (likeness(seed, s) + random() * 1.5) * weight(s) }))
    .filter((x) => likeness(seed, x.s) > 0).sort((a, b) => b.score - a.score);
  const out = [], by = new Map();
  for (const { s } of scored) {
    const k = fold(s.artist || ""), used = by.get(k) || 0;
    if (used >= perArtist) continue;
    by.set(k, used + 1); out.push(s.id);
    if (out.length >= n) break;
  }
  return out;
}

// ---------- listening habits (kept on the device): what was finished, what was skipped, for how long ----------
export const SKIP_BEFORE = 0.3;        // leaving a song before this share of it counts as a skip
export const MIN_STARTS = 3;           // habits only count after this many starts
/** Record one listen. kind: "start", "complete" or "skip"; seconds listened are added. Returns the new stats object. */
export function listenEvent(stats, key, kind, seconds = 0, now = Date.now()) {
  const s = { starts: 0, completes: 0, skips: 0, seconds: 0, last: 0, ...(stats[key] || {}) };
  if (kind === "start") { s.starts++; s.last = now; } else if (kind === "complete") s.completes++; else if (kind === "skip") s.skips++;
  s.seconds = Math.round(s.seconds + Math.max(0, seconds));
  return { ...stats, [key]: s };
}
/** How likely shuffle is to pick a song: often-skipped songs come up less, songs you finish a little more. 0.15 … 1.3 */
export function shuffleWeight(s) {
  if (!s || s.starts < MIN_STARTS) return 1;
  return Math.max(0.15, Math.min(1.3, 1 - 0.85 * (s.skips / s.starts) + 0.3 * (s.completes / s.starts)));
}
export function weightedPick(pool, weights, random = Math.random) {
  const total = weights.reduce((a, b) => a + b, 0);
  let r = random() * total;
  for (let i = 0; i < pool.length; i++) { r -= weights[i]; if (r < 0) return pool[i]; }
  return pool[pool.length - 1];
}
/** {seconds, songs: [[key, seconds]], artists: [[artist, seconds]], skipped: [[key, skips, starts]]} for a stats object; names via nameOf(key) → {artist, title}. */
export function listeningSummary(stats, nameOf, top = 5) {
  const rows = Object.entries(stats || {});
  const artists = new Map();
  for (const [k, s] of rows) { const a = (nameOf(k) || {}).artist || "Unknown artist"; artists.set(a, (artists.get(a) || 0) + (s.seconds || 0)); }
  return { seconds: rows.reduce((n, [, s]) => n + (s.seconds || 0), 0),
           songs: rows.filter(([, s]) => s.seconds > 0).sort((a, b) => b[1].seconds - a[1].seconds).slice(0, top).map(([k, s]) => [k, s.seconds]),
           artists: [...artists.entries()].filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, top),
           skipped: rows.filter(([, s]) => s.starts >= MIN_STARTS && s.skips / s.starts >= 0.5).sort((a, b) => b[1].skips - a[1].skips).slice(0, top).map(([k, s]) => [k, s.skips, s.starts]) };
}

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
    if (opt.weight) return weightedPick(pool, pool.map(opt.weight), opt.random || Math.random);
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

/** m:ss below an hour, h:mm:ss from an hour up. */
export function clock(seconds) {
  const s = Math.max(0, Math.round(seconds || 0)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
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

/**
 * An extended M3U playlist for songs.
 * @param {object[]} songs  With title, artist, duration and file (the file name, or a path relative to the library folder).
 */
export function m3u(songs) {
  const lines = ["#EXTM3U"];
  for (const s of songs) {
    lines.push(`#EXTINF:${Math.round(s.duration || 0) || -1},${s.artist ? s.artist + " - " : ""}${s.title}`);
    lines.push((s.file || s.title).replace(/\\/g, "/"));
  }
  return lines.join("\n") + "\n";
}

/** Playlist list helpers; playlists are {id, name, ids}. Each returns a new list. */
export const playlists = {
  create: (list, id, name) => [...list, { id, name: (name || "").trim() || "New playlist", ids: [] }],
  rename: (list, id, name) => list.map((p) => (p.id === id && (name || "").trim() ? { ...p, name: name.trim() } : p)),
  remove: (list, id) => list.filter((p) => p.id !== id),
  setIcon: (list, id, icon) => list.map((p) => (p.id === id ? { ...p, icon: cleanIcon(icon) } : p)),
  /** Add songs at the end, skipping ones already in it. */
  add: (list, id, songIds) => list.map((p) => (p.id === id ? { ...p, ids: [...p.ids, ...songIds.filter((s, i, a) => !p.ids.includes(s) && a.indexOf(s) === i)] } : p)),
  take: (list, id, songId) => list.map((p) => (p.id === id ? { ...p, ids: p.ids.filter((s) => s !== songId) } : p)),
  /** Drop ids of songs that no longer exist. */
  prune: (list, known) => list.map((p) => ({ ...p, ids: p.ids.filter((s) => known.has(s)) })),
};

/**
 * Playlists as stored in a shared file use each song's path in the music folder, because song ids differ
 * between devices. These two turn one form into the other. Paths not found (a song not synced yet) are kept
 * aside in "missing" and written back, so a device never drops songs it cannot see.
 */
export function listsFromFiles(stored, songs) {
  const byFile = new Map(songs.filter((s) => s.file).map((s) => [s.file, s.id]));
  return (Array.isArray(stored) ? stored : []).filter((p) => p && p.id && Array.isArray(p.files)).map((p) => ({
    id: String(p.id), name: String(p.name || "Playlist"), ...(p.icon ? { icon: cleanIcon(p.icon) } : {}),
    ...(p.owner ? { owner: String(p.owner) } : {}), ...(p.share ? { share: String(p.share) } : {}),
    ids: p.files.map((f) => byFile.get(f)).filter(Boolean),
    missing: p.files.filter((f) => !byFile.has(f)),
  }));
}
export function listsToFiles(lists, songs) {
  const byId = new Map(songs.map((s) => [s.id, s.file]));
  return lists.map((p) => ({ id: p.id, name: p.name, ...(p.icon ? { icon: p.icon } : {}), ...(p.owner ? { owner: p.owner } : {}), ...(p.share ? { share: p.share } : {}), files: [...p.ids.map((id) => byId.get(id)).filter(Boolean), ...(p.missing || [])] }));
}
