// Finding music to add: catalogue search and top songs (iTunes), in the shape the Find screen shows.
// Pure helpers plus two small network functions. The desktop collector normalises the same way.

export const SEARCH_KINDS = { all: "Everything", artist: "Artist", song: "Song title", album: "Album" };
const ATTRIBUTE = { artist: "artistTerm", song: "songTerm", album: "albumTerm" };
export const COUNTRIES = { us: "USA", gb: "UK", no: "Norway", se: "Sweden", dk: "Denmark", de: "Germany", fr: "France", es: "Spain", it: "Italy",
  nl: "Netherlands", in: "India", pk: "Pakistan", tr: "Turkey", ae: "UAE", sa: "Saudi Arabia", eg: "Egypt", br: "Brazil", mx: "Mexico",
  jp: "Japan", kr: "South Korea", au: "Australia", ca: "Canada" };
/** Regions: a chart built from several countries' charts (songs high in many of them come first). */
export const REGIONS = {
  "r:world": { name: "Worldwide", icon: "🌍", countries: ["us", "gb", "de", "fr", "br", "mx", "in", "jp", "au", "za"] },
  "r:nordic": { name: "Nordics", icon: "❄️", countries: ["no", "se", "dk", "fi"] },
  "r:southasia": { name: "South Asia", icon: "🪷", countries: ["in", "pk", "bd", "lk", "np"] },
  "r:arab": { name: "Arab world", icon: "🌙", countries: ["ae", "sa", "eg", "ma", "lb"] },
  "r:europe": { name: "Europe", icon: "🇪🇺", countries: ["gb", "de", "fr", "es", "it", "nl", "se", "pl"] },
  "r:latin": { name: "Latin America", icon: "💃", countries: ["mx", "br", "ar", "co", "cl"] },
};
/** Top songs by language. Apple has no charts by language, so its answer is the charts of the countries where the language is
 *  most used, narrowed to songs that look like that language; YouTube has real "Top <language> Songs" lists (query = `yt`). */
export const LANGUAGE_CHARTS = {
  Punjabi: { yt: "Punjabi", countries: ["in", "pk", "ca"] }, "Hindi/Urdu": { yt: "Hindi", countries: ["in", "pk"] }, English: { yt: "English", countries: ["us", "gb"] },
  Norwegian: { yt: "Norwegian", countries: ["no"] }, Swedish: { yt: "Swedish", countries: ["se"] }, Spanish: { yt: "Spanish", countries: ["es", "mx", "ar"] },
  Arabic: { yt: "Arabic", countries: ["ae", "sa", "eg"] }, Turkish: { yt: "Turkish", countries: ["tr"] }, French: { yt: "French", countries: ["fr"] },
  German: { yt: "German", countries: ["de"] }, Korean: { yt: "Korean", countries: ["kr"] }, Japanese: { yt: "Japanese", countries: ["jp"] },
  Chinese: { yt: "Chinese", countries: ["tw", "hk"] },
};
/** Name of a country or region code. */
const MORE_COUNTRIES = { bd: "Bangladesh", lk: "Sri Lanka", np: "Nepal", fi: "Finland", ma: "Morocco", lb: "Lebanon", pl: "Poland", ar: "Argentina",
                         co: "Colombia", cl: "Chile", za: "South Africa" };
export function placeName(code) { return REGIONS[code] ? REGIONS[code].name : COUNTRIES[code] || MORE_COUNTRIES[code] || String(code || "").toUpperCase(); }
/** One chart from several: a song scores its distance from the bottom in every chart it is in. */
export function mergeCharts(lists) {
  const score = new Map(), longest = Math.max(0, ...lists.map((l) => l.length));
  for (const list of lists) {
    list.forEach((s, i) => {
      const k = fold(s.artist) + "|" + fold(s.title), hit = score.get(k);
      if (hit) { hit.points += longest - i; hit.charts++; } else score.set(k, { song: s, points: longest - i, charts: 1 });
    });
  }
  return [...score.values()].sort((a, b) => b.points - a.points).map((x) => ({ ...x.song, charts: x.charts }));
}
const SEARCH = "https://itunes.apple.com/search";

const fold = (s) => (s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Address of a catalogue search. */
export function catalogueUrl(term, kind = "all", country = "", limit = 40) {
  const q = new URLSearchParams({ term: term.trim(), entity: "song", media: "music", limit: String(Math.max(1, Math.min(limit, 200))) });
  if (ATTRIBUTE[kind]) q.set("attribute", ATTRIBUTE[kind]);
  if (country) q.set("country", country.toLowerCase().slice(0, 2));
  return SEARCH + "?" + q;
}
export const topUrl = (country = "us", limit = 50) => `https://itunes.apple.com/${(country || "us").toLowerCase().replace(/[^a-z]/g, "").slice(0, 2) || "us"}/rss/topsongs/limit=${limit}/json`;

/** Songs from a catalogue search answer: {artist, title, album, year, genre, art, preview, duration, link (its page), country}. Repeats are dropped. */
export function catalogueSongs(payload) {
  const out = [], seen = new Set();
  const results = payload && Array.isArray(payload.results) ? payload.results : [];
  for (const r of results) {
    if (!r || typeof r !== "object" || (r.wrapperType || "track") !== "track") continue;
    const artist = String(r.artistName || "").trim(), title = String(r.trackName || "").trim();
    const key = fold(artist) + "|" + fold(title.replace(/\s*[\[(](official|lyrics?|audio|video|hd|hq|4k|remaster(ed)?|explicit|clean)[^\])]*[\])]/gi, ""));
    if (!artist || !title || seen.has(key)) continue;
    seen.add(key);
    out.push({ artist, title, album: String(r.collectionName || ""), year: String(r.releaseDate || "").slice(0, 4), genre: String(r.primaryGenreName || ""),
               art: String(r.artworkUrl100 || "").replace(/\/\d+x\d+bb\./, "/200x200bb."), preview: String(r.previewUrl || ""),
               duration: Math.round((r.trackTimeMillis || 0) / 1000), link: String(r.trackViewUrl || ""), country: String(r.country || "") });
  }
  return out;
}

/** Songs from a "top songs" feed, same shape. */
export function topSongs(payload) {
  const label = (node, ...path) => { for (const p of path) node = node && typeof node === "object" ? node[p] : undefined; return String((node && typeof node === "object" ? node.label : node) || "").trim(); };
  let entries = payload && payload.feed && payload.feed.entry || [];
  if (!Array.isArray(entries)) entries = [entries];
  const out = [];
  for (const e of entries) {
    if (!e || typeof e !== "object") continue;
    const artist = label(e, "im:artist"), title = label(e, "im:name");
    if (!artist || !title) continue;
    const images = Array.isArray(e["im:image"]) ? e["im:image"] : [];
    const links = Array.isArray(e.link) ? e.link : e.link ? [e.link] : [];
    const audio = links.find((l) => l && l.attributes && String(l.attributes.type || "").startsWith("audio"));
    out.push({ artist, title, album: label(e, "im:collection", "im:name"), year: label(e, "im:releaseDate").slice(0, 4),
               genre: String(e.category && e.category.attributes && e.category.attributes.label || ""),
               art: images.length ? label(images[images.length - 1]) : "", preview: audio ? audio.attributes.href || "" : "", duration: 0,
               link: label(e, "id").startsWith("http") ? label(e, "id") : "" });
  }
  return out;
}

/** Apple Music's "most played" chart: used when the older chart is empty for a country. Sizes 10, 25, 50 or 100. */
export function topPlayedUrl(country = "us", limit = 50) {
  const size = [10, 25, 50, 100].find((n) => n >= limit) || 100;
  return `https://rss.applemarketingtools.com/api/v2/${(country || "us").toLowerCase().replace(/[^a-z]/g, "").slice(0, 2) || "us"}/music/most-played/${size}/songs.json`;
}
/** Songs from that chart, same shape as topSongs (it has no samples). */
export function topPlayed(payload) {
  const results = payload && payload.feed && Array.isArray(payload.feed.results) ? payload.feed.results : [];
  return results.filter((r) => r && r.name && r.artistName).map((r) => ({
    artist: String(r.artistName).trim(), title: String(r.name).trim(), album: "", year: String(r.releaseDate || "").slice(0, 4),
    genre: Array.isArray(r.genres) && r.genres[0] ? String(r.genres[0].name || "") : "",
    art: String(r.artworkUrl100 || "").replace(/\/\d+x\d+bb\./, "/200x200bb."), preview: "", duration: 0, link: String(r.url || "") }));
}

/** A song shared from Shazam ("I used Shazam to discover Song by Artist. https://www.shazam.com/song/1033456598/song"):
 *  {artist, title, appleId, url}, or null when the text holds no Shazam link. Shazam's /song/<id> number is the Apple Music
 *  catalogue id, so `lookupUrl(appleId)` names the song exactly when the words are missing; /track/<id> is Shazam's own. */
export function shazamShare(text) {
  const t = String(text || "").replace(/\s+/g, " ").trim();
  const link = (t.match(/https?:\/\/(?:www\.)?shazam\.com\/\S+/i) || [])[0];
  if (!link) return null;
  const url = link.replace(/[.,);\]]+$/, ""), words = t.replace(link, " ").replace(/https?:\/\/\S+/g, " ").replace(/\s+/g, " ").trim();
  const m = /(?:discover(?:ed)?|found|listening to|heard)\s+(.+)\s+by\s+(.+?)(?:\s+(?:on|with|using)\s+Shazam\b.*)?[.!]?$/i.exec(words) ||
            /^(.+)\s+by\s+(.+?)[.!]?$/i.exec(words);
  const song = /shazam\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?song\/(\d+)(?:\/([\w-]+))?/i.exec(url);
  const strip = (x) => x.trim().replace(/^["'“”]+|["'“”.!]+$/g, "");
  return { artist: m ? strip(m[2]) : "", title: m ? strip(m[1]) : song && song[2] ? song[2].replace(/-/g, " ") : "", appleId: song ? song[1] : "", url };
}
/** Address that looks up one catalogue song by its id. */
export const lookupUrl = (id) => `https://itunes.apple.com/lookup?id=${encodeURIComponent(String(id).replace(/\D/g, ""))}&entity=song`;

/** Label for a request's state. */
export function stateLabel(r) {
  if (r.state === "downloading") return r.pct === null || r.pct === undefined ? "Downloading…" : `Downloading ${Math.round(r.pct)} %`;
  return { sent: "Sent to your PC", waiting: "Waiting for your PC", queued: "Waiting", searching: "Searching…", tagging: "Cover and tags…", done: "Added to library",
           have: "Already in your library", failed: "Failed" + (r.error ? ": " + r.error : "") }[r.state] || r.state;
}
/** The address that plays a YouTube or SoundCloud link inside a small frame, or "" for other links. */
export function embedUrl(url) {
  const yt = /(?:youtube\.com\/watch\?(?:.*&)?v=|youtu\.be\/)([\w-]{6,})/.exec(url || "");
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}?autoplay=1&playsinline=1`;
  if (/^https?:\/\/(?:www\.|m\.)?soundcloud\.com\/[\w-]+\/[\w-]+/.test(url || "")) return `https://w.soundcloud.com/player/?url=${encodeURIComponent(url.split("?")[0])}&auto_play=true&visual=true&show_comments=false`;
  return "";
}
/** What to do about a failed request, and when the PC tries it again by itself. */
export function failedHelp(r, now = Date.now()) {
  if (r.state !== "failed") return r.state === "searching" && r.note ? r.note : "";
  const at = r.retry_at ? new Date(r.retry_at * 1000) : null;
  const again = at && at.getTime() > now ? ` Tried again by itself at ${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}.` : "";
  return ((r.advice || "") + again).trim();
}
export const isActive = (r) => ["sent", "waiting", "queued", "searching", "downloading", "tagging"].includes(r.state);

/** GET JSON from another site: a normal request first, then a script tag (JSONP) where the site refuses the first. */
export async function getJson(url, { jsonp = true, timeout = 12000 } = {}) {
  try {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeout);
    const r = await fetch(url, { signal: ctl.signal });
    clearTimeout(timer);
    if (r.ok) return await r.json();
  } catch (e) { /* blocked or offline: try the other way */ }
  if (!jsonp) throw new Error("no answer");
  return new Promise((resolve, reject) => {
    const name = "cb" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), script = document.createElement("script");
    const done = (fn, v) => { clearTimeout(timer); delete window[name]; script.remove(); fn(v); };
    const timer = setTimeout(() => done(reject, new Error("no answer")), timeout);
    window[name] = (data) => done(resolve, data);
    script.onerror = () => done(reject, new Error("no answer"));
    script.src = url + (url.includes("?") ? "&" : "?") + "callback=" + name;
    document.head.appendChild(script);
  });
}
