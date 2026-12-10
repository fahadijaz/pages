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
 */
export function view(all, query, sort, favOnly) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  let list = all.filter((s) => {
    if (favOnly && !s.fav) return false;
    if (!words.length) return true;
    const hay = fold(s.title + " " + s.artist + " " + s.album);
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
