// Spoken commands: what a heard sentence asks for, and which songs it means. No page, no microphone here:
// app.js listens (where the browser can) and carries the answer out. Plain functions, tested in dev/test_voice.mjs.
import { fold } from "./library.js";

const DAY = 86400000;
/** Words for "how far back": [pattern, days]. "last week" means the seven days before today, not a calendar week. */
const SPANS = [[/\btoday\b/, 1], [/\byesterday\b/, 2], [/\b(this|last|past) week\b/, 7], [/\b(this|last|past) month\b/, 31],
               [/\blast (\d+) days\b/, 0], [/\b(recent|recently|new|newest|latest)\b/, 14]];
const FILLER = /^(please |can you |could you |hey |ok |okay )+|( please| now| for me)+$/g;

/**
 * What a sentence asks for: {do, query?, days?}. do is one of next, previous, pause, resume, favourite, lyrics,
 * shuffle (everything), favourites, recent (songs added in the last `days`), play (a song or artist named in `query`),
 * or "" when it is not understood.
 */
export function parseCommand(heard) {
  const t = fold(heard).replace(/[.,!?¿¡"]/g, " ").replace(/\s+/g, " ").trim().replace(FILLER, "").trim();
  if (!t) return { do: "" };
  if (/^(next|skip)( (song|track|one))?$|^(play (the )?)?next (song|track|one)$|^skip (this|it)( (song|one))?$/.test(t)) return { do: "next" };
  if (/^(previous|go back|back)( (song|track|one))?$|^(play (the )?)?(previous|last) (song|track|one)$/.test(t)) return { do: "previous" };
  if (/^(pause|stop)( (the )?(music|song|playing))?$/.test(t)) return { do: "pause" };
  if (/^(play|resume|continue|go on)( (the )?(music|song|playing))?$/.test(t)) return { do: "resume" };
  if (/^(favou?rite|like|love|heart)( (this|it|that)( (song|one))?)?$|^add (this|it) to (my )?favou?rites$/.test(t)) return { do: "favourite" };
  if (/^((show|open) )?(the )?lyrics$/.test(t)) return { do: "lyrics" };
  const m = /^(?:play|put on|shuffle|start)\s+(.+)$/.exec(t);
  if (/^shuffle( (everything|all|my (music|songs|library)|the library))?$/.test(t) || (m && /^(everything|anything|something|all|my (music|songs|library)|some music|music)$/.test(m[1]))) return { do: "shuffle" };
  if (!m) return { do: "" };
  const what = m[1];
  if (/^(my |the )?(favou?rites|liked songs|favou?rite songs)$/.test(what)) return { do: "favourites" };
  for (const [re, days] of SPANS) {
    const hit = re.exec(what);
    if (hit && /\b(tagged|added|shazamed|saved|found|got|songs|music|something|ones)\b|^(the )?(recent|new|newest|latest)/.test(what)) return { do: "recent", days: days || Math.max(1, parseInt(hit[1], 10)) };
  }
  return { do: "play", query: what.replace(/^(the song|the artist|songs by|music by|something by|some) /, "").trim() };
}

/** Songs a name means, best first: the song with that title ("x by y" narrows by artist), else everything by that artist, else titles that hold the words. */
export function songsNamed(songs, query) {
  const q = fold(query).trim(); if (!q) return [];
  const by = /^(.+?) by (.+)$/.exec(q), title = (s) => fold(s.title).replace(/\s*[([].*$/, "").trim(), artist = (s) => fold(s.artist);
  if (by) {
    const both = songs.filter((s) => title(s) === by[1] && artist(s).includes(by[2]));
    if (both.length) return both;
    const loose = songs.filter((s) => title(s).includes(by[1]) && artist(s).includes(by[2]));
    if (loose.length) return loose;
  }
  const exact = songs.filter((s) => title(s) === q);
  if (exact.length) return exact;
  const people = songs.filter((s) => artist(s) === q || artist(s).split(/\s*(?:,|&| and | feat\.? | ft\.? | x )\s*/).includes(q));
  if (people.length) return people;
  const words = q.split(" "), has = (text) => words.every((w) => text.includes(w));
  const held = songs.filter((s) => has(title(s)));
  if (held.length) return held;
  return songs.filter((s) => has(title(s) + " " + artist(s) + " " + fold(s.album)));
}

/** Songs added in the last `days`, newest first. */
export function songsSince(songs, days, now = Date.now()) {
  return songs.filter((s) => s.added && now - s.added <= days * DAY).sort((a, b) => b.added - a.added);
}

/** What to say back for a span of days. */
export const spanWords = (days) => (days <= 1 ? "today" : days === 2 ? "since yesterday" : days === 7 ? "in the last week" : days === 31 ? "in the last month" : `in the last ${days} days`);
