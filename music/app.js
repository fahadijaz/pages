// The music player page: library list, adding songs, playback.
import { songs as songStore, covers, audio as audioStore, settings, space, protect } from "./db.js";
import { readTags, fromFileName } from "./tags.js";
import { SORTS, view, nextId, previousId, clock, size, songKey, languageCounts, applyDesktopData } from "./library.js";
import { classify, buildProfile, colorFor } from "./language.js";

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
};
const svg = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[name]}"/></svg>`;

const state = {
  all: [],                  // every song
  shown: [],                // songs in the list now
  byId: new Map(),
  query: "", sort: "added", favOnly: false, language: "",
  shuffle: false, repeat: "off", nameOrder: "title-artist",
  current: null,            // id playing (or paused)
  order: [],                // ids in play order (the list as it was when playback started)
  upNext: [],               // ids chosen with "Play next"
  played: new Set(),        // for shuffle
  url: null,                // object URL of the playing song
  menuFor: null,
};
const coverUrls = new Map();  // id -> object URL (small cache)

// ---------- small helpers ----------
let toastTimer = 0;
function toast(text) {
  $("toast").textContent = text; $("toast").classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $("toast").classList.remove("show"), 3000);
}
function newId() {
  return crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}
async function coverUrl(song) {
  if (!song.hasCover) return null;
  if (coverUrls.has(song.id)) return coverUrls.get(song.id);
  const blob = await covers.get(song.id);
  if (!blob) return null;
  if (coverUrls.size >= COVER_CACHE) { const [old, url] = coverUrls.entries().next().value; URL.revokeObjectURL(url); coverUrls.delete(old); }
  const url = URL.createObjectURL(blob);
  coverUrls.set(song.id, url);
  return url;
}
const initials = (song) => (song.artist || song.title || "?").trim().slice(0, 2).toUpperCase();

// ---------- library list (only the visible rows exist) ----------
const scroller = $("scroller"), rowsBox = $("rows");
let drawPending = false;
/** Work out every song's languages: the one set by hand, else from the song, else from the artist's other songs. */
function assignLanguages() {
  const profile = buildProfile(state.all.map((s) => ({ artist: s.artist, title: s.title, given: s.lang })));
  for (const s of state.all) {
    const r = classify(s.artist, s.title, s.lang, profile);
    s.langs = r.languages; s.langSource = r.source;
  }
  const sel = $("langFilter"), counts = languageCounts(state.all);
  sel.replaceChildren(new Option("All languages", ""));
  for (const [lang, n] of counts) sel.add(new Option(`${lang === "?" ? "Unknown" : lang} (${n})`, lang));
  if (![...sel.options].some((o) => o.value === state.language)) state.language = "";
  sel.value = state.language;
  sel.classList.toggle("hide", counts.length < 2);
}
function refresh(recount = true) {
  if (recount) assignLanguages();
  state.shown = view(state.all, state.query, state.sort, state.favOnly, state.language);
  rowsBox.style.height = state.shown.length * ROW + "px";
  $("empty").classList.toggle("hide", state.all.length > 0);
  rowsBox.classList.toggle("hide", state.all.length === 0);
  draw(true);
  updateCount();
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
  if (song.hasCover) coverUrl(song).then((url) => { if (url && cover.isConnected) { const img = new Image(); img.src = url; img.alt = ""; cover.replaceChildren(img); } });
  const text = document.createElement("div"); text.className = "text";
  const title = document.createElement("div"); title.className = "title"; title.textContent = song.title;
  const artist = document.createElement("div"); artist.className = "artist";
  artist.textContent = [song.artist, song.album].filter(Boolean).join(" · ") || "Unknown artist";
  text.append(title, artist);
  const chips = [];
  (song.langs || []).slice(0, 2).forEach((lang, n) => {
    const chip = document.createElement("span"); chip.className = "chip" + (n ? " second" : ""); chip.textContent = lang; chip.style.color = colorFor(lang);
    chips.push(chip);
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
  const act = e.target.closest("button")?.dataset.act;
  if (act === "fav") toggleFav(song);
  else if (act === "more") openSongMenu(song);
  else startFrom(song.id);
});
async function updateCount() {
  const n = state.all.length, shown = state.shown.length;
  const { used, quota } = await space();
  const part = n === shown ? `${n} song${n === 1 ? "" : "s"}` : `${shown} of ${n} songs`;
  $("count").textContent = part + (used ? ` · ${size(used)} used` + (quota ? ` of ${size(quota)}` : "") : "");
}

// ---------- favourites and the song menu ----------
async function toggleFav(song) {
  song.fav = !song.fav;
  await songStore.put(song);
  if (state.favOnly) refresh(false); else draw(true);
}
function openSongMenu(song) {
  state.menuFor = song.id;
  $("sdTitle").textContent = song.title;
  $("sdInfo").textContent = [song.artist, song.album, song.year, song.genre, (song.langs || []).join(" / "), song.duration ? clock(song.duration) : "",
                             size(song.size), song.plays ? `played ${song.plays}×` : ""].filter(Boolean).join(" · ");
  $("songDialog").showModal();
}
$("sdClose").onclick = () => $("songDialog").close();
$("sdNext").onclick = () => {
  const id = state.menuFor; $("songDialog").close();
  if (!state.current) { startFrom(id); return; }
  state.upNext.push(id); toast("Plays next");
};
// ---------- language set by hand ----------
const LANG_SOURCE = { given: "set by you", script: "from the writing", "artist map": "known artist", words: "from words in the title",
                      "artist profile": "from this artist's other songs", "": "not known" };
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
  if (lang) song.lang = lang; else delete song.lang;
  await songStore.put(song);
  refresh();                                   // other songs by the artist follow the correction
  toast(lang ? `${song.title}: ${lang}` : "Language worked out automatically");
}
$("ldSet").onclick = () => { const v = $("ldOther").value.trim(); if (v) setLanguage(state.byId.get(state.menuFor), v[0].toUpperCase() + v.slice(1)); };
$("ldAuto").onclick = () => setLanguage(state.byId.get(state.menuFor), "");
$("ldClose").onclick = () => $("langDialog").close();

$("sdRemove").onclick = async () => {
  const id = state.menuFor, song = state.byId.get(id); $("songDialog").close();
  if (!song) return;
  if (state.current === id) stop();
  await Promise.all([audioStore.remove(id), covers.remove(id), songStore.remove(id)]);
  state.all = state.all.filter((s) => s.id !== id); state.byId.delete(id);
  state.order = state.order.filter((x) => x !== id); state.upNext = state.upNext.filter((x) => x !== id);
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
  const blob = await audioStore.get(id);
  if (!blob) { toast("This song's file is missing. Add it again."); return; }
  if (state.url) URL.revokeObjectURL(state.url);
  state.url = URL.createObjectURL(blob);
  state.current = id; state.played.add(id);
  player.src = state.url;
  if (position > 0) player.currentTime = position;
  showNowPlaying(song);
  draw(true);
  settings.set("last", { id, position });
  if (autoplay) {
    try {
      await player.play();
      song.plays = (song.plays || 0) + 1; song.lastPlayed = Date.now();
      songStore.put(song);
    } catch (e) { toast("Tap play to start"); }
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
  const url = await coverUrl(song);
  $("npCover").hidden = !url; if (url) $("npCover").src = url;
  if ("mediaSession" in navigator && window.MediaMetadata) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: song.title, artist: song.artist, album: song.album,
      artwork: url ? [{ src: url, sizes: `${THUMB}x${THUMB}`, type: "image/jpeg" }] : [] });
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
let seeking = false, lastSaved = 0;
player.addEventListener("timeupdate", () => {
  const d = player.duration || 0, t = player.currentTime || 0;
  if (!seeking) $("seek").value = d ? Math.round((t / d) * 1000) : 0;
  $("npTime").textContent = clock(t) + " / " + clock(d);
  if (Date.now() - lastSaved > SAVE_POSITION_MS && state.current) { lastSaved = Date.now(); settings.set("last", { id: state.current, position: t }); }
});
player.addEventListener("play", setPlayIcon);
player.addEventListener("pause", setPlayIcon);
player.addEventListener("ended", () => goNext(false));
player.addEventListener("error", () => { if (state.current) { toast("This song cannot be played here"); goNext(false); } });
$("seek").addEventListener("input", () => { seeking = true; });
$("seek").addEventListener("change", () => { if (player.duration) player.currentTime = ($("seek").value / 1000) * player.duration; seeking = false; });
$("play").onclick = togglePlay;
$("next").onclick = () => goNext(true);
$("prev").onclick = goPrevious;
$("shuffle").onclick = () => { state.shuffle = !state.shuffle; state.played = new Set(state.current ? [state.current] : []); settings.set("shuffle", state.shuffle); setModeIcons(); toast(state.shuffle ? "Shuffle on" : "Shuffle off"); };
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
});

// ---------- adding songs ----------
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
// ---------- favourites, play counts and languages from the desktop app ----------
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
window.addEventListener("dragenter", (e) => { if (e.dataTransfer?.types.includes("Files")) { dragDepth++; document.body.classList.add("dropping"); } });
window.addEventListener("dragleave", () => { if (--dragDepth <= 0) { dragDepth = 0; document.body.classList.remove("dropping"); } });
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => {
  e.preventDefault(); dragDepth = 0; document.body.classList.remove("dropping");
  if (e.dataTransfer?.files.length) { if (!$("addDialog").open) openAdd(); addFiles(e.dataTransfer.files); }
});

// ---------- search, sort, filter ----------
let searchTimer = 0;
$("search").addEventListener("input", () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { state.query = $("search").value; scroller.scrollTop = 0; refresh(false); }, 120); });
$("sort").onchange = () => { state.sort = $("sort").value; settings.set("sort", state.sort); scroller.scrollTop = 0; refresh(false); };
$("favOnly").onclick = () => { state.favOnly = !state.favOnly; setModeIcons(); scroller.scrollTop = 0; refresh(false); };
$("langFilter").onchange = () => { state.language = $("langFilter").value; scroller.scrollTop = 0; refresh(false); };

// ---------- start ----------
async function start() {
  for (const [key, label] of Object.entries(SORTS)) $("sort").add(new Option(label, key));
  $("prev").innerHTML = svg("prev"); $("next").innerHTML = svg("next");
  [state.sort, state.shuffle, state.repeat, state.nameOrder] = await Promise.all([
    settings.get("sort", "added"), settings.get("shuffle", false), settings.get("repeat", "off"), settings.get("nameOrder", "title-artist")]);
  $("sort").value = state.sort; $("nameOrder").value = state.nameOrder;
  setModeIcons(); setPlayIcon();
  state.all = await songStore.all();
  state.byId = new Map(state.all.map((s) => [s.id, s]));
  refresh();
  const last = await settings.get("last", null);            // pick up where the last visit stopped (paused)
  if (last && state.byId.has(last.id)) { state.order = state.shown.map((s) => s.id); playSong(last.id, last.position || 0, false); }
  if ("serviceWorker" in navigator && (location.protocol === "https:" || ["localhost", "127.0.0.1"].includes(location.hostname))) {
    navigator.serviceWorker.register("sw.js").catch(() => { /* offline use is optional */ });
  }
}
start().catch((e) => { $("count").textContent = "Could not open the library: " + (e && e.message || e); });
