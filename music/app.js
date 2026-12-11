// The music player page: library list, adding songs, playlists, playback.
// Two sources: the browser's own storage (default), or this PC's music folder when the page
// is served by the desktop app's local server (it answers "api/info").
import { songs as songStore, covers, audio as audioStore, settings, space, protect } from "./db.js";
import { readTags, fromFileName } from "./tags.js";
import { SORTS, view, nextId, previousId, clock, size, songKey, languageCounts, applyDesktopData, m3u, playlists } from "./library.js";
import { classify, buildProfile, colorFor } from "./language.js";
import { SEARCH_KINDS, COUNTRIES, catalogueUrl, topUrl, catalogueSongs, topSongs, stateLabel, isActive, getJson } from "./find.js";

const AUDIO_EXT = /\.(mp3|m4a|aac|flac|ogg|oga|opus|wav)$/i;
const ROW = 76;                 // px, matches --row in app.css
const OVERSCAN = 6;             // rows drawn above and below the visible part
const THUMB = 200;              // px, cover thumbnails kept in the library
const SAVE_POSITION_MS = 5000;
const COVER_CACHE = 400;

const $ = (id) => document.getElementById(id);
const player = $("audio");
const ICON = {
  play: "M8 5v14l11-7z", pause: "M6 5h4v14H6zm8 0h4v14h-4z", next: "M6 6l8.5 6L6 18zM16 6h2v12h-2z", prev: "M18 6l-8.5 6L18 18zM6 6h2v12H6z",
  shuffle: "M10.6 9.2L5.4 4 4 5.4l5.2 5.2zM14.5 4l2 2L4 18.6 5.4 20 18 7.5l2 2V4zm.3 9.4l-1.4 1.4 3.1 3.1-2 2.1H20v-5.5l-2 2z",
  repeat: "M7 7h10v3l4-4-4-4v3H5v6h2zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2z",
  repeatOne: "M7 7h10v3l4-4-4-4v3H5v6h2zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2zm-4-2V9h-1l-2 1v1h1.5v4z",
  heart: "M12 21l-1.5-1.3C5.4 15.4 2 12.3 2 8.5 2 5.4 4.4 3 7.5 3c1.7 0 3.4.8 4.5 2.1C13.1 3.8 14.8 3 16.5 3 19.6 3 22 5.4 22 8.5c0 3.8-3.4 6.9-8.5 11.2z",
  heartOff: "M16.5 3c-1.7 0-3.4.8-4.5 2.1C10.9 3.8 9.2 3 7.5 3 4.4 3 2 5.4 2 8.5c0 3.8 3.4 6.9 8.5 11.2L12 21l1.5-1.3C18.6 15.4 22 12.3 22 8.5 22 5.4 19.6 3 16.5 3zm-4.4 15.6l-.1.1-.1-.1C7.1 14.2 4 11.4 4 8.5 4 6.5 5.5 5 7.5 5c1.5 0 3 1 3.6 2.4h1.9C13.5 6 15 5 16.5 5c2 0 3.5 1.5 3.5 3.5 0 2.9-3.1 5.7-7.9 10.1z",
  more: "M12 8a2 2 0 100-4 2 2 0 000 4zm0 2a2 2 0 100 4 2 2 0 000-4zm0 6a2 2 0 100 4 2 2 0 000-4z",
  lists: "M3 6h12v2H3zm0 5h12v2H3zm0 5h8v2H3zm14-5v8.2A3 3 0 1018 22a3 3 0 002-2.8V13h3v-2z",
  find: "M11 4a7 7 0 015.6 11.2l4.1 4.1-1.4 1.4-4.1-4.1A7 7 0 1111 4zm0 2a5 5 0 100 10 5 5 0 000-10zm-1 2h2v2h2v2h-2v2h-2v-2H8v-2h2z",
};
const svg = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[name]}"/></svg>`;

const state = {
  all: [], shown: [], byId: new Map(),
  query: "", sort: "added", favOnly: false, language: "",
  artist: "",               // showing one artist
  playlistId: "",           // showing one playlist
  lists: [],                // playlists {id, name, ids}
  shuffle: false, repeat: "off", nameOrder: "title-artist",
  current: null, order: [], upNext: [], played: new Set(),
  url: null,                // object URL of the playing song (browser storage only)
  menuFor: null,
};
const coverUrls = new Map();

// ---------- library sources ----------
const local = {
  name: "browser",
  list: () => songStore.all(),
  async audioUrl(song) {
    const blob = await audioStore.get(song.id);
    return blob ? { url: URL.createObjectURL(blob), owned: true } : null;
  },
  async coverUrl(song) {
    if (!song.hasCover) return null;
    if (coverUrls.has(song.id)) return coverUrls.get(song.id);
    const blob = await covers.get(song.id);
    if (!blob) return null;
    if (coverUrls.size >= COVER_CACHE) { const [old, url] = coverUrls.entries().next().value; URL.revokeObjectURL(url); coverUrls.delete(old); }
    const url = URL.createObjectURL(blob);
    coverUrls.set(song.id, url);
    return url;
  },
  async change(song, change) {
    if ("fav" in change) song.fav = change.fav;
    if (change.played) { song.plays = (song.plays || 0) + 1; song.lastPlayed = Date.now(); }
    if ("lang" in change) { if (change.lang) song.lang = change.lang; else delete song.lang; }
    await songStore.put(song);
  },
  async remove(song) { await Promise.all([audioStore.remove(song.id), covers.remove(song.id), songStore.remove(song.id)]); },
};
const desktop = {
  name: "desktop", folder: "",
  async list() {
    const r = await fetch("api/songs", { cache: "no-store" });
    if (!r.ok) throw new Error("the PC answered " + r.status);
    return r.json();
  },
  async audioUrl(song) { return { url: "api/audio/" + encodeURIComponent(song.id), owned: false }; },
  async coverUrl(song) { return song.noCover ? null : "api/cover/" + encodeURIComponent(song.id); },
  async change(song, change) {
    const r = await fetch("api/song/" + encodeURIComponent(song.id), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change) });
    if (!r.ok) throw new Error("not saved");
    Object.assign(song, await r.json());
  },
  async remove() { throw new Error("Songs on the PC are removed with the desktop app."); },
};
let source = local;
// Keys in the settings store; the PC's library keeps its own playlists and last position.
const KEY = { lists: "playlists", last: "last" };
async function findDesktop() {
  if (location.protocol === "file:") return null;
  try {
    const r = await fetch("api/info", { cache: "no-store" });
    if (!r.ok) return null;
    const info = await r.json();
    return info && info.mode === "desktop" ? info : null;
  } catch (e) { return null; }
}

// ---------- small helpers ----------
let toastTimer = 0;
function toast(text) {
  $("toast").textContent = text; $("toast").classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $("toast").classList.remove("show"), 3000);
}
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
const initials = (song) => (song.artist || song.title || "?").trim().slice(0, 2).toUpperCase();
const currentList = () => state.lists.find((p) => p.id === state.playlistId) || null;
function download(name, text, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function change(song, ch) {
  try { await source.change(song, ch); return true; } catch (e) { toast("Could not save: " + e.message); return false; }
}

// ---------- languages ----------
function assignLanguages() {
  if (source === local) {           // the PC works languages out itself (it also has the CSV's language column)
    const profile = buildProfile(state.all.map((s) => ({ artist: s.artist, title: s.title, given: s.lang })));
    for (const s of state.all) { const r = classify(s.artist, s.title, s.lang, profile); s.langs = r.languages; s.langSource = r.source; }
  }
  const sel = $("langFilter"), counts = languageCounts(state.all);
  sel.replaceChildren(new Option("All languages", ""));
  for (const [lang, n] of counts) sel.add(new Option(`${lang === "?" ? "Unknown" : lang} (${n})`, lang));
  if (![...sel.options].some((o) => o.value === state.language)) state.language = "";
  sel.value = state.language;
  sel.classList.toggle("hide", counts.length < 2);
}

// ---------- library list (only the visible rows exist) ----------
const scroller = $("scroller"), rowsBox = $("rows");
let drawPending = false;
function refresh(recount = true) {
  if (recount) assignLanguages();
  const pl = currentList();
  if (state.playlistId && !pl) state.playlistId = "";
  state.shown = view(state.all, { query: state.query, sort: state.sort, favOnly: state.favOnly, language: state.language,
                                  artist: state.artist, playlist: pl ? pl.ids : null });
  rowsBox.style.height = state.shown.length * ROW + "px";
  $("empty").classList.toggle("hide", state.all.length > 0);
  rowsBox.classList.toggle("hide", state.all.length === 0);
  showBanner(pl);
  draw(true);
  updateCount();
}
function showBanner(pl) {
  const on = !!(state.artist || pl);
  $("banner").classList.toggle("hide", !on);
  if (!on) return;
  $("bTitle").textContent = pl ? "Playlist: " + pl.name : state.artist;
  const n = state.shown.length;
  $("bInfo").textContent = `${n} song${n === 1 ? "" : "s"}` + (pl ? "" : " in your library");
  $("bMore").classList.toggle("hide", !pl);
  $("bPlay").disabled = $("bShuffle").disabled = !n;
}
function draw(force) {
  drawPending = false;
  const first = Math.max(0, Math.floor(scroller.scrollTop / ROW) - OVERSCAN);
  const last = Math.min(state.shown.length, Math.ceil((scroller.scrollTop + scroller.clientHeight) / ROW) + OVERSCAN);
  const key = first + ":" + last;
  if (!force && rowsBox.dataset.range === key) return;
  rowsBox.dataset.range = key;
  const frag = document.createDocumentFragment();
  for (let i = first; i < last; i++) frag.appendChild(rowFor(state.shown[i], i));
  rowsBox.replaceChildren(frag);
}
function rowFor(song, i) {
  const row = document.createElement("div");
  row.className = "row" + (song.id === state.current ? " playing" : "");
  row.style.top = i * ROW + "px";
  row.dataset.id = song.id;
  const cover = document.createElement("div");
  cover.className = "cover"; cover.textContent = initials(song);
  source.coverUrl(song).then((url) => {
    if (!url || !cover.isConnected) return;
    const img = new Image(); img.alt = "";
    img.onload = () => { if (cover.isConnected) cover.replaceChildren(img); };
    img.onerror = () => { song.noCover = true; };
    img.src = url;
  });
  const text = document.createElement("div"); text.className = "text";
  const title = document.createElement("div"); title.className = "title"; title.textContent = song.title;
  const artist = document.createElement("div"); artist.className = "artist";
  if (song.artist) { const by = document.createElement("span"); by.className = "by"; by.dataset.act = "artist"; by.textContent = song.artist; artist.append(by); }
  else artist.append("Unknown artist");
  if (song.album) artist.append(" · " + song.album);
  text.append(title, artist);
  const chips = (song.langs || []).slice(0, 2).map((lang, n) => {
    const chip = document.createElement("span"); chip.className = "chip" + (n ? " second" : ""); chip.textContent = lang; chip.style.color = colorFor(lang);
    return chip;
  });
  const dur = document.createElement("div"); dur.className = "dur"; dur.textContent = song.duration ? clock(song.duration) : "";
  const fav = document.createElement("button");
  fav.className = "icon fav"; fav.dataset.act = "fav"; fav.setAttribute("aria-pressed", String(!!song.fav));
  fav.setAttribute("aria-label", song.fav ? "Remove from favourites" : "Add to favourites"); fav.innerHTML = svg(song.fav ? "heart" : "heartOff");
  const more = document.createElement("button");
  more.className = "icon"; more.dataset.act = "more"; more.setAttribute("aria-label", "More for " + song.title); more.innerHTML = svg("more");
  row.append(cover, text, ...chips, dur, fav, more);
  return row;
}
scroller.addEventListener("scroll", () => { if (!drawPending) { drawPending = true; requestAnimationFrame(() => draw(false)); } }, { passive: true });
window.addEventListener("resize", () => draw(true));
rowsBox.addEventListener("click", (e) => {
  const row = e.target.closest(".row"); if (!row) return;
  const song = state.byId.get(row.dataset.id); if (!song) return;
  const act = e.target.closest("[data-act]")?.dataset.act;
  if (act === "fav") toggleFav(song);
  else if (act === "more") openSongMenu(song);
  else if (act === "artist") showArtist(song.artist);
  else startFrom(song.id);
});
async function updateCount() {
  const n = state.all.length, shown = state.shown.length;
  const part = n === shown ? `${n} song${n === 1 ? "" : "s"}` : `${shown} of ${n} songs`;
  if (source === desktop) { $("count").textContent = part + " · on this PC"; return; }
  const { used, quota } = await space();
  $("count").textContent = part + (used ? ` · ${size(used)} used` + (quota ? ` of ${size(quota)}` : "") : "");
}

// ---------- artist and playlist views ----------
function showArtist(artist) {
  state.artist = artist; state.playlistId = ""; scroller.scrollTop = 0; refresh(false);
}
function showPlaylist(id) {
  state.playlistId = id; state.artist = ""; scroller.scrollTop = 0; refresh(false);
}
$("bClose").onclick = () => { state.artist = ""; state.playlistId = ""; scroller.scrollTop = 0; refresh(false); };
$("bPlay").onclick = () => { if (state.shown.length) { if (state.shuffle) toggleShuffle(); startFrom(state.shown[0].id); } };
$("bShuffle").onclick = () => {
  if (!state.shown.length) return;
  if (!state.shuffle) toggleShuffle();
  startFrom(state.shown[Math.floor(Math.random() * state.shown.length)].id);
};
$("bMore").onclick = () => { const pl = currentList(); if (pl) openPlaylistMenu(pl); };

// ---------- playlists ----------
async function saveLists(list) { state.lists = list; await settings.set(KEY.lists, list); }
function renderLists() {
  const box = $("plList"); box.replaceChildren();
  if (!state.lists.length) { const p = document.createElement("p"); p.className = "dim"; p.textContent = "No playlists yet. Name one below."; box.append(p); }
  for (const pl of state.lists) {
    const row = document.createElement("div"); row.className = "plRow";
    const open = document.createElement("button"); open.textContent = `${pl.name}  ·  ${pl.ids.length}`;
    open.onclick = () => { $("listsDialog").close(); showPlaylist(pl.id); };
    const more = document.createElement("button"); more.className = "icon"; more.innerHTML = svg("more"); more.setAttribute("aria-label", "More for " + pl.name);
    more.onclick = () => { $("listsDialog").close(); openPlaylistMenu(pl); };
    row.append(open, more); box.append(row);
  }
}
$("lists").onclick = () => { renderLists(); $("plName").value = ""; $("listsDialog").showModal(); };
$("plClose").onclick = () => $("listsDialog").close();
$("plCreate").onclick = async () => {
  const name = $("plName").value.trim(); if (!name) { $("plName").focus(); return; }
  await saveLists(playlists.create(state.lists, newId(), name)); $("plName").value = ""; renderLists();
};
function openPlaylistMenu(pl) {
  state.menuList = pl.id;
  $("pdTitle").textContent = pl.name; $("pdName").value = pl.name;
  $("plDialog").showModal();
}
$("pdClose").onclick = () => $("plDialog").close();
$("pdRename").onclick = async () => { await saveLists(playlists.rename(state.lists, state.menuList, $("pdName").value)); $("pdTitle").textContent = $("pdName").value.trim() || $("pdTitle").textContent; refresh(false); };
$("pdDelete").onclick = async () => {
  const pl = state.lists.find((p) => p.id === state.menuList); $("plDialog").close();
  if (!pl || !confirm(`Delete the playlist "${pl.name}"? Its songs stay in the library.`)) return;
  await saveLists(playlists.remove(state.lists, pl.id));
  if (state.playlistId === pl.id) state.playlistId = "";
  refresh(false); toast("Playlist deleted");
};
$("pdExport").onclick = () => {
  const pl = state.lists.find((p) => p.id === state.menuList); if (!pl) return;
  const songs = pl.ids.map((id) => state.byId.get(id)).filter(Boolean);
  download(pl.name.replace(/[\\/:*?"<>|]+/g, " ").trim() + ".m3u8", m3u(songs), "audio/x-mpegurl");
  toast("Saved. Put the file in the music folder next to the songs to use it in other players.");
};
function openAddTo(ids) {
  state.addIds = ids;
  $("atInfo").textContent = ids.length === 1 ? (state.byId.get(ids[0])?.title || "") : `${ids.length} songs`;
  const box = $("atList"); box.replaceChildren();
  for (const pl of state.lists) {
    const b = document.createElement("button"); b.className = "big"; b.textContent = `${pl.name}  ·  ${pl.ids.length}`;
    b.onclick = async () => { await saveLists(playlists.add(state.lists, pl.id, state.addIds)); $("addToDialog").close(); toast("Added to " + pl.name); refresh(false); };
    box.append(b);
  }
  $("atName").value = "";
  $("addToDialog").showModal();
}
$("atClose").onclick = () => $("addToDialog").close();
$("atCreate").onclick = async () => {
  const name = $("atName").value.trim(); if (!name) { $("atName").focus(); return; }
  const id = newId();
  await saveLists(playlists.add(playlists.create(state.lists, id, name), id, state.addIds));
  $("addToDialog").close(); toast("Added to " + name); refresh(false);
};

// ---------- favourites and the song menu ----------
async function toggleFav(song) {
  if (!(await change(song, { fav: !song.fav }))) return;
  if (state.favOnly) refresh(false); else draw(true);
}
function openSongMenu(song) {
  state.menuFor = song.id;
  $("sdTitle").textContent = song.title;
  $("sdInfo").textContent = [song.artist, song.album, song.year, song.genre, (song.langs || []).join(" / "), song.duration ? clock(song.duration) : "",
                             size(song.size), song.plays ? `played ${song.plays}×` : ""].filter(Boolean).join(" · ");
  $("sdArtist").classList.toggle("hide", !song.artist || state.artist === song.artist);
  $("sdTake").classList.toggle("hide", !currentList());
  $("sdRemove").classList.toggle("hide", source !== local);
  $("songDialog").showModal();
}
$("sdClose").onclick = () => $("songDialog").close();
$("sdNext").onclick = () => {
  const id = state.menuFor; $("songDialog").close();
  if (!state.current) { startFrom(id); return; }
  state.upNext.push(id); toast("Plays next");
};
$("sdAddTo").onclick = () => { const id = state.menuFor; $("songDialog").close(); openAddTo([id]); };
$("sdArtist").onclick = () => { const s = state.byId.get(state.menuFor); $("songDialog").close(); if (s) showArtist(s.artist); };
$("sdTake").onclick = async () => {
  const pl = currentList(); $("songDialog").close(); if (!pl) return;
  await saveLists(playlists.take(state.lists, pl.id, state.menuFor)); refresh(false); toast("Removed from " + pl.name);
};

// ---------- language set by hand ----------
const LANG_SOURCE = { given: "set by you", manual: "set by you", csv: "from the CSV", script: "from the writing", "artist map": "known artist",
                      words: "from words in the title", "artist profile": "from this artist's other songs", "": "not known" };
$("sdLang").onclick = () => {
  const song = state.byId.get(state.menuFor); $("songDialog").close();
  if (!song) return;
  $("ldInfo").textContent = `${song.title}: ${(song.langs || []).join(" / ") || "unknown"} (${LANG_SOURCE[song.langSource] || ""})`;
  const box = $("ldChoices"); box.replaceChildren();
  for (const [lang] of languageCounts(state.all)) {
    if (lang === "?") continue;
    const b = document.createElement("button"); b.textContent = lang; b.style.color = colorFor(lang); b.onclick = () => setLanguage(song, lang);
    box.appendChild(b);
  }
  $("ldOther").value = "";
  $("langDialog").showModal();
};
async function setLanguage(song, lang) {
  $("langDialog").close();
  if (!(await change(song, { lang }))) return;
  if (source === desktop) await reload(); else refresh();       // other songs by the artist follow the correction
  toast(lang ? `${song.title}: ${lang}` : "Language worked out automatically");
}
$("ldSet").onclick = () => { const v = $("ldOther").value.trim(); if (v) setLanguage(state.byId.get(state.menuFor), v[0].toUpperCase() + v.slice(1)); };
$("ldAuto").onclick = () => setLanguage(state.byId.get(state.menuFor), "");
$("ldClose").onclick = () => $("langDialog").close();

$("sdRemove").onclick = async () => {
  const id = state.menuFor, song = state.byId.get(id); $("songDialog").close();
  if (!song) return;
  if (state.current === id) stop();
  try { await source.remove(song); } catch (e) { toast(e.message); return; }
  state.all = state.all.filter((s) => s.id !== id); state.byId.delete(id);
  state.order = state.order.filter((x) => x !== id); state.upNext = state.upNext.filter((x) => x !== id);
  await saveLists(playlists.prune(state.lists, new Set(state.byId.keys())));
  refresh(); toast("Removed: " + song.title);
};

// ---------- playback ----------
function startFrom(id) {
  state.order = state.shown.map((s) => s.id);
  if (!state.order.includes(id)) state.order.unshift(id);
  state.played.clear();
  playSong(id);
}
async function playSong(id, position = 0, autoplay = true) {
  const song = state.byId.get(id); if (!song) return;
  const got = await source.audioUrl(song);
  if (!got) { toast("This song's file is missing. Add it again."); return; }
  if (state.url) URL.revokeObjectURL(state.url);
  state.url = got.owned ? got.url : null;
  state.current = id; state.played.add(id);
  player.src = got.url;
  if (position > 0) {
    const jump = () => { player.currentTime = position; };
    if (player.readyState >= 1) jump(); else player.addEventListener("loadedmetadata", jump, { once: true });
  }
  showNowPlaying(song);
  draw(true);
  settings.set(KEY.last, { id, position });
  if (autoplay) {
    try { await player.play(); change(song, { played: true }); }
    catch (e) { toast("Tap play to start"); }
  }
}
function stop() {
  player.pause(); player.removeAttribute("src"); player.load();
  state.current = null; $("player").classList.add("idle");
  $("npTitle").textContent = "Nothing playing"; $("npArtist").textContent = ""; $("npCover").hidden = true;
  setPlayIcon(); draw(true);
}
function goNext(manual) {
  if (!state.current) return;
  let id = state.upNext.shift();
  if (!id) id = nextId(state.order, state.current, { shuffle: state.shuffle, repeat: state.repeat, manual, played: state.played });
  if (id) playSong(id); else { player.pause(); player.currentTime = 0; }
}
function goPrevious() {
  if (!state.current) return;
  if (player.currentTime > 4) { player.currentTime = 0; return; }
  const id = previousId(state.order, state.current);
  if (id) playSong(id);
}
function togglePlay() {
  if (!state.current) { if (state.shown.length) startFrom(state.shown[0].id); return; }
  if (player.paused) player.play().catch(() => toast("Could not play this song")); else player.pause();
}
async function showNowPlaying(song) {
  $("player").classList.remove("idle");
  $("npTitle").textContent = song.title; $("npArtist").textContent = song.artist || "Unknown artist";
  const url = await source.coverUrl(song);
  $("npCover").hidden = true;
  if (url) { $("npCover").onload = () => { $("npCover").hidden = false; }; $("npCover").onerror = () => { $("npCover").hidden = true; }; $("npCover").src = url; }
  if ("mediaSession" in navigator && window.MediaMetadata) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: song.title, artist: song.artist, album: song.album,
      artwork: url ? [{ src: new URL(url, location.href).href, sizes: `${THUMB}x${THUMB}`, type: "image/jpeg" }] : [] });
  }
  document.title = song.title + (song.artist ? " · " + song.artist : "");
}
function setPlayIcon() {
  const playing = !!state.current && !player.paused;
  $("play").innerHTML = svg(playing ? "pause" : "play"); $("play").setAttribute("aria-label", playing ? "Pause" : "Play");
}
function setModeIcons() {
  $("shuffle").innerHTML = svg("shuffle"); $("shuffle").setAttribute("aria-pressed", String(state.shuffle));
  $("repeat").innerHTML = svg(state.repeat === "one" ? "repeatOne" : "repeat"); $("repeat").setAttribute("aria-pressed", String(state.repeat !== "off"));
  $("repeat").title = { off: "Repeat is off", all: "Repeating all", one: "Repeating this song" }[state.repeat];
  $("favOnly").innerHTML = svg(state.favOnly ? "heart" : "heartOff"); $("favOnly").setAttribute("aria-pressed", String(state.favOnly));
}
function toggleShuffle() {
  state.shuffle = !state.shuffle; state.played = new Set(state.current ? [state.current] : []);
  settings.set("shuffle", state.shuffle); setModeIcons();
}
let seeking = false, lastSaved = 0;
player.addEventListener("timeupdate", () => {
  const d = player.duration || 0, t = player.currentTime || 0;
  if (!seeking) $("seek").value = d ? Math.round((t / d) * 1000) : 0;
  $("npTime").textContent = clock(t) + " / " + clock(d);
  if (Date.now() - lastSaved > SAVE_POSITION_MS && state.current) { lastSaved = Date.now(); settings.set(KEY.last, { id: state.current, position: t }); }
});
player.addEventListener("play", setPlayIcon);
player.addEventListener("pause", setPlayIcon);
player.addEventListener("ended", () => goNext(false));
player.addEventListener("error", () => { if (state.current && player.getAttribute("src")) { toast("This song cannot be played here"); goNext(false); } });
$("seek").addEventListener("input", () => { seeking = true; });
$("seek").addEventListener("change", () => { if (player.duration) player.currentTime = ($("seek").value / 1000) * player.duration; seeking = false; });
$("play").onclick = togglePlay;
$("next").onclick = () => goNext(true);
$("prev").onclick = goPrevious;
$("shuffle").onclick = () => { toggleShuffle(); toast(state.shuffle ? "Shuffle on" : "Shuffle off"); };
$("repeat").onclick = () => { state.repeat = { off: "all", all: "one", one: "off" }[state.repeat]; settings.set("repeat", state.repeat); setModeIcons(); toast($("repeat").title); };
if ("mediaSession" in navigator) {
  const set = (action, fn) => { try { navigator.mediaSession.setActionHandler(action, fn); } catch (e) { /* not supported here */ } };
  set("play", () => player.play()); set("pause", () => player.pause());
  set("nexttrack", () => goNext(true)); set("previoustrack", goPrevious);
  set("seekto", (d) => { if (d.seekTime !== undefined) player.currentTime = d.seekTime; });
}
document.addEventListener("keydown", (e) => {
  if (e.target.matches("input, select, textarea") || document.querySelector("dialog[open]")) return;
  if (e.key === " ") { e.preventDefault(); togglePlay(); }
  else if (e.key === "ArrowRight") player.currentTime += 10;
  else if (e.key === "ArrowLeft") player.currentTime -= 10;
  else if (e.key === "n" || e.key === "N") goNext(true);
  else if (e.key === "p" || e.key === "P") goPrevious();
  else if (e.key === "/") { e.preventDefault(); $("search").focus(); }
  else if (e.key === "Escape" && (state.artist || state.playlistId)) $("bClose").click();
});

// ---------- adding songs (browser storage) ----------
function durationOf(blob) {
  return new Promise((resolve) => {
    const a = new Audio(), url = URL.createObjectURL(blob);
    const done = (v) => { URL.revokeObjectURL(url); a.removeAttribute("src"); resolve(v); };
    const timer = setTimeout(() => done(0), 4000);
    a.preload = "metadata";
    a.onloadedmetadata = () => { clearTimeout(timer); done(isFinite(a.duration) ? a.duration : 0); };
    a.onerror = () => { clearTimeout(timer); done(0); };
    a.src = url;
  });
}
async function thumbnail(picture) {
  const blob = new Blob([picture.data], { type: picture.mime });
  try {
    const bmp = await createImageBitmap(blob);
    const scale = Math.min(1, THUMB / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas"); c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((r) => c.toBlob((b) => r(b || blob), "image/jpeg", 0.82));
  } catch (e) { return blob.size < 400000 ? blob : null; }
}
let adding = false;
async function addFiles(fileList) {
  if (source !== local) { toast("Add songs on the PC with the desktop app"); return; }
  if (adding) { toast("Still adding the previous songs"); return; }
  const files = Array.from(fileList).filter((f) => AUDIO_EXT.test(f.name));
  if (!files.length) { $("addStatus").textContent = "No songs in what you chose."; return; }
  adding = true;
  protect();
  const have = new Set(state.all.map((s) => songKey(s.artist, s.title)));
  const bar = $("addProgress"); bar.hidden = false; bar.max = files.length; bar.value = 0;
  let added = 0, skipped = 0, failed = 0;
  for (const file of files) {
    $("addStatus").textContent = `Adding ${bar.value + 1} of ${files.length}: ${file.name}`;
    try {
      const tags = await readTags(file);
      const guess = fromFileName(file.name, state.nameOrder);
      const title = tags.title || guess.title, artist = tags.artist || (tags.title ? "" : guess.artist);
      const key = songKey(artist, title);
      if (have.has(key)) { skipped++; }
      else {
        const id = newId();
        await audioStore.put(id, file);
        const thumb = tags.picture ? await thumbnail(tags.picture) : null;
        if (thumb) await covers.put(id, thumb);
        const song = { id, title, artist, album: tags.album, year: tags.year, genre: tags.genre, duration: await durationOf(file),
                       size: file.size, ext: file.name.split(".").pop().toLowerCase(), file: file.name, added: Date.now() + added,
                       fav: false, plays: 0, lastPlayed: 0, hasCover: !!thumb };
        await songStore.put(song);
        state.all.push(song); state.byId.set(id, song); have.add(key); added++;
      }
    } catch (e) {
      failed++;
      if (e && e.name === "QuotaExceededError") { $("addStatus").textContent = "This browser's storage is full."; break; }
    }
    bar.value++;
    if (added && bar.value % 10 === 0) refresh();
  }
  adding = false; bar.hidden = true;
  const parts = [`${added} added`]; if (skipped) parts.push(`${skipped} already here`); if (failed) parts.push(`${failed} could not be added`);
  $("addStatus").textContent = parts.join(" · ");
  refresh();
  if ($("addDialog").open && added && !failed) { $("addDialog").close(); toast(parts.join(" · ")); }
}
const openAdd = () => { $("addStatus").textContent = ""; $("addDialog").showModal(); };
$("add").onclick = openAdd; $("addEmpty").onclick = openAdd;
$("addClose").onclick = () => $("addDialog").close();
$("pickFiles").onclick = () => $("inFiles").click();
$("pickFolder").onclick = () => $("inFolder").click();
$("inFiles").onchange = (e) => { addFiles(e.target.files); e.target.value = ""; };
$("inFolder").onchange = (e) => { addFiles(e.target.files); e.target.value = ""; };
$("nameOrder").onchange = (e) => { state.nameOrder = e.target.value; settings.set("nameOrder", state.nameOrder); };
$("rescan").onclick = async () => { $("addStatus").textContent = "Looking…"; const before = state.all.length; await reload(); $("addStatus").textContent = `${state.all.length} songs (${state.all.length - before >= 0 ? "+" : ""}${state.all.length - before}).`; };

// ---------- favourites, play counts and languages from the desktop app's files ----------
$("pickDesk").onclick = () => $("inDesk").click();
$("inDesk").onchange = async (e) => {
  const total = { favs: 0, plays: 0, langs: 0 }; let read = 0;
  for (const file of e.target.files) {
    try {
      const r = applyDesktopData(state.all, JSON.parse(await file.text()));
      for (const s of r.changed) await songStore.put(s);
      total.favs += r.favs; total.plays += r.plays; total.langs += r.langs; read++;
    } catch (err) { /* not a file we understand: skip it */ }
  }
  e.target.value = "";
  $("addStatus").textContent = read ? `Brought over ${total.favs} favourite(s), ${total.plays} play count(s), ${total.langs} language(s).`
                                    : "Those files could not be read.";
  refresh();
};
let dragDepth = 0;
window.addEventListener("dragenter", (e) => { if (source === local && e.dataTransfer?.types.includes("Files")) { dragDepth++; document.body.classList.add("dropping"); } });
window.addEventListener("dragleave", () => { if (--dragDepth <= 0) { dragDepth = 0; document.body.classList.remove("dropping"); } });
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => {
  e.preventDefault(); dragDepth = 0; document.body.classList.remove("dropping");
  if (e.dataTransfer?.files.length && source === local) { if (!$("addDialog").open) openAdd(); addFiles(e.dataTransfer.files); }
});

// ---------- find music: catalogue search, top songs, requests ----------
// On the PC the requests go to the desktop app, which downloads them at once. Elsewhere they wait on this device.
const find = { tab: "results", results: [], top: [], requests: [], country: "us", timer: 0, preview: new Audio(), previewing: "", canCollect: false };
const requestsApi = {
  async list() {
    if (source === desktop) { const r = await fetch("api/requests", { cache: "no-store" }); return r.ok ? r.json() : []; }
    return settings.get("requests", []);
  },
  async add(song) {
    if (source === desktop) {
      const r = await fetch("api/requests", { method: "POST", headers: { "Content-Type": "application/json" },
                                              body: JSON.stringify({ artist: song.artist, title: song.title, album: song.album, again: !!song.again }) });
      if (!r.ok) throw new Error("the PC answered " + r.status);
      return;
    }
    const list = await settings.get("requests", []);
    if (!list.some((x) => songKey(x.artist, x.title) === songKey(song.artist, song.title))) {
      list.push({ id: newId(), artist: song.artist, title: song.title, album: song.album || "", state: "waiting", added: new Date().toISOString() });
      await settings.set("requests", list);
    }
  },
  async act(id, action) {
    if (source === desktop) { await fetch("api/requests/" + encodeURIComponent(id), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) }); return; }
    if (action === "remove") await settings.set("requests", (await settings.get("requests", [])).filter((x) => x.id !== id));
  },
};
async function catalogue(kind) {
  if (source === desktop) {
    const url = kind === "top" ? "api/top?country=" + find.country
      : "api/find?q=" + encodeURIComponent($("fQuery").value) + "&kind=" + $("fKind").value + "&country=" + find.country;
    const r = await fetch(url, { cache: "no-store" }), data = await r.json();
    if (!r.ok) throw new Error(data.error || "no answer");
    return data;
  }
  if (kind === "top") return topSongs(await getJson(topUrl(find.country), { jsonp: false }));
  return catalogueSongs(await getJson(catalogueUrl($("fQuery").value, $("fKind").value, find.country)));
}
function requestFor(song) { const k = songKey(song.artist, song.title); return find.requests.find((r) => songKey(r.artist, r.title) === k); }
function inLibrary(song) { const k = songKey(song.artist, song.title); return state.all.some((s) => songKey(s.artist, s.title) === k); }
function stopPreview() { find.preview.pause(); find.previewing = ""; }
function findRow(song) {
  const row = document.createElement("div"); row.className = "frow";
  const img = song.art ? new Image() : document.createElement("div");
  if (song.art) { img.loading = "lazy"; img.alt = ""; img.src = song.art; img.onerror = () => { img.style.visibility = "hidden"; }; } else img.className = "ph";
  const text = document.createElement("div"); text.className = "text";
  const title = document.createElement("div"); title.className = "title"; title.textContent = song.title;
  const sub = document.createElement("div"); sub.className = "artist"; sub.textContent = [song.artist, song.album, song.year].filter(Boolean).join(" · ");
  const st = document.createElement("div"); st.className = "state";
  text.append(title, sub, st);
  row.append(img, text);
  if (song.preview) {
    const b = document.createElement("button"); b.className = "icon"; b.setAttribute("aria-label", "Listen to a sample of " + song.title);
    const playing = find.previewing === song.preview;
    b.innerHTML = svg(playing ? "pause" : "play");
    b.onclick = () => {
      if (find.previewing === song.preview) { stopPreview(); renderFind(); return; }
      player.pause(); find.previewing = song.preview; find.preview.src = song.preview;
      find.preview.play().catch(() => { toast("The sample cannot be played here"); stopPreview(); renderFind(); });
      renderFind();
    };
    row.append(b);
  }
  const req = requestFor(song), have = inLibrary(song);
  const get = document.createElement("button");
  if (req && isActive(req)) { st.textContent = stateLabel(req); get.textContent = "Requested"; get.disabled = true; }
  else if (have || (req && (req.state === "done" || req.state === "have"))) { st.textContent = "In your library"; st.classList.add("ok"); get.textContent = "Get again"; get.onclick = () => ask({ ...song, again: true }); }
  else { if (req && req.state === "failed") { st.textContent = stateLabel(req); st.classList.add("bad"); } get.textContent = "Get"; get.className = "primary"; get.onclick = () => ask(song); }
  row.append(get);
  return row;
}
function requestRow(r) {
  const row = document.createElement("div"); row.className = "frow";
  const text = document.createElement("div"); text.className = "text";
  const title = document.createElement("div"); title.className = "title"; title.textContent = r.title;
  const sub = document.createElement("div"); sub.className = "artist"; sub.textContent = r.artist || "";
  const st = document.createElement("div"); st.className = "state" + (r.state === "done" ? " ok" : r.state === "failed" ? " bad" : ""); st.textContent = stateLabel(r);
  text.append(title, sub, st);
  if (r.state === "downloading" && typeof r.pct === "number") { const p = document.createElement("progress"); p.max = 100; p.value = r.pct; text.append(p); }
  row.append(text);
  const button = (label, action) => { const b = document.createElement("button"); b.textContent = label; b.onclick = async () => { await requestsApi.act(r.id, action); await pollRequests(); }; row.append(b); };
  if (r.state === "failed") button("Try again", "retry");
  if (r.state === "have") button("Get anyway", "retry");
  if (!["searching", "downloading", "tagging"].includes(r.state)) button("Remove", "remove");
  return row;
}
function renderFind() {
  for (const [id, tab] of [["fTabResults", "results"], ["fTabTop", "top"], ["fTabReq", "requests"]]) $(id).setAttribute("aria-pressed", String(find.tab === tab));
  $("fCountry").classList.toggle("hide", find.tab === "requests");
  const active = find.requests.filter(isActive).length;
  $("fReqN").textContent = find.requests.length ? `(${active || find.requests.length})` : "";
  $("findBadge").textContent = active || ""; $("findBadge").classList.toggle("hide", !active);
  const box = $("fList"); const keep = box.scrollTop;
  if (find.tab === "requests") {
    box.replaceChildren(...[...find.requests].reverse().map(requestRow));
    $("fStatus").textContent = find.requests.length
      ? (find.canCollect ? "" : "These wait on this device. They are sent to your PC once the shared music folder is connected.")
      : "Nothing requested yet. Tap Get on a song.";
  } else {
    const list = find.tab === "top" ? find.top : find.results;
    box.replaceChildren(...list.map(findRow));
  }
  box.scrollTop = keep;
}
async function ask(song) {
  try { await requestsApi.add(song); toast(find.canCollect ? "Requested: " + song.title : "Saved for your PC: " + song.title); }
  catch (e) { toast("Could not request it: " + e.message); }
  await pollRequests();
}
let lastDone = -1;
async function pollRequests() {
  try { find.requests = await requestsApi.list(); } catch (e) { return; }
  const done = find.requests.filter((r) => r.state === "done").length;
  if (lastDone >= 0 && done > lastDone && source === desktop) reload();       // a download finished: show the new song
  lastDone = done;
  renderFind();
  clearTimeout(find.timer);
  if (source === desktop && ($("findDialog").open || find.requests.some(isActive))) find.timer = setTimeout(pollRequests, 2000);
}
async function runFind(kind) {
  find.tab = kind === "top" ? "top" : "results";
  if (kind !== "top" && !$("fQuery").value.trim()) { $("fStatus").textContent = "Type a song, an artist or an album."; renderFind(); return; }
  $("fStatus").textContent = kind === "top" ? "Loading top songs…" : "Searching…";
  renderFind();
  try {
    const songs = await catalogue(kind);
    if (kind === "top") find.top = songs; else find.results = songs;
    $("fStatus").textContent = songs.length ? `${songs.length} song${songs.length === 1 ? "" : "s"}. ▶ plays a 30-second sample.` : "Nothing found.";
  } catch (e) {
    $("fStatus").textContent = kind === "top" && source !== desktop ? "Top songs could not be loaded here. They work in the PC version."
                                                                    : "Could not reach the music catalogue (" + e.message + ").";
  }
  renderFind();
}
$("find").onclick = () => { $("findDialog").showModal(); pollRequests(); if (find.tab === "top" && !find.top.length) runFind("top"); $("fQuery").focus(); };
$("fClose").onclick = () => $("findDialog").close();
$("findDialog").addEventListener("close", () => { stopPreview(); });
$("fGo").onclick = () => runFind("search");
$("fQuery").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); runFind("search"); } });
$("fKind").onchange = () => { if ($("fQuery").value.trim()) runFind("search"); };
$("fTabResults").onclick = () => { find.tab = "results"; $("fStatus").textContent = ""; renderFind(); };
$("fTabTop").onclick = () => { if (find.top.length) { find.tab = "top"; $("fStatus").textContent = ""; renderFind(); } else runFind("top"); };
$("fTabReq").onclick = () => { find.tab = "requests"; pollRequests(); };
$("fCountry").onchange = () => { find.country = $("fCountry").value; settings.set("country", find.country); find.top = []; if (find.tab === "top") runFind("top"); };
find.preview.addEventListener("ended", () => { stopPreview(); renderFind(); });
player.addEventListener("play", () => { if (find.previewing) { stopPreview(); if ($("findDialog").open) renderFind(); } });

// ---------- search, sort, filter ----------
let searchTimer = 0;
$("search").addEventListener("input", () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { state.query = $("search").value; scroller.scrollTop = 0; refresh(false); }, 120); });
$("sort").onchange = () => { state.sort = $("sort").value; settings.set("sort", state.sort); scroller.scrollTop = 0; refresh(false); };
$("favOnly").onclick = () => { state.favOnly = !state.favOnly; setModeIcons(); scroller.scrollTop = 0; refresh(false); };
$("langFilter").onchange = () => { state.language = $("langFilter").value; scroller.scrollTop = 0; refresh(false); };

// ---------- start ----------
async function reload() {
  try { state.all = await source.list(); }
  catch (e) { toast("Could not read the library: " + e.message); return; }
  state.byId = new Map(state.all.map((s) => [s.id, s]));
  refresh();
}
async function start() {
  const info = await findDesktop();
  if (info) {
    source = desktop; desktop.folder = info.folder || "";
    document.body.classList.add("desktop");
    $("add").textContent = "Library"; $("addEmpty").textContent = "Look for new songs";
    $("deskInfo").classList.remove("hide"); $("localAdd").classList.add("hide"); $("deskFolder").textContent = desktop.folder;
    $("empty").querySelector("p").textContent = info.folderExists === false
      ? "The music folder set in the desktop app does not exist yet: " + desktop.folder
      : "No songs in " + desktop.folder + " yet. Download or import some with the desktop app.";
    $("addEmpty").onclick = () => reload();
    KEY.lists = "playlistsPc"; KEY.last = "lastPc";
    find.canCollect = !!info.collect;
  }
  for (const [k, label] of Object.entries(SEARCH_KINDS)) $("fKind").add(new Option(label, k));
  for (const [k, label] of Object.entries(COUNTRIES)) $("fCountry").add(new Option(label, k));
  const region = (navigator.language || "").split("-")[1]?.toLowerCase();
  find.country = await settings.get("country", COUNTRIES[region] ? region : "us");
  $("fCountry").value = find.country; $("find").insertAdjacentHTML("afterbegin", svg("find"));
  for (const [key, label] of Object.entries(SORTS)) $("sort").add(new Option(label, key));
  $("prev").innerHTML = svg("prev"); $("next").innerHTML = svg("next"); $("lists").innerHTML = svg("lists");
  [state.sort, state.shuffle, state.repeat, state.nameOrder, state.lists] = await Promise.all([
    settings.get("sort", "added"), settings.get("shuffle", false), settings.get("repeat", "off"),
    settings.get("nameOrder", "title-artist"), settings.get(KEY.lists, [])]);
  if (!SORTS[state.sort]) state.sort = "added";
  $("sort").value = state.sort; $("nameOrder").value = state.nameOrder;
  setModeIcons(); setPlayIcon();
  await reload();
  const last = await settings.get(KEY.last, null);
  if (last && state.byId.has(last.id)) { state.order = state.shown.map((s) => s.id); playSong(last.id, last.position || 0, false); }
  pollRequests();
  if ("serviceWorker" in navigator && (location.protocol === "https:" || ["localhost", "127.0.0.1"].includes(location.hostname))) {
    navigator.serviceWorker.register("sw.js").catch(() => { /* offline use is optional */ });
  }
}
start().catch((e) => { $("count").textContent = "Could not open the library: " + (e && e.message || e); });
