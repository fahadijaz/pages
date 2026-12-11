// Optional YouTube search through Google's YouTube Data API v3, with the person's own API key.
// Kept apart from everything else: without a key nothing here is used. Every call is counted,
// because Google gives each project 10,000 units a day (a search costs 100, a details call 1).

export const API = "https://www.googleapis.com/youtube/v3";
export const DAILY_QUOTA = 10000;
export const COST = { search: 100, videos: 1, playlistItems: 1 };
export const USAGE_KEPT_DAYS = 90;

export function looksLikeApiKey(text) { return /^AIza[\w-]{30,}$/.test((text || "").trim()); }

export function searchUrl(key, q, { type = "video", max = 25 } = {}) {
  return `${API}/search?${new URLSearchParams({ part: "snippet", q, type, maxResults: String(Math.min(50, max)), key,
                                                 ...(type === "video" ? { videoCategoryId: "10" } : {}) })}`;
}
export function videosUrl(key, ids) { return `${API}/videos?${new URLSearchParams({ part: "contentDetails,statistics", id: ids.slice(0, 50).join(","), key })}`; }
export function playlistItemsUrl(key, playlistId, max = 50) {
  return `${API}/playlistItems?${new URLSearchParams({ part: "snippet", playlistId, maxResults: String(Math.min(50, max)), key })}`;
}

/** "PT4M13S" → 253 */
export function isoSeconds(iso) {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso || "");
  return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0;
}
const NOISE = /\s*[\(\[][^\)\]]*(official|video|audio|lyric|visuali[sz]er|4k|hd|mv)[^\)\]]*[\)\]]/gi;
const unescape = (s) => String(s || "").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");
/** "Artist - Title (Official Video)" on channel X → {artist, title}; without a dash the channel is the artist. */
export function splitTitle(title, channel = "") {
  const clean = unescape(title).replace(NOISE, "").replace(/\s+/g, " ").trim(), at = clean.indexOf(" - ");
  const owner = unescape(channel).replace(/ - Topic$/, "").replace(/VEVO$/i, "").trim();
  return at > 0 ? { artist: clean.slice(0, at).trim(), title: clean.slice(at + 3).trim() } : { artist: owner, title: clean };
}
/** Items of a search or playlistItems answer → [{id, title, channel, art, published}] (videos) or playlists [{id, title, channel}]. */
export function parseItems(payload) {
  const items = payload && Array.isArray(payload.items) ? payload.items : [];
  return items.map((it) => {
    const sn = it.snippet || {}, id = (it.id && (it.id.videoId || it.id.playlistId)) || (sn.resourceId && sn.resourceId.videoId) || "";
    const th = sn.thumbnails || {};
    return { id, playlist: !!(it.id && it.id.playlistId), title: unescape(sn.title), channel: unescape(sn.videoOwnerChannelTitle || sn.channelTitle),
             art: (th.medium || th.default || {}).url || "", published: String(sn.publishedAt || "").slice(0, 10) };
  }).filter((x) => x.id && x.title !== "Private video" && x.title !== "Deleted video");
}
/** videos answer → Map id → {views, duration} */
export function parseVideos(payload) {
  const out = new Map();
  for (const it of (payload && payload.items) || []) {
    out.set(it.id, { views: Number((it.statistics || {}).viewCount) || 0, duration: isoSeconds((it.contentDetails || {}).duration) });
  }
  return out;
}
/** Found videos as songs for the player. */
export function toSongs(items, details = new Map()) {
  return items.filter((x) => !x.playlist).map((x) => {
    const name = splitTitle(x.title, x.channel), d = details.get(x.id) || {};
    return { ...name, url: `https://www.youtube.com/watch?v=${x.id}`, link: `https://www.youtube.com/watch?v=${x.id}`, duration: d.duration || 0, views: d.views || 0,
             art: x.art, year: x.published.slice(0, 4), channel: x.channel, official: / - Topic$|VEVO$/i.test(x.channel), album: "", preview: "" };
  });
}

/** Google counts a day in Pacific time. */
export function quotaDay(date = new Date()) { return date.toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" }); }
/** Add units to the usage record {day: {units, calls}}; days older than USAGE_KEPT_DAYS drop out. */
export function addUsage(log, units, day = quotaDay()) {
  const out = { ...(log || {}) };
  out[day] = { units: ((out[day] || {}).units || 0) + units, calls: ((out[day] || {}).calls || 0) + 1 };
  const days = Object.keys(out).sort();
  for (const d of days.slice(0, Math.max(0, days.length - USAGE_KEPT_DAYS))) delete out[d];
  return out;
}
/** {today, left, searchesLeft, week, month, days: [[day, units]] newest first} */
export function usageSummary(log, today = quotaDay()) {
  const days = Object.entries(log || {}).map(([d, v]) => [d, v.units || 0]).sort((a, b) => b[0].localeCompare(a[0]));
  const since = (n) => { const t = new Date(today + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() - n + 1); return t.toISOString().slice(0, 10); };
  const sum = (from) => days.filter(([d]) => d >= from && d <= today).reduce((n, [, u]) => n + u, 0);
  const used = (log && log[today] && log[today].units) || 0;
  return { today: used, left: Math.max(0, DAILY_QUOTA - used), searchesLeft: Math.floor(Math.max(0, DAILY_QUOTA - used) / (COST.search + COST.videos)),
           week: sum(since(7)), month: sum(since(30)), days: days.slice(0, 30) };
}
