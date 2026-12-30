// The music player page: library list, adding songs, playlists, playback.
// Two sources: the browser's own storage (default), or this PC's music folder when the page
// is served by the desktop app's local server (it answers "api/info").
import { guard, toneBlob } from "./volume.js";            // first: from here on nothing can sound louder than TAPE's volume
import { VERSION, RELEASED } from "./version.js";         // the version of the code that is running (written by tools/release_notes.py)
import * as Up from "./update.js";
import { songs as songStore, covers, audio as audioStore, settings, space, protect, wipeSongs } from "./db.js";
import { readTags, fromFileName } from "./tags.js";
import { groupKeys } from "./library.js";
import { GROUPS, groupsOf, SORTS, view, nextId, previousId, clock, size, songKey, languageCounts, applyDesktopData, m3u, playlists, listsFromFiles, listsToFiles } from "./library.js";
import { createListStore, fileSafety } from "./liststore.js";
import { classify, buildProfile, colorFor } from "./language.js";
import * as YT from "./youtube.js";
import { peaksFrom, fakePeaks, packPeaks, unpackPeaks, waveLayout, scrubTime, WAVE_BARS, BAR } from "./wave.js";
import { failedHelp, embedUrl, shazamShare, lookupUrl } from "./find.js";
import { rankLists, noteUse, TYPICAL_MIN, typicalLevel, levelFor, deviceCarry } from "./playback.js";
import { range, withRange, moveCursor, edgeSpeed } from "./select.js";
import { Tracker, follow as followFinger, decide, settleMs, COMMIT_SPEED } from "./motion.js";
import { TAP_GUARD_MS, tapCounts, RESUME_MIN_S, resumes, notePosition, resumeAt, kindOf, KINDS, SPEEDS, SPEED_MIN, SPEED_MAX, SPEED_STEP, clampSpeed, speedLabel } from "./playback.js";
import * as People from "./people.js";
import * as Tel from "./telemetry.js";
import { FOLDERS_AZ } from "./library.js";
import { stationFrom, ALPHA_SORTS, LETTERS_FROM, letterIndex, LIST_ICONS, cleanIcon } from "./library.js";
import { groupKey, fold, listenEvent, shuffleWeight, listeningSummary, SKIP_BEFORE } from "./library.js";
import { LANGUAGE_CHARTS } from "./find.js";
import { REGIONS, placeName, mergeCharts, topPlayed, topPlayedUrl, SEARCH_KINDS, COUNTRIES, catalogueUrl, topUrl, catalogueSongs, topSongs, stateLabel, isActive, getJson } from "./find.js";
import { lrclibUrls, fromLrclib, lyricIndex } from "./lyrics.js";
import { parseCommand, songsNamed, songsSince, spanWords } from "./voice.js";
import { NOW_DIR, NOTE_EVERY_MS, LOOK_EVERY_MS, STALE_MS, nowNote, noteToOffer, offerText, startAt } from "./handoff.js";
import { Drive, PLAYER_DIR, quote, pageAddress, movedLink, authUrl, parseAnswer, tokenValid, looksLikeClientId, folderIdFrom, encodeSetup, decodeSetup } from "./drive.js";

const AUDIO_EXT = /\.(mp3|m4a|aac|flac|ogg|oga|opus|wav)$/i;
let ROW = 64;                   // px, read from --row in app.css (it depends on the device and the Size setting)
let TILE = 128, TILE_TEXT = 46;   // px, from --tile and --tile-text: the width tiles aim for, and the room under a cover for its two lines
function readRow() {
  const css = getComputedStyle(document.documentElement), num = (k, d) => parseFloat(css.getPropertyValue(k)) || d;
  ROW = num("--row", ROW); TILE = num("--tile", TILE); TILE_TEXT = num("--tile-text", TILE_TEXT);
}
readRow();
const OVERSCAN = 6;             // rows drawn above and below the visible part
const THUMB = 600;              // px, side of the covers kept in the browser (sharp in the big player)
const COVER_SEND_PX = 1200, COVER_SEND_BYTES = 400000, COVER_SEARCH_N = 24;
const SAVE_POSITION_MS = 5000;
const COVER_CACHE = 400;

const $ = (id) => document.getElementById(id);
const player = $("audio");
const ICON = {
  back: "M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z", plus: "M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6z",
  check: "M9 16.2L4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z", chevron: "M9.3 6.7L8 8l4 4-4 4 1.3 1.3L14.6 12z",
  look: "M12 3a9 9 0 100 18 9 9 0 000-18zm0 16V5a7 7 0 010 14z",
  radio: "M3.2 6.2C2.5 6.4 2 7.2 2 8v12a2 2 0 002 2h16a2 2 0 002-2V8a2 2 0 00-2-2H8.3l8.3-3.3L15.9 1 3.2 6.2zM7 20a3 3 0 110-6 3 3 0 010 6zm13-8h-2v-2h-2v2H4V8h16v4z",
  play: "M8 5v14l11-7z", pause: "M6 5h4v14H6zm8 0h4v14h-4z", next: "M6 6l8.5 6L6 18zM16 6h2v12h-2z", prev: "M18 6l-8.5 6L18 18zM6 6h2v12H6z",
  shuffle: "M10.6 9.2L5.4 4 4 5.4l5.2 5.2zM14.5 4l2 2L4 18.6 5.4 20 18 7.5l2 2V4zm.3 9.4l-1.4 1.4 3.1 3.1-2 2.1H20v-5.5l-2 2z",
  repeat: "M7 7h10v3l4-4-4-4v3H5v6h2zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2z",
  repeatOne: "M7 7h10v3l4-4-4-4v3H5v6h2zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2zm-4-2V9h-1l-2 1v1h1.5v4z",
  heart: "M12 21l-1.5-1.3C5.4 15.4 2 12.3 2 8.5 2 5.4 4.4 3 7.5 3c1.7 0 3.4.8 4.5 2.1C13.1 3.8 14.8 3 16.5 3 19.6 3 22 5.4 22 8.5c0 3.8-3.4 6.9-8.5 11.2z",
  heartOff: "M16.5 3c-1.7 0-3.4.8-4.5 2.1C10.9 3.8 9.2 3 7.5 3 4.4 3 2 5.4 2 8.5c0 3.8 3.4 6.9 8.5 11.2L12 21l1.5-1.3C18.6 15.4 22 12.3 22 8.5 22 5.4 19.6 3 16.5 3zm-4.4 15.6l-.1.1-.1-.1C7.1 14.2 4 11.4 4 8.5 4 6.5 5.5 5 7.5 5c1.5 0 3 1 3.6 2.4h1.9C13.5 6 15 5 16.5 5c2 0 3.5 1.5 3.5 3.5 0 2.9-3.1 5.7-7.9 10.1z",
  more: "M12 8a2 2 0 100-4 2 2 0 000 4zm0 2a2 2 0 100 4 2 2 0 000-4zm0 6a2 2 0 100 4 2 2 0 000-4z",
  lists: "M3 6h12v2H3zm0 5h12v2H3zm0 5h8v2H3zm14-5v8.2A3 3 0 1018 22a3 3 0 002-2.8V13h3v-2z",
  gear: "M19.4 13a7.6 7.6 0 000-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 00-1.7-1L15 3.3h-4l-.4 2.6a7.4 7.4 0 00-1.7 1l-2.5-1-2 3.5L6.6 11a7.6 7.6 0 000 2l-2.1 1.6 2 3.5 2.5-1a7.4 7.4 0 001.7 1l.4 2.6h4l.4-2.6a7.4 7.4 0 001.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 110-7 3.5 3.5 0 010 7z",
  tools: "M22.7 19l-9.1-9.1c.9-2.3.4-5-1.5-6.9-2-2-5-2.4-7.4-1.3L9 6 6 9 1.6 4.7C.4 7.1.9 10.1 2.9 12.1c1.9 1.9 4.6 2.4 6.9 1.5l9.1 9.1c.4.4 1 .4 1.4 0l2.3-2.3c.5-.4.5-1.1.1-1.4z",
  lyrics: "M4 5h12v2H4zm0 4h12v2H4zm0 4h8v2H4zm14-4v6.2A3 3 0 1019 18V11h3V9z",
  queue: "M3 5h14v2H3zm0 4h14v2H3zm0 4h9v2H3zm12 0l6 3.5-6 3.5z",
  playNext: "M4 3h16v2.5H4zm3 5.5v12.5l10-6.25z",
  listAdd: "M14 10H3v2h11zm0-4H3v2h11zm4 8v-4h-2v4h-4v2h4v4h2v-4h4v-2zM3 16h7v-2H3z",
  search: "M10 3a7 7 0 015.6 11.2l5.1 5.1-1.4 1.4-5.1-5.1A7 7 0 1110 3zm0 2a5 5 0 100 10 5 5 0 000-10z",
  grid: "M4 4h7v7H4zm9 0h7v7h-7zM4 13h7v7H4zm9 0h7v7h-7z",
  rows: "M4 5h16v2.5H4zm0 5.7h16v2.5H4zm0 5.8h16V19H4z",
  expand: "M12 8l6 6-1.4 1.4L12 10.8l-4.6 4.6L6 14z",
  collapse: "M12 16l-6-6 1.4-1.4L12 13.2l4.6-4.6L18 10z",
  swap: "M6.4 7H20v2H6.4l2.3 2.3-1.4 1.4L2.6 8l4.7-4.7 1.4 1.4zM17.6 17H4v-2h13.6l-2.3-2.3 1.4-1.4 4.7 4.7-4.7 4.7-1.4-1.4z",
  mic: "M12 14a3 3 0 003-3V6a3 3 0 00-6 0v5a3 3 0 003 3zm-7-3h2a5 5 0 0010 0h2a7 7 0 01-6 6.9V21h-2v-3.1A7 7 0 015 11z",
  find: "M11 3h2v9.2l3.3-3.3 1.4 1.4L12 16l-5.7-5.7 1.4-1.4L11 12.2zM4 18h16v3H4z",
};
/** Tabs (WAI-ARIA tabs pattern): aria-selected, one tab in the Tab order, arrow keys, Home and End move between tabs. */
function selectTab(ids, chosen) {
  for (const id of ids) {
    const on = id === chosen;
    $(id).setAttribute("aria-selected", String(on)); $(id).tabIndex = on ? 0 : -1;
  }
}
document.addEventListener("keydown", (e) => {
  const tab = e.target.closest && e.target.closest('[role="tab"]'); if (!tab) return;
  const tabs = [...tab.parentElement.querySelectorAll('[role="tab"]')].filter((t) => !t.classList.contains("hide"));
  const i = tabs.indexOf(tab);
  const to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
  if (to === undefined) return;
  e.preventDefault();
  const next = tabs[(to + tabs.length) % tabs.length]; next.focus(); next.click();
});
const reducedMotion = () => window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
const svg = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[name]}"/></svg>`;

const state = {
  all: [], shown: [], byId: new Map(),
  query: "", sort: "added", favOnly: false, language: "", kind: "song",
  layout: "list",           // "list" or "grid" (cover tiles)
  groupBy: "",              // "" or a key of GROUPS: the library as folders
  group: null,              // the open folder's key, or null while the folders themselves are shown
  groups: [],
  artist: "",               // showing one artist
  playlistId: "",           // showing one playlist
  lists: [],                // playlists {id, name, ids}
  shuffle: false, repeat: "off", nameOrder: "title-artist",
  current: null, order: [], upNext: [], played: new Set(),
  selecting: false, picked: new Set(),
  url: null,                // object URL of the playing song (browser storage only)
  menuFor: null,
};
const coverUrls = new Map();
const shownCovers = new Map();       // song id → cover address already shown once: drawn at once next time, so scrolling does not flicker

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
    if (coverUrls.size >= COVER_CACHE) { const [old, url] = coverUrls.entries().next().value; URL.revokeObjectURL(url); coverUrls.delete(old); shownCovers.delete(old); }
    const url = URL.createObjectURL(blob);
    coverUrls.set(song.id, url);
    return url;
  },
  async change(song, change) {
    if ("fav" in change) song.fav = change.fav;
    if (change.played) { song.plays = (song.plays || 0) + 1; song.lastPlayed = Date.now(); }
    if ("lang" in change) { if (change.lang) song.lang = change.lang; else delete song.lang; }
    if ("labels" in change) song.labels = change.labels;
    await songStore.put(song);
  },
  async remove(song) { await Promise.all([audioStore.remove(song.id), covers.remove(song.id), songStore.remove(song.id)]); },
  // Playlists (see listsync.js): readLists throws when they could not be read, and never answers "none" for that.
  listsKey: "ids", listsWhere: () => "browser",
  listsFrom: (stored) => stored.filter((p) => p && p.id && Array.isArray(p.ids)), listsTo: (list) => list,
  async readLists() { const lists = await settings.get("playlists", []); if (!Array.isArray(lists)) throw new Error("the playlists kept in this browser cannot be read"); return { lists }; },
  writeLists: (lists) => settings.set("playlists", lists),
  ...fileSafety(async () => ({ data: await settings.get("playlistSafety", {}) }), (data) => settings.set("playlistSafety", data)),
};
const desktop = {
  name: "desktop", folder: "",
  async list() {
    const r = await fetch("api/songs", { cache: "no-store" });
    if (!r.ok) throw new Error("the PC answered " + r.status);
    return r.json();
  },
  async audioUrl(song) { return { url: "api/audio/" + encodeURIComponent(song.id), owned: false }; },
  async coverUrl(song) { return song.noCover && !coverBust[song.id] ? null : "api/cover/" + encodeURIComponent(song.id) + (coverBust[song.id] ? "?v=" + coverBust[song.id] : ""); },
  async change(song, change) {
    const r = await fetch("api/song/" + encodeURIComponent(song.id), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change) });
    if (!r.ok) throw new Error("not saved");
    Object.assign(song, await r.json());
  },
  async remove() { throw new Error("Songs on the PC are removed with the desktop app."); },
  listsKey: "files", listsWhere: () => "desktop",
  listsFrom: (stored) => listsFromFiles(stored, state.all), listsTo: (list) => listsToFiles(list, state.all),
  async readLists() {
    const r = await fetch("api/playlists", { cache: "no-store" });
    if (!r.ok) { let why = "the PC answered " + r.status; try { why = (await r.json()).error || why; } catch (e) { /* no reason given */ } throw new Error(why); }
    const lists = (await r.json()).playlists;
    if (!Array.isArray(lists)) throw new Error("the PC's answer was not a list of playlists");
    return { lists };
  },
  async writeLists(lists) {
    const r = await fetch("api/playlists", { method: "POST", headers: { "Content-Type": "application/json" },
                                             body: JSON.stringify({ playlists: lists, profile: people.me?.id || "" }) });
    if (!r.ok) { let why = "the PC answered " + r.status; try { why = (await r.json()).error || why; } catch (e) { /* no reason given */ } throw new Error(why); }
  },
  listsOld: () => settings.get("playlistsPc", []),          // playlists made before the PC kept them as a file
  listsOldDone: () => settings.set("playlistsPc", []),
  /** Versions and deleted playlists: the PC keeps them itself, from its own copy of the playlists. */
  async readSafety() {
    const r = await fetch("api/playlists/safety", { cache: "no-store" });
    if (!r.ok) throw new Error("the PC answered " + r.status);
    return r.json();
  },
  async changeSafety(change) {
    const r = await fetch("api/playlists/safety", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change) });
    if (!r.ok) throw new Error("the PC answered " + r.status);
  },
};

// ---------- Google Drive: sign-in and the library in the Drive music folder ----------
const cloud = { mode: "browser", clientId: "", folderId: "", folderName: "", email: "" };   // saved as "cloud"
let driveToken = null;                                                                      // {token, expires}
// Another page of the player (a new look in its own folder) sets window.PLAYER_HOME to this folder. Google only sends sign-ins
// back to the address registered for it, which is this folder's, so the sign-in goes there and is passed back to that page.
const HOME = window.PLAYER_HOME ? new URL(window.PLAYER_HOME, location.href) : null;
const AUTH_RETURN = "authReturn";
const forwarding = (() => {
  const back = sessionStorage.getItem(AUTH_RETURN);
  if (!back || back === location.pathname || !/^\/[\w\-/.]*$/.test(back) || !/(access_token|error)=/.test(location.hash)) return false;
  sessionStorage.removeItem(AUTH_RETURN); location.replace(back + location.hash); return true;
})();
const auth = {
  async signIn({ silent = false } = {}) {
    if (!looksLikeClientId(cloud.clientId)) { openSettings("setup"); toast("Add your sign-in ID first"); return; }
    if (state.current) await settings.set(KEY.last, { id: state.current, position: player.currentTime || 0 });
    const st = newId();
    sessionStorage.setItem("authState", st);
    if (silent) sessionStorage.setItem("authSilent", "1"); else sessionStorage.removeItem("authSilent");
    const away = HOME && HOME.pathname !== location.pathname;
    if (away) sessionStorage.setItem(AUTH_RETURN, location.pathname); else sessionStorage.removeItem(AUTH_RETURN);
    location.assign(authUrl(cloud.clientId, pageAddress(away ? HOME : location), st, { hint: cloud.email, silent }));
  },
  /** A valid token, or null (a quiet sign-in is then started once; the page leaves and comes back). */
  async token() {
    if (tokenValid(driveToken)) return driveToken.token;
    if (looksLikeClientId(cloud.clientId) && navigator.onLine !== false && !sessionStorage.getItem("authSilentFailed")) await auth.signIn({ silent: true });
    return null;
  },
  /** Called at start: take a sign-in answer from the address, if there is one. */
  async takeAnswer() {
    const a = parseAnswer(location.hash);
    if (!a) return;
    history.replaceState(null, "", location.pathname + location.search);
    const expected = sessionStorage.getItem("authState"), silent = sessionStorage.getItem("authSilent");
    sessionStorage.removeItem("authState"); sessionStorage.removeItem("authSilent");
    if (!expected || a.state !== expected) { toast("Sign-in answer ignored (it was not started here)"); return; }
    if (a.error) {
      sessionStorage.setItem("authSilentFailed", "1");
      if (!silent) toast(a.error === "access_denied" ? "Sign-in cancelled" : "Sign-in failed: " + a.error);
      return;
    }
    if (!a.full) toast("Drive access was not ticked, so songs cannot be read. Sign in again and tick it.");
    sessionStorage.removeItem("authSilentFailed");
    cloud.email = "";                          // read again below: the account picked may differ from the one in a setup link
    driveToken = { token: a.token, expires: a.expires };
    await settings.set("driveToken", driveToken);
  },
};
async function api() {
  const t = await auth.token();
  if (!t) throw new Error("signed out of Google Drive");
  return new Drive(t);
}
const driveCovers = [];                       // songs waiting for their cover to be read (a few at a time)
let coverJobs = 0;
const drive = {
  name: "drive", playerId: null, boxId: "", listsId: "", overlay: {}, nameOrder: "title-artist",
  async list() {
    if (!cloud.folderId) throw new Error("choose your music folder in Settings");
    const d = await api();
    const { songs, playerId } = await d.library(cloud.folderId);
    this.playerId = playerId;
    let index = new Map(), order = state.nameOrder;
    if (playerId) {
      const f = await d.child(playerId, "library.json");
      if (f) {
        try {
          const j = await d.json(f.id);
          index = new Map((j.songs || []).map((x) => [x.file, x]));
          if (j.nameFormat) order = j.nameFormat === "artist_title" ? "artist-title" : "title-artist";
          this.nameOrder = order;
        } catch (e) { /* an index being written right now: use file names this time */ }
      }
    }
    this.overlay = await settings.get("driveOverlay", {});
    let overlayChanged = false;
    const out = songs.map((f) => {
      const m = index.get(f.file);
      const guess = fromFileName(f.name, order);
      const s = { id: f.id, file: f.file, title: m ? m.title : guess.title, artist: m ? m.artist : guess.artist, album: m?.album || "",
                  year: m?.year || "", genre: m?.genre || "", duration: m?.duration || 0, size: f.size, ext: f.name.split(".").pop().toLowerCase(),
                  added: m?.added || f.modified, fav: !!m?.fav, plays: m?.plays || 0, lastPlayed: m?.lastPlayed || 0,
                  lang: m?.lang || "", indexed: !!m, views: m?.views || 0, viewsChecked: m?.viewsChecked || "", viewsHistory: m?.viewsHistory || [], uploaded: m?.uploaded || "", source: m?.source || "",
                  lufs: typeof m?.lufs === "number" ? m.lufs : null, labels: m?.labels || [] };
      if (m) { s.langs = m.langs || []; s.langSource = m.langSource || ""; }
      const o = this.overlay[f.file];
      if (o) {                                // a change sent from here that the PC has not taken in yet
        if ("fav" in o) { if (m && m.fav === o.fav) { delete o.fav; overlayChanged = true; } else s.fav = o.fav; }
        if ("lang" in o) {
          if (m && (m.lang || "") === o.lang) { delete o.lang; overlayChanged = true; }
          else { s.lang = o.lang; delete s.langs; s.indexed = false; }
        }
        if ("labels" in o) { if (m && JSON.stringify(m.labels || []) === JSON.stringify(o.labels)) { delete o.labels; overlayChanged = true; } else s.labels = o.labels; }
        if (!Object.keys(o).length) delete this.overlay[f.file];
      }
      return s;
    });
    if (overlayChanged) settings.set("driveOverlay", this.overlay);
    settings.set("driveListing", { folderId: cloud.folderId, songs: out });   // shown when the device is offline
    return out;
  },
  /** The last listing, cut to the songs kept on this device (for use offline or signed out). */
  async offlineList() {
    const last = await settings.get("driveListing", null);
    if (!last || last.folderId !== cloud.folderId) return [];
    return last.songs.filter((s) => kept.has(s.id));
  },
  async audioUrl(song) {
    if (kept.has(song.id)) {                  // a copy on this device: no data used, works offline
      const blob = await audioStore.get("d:" + song.id);
      if (blob) return { url: URL.createObjectURL(blob), owned: true };
      kept.forget(song.id);
    }
    const t = await auth.token();
    if (!t) return null;
    if (navigator.serviceWorker && navigator.serviceWorker.controller) {     // streams with seeking; the token stays on this device
      return { url: "drive-stream?id=" + encodeURIComponent(song.id) + "&t=" + encodeURIComponent(t), owned: false };
    }
    toast("Loading the song…");
    const blob = await (await new Drive(t).get(song.id)).blob();
    return { url: URL.createObjectURL(blob), owned: true };
  },
  coverUrl(song) {
    const key = "d:" + song.id;
    if (coverPick[song.id]) return Promise.resolve(coverPick[song.id]);     // chosen here; the PC puts it into the file
    if (coverUrls.has(key)) return Promise.resolve(coverUrls.get(key));
    if (!this.pending.has(key)) this.pending.set(key, this.readCover(song, key).finally(() => this.pending.delete(key)));
    return this.pending.get(key);
  },
  pending: new Map(),
  async readCover(song, key) {
    const known = await covers.get(key);
    if (known === null) return null;                      // looked before: no cover in the file
    let blob = known;
    if (!blob) {
      if (!tokenValid(driveToken)) return null;
      blob = await new Promise((resolve) => { driveCovers.push({ song, resolve }); pumpCovers(); });
      if (blob === undefined) return null;                // not readable now: try again another time
      await covers.put(key, blob);
      if (!blob) return null;
    }
    const url = URL.createObjectURL(blob);
    coverUrls.set(key, url);
    return url;
  },
  async change(song, ch) {
    const msg = { type: "change", file: song.file, ...(ch.coverUrl ? { coverUrl: ch.coverUrl } : {}), ...(ch.cover ? { cover: ch.cover, coverMime: "image/jpeg" } : {}) };
    if ("fav" in ch) { song.fav = ch.fav; msg.fav = ch.fav; }
    if ("lang" in ch) { song.lang = ch.lang || ""; msg.lang = ch.lang || ""; delete song.langs; song.indexed = false; }
    if (ch.played) { song.plays = (song.plays || 0) + 1; song.lastPlayed = Date.now(); msg.played = true; }
    if ("labels" in ch) { song.labels = ch.labels; msg.labels = ch.labels; }
    if (ch.artistLabels) msg.artistLabels = ch.artistLabels;
    if (ch.folderRule) msg.folderRule = ch.folderRule;
    if ("fav" in ch || "lang" in ch || "labels" in ch) {
      const o = this.overlay[song.file] || (this.overlay[song.file] = {});
      if ("labels" in ch) o.labels = ch.labels;
      if ("fav" in ch) o.fav = ch.fav;
      if ("lang" in ch) o.lang = ch.lang || "";
      await settings.set("driveOverlay", this.overlay);
    }
    await this.drop([msg]);
  },
  /** Leave messages for the PC in the music folder's request box (_player/requests). */
  /** Leave a recording beside the request files, for the PC to name. */
  async leaveClip(file, name) {
    const d = await api();
    if (!this.playerId) this.playerId = await d.folder(cloud.folderId, PLAYER_DIR);
    if (!this.boxId) this.boxId = await d.folder(this.playerId, "requests");
    await d.upload(this.boxId, file, name);
  },
  async drop(items) {
    const d = await api();
    if (!this.playerId) this.playerId = await d.folder(cloud.folderId, PLAYER_DIR);
    if (!this.boxId) this.boxId = await d.folder(this.playerId, "requests");
    await d.put(this.boxId, `${Date.now()}-${newId().slice(0, 8)}.json`, JSON.stringify(items.length === 1 ? items[0] : { requests: items }));
  },
  async remove() { throw new Error("Songs in Google Drive are removed on the PC or in Drive."); },
  listsKey: "files", listsWhere: () => "drive:" + cloud.folderId,
  listsFrom: (stored) => listsFromFiles(stored, state.all), listsTo: (list) => listsToFiles(list, state.all),
  /** The stored playlists. Throws whenever they could not be read; "none yet" only when Drive itself says there is no such file. */
  async readLists() {
    if (!cloud.folderId) throw new Error("choose your music folder in Settings");
    const d = await api();
    if (!this.playerId) this.playerId = (await d.child(cloud.folderId, PLAYER_DIR, true))?.id || null;
    if (!this.playerId) return { lists: [] };
    let f = await d.child(this.playerId, LISTS_FILE);
    if (!f && this.listsId) {                 // a search can miss a file made a moment ago: ask for the one known here by its id
      try { const m = await d.meta(this.listsId); if (!m.trashed) f = m; } catch (e) { if (e.status !== 404) throw e; }
    }
    this.listsId = f ? f.id : "";
    if (!f) return { lists: [] };
    const text = await (await d.get(f.id)).text();
    let data = null;
    try { data = JSON.parse(text); } catch (e) { /* half written, or damaged */ }
    if (!data || typeof data !== "object" || Array.isArray(data) || ("playlists" in data && !Array.isArray(data.playlists))) throw new Error("the playlist file in Drive cannot be understood right now");
    return { lists: data.playlists || [], data, text, id: f.id, stamp: f.modifiedTime ? f.id + ":" + f.modifiedTime : "" };
  },
  listsQuiet: () => tokenValid(driveToken),                 // a round nobody asked for never opens a sign-in screen
  /** Changes whenever the playlist file changes; "" when that cannot be told without reading it. */
  async listsStamp() {
    if (!drive.playerId) return "";
    const f = await (await api()).child(drive.playerId, LISTS_FILE);
    return f && f.modifiedTime ? f.id + ":" + f.modifiedTime : "";
  },
  ...fileSafety(async () => {
    const d = await api();
    if (!drive.playerId) drive.playerId = (await d.child(cloud.folderId, PLAYER_DIR, true))?.id || null;
    const f = drive.playerId && await d.child(drive.playerId, SAFETY_FILE);
    if (!f) return { data: {}, id: "" };
    let data = null;
    try { data = JSON.parse(await (await d.get(f.id)).text()); } catch (e) { /* half written, or damaged */ }
    if (!data || typeof data !== "object") throw new Error("the file with earlier playlists cannot be understood right now");
    return { data, id: f.id };
  }, async (data, seen) => {
    const d = await api();
    if (!drive.playerId) drive.playerId = await d.folder(cloud.folderId, PLAYER_DIR);
    await d.put(drive.playerId, SAFETY_FILE, JSON.stringify(data), "application/json", seen.id || "");
  }),
  /** Write the playlists. seen is what readLists gave: the rest of the file is kept, and the file as it was is copied once first. */
  async writeLists(lists, seen) {
    const d = await api();
    if (!this.playerId) this.playerId = await d.folder(cloud.folderId, PLAYER_DIR);
    const copied = "listsCopied:" + cloud.folderId;
    if (seen.text && !(await settings.get(copied, false))) {
      await d.put(this.playerId, `playlists-before-${new Date().toISOString().slice(0, 19).replace(/:/g, "")}-${String(deviceId || newId()).slice(0, 6)}.json`, seen.text);
      await settings.set(copied, true);
    }
    const text = JSON.stringify({ ...(seen.data || {}), updated: new Date().toISOString(), playlists: lists }, null, 1);
    this.listsId = await d.put(this.playerId, LISTS_FILE, text, "application/json", seen.id || "");
  },
};
const LISTS_FILE = "playlists.json", SAFETY_FILE = "playlists-safety.json";
/** Read covers of Drive songs from the start of their files, three at a time. */
function pumpCovers() {
  while (coverJobs < 3 && driveCovers.length) {
    const { song, resolve } = driveCovers.shift();
    coverJobs++;
    (async () => {
      try {
        const d = new Drive(driveToken.token);
        let part = await (await d.get(song.id, "bytes=0-524287")).blob();
        const head = new Uint8Array(await part.slice(0, 10).arrayBuffer());
        if (head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33) {           // ID3: fetch the whole tag when it is longer
          const size = ((head[6] & 0x7f) << 21 | (head[7] & 0x7f) << 14 | (head[8] & 0x7f) << 7 | (head[9] & 0x7f)) + 10;
          if (size > part.size && size < 16 * 1048576) part = await (await d.get(song.id, `bytes=0-${size}`)).blob();
        }
        const tags = await readTags(part);
        resolve(tags.picture ? await thumbnail(tags.picture) : null);
      } catch (e) { resolve(undefined); }
      coverJobs--; pumpCovers();
    })();
  }
}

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
// Movement: "full" (default), "auto" (as the device's reduce-motion setting says) or "off". Chosen in Look.
const savedMotion = () => { try { return localStorage.getItem("motion") || "full"; } catch (e) { return "full"; } };
function applyMotion(choice) { document.documentElement.dataset.motion = ["auto", "off"].includes(choice) ? choice : "full"; }
applyMotion(savedMotion());
const calm = () => { const m = document.documentElement.dataset.motion; return m === "off" || (m === "auto" && matchMedia("(prefers-reduced-motion: reduce)").matches); };
const SPRING = "cubic-bezier(.32, .72, 0, 1)";
/** The list arrives from a side (dir 1: from the right, -1: from the left) or grows in (dir 0). */
function slideRows(dir) {
  if (calm()) return;
  rowsBox.animate([{ transform: dir ? `translateX(${dir * 22}%)` : "scale(.97)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 340, easing: SPRING });
}
const TOAST_MS = 3000, TOAST_ACTION_MS = 5000;
/** A short message; with an action ({label, run}) it carries a button and stays a little longer. */
function toast(text, action) {
  $("toast").textContent = text; $("toast").classList.add("show"); $("toast").classList.toggle("act", !!action);
  if (action) {
    const b = document.createElement("button"); b.type = "button"; b.textContent = action.label;
    b.onclick = () => { $("toast").classList.remove("show"); action.run(); }; $("toast").append(" ", b);
  }
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $("toast").classList.remove("show"), action ? TOAST_ACTION_MS : TOAST_MS);
}
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
const initials = (song) => (song.artist || song.title || "?").trim().slice(0, 2).toUpperCase();
function currentList() {
  if (state.playlistId === STATION_ID && station.seed) {
    const seed = state.byId.get(station.seed);
    return { id: STATION_ID, station: true, name: seed ? seed.title : "Station", ids: station.list };
  }
  return state.lists.find((p) => p.id === state.playlistId) || null;
}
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
  if (source !== desktop) {         // the PC works languages out itself (it also has the CSV's language column)
    const profile = state.profile = buildProfile(state.all.map((s) => ({ artist: s.artist, title: s.title, given: s.lang || (s.indexed && s.langs ? s.langs[0] : "") })));
    for (const s of state.all) {
      if (source === drive && s.indexed) continue;      // the PC's answer, from its library index
      const r = classify(s.artist, s.title, s.lang, profile); s.langs = r.languages; s.langSource = r.source;
    }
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
  if (!GROUPS[state.groupBy]) { state.groupBy = ""; state.group = null; }
  const inFolder = state.groupBy && state.group !== null;
  state.shown = view(visibleSongs(), { query: state.query, sort: state.sort, favOnly: !!state.favOnly, isFav: favFilterTest(), language: state.language,
                                  artist: state.artist, playlist: pl ? pl.ids : null, group: inFolder ? { by: state.groupBy, key: state.group } : null });
  // Songs and Long are tabs. A search in Songs looks through everything, so a lecture is found by typing its name.
  if (!pl) state.shown = state.shown.filter((s) => (state.kind === "long" ? kindNow(s) !== "song" : !!state.query || kindNow(s) === "song"));
  state.groups = showingFolders() ? groupsOf(state.shown, state.groupBy, folderAlpha()) : [];
  setHeight();
  // a search that the language, favourites, artist, playlist or a "played" sort narrows: say so, with one tap to widen it
  const narrowing = state.language || state.favOnly || state.artist || pl || state.sort === "plays" || state.sort === "played";
  const everywhere = state.query && narrowing ? view(state.all, { query: state.query }).length : 0;
  const hidden = everywhere - state.shown.length;
  $("filterHint").classList.toggle("hide", hidden <= 0);
  if (hidden > 0) {
    const why = [state.language && `language “${state.language === "?" ? "Unknown" : state.language}”`, state.favOnly && "favourites only", state.artist && `artist ${state.artist}`,
                 pl && `playlist ${pl.name}`, (state.sort === "plays" || state.sort === "played") && "the sort (only played songs)"].filter(Boolean).join(", ");
    $("fhText").textContent = `${hidden} more song${hidden === 1 ? "" : "s"} match “${state.query}” but are hidden by ${why}.`;
  }
  $("langFilter").classList.toggle("active", !!state.language);
  $("groupBy").value = state.groupBy;
  const tabNow = state.kind === "long" && !state.groupBy ? LONG_TAB : state.groupBy;
  for (const b of $("groupTabs").children) { b.setAttribute("aria-selected", String(b.dataset.by === tabNow)); if (b.dataset.by === LONG_TAB) b.classList.toggle("hide", !state.all.some((s) => kindNow(s) !== "song")); }
  $("viewBtn").innerHTML = svg(state.layout === "grid" ? "rows" : "grid"); $("viewBtn").setAttribute("aria-pressed", String(state.layout === "grid"));
  $("viewBtn").setAttribute("aria-label", state.layout === "grid" ? "Show as a list" : "Show as tiles");
  renderChips(pl); syncPickers(); syncClears();
  saveView();
  $("empty").classList.toggle("hide", state.all.length > 0);
  rowsBox.classList.toggle("hide", state.all.length === 0);
  showBanner(pl);
  draw(true);
  updateCount();
}
$("fhAll").onclick = () => {
  state.language = ""; $("langFilter").value = ""; state.favOnly = ""; state.artist = ""; state.playlistId = "";
  if (state.sort === "plays" || state.sort === "played") { state.sort = "added"; $("sort").value = "added"; }
  setModeIcons(); refresh(false);
};
const GROUP_ONE = { labels: "Label", artist: "Artist", album: "Album", language: "Language", genre: "Genre", folder: "Folder", year: "Year" };
/** The filters in use, as chips that remove them: nothing is ever filtered without saying so. */
function renderChips(pl) {
  const chips = [];
  const add = (label, off) => {
    const b = document.createElement("button"); b.type = "button"; b.className = "fchip"; b.textContent = label + "  ✕"; b.setAttribute("aria-label", "Remove the filter " + label);
    b.onclick = () => { off(); setModeIcons(); scroller.scrollTop = 0; refresh(false); }; chips.push(b);
  };
  if (state.query) add(`“${state.query}”`, () => { state.query = ""; $("search").value = ""; });
  if (state.language) add(state.language === "?" ? "Unknown language" : state.language, () => { state.language = ""; $("langFilter").value = ""; });
  if (state.favOnly) add("♥ " + (people.me ? People.FAV_FILTERS[favFilterNow()] : "Favourites"), () => { state.favOnly = ""; setModeIcons(); });
  if (state.sort === "plays" || state.sort === "played") add("Only played songs", () => { state.sort = "added"; $("sort").value = "added"; });
  if (chips.length) { const lead = document.createElement("span"); lead.textContent = `Showing ${state.shown.length} of ${state.all.length}:`; chips.unshift(lead); }
  $("chips").replaceChildren(...chips); $("chips").classList.toggle("hide", !chips.length);
  document.body.classList.toggle("filtered", chips.length > 0 || !!state.artist || !!pl || (!!state.groupBy && state.group !== null));
}
$("bClose").innerHTML = svg("back"); $("bPlay").innerHTML = svg("play"); $("bShuffle").innerHTML = svg("shuffle"); $("lookBtn").innerHTML = svg("look");
function showBanner(pl) {
  const folder = !!state.groupBy && state.group !== null && !state.artist && !pl;
  const on = !!(state.artist || pl || folder);
  $("banner").classList.toggle("hide", !on);
  if (!on) return;
  $("bTitle").textContent = pl ? (pl.station ? "📻 Station · " : "Playlist: ") + pl.name : folder ? `${GROUP_ONE[state.groupBy]}: ${state.group}` : state.artist;
  const n = state.shown.length;
  $("bInfo").textContent = pl && pl.station ? `${n} songs like it · more are added as it plays` : `${n} song${n === 1 ? "" : "s"}` + (pl || folder ? "" : " in your library");
  $("bClose").title = folder ? `Back to all ${GROUPS[state.groupBy].toLowerCase()}` : "Back to all songs"; $("bClose").setAttribute("aria-label", $("bClose").title);
  $("bMore").classList.toggle("hide", !pl && !(state.groupBy === "folder" && state.group !== null && source !== local));
  $("bPlay").disabled = $("bShuffle").disabled = !n;
}
/** True while the library is shown as folders (artists, albums, ...) rather than songs. */
function showingFolders() { return !!state.groupBy && state.group === null && !state.artist && !state.playlistId; }
/** How items are laid out: one column of rows, or tiles in as many columns as fit. */
function grid() {
  if (state.layout !== "grid") return { cols: 1, w: 0, h: ROW };
  const W = rowsBox.clientWidth || scroller.clientWidth || 320, cols = Math.max(2, Math.floor(W / TILE)), w = Math.floor(W / cols);
  return { cols, w, h: w + TILE_TEXT };
}
const topOf = (i, g = grid()) => Math.floor(i / g.cols) * g.h;
function setHeight() {
  const g = grid(), n = showingFolders() ? state.groups.length : state.shown.length;
  rowsBox.style.height = Math.ceil(n / g.cols) * g.h + "px";
  requestAnimationFrame(() => { try { updateLetters(); } catch (e) { /* before the page finished loading */ } });
}
function place(el, i, g) {
  el.style.top = topOf(i, g) + "px";
  el.style.left = g.w ? (i % g.cols) * g.w + "px" : ""; el.style.width = g.w ? g.w + "px" : ""; el.style.height = g.w ? g.h + "px" : "";
  el.classList.toggle("tile", !!g.w);
}
function coverInto(cover, song) {
  const known = shownCovers.get(song.id);
  if (known) { const img = new Image(); img.alt = ""; img.decoding = "sync"; img.src = known; cover.append(img); return; }
  cover.textContent = initials(song);
  source.coverUrl(song).then((url) => {
    if (!url || !cover.isConnected) return;
    const img = new Image(); img.alt = "";
    img.onload = () => { shownCovers.set(song.id, url); if (cover.isConnected) cover.replaceChildren(img); };
    img.onerror = () => { song.noCover = true; };
    img.src = url;
  });
}
/** Ids of the shown songs inside one folder. */
const folderIds = (key) => state.shown.filter((s) => groupKeys(s, state.groupBy).some((k) => fold(k) === fold(key))).map((s) => s.id);
function folderTile(g) {
  const el = document.createElement("div"); el.className = "row tile folder"; el.dataset.id = "g:" + g.key; el.dataset.group = g.key;
  el.tabIndex = 0; el.setAttribute("role", "button");
  const cover = document.createElement("div"); cover.className = "cover"; coverInto(cover, g.sample);
  const text = document.createElement("div"); text.className = "text";
  const t = document.createElement("div"); t.className = "title"; t.textContent = g.key;
  const n = document.createElement("div"); n.className = "artist"; n.textContent = `${g.count} song${g.count === 1 ? "" : "s"}`;
  text.append(t, n);
  if (state.selecting) {
    const ids = folderIds(g.key), pick = document.createElement("input"); pick.type = "checkbox"; pick.className = "pick"; pick.tabIndex = -1;
    const have = ids.filter((id) => state.picked.has(id)).length;
    pick.checked = have > 0 && have === ids.length; pick.indeterminate = have > 0 && have < ids.length; pick.setAttribute("aria-label", "Select all of " + g.key);
    el.classList.toggle("picked", pick.checked); el.append(pick);
  }
  const go = document.createElement("span"); go.className = "go"; go.innerHTML = svg("chevron");
  el.append(cover, text, go);
  return el;
}
function draw(force) {
  drawPending = false;
  const folders = showingFolders(), items = folders ? state.groups : state.shown, g = grid();
  const first = Math.max(0, Math.floor(scroller.scrollTop / g.h) - OVERSCAN) * g.cols;
  const last = Math.min(items.length, (Math.ceil((scroller.scrollTop + scroller.clientHeight) / g.h) + OVERSCAN) * g.cols);
  const key = [first, last, g.cols, g.w, folders].join(":");
  if (!force && rowsBox.dataset.range === key) return;
  rowsBox.dataset.range = key;
  const frag = document.createDocumentFragment();
  const before = force ? new Map() : new Map([...rowsBox.children].map((el) => [el.dataset.id, el]));
  for (let i = first; i < last; i++) {
    const it = items[i], el = before.get(folders ? "g:" + it.key : it.id) || (folders ? folderTile(it) : rowFor(it, i));   // rows still in view are moved, not rebuilt
    place(el, i, g); frag.appendChild(el);
  }
  const actsFor = rowsBox.querySelector(".tileActs")?.parentElement.dataset.id;      // a redraw (the song changed) keeps an open tile menu
  rowsBox.replaceChildren(frag);
  if (actsFor) { const el = [...rowsBox.children].find((r) => r.dataset.id === actsFor); if (el && !el.querySelector(".tileActs") && state.byId.has(actsFor)) tileActions(el, state.byId.get(actsFor)); }
  updateJumpButton();
}
function rowFor(song, i) {
  const row = document.createElement("div");
  const stationRow = state.playlistId === STATION_ID && stationPlaying() ? station.list.indexOf(song.id) : -1;
  row.className = "row" + (song.id === sel.cursor && sel.keys ? " cursor" : "") + (song.id === state.current ? " playing" : "") + (stationRow >= 0 && stationRow < station.list.indexOf(state.current) ? " played" : "") + (state.selecting && state.picked.has(song.id) ? " picked" : "");
  row.style.top = i * ROW + "px";
  row.dataset.id = song.id;
  const cover = document.createElement("div");
  cover.className = "cover";
  coverInto(cover, song);
  const text = document.createElement("div"); text.className = "text";
  const title = document.createElement("div"); title.className = "title"; title.textContent = song.title;
  const artist = document.createElement("div"); artist.className = "artist";
  if (song.artist) { const by = document.createElement("span"); by.className = "by"; by.dataset.act = "artist"; by.textContent = song.artist; artist.append(by); }
  else artist.append("Unknown artist");
  if (song.album) artist.append(" · " + song.album);
  const extra = state.sort === "views" ? (song.views ? views(song.views) + " views" + (song.viewsChecked ? " · " + monthOf(song.viewsChecked) : "") : "views unknown")
    : state.sort === "uploaded" ? (song.uploaded ? "online since " + dateOf(song.uploaded) : "upload date unknown") : state.sort === "year" ? song.year : "";
  if (extra) artist.append(" · " + extra);
  text.append(title, artist);
  const chips = (song.langs || []).slice(0, 2).map((lang, n) => {
    const chip = document.createElement("span"); chip.className = "chip" + (n ? " second" : ""); chip.textContent = lang; chip.style.color = colorFor(lang);
    return chip;
  });
  if (source === drive && kept.has(song.id)) {
    const k = document.createElement("span"); k.className = "chip kept"; k.textContent = "⤓"; k.title = "Kept on this device";
    k.setAttribute("aria-label", "Kept on this device"); chips.push(k);
  }
  const dur = document.createElement("div"); dur.className = "dur"; dur.textContent = song.duration ? clock(song.duration) : "";
  if (state.kind === "song" && kindNow(song) !== "song") { const c = document.createElement("span"); c.className = "chip long"; c.textContent = kindNow(song) === "video" ? "Video" : "Long"; chips.push(c); }
  const at = resumeStore[habitKey(song)];
  if (at && at.d) {                                          // a long item started before: how far, and how much is left
    const bar = document.createElement("span"); bar.className = "resumeLine"; bar.style.setProperty("--done", Math.min(100, (100 * at.t) / at.d).toFixed(1) + "%"); cover.append(bar);
    dur.textContent = `${Math.max(1, Math.round((at.d - at.t) / 60))} min left`;
  }
  const fav = document.createElement("button");
  const on = favOf(song);
  fav.className = "icon fav"; fav.dataset.act = "fav"; fav.setAttribute("aria-pressed", String(on));
  fav.setAttribute("aria-label", on ? "Remove from favourites" : "Add to favourites"); fav.innerHTML = svg(on ? "heart" : "heartOff");
  const more = document.createElement("button");
  more.className = "icon"; more.dataset.act = "more"; more.setAttribute("aria-label", "More for " + song.title); more.innerHTML = svg("more");
  const add = document.createElement("button");
  add.className = "icon add"; add.dataset.act = "add"; add.setAttribute("aria-label", "Add " + song.title + " to a playlist"); add.title = "Add to a playlist (hold: the last one)"; add.innerHTML = svg("plus");
  if (state.selecting) {
    const pick = document.createElement("input"); pick.type = "checkbox"; pick.className = "pick"; pick.dataset.act = "pick";
    pick.checked = state.picked.has(song.id); pick.setAttribute("aria-label", "Select " + song.title);
    pick.onchange = () => togglePick(song.id, pick.checked);
    row.append(pick);
  }
  row.append(cover, text, ...chips, dur, fav, add, more);
  return row;
}
scroller.addEventListener("scroll", () => { if (!drawPending) { drawPending = true; requestAnimationFrame(() => draw(false)); } }, { passive: true });
window.addEventListener("resize", () => { readRow(); refreshHeights(); });
function refreshHeights() { setHeight(); draw(true); }
rowsBox.addEventListener("click", (e) => {
  const row = e.target.closest(".row"); if (!row) return;
  if (row.dataset.group !== undefined) {
    if (state.selecting) {                                    // while selecting, a folder ticks all its songs
      const ids = folderIds(row.dataset.group), all = ids.every((id) => state.picked.has(id));
      for (const id of ids) if (all) state.picked.delete(id); else state.picked.add(id);
      e.preventDefault(); renderSel(); draw(true); return;
    }
    state.group = row.dataset.group; scroller.scrollTop = 0; refresh(false); slideRows(1); return;   // open a folder: it comes in from the right
  }
  const song = state.byId.get(row.dataset.id); if (!song) return;
  const act = e.target.closest("[data-act]")?.dataset.act;
  if (act === "pick") return;
  if (!act && (e.shiftKey || e.ctrlKey || e.metaKey)) {          // mouse: Shift+click a range, Ctrl/⌘+click one more
    if (!state.selecting) setSelecting(true);
    if (e.shiftKey && sel.anchor) state.picked = withRange(state.picked, state.shown.map((s) => s.id), sel.anchor, song.id);
    else { togglePick(song.id); sel.anchor = song.id; }
    sel.cursor = song.id; renderSel(); draw(true); return;
  }
  if (act === "more" && row.classList.contains("tile") && !state.selecting) { tileActions(row, song); return; }
  if (act === "tNext" || act === "tQueue") { closeTileActions(); addToQueue([song.id], act === "tNext"); return; }
  if (act === "tAdd") { closeTileActions(); openQuick([song.id]); return; }
  if (act === "tMenu") { closeTileActions(); openSongMenu(song); return; }
  if (act === "add") { if (rowHold.id === song.id) rowHold.id = ""; else openQuick([song.id]); return; }
  if (act === "fav") toggleFav(song);
  else if (act === "more") openSongMenu(song);
  else if (state.selecting) { togglePick(song.id); sel.anchor = sel.cursor = song.id; }
  else if (act === "artist") openArtist(song.artist);
  else tapPlay(song.id);
});
// ---------- usage notes for the PC (telemetry) ----------
let tel = Tel.fresh(), deviceId = "", telFileId = "";
document.addEventListener("click", (e) => { const b = e.target.closest?.("button[id], [role=tab][data-by]"); if (b) Tel.count(tel, b.id ? "btn:" + b.id : "tab:" + (b.dataset.by || "songs")); }, true);
addEventListener("error", (e) => Tel.error(tel, e.message || String(e.error || "error")));
addEventListener("unhandledrejection", (e) => Tel.error(tel, "promise: " + (e.reason?.message || String(e.reason || ""))));
async function sendUsage() {
  await settings.set("telemetry", tel);
  if (source === local || !$("telOn").checked || !deviceId) return;
  const names = new Map(state.all.map((s) => [habitKey(s), s]));
  const sum = listeningSummary(habits, (k) => names.get(k) || { artist: k.split("|")[0], title: k.split("|")[1] }, 10);
  const nice = (k) => { const s = names.get(k); return s ? `${s.title} · ${s.artist}` : k.replace("|", " · "); };
  const summary = { seconds: sum.seconds, songs: sum.songs.map(([k, sec]) => [nice(k), sec]), artists: sum.artists, skipped: sum.skipped.map(([k, sk, st]) => [nice(k), sk, st]) };
  const look = document.documentElement.dataset.size || (carLike() ? "car" : touchy() ? "touch" : "mouse");
  const r = Tel.report({ id: deviceId, name: deviceName, person: people.me?.name, source: source.name || (source === desktop ? "pc" : "drive"),
                         screen: `${innerWidth}x${innerHeight}`, look, ua: navigator.userAgent }, tel, summary);
  try {
    if (source === desktop) await fetch("api/telemetry", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(r), keepalive: true });
    else if (tokenValid(driveToken)) {
      const d = await api(); if (!drive.playerId) return;
      const dir = await d.folder(drive.playerId, "telemetry");
      telFileId = await d.put(dir, deviceId + ".json", JSON.stringify(r), "application/json", telFileId || "");
      await settings.set("telemetryFile", telFileId);
    }
  } catch (e) { /* next time */ }
}
setInterval(sendUsage, Tel.SEND_MINUTES * 60000);
document.addEventListener("visibilitychange", () => { if (document.hidden) sendUsage(); });
$("telOn").onchange = () => { settings.set("telemetryOn", $("telOn").checked); if ($("telOn").checked) sendUsage(); };
async function loadUsage() {
  let list; try { list = await (await fetch("api/tools/telemetry", { cache: "no-store" })).json(); } catch (e) { $("tStatus").textContent = e.message; return; }
  tools.usage = list.devices || []; renderTools();
}
function renderUsage() {
  const box = $("tList"), hm = (s) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : `${Math.round(s / 60)} min`);
  const when = (t) => new Date(t).toLocaleString();
  box.replaceChildren(...(tools.usage || []).map((r) => {
    const card = document.createElement("div"); card.className = "usageCard";
    const h = document.createElement("h3"); h.textContent = `${r.name}${r.person ? " · " + r.person : ""}`;
    const c = r.counts || {}, line = (t) => { const p = document.createElement("p"); p.className = "dim"; p.textContent = t; return p; };
    const peak = (r.hours || []).reduce((best, v, i, a) => (v > a[best] ? i : best), 0);
    const parts = [h, line(`${r.source} · ${r.look} · ${r.screen} · last sent ${when(r.sent)} · notes since ${when(r.since)}`),
      line(`Listened ${hm(r.listening?.seconds || 0)} · started ${c["play:start"] || 0}, finished ${c["play:complete"] || 0}, skipped ${c["play:skip"] || 0}` + ((r.hours || []).some((v) => v) ? ` · most around ${peak}:00` : ""))];
    const list = (title, rows) => { if (!rows.length) return; const b = document.createElement("b"); b.textContent = title; const ol = document.createElement("ol"); ol.className = "habitList";
      for (const t of rows) { const li = document.createElement("li"); li.textContent = t; ol.append(li); } parts.push(b, ol); };
    list("Most played", (r.listening?.songs || []).slice(0, 5).map(([n, s]) => `${n} (${hm(s)})`));
    list("Skipped often", (r.listening?.skipped || []).slice(0, 5).map(([n, sk, st]) => `${n} (${sk} of ${st})`));
    list("Used most", Object.entries(c).filter(([k]) => !k.startsWith("play:")).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => `${k.replace(/^btn:/, "").replace(/^swipe:/, "swipe ").replace(/^tab:/, "tab ")} ×${n}`));
    list("Errors", (r.errors || []).slice(-5).reverse().map((e) => `${e.m} (×${e.n}, last ${when(e.last)})`));
    card.append(...parts); return card;
  }));
  if (!(tools.usage || []).length) box.textContent = "No device has sent anything yet.";
}
// ---------- people: who is listening (profiles), my hearts, hidden songs, asking to delete ----------
const people = { list: [], policy: People.DEFAULT_POLICY, admin: false, me: null, fav: new Set(), hidden: new Set(), mine: null,
                 nameOf(id) { return this.list.find((p) => p.id === id)?.name || ""; } };
const favFilterNow = () => (People.ownHearts(people.policy, people.me?.id) ? state.favOnly || "mine" : "all");
const favFilterTest = () => { const f = favFilterNow(); return (s) => People.isFav(s, people.fav, f); };
/** The name sent with requests and uploads for the PC's activity log: the person, and the device. */
const whoBy = () => (people.me ? `${people.me.name} (${deviceName})` : deviceName);
function favOf(song) { return People.ownHearts(people.policy, people.me?.id) ? people.fav.has(song.file) : !!song.fav; }
function visibleSongs() { return people.me && people.hidden.size ? state.all.filter((s) => !people.hidden.has(s.file)) : state.all; }
function useMine(mine) {
  people.mine = mine; people.fav = new Set(mine?.fav || []); people.hidden = new Set(mine?.hidden || []);
}
async function profilesFile(name) {
  const d = await api(); if (!drive.playerId) return null;
  const f = await d.child(drive.playerId, name); return f ? d.json(f.id) : null;
}
/** Read who exists, the PC's rules and my own data. When that cannot be read, the device keeps who it was. */
async function loadPeople() {
  if (source === local) { people.list = []; people.me = null; people.read = false; useMine(null); showWho(); return; }
  const kept = await settings.get("profile", null), meId = kept?.id || "";
  let got = null;
  try {
    if (source === desktop) {
      const r = await fetch("api/profiles?me=" + encodeURIComponent(meId), { cache: "no-store" });
      got = r.ok ? await r.json() : null;
    } else {
      const d = await api();
      if (!drive.playerId) drive.playerId = (await d.child(cloud.folderId, PLAYER_DIR, true))?.id || null;   // the songs came from the copy on the device
      if (drive.playerId) {
        const top = await profilesFile("profiles.json");
        let mine = null;
        if (meId) { const dir = await d.child(drive.playerId, "profiles", true); if (dir) { const f = await d.child(dir.id, meId + ".json"); if (f) mine = await d.json(f.id); } }
        got = top ? { ...top, mine, admin: false } : { profiles: [], noFile: true, mine, admin: false };
      }
    }
  } catch (e) { got = null; }
  people.read = !!got && Array.isArray(got.profiles);
  const pending = await settings.get("profilePending", null);
  if (people.read) { people.list = got.profiles; people.policy = { ...People.DEFAULT_POLICY, ...(got.policy || {}) }; await settings.set("peopleKnown", { list: people.list, policy: people.policy }); }
  else if (!people.list.length) {                                               // signed out, offline or the PC is off: what this device saw last
    const known = await settings.get("peopleKnown", null);
    if (known) { people.list = known.list || []; people.policy = { ...People.DEFAULT_POLICY, ...(known.policy || {}) }; }
  }
  people.admin = !!got?.admin;
  const who = People.whoAmI(kept, got, pending);
  people.me = who.me;
  if (who.forget) await settings.set("profile", null);                           // removed on the PC
  if (people.me && !people.list.some((p) => p.id === people.me.id)) people.list = [...people.list, people.me];
  let mine = people.me ? People.mergeMine(got?.mine, pending?.profile === people.me.id ? pending : null) : null;
  if (people.me) for (const u of await settings.get("profileUnsent", [])) if (u.profile === people.me.id) mine = People.applyMine(mine, u.change);   // not sent yet: still mine
  useMine(mine);
  showWho();
  resendMine();
}
/**
 * Changes to my own data (a heart, a hidden song) that could not be sent are kept in "profileUnsent" and sent again by
 * themselves: at start, when the connection is back, when the page is looked at again. Until 2.29.0 they were only shown
 * as saved; nothing sent them again, and the next answer from the PC wiped them.
 */
let resending = false;
async function resendMine() {
  if (resending || source === local || (source === drive && !tokenValid(driveToken))) return;
  resending = true;
  try {
    for (let unsent = await settings.get("profileUnsent", []); unsent.length; unsent = await settings.get("profileUnsent", [])) {
      const u = unsent[0];
      await postMine(u.profile, u.change);
      await settings.set("profileUnsent", (await settings.get("profileUnsent", [])).slice(1));
      const was = await settings.get("profilePending", null);
      if (was && was.profile === u.profile) await settings.set("profilePending", { ...was, at: Date.now() });   // the PC has it from now, not from when the heart was given
    }
  } catch (e) { /* still no way through: next time */ }
  resending = false;
}
addEventListener("online", resendMine);
document.addEventListener("visibilitychange", () => { if (!document.hidden) resendMine(); });
/** Send one change of a person's own data to the PC: straight to it, or through the request box in Drive. Throws when it did not go. */
async function postMine(profile, change) {
  if (source === desktop) {
    const r = await fetch("api/profiles", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "change", profile, ...change }) });
    if (!r.ok) throw new Error((await r.json()).error || "not saved");
    return (await r.json()).mine;
  }
  await drive.drop([{ type: "change", profile, ...change }]);
  return null;
}
function showWho() {
  const chip = $("modeChip"); chip.querySelector(".who")?.remove();
  if (people.me) { const w = document.createElement("span"); w.className = "who"; w.textContent = People.initialOf(people.me.name); w.style.background = people.me.colour || "var(--accent)"; w.title = people.me.name; chip.prepend(w); }
}
/** Send a change to my own data: shown at once, kept on the device until the PC has it. */
async function sendMine(change) {
  if (!people.me) { openWho(); return false; }
  const next = People.applyMine(people.mine, change); useMine(next);
  await settings.set("profilePending", People.pendingMine(await settings.get("profilePending", null), people.me.id, next, Date.now()));
  const me = people.me.id, waiting = await settings.get("profileUnsent", []);
  try {
    if (waiting.length) throw new Error("earlier changes are still waiting");     // keep the order: this one goes after them
    const mine = await postMine(me, change);
    if (mine) { useMine(mine); await settings.set("profilePending", null); }
    return true;
  } catch (e) {
    await settings.set("profileUnsent", [...waiting, { profile: me, change, at: Date.now() }]);
    if (waiting.length) resendMine(); else toast("Saved on this device; the PC gets it later (" + e.message + ")");
    return true;
  }
}
function openWho() {
  $("whoList").replaceChildren(...people.list.map((p) => {
    const b = document.createElement("button"); b.className = "big whoPick"; b.type = "button";
    const i = document.createElement("span"); i.className = "who"; i.textContent = People.initialOf(p.name); i.style.background = p.colour || "var(--accent)";
    b.append(i, document.createTextNode(p.name)); b.setAttribute("aria-pressed", String(people.me?.id === p.id));
    b.onclick = () => chooseWho(p); return b;
  }));
  $("whoNew").value = "";
  // Not read (signed out, offline, PC off): adding a name now would make a second person of someone who exists.
  $("whoStatus").textContent = people.read ? "" : source === desktop ? "The PC did not answer, so the list may be incomplete. Try again in a moment."
    : "Sign in to Google Drive to see everyone and to add a new person." + (people.list.length ? " These are the people this device saw last." : "");
  const canAdd = people.read && (people.policy.allowNewProfiles || people.admin);
  $("whoNew").closest(".line").classList.toggle("hide", !canAdd);
  if (!$("whoDialog").open) $("whoDialog").showModal();
}
async function chooseWho(p) {
  people.me = p; await settings.set("profile", p); try { localStorage.setItem("profileAsked", "1"); } catch (e) { /* this visit */ }
  $("whoDialog").close(); await loadPeople(); refresh(false); renderSettings(); toast(`Hello ${p.name}`);
}
$("whoAdd").onclick = async () => {
  const name = $("whoNew").value.trim(); if (!name) { $("whoNew").focus(); return; }
  const id = People.newProfileId();
  try {
    let p = { id, name };
    if (source === desktop) {
      const r = await fetch("api/profiles", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "add", id, name }) });
      const got = await r.json(); if (!r.ok) throw new Error(got.error || "not saved"); p = got.profile;
    } else {
      await drive.drop([{ type: "change", profileNew: { id, name } }]);
      await settings.set("profilePending", { profile: id, newProfile: id, data: { fav: [], hidden: [] }, at: Date.now() });
    }
    await chooseWho(p);
  } catch (e) { $("whoStatus").textContent = e.message; }
};
$("whoNew").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("whoAdd").click(); } });
$("whoLater").onclick = () => { try { localStorage.setItem("profileAsked", "1"); } catch (e) { /* this visit */ } $("whoDialog").close(); };
$("whoChange").onclick = () => { $("setDialog").close(); openWho(); };
// remove: hide for me, or ask the PC to delete
let removing = [];
function askRemove(ids) {
  if (!people.me) { toast("Choose who is listening first"); openWho(); return; }
  removing = ids.filter((id) => state.byId.has(id)); if (!removing.length) return;
  $("rmWhat").textContent = removing.length === 1 ? `“${state.byId.get(removing[0]).title}”` : `${removing.length} songs`;
  $("removeDialog").showModal();
}
async function removeAs(kind) {
  $("removeDialog").close();
  const songs = removing.map((id) => state.byId.get(id)).filter(Boolean); removing = [];
  for (const s of songs) await sendMine(kind === "mark" ? { mark: { file: s.file, artist: s.artist, title: s.title } } : { hide: { file: s.file, on: true } });
  refresh(false);
  const what = songs.length === 1 ? songs[0].title : `${songs.length} songs`;
  toast(kind === "mark" ? `${what}: hidden for you; the PC decides` : `${what}: hidden for you`, { label: "Undo", run: async () => {
    for (const s of songs) await sendMine({ hide: { file: s.file, on: false } });
    refresh(false);
  } });
}
$("rmHide").onclick = () => removeAs("hide"); $("rmAsk").onclick = () => removeAs("mark"); $("rmCancel").onclick = () => $("removeDialog").close();
$("selRemove").onclick = () => selDo((ids) => askRemove(ids));
document.addEventListener("keydown", (e) => {
  if ((e.key === "Delete" || e.key === "Backspace") && state.selecting && state.picked.size && source !== local && !e.target.matches("input, select, textarea") && !document.querySelector("dialog[open]")) {
    e.preventDefault(); selDo((ids) => askRemove(ids));
  }
});
function renderPeopleSettings() {
  $("whoLine").classList.toggle("hide", source === local);
  $("whoName").textContent = people.me ? people.me.name : "nobody chosen";
  const files = [...people.hidden]; $("hiddenLine").classList.toggle("hide", !people.me || !files.length); $("hiddenN").textContent = String(files.length);
  $("hiddenList").replaceChildren(...files.map((f) => {
    const s = state.all.find((x) => x.file === f);
    return rowOf(s ? s.title : f.split("/").pop(), s ? s.artist : "", [button("Show", async () => { await sendMine({ hide: { file: f, on: false } }); renderPeopleSettings(); refresh(false); }, "Show again")]);
  }));
  $("peopleBox").classList.toggle("hide", !(source === desktop && people.admin));
  if (!people.admin) return;
  $("polFav").value = people.policy.favourites; $("polLists").value = people.policy.playlists; $("polNew").checked = !!people.policy.allowNewProfiles;
  $("pplList").replaceChildren(...people.list.map((p) => rowOf(p.name, p.id === people.me?.id ? "this device" : "", [
    button("Rename", async () => { const n = prompt("New name", p.name); if (n) { await peopleAdmin({ action: "rename", id: p.id, name: n }); } }, "Rename " + p.name),
    button("Remove", async () => { if (confirm(`Remove ${p.name}? Their own favourites and hidden songs go; shared playlists stay.`)) await peopleAdmin({ action: "remove", id: p.id }); }, "Remove " + p.name)])));
  if (!people.list.length) $("pplList").textContent = "Nobody yet. Each device asks who is listening the first time.";
}
async function peopleAdmin(body) {
  try { await postJson("api/profiles", body); } catch (e) { toast(e.message); }
  await loadPeople(); renderPeopleSettings(); refresh(false);
}
$("hiddenShow").onclick = () => $("hiddenList").classList.toggle("hide");
for (const [id, key] of [["polFav", "favourites"], ["polLists", "playlists"]]) $(id).onchange = () => peopleAdmin({ action: "policy", policy: { [key]: $(id).value } });
$("polNew").onchange = () => peopleAdmin({ action: "policy", policy: { allowNewProfiles: $("polNew").checked } });
// PC: songs marked for deletion, and the trash
async function loadMarked() {
  let d; try { d = await (await fetch("api/tools/deletions", { cache: "no-store" })).json(); } catch (e) { $("tStatus").textContent = e.message; return; }
  tools.marked = d; renderTools();
}
async function markedDo(body) {
  try { tools.marked = await postJson("api/tools/deletions", body); } catch (e) { toast(e.message); }
  renderTools(); await reload(); refresh(false);
}
function renderMarked() {
  const d = tools.marked || { marked: [], trash: [], keepDays: 30 };
  $("tTrashDays").textContent = String(d.keepDays);
  const when = (t) => (t || "").replace("T", " ").slice(0, 16);
  $("tList").replaceChildren(...d.marked.map((m) => rowOf(m.title ? `${m.title} · ${m.artist}` : m.file, `${m.by} asked · ${when(m.at)}`, [
    ...(m.id ? [button("▶", () => startFrom(m.id), "Listen")] : []),
    button("Keep", () => markedDo({ action: "keep", file: m.file }), "Keep " + m.file),
    Object.assign(button("Delete", () => markedDo({ action: "delete", file: m.file }), "Delete " + m.file), { className: "danger" })])));
  if (!d.marked.length) $("tList").textContent = "Nothing marked.";
  $("tTrash").replaceChildren(...d.trash.map((t) => rowOf(t.file.split("/").pop(), `deleted ${when(t.at)}`, [button("Restore", () => markedDo({ action: "restore", to: t.to }), "Restore " + t.file)])));
  if (!d.trash.length) $("tTrash").textContent = "Empty.";
}
// ---------- tiles: ⋮ lays four large actions over the picture ----------
const TILE_ACTS = [["tNext", "Play next", "playNext"], ["tQueue", "Add to queue", "queue"], ["tAdd", "Add to playlist", "listAdd"], ["tMenu", "More", "more"]];
function closeTileActions() { document.querySelector(".tileActs")?.remove(); }
function tileActions(row, song) {
  const open = row.querySelector(".tileActs"); closeTileActions(); if (open) return;
  const box = document.createElement("div"); box.className = "tileActs";
  for (const [act, label, icon] of TILE_ACTS) {
    const b = document.createElement("button"); b.className = "icon"; b.dataset.act = act; b.innerHTML = svg(icon); b.title = label; b.setAttribute("aria-label", `${label}: ${song.title}`);
    box.append(b);
  }
  row.append(box);
}
document.addEventListener("click", (e) => { if (!e.target.closest('.tileActs, .row.tile [data-act="more"]')) closeTileActions(); }, true);
scroller.addEventListener("scroll", closeTileActions, { passive: true });
// ---------- the letter rail: only the letters that occur, when the list is in A–Z order ----------
const lettersBox = $("letters"), letterBubble = $("letterBubble");
let letterMap = [];
const folderAlpha = () => !!ALPHA_SORTS[state.sort] || (FOLDERS_AZ.includes(state.groupBy) && state.sort !== "plays");
function updateLetters() {
  const folders = showingFolders(), field = ALPHA_SORTS[state.sort];
  const names = folders ? (folderAlpha() && state.groupBy !== "year" ? state.groups.map((g) => g.key) : []) : field ? state.shown.map((s) => s[field]) : [];
  letterMap = names.length >= LETTERS_FROM ? letterIndex(names) : [];
  const show = letterMap.length > 2 && !document.body.classList.contains("np");
  lettersBox.classList.toggle("hide", !show); document.body.classList.toggle("hasLetters", show);
  updateFast();
  if (!show) return;
  const r = scroller.getBoundingClientRect();
  lettersBox.style.top = r.top + 6 + "px"; lettersBox.style.height = Math.max(0, r.height - 12) + "px"; lettersBox.style.left = r.right - lettersBox.offsetWidth - 2 + "px";
  if (lettersBox.dataset.set !== letterMap.map((l) => l.letter).join("")) {
    lettersBox.dataset.set = letterMap.map((l) => l.letter).join("");
    lettersBox.replaceChildren(...letterMap.map((l) => { const s = document.createElement("span"); s.textContent = l.letter; return s; }));
    lettersBox.style.left = r.right - lettersBox.offsetWidth - 2 + "px";
  }
}
function letterAt(y) {
  const r = lettersBox.getBoundingClientRect(); if (!letterMap.length) return;
  const hit = letterMap[Math.max(0, Math.min(letterMap.length - 1, Math.floor(((y - r.top) / r.height) * letterMap.length)))];
  scroller.scrollTop = topOf(hit.index); draw();
  for (const s of lettersBox.children) s.classList.toggle("on", s.textContent === hit.letter);
  letterBubble.textContent = hit.letter; letterBubble.classList.remove("hide");
  letterBubble.style.top = Math.max(r.top, Math.min(r.bottom - 64, y - 32)) + "px"; letterBubble.style.left = r.left - 76 + "px";
}
lettersBox.addEventListener("pointerdown", (e) => { e.preventDefault(); lettersBox.setPointerCapture(e.pointerId); lettersBox.dataset.drag = "1"; letterAt(e.clientY); });
lettersBox.addEventListener("pointermove", (e) => { if (lettersBox.dataset.drag) letterAt(e.clientY); });
for (const ev of ["pointerup", "pointercancel"]) lettersBox.addEventListener(ev, () => { delete lettersBox.dataset.drag; letterBubble.classList.add("hide"); acted(); });
addEventListener("resize", () => requestAnimationFrame(updateLetters));
// ---------- the scroll handle: always there on long lists (where the letter rail is not), with a wide area to grab ----------
const fastBox = $("fastScroll"), fastThumb = fastBox.firstElementChild;
const FAST_FROM = 2.5;                           // shown when the list is this many screens long
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function fastLabel() {
  const g = grid(), i = Math.min(Math.floor(scroller.scrollTop / g.h) * g.cols, (showingFolders() ? state.groups.length : state.shown.length) - 1);
  if (i < 0) return "";
  if (showingFolders()) { const k = state.groups[i]?.key || ""; return state.groupBy === "year" ? k : ([...k.trim()][0] || "").toUpperCase(); }
  const s = state.shown[i]; if (!s) return "";
  const field = ALPHA_SORTS[state.sort];
  if (field) return ([...String(s[field] || "").trim()][0] || "#").toUpperCase();
  const when = (t) => { const d = new Date(t); return t ? `${MONTHS[d.getMonth()]} ${d.getFullYear()}` : ""; };
  if (state.sort === "added") return when(s.added);
  if (state.sort === "played") return when(s.lastPlayed);
  if (state.sort === "year") return s.year || "";
  if (state.sort === "plays") return `${s.plays || 0}×`;
  if (state.sort === "views") return s.views ? views(s.views) : "";
  return `${i + 1}`;
}
function updateFast() {
  const long = scroller.scrollHeight > scroller.clientHeight * FAST_FROM;
  const show = long && lettersBox.classList.contains("hide") && !document.body.classList.contains("np");
  fastBox.classList.toggle("hide", !show); document.body.classList.toggle("hasFast", show);
  if (!show) return;
  const r = scroller.getBoundingClientRect();
  Object.assign(fastBox.style, { top: r.top + 4 + "px", height: Math.max(0, r.height - 8) + "px", left: r.right - fastBox.offsetWidth + "px" });
  const room = fastBox.clientHeight - fastThumb.offsetHeight, max = scroller.scrollHeight - scroller.clientHeight;
  fastThumb.style.transform = `translateY(${max > 0 ? Math.round((scroller.scrollTop / max) * room) : 0}px)`;
}
let fastRaf = 0;
scroller.addEventListener("scroll", () => { if (!fastRaf) fastRaf = requestAnimationFrame(() => { fastRaf = 0; updateFast(); }); }, { passive: true });
function fastTo(y) {
  const r = fastBox.getBoundingClientRect(), share = Math.max(0, Math.min(1, (y - r.top - fastThumb.offsetHeight / 2) / (r.height - fastThumb.offsetHeight)));
  scroller.scrollTop = share * (scroller.scrollHeight - scroller.clientHeight); draw(); updateFast();
  const label = fastLabel();
  letterBubble.classList.toggle("hide", !label); letterBubble.textContent = label; letterBubble.classList.toggle("wide", label.length > 2);
  letterBubble.style.top = Math.max(r.top, Math.min(r.bottom - 64, y - 32)) + "px"; letterBubble.style.left = r.left - letterBubble.offsetWidth - 12 + "px";
}
fastBox.addEventListener("pointerdown", (e) => { e.preventDefault(); fastBox.setPointerCapture(e.pointerId); fastBox.dataset.drag = "1"; fastTo(e.clientY); });
fastBox.addEventListener("pointermove", (e) => { if (fastBox.dataset.drag) fastTo(e.clientY); });
for (const ev of ["pointerup", "pointercancel"]) fastBox.addEventListener(ev, () => { delete fastBox.dataset.drag; letterBubble.classList.add("hide"); acted(); });
// ---------- a touch screen that calls itself a mouse (some car browsers): the first real touch switches to touch sizes ----------
try { if (localStorage.getItem("touchSeen")) document.documentElement.dataset.touch = "1"; } catch (e) { /* private mode */ }
document.addEventListener("touchstart", () => {
  if (document.documentElement.dataset.touch) return;
  document.documentElement.dataset.touch = "1"; try { localStorage.setItem("touchSeen", "1"); } catch (e) { /* this visit only */ }
  requestAnimationFrame(() => { readRow(); refreshHeights(); draw(true); });
}, { capture: true, passive: true });
// ---------- a tap that lands just beside a button counts for that button (the nearest one) ----------
const HIT_SLOP_PX = 12;
document.addEventListener("click", (e) => {
  if (!e.isTrusted || e.target.closest("button, a, input, select, textarea, label, summary, canvas")) return;
  const zone = e.target.closest("footer, header, .bar, #selBar, #rows .row:not(.tile), dialog"); if (!zone) return;
  let best = null, bestD = HIT_SLOP_PX + 1;
  for (const b of zone.querySelectorAll("button:not([disabled])")) {
    const r = b.getBoundingClientRect(); if (!r.width || b.closest(".hide")) continue;
    const dx = Math.max(r.left - e.clientX, 0, e.clientX - r.right), dy = Math.max(r.top - e.clientY, 0, e.clientY - r.bottom), d = Math.hypot(dx, dy);
    if (d < bestD) { best = b; bestD = d; }
  }
  if (best) { e.stopPropagation(); e.preventDefault(); best.click(); }
}, true);
// ---------- slips: a tap right after scrolling, a swipe or another control does not start a song ----------
let lastAction = 0;
const acted = () => { lastAction = Date.now(); };
document.addEventListener("click", (e) => { if (e.target.closest?.("button, a, input, select, summary, label") && !e.target.closest("#rows .row > .text, #rows .row > .cover")) acted(); }, true);
for (const dlg of document.querySelectorAll("dialog")) dlg.addEventListener("close", acted);
function tapPlay(id) {
  if (!tapCounts(Date.now(), lastScroll, lastAction)) return;        // a slip: nothing happens
  startFrom(id);
}
async function updateCount() {
  const n = state.all.length, shown = state.shown.length;
  const songs = n === shown ? `${n} song${n === 1 ? "" : "s"}` : `${shown} of ${n}`;
  const part = showingFolders() ? `${state.groups.length} ${GROUPS[state.groupBy].toLowerCase()}` + (n === shown ? "" : ` · ${songs}`) : songs;
  // short on screen; where the songs are is on the mode chip, and in this tooltip
  $("count").textContent = part;
  if (source === desktop) { $("count").title = part + " · on this PC"; return; }
  if (source === drive) { $("count").title = part + " · in Google Drive" + (cloud.folderName ? " (" + cloud.folderName + ")" : ""); return; }
  const { used, quota } = await space();
  $("count").title = part + (used ? ` · ${size(used)} used` + (quota ? ` of ${size(quota)}` : "") : "");
}

// ---------- artist and playlist views ----------
function showArtist(artist) {
  state.artist = artist; state.playlistId = ""; scroller.scrollTop = 0; refresh(false);
}
function showPlaylist(id) {
  state.playlistId = id; state.artist = ""; scroller.scrollTop = 0; refresh(false);
}
$("bClose").onclick = () => {
  if (state.artist || state.playlistId) { state.artist = ""; state.playlistId = ""; } else state.group = null;
  scroller.scrollTop = 0; refresh(false); slideRows(-1);                 // back: the list returns from the left
};
$("bPlay").onclick = () => { if (state.shown.length) { if (state.shuffle) toggleShuffle(); startFrom(state.shown[0].id); } };
$("bShuffle").onclick = () => {
  if (!state.shown.length) return;
  if (!state.shuffle) toggleShuffle();
  startFrom(state.shown[Math.floor(Math.random() * state.shown.length)].id);
};
$("bMore").onclick = () => {
  const pl = currentList();
  if (pl && pl.station) openStationMenu(); else if (pl) openPlaylistMenu(pl); else if (state.groupBy === "folder" && state.group !== null) openFolderRule(state.group);
};
// ---------- a folder decides language and genre (kept by the PC) ----------
function openFolderRule(folder) {
  const songs = state.all.filter((s) => groupKey(s, "folder") === folder), first = songs[0];
  $("fdTitle").textContent = folder === "Main folder" ? "Main folder" : folder.split("/").pop();
  $("fdLang").replaceChildren(new Option("Not set (worked out per song)", ""), ...[...$("langFilter").options].filter((o) => o.value && o.value !== "?").map((o) => new Option(o.value, o.value)));
  $("fdLang").value = first && first.langSource === "folder" ? (first.langs || [])[0] || "" : "";
  const genres = [...new Set(state.all.map((s) => s.genre).filter(Boolean))].sort();
  $("fdGenres").replaceChildren(...genres.map((g) => new Option(g, g)));
  $("fdGenre").value = ""; $("fdStatus").textContent = `${songs.length} songs here.`;
  $("fdSave").onclick = async () => {
    const rule = { folder: folder === "Main folder" ? "" : folder, lang: $("fdLang").value, genre: $("fdGenre").value.trim() };
    if (!rule.folder) { $("fdStatus").textContent = "The main folder holds everything; choose a folder inside it."; return; }
    try {
      if (source === desktop) await postJson("api/folders/rule", rule);
      else if (first) await source.change(first, { folderRule: rule });
      $("folderDialog").close(); toast(source === drive ? "Saved. Your PC applies it when it next reads the request box." : "Saved for this folder");
      if (source === desktop) await reload();
    } catch (e) { $("fdStatus").textContent = "Could not save: " + e.message; }
  };
  $("folderDialog").showModal();
}

// ---------- playlists ----------
/** A new playlist: mine, shared as the PC's rules say. */
function makeList(list, id, name) {
  const out = playlists.create(list, id, name);
  return people.me ? out.map((p) => (p.id === id ? { ...p, owner: people.me.id, share: People.newShare(people.policy) } : p)) : out;
}
const canSeeList = (pl) => People.canSee(pl, people.me?.id || "", people.admin);
const canEditList = (pl) => People.canEdit(pl, people.me?.id || "", people.admin);
/**
 * Playlists are never written from memory as a whole (listsync.js, liststore.js): a change becomes small steps that are kept
 * on the device until they are in the stored playlists, and other devices' changes are taken in when they are seen.
 */
const listStore = createListStore({
  settings, source: () => source, device: () => whoBy(),
  show(lists, outside, status) {
    state.lists = lists; showListState(status);
    if (!outside) return;
    if (state.playlistId && state.playlistId !== STATION_ID && !lists.some((p) => p.id === state.playlistId)) state.playlistId = "";   // deleted on another device
    refresh(false);
    if ($("listsDialog").open) renderLists();
  },
  say: (text) => toast(text),
});
const saveLists = (list) => listStore.save(list);
async function loadLists() {
  const failed = await listStore.load();
  if (failed && state.all.length && !(source === drive && !tokenValid(driveToken))) toast("Playlists could not be read (" + failed.message + "). Showing the ones this device saw last.");
}
/** What is waiting, where the person looks: a dot on the Playlists button, a line in the playlist window and in Settings. */
function showListState({ waiting, read }) {
  const text = waiting ? `${waiting} playlist change${waiting === 1 ? "" : "s"} not saved yet. Kept on this device and sent by itself.`
    : !read ? "The playlists could not be read yet. Nothing is written until they are." : "";
  $("lists").classList.toggle("waiting", !!waiting);
  $("lists").title = waiting ? `Playlists (${waiting} change${waiting === 1 ? "" : "s"} not saved yet)` : "Playlists";
  $("plWaiting").textContent = text; $("plWaiting").classList.toggle("hide", !text);
  $("listState").textContent = text || "Every playlist change is saved.";
}
const LIST_POLL_MS = { desktop: 15000, drive: 45000 };
/** Look for playlist changes from other devices, and send what is waiting. Never while the page is hidden. */
function pollLists() { if (!document.hidden && source !== local) listStore.poll(); }
addEventListener("online", pollLists);

// ---------- going back: versions of the playlists and deleted playlists (Settings) ----------
const whenText = (t) => new Date(t).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const WHY_TEXT = { day: "before the first change that day", combine: "before changes from two devices were combined", restore: "before going back to an earlier version" };
async function openRestore() {
  const dl = $("rsDeleted"), vs = $("rsVersions");
  dl.replaceChildren(); vs.replaceChildren(); $("rsStatus").textContent = "Reading…"; $("rsDeletedHead").classList.add("hide"); $("restoreDialog").showModal();
  let safety;
  try { safety = await listStore.safety(); } catch (e) { $("rsStatus").textContent = "Could not be read: " + e.message; return; }
  $("rsStatus").textContent = "";
  const row = (title, sub, label, run) => {
    const r = document.createElement("div"); r.className = "rsRow";
    const t = document.createElement("div"); const b = document.createElement("b"); b.textContent = title; const sm = document.createElement("small"); sm.textContent = sub; t.append(b, sm);
    const go = document.createElement("button"); go.type = "button"; go.textContent = label; go.onclick = run;
    r.append(t, go); return r;
  };
  const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  $("rsDeletedHead").classList.toggle("hide", !safety.deleted.length);
  for (const d of safety.deleted) {
    dl.append(row(String(d.list.name || "Playlist"), `${count((d.list[source.listsKey] || []).length, "song")} · deleted ${whenText(d.at)}${d.device ? " on " + d.device : ""}`, "Bring back", async () => {
      $("restoreDialog").close(); const ok = await listStore.bringBack(d.list); refresh(false); toast(ok ? `Back: ${d.list.name}` : `${d.list.name} comes back when the playlists can be saved`);
    }));
  }
  if (!safety.versions.length) { const p = document.createElement("p"); p.className = "dim"; p.textContent = "No earlier version yet. One is kept before the first playlist change of each day."; vs.append(p); }
  for (const v of safety.versions) {
    vs.append(row(whenText(v.at), `${count(v.lists.length, "playlist")} · ${WHY_TEXT[v.why] || "kept"}${v.device ? " on " + v.device : ""}`, "Restore", async () => {
      if (!confirm(`Go back to the playlists of ${whenText(v.at)}? The playlists as they are now are kept as a version first.`)) return;
      $("restoreDialog").close();
      try { const ok = await listStore.restore(v.lists); refresh(false); toast(ok ? "Playlists restored" : "The playlists go back when they can be saved"); }
      catch (e) { toast("Not restored: " + e.message); }
    }));
  }
}
$("listRestore").onclick = openRestore;
$("rsClose").onclick = () => $("restoreDialog").close();

function renderLists() {
  const box = $("plList"); box.replaceChildren();
  if (!state.lists.length) { const p = document.createElement("p"); p.className = "dim"; p.textContent = "No playlists yet. Name one below."; box.append(p); }
  const seen = state.lists.filter(canSeeList), me = people.me?.id;
  const groups = me ? [["Mine", seen.filter((p) => p.owner === me)], ["Shared", seen.filter((p) => p.owner !== me)]] : [["", seen]];
  for (const [head, group] of groups) {
  if (head && group.length) { const h = document.createElement("h3"); h.textContent = head; box.append(h); }
  for (const pl of group) {
    const row = document.createElement("div"); row.className = "plRow";
    const open = document.createElement("button"); open.className = "plOpen";
    const nm = document.createElement("b"); nm.textContent = `${pl.icon ? pl.icon + "  " : ""}${pl.name}`;
    const cnt = document.createElement("small"); cnt.textContent = `${pl.ids.length} song${pl.ids.length === 1 ? "" : "s"}`;
    open.append(nm, cnt);
    open.onclick = () => { $("listsDialog").close(); showPlaylist(pl.id); };
    if (pl.owner && pl.owner !== people.me?.id) open.title = (people.nameOf(pl.owner) || "Someone") + "'s playlist";
    const more = document.createElement("button"); more.className = "icon"; more.innerHTML = svg("more"); more.setAttribute("aria-label", "More for " + pl.name);
    more.onclick = () => { $("listsDialog").close(); openPlaylistMenu(pl); };
    row.append(open, more); box.append(row);
  }
  }
}
$("lists").onclick = () => { renderLists(); $("plName").value = ""; $("listsDialog").showModal(); };
$("plClose").onclick = () => $("listsDialog").close();
$("plCreate").onclick = async () => {
  const name = $("plName").value.trim(); if (!name) { $("plName").focus(); return; }
  await saveLists(makeList(state.lists, newId(), name)); $("plName").value = ""; renderLists();
};
function openPlaylistMenu(pl) {
  state.menuList = pl.id; $("pdIcon").value = pl.icon || "";
  $("pdIcons").replaceChildren(...LIST_ICONS.map((ic) => { const b = document.createElement("button"); b.type = "button"; b.textContent = ic; b.setAttribute("aria-pressed", String(pl.icon === ic)); b.onclick = () => setListIcon(ic); return b; }));
  $("pdTitle").textContent = pl.name; $("pdName").value = pl.name;
  $("pdKeep").classList.toggle("hide", source !== drive);
  const mineOrAdmin = people.admin || (people.me && (!pl.owner || pl.owner === people.me.id)), edit = canEditList(pl);
  $("pdOwner").textContent = pl.owner ? (pl.owner === people.me?.id ? "Your playlist" : `${people.nameOf(pl.owner) || "Someone"}'s playlist`) + (pl.share ? " · " + People.SHARES[pl.share] : "") : "";
  for (const id of ["pdName", "pdRename", "pdDelete", "pdIcon", "pdIconOff"]) $(id).disabled = !edit;
  $("pdIcons").classList.toggle("hide", !edit);
  $("pdShareLine").classList.toggle("hide", !(people.me && mineOrAdmin && pl.owner));
  $("pdShare").replaceChildren(...People.sharesAllowed(people.policy).concat(pl.share && !People.sharesAllowed(people.policy).includes(pl.share) ? [pl.share] : [])
    .map((v) => new Option(People.SHARES[v], v, false, v === (pl.share || "all"))));
  $("plDialog").showModal();
}
async function setListIcon(icon) {
  await saveLists(playlists.setIcon(state.lists, state.menuList, icon));
  const pl = state.lists.find((p) => p.id === state.menuList); if (pl) openPlaylistMenu(pl);
  refresh(false);
}
$("pdIcon").onchange = () => setListIcon($("pdIcon").value);
$("pdShare").onchange = async () => { await saveLists(state.lists.map((p) => (p.id === state.menuList ? { ...p, share: $("pdShare").value } : p))); toast(People.SHARES[$("pdShare").value]); };
$("pdIconOff").onclick = () => setListIcon("");
$("pdClose").onclick = () => $("plDialog").close();
$("pdRename").onclick = async () => { await saveLists(playlists.rename(state.lists, state.menuList, $("pdName").value)); $("pdTitle").textContent = $("pdName").value.trim() || $("pdTitle").textContent; refresh(false); };
$("pdDelete").onclick = async () => {
  const pl = state.lists.find((p) => p.id === state.menuList); $("plDialog").close();
  if (!pl || !confirm(`Delete the playlist "${pl.name}"? Its songs stay in the library.`)) return;
  const whole = source.listsTo([pl])[0];
  await saveLists(playlists.remove(state.lists, pl.id));
  if (state.playlistId === pl.id) state.playlistId = "";
  refresh(false);
  toast("Playlist deleted", { label: "Undo", run: async () => { await listStore.bringBack(whole); refresh(false); } });
};
$("pdExport").onclick = () => {
  const pl = state.lists.find((p) => p.id === state.menuList); if (!pl) return;
  const songs = pl.ids.map((id) => state.byId.get(id)).filter(Boolean);
  download(pl.name.replace(/[\\/:*?"<>|]+/g, " ").trim() + ".m3u8", m3u(songs), "audio/x-mpegurl");
  toast("Saved. Put the file in the music folder next to the songs to use it in other players.");
};
// ---------- adding to playlists: the ones used last are one tap away ----------
const QUICK_LISTS = 4, LIST_SEARCH_FROM = 8;
let listUse = {};
const holds = (pl, ids) => ids.every((id) => pl.ids.includes(id));
const what = (ids) => (ids.length === 1 ? (state.byId.get(ids[0])?.title || "") : `${ids.length} songs`);
/** Add to a playlist (or take out when all are in it already), remember the use, offer Undo. */
async function toggleInList(listId, ids, { stay } = {}) {
  const pl = state.lists.find((p) => p.id === listId); if (!pl || !ids.length) return;
  const before = pl.ids, out = holds(pl, ids);
  let next = state.lists;
  if (out) for (const id of ids) next = playlists.take(next, listId, id); else next = playlists.add(next, listId, ids);
  await saveLists(next);
  if (!out) { listUse = noteUse(listUse, listId); settings.set("playlistUse", listUse); }
  toast(out ? `Taken out of ${pl.name}` : `Added to ${pl.name}`, { label: "Undo", run: async () => {
    await saveLists(state.lists.map((p) => (p.id === listId ? { ...p, ids: before } : p))); refresh(false); } });
  refresh(false);
}
/** The one sheet for playlists: every playlist with a tick (tap to add or take out; it stays open), newest use first, and a new one. */
function openQuick(ids) {
  ids = ids.filter((id) => state.byId.has(id)); if (!ids.length) return;
  state.addIds = ids; $("qkInfo").textContent = what(ids);
  $("qkNewRow").classList.add("hide"); $("qkName").value = "";
  renderQuick();
  if (!$("quickDialog").open) $("quickDialog").showModal();
}
function renderQuick() {
  const ids = state.addIds, q = fold($("qkSearch").value.trim());
  $("qkSearch").classList.toggle("hide", state.lists.length <= LIST_SEARCH_FROM);
  $("qkList").replaceChildren(...rankLists(state.lists.filter((p) => canSeeList(p) && canEditList(p)), listUse).map((id) => state.lists.find((p) => p.id === id)).filter((pl) => !q || fold(pl.name).includes(q)).map((pl) => {
    const inIt = holds(pl, ids), some = !inIt && ids.some((id) => pl.ids.includes(id));
    const b = document.createElement("button"); b.type = "button"; b.className = "qkRow"; b.setAttribute("role", "checkbox"); b.setAttribute("aria-checked", inIt ? "true" : some ? "mixed" : "false");
    const art = document.createElement("span"); art.className = "qkArt"; const first = state.byId.get(pl.ids[0]);
    if (pl.icon) { art.textContent = pl.icon; art.classList.add("emoji"); }
    else if (first) Promise.resolve(source.coverUrl(first)).then((u) => { if (u) art.style.backgroundImage = `url("${u}")`; }).catch(() => {});
    const text = document.createElement("span"); text.className = "qkText";
    const name = document.createElement("b"); name.textContent = pl.name; const n = document.createElement("small"); n.textContent = `${pl.ids.length} song${pl.ids.length === 1 ? "" : "s"}`;
    text.append(name, n); const tick = document.createElement("span"); tick.className = "qkTick";
    b.append(art, text, tick);
    b.onclick = async () => { await toggleInList(pl.id, ids); renderQuick(); };
    return b;
  }));
  $("qkEmpty").classList.toggle("hide", state.lists.length > 0);
}
$("qkSearch").oninput = renderQuick;
$("qkNew").onclick = () => { $("qkNewRow").classList.toggle("hide"); if (!$("qkNewRow").classList.contains("hide")) $("qkName").focus(); };
async function quickCreate() {
  const name = $("qkName").value.trim(); if (!name) return;
  const id = newId(); await saveLists(playlists.add(makeList(state.lists, id, name), id, state.addIds));
  listUse = noteUse(listUse, id); settings.set("playlistUse", listUse);
  $("qkName").value = ""; $("qkNewRow").classList.add("hide"); renderQuick(); refresh(false); toast(`Added to ${name}`);
}
$("qkCreate").onclick = quickCreate;
$("qkName").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); quickCreate(); } });
$("qkDone").onclick = () => $("quickDialog").close();
/** A long press on + adds to the playlist used last, without a window. */
async function addToLast(ids) {
  const last = rankLists(state.lists.filter((p) => canSeeList(p) && canEditList(p)), listUse)[0];
  if (!last) { openQuick(ids); return; }
  const pl = state.lists.find((p) => p.id === last);
  if (holds(pl, ids)) { toast(`Already in ${pl.name}`); return; }
  navigator.vibrate?.(15); toggleInList(last, ids);
}
function holdButton(el, ids, short) {
  let timer = 0, held = false;
  el.addEventListener("pointerdown", () => { held = false; timer = setTimeout(() => { held = true; addToLast(ids()); }, LONG_PRESS_MS); });
  for (const ev of ["pointerup", "pointerleave", "pointercancel"]) el.addEventListener(ev, () => clearTimeout(timer));
  el.addEventListener("click", (e) => { if (held) { e.stopPropagation(); e.preventDefault(); held = false; return; } short(); });
}
$("npAdd").innerHTML = svg("plus");
holdButton($("npAdd"), () => (state.current ? [state.current] : []), () => state.current && openQuick([state.current]));
rowsBox.addEventListener("pointerdown", (e) => {
  const b = e.target.closest('[data-act="add"]'); if (!b) return;
  const id = b.closest(".row").dataset.id;
  rowHold.timer = setTimeout(() => { rowHold.id = id; addToLast([id]); }, LONG_PRESS_MS);
});
for (const ev of ["pointerup", "pointercancel", "pointerleave"]) rowsBox.addEventListener(ev, () => {
  clearTimeout(rowHold.timer);
  if (rowHold.id) setTimeout(() => { rowHold.id = ""; }, TAP_GUARD_MS);      // the click that ends a hold may never come (the row was redrawn)
});
const rowHold = { timer: 0, id: "" };
function openAddTo(ids) {
  state.addIds = ids;
  $("atInfo").textContent = what(ids);
  const search = state.lists.length > LIST_SEARCH_FROM; $("atSearch").classList.toggle("hide", !search); $("atSearch").value = "";
  const draw = () => {
    const q = fold($("atSearch").value.trim());
    const box = $("atList"); box.replaceChildren();
    for (const id of rankLists(state.lists, listUse)) {
      const pl = state.lists.find((p) => p.id === id); if (q && !fold(pl.name).includes(q)) continue;
      const inIt = holds(pl, ids), b = document.createElement("button"); b.className = "big"; b.setAttribute("aria-pressed", String(inIt));
      b.textContent = `${inIt ? "✓ " : ""}${pl.icon ? pl.icon + " " : ""}${pl.name} (${pl.ids.length} song${pl.ids.length === 1 ? "" : "s"})`; b.title = inIt ? "Tap to take out" : "Tap to add";
      b.onclick = async () => { $("addToDialog").close(); await toggleInList(id, ids); };
      box.append(b);
    }
  };
  $("atSearch").oninput = draw; draw();
  $("atName").value = "";
  $("addToDialog").showModal();
}
$("atClose").onclick = () => $("addToDialog").close();
$("atCreate").onclick = async () => {
  const name = $("atName").value.trim(); if (!name) { $("atName").focus(); return; }
  const id = newId();
  await saveLists(playlists.add(makeList(state.lists, id, name), id, state.addIds));
  $("addToDialog").close(); toast("Added to " + name); refresh(false);
};

// ---------- favourites and the song menu ----------
function showNowFav() {
  const song = state.byId.get(state.current), on = !!(song && favOf(song));
  $("npFav").innerHTML = svg(on ? "heart" : "heartOff"); $("npFav").setAttribute("aria-pressed", String(on));
  $("npFav").setAttribute("aria-label", on ? "Remove from favourites" : "Add to favourites"); $("npFav").disabled = !song;
}
$("npFav").onclick = () => { const s = state.byId.get(state.current); if (s) toggleFav(s); };
async function toggleFav(song) {            // shown at once; put back if it could not be saved
  if (People.ownHearts(people.policy, people.me?.id)) {             // my own heart
    await sendMine({ fav: { file: song.file, on: !people.fav.has(song.file) } }); draw(true); showNowFav();
    if (state.favOnly) refresh(false);
    return;
  }
  await toggleSharedFav(song);
}
async function toggleSharedFav(song) {
  const was = !!song.fav;
  song.fav = !was; draw(true); showNowFav();
  if (!(await change(song, { fav: !was }))) { song.fav = was; draw(true); showNowFav(); return; }
  if (state.favOnly) refresh(false);
}
function openSongMenu(song) {
  state.menuFor = song.id;
  $("sdTitle").textContent = song.title;
  $("sdInfo").textContent = [song.artist, song.album, song.year, song.genre, (song.langs || []).join(" / "), song.duration ? clock(song.duration) : "",
                             size(song.size), song.plays ? `played ${song.plays}×` : "", song.views ? `${views(song.views)} views online` + (song.viewsChecked ? ` (${dayOf(song.viewsChecked)})` : "") : "",
                             song.uploaded ? `online since ${dateOf(song.uploaded)}` : "", typeof song.lufs === "number" ? `${song.lufs.toFixed(1)} LUFS` : ""].filter(Boolean).join(" · ");
  const earlier = viewHistoryText(song);
  $("sdViews").textContent = earlier; $("sdViews").classList.toggle("hide", !earlier);
  $("sdSource").classList.toggle("hide", !song.source);
  $("sdStation").textContent = station.seed === song.id ? "Stop the station" : "Start a station from this song";
  $("sdKind").textContent = kindNow(song) === "long" ? "This is a song, not a long item" : "This is a long item (lecture, podcast)";
  $("sdKind").classList.toggle("hide", kindNow(song) === "video");
  $("sdStationNew").classList.toggle("hide", !find.canCollect);
  $("sdArtist").classList.toggle("hide", !song.artist || state.artist === song.artist);
  $("sdTake").classList.toggle("hide", !currentList());
  $("sdRemove").classList.toggle("hide", source !== local);
  $("sdHide").classList.toggle("hide", source === local);
  const both = People.ownHearts(people.policy, people.me?.id) && People.sharedHearts(people.policy, people.me?.id);
  $("sdFavAll").classList.toggle("hide", !both); $("sdFavAll").textContent = song.fav ? "Not a favourite for everyone" : "Favourite for everyone";
  $("sdKeep").classList.toggle("hide", source !== drive);
  $("sdEdit").classList.toggle("hide", source !== desktop);
  $("sdReveal").classList.toggle("hide", !(source === desktop && tools.places));
  $("sdArtist").textContent = song.artist ? `${song.artist}: songs and more` : "This artist";
  $("sdKeep").textContent = kept.has(song.id) ? "Remove the copy on this device" : "Keep on this device";
  $("songDialog").showModal();
}
$("sdClose").onclick = () => $("songDialog").close();
// ---------- choosing a cover: from the music catalogue or a picture of one's own, on every device ----------
const coverBust = {};                      // PC: song id → time a new cover was stored (so the browser asks again)
let coverPick = {};                        // Drive: song id → picture chosen here, shown until the PC has stored it
let coverFor = null;
function openCover(song) {
  coverFor = song; $("cvFor").textContent = [song.title, song.artist].filter(Boolean).join(" · ");
  $("cvQuery").value = [song.artist, song.album || song.title].filter(Boolean).join(" "); $("cvGrid").replaceChildren(); $("cvStatus").textContent = "";
  $("coverDialog").showModal(); searchCovers();
}
async function searchCovers() {
  const q = $("cvQuery").value.trim(); if (!q) return;
  $("cvStatus").textContent = "Looking…";
  try {
    let found;
    if (source === desktop) { const r = await fetch("api/cover/search?q=" + encodeURIComponent(q)); found = await r.json(); if (!r.ok) throw new Error(found.error || r.status); }
    else {
      const data = await getJson(catalogueUrl(q, "all", "", COVER_SEARCH_N)), seen = new Set();
      found = (data.results || []).filter((r) => r.artworkUrl100 && !seen.has(r.artworkUrl100) && seen.add(r.artworkUrl100))
        .map((r) => ({ url: r.artworkUrl100.replace(/\/\d+x\d+bb\./, `/${COVER_SEND_PX}x${COVER_SEND_PX}bb.`), thumb: r.artworkUrl100.replace(/\/\d+x\d+bb\./, "/300x300bb."),
                       album: r.collectionName || "", year: String(r.releaseDate || "").slice(0, 4) }));
    }
    $("cvGrid").replaceChildren(...found.map((c) => {
      const b = document.createElement("button"); b.type = "button"; b.className = "cvPick"; b.title = [c.album, c.year].filter(Boolean).join(" · ");
      const img = new Image(); img.loading = "lazy"; img.alt = c.album || "Cover"; img.src = c.thumb;
      const cap = document.createElement("span"); cap.textContent = c.album || ""; b.append(img, cap);
      b.onclick = () => useCover({ url: c.url }); return b;
    }));
    $("cvStatus").textContent = found.length ? "Tap a cover to use it." : "No covers found. Try other words, or use a picture of your own.";
  } catch (e) { $("cvStatus").textContent = "Could not search: " + e.message; }
}
/** A picture as a square JPEG of at most COVER_SEND_PX, as base64 (and a Blob). */
async function squarePicture(blob) {
  const bmp = await createImageBitmap(blob), side = Math.min(bmp.width, bmp.height), out = Math.min(side, COVER_SEND_PX);
  const c = document.createElement("canvas"); c.width = c.height = out;
  c.getContext("2d").drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, out, out);
  let q = 0.88, jpg;
  do { jpg = await new Promise((r) => c.toBlob(r, "image/jpeg", q)); q -= 0.12; } while (jpg.size > COVER_SEND_BYTES && q > 0.4);
  const b64 = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(",")[1]); fr.readAsDataURL(jpg); });
  return { blob: jpg, b64 };
}
async function useCover(pick) {
  const song = coverFor; if (!song) return;
  $("cvStatus").textContent = "Saving…";
  try {
    if (source === desktop) {
      const body = pick.url ? { url: pick.url } : { data: (await squarePicture(pick.blob)).b64, mime: "image/jpeg" };
      const r = await fetch(`api/song/${encodeURIComponent(song.id)}/cover`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const a = await r.json(); if (!r.ok) throw new Error(a.error || r.status);
      coverBust[song.id] = Date.now(); song.noCover = false;
    } else if (source === drive) {
      if (pick.url) { await source.change(song, { coverUrl: pick.url }); coverPick[song.id] = pick.url; }
      else { const sq = await squarePicture(pick.blob); await source.change(song, { cover: sq.b64 }); coverPick[song.id] = "data:image/jpeg;base64," + sq.b64; }
      settings.set("coverPick", coverPick);
    } else {
      const blob = pick.url ? await (await fetch(pick.url)).blob() : (await squarePicture(pick.blob)).blob;
      await covers.put(song.id, await thumbnail({ data: new Uint8Array(await blob.arrayBuffer()), mime: blob.type || "image/jpeg" }));
      song.hasCover = true; await songStore.put(song);
      if (coverUrls.has(song.id)) { URL.revokeObjectURL(coverUrls.get(song.id)); coverUrls.delete(song.id); }
    }
    shownCovers.delete(song.id); coverUrls.delete("d:" + song.id);
    $("coverDialog").close(); draw(true); if (state.current === song.id) showNowPlaying(song);
    toast(source === drive ? "Cover chosen. Your PC puts it into the file." : "Cover changed");
  } catch (e) { $("cvStatus").textContent = "Could not use it: " + e.message + (source === local && pick.url ? ". Try a picture of your own." : ""); }
}
$("cvGo").onclick = searchCovers;
$("cvQuery").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); searchCovers(); } });
$("cvFile").onchange = () => { const f = $("cvFile").files[0]; $("cvFile").value = ""; if (f) useCover({ blob: f }); };
$("sdCover").onclick = () => { const s = state.byId.get(state.menuFor); $("songDialog").close(); if (s) openCover(s); };
{ // hold the big cover to change it
  let t = 0, at = null;
  $("npCover").addEventListener("pointerdown", (e) => { at = [e.clientX, e.clientY]; if (panel.open && state.current) t = setTimeout(() => {
    if (swipe && (swipe.mode || swipe.drag)) return;           // the finger is swiping songs, not holding the cover
    navigator.vibrate?.(15); openCover(state.byId.get(state.current)); }, LONG_PRESS_MS + 150); });
  $("npCover").addEventListener("pointermove", (e) => { if (at && Math.hypot(e.clientX - at[0], e.clientY - at[1]) > SWIPE_START) clearTimeout(t); });
  for (const ev of ["pointerup", "pointerleave", "pointercancel"]) $("npCover").addEventListener(ev, () => clearTimeout(t));
}
// ---------- labels: own folders such as Slow, Sad, Wedding, Punjabi · Pakistan ----------
const lb = { ids: [], extra: [] };
const allLabels = () => [...new Map([...state.all.flatMap((s) => s.labels || []), ...lb.extra].map((l) => [fold(l), l])).values()].sort((a, b) => fold(a).localeCompare(fold(b)));
function openLabels(ids) {
  lb.ids = ids.filter((id) => state.byId.has(id)); lb.extra = []; if (!lb.ids.length) return;
  const one = lb.ids.length === 1 ? state.byId.get(lb.ids[0]) : null;
  $("lbFor").textContent = one ? `${one.title}${one.artist ? " · " + one.artist : ""}` : `${lb.ids.length} songs`;
  $("lbRuleRow").classList.toggle("hide", !(one && one.artist)); $("lbRule").checked = false;
  if (one && one.artist) $("lbRuleText").textContent = `Give the labels I tick now to everything by ${one.artist}, now and later`;
  $("lbNew").value = ""; renderLabels(); $("labelDialog").showModal();
}
function renderLabels() {
  const songs = lb.ids.map((id) => state.byId.get(id)).filter(Boolean);
  $("lbChips").replaceChildren(...allLabels().map((l) => {
    const n = songs.filter((s) => (s.labels || []).some((x) => fold(x) === fold(l))).length;
    const b = document.createElement("button"); b.type = "button"; b.textContent = l;
    b.setAttribute("aria-pressed", n === songs.length ? "true" : n ? "mixed" : "false");
    b.onclick = () => setLabel(l, n !== songs.length); return b;
  }));
}
/** Give (on) or take (off) one label for the songs in the window. */
async function setLabel(label, on) {
  const songs = lb.ids.map((id) => state.byId.get(id)).filter(Boolean);
  for (const s of songs) {
    const now = (s.labels || []).filter((x) => fold(x) !== fold(label)), next = on ? [...now, label] : now;
    await change(s, { labels: next }); s.labels = next;
  }
  const one = songs.length === 1 ? songs[0] : null;
  if (one && one.artist && $("lbRule").checked) {                 // the same for everything by the artist, now and later
    const labels = one.labels;
    if (source === desktop) await postJson("api/labels/rule", { artist: one.artist, labels });
    else if (source === drive) await source.change(one, { artistLabels: { artist: one.artist, labels } });
    for (const s of state.all) if (fold(s.artist) === fold(one.artist) && s !== one) { const l = [...new Set([...(s.labels || []), ...labels])]; if (source === local) await change(s, { labels: l }); s.labels = l; }
  }
  renderLabels(); refresh(false);
}
$("lbAdd").onclick = () => { const l = $("lbNew").value.trim().replace(/\s+/g, " ").slice(0, 40); if (!l) return; lb.extra.push(l); $("lbNew").value = ""; setLabel(l, true); };
$("lbNew").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("lbAdd").click(); } });
$("sdLabels").onclick = () => { const id = state.menuFor; $("songDialog").close(); openLabels([id]); };
$("selLabel").onclick = () => { const ids = pickedIds(); openLabels(ids); };
$("sdEdit").onclick = () => {
  const song = state.byId.get(state.menuFor); $("songDialog").close(); if (!song) return;
  for (const [id, k] of [["edArtist", "artist"], ["edTitle", "title"], ["edAlbum", "album"], ["edYear", "year"], ["edGenre", "genre"]]) $(id).value = song[k] || "";
  $("edStatus").textContent = ""; $("editDialog").showModal(); focusField($("edTitle"));
};
$("edClose").onclick = () => $("editDialog").close();
$("edSave").onclick = async () => {
  const sid = state.menuFor, body = {};
  for (const [id, k] of [["edArtist", "artist"], ["edTitle", "title"], ["edAlbum", "album"], ["edYear", "year"], ["edGenre", "genre"]]) body[k] = $(id).value.trim();
  if (!body.artist || !body.title) { $("edStatus").textContent = "Artist and title are needed."; return; }
  $("edSave").disabled = true; $("edStatus").textContent = "Saving…";
  try {
    const song = await postJson("api/song/" + encodeURIComponent(sid) + "/edit", body);
    $("editDialog").close(); toast("Saved: " + song.title);
    const playing = state.current === sid;
    await reload();
    if (playing) state.current = song.id;
    lyrics.forSong = "";
  } catch (e) { $("edStatus").textContent = e.message; }
  $("edSave").disabled = false;
};
$("sdNext").onclick = () => { const id = state.menuFor; $("songDialog").close(); addToQueue([id], true); };
$("sdAddTo").onclick = () => { const id = state.menuFor; $("songDialog").close(); openQuick([id]); };
$("sdArtist").onclick = () => { const s = state.byId.get(state.menuFor); $("songDialog").close(); if (s) openArtist(s.artist); };
$("sdSource").onclick = () => { const s = state.byId.get(state.menuFor); $("songDialog").close(); if (s && s.source) window.open(s.source, "_blank", "noopener"); };
$("sdQueue").onclick = () => { const id = state.menuFor; $("songDialog").close(); addToQueue([id], false); };
$("sdReveal").onclick = async () => {
  const id = state.menuFor; $("songDialog").close();
  try { await postJson("api/song/" + encodeURIComponent(id) + "/reveal"); } catch (e) { toast("Could not open the folder: " + e.message); }
};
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

$("sdFavAll").onclick = async () => { const song = state.byId.get(state.menuFor); $("songDialog").close(); if (song) { await toggleSharedFav(song); toast(song.fav ? "Favourite for everyone" : "No longer a favourite for everyone"); } };
$("sdHide").onclick = () => { const id = state.menuFor; $("songDialog").close(); askRemove([id]); };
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
  noteResume();                                                  // the item being left keeps its place
  seekWish = null; jumpWish = 0; seeking = false; loadingSong = id;
  const from = position > 0 ? 0 : autoplay && resumes(play.resume, song.duration, play.longS) ? resumeAt(resumeStore, habitKey(song)) : 0;
  if (from) position = from;            // a seek made from here on is meant for this song, even before it has loaded
  const got = await source.audioUrl(song).finally(() => { if (loadingSong === id) loadingSong = null; });
  if (!got) { toast("This song's file is missing. Add it again."); return; }
  if (state.url) URL.revokeObjectURL(state.url);
  state.url = got.owned ? got.url : null;
  state.current = id; state.played.add(id);
  closeListen(false);
  player.src = got.url; applyVolume();
  if (position > 0) {
    const jump = () => { player.currentTime = position; };
    if (player.readyState >= 1) jump(); else player.addEventListener("loadedmetadata", jump, { once: true });
  }
  showNowPlaying(song);
  applySpeed(); setStepIcons();
  $("resumeBar").classList.toggle("hide", !from); clearTimeout(resumeHide);
  if (from) { $("resumeFrom").textContent = clock(from); resumeHide = setTimeout(() => $("resumeBar").classList.add("hide"), RESUME_BAR_MS); }
  if (autoplay) panelOnPlay();
  if (panel.open) loadWave(song); else wave.key = "";
  draw(true);
  settings.set(KEY.last, { id, position });
  if (autoplay) {
    try { await player.play(); change(song, { played: true }); openListen(song); }
    catch (e) { if (e.name === "NotAllowedError") toast("Tap play to start"); }      // only when the browser wants a tap first
  }
}
function stop() {
  player.pause(); player.removeAttribute("src"); player.load();
  state.current = null; $("player").classList.add("idle");
  $("npTitle").textContent = "Nothing playing"; $("npArtist").textContent = ""; $("npCover").hidden = true;
  setPlayIcon(); draw(true);
}
// ---------- listening habits: kept in this browser only ----------
let habits = {};
const listen = { key: "", seconds: 0, at: 0 };
const habitKey = (song) => (song ? fold(song.artist) + "|" + fold(song.title) : "");
function openListen(song) {
  listen.key = habitKey(song); listen.seconds = 0; listen.at = player.currentTime || 0; Tel.count(tel, "play:start");
  habits = listenEvent(habits, listen.key, "start");
}
/** The playing song ends or is left: note how it went. */
function closeListen(ended) {
  if (!listen.key) return;
  const share = player.duration > 0 ? (player.currentTime || 0) / player.duration : 1;
  const how = ended || share > 0.9 ? "complete" : share < SKIP_BEFORE ? "skip" : "time";
  habits = listenEvent(habits, listen.key, how, listen.seconds);
  Tel.count(tel, "play:" + how); Tel.listened(tel, listen.seconds);
  listen.key = ""; settings.set("listening", habits);
}
function renderHabits() {
  const names = new Map(state.all.map((s) => [habitKey(s), s]));
  const sum = listeningSummary(habits, (k) => names.get(k) || { artist: k.split("|")[0], title: k.split("|")[1] });
  const time = (sec) => (sec >= 3600 ? `${Math.floor(sec / 3600)} h ${Math.round((sec % 3600) / 60)} min` : `${Math.round(sec / 60)} min`);
  const name = (k) => { const s = names.get(k); return s ? `${s.title} · ${s.artist}` : k.replace("|", " · "); };
  const block = (title, rows) => {
    if (!rows.length) return [];
    const h = document.createElement("h3"); h.textContent = title;
    const ol = document.createElement("ol"); ol.className = "habitList";
    for (const [label, value] of rows) { const li = document.createElement("li"), v = document.createElement("span"); v.className = "dim"; v.textContent = value; li.append(label + " ", v); ol.append(li); }
    return [h, ol];
  };
  const lead = document.createElement("p");
  lead.textContent = sum.seconds ? `Listened here: ${time(sum.seconds)}, ${Object.keys(habits).length} different songs.` : "Nothing noted yet. Play some songs.";
  $("habits").replaceChildren(lead, ...block("Most played", sum.songs.map(([k, sec]) => [name(k), time(sec)])),
    ...block("Artists", sum.artists.map(([a, sec]) => [a, time(sec)])),
    ...block("Often skipped (shuffle plays these less)", sum.skipped.map(([k, n, of]) => [name(k), `skipped ${n} of ${of}`])));
  $("habitClear").classList.toggle("hide", !Object.keys(habits).length);
}
$("habitBox").addEventListener("toggle", renderHabits);
$("habitClear").onclick = () => { habits = {}; settings.set("listening", habits); renderHabits(); toast("Listening notes forgotten"); };

// ---------- optional: YouTube search with the person's own key; every call is counted ----------
const yt = {
  key: "", own: "", log: {},
  get on() { return !!this.key; },
  async call(kind, url) {
    const r = await fetch(url), data = await r.json().catch(() => ({}));
    if (!r.ok) {
      const why = (((data.error || {}).errors || [])[0] || {}).reason || "";
      throw new Error(why === "quotaExceeded" || why === "dailyLimitExceeded" ? "today's free YouTube allowance is used up; it starts again at midnight Pacific time"
        : r.status === 400 || r.status === 403 ? "YouTube refused the key: " + ((data.error || {}).message || r.status) : "YouTube answered " + r.status);
    }
    this.log = YT.addUsage(this.log, YT.COST[kind]); settings.set("ytUsage", this.log);
    return data;
  },
  async details(items) {
    const ids = items.filter((x) => !x.playlist).map((x) => x.id);
    return ids.length ? YT.parseVideos(await this.call("videos", YT.videosUrl(this.key, ids))) : new Map();
  },
  async search(q, max) {
    const items = YT.parseItems(await this.call("search", YT.searchUrl(this.key, q, { max })));
    return YT.toSongs(items, await this.details(items));
  },
  /** The songs of the playlist whose title has every word of the query ("Top 100 Songs Norway"); never a look-alike list. */
  async chart(query, max) {
    const lists = YT.parseItems(await this.call("search", YT.searchUrl(this.key, query, { type: "playlist", max: 10 })));
    const words = fold(query).split(/\s+/), list = lists.find((l) => words.every((w) => fold(l.title).includes(w)));
    if (!list) return [];
    const items = YT.parseItems(await this.call("playlistItems", YT.playlistItemsUrl(this.key, list.id, max)));
    return YT.toSongs(items, await this.details(items));
  },
};
function renderYt() {
  $("ytOrigin").textContent = location.origin;
  $("ytKeyOff").classList.toggle("hide", !yt.own);
  $("ytState").textContent = yt.on ? (yt.own ? "YouTube search is on with your key." : "YouTube search is on with the key of this page.") : "Off. No key saved.";
  const u = YT.usageSummary(yt.log), box = $("ytUsage");
  if (!yt.on && !u.days.length) { box.replaceChildren(); return; }
  const lead = document.createElement("p");
  lead.textContent = `Today: ${u.today} of ${YT.DAILY_QUOTA} units (about ${u.searchesLeft} searches left) · last 7 days: ${u.week} · last 30 days: ${u.month}`;
  const meter = document.createElement("progress"); meter.max = YT.DAILY_QUOTA; meter.value = u.today; meter.setAttribute("aria-label", "Share of today's allowance used");
  const days = document.createElement("div"); days.className = "usageDays";
  const top = Math.max(1, ...u.days.map((d) => d[1]));
  for (const [day, units] of [...u.days].reverse()) {
    const bar = document.createElement("span"); bar.style.height = Math.max(4, Math.round((units / top) * 100)) + "%"; bar.title = `${day}: ${units} units`; days.append(bar);
  }
  box.replaceChildren(lead, meter, ...(u.days.length > 1 ? [days] : []));
}
function fillFindKinds() {
  const was = $("fKind").value;
  $("fKind").replaceChildren();
  for (const [k, label] of Object.entries(SEARCH_KINDS)) $("fKind").add(new Option(label, k));
  if (find.canCollect || yt.on) $("fKind").add(new Option("YouTube (any song or video)", "youtube"));
  if (find.canCollect) $("fKind").add(new Option("SoundCloud", "soundcloud"));
  if ([...$("fKind").options].some((o) => o.value === was)) $("fKind").value = was;
  syncPickers();
}
function ytChanged() { renderYt(); fillFindKinds(); renderTopSource(); }
$("ytBox").addEventListener("toggle", renderYt);
$("ytKeySave").onclick = () => {
  const key = $("ytKey").value.trim();
  if (!YT.looksLikeApiKey(key)) { $("ytState").textContent = "That does not look like an API key. It starts with AIza. (Not the sign-in ID, and never the client secret.)"; return; }
  yt.key = yt.own = key; settings.set("ytKey", key); $("ytKey").value = ""; ytChanged(); toast("YouTube search is on");
};
$("ytKeyOff").onclick = () => { yt.own = ""; yt.key = (site && site.youtubeApiKey) || ""; settings.set("ytKey", ""); ytChanged(); };

function goNext(manual) {
  if (!state.current) return;
  if (stationPlaying() && station.list.length - station.list.indexOf(state.current) <= STATION_REFILL && !stationMore()) {
    station.used = new Set(station.list.slice(-STATION_REFILL)); stationMore();          // the library ran dry: start over, avoiding the last few
  }
  let id = state.upNext.shift();
  if (!id) id = nextId(state.order, state.current, { shuffle: state.shuffle, repeat: state.repeat, manual, played: state.played,
                                                     weight: (one) => shuffleWeight(habits[habitKey(state.byId.get(one))]) });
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
/** A drawn cover for songs without one: the initials on a colour of their own. */
function placeholderArt(song) {
  let h = 0; for (const ch of song.artist || song.title || "") h = (h * 31 + ch.codePointAt(0)) % 360;
  const text = initials(song).replace(/[<>&"]/g, "");
  return "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="hsl(${h} 55% 42%)"/><stop offset="1" stop-color="hsl(${(h + 50) % 360} 60% 22%)"/></linearGradient></defs><rect width="300" height="300" fill="url(#g)"/>` +
    `<text x="150" y="150" font-family="system-ui,sans-serif" font-size="110" font-weight="700" fill="rgba(255,255,255,.85)" text-anchor="middle" dominant-baseline="central">${text}</text></svg>`);
}
async function showNowPlaying(song) {
  $("player").classList.remove("idle");
  showNowFav();
  if (lyrics.open) showLyrics();
  $("npTitle").textContent = song.title; $("npArtist").textContent = song.artist || "Unknown artist";
  const url = await source.coverUrl(song);
  $("npCover").hidden = false; $("npCover").src = placeholderArt(song);          // shown until (or instead of) the real cover
  if (url) { $("npCover").onload = () => { $("npCover").hidden = false; }; $("npCover").onerror = () => { $("npCover").onerror = null; $("npCover").src = placeholderArt(song); }; $("npCover").src = url; }
  $("player").style.setProperty("--art", `url("${url ? new URL(url, location.href).href.replace(/"/g, "%22") : placeholderArt(song)}")`);      // the big player's backdrop
  if ("mediaSession" in navigator && window.MediaMetadata) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: song.title, artist: song.artist, album: song.album,
      artwork: url ? [{ src: new URL(url, location.href).href, sizes: `${THUMB}x${THUMB}`, type: "image/jpeg" }] : [] });
  }
  document.title = song.title + (song.artist ? " · " + song.artist : "");
}
function setPlayIcon() {
  const playing = !!state.current && !player.paused;
  $("play").innerHTML = svg(playing ? "pause" : "play"); $("play").setAttribute("aria-label", playing ? "Pause" : "Play");
  $("player").classList.toggle("paused", !playing);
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
  if (listen.key && !player.paused) { const step = t - listen.at; if (step > 0 && step < 2) listen.seconds += step; }
  listen.at = t;
  $("npTime").textContent = $("npTimeS").textContent = clock(t) + " / " + clock(d);
  if (Date.now() - lastSaved > SAVE_POSITION_MS && state.current) { lastSaved = Date.now(); settings.set(KEY.last, { id: state.current, position: t }); noteResume(); }
});
player.addEventListener("play", setPlayIcon);
player.addEventListener("pause", setPlayIcon);
player.addEventListener("ended", () => { closeListen(true); goNext(false); });
window.addEventListener("pagehide", () => { closeListen(false); noteResume(); });
player.addEventListener("pause", () => noteResume());
player.addEventListener("error", () => {
  if (!state.current || !player.getAttribute("src")) return;
  if (source === drive && !tokenValid(driveToken)) { auth.token(); return; }          // signed out meanwhile: sign in again, then continue
  toast("This song cannot be played here"); goNext(false);
});
// A seek made before the song's length is known (right after it starts) waits here and is applied as soon as it can be.
let seekWish = null, loadingSong = null;
let jumpWish = 0;                       // seconds asked for by the jump buttons before the song could take them
function applySeek() {
  if ((seekWish === null && !jumpWish) || loadingSong || !(player.duration > 0) || !isFinite(player.duration)) return;
  const base = seekWish !== null ? seekWish * player.duration : player.currentTime || 0;
  const to = Math.max(0, Math.min(player.duration - 0.5, base + jumpWish));
  seekWish = null; jumpWish = 0; seeking = false;
  player.currentTime = to;
}
const SEEK_STEP_S = 5, SEEK_BIG_STEP_S = 30;
/** Jump forward (positive) or back (negative) in the playing item; kept if the item is still loading. */
function jump(seconds) { if (!state.current) return; jumpWish += seconds; applySeek(); }
const STEP_ICON = (dir, n = SEEK_STEP_S) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${dir < 0 ? "M12 5V2L7 6l5 4V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z" : "M12 5V2l5 4-5 4V7a6 6 0 1 0 6 6h2a8 8 0 1 1-8-8z"}"/><text x="12" y="16.6" text-anchor="middle" font-size="7.5" font-weight="700" fill="currentColor">${n}</text></svg>`;
/** Long items jump 30 seconds, songs 5. */
const stepNow = () => (kindNow(state.byId.get(state.current) || {}) === "long" ? SEEK_BIG_STEP_S : SEEK_STEP_S);
function setStepIcons() {
  const n = stepNow();
  $("back5").innerHTML = STEP_ICON(-1, n); $("fwd5").innerHTML = STEP_ICON(1, n);
  $("back5").setAttribute("aria-label", `Back ${n} seconds`); $("fwd5").setAttribute("aria-label", `Forward ${n} seconds`);
}
$("back5").onclick = () => jump(-stepNow()); $("fwd5").onclick = () => jump(stepNow());
$("seek").addEventListener("input", () => { seeking = true; });
$("seek").addEventListener("change", () => { seekWish = $("seek").value / 1000; applySeek(); });
player.addEventListener("loadedmetadata", applySeek);
player.addEventListener("durationchange", applySeek);
$("play").onclick = togglePlay;
$("next").onclick = () => goNext(true);
$("prev").onclick = goPrevious;
$("shuffle").onclick = () => { toggleShuffle(); toast(state.shuffle ? "Shuffle on" : "Shuffle off"); };

// ---------- spoken commands: press the microphone and say "play …", "next", "pause", "play something I tagged last week" ----------
// The browser turns speech into words (Chrome, Edge and Safari do; where it cannot, the button is not shown). voice.js decides what the words mean.
const Hearing = window.SpeechRecognition || window.webkitSpeechRecognition;
const voice = { on: null };
/** Play these songs in this order (shuffled when asked), starting with the first. */
function playThese(songs, shuffled) {
  if (!!state.shuffle !== !!shuffled) toggleShuffle();
  state.order = songs.map((s) => s.id); state.played.clear();
  playSong(songs[shuffled ? Math.floor(Math.random() * songs.length) : 0].id);
}
/** Carry out what was heard; says what it did, or that it did not understand. */
function obey(heard) {
  const cmd = parseCommand(heard), all = state.all.filter((s) => kindNow(s) !== "long");     // talks and mixes are not what "play something" means
  if (cmd.do === "next") goNext(true);
  else if (cmd.do === "previous") goPrevious();
  else if (cmd.do === "pause") { if (!player.paused) togglePlay(); }
  else if (cmd.do === "resume") { if (player.paused) { if (state.current) togglePlay(); else if (all.length) playThese(all, true); } }
  else if (cmd.do === "favourite") { const s = state.byId.get(state.current); if (s && !s.fav) toggleFav(s); toast(s ? `Favourite: ${s.title}` : "Nothing is playing"); }
  else if (cmd.do === "lyrics") setLyricsOpen(true);
  else if (cmd.do === "shuffle") { if (all.length) playThese(all, true); toast(all.length ? "Shuffling everything" : "No songs yet"); }
  else if (cmd.do === "favourites") { const favs = all.filter((s) => s.fav); if (favs.length) playThese(favs, true); toast(favs.length ? `Playing ${favs.length} favourites` : "No favourites yet"); }
  else if (cmd.do === "recent") {
    const fresh = songsSince(all, cmd.days);
    if (fresh.length) playThese(fresh, false);
    toast(fresh.length ? `Playing ${fresh.length} ${fresh.length === 1 ? "song" : "songs"} added ${spanWords(cmd.days)}` : `Nothing was added ${spanWords(cmd.days)}`);
  } else if (cmd.do === "play") {
    const found = songsNamed(all, cmd.query);
    if (found.length) playThese(found, false);
    toast(found.length ? `Playing ${found[0].title}${found.length > 1 ? ` and ${found.length - 1} more` : ""}` : `Not in the library: “${cmd.query}”`);
  } else toast(heard ? `Heard “${heard}”. Try “play …”, “next”, “pause” or “play something I tagged last week”.` : "Did not hear anything");
  return cmd;
}
window.playerObey = obey;                                   // for the browser checks: the words without a microphone
function setListening(on) { $("voiceBtn").setAttribute("aria-pressed", String(on)); $("voiceBtn").classList.toggle("listening", on); }
function hear() {
  if (voice.on) { voice.on.abort(); return; }
  const ear = new Hearing(); let heard = "";
  ear.lang = /^en/i.test(navigator.language || "") ? navigator.language : "en-US";      // the commands are English; names are matched without accents
  ear.interimResults = false; ear.maxAlternatives = 1;
  ear.onresult = (e) => { heard = e.results[0][0].transcript; };
  ear.onerror = (e) => { if (e.error === "not-allowed" || e.error === "service-not-allowed") toast("The microphone is not allowed for this page"); else if (e.error === "network") toast("Spoken commands need an internet connection"); };
  ear.onend = () => { voice.on = null; setListening(false); if (heard) obey(heard); };
  voice.on = ear; setListening(true); toast("Listening… say “play …”, “next” or “pause”");
  try { ear.start(); } catch (e) { voice.on = null; setListening(false); }
}

// ---------- one song, several screens: this device notes what it plays in the shared folder; another can carry on from there ----------
// Google Drive library only (phone, car, tablet). handoff.js holds the rules; here are the file, the bar and the button.
const hand = { fileId: "", dirId: "", offer: null, dismissed: 0, timer: 0, busy: false };
const sharesFolder = () => source !== desktop && source !== local && tokenValid(driveToken) && !!drive.playerId && !!deviceId;
async function nowFolder(d) { if (!hand.dirId) hand.dirId = await d.folder(drive.playerId, NOW_DIR); return hand.dirId; }
/** Write this device's note (what plays, where, what follows). Quietly: a failed write is retried with the next one. */
async function leaveNote() {
  const song = state.byId.get(state.current);
  if (!song || !sharesFolder() || hand.busy) return;
  hand.busy = true;
  try {
    const i = state.order.indexOf(song.id), after = [...state.upNext, ...(i >= 0 ? state.order.slice(i + 1) : [])].map((id) => habitKey(state.byId.get(id))).filter(Boolean);
    const note = nowNote({ id: deviceId, name: deviceName }, song, habitKey(song), player.currentTime, !player.paused, after);
    const d = await api();
    if (!hand.fileId) hand.fileId = await settings.get("nowFile", "");
    hand.fileId = await d.put(await nowFolder(d), deviceId + ".json", JSON.stringify(note), "application/json", hand.fileId);
    await settings.set("nowFile", hand.fileId);
  } catch (e) { hand.fileId = ""; } finally { hand.busy = false; }
}
function noteSoon() { clearTimeout(hand.timer); hand.timer = setTimeout(leaveNote, 1500); }       // play, pause and a jump come in bursts
player.addEventListener("play", noteSoon); player.addEventListener("pause", noteSoon); player.addEventListener("seeked", noteSoon);
setInterval(() => { if (!player.paused) leaveNote(); }, NOTE_EVERY_MS);
function showOffer(note) {
  hand.offer = note;
  $("handoffBar").classList.toggle("hide", !note);
  if (note) $("handoffText").textContent = offerText(note);
}
window.playerOffer = showOffer;                             // for the browser checks: an offer without Google Drive
/** Look for what the other devices play; offer the newest, unless something plays here. */
async function lookForOthers() {
  if (!sharesFolder() || document.hidden || !player.paused) { if (!player.paused) showOffer(null); return; }
  try {
    const d = await api(), dir = await nowFolder(d), since = Date.now() - STALE_MS;
    const files = (await d.list(`${quote(dir)} in parents and trashed = false`, "id,name,modifiedTime"))
      .filter((f) => f.name !== deviceId + ".json" && Date.parse(f.modifiedTime) > since).sort((a, b) => Date.parse(b.modifiedTime) - Date.parse(a.modifiedTime)).slice(0, 4);
    const notes = await Promise.all(files.map((f) => d.json(f.id).catch(() => null)));
    if (player.paused) showOffer(noteToOffer(notes, deviceId, Date.now(), hand.dismissed));
  } catch (e) { /* next time */ }
}
setInterval(lookForOthers, LOOK_EVERY_MS);
document.addEventListener("visibilitychange", () => { if (!document.hidden) lookForOthers(); });
player.addEventListener("play", () => showOffer(null));
/** Where the player is published. The PC's page names it in the Google steps and links to it. */
const ONLINE = "https://doodlestack.github.io/tape/";
// This address has moved: free the space its songs take on this device. Shows what goes, deletes only on a yes.
$("movedClean").onclick = async () => {
  const own = await songStore.all(), copies = Object.keys(await settings.get("driveOffline", {})).length, used = (await space()).used;
  const names = own.slice(0, 8).map((s) => s.title || s.name || "a song").join(", ") + (own.length > 8 ? ` and ${own.length - 8} more` : "");
  $("cleanOwn").textContent = own.length ? `${own.length} song${own.length === 1 ? "" : "s"} added on this device without Google Drive: ${names}. `
    + `${own.length === 1 ? "It exists" : "They exist"} only here and cannot be brought back.` : "No songs were added on this device without Google Drive.";
  $("cleanOwn").classList.toggle("warn", !!own.length);
  $("cleanCopies").textContent = copies ? `${copies} cop${copies === 1 ? "y" : "ies"} of Drive songs kept for playing without internet. The songs stay in Google Drive.` : "No copies of Drive songs are kept here.";
  $("cleanUsed").textContent = used ? `This address uses about ${size(used)} on this device.` : "";
  $("cleanGo").textContent = own.length ? `Delete ${own.length} song${own.length === 1 ? "" : "s"} for good` : "Remove the copies";
  $("cleanGo").disabled = !own.length && !copies;
  $("cleanDialog").showModal();
};
$("cleanKeep").onclick = () => $("cleanDialog").close();
$("cleanGo").onclick = async () => {
  $("cleanGo").disabled = true;
  try { await wipeSongs(); await settings.set("driveOffline", {}); await settings.set("driveListing", null); }
  catch (e) { $("cleanGo").disabled = false; toast("Could not delete: " + e.message); return; }
  location.reload();
};
/** At an address that has moved: what was changed here and has not reached Google Drive yet would stay behind, so say it. */
async function showUnsent() {
  const hearts = (await settings.get("profileUnsent", [])).length, lists = listStore.status().waiting, n = hearts + lists;
  $("movedWait").classList.toggle("hide", !n);
  $("movedWait").textContent = !n ? "" : `${n} change${n === 1 ? "" : "s"} made here (${[hearts && "hearts", lists && "playlists"].filter(Boolean).join(" and ")}) ${n === 1 ? "is" : "are"} not sent yet. `
    + (source === drive && !tokenValid(driveToken) ? "Sign in to Google Drive here first, then move." : "Wait here until this line is gone, then move.");
}
const UNSENT_LOOK_MS = 5000;
$("movedLater").onclick = () => { try { sessionStorage.setItem("movedLater", "1"); } catch (e) { /* this visit */ } $("movedBar").classList.add("hide"); };
$("handoffNo").onclick = () => { if (hand.offer) { hand.dismissed = hand.offer.at; settings.set("nowDismissed", hand.dismissed); } showOffer(null); };
$("handoffGo").onclick = () => {
  const note = hand.offer; if (!note) return;
  const byKey = new Map(state.all.map((s) => [habitKey(s), s])), song = state.byId.get(note.id) || byKey.get(note.key);
  showOffer(null);
  if (!song) { toast(`${note.title} is not on this device`); return; }
  const after = (note.next || []).map((k) => byKey.get(k)).filter(Boolean).map((s) => s.id);
  if (state.shuffle) toggleShuffle();
  state.order = [song.id, ...after.filter((id) => id !== song.id)]; state.upNext = []; state.played.clear();
  playSong(song.id, startAt(note));
};
$("voiceBtn").innerHTML = svg("mic"); $("voiceBtn").classList.toggle("hide", !Hearing); $("voiceBtn").onclick = hear;
$("repeat").onclick = () => { state.repeat = { off: "all", all: "one", one: "off" }[state.repeat]; settings.set("repeat", state.repeat); setModeIcons(); toast($("repeat").title); };
if ("mediaSession" in navigator) {
  const set = (action, fn) => { try { navigator.mediaSession.setActionHandler(action, fn); } catch (e) { /* not supported here */ } };
  set("play", () => player.play()); set("pause", () => player.pause());
  set("nexttrack", () => goNext(true)); set("previoustrack", goPrevious);
  set("seekto", (d) => { if (d.seekTime !== undefined) player.currentTime = d.seekTime; });
  set("seekbackward", (d) => jump(-(d.seekOffset || SEEK_STEP_S))); set("seekforward", (d) => jump(d.seekOffset || SEEK_STEP_S));
}
document.addEventListener("keydown", (e) => {
  if (e.target.matches("input, select, textarea") || document.querySelector("dialog[open]")) return;
  if (e.key === " ") { e.preventDefault(); togglePlay(); }
  else if (e.key === "ArrowRight") jump(e.shiftKey ? SEEK_BIG_STEP_S : SEEK_STEP_S);
  else if (e.key === "ArrowLeft") jump(-(e.shiftKey ? SEEK_BIG_STEP_S : SEEK_STEP_S));
  else if (e.key === "n" || e.key === "N") goNext(true);
  else if (e.key === "p" || e.key === "P") goPrevious();
  else if (e.key === "/") { e.preventDefault(); $("search").focus(); }
  else if (e.key === "Escape" && state.selecting) setSelecting(false);
  else if (e.key === "Escape" && panel.open) setPanel(false);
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
  if (source === desktop) { toast("Add songs on the PC with the desktop app"); return; }
  if (adding) { toast("Still adding the previous songs"); return; }
  const files = Array.from(fileList).filter((f) => AUDIO_EXT.test(f.name));
  if (!files.length) { $("addStatus").textContent = "No songs in what you chose."; return; }
  adding = true;
  protect();
  const have = new Set(state.all.map((s) => songKey(s.artist, s.title)));
  const bar = $("addProgress"); bar.hidden = false; bar.max = files.length; bar.value = 0;
  let added = 0, skipped = 0, failed = 0, lastError = ""; const uploaded = [];
  for (const file of files) {
    $("addStatus").textContent = `Adding ${bar.value + 1} of ${files.length}: ${file.name}`;
    try {
      const tags = await readTags(file);
      const guess = fromFileName(file.name, state.nameOrder);
      const title = tags.title || guess.title, artist = tags.artist || (tags.title ? "" : guess.artist);
      const key = songKey(artist, title);
      if (have.has(key)) { skipped++; }
      else if (source === drive) {
        // Named like the PC names its downloads, so the PC reads artist and title the same way.
        const clean = (t) => t.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();
        const ext = file.name.split(".").pop().toLowerCase();
        const stem = artist ? (drive.nameOrder === "artist-title" ? `${clean(artist)} - ${clean(title)}` : `${clean(title)} - ${clean(artist)}`) : clean(title);
        await (await api()).upload(cloud.folderId, file, `${stem || "Song"}.${ext}`);
        have.add(key); added++; uploaded.push(`${stem || "Song"}.${ext}`);
      } else {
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
      failed++; lastError = (e && e.message) || String(e);
      if (e && e.name === "QuotaExceededError") { $("addStatus").textContent = "This browser's storage is full."; break; }
    }
    bar.value++;
    if (added && bar.value % 10 === 0) refresh();
  }
  adding = false; bar.hidden = true;
  if (uploaded.length) drive.drop([{ type: "change", log: "uploaded", by: whoBy(), files: uploaded }]).catch(() => {});   // for the PC's activity log
  const parts = [`${added} added`]; if (skipped) parts.push(`${skipped} already here`); if (failed) parts.push(`${failed} could not be added (${lastError})`);
  $("addStatus").textContent = parts.join(" · ");
  if (source === drive && added) { parts.push("uploaded to Google Drive; your PC adds them to its library"); await reload(); } else refresh();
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
const find = { tab: "results", results: [], top: [], requests: [], country: "us", timer: 0, preview: new Audio(), previewing: "", canCollect: false,
               links: [], picked: new Set(), csv: null,
               limit: 0, topLimit: 50, topSource: "apple", topLang: "", topNote: "", sort: "relevance", recent: [], countryUse: {} };
const FIND_PAGE = { catalogue: 40, youtube: 25, top: 50 };            // results per page; "Show more" adds this many
const FIND_MAX = { catalogue: 200, youtube: 50, top: 200 };            // the most each service gives
const FIND_SORTS = { relevance: "Best match", title: "Title", artist: "Artist", newest: "Newest", longest: "Longest", shortest: "Shortest", views: "Most viewed" };
const FLAG_IMAGES = "https://flagcdn.com/w40";                 // small flag pictures; the emoji flag is the fallback
const COUNTRY_CHIPS = 7;                                     // countries shown as buttons, most used first
const COUNTRY_DEFAULTS = ["r:world", "us", "gb", "in", "pk", "no"]; // fill the buttons until enough countries have been used
const requestsApi = {
  async list() {
    if (source === desktop) { const r = await fetch("api/requests", { cache: "no-store" }); return r.ok ? r.json() : []; }
    if (source === drive) {
      let fromPc = [];
      try {
        const d = await api(), f = drive.playerId && await d.child(drive.playerId, "requests_status.json");
        if (f) fromPc = (await d.json(f.id)).requests || [];
      } catch (e) { /* not there yet */ }
      const known = new Set(fromPc.map((r) => r.id));
      const sent = (await settings.get("driveSent", [])).filter((r) => !known.has(r.id));
      await settings.set("driveSent", sent);
      return [...fromPc, ...sent];
    }
    return settings.get("requests", []);
  },
  async add(song) {
    if (source === drive) {
      const r = { id: newId().replace(/-/g, "").slice(0, 16), artist: song.artist || "", title: song.title || "", album: song.album || "", again: !!song.again,
                  ...(song.url ? { url: song.url } : {}), ...(song.kind && song.kind !== "song" ? { kind: song.kind } : {}), ...(song.hint ? { hint: song.hint } : {}), by: whoBy() };
      await drive.drop([r]);
      await settings.set("driveSent", [...await settings.get("driveSent", []), { ...r, state: "sent", added: new Date().toISOString() }]);
      return;
    }
    if (source === desktop) {
      const r = await fetch("api/requests", { method: "POST", headers: { "Content-Type": "application/json" },
                                              body: JSON.stringify({ artist: song.artist, title: song.title, album: song.album, again: !!song.again, url: song.url, kind: song.kind, hint: song.hint, by: whoBy() }) });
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
    if (source === drive) {
      const r = (await requestsApi.list()).find((x) => x.id === id);
      if (action === "retry" && r) await requestsApi.add({ ...r, again: true });
      await settings.set("driveSent", (await settings.get("driveSent", [])).filter((x) => x.id !== id));
      return;
    }
    if (source === desktop) { await fetch("api/requests/" + encodeURIComponent(id), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) }); return; }
    if (action === "remove") await settings.set("requests", (await settings.get("requests", [])).filter((x) => x.id !== id));
  },
};
async function catalogue(kind) {
  if (kind !== "top" && $("fKind").value === "youtube" && !find.canCollect) return yt.search($("fQuery").value, find.limit);
  if (kind === "top" && find.topLang && LANGUAGE_CHARTS[find.topLang]) return languageChart(find.topLang);
  find.topNote = "";
  if (kind !== "top" && ["youtube", "soundcloud"].includes($("fKind").value)) {
    const r = await fetch("api/youtube?site=" + $("fKind").value + "&n=" + find.limit + "&q=" + encodeURIComponent($("fQuery").value), { cache: "no-store" }), data = await r.json();
    if (!r.ok) throw new Error(data.error || "no answer");
    return data;
  }
  if (kind === "top") {
    const region = REGIONS[find.country];
    if (!region) return chartOf(find.country);
    if (find.topSource === "youtube" && find.country === "r:world") return chartOf("us", "Global");
    const lists = await Promise.all(region.countries.map((c) => chartOf(c).catch(() => [])));     // a region: its countries' charts as one
    return mergeCharts(lists).slice(0, find.topLimit);
  }
  const country = REGIONS[find.country] ? REGIONS[find.country].countries[0] : find.country;
  if (source === desktop) {
    const r = await fetch("api/find?q=" + encodeURIComponent($("fQuery").value) + "&kind=" + $("fKind").value + "&country=" + country + "&limit=" + find.limit, { cache: "no-store" });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || "no answer");
    return data;
  }
  return catalogueSongs(await getJson(catalogueUrl($("fQuery").value, $("fKind").value, country, find.limit)));
}
/** Top songs in one language. YouTube has such lists; Apple has none, so its country charts are narrowed to the language. */
async function languageChart(lang) {
  const spec = LANGUAGE_CHARTS[lang];
  find.topNote = "";
  if (find.topSource === "youtube") {
    if (source !== desktop) return yt.chart(`Top ${spec.yt} Songs`, find.topLimit);
    const r = await fetch("api/top?source=youtube&lang=1&limit=" + find.topLimit + "&name=" + encodeURIComponent(spec.yt), { cache: "no-store" }), data = await r.json();
    if (!r.ok) throw new Error(data.error || "no answer");
    return data;
  }
  const merged = mergeCharts(await Promise.all(spec.countries.map((c) => chartOf(c).catch(() => []))));
  const inLang = merged.filter((s) => classify(s.artist, s.title, "", state.profile || null).languages.includes(lang));
  const places = spec.countries.map(placeName).join(", ");
  if (inLang.length >= LANGUAGE_CHART_MIN) { find.topNote = ` Apple Music has no charts by language: these are the ${lang} songs in the charts of ${places}.`; return inLang.slice(0, find.topLimit); }
  find.topNote = ` Apple Music has no charts by language: this is the chart of ${places}, where ${lang} is common.` + (find.canCollect || yt.on ? " YouTube has real language charts." : "");
  return merged.slice(0, find.topLimit);
}
const LANGUAGE_CHART_MIN = 10;          // fewer recognised songs than this: show the whole merged chart instead
/** Top songs of one country, from the chosen source. */
async function chartOf(country, name) {
  if (source !== desktop && find.topSource === "youtube") return yt.chart(`Top 100 Songs ${name || placeName(country)}`, find.topLimit);
  if (source === desktop) {
    const r = await fetch("api/top?country=" + country + "&limit=" + find.topLimit +
                          (find.topSource === "youtube" ? "&source=youtube&name=" + encodeURIComponent(name || placeName(country)) : ""), { cache: "no-store" });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || "no answer");
    return data;
  }
  const songs = topSongs(await getJson(topUrl(country, find.topLimit), { jsonp: false }));
  return songs.length ? songs : topPlayed(await getJson(topPlayedUrl(country, find.topLimit), { jsonp: false }).catch(() => ({})));
}
function dateOf(ymd) { const s = String(ymd || ""); return s.length === 8 ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}` : s; }
/** "14 Dec 2026" from "2026-12-14" (or "20261214"). */
function dayOf(iso) {
  const s = String(iso || "").replace(/-/g, ""); if (s.length !== 8) return String(iso || "");
  return `${Number(s.slice(6))} ${MONTHS[Number(s.slice(4, 6)) - 1] || ""} ${s.slice(0, 4)}`;
}
function monthOf(iso) { const s = String(iso || "").replace(/-/g, ""); return s.length === 8 ? `${MONTHS[Number(s.slice(4, 6)) - 1] || ""} ${s.slice(0, 4)}` : ""; }
/** Earlier view counts of a song, newest first: "Earlier: 900K on 10 Nov 2026 · 2.1M on 3 Oct 2026 (another video)". */
function viewHistoryText(song) {
  const h = (song.viewsHistory || []).filter((x) => Array.isArray(x) && x[1]).slice(-6).reverse();
  return h.length ? "Earlier: " + h.map(([d, n, url]) => `${views(n)} on ${dayOf(d)}` + (url ? " (another video)" : "")).join(" · ") : "";
}
/** A song shared from Shazam: name it (from the shared words, else the catalogue), then offer it as "Artist - Title" to get. */
async function fromShazam(sz) {
  let { artist, title } = sz;
  if (!(artist && title) && sz.appleId) {
    try { const hit = catalogueSongs(await getJson(lookupUrl(sz.appleId)))[0]; if (hit) ({ artist, title } = hit); } catch (e) { /* offline: keep the link's own words */ }
  }
  if (!title) return;                                            // nothing better than the link itself: the PC reads its page
  $("fLinks").value = artist ? `${artist} - ${title}` : title;
  const bare = title.replace(/\s*[(\[](?:feat|ft|with)\.?\s[^)\]]*[)\]]/gi, "").trim();      // "Firestone (feat. X)" is the "Firestone" you have
  if (inLibrary({ artist, title }) || inLibrary({ artist, title: bare })) $("fStatus").textContent = `From Shazam: ${title}${artist ? " · " + artist : ""}. You already have it; press ${$("fLinksGo").textContent} to get it again.`;
  else $("fStatus").textContent = `From Shazam: ${title}${artist ? " · " + artist : ""}. Press ${$("fLinksGo").textContent} to add it to your library.`;
}
function views(n) {
  for (const [d, x] of [[1e9, "B"], [1e6, "M"], [1e3, "K"]]) if (n >= d) { const v = n / d; return (v < 10 ? v.toFixed(1).replace(".0", "") : Math.floor(v)) + x; }
  return String(n);
}
function requestFor(song) { const k = songKey(song.artist, song.title); return find.requests.find((r) => songKey(r.artist, r.title) === k); }
function inLibrary(song) { const k = songKey(song.artist, song.title); return state.all.some((s) => songKey(s.artist, s.title) === k); }
/** Play a found song's 30-second sample; when it ends, the next one in the list with a sample follows. */
function playSample(song) {
  if (find.previewing === song.preview) { if (find.preview.paused) find.preview.play().catch(() => {}); else find.preview.pause(); return; }
  player.pause(); find.previewing = song.preview; find.previewTitle = `${song.title} · ${song.artist}`;
  if (guard.strong) find.preview.crossOrigin = "anonymous";      // our own gain may only touch sound the other site lets us read
  find.preview.src = song.preview;
  find.sampleList = (artistView.tab === "more" && $("artistDialog").open) ? artistView.more : sortedFind(find.tab === "top" ? find.top : find.results);
  find.preview.play().catch(() => { toast("The sample cannot be played here"); stopPreview(); renderFind(); });
  renderFind(); if ($("artistDialog").open) renderArtist();
}
function stopPreview() { find.preview.pause(); find.previewing = ""; showPreviewBar(); }
function findRow(song) {
  const row = document.createElement("div"); row.className = "frow" + (song.preview ? " playable" : "") + (song.preview && find.previewing === song.preview ? " sampling" : "");
  if (song.preview) row.onclick = (e) => { if (!e.target.closest("button, a, input, select")) playSample(song); };
  const img = song.art ? new Image() : document.createElement("div");
  if (song.art) { img.loading = "lazy"; img.alt = ""; img.src = song.art; img.onerror = () => { img.style.visibility = "hidden"; }; } else img.className = "ph";
  const text = document.createElement("div"); text.className = "text";
  const title = document.createElement("div"); title.className = "title"; title.textContent = song.title;
  const sub = document.createElement("div"); sub.className = "artist";
  if (song.artist) {
    const by = document.createElement("button"); by.type = "button"; by.className = "by"; by.textContent = song.artist;
    by.title = "Search for songs by " + song.artist; by.onclick = () => searchArtist(song.artist); sub.append(by);
  }
  const cloud = /soundcloud\.com/.test(song.url || "");
  const rest = [song.album, song.year, song.duration ? clock(song.duration) : "", song.views ? views(song.views) + (cloud ? " plays" : " views") : "",
                song.likes ? views(song.likes) + " likes" : "", song.comments ? views(song.comments) + " comments" : ""].filter(Boolean).join(" · ");
  if (rest) sub.append((song.artist ? " · " : "") + rest);
  if (song.official) { const t = document.createElement("span"); t.className = "tag"; t.textContent = "Official"; title.append(t); }
  const st = document.createElement("div"); st.className = "state";
  text.append(title, sub, st);
  row.append(img, text);
  if (song.preview) {
    const b = document.createElement("button"); b.className = "icon"; b.setAttribute("aria-label", "Listen to a sample of " + song.title);
    const playing = find.previewing === song.preview;
    b.innerHTML = svg(playing ? "pause" : "play");
    b.onclick = () => {
      if (find.previewing === song.preview) { stopPreview(); renderFind(); return; }
      playSample(song);
    };
    row.append(b);
  }
  if (!song.preview && embedUrl(song.url || song.link)) {                    // no sample file: the site's own player in a small window
    row.classList.add("playable"); row.onclick = (e) => { if (!e.target.closest("button, a, input, select")) listenTo(song); };
    const b = document.createElement("button"); b.className = "icon"; b.setAttribute("aria-label", "Listen to " + song.title); b.title = "Listen"; b.innerHTML = svg("play");
    b.onclick = () => listenTo(song); row.append(b);
  }
  const req = requestFor(song), have = inLibrary(song);
  const get = document.createElement("button");
  if (req && isActive(req)) { st.textContent = stateLabel(req); get.textContent = "Requested"; get.disabled = true; }
  else if (have || (req && (req.state === "done" || req.state === "have"))) { st.textContent = "In your library"; st.classList.add("ok"); get.textContent = "Get again"; get.onclick = () => ask({ ...song, again: true }); }
  else { if (req && req.state === "failed") { st.textContent = stateLabel(req); st.classList.add("bad"); } get.textContent = "Get"; get.className = "primary"; get.onclick = () => ask(song); }
  row.append(get);
  const info = document.createElement("button"); info.className = "icon more"; info.innerHTML = svg("more");
  info.setAttribute("aria-label", "Details and link for " + song.title); info.title = "Details and link"; info.onclick = () => songInfo(song);
  row.append(info);
  return row;
}
function requestRow(r) {
  const row = document.createElement("div"); row.className = "frow";
  const text = document.createElement("div"); text.className = "text";
  const title = document.createElement("div"); title.className = "title"; title.textContent = r.title || r.url || "Link";
  const sub = document.createElement("div"); sub.className = "artist"; sub.textContent = [r.artist, r.kind === "video" ? "Video (MP4)" : r.kind === "podcast" ? "Podcast" : ""].filter(Boolean).join(" · ");
  const st = document.createElement("div"); st.className = "state" + (r.state === "done" ? " ok" : r.state === "failed" ? " bad" : ""); st.textContent = stateLabel(r);
  text.append(title, sub, st);
  const help = failedHelp(r);
  if (help) { const h = document.createElement("div"); h.className = "help"; h.textContent = help; text.append(h); }
  if (r.state === "downloading" && typeof r.pct === "number") { const p = document.createElement("progress"); p.max = 100; p.value = r.pct; text.append(p); }
  row.append(text);
  const button = (label, action) => { const b = document.createElement("button"); b.textContent = label; b.onclick = async () => { await requestsApi.act(r.id, action); await pollRequests(); }; row.append(b); };
  if (r.state === "failed") button("Try again", "retry");
  if (r.state === "failed" && (r.title || r.artist)) {
    const b = document.createElement("button"); b.textContent = "Other versions"; b.title = "Search for this song and pick another result";
    b.onclick = () => { $("fQuery").value = [r.artist, r.title].filter(Boolean).join(" "); if ([...$("fKind").options].some((o) => o.value === "youtube")) $("fKind").value = "youtube"; syncPickers(); runFind("search"); };
    row.append(b);
  }
  if (r.state === "have") button("Get anyway", "retry");
  if (!["searching", "downloading", "tagging"].includes(r.state)) button("Remove", "remove");
  return row;
}
function linkRow(t, i) {
  const row = document.createElement("label"); row.className = "frow";
  const box = document.createElement("input"); box.type = "checkbox"; box.checked = find.picked.has(i);
  box.onchange = () => { if (box.checked) find.picked.add(i); else find.picked.delete(i); renderLinkButtons(); };
  const text = document.createElement("div"); text.className = "text";
  const title = document.createElement("div"); title.className = "title"; title.textContent = t.title;
  const sub = document.createElement("div"); sub.className = "artist";
  sub.textContent = [t.artist || "Unknown artist", t.source, t.duration ? clock(t.duration) : ""].filter(Boolean).join(" · ");
  const st = document.createElement("div"); st.className = "state";
  if (inLibrary(t)) { st.textContent = "In your library"; st.classList.add("ok"); }
  text.append(title, sub, st);
  row.append(box, text);
  return row;
}
function renderLinkButtons() {
  const n = find.picked.size;
  $("fLinksGet").classList.toggle("hide", !find.links.length); $("fLinksAll").classList.toggle("hide", !find.links.length);
  $("fLinksGet").textContent = `Get ${n} selected`; $("fLinksGet").disabled = !n; $("fLinksGet").className = n ? "primary" : "";
  $("fLinksAll").textContent = n === find.links.length ? "Select none" : "Select all";
}
function csvRow(r) {
  const row = document.createElement("div"); row.className = "frow";
  const text = document.createElement("div"); text.className = "text";
  const title = document.createElement("div"); title.className = "title"; title.textContent = r.title;
  const sub = document.createElement("div"); sub.className = "artist"; sub.textContent = r.artist + "  ·  row " + r.csv_row;
  text.append(title, sub); row.append(text);
  return row;
}
function renderFind() {
  const fTabs = { results: "fTabResults", top: "fTabTop", links: "fTabLinks", csv: "fTabCsv", requests: "fTabReq" };
  selectTab(Object.values(fTabs), fTabs[find.tab]);
  $("fCountry").parentElement.classList.toggle("hide", find.tab !== "top" && find.tab !== "results");
  renderRecent(); syncPickers(); syncClears();
  $("fTabLinks").classList.toggle("hide", !(find.canCollect || source === drive));
  $("fLinksGo").textContent = find.canCollect ? "Find tracks" : "Send to my PC";
  $("fLinksHelp").classList.toggle("hide", find.tab !== "links");
  $("fSort").value = find.sort;
  $("fTopSource").classList.toggle("hide", find.tab !== "top"); renderTopSource();
  $("fSort").querySelector('option[value="views"]').hidden = $("fKind").value !== "youtube";
  showPreviewBar();
  for (const el of document.querySelectorAll(".pcOnly")) el.classList.toggle("hide", !find.canCollect);
  $("fLinksBox").classList.toggle("hide", find.tab !== "links"); $("fCsvBox").classList.toggle("hide", find.tab !== "csv");
  $("fQuery").closest(".bar").classList.toggle("hide", find.tab === "links" || find.tab === "csv");
  const active = find.requests.filter(isActive).length;
  $("fReqN").textContent = find.requests.length ? `(${active || find.requests.length})` : "";
  $("findBadge").textContent = active || ""; $("findBadge").classList.toggle("hide", !active);
  const box = $("fList"); const keep = box.scrollTop;
  if (find.tab === "links") {
    box.replaceChildren(...find.links.map(linkRow)); renderLinkButtons();
  } else if (find.tab === "csv") {
    const c = find.csv;
    box.replaceChildren(...((c && c.pending) || []).map(csvRow));
    $("fCsvPath").textContent = c ? c.path || "none chosen" : "…";
    $("fCsvRun").disabled = !(c && c.todo);
    $("fCsvRun").textContent = c && c.todo ? `Get ${c.todo} missing song${c.todo === 1 ? "" : "s"}` : "Nothing to get";
    if (c) $("fStatus").textContent = c.error ? "Could not read the CSV: " + c.error : !c.exists ? "Choose your Shazam CSV: paste its path on this PC."
      : `${c.songs} songs in the CSV · ${Object.entries(c.by_status || {}).map(([k, v]) => `${v} ${k}`).join(" · ")}. Downloaded songs are marked in the CSV as they finish.`;
  } else if (find.tab === "requests") {
    box.replaceChildren(...[...find.requests].reverse().map(requestRow));
    const failed = find.requests.filter((r) => r.state === "failed");
    if (failed.length > 1) {
      const all = document.createElement("button"); all.className = "showMore"; all.textContent = `Try all ${failed.length} failed again`;
      all.onclick = async () => { for (const r of failed) await requestsApi.act(r.id, "retry"); await pollRequests(); };
      box.prepend(all);
    }
    $("fStatus").textContent = find.requests.length
      ? (find.canCollect ? "" : source === drive ? "Sent to your PC through Google Drive. The PC downloads them while its web player (webserver.py) is running."
                                                   : "These wait on this device. They are sent to your PC once Google Drive is connected in Settings.")
      : "Nothing requested yet. Tap Get on a song.";
  } else {
    const list = sortedFind(find.tab === "top" ? find.top : find.results);
    box.replaceChildren(...list.map(findRow));
    const service = $("fKind").value === "youtube" ? "youtube" : "catalogue";
    const [lim, page, max] = find.tab === "top" ? [find.topLimit, FIND_PAGE.top, FIND_MAX.top] : [find.limit, FIND_PAGE[service], FIND_MAX[service]];
    if (list.length && list.length >= lim && lim < max) {
      const more = document.createElement("button"); more.className = "showMore"; more.textContent = `Show more (up to ${Math.min(max, lim + page)})`;
      more.onclick = () => runFind(find.tab === "top" ? "top" : "search", { more: true }); box.append(more);
    }
    if (find.tab === "top" && !list.length && find.topTried === find.country && find.canCollect && find.topSource !== "youtube") {
      const yt = document.createElement("button"); yt.className = "showMore"; yt.textContent = `Try YouTube's chart for ${placeName(find.country)}`;
      yt.onclick = () => setTopSource("youtube"); box.append(yt);
    }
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
  if (lastDone >= 0 && done > lastDone) liveCheck();       // a download finished: show the new song without stopping playback
  lastDone = done;
  renderFind();
  if ($("artistDialog").open && artistView.tab === "more") renderArtist();
  clearTimeout(find.timer);
  if (source === desktop && ($("findDialog").open || find.requests.some(isActive))) find.timer = setTimeout(pollRequests, 2000);
  else if (source === drive && $("findDialog").open && find.requests.some(isActive)) find.timer = setTimeout(pollRequests, 30000);
}
async function runFind(kind, { more = false } = {}) {
  find.tab = kind === "top" ? "top" : "results";
  const q = $("fQuery").value.trim(), how = $("fKind").value, service = how === "youtube" ? "youtube" : "catalogue";
  if (kind !== "top" && !q) { $("fStatus").textContent = "Type a song, an artist or an album."; renderFind(); return; }
  if (kind !== "top" && !more) {
    find.recent = [{ q, kind: how }, ...find.recent.filter((r) => r.q.toLowerCase() !== q.toLowerCase())].slice(0, RECENT_SEARCHES);
    settings.set("findRecent", find.recent);
    find.limit = FIND_PAGE[service];
  }
  if (more && kind === "top") find.topLimit = Math.min(FIND_MAX.top, find.topLimit + FIND_PAGE.top);
  else if (more) find.limit = Math.min(FIND_MAX[service], find.limit + FIND_PAGE[service]);
  if (kind === "top" && !more) find.topLimit = FIND_PAGE.top;
  $("fStatus").textContent = kind === "top" ? "Loading top songs…" : more ? "Loading more…" : "Searching…";
  renderFind();
  try {
    const songs = await catalogue(kind);
    if (kind === "top") { find.top = songs; find.topTried = find.country; } else find.results = songs;
    $("fStatus").textContent = songs.length ? `${songs.length} song${songs.length === 1 ? "" : "s"}.` + (songs.some((x) => x.preview) ? " ▶ plays a 30-second sample." : "") + (kind === "top" ? find.topNote || "" : "") : "Nothing found.";
  } catch (e) {
    $("fStatus").textContent = kind === "top" && source !== desktop ? "Top songs could not be loaded here. They work in the PC version."
                                                                    : "Could not reach the music catalogue (" + e.message + ").";
  }
  renderFind();
}
$("find").onclick = () => { renderListen(); $("findDialog").showModal(); pollRequests(); if (find.tab === "top" && !find.top.length) runFind("top"); focusField($("fQuery")); };
$("fClose").onclick = () => $("findDialog").close();
$("findDialog").addEventListener("close", () => { stopPreview(); });
$("fGo").onclick = () => runFind("search");
const RECENT_SEARCHES = 10;
/** Earlier searches as chips under the search box: one tap runs one again. */
function renderRecent() {
  const box = $("fRecent"), show = find.tab === "results" && find.recent.length > 0;
  box.classList.toggle("hide", !show);
  if (!show) return;
  const lead = document.createElement("span"); lead.textContent = "Recent:";
  const chips = find.recent.map((r) => {
    const b = document.createElement("button"); b.type = "button"; b.textContent = r.q; b.title = "Search again for " + r.q;
    b.setAttribute("aria-pressed", String(r.q === $("fQuery").value.trim()));
    b.onclick = () => { $("fQuery").value = r.q; if ([...$("fKind").options].some((o) => o.value === r.kind)) $("fKind").value = r.kind; runFind("search"); };
    return b;
  });
  const clear = document.createElement("button"); clear.type = "button"; clear.className = "quiet"; clear.textContent = "Clear"; clear.setAttribute("aria-label", "Forget recent searches");
  clear.onclick = () => { find.recent = []; settings.set("findRecent", []); renderRecent(); };
  box.replaceChildren(lead, ...chips, clear);
}
function searchArtist(name) {
  $("fQuery").value = name;
  if ($("fKind").value !== "youtube") $("fKind").value = "artist";
  if (!$("findDialog").open) $("findDialog").showModal();
  runFind("search");
}
function sortedFind(list) {
  const by = { title: (a, b) => a.title.localeCompare(b.title), artist: (a, b) => a.artist.localeCompare(b.artist) || a.title.localeCompare(b.title),
               newest: (a, b) => (b.year || "").localeCompare(a.year || ""), longest: (a, b) => (b.duration || 0) - (a.duration || 0),
               shortest: (a, b) => (a.duration || 1e9) - (b.duration || 1e9), views: (a, b) => (b.views || 0) - (a.views || 0) }[find.sort];
  return by ? [...list].sort(by) : list;
}
$("fTopLang").add(new Option("By country", ""));
for (const lang of Object.keys(LANGUAGE_CHARTS)) $("fTopLang").add(new Option(lang, lang));
function setTopLang(lang) {
  find.topLang = LANGUAGE_CHARTS[lang] ? lang : ""; $("fTopLang").value = find.topLang; settings.set("topLang", find.topLang);
  document.body.classList.toggle("topLang", !!find.topLang); syncPickers();
}
$("fTopLang").onchange = () => { setTopLang($("fTopLang").value); find.top = []; find.tab = "top"; runFind("top"); };
for (const [k, label] of Object.entries(FIND_SORTS)) $("fSort").add(new Option(label, k));
$("fSort").onchange = () => { find.sort = $("fSort").value; settings.set("findSort", find.sort); renderFind(); };
// countries: the ones you use most as buttons, the rest in the list
function useCountry(code) {
  find.country = code; $("fCountry").value = code; settings.set("country", code);
  find.countryUse[code] = (find.countryUse[code] || 0) + 1; settings.set("countryUse", find.countryUse);
  renderCountryChips();
}
function renderTopSource() {
  const opts = [["apple", "Apple Music"], ...(find.canCollect || yt.on ? [["youtube", "YouTube"]] : [])];
  if (!opts.some(([k]) => k === find.topSource)) find.topSource = "apple";
  $("fTopSource").replaceChildren(...opts.map(([k, label]) => {
    const b = document.createElement("button"); b.type = "button"; b.textContent = label; b.setAttribute("aria-pressed", String(find.topSource === k));
    b.onclick = () => setTopSource(k); return b;
  }));
}
function setTopSource(k) {
  find.topSource = k; settings.set("topSource", k); renderTopSource();
  find.top = []; find.tab = "top"; runFind("top");
}
/** A country was picked: show its chart, or redo the search in it. Always loads by itself. */
function countryChanged() {
  find.top = []; setTopLang("");
  if (find.tab === "results" && $("fQuery").value.trim() && $("fKind").value !== "youtube") runFind("search");
  else { find.tab = "top"; runFind("top"); }
}
function renderCountryChips() {
  const codes = [...Object.keys(REGIONS), ...Object.keys(COUNTRIES)].sort((a, b) => (find.countryUse[b] || 0) - (find.countryUse[a] || 0)).filter((c) => find.countryUse[c] || c === find.country);
  if (!codes.includes(find.country)) codes.unshift(find.country);
  for (const c of COUNTRY_DEFAULTS) if (codes.length < COUNTRY_CHIPS && !codes.includes(c)) codes.push(c);    // until you have favourites
  const flag = (c) => c.toUpperCase().replace(/./g, (ch) => String.fromCodePoint(127397 + ch.charCodeAt(0)));
  $("fCountryChips").replaceChildren(...codes.slice(0, COUNTRY_CHIPS).map((c) => {
    const b = document.createElement("button"); b.type = "button"; b.setAttribute("aria-pressed", String(c === find.country));
    if (REGIONS[c]) b.append(REGIONS[c].icon);
    else { const img = new Image(); img.alt = ""; img.loading = "lazy"; img.src = `${FLAG_IMAGES}/${c}.png`; img.onerror = () => img.replaceWith(flag(c)); b.append(img); }   // Windows has no flag emoji
    b.title = placeName(c); b.setAttribute("aria-label", placeName(c));
    b.onclick = () => { useCountry(c); countryChanged(); };
    return b;
  }));
}
// sample player with a seek bar
function showPreviewBar() {
  const on = !!find.previewing;
  $("fPrev").classList.toggle("hide", !on);
  if (!on) return;
  $("fPrevTitle").textContent = find.previewTitle || "Sample";
  $("fPrevPlay").innerHTML = svg(find.preview.paused ? "play" : "pause");
  $("fPrevPlay").setAttribute("aria-label", find.preview.paused ? "Play the sample" : "Pause the sample");
}
guard.setLevel(find.preview, () => (levelOn ? typicalNow() : 1));   // a sample is never louder than the songs
find.preview.addEventListener("timeupdate", () => {
  const d = find.preview.duration || 30, t = find.preview.currentTime || 0;
  if (!find.seekingPreview) $("fPrevSeek").value = Math.round((t / d) * 1000);
  $("fPrevTime").textContent = clock(t) + " / " + clock(d);
});
for (const ev of ["play", "pause"]) find.preview.addEventListener(ev, showPreviewBar);
$("fPrevSeek").addEventListener("input", () => { find.seekingPreview = true; });
$("fPrevSeek").addEventListener("change", () => { const d = find.preview.duration || 30; find.preview.currentTime = ($("fPrevSeek").value / 1000) * d; find.seekingPreview = false; });
$("fPrevPlay").onclick = () => { if (find.preview.paused) find.preview.play().catch(() => {}); else find.preview.pause(); };
$("fPrevStop").onclick = () => { stopPreview(); renderFind(); };
// details of a found song
function songInfo(song) {
  find.info = song;
  const img = $("inArt"); img.hidden = !song.art; if (song.art) img.src = song.art.replace("/200x200bb.", "/600x600bb.");
  $("inTitle").textContent = song.title; $("inArtist").textContent = song.artist || "Unknown artist";
  const facts = [["Album", song.album], ["Year", song.year], ["Genre", song.genre], ["Length", song.duration ? clock(song.duration) : ""],
                 [/soundcloud\.com/.test(song.url || "") ? "Plays" : "Views", song.views ? views(song.views) : ""], ["Likes", song.likes ? views(song.likes) : ""],
                 ["Reposts", song.reposts ? views(song.reposts) : ""], ["Comments", song.comments ? views(song.comments) : ""], ["Channel", song.channel ? song.channel + (song.official ? " (official)" : "") : ""],
                 ["Store", song.country], ["In your library", inLibrary(song) ? "Yes" : "No"]].filter((f) => f[1]);
  $("inFacts").replaceChildren(...facts.map(([k, v]) => { const tr = document.createElement("tr"); const a = document.createElement("td"); a.textContent = k; const b = document.createElement("td"); b.textContent = v; tr.append(a, b); return tr; }));
  const link = song.link || song.url || "";
  $("inLink").textContent = link || "No page for this song"; $("inOpen").classList.toggle("hide", !link); $("inCopy").disabled = !link;
  if (link) $("inOpen").href = link;
  $("inOpen").textContent = /youtube|youtu\.be/.test(link) ? "Open on YouTube" : /apple\.com/.test(link) ? "Open in Apple Music" : "Open in a new tab";
  $("inYt").classList.toggle("hide", !find.canCollect || /youtube/.test(link));
  $("inListen").classList.toggle("hide", !embedUrl(link)); $("inLike").classList.toggle("hide", !find.canCollect);
  $("infoDialog").showModal();
}
$("inClose").onclick = () => $("infoDialog").close();
$("inListen").onclick = () => { $("infoDialog").close(); listenTo(find.info); };
$("inLike").onclick = () => { $("infoDialog").close(); newSongsLike(find.info); };
/** Play a found song with the player of the site it is on (YouTube, SoundCloud), in a small window. */
function listenTo(song) {
  const src = embedUrl(song.url || song.link); if (!src) return;
  if (!player.paused) player.pause();
  stopPreview();
  find.info = song;
  $("liTitle").textContent = song.title; $("liInfo").textContent = [song.artist, song.views ? views(song.views) + " plays" : "", song.likes ? views(song.likes) + " likes" : ""].filter(Boolean).join(" · ");
  $("liGet").classList.toggle("hide", !find.canCollect && source !== drive);
  $("liOut").href = song.url || song.link; $("liNo").classList.add("hide"); $("liWait").classList.remove("hide"); $("listenDialog").showModal();
  closeFrame = guard.openFrame($("liFrame"), $("liCover"), src, () => { $("liWait").classList.add("hide"); $("liNo").classList.remove("hide"); });
}
let closeFrame = () => {};
$("listenDialog").addEventListener("close", () => { closeFrame(); $("liFrame").src = "about:blank"; });
$("liClose").onclick = () => $("listenDialog").close();
$("liGet").onclick = () => { ask(find.info); $("listenDialog").close(); };
/** New songs like one song, from the site's own station (the PC asks YouTube or SoundCloud). Shown as results to listen to and get. */
async function newSongsLike(song) {
  if (!$("findDialog").open) { $("findDialog").showModal(); pollRequests(); }
  find.tab = "search"; find.results = []; renderFind();
  $("fStatus").textContent = `Looking for songs like ${song.title}…`;
  try {
    const link = song.url || song.source || song.link || "";
    const r = await fetch("api/station?url=" + encodeURIComponent(/youtu|soundcloud/.test(link) ? link : "") + "&q=" + encodeURIComponent(`${song.artist || ""} ${song.title}`.trim()), { cache: "no-store" });
    const data = await r.json(); if (!r.ok) throw new Error(data.error || "no answer");
    find.results = data; find.tab = "search"; renderFind();
    $("fStatus").textContent = data.length ? `${data.length} songs like ${song.title}. ▶ listens, Get adds one to your library.` : "No station for this song.";
  } catch (e) { $("fStatus").textContent = "Could not get songs like this: " + e.message; }
}

// ---------- station: an endless queue of songs like one song, from your own library ----------
// ---------- station: a growing list of songs like one song, shown as its own view ----------
const STATION_ID = "station", STATION_REFILL = 5, STATIONS_KEPT = 5;
const station = { seed: null, list: [], used: new Set(), sameLang: false, recent: [] };
/** Add songs like the seed to the end of the station's list. Returns how many were added. */
function stationMore() {
  const seed = station.seed && state.byId.get(station.seed); if (!seed) { station.seed = null; return 0; }
  const langs = new Set(seed.langs || []);
  const pool = state.all.filter((s) => kindNow(s) === kindNow(seed) && (!station.sameLang || (s.langs || []).some((l) => langs.has(l))));
  const ids = stationFrom(seed, pool, { skip: station.used, weight: (s) => shuffleWeight(habits[habitKey(s)]) });
  for (const id of ids) station.used.add(id);
  station.list.push(...ids);
  if (stationPlaying()) state.order = station.list.slice();
  if (state.playlistId === STATION_ID) refresh(false);
  return ids.length;
}
const stationPlaying = () => !!station.seed && station.list.includes(state.current);
function startStation(song) {
  station.seed = song.id; station.list = [song.id]; station.used = new Set([song.id]);
  if (!stationMore()) { station.seed = null; station.list = []; toast("Nothing in your library is like this song yet"); return; }
  station.recent = [song.id, ...station.recent.filter((id) => id !== song.id)].slice(0, STATIONS_KEPT); settings.set("stations", station.recent);
  state.artist = ""; state.group = null; state.playlistId = STATION_ID; scroller.scrollTop = 0; refresh(false); slideRows(1);
  state.order = station.list.slice(); state.played.clear();
  if (state.shuffle) toggleShuffle();
  if (state.current !== song.id || player.paused) playSong(song.id);
}
function stopStation(quiet) {
  if (!station.seed) return;
  station.seed = null; station.list = [];
  if (state.playlistId === STATION_ID) { state.playlistId = ""; refresh(false); slideRows(-1); }
  if (!quiet) toast("Station stopped");
  renderQueue();
}
/** New picks after the song now playing (or the seed). */
function refreshStation() {
  const keep = stationPlaying() ? state.current : station.seed;
  station.list = [keep]; station.used = new Set([station.seed, keep]); stationMore();
}
async function saveStation() {
  const seed = state.byId.get(station.seed); if (!seed) return;
  const id = newId(), name = `Station: ${seed.title}`;
  await saveLists(playlists.add(makeList(state.lists, id, name), id, station.list));
  toast(`Saved as "${name}"`);
}
function openStationMenu() {
  const seed = state.byId.get(station.seed); if (!seed) return;
  $("stTitle").textContent = "Station from " + seed.title;
  $("stSame").setAttribute("aria-pressed", String(station.sameLang));
  $("stNew").classList.toggle("hide", !find.canCollect);
  $("stationDialog").showModal();
}
$("stRefresh").onclick = () => { $("stationDialog").close(); refreshStation(); toast("New picks"); };
$("stSave").onclick = () => { $("stationDialog").close(); saveStation(); };
$("stSame").onclick = () => { station.sameLang = !station.sameLang; $("stSame").setAttribute("aria-pressed", String(station.sameLang)); refreshStation(); };
$("stNew").onclick = () => { $("stationDialog").close(); const s = state.byId.get(station.seed); if (s) newSongsLike(s); };
$("stStop").onclick = () => { $("stationDialog").close(); stopStation(); };
function renderRecentStations() {
  const ids = station.recent.filter((id) => state.byId.has(id));
  $("quRecent").classList.toggle("hide", !ids.length);
  $("quRecentList").replaceChildren(...ids.map((id) => {
    const s = state.byId.get(id), b = document.createElement("button"); b.type = "button"; b.textContent = "📻 " + s.title;
    b.onclick = () => { $("queueDialog").close(); startStation(s); }; return b;
  }));
}
$("sdStation").onclick = () => { const s = state.byId.get(state.menuFor); $("songDialog").close(); if (s) { if (station.seed === s.id) stopStation(); else startStation(s); } };
$("sdKind").onclick = () => { const s = state.byId.get(state.menuFor); $("songDialog").close(); if (s) setKind(s, kindNow(s) === "long" ? "song" : "long"); };
$("sdStationNew").onclick = () => { const s = state.byId.get(state.menuFor); $("songDialog").close(); if (s) newSongsLike(s); };
$("quStationStop").onclick = () => stopStation();
$("npStation").innerHTML = svg("radio");
$("npStation").onclick = () => {
  const s = state.byId.get(state.current); if (!s) return;
  if (station.seed === s.id) { state.playlistId = STATION_ID; refresh(false); if (narrow()) setPanel(false); return; }   // already on: show its list
  startStation(s); if (narrow()) setPanel(false);
};
$("inArtist").onclick = () => { $("infoDialog").close(); searchArtist(find.info.artist); };
$("inCopy").onclick = async () => {
  const link = find.info.link || find.info.url;
  try { await navigator.clipboard.writeText(link); toast("Link copied"); } catch (e) { prompt("Copy the link:", link); }
};
$("inYt").onclick = () => { $("infoDialog").close(); $("fQuery").value = `${find.info.artist} ${find.info.title}`; $("fKind").value = "youtube"; runFind("search"); };
$("fQuery").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); runFind("search"); } });
$("fKind").onchange = () => { if ($("fQuery").value.trim()) runFind("search"); };
$("fTabResults").onclick = () => { find.tab = "results"; $("fStatus").textContent = ""; renderFind(); };
$("fTabTop").onclick = () => { if (find.top.length) { find.tab = "top"; $("fStatus").textContent = ""; renderFind(); } else runFind("top"); };
$("fTabReq").onclick = () => { find.tab = "requests"; pollRequests(); };
$("fTabLinks").onclick = () => { find.tab = "links"; $("fStatus").textContent = find.links.length ? "" : "Playlists and albums list all their tracks; you choose which to get."; renderFind(); focusField($("fLinks")); };
$("fYt").onclick = () => { $("fYt").href = "https://www.youtube.com/" + ($("fQuery").value.trim() ? "results?search_query=" + encodeURIComponent($("fQuery").value.trim()) : ""); };
$("fLinksGo").onclick = async () => {
  const text = $("fLinks").value.trim(); if (!text) { $("fLinks").focus(); return; }
  if (!find.canCollect) {                    // phone or car: each line goes to the PC as a request; the PC names it from the page
    const kind = $("fLinkKind").value, lines = text.split(/\s*\n\s*/).filter(Boolean);
    let sent = 0;
    for (const line of lines) {
      const link = (line.match(/https?:\/\/\S+/) || [])[0], [a, ...t] = line.split(" - ");
      const hint = link ? line.replace(link, "").replace(/\s+/g, " ").trim().slice(0, 200) : "";
      try { await requestsApi.add(link ? { url: link, kind, ...(hint ? { hint } : {}) } : t.length ? { artist: a.trim(), title: t.join(" - ").trim(), kind } : { artist: "", title: line, kind }); sent++; }
      catch (e) { $("fStatus").textContent = "Could not send: " + e.message; return; }
    }
    toast(`${sent} sent to your PC`); $("fLinks").value = ""; find.tab = "requests"; pollRequests(); return;
  }
  $("fStatus").textContent = "Reading the links… (playlists can take a little while)"; $("fLinksGo").disabled = true;
  try {
    const r = await fetch("api/links", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
    const found = await r.json();
    if (!r.ok) throw new Error(found.error || r.status);
    const errors = found.filter((x) => x.error);
    find.links = found.filter((x) => !x.error);
    find.picked = new Set(find.links.map((t, i) => i).filter((i) => !inLibrary(find.links[i])));
    $("fStatus").textContent = `${find.links.length} track(s) found` + (errors.length ? ` · ${errors.length} link(s) failed: ${errors.map((e) => e.error).join("; ")}` : "") +
                               (find.links.length ? ". Songs you already have are not ticked." : "");
  } catch (e) { $("fStatus").textContent = "Could not read the links: " + e.message; }
  $("fLinksGo").disabled = false; renderFind();
};
$("fLinksAll").onclick = () => { find.picked = find.picked.size === find.links.length ? new Set() : new Set(find.links.map((t, i) => i)); renderFind(); };
$("fLinksGet").onclick = async () => {
  const items = [...find.picked].sort((a, b) => a - b).map((i) => find.links[i]).map((t) => ({ artist: t.artist, title: t.title, url: t.url, again: inLibrary(t), kind: $("fLinkKind").value }));
  if (!items.length) return;
  try {
    const r = await fetch("api/requests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items }) });
    const added = await r.json();
    toast(`${added.length} song(s) requested`); find.links = []; find.picked = new Set(); $("fLinks").value = ""; find.tab = "requests"; pollRequests();
  } catch (e) { toast("Could not request them: " + e.message); }
};
async function loadCsv() {
  try { find.csv = await (await fetch("api/csv", { cache: "no-store" })).json(); } catch (e) { find.csv = { error: e.message }; }
  renderFind();
}
$("fTabCsv").onclick = () => { find.tab = "csv"; find.csv = null; $("fStatus").textContent = "Reading the CSV…"; renderFind(); loadCsv(); };
$("fCsvSet").onclick = async () => {
  const path = $("fCsvIn").value.trim(); if (!path) return;
  const r = await fetch("api/csv", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { $("fStatus").textContent = j.error || "Not changed"; return; }
  $("fCsvIn").value = ""; loadCsv();
};
$("fCsvRun").onclick = async () => {
  $("fCsvRun").disabled = true;
  try {
    const j = await (await fetch("api/csv", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).json();
    toast(`${j.added} song(s) from the CSV requested`); find.tab = "requests"; pollRequests();
  } catch (e) { toast("Could not start: " + e.message); $("fCsvRun").disabled = false; }
};
$("fCountry").onchange = () => { useCountry($("fCountry").value); countryChanged(); };
find.preview.addEventListener("ended", () => {
  const list = (find.sampleList || []).filter((s) => s.preview), i = list.findIndex((s) => s.preview === find.previewing);
  const next = i >= 0 ? list[i + 1] : null;
  if (next && ($("findDialog").open || $("artistDialog").open)) { find.previewing = ""; playSample(next); return; }
  stopPreview(); renderFind();
});
player.addEventListener("play", () => { if (find.previewing) { stopPreview(); if ($("findDialog").open) renderFind(); } });

// ---------- search, sort, filter ----------
let searchTimer = 0;
$("search").addEventListener("input", () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { state.query = $("search").value; scroller.scrollTop = 0; refresh(false); }, 120); });
$("viewBtn").onclick = () => { state.layout = state.layout === "grid" ? "list" : "grid"; scroller.scrollTop = 0; refresh(false); slideRows(0); };
$("groupBy").add(new Option("All songs", ""));
for (const [k, label] of Object.entries(GROUPS)) $("groupBy").add(new Option(label, k));
$("groupBy").hidden = true;
// Tabs: Songs, Long (lectures, podcasts, videos), then the ways to group songs into folders.
const LONG_TAB = "~long";
$("groupTabs").replaceChildren(...[["", "Songs"], [LONG_TAB, "Long"], ...Object.entries(GROUPS)].map(([k, label]) => {
  const b = document.createElement("button"); b.type = "button"; b.setAttribute("role", "tab"); b.dataset.by = k; b.textContent = label;
  b.onclick = () => {
    if (!pagerSwitch) cleanupPager();
    const kind = k === LONG_TAB ? "long" : "song", by = k === LONG_TAB ? "" : k;
    if (state.kind !== kind) { state.kind = kind; if ($("groupBy").value === by) { state.group = null; state.artist = ""; state.playlistId = ""; scroller.scrollTop = 0; refresh(false); if (!pagerSwitch) slideRows(kind === "long" ? 1 : -1); return; } }
    $("groupBy").value = by; $("groupBy").dispatchEvent(new Event("change"));
  };
  return b;
}));
$("groupBy").onchange = () => {
  const order = ["", ...Object.keys(GROUPS)], dir = Math.sign(order.indexOf($("groupBy").value) - order.indexOf(state.groupBy));
  state.groupBy = $("groupBy").value; state.group = null; state.artist = ""; state.playlistId = ""; scroller.scrollTop = 0; refresh(false);
  if (dir && !pagerSwitch) slideRows(dir);                  // the new view comes from the side its tab is on (a swipe moves it itself)
};
$("sort").addEventListener("change", () => slideRows(0)); $("langFilter").addEventListener("change", () => slideRows(0));
$("sort").onchange = () => { state.sort = $("sort").value; settings.set("sort", state.sort); scroller.scrollTop = 0; refresh(false); };
$("favOnly").onclick = () => {
  state.favOnly = People.nextFavFilter(state.favOnly || "", people.policy, people.me?.id || "") || "";
  if (state.favOnly) toast(people.me ? People.FAV_FILTERS[favFilterNow()] : "Favourites");
  setModeIcons(); scroller.scrollTop = 0; refresh(false);
};
$("langFilter").onchange = () => { state.language = $("langFilter").value; scroller.scrollTop = 0; refresh(false); };

// ---------- choosers: a sheet of big options instead of a small drop-down ----------
const pickers = [];
function enhanceSelect(id, title) {
  const sel = $(id); sel.hidden = true;
  const b = document.createElement("button"); b.type = "button"; b.className = "pick"; b.id = id + "Pick"; b.setAttribute("aria-haspopup", "dialog");
  sel.after(b); b.onclick = (e) => { e.preventDefault(); openPicker(sel, title); };
  sel.addEventListener("change", syncPickers);
  pickers.push([sel, b, title]);
}
function syncPickers() {
  for (const [sel, b, title] of pickers) {
    const o = sel.selectedOptions[0], label = o ? o.textContent : title;
    b.textContent = label; b.insertAdjacentHTML("beforeend", svg("collapse"));
    b.classList.toggle("active", sel.classList.contains("active")); b.setAttribute("aria-label", `${title}: ${label}`);
    b.classList.toggle("unset", sel.value === "");
  }
}
function openPicker(sel, title) {
  $("pkTitle").textContent = title;
  const box = $("pkList"); box.replaceChildren();
  const add = (o) => {
    if (o.hidden || o.disabled) return;
    const b = document.createElement("button"); b.type = "button"; b.textContent = o.textContent; b.setAttribute("aria-pressed", String(o.selected));
    b.onclick = () => { sel.value = o.value; $("pickDialog").close(); sel.dispatchEvent(new Event("change")); syncPickers(); };
    box.append(b);
  };
  for (const child of sel.children) {
    if (child.tagName === "OPTGROUP") { const h = document.createElement("h3"); h.textContent = child.label; box.append(h); for (const o of child.children) add(o); }
    else add(child);
  }
  $("pickDialog").showModal();
  (box.querySelector('[aria-pressed="true"]') || box.querySelector("button"))?.focus();
}
for (const [id, title] of [["fTopLang", "Top songs in"], ["langFilter", "Language"], ["sort", "Sort by"], ["fKind", "Search in"], ["fCountry", "Country or region"],
                           ["fSort", "Sort the results"], ["fLinkKind", "Save as"]]) enhanceSelect(id, title);

// ---------- every search box: a clear button that shows whenever there is text ----------
const clears = [];
for (const inp of document.querySelectorAll('input[type="search"]')) {
  const x = document.createElement("button"); x.type = "button"; x.className = "clearX hide"; x.textContent = "✕"; x.setAttribute("aria-label", "Clear the search");
  inp.after(x); inp.parentElement.classList.add("hasClear");
  const sync = () => x.classList.toggle("hide", !inp.value);
  inp.addEventListener("input", sync);
  x.onclick = () => { inp.value = ""; inp.dispatchEvent(new Event("input", { bubbles: true })); sync(); inp.focus(); };
  clears.push(sync);
}
function syncClears() { for (const f of clears) f(); }

// ---------- the big player: half the screen on the left or right (car, tablet, computer), the whole screen on a phone ----------
const panel = { open: false, side: "left", wish: null };       // wish: "1" open, "0" closed, null = decide by the device
try { panel.side = localStorage.getItem("npSide") === "right" ? "right" : "left"; panel.wish = localStorage.getItem("npOpen"); } catch (e) { /* defaults */ }
const narrow = () => matchMedia("(max-width: 900px)").matches;
const touchy = () => matchMedia("(pointer: coarse)").matches || !!document.documentElement.dataset.touch;
/** The calmer second page (its own markup and look over this code): a narrow player panel beside the covers, and a quieter sound wave. */
const CALM_UI = document.documentElement.dataset.ui === "v2";
const carLike = () => document.documentElement.dataset.size === "large" || (touchy() && matchMedia("(min-width: 1000px)").matches);
/** Where the big player comes from and leaves to: below on narrow screens, its own side on wide ones. */
const panelAway = () => (narrow() ? "translateY(100%)" : `translateX(${panel.side === "left" ? "-100%" : "100%"})`);
let panelMove = 0;
function setPanel(open, side, remember = true) {
  const was = panel.open, wasSide = panel.side, el = $("player"), turn = ++panelMove;
  if (side) panel.side = side;
  panel.open = open;
  const apply = () => {
    document.body.classList.toggle("np", open);
    document.body.classList.toggle("np-left", open && panel.side === "left"); document.body.classList.toggle("np-right", open && panel.side === "right");
    requestAnimationFrame(() => { readRow(); refreshHeights(); });
  };
  if (calm() || panelInstant || was === open && wasSide === panel.side) apply();
  else if (open) {                                        // rises (or slides in from its side); a change of side slides in from the new one
    apply(); el.animate([{ transform: panelAway(), opacity: 0.6 }, { transform: "none", opacity: 1 }], { duration: 420, easing: SPRING });
  } else {                                                // leaves the way it came, then the bar comes up
    const side0 = panel.side; panel.side = wasSide; const away = panelAway(); panel.side = side0;
    el.animate([{ transform: "none", opacity: 1 }, { transform: away, opacity: 0.5 }], { duration: 240, easing: "cubic-bezier(.4, 0, 1, 1)" }).finished.then(() => {
      if (turn !== panelMove) return;
      apply(); el.animate([{ transform: "translateY(100%)" }, { transform: "none" }], { duration: 300, easing: SPRING });
    }, () => {});
  }
  if (remember) { panel.wish = open ? "1" : "0"; try { localStorage.setItem("npSide", panel.side); localStorage.setItem("npOpen", panel.wish); } catch (e) { /* this visit */ } }
  $("npExpand").setAttribute("aria-expanded", String(open));
  if (open) { waveLoop(); const song = state.byId.get(state.current); if (song && wave.key !== habitKey(song)) loadWave(song); }
}
/** When a song starts: the big player opens by itself on car-sized screens (unless it was closed, or tiles are shown beside the half-screen player). */
function panelOnPlay() {
  if (panel.open || narrow()) return;
  if (panel.wish === "1" || (panel.wish === null && carLike() && (CALM_UI || state.layout !== "grid"))) setPanel(true, null, false);
}
$("npExpand").innerHTML = svg("expand"); $("npClose").innerHTML = svg("collapse"); $("npSwap").innerHTML = svg("swap");
$("npExpand").onclick = () => setPanel(true);
$("npCover").onclick = () => { if (!panel.open) setPanel(true); };
$("npClose").onclick = () => setPanel(false);
$("npSwap").onclick = () => setPanel(true, panel.side === "left" ? "right" : "left");
// ---------- gestures ----------
// One finger, by where it starts:            sideways                         up / down
//   the list (no folder open)                previous / next tab              (scrolls)
//   the list inside a folder/artist/playlist right: back                      down at the top: back
//   the player bar                           previous / next song             up: big player
//   the big player                           previous / next song             down: back to the bar
//   the wave in the big player               seek (handled by the wave itself)
//   a window (Settings, Get new music, ...)  -                                down at its top: close
// Two fingers sideways move the big player to that side. A long press on a row starts selecting with it.
// Sliders, the wave, text fields and strips that scroll sideways keep their own touch.
// Touch events, not pointer events: the browser cancels pointers when it thinks a pinch began, but keeps sending touches.
const SWIPE_PX = 70, SWIPE_START = 12, CLOSE_PX = 110, LONG_PRESS_MS = 550;
const OWN_TOUCH = "#fastScroll, #letters, #wave, input, textarea, select, .gtabs, .filters, #selBar, .chips, .tabs, #lyricsPanel";
let swipe = null;
function stepTab(dir) {
  const tabs = [...$("groupTabs").children].filter((b) => !b.classList.contains("hide")), at = tabs.findIndex((b) => b.getAttribute("aria-selected") === "true"), to = tabs[at + dir];
  if (!to) return false;
  to.click(); to.scrollIntoView?.({ block: "nearest", inline: "center" });
  return true;
}
/** The song a swipe would go to: the next (dir 1) or the previous (dir -1), or null. */
function neighbourSong(dir) {
  return dir > 0 ? (state.upNext[0] || nextId(state.order, state.current, { shuffle: false, repeat: state.repeat === "off" ? "off" : "all", manual: true, played: state.played }))
                 : previousId(state.order, state.current);
}
const COVER_SWAP_MS = 700;                      // the incoming cover stays until the real one has loaded, at most this long
/** The playing song slides away with the finger and the next (or previous) one slides in from the other side. */
function swipeSong(dir, box) {
  const id = neighbourSong(dir);
  if (!state.current || !id) { box.style.transition = "transform .2s"; box.style.transform = ""; return false; }
  const go = () => { if (dir > 0) goNext(true); else playSong(id); };
  if (calm()) { box.style.transform = ""; go(); return true; }
  box.style.transition = "transform .16s ease-in, opacity .16s"; box.style.transform = `translateX(${-dir * 110}%)`; box.style.opacity = "0";
  setTimeout(() => {
    go();
    box.style.transition = "none"; box.style.transform = `translateX(${dir * 60}%)`;
    requestAnimationFrame(() => requestAnimationFrame(() => { box.style.transition = "transform .22s ease-out, opacity .22s"; box.style.transform = ""; box.style.opacity = ""; }));
  }, 160);
  return true;
}
// Pulling a window down closes it only when that is clearly meant:
//  - a pull that starts on the window's top strip (handle and title) always may close;
//  - a pull that starts on a list may close only if nothing in the window can scroll, or the list has rested at its top for a
//    moment; a swipe that has just scrolled the list to its top only stops there. Such a pull also has to go further.
const DRAG_WATCH_MS = 600, DRAG_IDLE_MS = 3000;          // a drag whose finger has not moved for this long is ended
const PULL_ZONE_PX = 76, PULL_REST_MS = 900, PULL_FAR = 1.7;
let lastScroll = 0;
document.addEventListener("scroll", () => { lastScroll = Date.now(); }, { capture: true, passive: true });
function dialogAtTop(target, dlg) {
  for (let el = target; el && el !== dlg.parentElement; el = el.parentElement) if (el.scrollTop > 0) return false;
  return true;
}
/** 0: this touch may not close the window; 1: it may; PULL_FAR: it may, with a longer pull. */
function pullToClose(e, dlg) {
  if (!dialogAtTop(e.target, dlg)) return 0;
  if (e.touches[0].clientY - dlg.getBoundingClientRect().top <= PULL_ZONE_PX) return 1;
  let scrolls = false;
  for (let el = e.target; el && el !== dlg.parentElement; el = el.parentElement) if (el.scrollHeight > el.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(el).overflowY)) scrolls = true;
  if (!scrolls) return 1;
  return Date.now() - lastScroll > PULL_REST_MS ? PULL_FAR : 0;
}
// Elements moved by a drag go back to their own styles afterwards.
function place2(els, transform, opacity) { for (const el of els) { el.style.transition = "none"; el.style.transform = transform; el.style.opacity = opacity === undefined ? "" : String(opacity); } }
/** Move elements to a transform with the spring, then run done (instantly with Movement off). */
// Settling animations still running. A new swipe finishes them first: otherwise the old one's ending would move the new swipe's
// list, or step the tab back (swiping fast then flipped between two tabs).
let settling = [];
function settle(els, transform, opacity, ms, done) {
  if (calm()) { place2(els, "", undefined); done?.(); return; }
  for (const el of els) { el.style.transition = `transform ${ms}ms ${SPRING}, opacity ${ms}ms`; el.style.transform = transform; el.style.opacity = opacity === undefined ? "" : String(opacity); }
  const job = { done: () => { settling = settling.filter((j) => j !== job); clearTimeout(job.timer); done?.(); } };
  job.timer = setTimeout(job.done, ms); settling.push(job);
}
function finishSettling() { for (const job of [...settling]) job.done(); }
const clear = (els) => { for (const el of els) { el.style.transition = el.style.transform = el.style.opacity = el.style.willChange = ""; } };
const tabCan = (dir) => { const tabs = [...$("groupTabs").children].filter((b) => !b.classList.contains("hide")), at = tabs.findIndex((b) => b.getAttribute("aria-selected") === "true"); return !!tabs[at + dir]; };
let panelInstant = false, pagerSwitch = false;
document.addEventListener("touchstart", (e) => {
  if (swipe && e.touches.length > 1 && swipe.n === 1 && swipe.drag) return;   // a palm or second finger: the running swipe goes on
  if (swipe?.drag && !swipe.drag.ended) {                          // another finger landed while dragging: that drag ends here
    if (e.touches.length > 1) return;
    endDrag(swipe.drag);
  }
  const t = e.target, own = !!t.closest?.(OWN_TOUCH), dlg = t.closest?.("dialog[open]");
  swipe = { id: e.touches[0].identifier, n: e.touches.length, x: [...e.touches].map((p) => p.clientX), y: e.touches[0].clientY, done: own && e.touches.length === 1, mode: "",
            zone: dlg ? "dialog" : t.closest?.("#player") ? "player" : t.closest?.("#scroller, #banner") ? "list" : "",
            dlg: dlg && pullToClose(e, dlg) ? dlg : null, far: dlg ? pullToClose(e, dlg) || 1 : 1,
            inside: !$("banner").classList.contains("hide"), listTop: scroller.scrollTop <= 0 && Date.now() - lastScroll > PULL_REST_MS,
            box: $("player").querySelector(".now"), track: new Tracker(), drag: null };
  swipe.track.add(e.touches[0].clientX, e.touches[0].clientY, e.timeStamp);
  clearTimeout(swipe.press);
  const row = !dlg && e.touches.length === 1 && !state.selecting && t.closest?.("#rows .row");
  if (row && !t.closest("button, input")) swipe.press = setTimeout(() => {            // long press: start selecting with this row
    swipe.done = true; navigator.vibrate?.(15); setSelecting(true);
    if (row.dataset.group !== undefined) { for (const id of folderIds(row.dataset.group)) state.picked.add(id); renderSel(); draw(true); }
    else { const before = new Set(state.picked); togglePick(row.dataset.id, true); sel.anchor = row.dataset.id; swipe.range = { anchor: row.dataset.id, before }; }
  }, LONG_PRESS_MS);
}, { passive: true });
/** Start following the finger: which elements move, along which axis, and what a commit does. */
function startDrag(kind, dx0 = 0) {
  const d = startDragNow(kind, dx0); Tel.count(tel, "swipe:" + d.kind);
  d.track = swipe?.track; d.box = swipe?.box; d.moved = Date.now();
  // a drag must always end: if its finger's end never arrives (a second finger, the system's back gesture, the browser taking over),
  // it is ended from here, so no half-moved list or leftover copy of the list stays on the screen
  d.watch = setInterval(() => { if (d.ended) clearInterval(d.watch); else if (!swipe || swipe.drag !== d || Date.now() - d.moved > DRAG_IDLE_MS) endDrag(d); }, DRAG_WATCH_MS);
  return d;
}
/** Remove copies of the list left by a page-turn swipe and put the list back in place (when no drag is running). */
function cleanupPager() {
  if (swipe?.drag && !swipe.drag.ended) return;
  for (const el of document.querySelectorAll(".pagerPage")) el.remove();
  clear([scroller, rowsBox, $("banner")]);
}
document.addEventListener("visibilitychange", () => { if (document.hidden) { if (swipe?.drag) endDrag(swipe.drag); swipe = null; cleanupPager(); } });
function startDragNow(kind, dx0) {
  finishSettling();
  const W = innerWidth, H = innerHeight, list = [rowsBox, $("banner")];
  const d = { kind, els: [], size: W, axis: "x", canNeg: true, canPos: true };
  if (kind === "tabs") for (const el of document.querySelectorAll(".pagerPage")) el.remove();
  if (kind === "tabs" && tabCan(dx0 < 0 ? 1 : -1)) {               // like turning a page: the next tab slides in beside the one leaving
    const dir = dx0 < 0 ? 1 : -1, box = scroller.getBoundingClientRect(), page = scroller.cloneNode(true), was = scroller.scrollTop;
    for (const el of page.querySelectorAll("[id]")) el.removeAttribute("id");
    page.removeAttribute("id"); page.className = "pagerPage"; page.setAttribute("aria-hidden", "true");
    Object.assign(page.style, { position: "fixed", left: box.left + "px", top: box.top + "px", width: box.width + "px", height: box.height + "px", overflow: "hidden", zIndex: 5, pointerEvents: "none" });
    document.body.append(page); page.scrollTop = scroller.scrollTop;
    pagerSwitch = true; stepTab(dir); pagerSwitch = false;       // the real list now shows the next tab, waiting beside the screen
    Object.assign(d, { kind: "pager", dir, page, was, els: [page, scroller], canNeg: dir > 0, canPos: dir < 0 });
    place2([scroller], `translateX(${dir * W}px)`);
    for (const el of d.els) el.style.willChange = "transform";
    return d;
  }
  if (kind === "tabs") Object.assign(d, { els: [rowsBox], canNeg: tabCan(1), canPos: tabCan(-1) });
  else if (kind === "back") Object.assign(d, { els: list, canNeg: false });
  else if (kind === "pullBack") Object.assign(d, { els: list, axis: "y", size: H * 0.5, canNeg: false });
  else if (kind === "song" && panel.open && !$("npCover").hidden && $("npCover").getBoundingClientRect().width > 0) {
    // the big player: the cover slides away with the finger and the next (or previous) song's cover slides in beside it
    const dir = dx0 < 0 ? 1 : -1, id = neighbourSong(dir), cover = $("npCover"), r = cover.getBoundingClientRect(), gap = 24;
    const ghost = document.createElement("div"); ghost.className = "cover coverGhost"; ghost.setAttribute("aria-hidden", "true");
    Object.assign(ghost.style, { position: "fixed", left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px", zIndex: 30, transform: `translateX(${dir * (r.width + gap)}px)` });
    if (id) { coverInto(ghost, state.byId.get(id)); document.body.append(ghost); }
    Object.assign(d, { kind: "cover", dir, id, ghost, size: r.width + gap, els: [cover, ghost], canNeg: !!id && dir > 0, canPos: !!id && dir < 0 });
  }
  else if (kind === "song") Object.assign(d, { els: [swipe.box] });
  else if (kind === "panelDown") Object.assign(d, { els: [$("player")], axis: "y", size: $("player").offsetHeight || H, canNeg: false });
  else if (kind === "panelUp") {                                    // the big player opens at once, below the screen, and rises with the finger
    panelInstant = true; setPanel(true); panelInstant = false;
    Object.assign(d, { els: [$("player")], axis: "y", size: $("player").offsetHeight || H, canPos: false, base: $("player").offsetHeight || H });
  }
  for (const el of d.els) el.style.willChange = "transform, opacity";
  return d;
}
function moveDrag(d, dx, dy) {
  d.moved = Date.now();
  const raw = d.axis === "x" ? dx : dy, off = followFinger(raw, d.canNeg, d.canPos);
  d.off = raw;
  if (d.kind === "pager") {                                          // both pages move together, the gap between them closed
    const x = d.dir > 0 ? Math.min(0, raw) : Math.max(0, raw);
    place2([d.page], `translateX(${x}px)`); place2([scroller], `translateX(${x + d.dir * d.size}px)`); d.off = x; return;
  }
  if (d.kind === "panelUp") { place2(d.els, `translateY(${Math.max(0, d.base + off)}px)`); return; }
  if (d.kind === "cover") {
    const x = d.id ? (d.dir > 0 ? Math.min(0, raw) : Math.max(0, raw)) : off;
    place2([$("npCover")], `translateX(${x}px)`); place2([d.ghost], `translateX(${x + d.dir * d.size}px)`); d.off = x; return;
  }
  const fade = Math.max(0.35, 1 - Math.abs(off) / (d.size * 1.4));
  place2(d.els, d.axis === "x" ? `translateX(${off}px)` : `translateY(${off}px)`, d.kind === "panelDown" ? undefined : fade);
}
function endDrag(d) {
  if (d.ended) return;
  d.ended = true; clearInterval(d.watch);
  const v = (d.track || swipe?.track)?.speed() || { vx: 0, vy: 0 }, sp = d.axis === "x" ? v.vx : v.vy, off = d.off || 0;
  const dir = d.kind === "panelUp" ? decide(off, sp, d.size, true, false) : decide(off, sp, d.size, d.canNeg, d.canPos);
  const ms = (left) => settleMs(left, d.size), back = () => settle(d.els, "", undefined, ms(off), () => clear(d.els));
  if (d.kind === "panelUp") {
    if (dir < 0) settle(d.els, "translateY(0)", undefined, ms(d.base + off), () => clear(d.els));
    else settle(d.els, `translateY(${d.base}px)`, undefined, ms(-off), () => { clear(d.els); panelInstant = true; setPanel(false); panelInstant = false; });
    return;
  }
  if (d.kind === "pager") {
    const go = decide(off, sp, d.size, d.dir > 0, d.dir < 0) !== 0, W = d.size;
    Tel.count(tel, `swipe:pager:${go ? "go" : "back"}${d.cancelled ? ":cancelled" : ""}`);
    const t = settleMs(go ? W - Math.abs(off) : off, W);
    settle([d.page], `translateX(${go ? -d.dir * W : 0}px)`, undefined, t);
    settle([scroller], `translateX(${go ? 0 : d.dir * W}px)`, undefined, t, () => {
      d.page.remove(); clear([scroller]);
      if (!go) { pagerSwitch = true; stepTab(-d.dir); pagerSwitch = false; scroller.scrollTop = d.was; }      // back where it was
    });
    return;
  }
  if (d.kind === "cover") {
    const go = !!d.id && decide(off, sp, d.size, d.dir > 0, d.dir < 0) !== 0, cover = $("npCover");
    Tel.count(tel, `swipe:cover:${go ? "go" : "back"}`);
    const t = settleMs(go ? d.size - Math.abs(off) : off, d.size);
    settle([cover], `translateX(${go ? -d.dir * d.size : 0}px)`, undefined, t);
    settle([d.ghost], `translateX(${go ? 0 : d.dir * d.size}px)`, undefined, t, () => {
      if (!go) { d.ghost.remove(); clear([cover]); return; }
      cover.style.transition = "none"; cover.style.opacity = "0"; cover.style.transform = "";
      const shown = () => { cover.style.opacity = ""; cover.style.willChange = ""; d.ghost.remove(); };
      cover.addEventListener("load", shown, { once: true }); setTimeout(shown, COVER_SWAP_MS);
      if (d.dir > 0 && state.upNext[0] === d.id) goNext(true); else playSong(d.id);     // the song whose cover came in
    });
    return;
  }
  if (!dir) { back(); return; }
  const W = d.size, away = d.axis === "x" ? `translateX(${dir * W}px)` : `translateY(${dir * W}px)`;
  if (d.kind === "song") { d.els[0].style.willChange = ""; swipeSong(dir < 0 ? 1 : -1, d.box); return; }   // carries on from where the finger left it
  if (d.kind === "panelDown") {
    settle(d.els, `translateY(${d.size}px)`, undefined, ms(d.size - off), () => {
      clear(d.els); panelInstant = true; setPanel(false); panelInstant = false;
      if (!calm()) $("player").animate([{ transform: "translateY(100%)" }, { transform: "none" }], { duration: 260, easing: SPRING });
    });
    return;
  }
  settle(d.els, away, 0, ms(W - Math.abs(off)), () => {          // leaves that side; the next view comes in from the other side
    clear(d.els);
    if (d.kind === "tabs") stepTab(dir < 0 ? 1 : -1); else $("bClose").click();
    if (!calm()) rowsBox.animate([{ transform: d.axis === "x" ? `translateX(${-dir * 30}%)` : "translateY(-12%)", opacity: 0.3 }, { transform: "none", opacity: 1 }], { duration: 280, easing: SPRING });
  });
}
document.addEventListener("touchmove", (e) => {
  if (!swipe) return;
  if (swipe.drag && swipe.mode === "x" && e.cancelable) e.preventDefault();          // a sideways drag is the page's: the browser must not take it
  const f = [...e.touches].find((t) => t.identifier === swipe.id) || e.touches[0];       // follow the finger that started it
  const dx = f.clientX - swipe.x[0], dy = f.clientY - swipe.y;
  swipe.track.add(f.clientX, f.clientY, e.timeStamp);
  if (Math.abs(dx) > SWIPE_START || Math.abs(dy) > SWIPE_START) clearTimeout(swipe.press);
  if (swipe.range) { rangeTo(e.touches[0].clientX, e.touches[0].clientY); return; }   // after a long press the finger draws a range
  if (swipe.done || (swipe.n !== 1 && e.touches.length !== swipe.n)) return;
  if (swipe.n === 2) {
    const d = [...e.touches].map((t, i) => t.clientX - swipe.x[i]);
    if (d.every((v) => v > SWIPE_PX) || d.every((v) => v < -SWIPE_PX)) { swipe.done = true; setPanel(true, d[0] > 0 ? "right" : "left"); toast("Player on the " + panel.side); }
    return;
  }
  if (swipe.n !== 1) return;
  if (!swipe.mode && (Math.abs(dx) > SWIPE_START || Math.abs(dy) > SWIPE_START)) {     // the first clear direction decides what moves
    swipe.mode = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
    let kind = "";
    if (swipe.zone === "player" && state.current) kind = swipe.mode === "x" ? "song" : panel.open ? (dy > 0 ? "panelDown" : "") : dy < 0 ? (narrow() ? "panelUp" : "panelOpen") : "";
    else if (swipe.zone === "list" && !state.selecting) kind = swipe.mode === "x" ? (swipe.inside ? "back" : "tabs") : swipe.inside && swipe.listTop && dy > 0 ? "pullBack" : "";
    if (kind === "panelOpen") { swipe.done = true; setPanel(true); return; }
    if (kind) swipe.drag = startDrag(kind, dx);
  }
  if (swipe.drag) { if (swipe.mode === "x" && e.cancelable) e.preventDefault(); moveDrag(swipe.drag, dx, dy); }
  else if (swipe.zone === "dialog" && swipe.dlg && swipe.mode === "y" && dy > 0) {
    swipe.dy = dy; swipe.dlg.style.transition = "none"; swipe.dlg.style.transform = `translateY(${dy * 0.8}px)`; swipe.dlg.style.opacity = String(Math.max(0.4, 1 - dy / 500));
  }
}, { passive: false });
function touchDone(e) {
  if (!swipe) return;
  if (swipe.n === 1 && swipe.drag && e?.touches && [...e.touches].some((t) => t.identifier === swipe.id)) return;   // another finger lifted, not the swiping one
  if (swipe.mode || swipe.drag || swipe.range) acted();           // a finger that swiped is not tapping a song
  clearTimeout(swipe.press); stopEdge();
  if (swipe.drag) endDrag(swipe.drag);
  if (swipe.dlg && swipe.dy !== undefined) {
    const dlg = swipe.dlg, v = swipe.track.speed().vy, close = swipe.dy > CLOSE_PX * swipe.far || (v > COMMIT_SPEED * swipe.far && swipe.dy > SWIPE_PX * swipe.far);   // a flick also closes, if it went some way
    dlg.style.transition = `transform .2s ${SPRING}, opacity .2s`;
    if (close) { dlg.style.transform = "translateY(60%)"; dlg.style.opacity = "0"; setTimeout(() => { dlg.closeNow(); dlg.style.transition = dlg.style.transform = dlg.style.opacity = ""; }, calm() ? 0 : 190); }
    else { dlg.style.transform = ""; dlg.style.opacity = ""; }
  }
  swipe = null;
}
document.addEventListener("touchend", touchDone, { passive: true });
document.addEventListener("touchcancel", (e) => { if (swipe?.drag) { swipe.drag.cancelled = true; Tel.count(tel, "touchcancel:" + swipe.drag.kind); } touchDone(e); }, { passive: true });
rowsBox.addEventListener("contextmenu", (e) => { if (state.selecting) e.preventDefault(); });      // the long press already did its job
// Double tap on the big cover: favourite, with a heart that pops.
$("npCover").addEventListener("dblclick", () => {
  if (!panel.open || !state.current) return;
  const song = state.byId.get(state.current); if (song && !favOf(song)) $("npFav").click();
  const h = document.createElement("div"); h.className = "heartPop"; h.innerHTML = svg("heart"); $("player").append(h); setTimeout(() => h.remove(), 700);
});

// ---------- the wave: the big player's seek bar ----------
const wave = { peaks: fakePeaks(""), real: new Map(), stored: null, drag: null, raf: 0, key: "" };
const WAVE_KEPT = 400;                  // songs whose bars are remembered on the device
const WAVE_MAX_BYTES = 40e6;            // longer files (podcasts) keep the drawn pattern
const WAVE_AFTER_MS = 1500;             // the song starts first; its bars are worked out a moment later
async function loadWave(song) {
  const key = habitKey(song); wave.key = key;
  if (!wave.stored) wave.stored = await settings.get("peaks", {});
  if (wave.stored[key]) wave.real.set(key, unpackPeaks(wave.stored[key]));
  wave.peaks = wave.real.get(key) || fakePeaks(key); drawWave();
  if (wave.real.has(key) || (source === drive && !kept.has(song.id))) return;      // streaming from Drive: reading the whole file again would double the data
  await new Promise((r) => setTimeout(r, WAVE_AFTER_MS));
  if (wave.key !== key || !panel.open) return;
  try {
    const got = await source.audioUrl(song), r = await fetch(got.url);
    if (!r.ok || Number(r.headers.get("content-length") || 0) > WAVE_MAX_BYTES) return;
    const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext, audio = await new Ctx(1, 2, 44100).decodeAudioData(await r.arrayBuffer());
    if (got.owned) URL.revokeObjectURL(got.url);
    const peaks = peaksFrom(audio.getChannelData(0));
    wave.real.set(key, peaks); wave.stored[key] = packPeaks(peaks);
    const keys = Object.keys(wave.stored); for (const k of keys.slice(0, Math.max(0, keys.length - WAVE_KEPT))) delete wave.stored[k];
    settings.set("peaks", wave.stored);
    if (wave.key === key) { wave.peaks = peaks; drawWave(); }
  } catch (e) { /* the drawn pattern stays */ }
}
function drawWave() {
  const c = $("wave"); if (!panel.open || !c.clientWidth) return;
  const ratio = window.devicePixelRatio || 1, W = c.clientWidth, H = c.clientHeight;
  if (c.width !== Math.round(W * ratio) || c.height !== Math.round(H * ratio)) { c.width = Math.round(W * ratio); c.height = Math.round(H * ratio); }
  const g = c.getContext("2d"); g.setTransform(ratio, 0, 0, ratio, 0, 0); g.clearRect(0, 0, W, H);
  const d = player.duration > 0 && isFinite(player.duration) ? player.duration : 0;
  const t = wave.drag ? wave.drag.time : seekWish !== null ? seekWish * d : player.currentTime || 0, prog = d ? t / d : 0;
  const lay = waveLayout(prog, W), base = H * 0.68, accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#f50";
  if (CALM_UI) {                                          // round bars around the middle line; what is still to come stays dim
    for (let i = lay.first; i <= lay.last; i++) {
      const v = Math.max(0.12, wave.peaks[i] || 0) * H, played = i < prog * WAVE_BARS;
      g.globalAlpha = played ? 1 : 0.3; g.fillStyle = played ? accent : "#fff";
      g.beginPath(); g.roundRect(lay.x(i), (H - v) / 2, BAR, v, BAR / 2); g.fill();
    }
    g.globalAlpha = 1;
  } else for (let i = lay.first; i <= lay.last; i++) {
    const x = lay.x(i), v = Math.max(0.06, wave.peaks[i] || 0), played = i < prog * WAVE_BARS;
    g.globalAlpha = played ? 1 : 0.8; g.fillStyle = played ? accent : "#fff"; g.fillRect(x, base - v * base, BAR, v * base);
    g.globalAlpha = played ? 0.45 : 0.3; g.fillRect(x, base + 2, BAR, v * (H - base - 2));          // the lighter mirror below the line
  }
  g.globalAlpha = 1;
  c.setAttribute("aria-valuenow", String(Math.round(prog * 100))); c.setAttribute("aria-valuetext", `${clock(t)} of ${clock(d)}`);
}
function waveLoop() { cancelAnimationFrame(wave.raf); if (!panel.open) return; drawWave(); wave.raf = requestAnimationFrame(waveLoop); }
// Hold and move: the wave follows the finger, the time shows large, and the song jumps there on release.
$("wave").addEventListener("pointerdown", (e) => {
  if (!(player.duration > 0)) return;
  $("wave").setPointerCapture(e.pointerId);
  wave.drag = { x: e.clientX, from: player.currentTime || 0, time: player.currentTime || 0, moved: false };
});
$("wave").addEventListener("pointermove", (e) => {
  if (!wave.drag) return;
  const dx = e.clientX - wave.drag.x;
  if (Math.abs(dx) > 4 && !wave.drag.moved) { wave.drag.moved = true; document.body.classList.add("scrub"); }
  if (!wave.drag.moved) return;
  wave.drag.time = scrubTime(wave.drag.from, dx, player.duration);
  $("scrubTime").textContent = `${clock(wave.drag.time)}  |  ${clock(player.duration)}`;
});
function waveDone(e) {
  if (!wave.drag) return;
  const d = wave.drag; wave.drag = null; document.body.classList.remove("scrub");
  // a tap goes to the tapped bar; a drag goes to where the wave was let go
  const to = d.moved ? d.time : e.type === "pointerup" ? scrubTime(d.from, $("wave").getBoundingClientRect().left + $("wave").clientWidth / 2 - e.clientX, player.duration) : null;
  if (to !== null && e.type === "pointerup") { seekWish = to / player.duration; applySeek(); }
}
$("wave").addEventListener("pointerup", waveDone);
$("wave").addEventListener("pointercancel", waveDone);

// ---------- look: colours, size and player side in two taps ----------
function syncLook() {
  const now = { theme: savedTheme(), size: (() => { try { return localStorage.getItem("size") || "auto"; } catch (e) { return "auto"; } })(),
                side: panel.open ? panel.side : panel.wish === "0" ? "off" : panel.side, motion: savedMotion() };
  for (const box of $("lookDialog").querySelectorAll("[data-look]")) for (const b of box.children) b.setAttribute("aria-pressed", String(b.dataset.v === now[box.dataset.look]));
}
$("lookBtn").onclick = () => { syncLook(); $("lookDialog").showModal(); };
$("lookDialog").addEventListener("click", (e) => {
  const b = e.target.closest("[data-look] button"); if (!b) return;
  const what = b.parentElement.dataset.look, v = b.dataset.v;
  if (what === "side") setPanel(v !== "off", v === "off" ? null : v);
  else { try { localStorage.setItem(what, v); } catch (err) { /* this visit only */ } ({ theme: applyTheme, size: applySize, motion: applyMotion })[what](v); }
  syncLook();
});

/** Show an error in a box, with a link to the page that fixes it when there is one. */
function showError(box, what, e) {
  box.replaceChildren(document.createTextNode(`${what}: ${e.message}`));
  if (e.help) { const a = document.createElement("a"); a.href = e.help; a.target = "_blank"; a.rel = "noopener"; a.textContent = " Open the page to fix it"; box.append(a); }
}

// ---------- this device remembers its view: search, filters, scroll, queue, lyrics ----------
const VIEW_SAVE_MS = 400;
let viewMemory = {}, viewTimer = 0;
const viewKey = () => "view:" + (source === desktop ? "pc" : source === drive ? "drive" : "browser");
async function restoreView() {
  viewMemory = await settings.get(viewKey(), {}) || {};
  state.query = viewMemory.query || ""; $("search").value = state.query;
  state.language = viewMemory.language || ""; state.favOnly = viewMemory.favOnly === true ? "all" : typeof viewMemory.favOnly === "string" ? viewMemory.favOnly : "";
  state.kind = viewMemory.kind === "long" ? "long" : "song";
  state.artist = viewMemory.artist || ""; state.playlistId = viewMemory.playlistId || "";
  state.layout = viewMemory.layout === "grid" || (!viewMemory.layout && CALM_UI && carLike()) ? "grid" : "list"; state.groupBy = viewMemory.groupBy || ""; state.group = viewMemory.group ?? null;
  setModeIcons();
}
const saveViewNow = () => { clearTimeout(viewTimer); return settings.set(viewKey(), {
  query: state.query, language: state.language, favOnly: state.favOnly, artist: state.artist, playlistId: state.playlistId, kind: state.kind,
  layout: state.layout, groupBy: state.groupBy, group: state.group,
  scroll: scroller.scrollTop, upNext: state.upNext.slice(0, 500), lyrics: lyrics.open }); };
function saveView() {
  clearTimeout(viewTimer);
  viewTimer = setTimeout(saveViewNow, VIEW_SAVE_MS);
}
scroller.addEventListener("scroll", saveView, { passive: true });

// ---------- new songs appear by themselves (other devices, finished downloads) ----------
const LIVE_MS = { desktop: 30000, drive: 60000 };
let liveBusy = false;
const libraryPrint = (list) => list.map((x) => `${x.id}:${x.title}:${x.artist}:${x.fav ? 1 : 0}:${x.lang || ""}:${x.album || ""}`).join("|");
async function liveCheck() {
  if (liveBusy || source === local || document.hidden || !state.all.length) return;
  liveBusy = true;
  try {
    const fresh = await source.list();
    if (libraryPrint(fresh) !== libraryPrint(state.all)) {
      const before = new Set(state.all.map((x) => x.id)), added = fresh.filter((x) => !before.has(x.id));
      state.all = fresh; state.byId = new Map(fresh.map((x) => [x.id, x]));
      refresh();
      if (added.length) toast(added.length === 1 ? `New: ${added[0].title}` : `${added.length} new songs`);
    }
  } catch (e) { /* offline or signed out: try again next time */ }
  liveBusy = false;
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) { liveCheck(); pollLists(); } });

const DIALOG_LEAVE_MS = 190;
const finePointer = () => matchMedia("(pointer: fine)").matches && !document.documentElement.dataset.touch;
/** Put the cursor in a text field only with a mouse and keyboard; on touch screens that would open the on-screen keyboard. */
function focusField(el) { if (el && finePointer()) el.focus(); }
// ---------- windows: close with a click outside, ✕ in the corner; they reopen as they were ----------
for (const dlg of document.querySelectorAll("dialog")) {
  const x = document.createElement("button"); x.type = "button"; x.className = "icon dlgX"; x.textContent = "✕";
  x.setAttribute("aria-label", "Close"); x.title = "Close (Esc)"; x.onclick = () => dlg.close();
  dlg.prepend(x);
  // Closing plays the leaving movement first. closeNow() is the immediate close.
  const closeNow = dlg.close.bind(dlg), showNow = dlg.showModal.bind(dlg);
  let leaving = 0;
  dlg.closeNow = (v) => { clearTimeout(leaving); dlg.classList.remove("closing"); if (dlg.open) closeNow(v); };
  dlg.close = (v) => {
    if (!dlg.open || calm()) return dlg.closeNow(v);
    if (dlg.classList.contains("closing")) return;
    dlg.classList.add("closing"); leaving = setTimeout(() => dlg.closeNow(v), DIALOG_LEAVE_MS);
  };
  dlg.showModal = () => {
    if (dlg.classList.contains("closing")) dlg.closeNow();
    if (dlg.open) return;
    showNow();
    if (!finePointer()) {                                   // touch: no text field gets the focus, so no keyboard pops up
      const head = dlg.querySelector("h2, h3, legend");
      if (head) { head.tabIndex = -1; head.focus({ preventScroll: true }); } else if (document.activeElement?.matches?.("input, textarea")) document.activeElement.blur();
    }
  };
  dlg.addEventListener("cancel", (e) => { e.preventDefault(); dlg.close(); });          // Escape leaves the same way
  let downOutside = false;
  const outside = (e) => { const r = dlg.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom; };
  dlg.addEventListener("pointerdown", (e) => { downOutside = e.target === dlg && outside(e); });
  dlg.addEventListener("click", (e) => { if (downOutside && e.target === dlg && outside(e)) dlg.close(); downOutside = false; });
}

// ---------- which version this is ----------
function showMode() {
  const [label, tip] = source === desktop ? ["💻 PC", "The PC version: your music folder on this computer, with downloading and the library tools"]
    : source === drive ? ["☁ Drive", "The online version with your Google Drive music folder"]
    : ["🌐 This browser", "The online version with songs kept in this browser only"];
  const [icon, ...words] = label.split(" ");
  $("modeChip").innerHTML = svg("gear"); const i = document.createElement("span"); i.textContent = icon; const w = document.createElement("span"); w.className = "words"; w.textContent = " " + words.join(" ");
  $("modeChip").append(i, w); $("modeChip").title = "Settings · " + tip; $("modeChip").setAttribute("aria-label", "Settings. " + tip);
  document.title = (source === desktop ? "TAPE · PC" : "TAPE");
}
$("modeChip").onclick = () => openSettings();

// ---------- the playing song: jump to it ----------
function jumpToPlaying() {
  if (!state.current) return;
  let i = state.shown.findIndex((s) => s.id === state.current);
  if (i < 0) {                               // hidden by a search or filter: show everything
    state.query = ""; $("search").value = ""; state.favOnly = false; state.language = ""; $("langFilter").value = "";
    state.artist = ""; state.playlistId = ""; state.groupBy = ""; state.group = null; setModeIcons(); refresh(false);
    i = state.shown.findIndex((s) => s.id === state.current);
    if (i < 0) return;
    toast("Showing all songs");
  }
  if (showingFolders()) { state.groupBy = ""; state.group = null; refresh(false); i = state.shown.findIndex((s) => s.id === state.current); }
  scroller.scrollTo({ top: Math.max(0, topOf(i) - (scroller.clientHeight - grid().h) / 2), behavior: reducedMotion() ? "auto" : "smooth" });
  setTimeout(() => { const row = rowsBox.querySelector(`.row[data-id="${CSS.escape(state.current)}"]`); if (row) { row.classList.add("flash"); row.focus?.(); } }, 400);
}
function updateJumpButton() {
  const i = state.current ? state.shown.findIndex((s) => s.id === state.current) : -1;
  const g = grid(), top = topOf(i, g), view = scroller.scrollTop, h = scroller.clientHeight;
  const away = i >= 0 && !showingFolders() && (top + g.h <= view || top >= view + h);
  $("jumpNow").classList.toggle("hide", !away || document.body.classList.contains("lyrics"));
  $("jumpDir").textContent = top < view ? "↑" : "↓";
}
$("npJump").onclick = jumpToPlaying;
$("jumpNow").onclick = jumpToPlaying;
scroller.addEventListener("scroll", updateJumpButton, { passive: true });

// ---------- play queue ----------
function addToQueue(ids, first) {
  ids = ids.filter((id) => state.byId.has(id));
  if (!ids.length) return;
  if (!state.current) { const [head, ...rest] = ids; startFrom(head); state.upNext.push(...rest); updateQueueBadge(); return; }
  state.upNext = state.upNext.filter((id) => !ids.includes(id));
  if (first) state.upNext.unshift(...ids); else state.upNext.push(...ids);
  updateQueueBadge();
  toast(ids.length === 1 ? (first ? "Plays next" : "Added to the play queue") : `${ids.length} songs ${first ? "play next" : "added to the play queue"}`);
}
function updateQueueBadge() {
  saveView();
  const n = state.upNext.length;
  $("queueN").textContent = n; $("queueN").classList.toggle("hide", !n);
  if ($("queueDialog").open) renderQueue();
}
function renderQueue() {
  const rows = state.upNext.map((id, i) => {
    const s = state.byId.get(id); if (!s) return null;
    const play = button("▶", () => { state.upNext.splice(i, 1); playSong(id); updateQueueBadge(); }, "Play " + s.title + " now");
    const up = button("↑", () => { if (i) { state.upNext.splice(i - 1, 0, state.upNext.splice(i, 1)[0]); updateQueueBadge(); } }, "Move up");
    const rm = button("✕", () => { state.upNext.splice(i, 1); updateQueueBadge(); }, "Remove " + s.title + " from the queue");
    return rowOf(s.title, s.artist || "Unknown artist", [play, up, rm]);
  }).filter(Boolean);
  $("quList").replaceChildren(...rows);
  const nextUp = state.current && !state.upNext.length ? state.byId.get(nextId(state.order, state.current, { shuffle: false, repeat: state.repeat, manual: true, played: state.played })) : null;
  $("quInfo").textContent = rows.length ? "These play before the rest of the list. ↑ moves a song up." :
    "Empty. Use Play next or Add to play queue in a song's menu." + (nextUp ? ` Next in the list: ${nextUp.title}.` : "");
  $("quClear").disabled = !rows.length;
  const seed = station.seed && state.byId.get(station.seed);
  $("quStation").classList.toggle("hide", !seed); if (seed) $("quStationText").textContent = `Playing a station from ${seed.title}.`;
  renderRecentStations();
}
$("queueBtn").onclick = () => { renderQueue(); $("queueDialog").showModal(); };
$("quClose").onclick = () => $("queueDialog").close();
$("quClear").onclick = () => { state.upNext = []; updateQueueBadge(); };

// ---------- select several songs ----------
// ---------- selecting many: keyboard cursor, Shift ranges, a dragged finger ----------
const sel = { anchor: null, cursor: null, keys: false, edge: 0, at: null };
/** The finger (or mouse) is over x, y while drawing a range: select from the anchor to the row there. */
function rangeTo(x, y) {
  const r = swipe && swipe.range || mouseRange; if (!r) return;
  sel.at = { x, y };
  const box = scroller.getBoundingClientRect(), speed = edgeSpeed(y, box.top, box.bottom);
  if (speed && !sel.edge) sel.edge = requestAnimationFrame(function roll() {
    const s = edgeSpeed(sel.at.y, box.top, box.bottom); if (!s) { sel.edge = 0; return; }
    scroller.scrollTop += s; draw(false); pickAt(sel.at.x, sel.at.y); sel.edge = requestAnimationFrame(roll);
  });
  pickAt(x, y);
}
function pickAt(x, y) {
  const r = swipe && swipe.range || mouseRange; if (!r) return;
  const row = document.elementFromPoint(x, y)?.closest?.("#rows .row");
  if (!row || row.dataset.group !== undefined || row.dataset.id === r.last) return;
  r.last = row.dataset.id; sel.cursor = row.dataset.id;
  state.picked = withRange(r.before, state.shown.map((s) => s.id), r.anchor, row.dataset.id); renderSel(); draw(true);
}
function stopEdge() { cancelAnimationFrame(sel.edge); sel.edge = 0; }
// a finger drawing a range must not scroll the list: this listener is not passive so it can stop that
rowsBox.addEventListener("touchmove", (e) => { if (swipe && swipe.range) e.preventDefault(); }, { passive: false });
// mouse: press on a row's tick box and drag over rows
let mouseRange = null;
rowsBox.addEventListener("pointerdown", (e) => {
  if (e.pointerType !== "mouse" || !e.target.closest('[data-act="pick"]')) return;
  const id = e.target.closest(".row").dataset.id; mouseRange = { anchor: id, before: new Set(state.picked), last: id };
});
document.addEventListener("pointermove", (e) => { if (mouseRange && e.buttons) rangeTo(e.clientX, e.clientY); });
document.addEventListener("pointerup", () => { if (mouseRange) { mouseRange = null; stopEdge(); } });
/** Keys while the list has the focus (desktop). */
scroller.addEventListener("keydown", (e) => {
  if (e.target !== scroller || showingFolders()) return;
  const order = state.shown.map((s) => s.id), k = e.key;
  if (["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End"].includes(k)) {
    e.preventDefault(); e.stopPropagation();
    const page = Math.max(1, Math.floor(scroller.clientHeight / ROW) - 1);
    sel.keys = true; sel.cursor = moveCursor(order, sel.cursor, k, page);
    if (e.shiftKey) { if (!state.selecting) setSelecting(true); if (!sel.anchor) sel.anchor = order[0]; state.picked = new Set(range(order, sel.anchor, sel.cursor)); renderSel(); }
    else sel.anchor = sel.cursor;
    const i = order.indexOf(sel.cursor), top = topOf(i), g = grid();
    if (top < scroller.scrollTop) scroller.scrollTop = top; else if (top + g.h > scroller.scrollTop + scroller.clientHeight) scroller.scrollTop = top + g.h - scroller.clientHeight;
    draw(true);
  } else if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === "a") {
    e.preventDefault(); e.stopPropagation(); if (!state.selecting) setSelecting(true); state.picked = new Set(order); renderSel(); draw(true);
  } else if (k === " " && sel.cursor) {
    e.preventDefault(); e.stopPropagation(); if (!state.selecting) setSelecting(true); togglePick(sel.cursor); sel.anchor = sel.cursor;
  } else if (k === "Enter" && sel.cursor) { e.preventDefault(); e.stopPropagation(); startFrom(sel.cursor); }
  else if (k === "Escape" && state.selecting) { e.preventDefault(); e.stopPropagation(); setSelecting(false); }
});
scroller.addEventListener("blur", () => { if (sel.keys) { sel.keys = false; draw(true); } });
function setSelecting(on) {
  state.selecting = on; if (!on) state.picked.clear();
  $("selectBtn").setAttribute("aria-pressed", String(on));
  $("selBar").classList.toggle("hide", !on); $("selKeep").classList.toggle("hide", source !== drive); $("selRemove").classList.toggle("hide", source === local);
  renderSel(); draw(true);
}
function togglePick(id, on) {
  if (on === undefined) on = !state.picked.has(id);
  if (on) state.picked.add(id); else state.picked.delete(id);
  renderSel(); draw(true);
}
function renderSel() {
  const n = state.picked.size;
  $("selN").textContent = `${n} selected`;
  for (const id of ["selNext", "selQueue", "selList", "selKeep", "selLabel"]) $(id).disabled = !n;
  clearTimeout(selIdle);                                        // nothing ticked for a while: selecting is over
  if (state.selecting && !n) selIdle = setTimeout(() => setSelecting(false), SELECT_IDLE_MS);
}
const SELECT_IDLE_MS = 20000;
let selIdle = 0;
/** Selecting has done its job: leave it, then do the action. */
function selDo(action) { const ids = pickedIds(); setSelecting(false); action(ids); }
const pickedIds = () => state.shown.map((s) => s.id).filter((id) => state.picked.has(id));
$("selectBtn").onclick = () => setSelecting(!state.selecting);
$("selAll").onclick = () => { for (const s of state.shown) state.picked.add(s.id); renderSel(); draw(true); };
$("selNone").onclick = () => { state.picked.clear(); renderSel(); draw(true); };
$("selNext").onclick = () => selDo((ids) => addToQueue(ids, true));
$("selQueue").onclick = () => selDo((ids) => addToQueue(ids, false));
$("selList").onclick = () => selDo((ids) => openQuick(ids));
$("selKeep").onclick = () => selDo((ids) => kept.keep(ids.map((id) => state.byId.get(id)).filter(Boolean)));
$("selectBtn").innerHTML = svg("check");
$("selDone").onclick = () => setSelecting(false);

// ---------- artist sheet: their songs here, and more by them ----------
const artistView = { name: "", tab: "mine", more: [], moreFor: "" };
function artistSongs(name) {
  const k = (name || "").toLowerCase();
  return state.all.filter((s) => (s.artist || "").toLowerCase() === k)
    .sort((a, b) => (a.album || "~").localeCompare(b.album || "~") || a.title.localeCompare(b.title));
}
function openArtist(name) {
  if (!name) return;
  if (artistView.name !== name) { artistView.name = name; artistView.tab = "mine"; }
  const songs = artistSongs(name);
  $("arName").textContent = name;
  const albums = new Set(songs.map((s) => s.album).filter(Boolean)).size, plays = songs.reduce((n, s) => n + (s.plays || 0), 0);
  const langs = languageCounts(songs).slice(0, 3).map(([l]) => l === "?" ? "unknown" : l);
  $("arInfo").textContent = [`${songs.length} song${songs.length === 1 ? "" : "s"} here`, albums ? `${albums} album${albums === 1 ? "" : "s"}` : "",
                             plays ? `played ${plays}×` : "", langs.join(" · ")].filter(Boolean).join(" · ");
  const av = $("arAvatar"); av.textContent = name.slice(0, 2).toUpperCase();
  const withCover = songs.find((s) => !s.noCover);
  if (withCover) source.coverUrl(withCover).then((url) => { if (url && artistView.name === name) { const img = new Image(); img.alt = ""; img.src = url; img.onload = () => av.replaceChildren(img); } });
  for (const id of ["arPlay", "arShuffle", "arQueue", "arShow"]) $(id).disabled = !songs.length;
  if (!$("artistDialog").open) $("artistDialog").showModal();
  artistTab(artistView.tab);
}
function artistTab(tab) {
  artistView.tab = tab; selectTab(["arTabMine", "arTabMore"], tab === "mine" ? "arTabMine" : "arTabMore");
  if (tab === "more" && artistView.moreFor !== artistView.name) loadArtistMore();
  renderArtist();
}
async function loadArtistMore() {
  const name = artistView.name; artistView.moreFor = name; artistView.more = [];
  $("arStatus").textContent = "Looking for more songs by " + name + "…";
  try {
    if (find.canCollect) {
      const r = await fetch("api/youtube?n=25&q=" + encodeURIComponent(name) + "&artist=" + encodeURIComponent(name), { cache: "no-store" });
      const data = await r.json(); if (!r.ok) throw new Error(data.error || "no answer");
      artistView.more = data;
    } else {
      artistView.more = (await (source === desktop ? fetch("api/find?kind=artist&q=" + encodeURIComponent(name)).then((r) => r.json())
        : getJson(catalogueUrl(name, "artist", find.country)).then(catalogueSongs))).filter((s) => (s.artist || "").toLowerCase().includes(name.toLowerCase()));
    }
  } catch (e) { artistView.moreFor = ""; $("arStatus").textContent = "Could not search: " + e.message; return; }
  if (artistView.name === name) { renderArtist(); pollRequests(); }
}
function renderArtist() {
  const box = $("arList");
  if (artistView.tab === "mine") {
    const songs = artistSongs(artistView.name);
    box.replaceChildren(...songs.map((s) => {
      const r = rowOf(s.title, [s.album, s.year, s.duration ? clock(s.duration) : "", s.plays ? `played ${s.plays}×` : ""].filter(Boolean).join(" · "),
        [button("▶", () => { state.order = songs.map((x) => x.id); state.played.clear(); playSong(s.id); }, "Play " + s.title),
         button("+", () => addToQueue([s.id], false), "Add " + s.title + " to the play queue")]);
      if (s.id === state.current) r.classList.add("sampling");
      r.classList.add("playable");                                   // the whole row plays, as in the main list
      r.onclick = (e) => { if (!e.target.closest("button")) { state.order = songs.map((x) => x.id); state.played.clear(); playSong(s.id); renderArtist(); } };
      return r;
    }));
    $("arStatus").textContent = songs.length ? "" : "No songs by this artist in your library yet. See More by this artist.";
    return;
  }
  const mine = new Set(artistSongs(artistView.name).map((s) => songKey(s.artist, s.title)));
  const fresh = artistView.more.filter((s) => !mine.has(songKey(s.artist, s.title)));
  box.replaceChildren(...artistView.more.map(findRow));
  if (artistView.moreFor === artistView.name && artistView.more.length)
    $("arStatus").textContent = `${artistView.more.length} found, ${fresh.length} not in your library. ` + (find.canCollect ? "From YouTube; Official marks the artist's own channels." : "▶ plays a sample. Get asks your PC for the song.");
  else if (artistView.moreFor === artistView.name) $("arStatus").textContent = "Nothing more found.";
}
$("arTabMine").onclick = () => artistTab("mine");
$("arTabMore").onclick = () => artistTab("more");
$("arClose").onclick = () => $("artistDialog").close();
$("arPlay").onclick = () => { const songs = artistSongs(artistView.name); if (state.shuffle) toggleShuffle(); state.order = songs.map((s) => s.id); state.played.clear(); playSong(songs[0].id); };
$("arShuffle").onclick = () => { const songs = artistSongs(artistView.name); if (!state.shuffle) toggleShuffle(); state.order = songs.map((s) => s.id); state.played.clear(); playSong(songs[Math.floor(Math.random() * songs.length)].id); };
$("arQueue").onclick = () => addToQueue(artistSongs(artistView.name).map((s) => s.id), false);
$("arShow").onclick = () => { $("artistDialog").close(); showArtist(artistView.name); };

// ---------- volume (computers; phones use their own buttons) ----------
let levelOn = true;
let typicalKept = null;                    // the library's usual level as last worked out, kept on the device
const held = { id: "", level: null };      // the level the playing item started with: it keeps it whatever the library does meanwhile
function typicalNow() {
  const t = typicalLevel(state.all.map((s) => s.lufs), typicalKept);
  if (state.all.length && t !== typicalKept && state.all.filter((s) => typeof s.lufs === "number").length >= TYPICAL_MIN) { typicalKept = t; settings.set("typicalLevel", t); }
  return t;
}
function levelNow() {
  if (held.id !== state.current) { held.id = state.current || ""; held.level = null; }
  const level = levelFor(levelOn, state.byId.get(state.current), typicalNow(), held.level);
  if (levelOn && state.current) held.level = level;
  return level;
}
/** Loudness is decided in volume.js: TAPE's volume × this level, for whatever plays. Here it is only told the levels. */
guard.setLevel(player, levelNow);
function applyVolume() { guard.refresh(); showVolumeNow(); }
/** Settings: what the loudness is made of right now, and how TAPE's volume is applied in this browser. */
function showVolumeNow() {
  const el = $("volNow"); if (!el || !$("setDialog").open) return;
  const level = levelNow(), pct = (v) => Math.round(v * 100) + "%";
  el.textContent = guard.blocked || `Device volume × TAPE ${pct(guard.master)} × this song ${pct(level)}: this song uses ${pct(guard.muted ? 0 : guard.master * level)} of the device volume${guard.muted ? " (muted)" : ""}. `
    + (guard.strong ? "This browser does not take a page's volume, so TAPE turns the sound down itself." : "This browser takes TAPE's volume.")
    + (guard.caught ? ` Corrected ${guard.caught} time${guard.caught === 1 ? "" : "s"} since opening.` : "");
}
guard.on((what) => {
  if (what !== "changed") Tel.count(tel, "volume:" + what);
  if (what === "blocked") toast(guard.blocked);
  showVolume(); showVolumeNow();
});
function setVolume(v, quiet) {
  v = Math.max(0, Math.min(1, v)); if (v > 0 && guard.muted) { guard.setMuted(false); settings.set("muted", false); }
  guard.setMaster(v); settings.set("volume", v); if (!quiet) toast(`Volume ${Math.round(v * 100)}%`);
}
function showVolume() {
  $("volume").value = Math.round((guard.muted ? 0 : guard.master) * 100);
  $("mute").textContent = guard.muted || guard.master === 0 ? "🔇" : guard.master < 0.5 ? "🔉" : "🔊";
  $("mute").setAttribute("aria-pressed", String(guard.muted)); $("mute").setAttribute("aria-label", guard.muted ? "Unmute" : "Mute");
}
function toggleMute() { guard.setMuted(!guard.muted); settings.set("muted", guard.muted); toast(guard.muted ? "Muted" : "Sound on"); }
$("volume").addEventListener("input", () => setVolume($("volume").value / 100, true));
$("mute").onclick = toggleMute;
(async () => {                             // until the saved volume is known nothing sounds; when it cannot be read, half
  let v = null;
  try { typicalKept = await settings.get("typicalLevel", null); v = await settings.get("volume", null); if (await settings.get("muted", false)) guard.setMuted(true); } catch (e) { /* storage not readable */ }
  guard.settle(v); showVolume();
  if (!guard.chosen) player.addEventListener("playing", () => setTimeout(() => { if (!guard.chosen) toast(`TAPE's volume starts at ${Math.round(guard.master * 100)}% on this device`); }, 6000), { once: true });
})();
// Does this browser really turn things down? Some say so and do not. Only an ear can tell: two soft tones, one question.
$("volTest").onclick = async () => {
  player.pause(); stopPreview();
  const url = URL.createObjectURL(toneBlob()), one = async (level) => {
    const a = document.createElement("audio"); guard.setLevel(a, () => level); a.src = url;
    try { await a.play(); await new Promise((r) => { a.onended = r; setTimeout(r, 2500); }); } catch (e) { /* blocked: said elsewhere */ }
  };
  $("volTest").disabled = true; $("volAsk").classList.add("hide"); $("volTestSays").textContent = "Playing two soft tones…";
  await one(1); await new Promise((r) => setTimeout(r, 350)); await one(0.12);
  URL.revokeObjectURL(url); $("volTest").disabled = false;
  $("volTestSays").textContent = "Was the second tone much quieter than the first?"; $("volAsk").classList.remove("hide");
};
$("volYes").onclick = () => { $("volAsk").classList.add("hide"); $("volTestSays").textContent = "Good. TAPE's volume works on this device."; Tel.count(tel, "volume:test-ok"); };
$("volNo").onclick = () => {
  $("volAsk").classList.add("hide"); Tel.count(tel, guard.strong ? "volume:test-fail-strong" : "volume:test-fail");
  $("volTestSays").textContent = guard.strong ? "TAPE cannot control the loudness in this browser. Please use another browser on this device and tell whoever looks after TAPE."
    : "This browser ignores the volume. From now on TAPE turns the sound down itself here. Run the check once more.";
  guard.setStrong(true); showVolumeNow();
};
try { levelOn = localStorage.getItem("level") !== "off"; } catch (e) { /* default on */ }
$("levelOn").checked = levelOn;
$("levelOn").onchange = () => { levelOn = $("levelOn").checked; try { localStorage.setItem("level", levelOn ? "on" : "off"); } catch (e) { /* this visit */ } applyVolume(); };

// ---------- keyboard shortcuts ----------
const KEYS = [
  ["Space or K", "Play / pause"], ["N / P", "Next / previous song"], ["← / →", "Back / forward 10 seconds"],
  ["+ / −", "Volume up / down"], ["M", "Mute / unmute"], ["S", "Shuffle on / off"], ["R", "Repeat: all → this song → off"],
  ["F", "Favourite the playing song"], ["Y", "Lyrics"], ["Q", "Up next"], ["A", "Songs by the playing artist"], ["J", "Show the playing song in the list"],
  ["/ or Ctrl+F", "Search the library"], ["Esc", "Close the window, or leave the artist or playlist view"], ["?", "This list"],
];
$("keysList").replaceChildren(...KEYS.map(([k, what]) => {
  const tr = document.createElement("tr"), a = document.createElement("td"), b = document.createElement("td");
  a.append(...k.split(" or ").flatMap((x, i) => { const kb = document.createElement("kbd"); kb.textContent = x; return i ? [" or ", kb] : [kb]; }));
  b.textContent = what; tr.append(a, b); return tr;
}));
$("keysClose").onclick = () => $("keysDialog").close();
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f" && !document.querySelector("dialog[open]")) { e.preventDefault(); $("search").focus(); $("search").select(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.matches("input, select, textarea") || document.querySelector("dialog[open]")) return;
  const song = state.byId.get(state.current);
  const act = {
    k: togglePlay, "+": () => setVolume(guard.master + 0.1), "=": () => setVolume(guard.master + 0.1), "-": () => setVolume(guard.master - 0.1),
    m: toggleMute, s: () => $("shuffle").click(), r: () => $("repeat").click(), y: () => $("lyricsBtn").click(), q: () => $("queueBtn").click(),
    j: jumpToPlaying, f: () => { if (song) { toggleFav(song); toast(favOf(song) ? "Favourite" : "Not a favourite"); } }, a: () => { if (song) openArtist(song.artist); },
    "?": () => $("keysDialog").showModal(),
  }[e.key.toLowerCase()];
  if (act) { e.preventDefault(); act(); }
});

// ---------- day and night look ----------
const THEME_BG = { dark: "#0f141a", light: "#f5f7fa" };
function applyTheme(choice) {
  const root = document.documentElement;
  if (choice === "light" || choice === "dark") root.dataset.theme = choice; else delete root.dataset.theme;
  const shown = choice === "light" || choice === "dark" ? choice : (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
  document.querySelector('meta[name="theme-color"]').content = THEME_BG[shown];
  for (const r of document.querySelectorAll('input[name="theme"]')) r.checked = r.value === (choice || "auto");
}
function stored(key) { try { return localStorage.getItem(key) || ""; } catch (e) { return ""; } }
function savedTheme() { try { return localStorage.getItem("theme") || "auto"; } catch (e) { return "auto"; } }
for (const r of document.querySelectorAll('input[name="theme"]')) {
  r.onchange = () => { try { localStorage.setItem("theme", r.value); } catch (e) { /* kept for this visit only */ } applyTheme(r.value); };
}
matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => applyTheme(savedTheme()));
/** All controls on the screen, or the calm look that keeps most of them under ⋯. */
function applyControls(choice) {
  if (choice === "calm") delete document.documentElement.dataset.controls; else document.documentElement.dataset.controls = "full";
  for (const r of document.querySelectorAll('input[name="controls"]')) r.checked = r.value === (choice === "calm" ? "calm" : "full");
}
for (const r of document.querySelectorAll('input[name="controls"]'))
  r.onchange = () => { try { localStorage.setItem("controls", r.value); } catch (e) { /* this visit only */ } applyControls(r.value); refreshHeights(); };
applyControls(stored("controls"));
function applySize(choice) {
  if (choice === "compact" || choice === "large") document.documentElement.dataset.size = choice; else delete document.documentElement.dataset.size;
  for (const r of document.querySelectorAll('input[name="size"]')) r.checked = r.value === (choice || "auto");
  readRow(); refreshHeights();
}
for (const r of document.querySelectorAll('input[name="size"]')) {
  r.onchange = () => { try { localStorage.setItem("size", r.value); } catch (e) { /* this visit only */ } applySize(r.value); };
}
applySize((() => { try { return localStorage.getItem("size") || "auto"; } catch (e) { return "auto"; } })());
applyTheme(savedTheme());

// ---------- lyrics ----------
const LYRICS_RETRY_MS = 86400000;           // a song without lyrics is looked up again after a day
const LYRICS_HOLD_MS = 5000;                // after the user scrolls the lyrics, they are not moved for this long
const lyrics = { open: false, forSong: "", data: null, at: -2, held: 0 };
async function lyricsFor(song) {
  const key = "lyr:" + songKey(song.artist, song.title);
  const known = await settings.get(key, null);
  if (known && (known.synced || known.plain || Date.now() - known.at < LYRICS_RETRY_MS)) return known.synced || known.plain ? known : null;
  let found = null, reached = false;
  for (const url of lrclibUrls(song.artist, song.title, song.album, song.duration || player.duration || 0)) {
    try {
      const r = await fetch(url);
      reached = true;
      if (!r.ok) continue;
      found = fromLrclib(await r.json(), song.artist, song.title);
      if (found) break;
    } catch (e) { break; }                  // offline, or this browser cannot reach the service
  }
  if (!found && !reached && source === desktop) {
    try {
      const q = new URLSearchParams({ artist: song.artist || "", title: song.title, album: song.album || "", duration: String(song.duration || 0) });
      found = fromLrclib(await (await fetch("api/lyrics?" + q)).json(), song.artist, song.title); reached = true;
    } catch (e) { /* not reachable either */ }
  }
  if (reached) await settings.set(key, found ? { ...found, at: Date.now() } : { at: Date.now() });
  if (!reached) throw new Error("no internet connection");
  return found;
}
async function showLyrics() {
  const song = state.byId.get(state.current);
  $("lyrTitle").textContent = song ? `${song.title}${song.artist ? " · " + song.artist : ""}` : "";
  if (!song) { $("lyrStatus").textContent = "Play a song to see its lyrics."; $("lyrLines").replaceChildren(); return; }
  if (lyrics.forSong === song.id) return;
  lyrics.forSong = song.id; lyrics.data = null; lyrics.at = -2; $("lyrTranslate").classList.add("hide");
  $("lyrLines").replaceChildren(); $("lyrStatus").textContent = "Looking for the lyrics…";
  let data;
  try { data = await lyricsFor(song); } catch (e) { $("lyrStatus").textContent = "Lyrics need an internet connection."; lyrics.forSong = ""; return; }
  if (lyrics.forSong !== song.id) return;               // the song changed meanwhile
  lyrics.data = data;
  if (!data) { $("lyrStatus").textContent = "No lyrics found for this song."; return; }
  $("lyrStatus").textContent = data.synced.length ? "" : "These lyrics are not timed.";
  const text = data.plain.slice(0, 4500), to = (navigator.language || "en").slice(0, 2);
  $("lyrTranslate").href = `https://translate.google.com/?sl=auto&tl=${to}&op=translate&text=${encodeURIComponent(text)}`;
  $("lyrTranslate").classList.remove("hide");
  const box = $("lyrLines"); box.classList.toggle("plain", !data.synced.length);
  box.replaceChildren(...(data.synced.length ? data.synced : data.plain.split("\n").map((l) => [null, l])).map(([t, l]) => {
    const p = document.createElement("p"); p.textContent = l || "♪";
    if (t !== null) { p.dataset.t = t; p.onclick = () => { player.currentTime = t; lyrics.held = 0; }; }
    return p;
  }));
  followLyrics(true);
}
function followLyrics(force) {
  if (!lyrics.open || !lyrics.data || !lyrics.data.synced.length) return;
  const i = lyricIndex(lyrics.data.synced, player.currentTime || 0);
  if (i === lyrics.at && !force) return;
  const lines = $("lyrLines").children;
  if (lines[lyrics.at]) lines[lyrics.at].classList.remove("cur");
  lyrics.at = i;
  const now = lines[Math.max(0, i)];
  if (i >= 0 && now) now.classList.add("cur");
  if (now && Date.now() - lyrics.held > LYRICS_HOLD_MS) now.scrollIntoView({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
}
for (const ev of ["wheel", "pointerdown", "keydown"]) $("lyricsPanel").addEventListener(ev, () => { lyrics.held = Date.now(); }, { passive: true });
function setLyricsOpen(open) {
  if (open && panel.open && narrow()) setPanel(false, null, false);       // on a phone the lyrics take the screen
  lyrics.open = open; document.body.classList.toggle("lyrics", open); saveView();
  $("lyricsPanel").classList.toggle("hide", !open); $("lyricsBtn").setAttribute("aria-pressed", String(open));
  if (open) { showLyrics(); $("lyricsPanel").focus({ preventScroll: true }); } else $("lyricsBtn").focus({ preventScroll: true });
}
$("lyricsBtn").onclick = () => setLyricsOpen(!lyrics.open);
$("lyrClose").onclick = () => setLyricsOpen(false);
$("lyrAgain").onclick = async () => {
  const song = state.byId.get(state.current); if (!song) return;
  await settings.set("lyr:" + songKey(song.artist, song.title), null); lyrics.forSong = ""; showLyrics();
};
$("lyricsPanel").addEventListener("keydown", (e) => { if (e.key === "Escape") setLyricsOpen(false); });
player.addEventListener("timeupdate", () => followLyrics(false));

// ---------- library tools on the PC: import, duplicates, low quality ----------
const TOOL_TABS = { usage: "tTabUsage", marked: "tTabMarked", name: "tTabName", activity: "tTabActivity", import: "tTabImport", watch: "tTabWatch", follow: "tTabFollow", dup: "tTabDup", low: "tTabLow", check: "tTabCheck", covers: "tTabCovers", export: "tTabExport" };
const TOOL_BOXES = { usage: "tUsageBox", marked: "tMarkedBox", name: "tNameBox", activity: "tActivityBox", import: "tImportBox", watch: "tWatchBox", follow: "tFollowBox", low: "tLowBox", check: "tCheckBox", covers: "tCoversBox", export: "tExportBox" };
const CHECK_LABELS = { cover: "Cover", album: "Album", year: "Year", genre: "Genre", language: "Language", popularity: "Views", loudness: "Loudness", lyrics: "Lyrics" };
const ACTION_LABEL = { upgrade: "Get a better copy", copy: "Copy in", skip: "Skip" };
const tools = { tab: "import", places: null, job: null, timer: 0, scan: null, scanId: "", choice: new Map(), names: new Map(),
                filter: "all", dups: [], keep: new Map(), low: [], lowPick: new Set() };
async function postJson(url, body) {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "error " + r.status);
  return j;
}
function toolsTab(tab) {
  tools.tab = tab;
  selectTab(Object.values(TOOL_TABS), TOOL_TABS[tab]);
  for (const [t, box] of Object.entries(TOOL_BOXES)) $(box).classList.toggle("hide", tab !== t);
  if (tab === "activity") loadActivity();
  if (tab === "name") loadRec();
  if (tab === "marked") loadMarked();
  if (tab === "usage") loadUsage();
  if (tab === "dup") loadDups();
  if (tab === "follow") loadFollows();
  if (tab === "watch") loadWatched();
  if (tab === "export") loadExport();
  if (tab === "check") loadCheck();
  renderTools();
}
function follow(job, done) {                       // poll a job until it ends
  clearInterval(tools.timer);
  tools.job = job; $("tProgress").classList.remove("hide");
  const tick = async () => {
    let j;
    try { j = await (await fetch("api/jobs/" + job.id, { cache: "no-store" })).json(); } catch (e) { return; }
    tools.job = j;
    $("tBar").value = j.total ? j.done / j.total : 0; if (!j.total) $("tBar").removeAttribute("value");
    $("tStatus").textContent = j.total ? `${j.message || "Working"} · ${j.done} / ${j.total}` : j.message || "Working…";
    if (j.state === "running") return;
    clearInterval(tools.timer); $("tProgress").classList.add("hide"); $("tBar").value = 0;
    if (j.state === "failed" || j.state === "stopped") {
      renderTools(); $("tStatus").textContent = j.state === "failed" ? "Stopped: " + j.error : "Stopped."; return;
    }
    done(j);
  };
  tools.timer = setInterval(tick, 600); tick();
}
$("tStop").onclick = () => { if (tools.job) postJson("api/jobs/" + tools.job.id, { action: "stop" }).catch(() => {}); };
function renderPlaces() {
  const box = $("tPlaces"); box.replaceChildren();
  for (const p of (tools.places && tools.places.places) || []) {
    const b = document.createElement("button"); b.textContent = p.name; b.title = p.path;
    b.onclick = () => { $("tFolder").value = p.path; $("tDisk").checked = /^[A-Z]:\\?$/i.test(p.path) || p.name === "Documents" || p.name === "OneDrive"; };
    box.append(b);
  }
}
$("tools").onclick = async () => {
  renderPlaces(); toolsTab(tools.tab); $("toolsDialog").showModal(); loadRuns();
  const running = await settings.get("importJob", "");                    // an import still running after a reload: show it again
  if (running && !tools.job) {
    try {
      const j = await (await fetch("api/jobs/" + running, { cache: "no-store" })).json();
      if (j.state === "running") { toolsTab("import"); follow(j, () => { settings.set("importJob", ""); loadRuns(); reload(); $("tStatus").textContent = "Import finished. See Past imports."; }); }
      else settings.set("importJob", "");
    } catch (e) { /* the PC restarted: nothing to show */ }
  }
};
// ---------- past imports: what came in, what failed and why, where it went ----------
const RUN_RESULTS = { failed: "Failed", skipped: "Skipped", copied: "Copied in", requested: "Better copy requested" };
const runView = { run: null, show: "failed" };
async function loadRuns() {
  if (source !== desktop) return;
  let runs = [];
  try { runs = await (await fetch("api/tools/imports", { cache: "no-store" })).json(); } catch (e) { return; }
  $("tHistory").classList.toggle("hide", !runs.length);
  $("tRuns").replaceChildren(...runs.map((r) => {
    const c = r.counts || {}, b = document.createElement("button"); b.type = "button"; b.className = "runRow";
    const when = (r.started || "").replace("T", " ").slice(0, 16), from = (r.from || "").split(/[\\/]/).filter(Boolean).pop() || r.from || "";
    b.innerHTML = ""; const t = document.createElement("b"); t.textContent = `${when} · ${from}${r.mode === "retry" ? " (again)" : ""}`;
    const s = document.createElement("span"); s.className = "dim";
    s.textContent = [c.copied && `${c.copied} copied`, c.requested && `${c.requested} better copies requested`, c.failed && `${c.failed} failed`, c.skipped && `${c.skipped} skipped`, !r.finished && "running"].filter(Boolean).join(" · ") || "nothing";
    b.append(t, s); b.onclick = () => openRun(r.id); return b;
  }));
}
async function openRun(id) {
  try { runView.run = await (await fetch("api/tools/imports/" + id, { cache: "no-store" })).json(); } catch (e) { toast("Could not read that import"); return; }
  const r = runView.run, c = r.counts || {};
  runView.show = c.failed ? "failed" : c.copied ? "copied" : "all";
  $("ruTitle").textContent = "Import of " + (r.started || "").replace("T", " ").slice(0, 16);
  $("ruInfo").textContent = `From ${r.from || "?"} · ${r.keepFolders ? "source folders kept under Imported" : "placed like downloads"}`;
  $("ruRetry").classList.toggle("hide", !c.failed);
  renderRun(); $("runDialog").showModal();
}
function renderRun() {
  const r = runView.run, items = r.items || [];
  $("ruFilter").replaceChildren(...[["all", "All"], ...Object.entries(RUN_RESULTS)].map(([k, label]) => {
    const n = k === "all" ? items.length : items.filter((i) => i.result === k).length;
    const b = document.createElement("button"); b.type = "button"; b.textContent = `${label} ${n}`; b.setAttribute("aria-pressed", String(runView.show === k));
    b.disabled = !n; b.onclick = () => { runView.show = k; renderRun(); }; return b;
  }));
  $("ruList").replaceChildren(...items.filter((i) => runView.show === "all" || i.result === runView.show).map((i) => {
    const row = document.createElement("div"); row.className = "frow runItem " + i.result;
    const text = document.createElement("div"); text.className = "text";
    const t = document.createElement("div"); t.className = "title"; t.textContent = i.artist ? `${i.title} · ${i.artist}` : i.title || i.source.split(/[\\/]/).pop();
    const a = document.createElement("div"); a.className = "artist"; a.textContent = `${RUN_RESULTS[i.result] || i.result}${i.reason ? ": " + i.reason : ""}`;
    const f = document.createElement("div"); f.className = "dim small"; f.textContent = (i.to ? "→ " + i.to : "From " + i.source) + (i.kbps ? ` · ${i.kbps} kbps` : "") + (i.fake ? " · sounds converted" : "");
    text.append(t, a, f); row.append(text); return row;
  }));
}
$("ruRetry").onclick = async () => {
  try {
    const job = await postJson(`api/tools/imports/${runView.run.id}/retry`, {});
    $("runDialog").close(); toolsTab("import"); settings.set("importJob", job.id);
    follow(job, async (j) => { settings.set("importJob", ""); const r = j.result; $("tStatus").textContent = `${r.copied} copied in · ${r.failed} failed again`; await reload(); loadRuns(); });
  } catch (e) { toast(e.message); }
};
$("tClose").onclick = () => $("toolsDialog").close();
for (const [t, id] of Object.entries(TOOL_TABS)) $(id).onclick = () => toolsTab(t);
$("tScan").onclick = async () => {
  const folder = $("tFolder").value.trim(); if (!folder) { $("tFolder").focus(); return; }
  tools.scan = null; renderTools();
  try {
    const job = await postJson("api/tools/import/scan", { folder, disk: $("tDisk").checked, checkFake: $("tFake").checked });
    follow(job, (j) => {
      tools.scan = j.result; tools.scanId = j.id; tools.filter = "all"; tools.names = new Map();
      tools.choice = new Map(j.result.items.map((it) => [it.n, it.action]));
      renderTools();
    });
  } catch (e) { $("tStatus").textContent = e.message; }
};
function importCounts() {
  const c = { all: 0, upgrade: 0, copy: 0, skip: 0 };
  for (const it of tools.scan.items) { c.all++; c[tools.choice.get(it.n)]++; }
  return c;
}
function importRow(it) {
  const row = document.createElement("div"); row.className = "frow";
  const name = tools.names.get(it.n) || { artist: it.artist, title: it.title };
  const text = document.createElement("div"); text.className = "text";
  const title = document.createElement("div"); title.className = "title"; title.textContent = name.title || "(no title)";
  const sub = document.createElement("div"); sub.className = "artist";
  sub.textContent = [name.artist || "Unknown artist", it.ext.replace(".", "").toUpperCase(), it.kbps ? it.kbps + " kbps" : "", it.duration ? clock(it.duration) : ""].filter(Boolean).join(" · ");
  const why = document.createElement("div"); why.className = "state"; why.textContent = (tools.names.has(it.n) ? "Name corrected by you" : it.reason) + " — " + it.path; why.title = it.path;
  text.append(title, sub, why);
  const edit = document.createElement("button"); edit.textContent = "✎"; edit.title = "Correct the name"; edit.setAttribute("aria-label", "Correct the name");
  edit.onclick = () => {
    const v = prompt("Artist - Title", `${name.artist || ""} - ${name.title || ""}`); if (!v) return;
    const [a, ...t] = v.split(" - "); const fixed = { artist: a.trim(), title: t.join(" - ").trim() };
    if (!fixed.artist || !fixed.title) { toast("Write it as Artist - Title"); return; }
    tools.names.set(it.n, fixed);
    if (tools.choice.get(it.n) === "skip" && !it.reason.startsWith("Already")) tools.choice.set(it.n, "copy");
    renderTools();
  };
  const sel = document.createElement("select"); sel.setAttribute("aria-label", "What to do");
  for (const a of ["copy", "upgrade", "skip"]) { const o = document.createElement("option"); o.value = a; o.textContent = ACTION_LABEL[a]; sel.append(o); }
  sel.value = tools.choice.get(it.n);
  sel.onchange = () => { tools.choice.set(it.n, sel.value); renderTools(); };
  row.append(text, edit, sel);
  return row;
}
function renderImport() {
  const sc = tools.scan;
  $("tFilters").classList.toggle("hide", !sc); $("tGo").classList.toggle("hide", !sc);
  $("tImportBox").classList.toggle("hide", !!sc || (tools.job && tools.job.state === "running" && tools.job.kind === "import-scan"));
  if (!sc) { $("tList").replaceChildren(); return; }
  const c = importCounts();
  const f = $("tFilters"); f.replaceChildren();
  for (const [k, label] of [["all", "All"], ["upgrade", "Better copy"], ["copy", "Copy in"], ["skip", "Skip"]]) {
    const b = document.createElement("button"); b.textContent = `${label} ${c[k]}`; b.setAttribute("aria-pressed", String(tools.filter === k));
    b.onclick = () => { tools.filter = k; renderTools(); }; f.append(b);
  }
  const again = document.createElement("button"); again.textContent = "Another folder…";
  again.onclick = () => { tools.scan = null; renderTools(); }; f.append(again);
  const shown = sc.items.filter((it) => tools.filter === "all" || tools.choice.get(it.n) === tools.filter);
  $("tList").replaceChildren(...shown.slice(0, 500).map(importRow));
  $("tStatus").textContent = sc.items.length
    ? `${sc.items.length} file(s) in ${sc.folder}` + (sc.short ? ` · ${sc.short} short sound(s) left out` : "") + (sc.cut ? ` · ${sc.cut} more not shown` : "") +
      ". Choose what to do with each; skipped files stay where they are."
    : "No songs found there.";
  const n = c.copy + c.upgrade;
  $("tGo").textContent = n ? `Import ${n}` : "Nothing to import"; $("tGo").disabled = !n;
}
async function loadDups() {
  $("tStatus").textContent = "Looking for songs you have more than once…"; tools.dups = [];
  try { tools.dups = await (await fetch("api/tools/duplicates", { cache: "no-store" })).json(); } catch (e) { $("tStatus").textContent = e.message; return; }
  tools.keep = new Map(tools.dups.map((g, i) => [i, g[0].id]));
  renderTools();
}
function dupExtras() { return tools.dups.flatMap((g, i) => g.filter((x) => x.id !== tools.keep.get(i)).map((x) => x.id)); }
function renderDups() {
  const box = $("tList"); box.replaceChildren();
  tools.dups.forEach((g, i) => {
    const grp = document.createElement("div"); grp.className = "dgroup";
    const h = document.createElement("h4"); h.textContent = `${g[0].title} · ${g[0].artist || "Unknown artist"}`; grp.append(h);
    for (const x of g) {
      const row = document.createElement("label"); row.className = "frow";
      const r = document.createElement("input"); r.type = "radio"; r.name = "dup" + i; r.checked = tools.keep.get(i) === x.id;
      r.onchange = () => { tools.keep.set(i, x.id); renderTools(); };
      const text = document.createElement("div"); text.className = "text";
      const t = document.createElement("div"); t.className = "title"; t.textContent = x.file;
      const sub = document.createElement("div"); sub.className = "artist"; sub.textContent = `${x.format.toUpperCase()} · ${size(x.size)}` + (r.checked ? " · keep" : " · moved aside");
      text.append(t, sub);
      const play = document.createElement("button"); play.textContent = "▶"; play.setAttribute("aria-label", "Listen"); play.onclick = (e) => { e.preventDefault(); startFrom(x.id); };
      row.append(r, text, play); grp.append(row);
    }
    box.append(grp);
  });
  const n = dupExtras().length;
  $("tStatus").textContent = tools.dups.length ? `${tools.dups.length} song(s) with copies · ${n} extra file(s). Extras go to _duplicates in the music folder; nothing is deleted.` : "No duplicates found.";
  $("tGo").classList.toggle("hide", !n); $("tGo").textContent = `Move ${n} extra(s)`; $("tGo").disabled = !n;
}
$("tLowScan").onclick = async () => {
  tools.low = []; renderTools();
  try {
    follow(await postJson("api/tools/quality/scan"), (j) => { tools.low = j.result; tools.lowPick = new Set(j.result.map((x) => x.id)); tools.lowDone = true; renderTools(); });
  } catch (e) { $("tStatus").textContent = e.message; }
};
function renderLow() {
  $("tList").replaceChildren(...tools.low.map((x) => {
    const row = document.createElement("label"); row.className = "frow";
    const box = document.createElement("input"); box.type = "checkbox"; box.checked = tools.lowPick.has(x.id);
    box.onchange = () => { if (box.checked) tools.lowPick.add(x.id); else tools.lowPick.delete(x.id); renderTools(); };
    const text = document.createElement("div"); text.className = "text";
    const t = document.createElement("div"); t.className = "title"; t.textContent = x.title;
    const sub = document.createElement("div"); sub.className = "artist"; sub.textContent = `${x.artist} · ${x.issue}`;
    text.append(t, sub);
    const play = document.createElement("button"); play.textContent = "▶"; play.setAttribute("aria-label", "Listen"); play.onclick = (e) => { e.preventDefault(); startFrom(x.id); };
    row.append(box, text, play); return row;
  }));
  if (tools.lowDone && !(tools.job && tools.job.state === "running")) $("tStatus").textContent = tools.low.length ? `${tools.low.length} song(s) could sound better.` : "All your songs are fine.";
  const n = tools.lowPick.size;
  $("tGo").classList.toggle("hide", !tools.low.length); $("tGo").textContent = `Replace ${n}`; $("tGo").disabled = !n;
}
function renderTools() {
  $("tFilters").classList.add("hide"); $("tGo").classList.add("hide");
  if (!(tools.job && tools.job.state === "running")) $("tStatus").textContent = "";
  const draw = { usage: renderUsage, marked: renderMarked, name: renderNames, import: renderImport, dup: renderDups, low: renderLow, follow: renderFollows, watch: renderWatched, check: renderCheck }[tools.tab];
  if (draw) draw(); else $("tList").replaceChildren();
}
function rowOf(title, sub, buttons = []) {
  const row = document.createElement("div"); row.className = "frow";
  const text = document.createElement("div"); text.className = "text";
  const t = document.createElement("div"); t.className = "title"; t.textContent = title;
  const s = document.createElement("div"); s.className = "artist"; s.textContent = sub;
  text.append(t, s); row.append(text, ...buttons);
  return row;
}
function button(label, onclick, aria) {
  const b = document.createElement("button"); b.textContent = label; b.onclick = onclick; if (aria) b.setAttribute("aria-label", aria);
  return b;
}
// name songs: listen to files without a proper name and propose the right one
tools.named = []; tools.namePick = new Set(); tools.rec = null;
async function loadRec() {
  try { tools.rec = await (await fetch("api/tools/recognize", { cache: "no-store" })).json(); } catch (e) { tools.rec = null; }
  if (tools.rec && !tools.rec.shazam) tools.rec = null;                 // not this PC: the tools answer "only on this PC"
  const on = tools.rec && Object.values(tools.rec).some((e) => e.on && e.ready);
  $("tNameState").textContent = on ? "" : "Switch song recognition on first: Settings → Set up → Song recognition.";
  $("tNameScan").disabled = !on;
  renderRec();
}
const AGREE = { true: "both services agree", false: "the services disagree: check before fixing", null: "one service" };
function renderNames() {
  $("tList").replaceChildren(...tools.named.map((x) => {
    const row = document.createElement("label"); row.className = "frow";
    const box = document.createElement("input"); box.type = "checkbox"; box.disabled = !x.match; box.checked = tools.namePick.has(x.id);
    box.onchange = () => { if (box.checked) tools.namePick.add(x.id); else tools.namePick.delete(x.id); renderTools(); };
    const text = document.createElement("div"); text.className = "text"; const m = x.match;
    const t = document.createElement("div"); t.className = "title"; t.textContent = m ? `${m.title} · ${m.artist}` : "Not recognised";
    const sub = document.createElement("div"); sub.className = "artist";
    sub.textContent = m ? [m.album, m.year, AGREE[String(x.agree)], x.dup && "already in your library under this name"].filter(Boolean).join(" · ") : Object.values(x.errors || {}).join("; ");
    const was = document.createElement("div"); was.className = "dim small"; was.textContent = "now: " + (x.file || x.title) + (x.other ? ` · other answer: ${x.other.title} · ${x.other.artist}` : "");
    text.append(t, sub, was);
    const play = document.createElement("button"); play.textContent = "▶"; play.setAttribute("aria-label", "Listen"); play.onclick = (e) => { e.preventDefault(); startFrom(x.id); };
    row.append(box, text, play); return row;
  }));
  const n = tools.namePick.size;
  $("tGo").classList.toggle("hide", !tools.named.length); $("tGo").textContent = `Fix ${n} name${n === 1 ? "" : "s"}`; $("tGo").disabled = !n;
}
$("tNameScan").onclick = async () => {
  tools.named = []; renderTools();
  try {
    follow(await postJson("api/tools/identify/scan", {}), (j) => {
      tools.named = j.result.items; tools.namePick = new Set(j.result.items.filter((x) => x.match && x.agree !== false && !x.dup).map((x) => x.id)); renderTools();
      $("tStatus").textContent = j.result.items.length ? `${j.result.found} recognised, ${j.result.missed} not.` : "Every song has a proper name.";
    });
  } catch (e) { $("tStatus").textContent = e.message; }
};
function renderRec() {
  const r = tools.rec; if (!r || !r.shazam) return;
  $("recShazam").checked = r.shazam.on; $("recAcoust").checked = r.acoustid.on;
  $("recShazamWhy").textContent = r.shazam.ready ? "Ready." : r.shazam.why; $("recAcoustWhy").textContent = r.acoustid.ready ? "Ready." : r.acoustid.why;
  $("recKey").placeholder = r.acoustid.key ? "a key is saved" : "from acoustid.org → New application";
}
async function saveRec(extra = {}) {
  try { tools.rec = await postJson("api/tools/recognize", { shazam: $("recShazam").checked, acoustid: $("recAcoust").checked, ...extra }); $("recState").textContent = "Saved."; }
  catch (e) { $("recState").textContent = e.message; }
  renderRec(); renderListen();
}
$("recShazam").onchange = () => saveRec(); $("recAcoust").onchange = () => saveRec();
$("recSave").onclick = () => { saveRec({ acoustid_key: $("recKey").value.trim() }); $("recKey").value = ""; };
// ---------- listen: name the song that is playing around you ----------
const LISTEN_MS = 10000;
const heardNow = { stream: null, match: null };
function renderListen() {
  const can = !!(navigator.mediaDevices && window.MediaRecorder) && (source === drive || source === desktop);
  $("fListen").classList.toggle("hide", !can);
}
function listenStop() { heardNow.stream?.getTracks().forEach((t) => t.stop()); heardNow.stream = null; $("lsMeter").classList.remove("on"); }
async function listenStart() {
  heardNow.match = null;
  for (const id of ["lsFound", "lsGet", "lsAgain"]) $(id).classList.add("hide");
  $("lsText").textContent = "Hold the device towards the music."; if (!$("heardDialog").open) $("heardDialog").showModal();
  let blob;
  try {
    heardNow.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const rec = new MediaRecorder(heardNow.stream), parts = [];
    rec.ondataavailable = (e) => parts.push(e.data);
    const done = new Promise((ok) => { rec.onstop = ok; });
    rec.start(); $("lsMeter").classList.add("on"); $("lsMeter").style.setProperty("--ms", LISTEN_MS + "ms");
    await new Promise((ok) => setTimeout(ok, LISTEN_MS));
    if (rec.state !== "inactive") rec.stop(); await done;
    blob = new Blob(parts, { type: rec.mimeType || "audio/webm" });
  } catch (e) { listenStop(); $("lsText").textContent = "The microphone could not be used: " + e.message; $("lsAgain").classList.remove("hide"); return; }
  listenStop();
  if (!$("heardDialog").open) return;
  try {
    if (source === drive) {
      const name = `heard-${Date.now()}.${blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm"}`;
      await drive.leaveClip(new File([blob], name, { type: blob.type }), name);
      await drive.drop([{ type: "change", listen: name, by: whoBy() }]);
      $("lsText").textContent = "Sent to your PC. It names the song and gets it; look under Requests in a moment."; $("lsAgain").classList.remove("hide"); return;
    }
    $("lsText").textContent = "Looking it up…";
    const audio = await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(",")[1]); fr.readAsDataURL(blob); });
    const got = await postJson("api/identify", { audio, mime: blob.type });
    if (!got.match) { $("lsText").textContent = "Not recognised. " + Object.values(got.errors || {}).join("; "); $("lsAgain").classList.remove("hide"); return; }
    heardNow.match = got.match;
    $("lsTitle").textContent = got.match.title; $("lsArtist").textContent = got.match.artist; $("lsAlbum").textContent = [got.match.album, got.match.year].filter(Boolean).join(" · ");
    $("lsCover").hidden = !got.match.cover_url; if (got.match.cover_url) $("lsCover").src = got.match.cover_url;
    $("lsFound").classList.remove("hide"); $("lsText").textContent = got.have ? "You already have this song." : "";
    $("lsGet").classList.toggle("hide", !!got.have); $("lsAgain").classList.remove("hide");
  } catch (e) { $("lsText").textContent = "Could not look it up: " + e.message; $("lsAgain").classList.remove("hide"); }
}
$("fListen").onclick = listenStart; $("lsAgain").onclick = listenStart;
$("lsClose").onclick = () => $("heardDialog").close();
$("heardDialog").addEventListener("close", listenStop);
$("lsGet").onclick = async () => {
  const m = heardNow.match; if (!m) return;
  try { await postJson("api/requests", { artist: m.artist, title: m.title, by: whoBy() }); $("heardDialog").close(); toast(`Requested ${m.title}`); pollRequests(); }
  catch (e) { $("lsText").textContent = e.message; }
};
// check songs: what is missing, and fix it
async function loadCheck() {
  $("tStatus").textContent = "Checking…";
  try { tools.check = await (await fetch("api/tools/check", { cache: "no-store" })).json(); } catch (e) { $("tStatus").textContent = e.message; return; }
  for (const c of tools.check) {
    const s = state.byId.get(c.id), known = s ? await settings.get("lyr:" + songKey(s.artist, s.title), null) : null;
    if (!(known && (known.synced || known.plain))) c.missing.push("lyrics");
  }
  tools.checkPick = tools.checkPick || new Set(); tools.checkFilter = tools.checkFilter || "";
  renderTools();
}
function checkShown() { return (tools.check || []).filter((c) => (tools.checkFilter ? c.missing.includes(tools.checkFilter) : c.missing.length)); }
function renderCheck() {
  if (!tools.check) return;
  const counts = {}; for (const c of tools.check) for (const m of c.missing) counts[m] = (counts[m] || 0) + 1;
  const chip = (key, label) => { const b = document.createElement("button"); b.type = "button"; b.textContent = label; b.setAttribute("aria-pressed", String(tools.checkFilter === key));
    b.onclick = () => { tools.checkFilter = key; tools.checkPick.clear(); renderTools(); }; return b; };
  $("tCheckFilters").replaceChildren(chip("", `Anything missing ${tools.check.filter((c) => c.missing.length).length}`),
    ...Object.keys(CHECK_LABELS).filter((k) => counts[k]).map((k) => chip(k, `${CHECK_LABELS[k]} ${counts[k]}`)));
  const shown = checkShown();
  $("tList").replaceChildren(...shown.slice(0, 400).map((c) => {
    const row = document.createElement("label"); row.className = "frow";
    const box = document.createElement("input"); box.type = "checkbox"; box.checked = tools.checkPick.has(c.id);
    box.onchange = () => { if (box.checked) tools.checkPick.add(c.id); else tools.checkPick.delete(c.id); renderCheckButtons(); };
    const text = document.createElement("div"); text.className = "text";
    const t = document.createElement("div"); t.className = "title"; t.textContent = c.title;
    const sub = document.createElement("div"); sub.className = "artist"; sub.textContent = c.artist || "Unknown artist";
    const miss = document.createElement("div"); miss.className = "state warn"; miss.textContent = c.missing.length ? "Missing: " + c.missing.map((m) => CHECK_LABELS[m]).join(", ") : "Complete";
    text.append(t, sub, miss);
    const lang = button("Language", () => { state.menuFor = c.id; $("sdLang").click(); }, "Set the language of " + c.title);
    row.append(box, text, lang); return row;
  }));
  $("tStatus").textContent = `${tools.check.length} songs · ${shown.length} shown` + (shown.length > 400 ? " (first 400)" : "") + ". Views and loudness come from the PC; cover and album from the music catalogue.";
  $("tCheckAll").checked = shown.length > 0 && shown.every((c) => tools.checkPick.has(c.id));
  renderCheckButtons();
}
function renderCheckButtons() {
  const n = tools.checkPick.size, what = n ? `${n} ticked` : "all shown";
  for (const id of ["tFixCovers", "tFixPop", "tFixLoud", "tFixLyrics"]) $(id).title = "For " + what;
}
const checkIds = () => tools.checkPick.size ? [...tools.checkPick] : checkShown().map((c) => c.id);
$("tCheckAll").onchange = () => { tools.checkPick = new Set($("tCheckAll").checked ? checkShown().map((c) => c.id) : []); renderTools(); };
$("tFixCovers").onclick = async () => follow(await postJson("api/tools/covers", { mode: "missing", ids: checkIds() }), async (j) => {
  coverUrls.clear(); shownCovers.clear(); await reload(); await loadCheck();
  $("tStatus").textContent = `${j.result.updated} updated · ${j.result.no_match} not found in the catalogue · ${j.result.failed} failed`; });
$("tFixPop").onclick = async () => follow(await postJson("api/tools/popularity", { ids: checkIds() }), async (j) => {
  await reload(); await loadCheck(); $("tStatus").textContent = `Views found for ${j.result.found} · nothing found for ${j.result.none} · ${j.result.failed} failed`; });
$("tFixLoud").onclick = async () => follow(await postJson("api/tools/loudness", { ids: checkIds() }), async (j) => {
  await reload(); await loadCheck(); $("tStatus").textContent = `${j.result.measured} measured · ${j.result.failed} could not be measured`; });
$("tFixLyrics").onclick = async () => {
  const ids = checkIds().filter((id) => (tools.check.find((c) => c.id === id) || { missing: [] }).missing.includes("lyrics"));
  let found = 0, n = 0;
  for (const id of ids) {
    const s = state.byId.get(id); if (!s) continue;
    n++; $("tStatus").textContent = `Lyrics ${n} / ${ids.length}: ${s.title}`;
    try { await settings.set("lyr:" + songKey(s.artist, s.title), null); if (await lyricsFor(s)) found++; } catch (e) { break; }
  }
  await loadCheck(); $("tStatus").textContent = `Lyrics found for ${found} of ${n} songs.`;
};

// followed links
async function loadFollows() {
  try { tools.follows = await (await fetch("api/tools/follows", { cache: "no-store" })).json(); } catch (e) { $("tStatus").textContent = e.message; return; }
  $("tFollowAuto").checked = tools.follows.auto; renderTools();
}
function renderFollows() {
  const f = tools.follows; if (!f) return;
  $("tList").replaceChildren(...f.follows.map((x) => rowOf(x.title,
    `${x.source} · checked ${x.last_check ? x.last_check.slice(0, 16).replace("T", " ") : "never"} · ${x.new_total} new so far`,
    [button("Stop following", async () => { tools.follows = await postJson("api/tools/follows", { remove: x.url }); renderTools(); }, "Stop following " + x.title)])));
  if (!f.follows.length && !(tools.job && tools.job.state === "running")) $("tStatus").textContent = "Nothing followed yet. Paste a playlist, album or channel link above.";
}
$("tFollowAdd").onclick = async () => {
  const url = $("tFollowIn").value.trim(); if (!url) { $("tFollowIn").focus(); return; }
  $("tStatus").textContent = "Reading the link…"; $("tFollowAdd").disabled = true;
  try {
    const r = await postJson("api/tools/follows", { url, catchUp: $("tFollowCatch").checked });
    $("tFollowIn").value = ""; await loadFollows();
    $("tStatus").textContent = `Following ${r.follows[0].title}.` + (r.requested ? ` ${r.requested} missing song(s) requested.` : " New songs are fetched when it is checked.");
  } catch (e) { $("tStatus").textContent = "Could not follow it: " + e.message; }
  $("tFollowAdd").disabled = false;
};
$("tFollowAuto").onchange = async () => { tools.follows = await postJson("api/tools/follows", { auto: $("tFollowAuto").checked }); };
$("tFollowCheck").onclick = async () => {
  try {
    follow(await postJson("api/tools/follows/check"), async (j) => {
      const r = j.result; await loadFollows();
      $("tStatus").textContent = `${r.checked} link(s) checked · ${r.new} new song(s), ${r.requested} requested (see Find music → Requests)` + (r.errors.length ? " · " + r.errors.join("; ") : "");
    });
  } catch (e) { $("tStatus").textContent = e.message; }
};
// watched folders
async function loadWatched() {
  try { tools.watched = await (await fetch("api/tools/watched", { cache: "no-store" })).json(); } catch (e) { $("tStatus").textContent = e.message; return; }
  $("tWatchAuto").checked = tools.watched.auto; renderTools();
}
function renderWatched() {
  const w = tools.watched; if (!w) return;
  $("tList").replaceChildren(...w.folders.map((f) => rowOf(f, "Watched", [button("Stop watching", async () => { tools.watched = await postJson("api/tools/watched", { remove: f }); renderTools(); }, "Stop watching " + f)])));
  if (!w.folders.length && !(tools.job && tools.job.state === "running")) $("tStatus").textContent = "No watched folders yet.";
}
$("tWatchAdd").onclick = async () => {
  const add = $("tWatchIn").value.trim(); if (!add) { $("tWatchIn").focus(); return; }
  try { tools.watched = await postJson("api/tools/watched", { add }); $("tWatchIn").value = ""; renderTools(); $("tStatus").textContent = "Watching it. Check now to import what is there already."; }
  catch (e) { $("tStatus").textContent = e.message; }
};
$("tWatchAuto").onchange = async () => { tools.watched = await postJson("api/tools/watched", { auto: $("tWatchAuto").checked }); };
$("tWatchCheck").onclick = async () => {
  try {
    follow(await postJson("api/tools/watched/check"), async (j) => {
      const r = j.result; renderTools();
      $("tStatus").textContent = `${r.new} new file(s) · ${r.imported} copied in · ${r.requested} better cop${r.requested === 1 ? "y" : "ies"} requested` + (r.errors.length ? " · " + r.errors.slice(0, 5).join("; ") : "");
      if (r.imported) await reload();
    });
  } catch (e) { $("tStatus").textContent = e.message; }
};
// covers
for (const [id, mode] of [["tCoversMissing", "missing"], ["tCoversUpgrade", "upgrade"]]) {
  $(id).onclick = async () => {
    try {
      follow(await postJson("api/tools/covers", { mode }), async (j) => {
        const r = j.result;
        $("tStatus").textContent = `${r.updated} updated · ${r.no_match} not found in the catalogue · ${r.skipped} skipped (done before, or not MP3/M4A) · ${r.failed} failed` + (r.errors.length ? ": " + r.errors.slice(0, 3).join("; ") : "");
        if (r.updated) { coverUrls.clear(); shownCovers.clear(); await reload(); }
      });
    } catch (e) { $("tStatus").textContent = e.message; }
  };
}
// export
async function loadExport() {
  await reload();                                  // counts include songs that arrived meanwhile
  let o; try { o = await (await fetch("api/tools/export", { cache: "no-store" })).json(); } catch (e) { $("tStatus").textContent = e.message; return; }
  const sel = $("tExpWhat"), keep = sel.value; sel.replaceChildren(new Option(`All songs (${state.all.length})`, "all"), new Option(`Favourites (${state.all.filter((x) => x.fav).length})`, "fav"));
  for (const p of o.playlists) sel.add(new Option(`Playlist: ${p.name} (${p.count})`, "pl:" + p.id));
  if (keep && [...sel.options].some((x) => x.value === keep)) sel.value = keep;
  if (!$("tExpStrip").children.length) {
    $("tExpStrip").replaceChildren(...o.strip.map((x) => {
      const l = document.createElement("label"); l.className = "check";
      const c = document.createElement("input"); c.type = "checkbox"; c.value = x.key; c.checked = x.on;
      l.append(c, " " + x.label); return l;
    }));
  }
}
$("tExpGo").onclick = async () => {
  const dest = $("tExpDest").value.trim(); if (!dest) { $("tExpDest").focus(); return; }
  const remove = [...$("tExpStrip").querySelectorAll("input:checked")].map((c) => c.value);
  try {
    follow(await postJson("api/tools/export", { source: $("tExpWhat").value, dest, names: $("tExpNames").value, remove }), (j) => {
      const r = j.result;
      $("tStatus").textContent = `${r.exported} song(s) copied to ${r.dest}` + (r.failed ? ` · ${r.failed} failed: ${r.errors.slice(0, 3).join("; ")}` : "");
    });
  } catch (e) { $("tStatus").textContent = e.message; }
};
$("tGo").onclick = async () => {
  $("tGo").disabled = true;
  try {
    if (tools.tab === "name") {
      const items = tools.named.filter((x) => x.match && tools.namePick.has(x.id)).map((x) => ({ id: x.id, ...x.match }));
      const r = await postJson("api/tools/identify/apply", { items, better: $("tNameBetter").checked });
      tools.named = tools.named.filter((x) => !tools.namePick.has(x.id) || r.failed.some((f) => f.id === x.id)); tools.namePick = new Set();
      await reload(); renderTools();
      $("tStatus").textContent = `${r.renamed} named` + (r.queued ? ` · ${r.queued} better cop${r.queued === 1 ? "y" : "ies"} requested` : "") + (r.failed.length ? ` · ${r.failed.length} failed: ${r.failed[0].reason}` : "");
      return;
    }
    if (tools.tab === "import") {
      const picks = tools.scan.items.filter((it) => tools.choice.get(it.n) !== "skip")
        .map((it) => ({ n: it.n, action: tools.choice.get(it.n), ...(tools.names.get(it.n) || {}) }));
      const job = await postJson("api/tools/import/run", { scan: tools.scanId, picks, keepFolders: $("tKeep").checked });
      settings.set("importJob", job.id);
      follow(job, async (j) => {
        settings.set("importJob", "");
        const r = j.result; tools.scan = null; renderTools();
        $("tStatus").textContent = `${r.copied} copied in · ${r.requested} better cop${r.requested === 1 ? "y" : "ies"} requested (see Find music → Requests) · ${r.failed} failed` +
          (r.errors.length ? ": " + r.errors.slice(0, 5).join("; ") : "");
        await reload(); loadRuns();
      });
    } else if (tools.tab === "dup") {
      const r = await postJson("api/tools/duplicates", { move: dupExtras() });
      toast(`Moved ${r.moved} extra(s) to _duplicates` + (r.errors.length ? ` · ${r.errors.length} could not be moved` : ""));
      await reload(); await loadDups();
    } else {
      const r = await postJson("api/tools/quality/replace", { ids: [...tools.lowPick] });
      toast(`${r.added} better cop${r.added === 1 ? "y" : "ies"} requested`); tools.low = tools.low.filter((x) => !tools.lowPick.has(x.id)); tools.lowPick = new Set(); renderTools();
    }
  } catch (e) { toast(e.message); $("tGo").disabled = false; }
};

// ---------- copies kept on this device (Drive library) ----------
const kept = {
  map: {}, busy: false, queue: [],
  async load() { this.map = await settings.get("driveOffline", {}); },
  has(id) { return !!this.map[id]; },
  bytes() { return Object.values(this.map).reduce((n, k) => n + (k.size || 0), 0); },
  async forget(id) { delete this.map[id]; await audioStore.remove("d:" + id); await settings.set("driveOffline", this.map); },
  /** Copy songs from Drive onto this device, one at a time. */
  keep(list) {
    const todo = list.filter((s) => !this.has(s.id) && !this.queue.some((q) => q.id === s.id));
    if (!todo.length) { toast("Already on this device"); return; }
    this.queue.push(...todo); protect(); this.pump();
  },
  async pump() {
    if (this.busy) return;
    this.busy = true;
    let done = 0, failed = "";
    const total = this.queue.length;
    this.stopped = false; $("kRun").classList.remove("hide");
    while (this.queue.length && !this.stopped) {
      const song = this.queue.shift();
      $("kProg").max = total; $("kProg").value = total - this.queue.length - 1;
      $("kNow").textContent = `Saving ${total - this.queue.length} of ${total}: ${song.title}`;
      if (!$("setDialog").open) toast(`Saving on this device: ${song.title} (${this.queue.length} more)`);
      try {
        const t = await auth.token();
        if (!t) throw new Error("signed out of Google Drive");
        const blob = await (await new Drive(t).get(song.id)).blob();
        await audioStore.put("d:" + song.id, blob);
        this.map[song.id] = { file: song.file, size: blob.size, at: Date.now() };
        await settings.set("driveOffline", this.map);
        done++;
        refresh(false);
      } catch (e) { failed = e.message; if (/signed out|quota|space/i.test(e.message)) this.queue = []; }
    }
    this.busy = false; this.queue = []; $("kRun").classList.add("hide");
    toast(failed ? `${done} saved on this device · stopped: ${failed}` : `${done} song${done === 1 ? "" : "s"} saved on this device`);
    renderKept();
  },
  async clear() {
    for (const id of Object.keys(this.map)) await audioStore.remove("d:" + id);
    this.map = {}; await settings.set("driveOffline", this.map);
  },
};
function renderKept() {
  $("kBox").classList.toggle("hide", source !== drive);
  const n = Object.keys(kept.map).length;
  $("kInfo").textContent = n ? `${n} song${n === 1 ? "" : "s"} kept here (${size(kept.bytes())}). They play without internet and use no mobile data.`
    : "Nothing kept here yet. Use “Keep on this device” on a song or playlist to play it without internet.";
  $("kClear").disabled = !n;
}
$("sdKeep").onclick = async () => {
  const song = state.byId.get(state.menuFor); $("songDialog").close(); if (!song) return;
  if (kept.has(song.id)) { await kept.forget(song.id); toast("Copy removed from this device"); refresh(false); }
  else kept.keep([song]);
};
$("pdKeep").onclick = () => {
  const pl = state.lists.find((p) => p.id === state.menuList); $("plDialog").close(); if (!pl) return;
  kept.keep(pl.ids.map((id) => state.byId.get(id)).filter(Boolean));
};
$("dSiteCopy").onclick = async () => {
  const text = JSON.stringify({ googleClientId: cloud.clientId }, null, 2) + "\n";
  try { await navigator.clipboard.writeText(text); toast("Copied"); } catch (e) { prompt("Copy this:", text); }
};
$("kStop").onclick = () => { kept.stopped = true; };
$("kFavs").onclick = () => kept.keep(state.all.filter((s) => s.fav));
$("kClear").onclick = async () => {
  if (!confirm("Remove every copy kept on this device? The songs stay in Google Drive.")) return;
  await kept.clear(); renderKept(); refresh(false);
};

// ---------- start ----------
function showSkeleton(n = 8) {              // the shape of song rows while the library loads
  rowsBox.style.height = "";
  rowsBox.replaceChildren(...Array.from({ length: n }, () => {
    const d = document.createElement("div"); d.className = "skel"; d.setAttribute("aria-hidden", "true");
    d.append(document.createElement("i"), document.createElement("i"), document.createElement("i")); return d;
  }));
  rowsBox.dataset.range = "";
}
async function reload() {
  if (!state.all.length) showSkeleton();
  try { state.all = await source.list(); }
  catch (e) {
    const offline = source === drive ? await drive.offlineList() : [];
    if (offline.length) {
      state.all = offline; state.byId = new Map(offline.map((s) => [s.id, s]));
      toast(`Google Drive not reachable (${e.message}): showing the ${offline.length} song${offline.length === 1 ? "" : "s"} kept on this device`);
      refresh(); return;
    }
    if (source === drive) {
      state.all = []; state.byId = new Map();
      emptyMessage(!looksLikeClientId(cloud.clientId) || !cloud.folderId ? "Google Drive is not set up yet" : "Signed out of Google Drive",
                   !looksLikeClientId(cloud.clientId) || !cloud.folderId ? "Finish the steps in Settings to see your music here."
                     : "Sign in to see the music in your Drive folder" + (cloud.folderName ? " " + cloud.folderName : "") + ". (" + e.message + ")");
      if (e.help) showError($("emptyText"), "Google Drive", e);
      refresh(); return;
    }
    toast("Could not read the library: " + e.message); return;
  }
  state.byId = new Map(state.all.map((s) => [s.id, s]));
  if (source === drive && !state.all.length) emptyMessage("No songs in this Drive folder yet",
    "Songs your PC puts in " + (cloud.folderName || "the music folder") + " appear here once Drive has uploaded them. You can also add songs from this device.");
  refresh();
}
function emptyMessage(title, text) { $("emptyTitle").textContent = title; $("emptyText").textContent = text; }

// ---------- settings: where the music is ----------
function stepDone(id, done) { $(id).querySelector("summary").classList.toggle("done", !!done); }
async function saveCloud() { await settings.set("cloud", { ...cloud }); }
function setupLink() {
  return pageAddress(location) + "#setup=" + encodeSetup({ clientId: cloud.clientId, folderId: cloud.folderId, folderName: cloud.folderName, email: cloud.email });
}
function drawQr(canvas, text) {
  try {
    const q = window.makeQR(text), n = q.getModuleCount(), px = Math.max(3, Math.floor(Math.min(260, innerWidth - 120) / n));
    canvas.width = canvas.height = n * px;
    const g = canvas.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, canvas.width, canvas.height); g.fillStyle = "#000";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) g.fillRect(c * px, r * px, px, px);
  } catch (e) { canvas.hidden = true; }
}
// ---------- playing on this device: tap, continue, long items, speed ----------
const play = { resume: "long", longS: RESUME_MIN_S, speeds: { song: 1, long: 1, video: 1 }, kinds: {} };
const RESUME_BAR_MS = 8000;
let resumeStore = {}, resumeHide = 0;
/** song, long or video; a choice made on this device wins. */
function kindNow(song) { return kindOf({ ...song, kindSet: play.kinds[habitKey(song)] || song.kindSet }, play.longS); }
function noteResume() {
  const song = state.byId.get(state.current);
  if (!song || !resumes(play.resume, player.duration || song.duration, play.longS)) return;
  const next = notePosition(resumeStore, habitKey(song), player.currentTime || 0, player.duration || song.duration || 0);
  if (JSON.stringify(next[habitKey(song)]) === JSON.stringify(resumeStore[habitKey(song)])) return;
  resumeStore = next; settings.set("resume", resumeStore);
}
$("resumeOver").onclick = () => { player.currentTime = 0; $("resumeBar").classList.add("hide"); };
function applySpeed() {
  const k = kindNow(state.byId.get(state.current) || {}), v = clampSpeed(play.speeds[k] || 1);
  if (player.playbackRate !== v) { player.preservesPitch = true; player.playbackRate = v; }   // untouched at normal speed
  $("speedBtn").textContent = speedLabel(v); $("speedBtn").classList.toggle("on", v !== 1);
}
function renderSpeed() {
  const k = kindNow(state.byId.get(state.current) || {}), v = clampSpeed(play.speeds[k] || 1);
  $("spNow").textContent = speedLabel(v);
  Object.assign($("spRange"), { min: SPEED_MIN, max: SPEED_MAX, step: SPEED_STEP }); $("spRange").value = v;
  $("spChips").replaceChildren(...SPEEDS.map((s) => {
    const b = document.createElement("button"); b.type = "button"; b.textContent = speedLabel(s); b.setAttribute("aria-pressed", String(s === v));
    if (s === 1) { const n = document.createElement("small"); n.textContent = "Normal"; b.append(n); }
    b.onclick = () => setSpeed(s); return b;
  }));
  $("spNote").textContent = `For ${k === "long" ? "long items" : k === "video" ? "videos" : "songs"} on this device. The pitch stays the same.`;
}
function setSpeed(v) {
  const k = kindNow(state.byId.get(state.current) || {});
  play.speeds = { ...play.speeds, [k]: clampSpeed(v) }; settings.set("speeds", play.speeds);
  applySpeed(); renderSpeed();
}
$("speedBtn").onclick = () => { renderSpeed(); $("speedDialog").showModal(); };
$("spRange").oninput = () => setSpeed($("spRange").value);
$("spDown").onclick = () => setSpeed(clampSpeed(player.playbackRate) - 0.25);
$("spUp").onclick = () => setSpeed(clampSpeed(player.playbackRate) + 0.25);
// the Type chooser and the "this is a song / a long item" choice
function setKind(song, kind) {
  const key = habitKey(song), auto = kindOf({ ...song, kindSet: "" }, play.longS);
  play.kinds = { ...play.kinds }; if (kind === auto) delete play.kinds[key]; else play.kinds[key] = kind;
  settings.set("kinds", play.kinds); refresh(false); setStepIcons(); applySpeed();
  toast(kind === "long" ? "Listed with long items" : "Listed with songs");
}
function renderPlaying() {
  for (const r of document.querySelectorAll('input[name="resumeMode"]')) r.checked = r.value === play.resume;
  $("longMin").value = Math.round(play.longS / 60);
}
for (const r of document.querySelectorAll('input[name="resumeMode"]')) r.onchange = () => { play.resume = r.value; settings.set("resumeMode", r.value); };
$("longMin").onchange = () => {
  const m = Math.max(3, Math.min(180, Math.round(Number($("longMin").value) || RESUME_MIN_S / 60)));
  play.longS = m * 60; $("longMin").value = m; settings.set("longS", play.longS); refresh(false);
};
async function loadPlaying() {
  play.resume = await settings.get("resumeMode", "long"); play.longS = await settings.get("longS", RESUME_MIN_S);
  setStepIcons();
  play.speeds = { ...play.speeds, ...await settings.get("speeds", {}) }; play.kinds = await settings.get("kinds", {}); resumeStore = await settings.get("resume", {});
}
function renderSettings() {
  const isPc = source === desktop;
  const pcItself = source === desktop && people.admin;
  $("recBox").classList.toggle("hide", !pcItself); if (pcItself) loadRec();
  renderYt(); renderHabits(); renderPlaying(); renderInstall(); renderPeopleSettings(); $("telLine").classList.toggle("hide", source === local); $("devName").value = deviceName;
  renderKept();
  $("setPc").classList.toggle("hide", !isPc);
  $("setModes").classList.toggle("hide", isPc);
  const driveOn = !isPc && cloud.mode === "drive";
  $("modeBrowser").setAttribute("aria-pressed", String(!isPc && !driveOn)); $("modeDrive").setAttribute("aria-pressed", String(driveOn));
  $("modeInfo").textContent = isPc ? "" : driveOn
    ? "Songs stay in your Google Drive folder and play from there on every device you sign in on. Adding songs here uploads them to that folder."
    : "Songs are copied into this browser on this device only. Choose Google Drive to have the same library everywhere.";
  $("drivePanel").classList.toggle("hide", !(driveOn || isPc));
  $("cOrigin").textContent = location.origin; $("cRedirect").textContent = pageAddress(HOME || location);
  if (isPc) { $("cOrigin").textContent = new URL(ONLINE).origin; $("cRedirect").textContent = ONLINE; }
  $("dClient").value = cloud.clientId;
  const hasId = looksLikeClientId(cloud.clientId), signedIn = tokenValid(driveToken), hasFolder = !!cloud.folderId;
  stepDone("st2", hasId); stepDone("st3", hasId); stepDone("st4", signedIn); stepDone("st5", hasFolder);
  for (const id of ["st3", "st4", "st5", "st6"]) $(id).parentElement.classList.toggle("hide", isPc);
  $("dState").classList.toggle("hide", isPc);
  $("dOff").classList.toggle("hide", isPc || !hasId);
  $("dState").textContent = isPc ? "" : !hasId ? "Not set up yet: steps 2 and 3." : !signedIn ? "Signed out. Step 4: sign in."
    : !hasFolder ? `Signed in${cloud.email ? " as " + cloud.email : ""}. Step 5: choose your music folder.`
    : `Connected${cloud.email ? " as " + cloud.email : ""} · folder ${cloud.folderName || cloud.folderId} · ${state.all.length} songs`;
  const open = isPc ? "st1" : !hasId ? "st2" : !signedIn ? "st4" : !hasFolder ? "st5" : "";
  for (const id of ["st1", "st2", "st3", "st4", "st5", "st6"]) if (id === open) $(id).open = true;
  if (hasId && hasFolder && !isPc) { $("dLink").textContent = setupLink(); drawQr($("dQr"), setupLink()); }
  $("dEmailHint").textContent = cloud.email || "the one that owns the music folder";
  const fromSite = !!site.googleClientId && site.googleClientId.trim() === cloud.clientId;
  $("dClientSite").classList.toggle("hide", !fromSite);
  $("dShortAddr").textContent = pageAddress(location).replace(/^https?:\/\//, "").replace(/\/$/, "");
  const gh = /^([\w-]+)\.github\.io$/.exec(location.hostname), path = location.pathname.split("/").filter(Boolean);
  $("dSiteBox").classList.toggle("hide", !(hasId && !fromSite && gh && path.length));
  if (gh && path.length) {
    $("dSiteJson").textContent = JSON.stringify({ googleClientId: cloud.clientId });
    $("dSiteEdit").href = `https://github.com/${gh[1]}/${path[0]}/edit/main/${path.slice(1).join("/")}${path.length > 1 ? "/" : ""}config.json`;
  }
  $("st6").querySelector("p").classList.toggle("hide", !(hasId && hasFolder));
}
// Settings has two pages: everyday settings, and the one-time set-up (where the music is, sign-in, keys).
const SETUP_FROM = "#setDialog > h2", SETUP_TO = "#habitBox";
function settingsTab(tab) {
  let setup = false;
  for (const el of $("setDialog").children) {
    if (el.matches(SETUP_FROM)) setup = true;
    if (el.matches(SETUP_TO)) setup = false;
    if (el.matches(".seg, .dlgX, .actions")) continue;
    el.classList.toggle("tabHide", (tab === "setup") !== setup);
  }
  $("setTabMain").setAttribute("aria-selected", String(tab !== "setup")); $("setTabSetup").setAttribute("aria-selected", String(tab === "setup"));
  $("setDialog").scrollTop = 0;
}
$("setTabMain").onclick = () => settingsTab("main"); $("setTabSetup").onclick = () => settingsTab("setup");
/** Open Settings; on Set up when nothing is set up yet or asked for. */
function openSettings(tab) {
  renderSettings();
  settingsTab(tab || (source === local && !state.all.length ? "setup" : "main"));
  if (!$("setDialog").open) $("setDialog").showModal();
  showVolumeNow();
}
// ---------- this device: its name (for the PC's activity log) and installing the page as an app ----------
let deviceName = "";
const guessName = () => (carLike() ? "Car" : touchy() ? "Phone" : "Computer");
$("devName").onchange = () => { deviceName = $("devName").value.trim().slice(0, 40); settings.set("deviceName", deviceName); };
let installAsk = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installAsk = e; renderInstall(); });
window.addEventListener("appinstalled", () => { installAsk = null; renderInstall(); toast("Installed. Start it from your home screen or apps."); });
function renderInstall() {
  const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  $("installBtn").classList.toggle("hide", !installAsk || installed);
  $("installInfo").textContent = installed ? "Running as an installed app. It starts without internet; songs kept on this device play offline."
    : installAsk ? "Adds an icon to the home screen or apps. It then starts without internet; songs kept on this device play offline."
    : /iPhone|iPad/.test(navigator.userAgent) ? "To install: Share → Add to Home Screen. It then starts without internet."
    : "To install: the browser's menu → Install app / Add to Home screen (if your browser offers it). The page also opens without internet once it has been loaded here.";
}
$("installBtn").onclick = async () => { if (!installAsk) return; installAsk.prompt(); await installAsk.userChoice.catch(() => {}); installAsk = null; renderInstall(); };
async function loadActivity() {
  let data; try { data = await (await fetch("api/tools/activity", { cache: "no-store" })).json(); } catch (e) { return; }
  $("acSummary").replaceChildren(...(data.summary || []).map((s) => {
    const d = document.createElement("div"); d.className = "acWho";
    const b = document.createElement("b"); b.textContent = s.by;
    const t = document.createElement("span"); t.className = "dim";
    t.textContent = [s.requested && `${s.requested} asked for`, s.added && `${s.added} added`, s.failed && `${s.failed} failed`, s.uploaded && `${s.uploaded} uploaded`].filter(Boolean).join(" · ") + (s.last ? ` · last ${s.last.replace("T", " ").slice(0, 16)}` : "");
    d.append(b, t); return d;
  }));
  const RESULT = { done: "added", have: "already there", failed: "failed" };
  $("acList").replaceChildren(...(data.entries || []).map((e) => {
    const row = document.createElement("div"); row.className = "frow runItem " + (e.result === "failed" ? "failed" : "copied");
    const text = document.createElement("div"); text.className = "text";
    const t = document.createElement("div"); t.className = "title"; t.textContent = e.artist ? `${e.title} · ${e.artist}` : e.title;
    const a = document.createElement("div"); a.className = "artist"; a.textContent = `${e.by} ${e.action === "uploaded" ? "uploaded it" : "asked for it"}${e.result ? ": " + (RESULT[e.result] || e.result) : ""}`;
    const f = document.createElement("div"); f.className = "dim small"; f.textContent = e.at.replace("T", " ").slice(0, 16) + (e.result === "failed" && e.detail ? " · " + e.detail : "");
    text.append(t, a, f); row.append(text); return row;
  }));
  if (!(data.entries || []).length) $("acList").textContent = "Nothing yet. Requests and uploads appear here as they finish.";
}
$("settings").onclick = () => openSettings();
$("emptySettings").onclick = () => { if (source === drive && looksLikeClientId(cloud.clientId) && cloud.folderId && !tokenValid(driveToken)) auth.signIn(); else openSettings("setup"); };
$("setClose").onclick = () => $("setDialog").close();
document.addEventListener("click", (e) => {
  const b = e.target.closest("button.copy"); if (!b) return;
  const text = $(b.dataset.copy).textContent;
  (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast("Copied"), () => toast("Select the text and copy it"));
});
$("modeBrowser").onclick = async () => {
  if (cloud.mode === "browser") return;
  cloud.mode = "browser"; await saveCloud(); location.reload();
};
$("modeDrive").onclick = async () => {
  cloud.mode = "drive"; await saveCloud();
  if (looksLikeClientId(cloud.clientId) && cloud.folderId && tokenValid(driveToken)) { location.reload(); return; }
  renderSettings();
};
$("dClientSave").onclick = async () => {
  const v = $("dClient").value.trim();
  if (!looksLikeClientId(v)) { toast(/GOCSPX/.test(v) ? "That is the client secret. Paste the Client ID instead." : "That does not look like a Client ID (…apps.googleusercontent.com)"); return; }
  cloud.clientId = v; await saveCloud(); sessionStorage.removeItem("authSilentFailed"); renderSettings(); toast("Saved. Next: sign in.");
};
$("dSignIn").onclick = () => { cloud.mode = "drive"; saveCloud().then(() => auth.signIn()); };
let site = {}, sharedLink = "";
/** After sign-in with no folder chosen: use the folder the PC already keeps its _player folder in. */
async function findMusicFolder() {
  try {
    const libs = await (await api()).findLibraries();
    if (libs.length === 1) { cloud.folderId = libs[0].id; cloud.folderName = libs[0].name; cloud.mode = "drive"; await saveCloud(); toast("Music folder found: " + libs[0].name); return true; }
    if (libs.length > 1) {                                   // several: let the person pick, they are listed first
      const box = $("dFolders"); box.replaceChildren(document.createTextNode("Music folders your PC uses:"));
      for (const f of libs) { const b = document.createElement("button"); b.className = "menuItem"; b.textContent = f.name; b.onclick = () => chooseFolder(f.id, f.name); box.append(b); }
      openSettings("setup"); $("st5").open = true;
    }
  } catch (e) { /* the folder can still be chosen by hand in step 5 */ }
  return false;
}
async function chooseFolder(id, name) {
  try {
    const m = await (await api()).meta(id);
    if (m.mimeType !== "application/vnd.google-apps.folder" || m.trashed) { toast("That is not a folder in your Drive"); return; }
    cloud.folderId = m.id; cloud.folderName = m.name || name || ""; cloud.mode = "drive"; await saveCloud();
    toast("Music folder: " + cloud.folderName);
    if (source === drive) { $("setDialog").close(); await reload(); await loadLists(); refresh(false); } else location.reload();
  } catch (e) { toast("Could not open that folder: " + e.message); }
}
$("dFolderFind").onclick = async () => {
  const box = $("dFolders"); box.replaceChildren();
  try {
    const found = (await (await api()).findFolders($("dFolderQ").value)).slice(0, 30);
    if (!found.length) { box.textContent = "No folder with that name."; return; }
    for (const f of found) {
      const b = document.createElement("button"); b.className = "menuItem";
      b.textContent = f.name + (f.modifiedTime ? `  ·  changed ${f.modifiedTime.slice(0, 10)}` : "");
      b.onclick = () => chooseFolder(f.id, f.name); box.append(b);
    }
  } catch (e) { showError(box, "Could not search", e); }
};
$("dFolderQ").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("dFolderFind").click(); } });
$("dFolderUse").onclick = () => { const id = folderIdFrom($("dFolderLink").value); if (id) chooseFolder(id); else toast("Paste the folder's link from Drive"); };
$("dOff").onclick = async () => {
  if (!confirm("Disconnect Google Drive on this device? Your songs stay in Drive; this device forgets the sign-in ID and folder, and removes the songs kept here.")) return;
  await kept.clear(); await settings.set("driveListing", null);
  try { if (tokenValid(driveToken)) await fetch("https://oauth2.googleapis.com/revoke?token=" + encodeURIComponent(driveToken.token), { method: "POST" }); } catch (e) { /* offline */ }
  Object.assign(cloud, { mode: "browser", clientId: "", folderId: "", folderName: "", email: "" }); driveToken = null;
  await saveCloud(); await settings.set("driveToken", null); location.reload();
};
$("pcFolderSet").onclick = async () => {
  const folder = $("pcFolderIn").value.trim(); if (!folder) return;
  const r = await fetch("api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ download_folder: folder }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { $("pcStatus").textContent = j.error || "Not changed"; return; }
  location.reload();
};
async function showPcSettings() {
  try {
    const j = await (await fetch("api/settings", { cache: "no-store" })).json();
    $("pcFolder").textContent = j.download_folder;
    $("pcCloud").textContent = { google: "in Google Drive", onedrive: "in OneDrive", dropbox: "in Dropbox" }[j.cloud] || "not in a cloud folder";
    $("pcCloud").style.color = j.cloud ? "var(--accent)" : "var(--dim)";
  } catch (e) { /* older desktop app */ }
  $("pagesLink").href = ONLINE;
}
// ---------- about TAPE: its version and release history, a new version while the page is open, and a reload that goes on playing ----------
// The version on the screen is the one of the running code (version.js). What is newest comes from releases.json, asked for
// again every quarter of an hour. Nothing here starts a sound except through playSong and the <audio> the volume guard watches.
const about = { tab: "about", notes: null, latest: null, checked: 0, checking: false, failed: false, seenBefore: "", shown: Up.HISTORY_FIRST,
                worker: null, reloading: false, started: false };
const memo = (store, key) => { try { return window[store].getItem(key) || ""; } catch (e) { return ""; } };
const memoSet = (store, key, v) => { try { if (v === null) window[store].removeItem(key); else window[store].setItem(key, v); } catch (e) { /* this visit only */ } };
async function loadNotes(fresh) {
  const r = await fetch("releases.json", { cache: fresh ? "no-store" : "no-cache" });
  if (!r.ok) throw new Error("the release notes did not arrive");
  return Up.cleanNotes(await r.json());
}
/** Where the player lives now, for reading ("doodlestack.github.io/tape"), when this copy's site says it has moved; else "". */
const movedHome = () => movedLink(site.movedTo, location).replace(/^https:\/\//, "").replace(/\/$/, "");
const readyVersion = () => (about.latest && Up.isNewer(about.latest.version, VERSION) ? about.latest.version : "");
/** Ask where TAPE comes from whether a newer version is out. By hand it always asks; by itself at most once a minute. */
async function checkUpdate(manual = false) {
  if (about.checking || about.reloading || (!manual && Date.now() - about.checked < Up.CHECK_GAP_MS)) return;
  about.checking = true; if (manual) renderAbout();
  try { about.latest = about.notes = await loadNotes(true); about.failed = false; }
  catch (e) { about.failed = true; }
  about.checked = Date.now(); about.checking = false;
  showUpdate(); if ($("aboutDialog").open) { renderAbout(); renderHistory(); }
}
function showUpdate() {
  const ready = readyVersion();
  $("aboutDot").classList.toggle("hide", !ready);
  $("aboutBtn").title = ready ? `About TAPE: version ${ready} is ready` : "About TAPE";
  $("updateName").textContent = "TAPE " + ready;
  $("updateGo").textContent = $("abRefresh").textContent = about.reloading ? "Loading…" : "Refresh"; $("updateGo").disabled = $("abRefresh").disabled = about.reloading;
  $("updateBar").classList.toggle("hide", !ready || (!about.reloading && (memo("sessionStorage", Up.LATER_KEY) === ready || memo("sessionStorage", Up.TRIED_KEY) === ready)));
}
/** What the page writes down before it goes: the song, its place, whether it played, the order, the queue and what the screen showed. */
function leaveReloadNote(update = false) {
  if (!about.started) return;                       // a page that has not finished starting knows nothing worth keeping
  memoSet("sessionStorage", Up.RESUME_KEY, JSON.stringify(Up.makeSnapshot({ now: Date.now(), version: VERSION, update, id: state.current, position: player.currentTime,
    playing: !player.paused && !player.ended, order: state.order, played: [...state.played], upNext: state.upNext, panel: panel.open, lyrics: lyrics.open, scroll: scroller.scrollTop })));
}
window.addEventListener("pagehide", () => { if (!about.reloading) leaveReloadNote(false); });
/** The note of the page before this one, once. Null unless this is a reload of the same tab moments later, or the way back from "Refresh". */
function takeReloadNote() {
  const raw = memo("sessionStorage", Up.RESUME_KEY); if (!raw) return null;
  memoSet("sessionStorage", Up.RESUME_KEY, null);
  let navigation = ""; try { navigation = performance.getEntriesByType("navigation")[0]?.type || ""; } catch (e) { /* not told: a plain note is not used */ }
  const note = Up.readSnapshot(raw, { now: Date.now(), navigation });
  return note && note.id ? note : null;
}
/** After a reload: the same song at the same place, in the same order, and playing if it played. The sound comes through the volume guard like any other. */
async function goOnAfterReload(note) {
  const order = note.order.filter((id) => state.byId.has(id));
  state.order = order.includes(note.id) ? order : state.shown.map((s) => s.id);
  if (!state.order.includes(note.id)) state.order.unshift(note.id);
  await playSong(note.id, note.position, false);                 // loaded and placed, not counted as played once more
  if (state.current !== note.id) return;
  state.played = new Set([...note.played.filter((id) => state.byId.has(id)), note.id]);
  if (note.panel !== panel.open) { panelInstant = true; setPanel(note.panel, null, false); panelInstant = false; }
  if (!note.playing) return;
  try { await player.play(); }
  catch (e) { if (state.current === note.id && player.paused) $("goOnBar").classList.remove("hide"); }      // this browser wants a tap first
}
player.addEventListener("play", () => $("goOnBar").classList.add("hide"));
$("goOnPlay").onclick = () => { $("goOnBar").classList.add("hide"); if (state.current && player.paused) togglePlay(); };
$("goOnNo").onclick = () => $("goOnBar").classList.add("hide");
/** "Refresh": note where things are, fetch every file of the new version, then reload. Nothing is reloaded when a file does not arrive. */
async function loadUpdate() {
  if (about.reloading) return;
  const want = readyVersion(), files = about.latest?.files || [];
  about.reloading = true; showUpdate(); renderAbout();
  const stay = (why) => { about.reloading = false; showUpdate(); renderAbout(); toast(why); };
  try {
    if (state.current) await settings.set(KEY.last, { id: state.current, position: player.currentTime || 0 });
    await saveViewNow();
    if (location.protocol !== "file:") {
      // Fresh copies of every file, past the browser's own cache, so the reload cannot mix old files with new ones.
      const fresh = (f) => fetch(f, { cache: "reload" }).then((r) => { if (!r.ok) throw new Error(f); return r; });
      await Promise.race([Promise.all(["./", ...files.filter((f) => f !== "index.html")].map(fresh)), new Promise((_, no) => setTimeout(() => no(new Error("slow")), UPDATE_WAIT_MS))]);
      const code = await (await fresh("version.js")).text(), has = /VERSION = "([^"]+)"/.exec(code);
      if (want && (!has || Up.isNewer(want, has[1]))) { memoSet("sessionStorage", Up.TRIED_KEY, want); return stay(`Version ${want} has not fully arrived yet. TAPE tries again later.`); }
      if (about.worker) await Promise.race([about.worker.update().catch(() => {}), new Promise((ok) => setTimeout(ok, 4000))]);
    }
  } catch (e) { return stay("The new version could not be loaded. Check the connection and try again."); }
  memoSet("sessionStorage", Up.TRIED_KEY, want);
  about.started = true; leaveReloadNote(true);                   // last: the song moved on while the files came
  location.reload();
}
const UPDATE_WAIT_MS = 45000;
/** A device without a noted version that has run TAPE for longer than this was used before versions were noted: it is told what the running one brought. */
const USED_BEFORE_MS = 60 * 60 * 1000;
$("updateGo").onclick = loadUpdate; $("abRefresh").onclick = loadUpdate;
$("updateLater").onclick = () => { memoSet("sessionStorage", Up.LATER_KEY, readyVersion()); showUpdate(); toast("Later is fine. About TAPE keeps the Refresh button."); };
$("updateNews").onclick = () => openAbout("history");
function newsSeen() { memoSet("localStorage", Up.SEEN_KEY, VERSION); $("newsBar").classList.add("hide"); }
$("newsGo").onclick = () => openAbout("history"); $("newsNo").onclick = newsSeen;
const sourceWords = () => (source === desktop ? "The music folder on this PC" + (desktop.folder ? ` (${desktop.folder})` : "")
  : source === drive ? "Your Google Drive music folder" + (cloud.folderName ? ` (${cloud.folderName})` : "") : "Songs kept in this browser");
function aboutFacts() {
  const facts = [["Version", `${VERSION}, released ${Up.prettyDate(RELEASED)}`], ["Songs come from", sourceWords()], ["Songs", String(state.all.length)],
                 ["Address", location.origin + location.pathname], ["This device", deviceName || "No name yet"]];
  if (people.me?.name) facts.push(["Listening", people.me.name]);
  if (source === desktop && desktop.version) {
    const pc = Up.compareVersions(desktop.version, VERSION);
    facts.push(["Program on the PC", desktop.version + (pc < 0 ? ". It is older than this page: restart TAPE on the PC." : pc > 0 ? ". It is newer than this page: refresh." : "")]);
  }
  facts.push(["Without internet", navigator.serviceWorker?.controller ? "The player itself opens without internet on this device" : "The player is not saved on this device"]);
  return facts;
}
function renderAbout() {
  const ready = readyVersion(), when = about.latest?.releases.find((r) => r.version === ready)?.date;
  $("abVersion").textContent = `Version ${VERSION} · ${Up.prettyDate(RELEASED)}`;
  $("abState").textContent = about.reloading ? "Loading the new version…" : about.checking ? "Looking for a new version…"
    : ready ? `Version ${ready}${when ? " of " + Up.prettyDate(when) : ""} is ready. Refresh to load it; your song goes on where it is.`
    : about.failed ? "Could not look for a new version. There may be no connection."
    : movedHome() ? `This address gets no more updates. Newer versions are at ${movedHome()}.`
    : about.checked ? "This is the newest version." : "Not looked for a new version yet.";
  $("abUpdate").classList.toggle("ready", !!ready);
  $("abRefresh").classList.toggle("hide", !ready); $("abRefresh").disabled = $("updateGo").disabled = about.reloading; $("abCheck").disabled = about.checking || about.reloading;
  const news = about.notes && about.seenBefore ? Up.releasesBetween(about.notes.releases, about.seenBefore, VERSION) : [];
  $("abNews").classList.toggle("hide", !news.length);
  $("abNewsGo").textContent = news.length === 1 ? "See what is new since your last visit" : `See what is new since your last visit (${news.length} updates)`;
  $("abFacts").replaceChildren(...aboutFacts().flatMap(([k, v]) => { const dt = document.createElement("dt"), dd = document.createElement("dd"); dt.textContent = k; dd.textContent = v; return [dt, dd]; }));
}
function renderHistory() {
  const all = about.notes?.releases || [], ready = readyVersion();
  $("abHistState").textContent = all.length ? "" : about.failed ? "The release history could not be loaded. It needs a connection once." : "Loading…";
  $("abList").replaceChildren(...all.slice(0, about.shown).map((r) => {
    const box = document.createElement("section"), h = document.createElement("h3"), tag = Up.releaseTag(r.version, { running: VERSION, seenBefore: about.seenBefore, ready });
    box.className = "abRel" + (r.version === VERSION ? " abNow" : ""); h.textContent = "Version " + r.version;
    if (r.date) { const d = document.createElement("span"); d.className = "dim"; d.textContent = Up.prettyDate(r.date); h.append(d); }
    if (tag) { const t = document.createElement("span"); t.className = "tag"; t.textContent = tag; h.append(t); }
    box.append(h);
    if (r.lead) { const p = document.createElement("p"); p.textContent = r.lead; box.append(p); }
    if (r.notes.length) { const ul = document.createElement("ul"); ul.append(...r.notes.map((n) => { const li = document.createElement("li"); li.textContent = n; return li; })); box.append(ul); }
    return box;
  }));
  $("abMore").classList.toggle("hide", all.length <= about.shown);
}
function aboutTab(tab) {
  about.tab = tab === "history" ? "history" : "about";
  $("abTabAbout").setAttribute("aria-selected", String(about.tab === "about")); $("abTabHistory").setAttribute("aria-selected", String(about.tab === "history"));
  $("abAbout").classList.toggle("hide", about.tab !== "about"); $("abHistory").classList.toggle("hide", about.tab !== "history");
  if (about.tab === "history") { renderHistory(); if (!$("newsBar").classList.contains("hide")) newsSeen(); }
  $("aboutDialog").scrollTop = 0;
}
function openAbout(tab = "about") {
  for (const d of document.querySelectorAll("dialog[open]")) if (d !== $("aboutDialog")) d.closeNow();
  about.shown = Up.HISTORY_FIRST; renderAbout(); aboutTab(tab);
  $("aboutDialog").showModal();
  if (!about.notes) loadNotes(false).then((n) => { about.notes = n; renderAbout(); renderHistory(); }, () => { about.failed = true; renderHistory(); });
  checkUpdate();
}
$("aboutBtn").onclick = () => openAbout(); $("setAbout").onclick = () => openAbout();
$("abTabAbout").onclick = () => aboutTab("about"); $("abTabHistory").onclick = () => aboutTab("history");
$("abNewsGo").onclick = () => aboutTab("history");
$("abCheck").onclick = () => checkUpdate(true);
$("abMore").onclick = () => { about.shown = Infinity; renderHistory(); };
$("abClose").onclick = () => $("aboutDialog").close();
$("abCopy").onclick = () => {
  const text = ["TAPE", ...aboutFacts().map(([k, v]) => `${k}: ${v}`), "Browser: " + navigator.userAgent].join("\n");
  (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast("Copied"), () => toast("Could not copy here"));
};
$("setAboutVer").textContent = "version " + VERSION;
/** At the end of the start: say what is new since this device ran TAPE last, and begin to look for newer versions. */
async function aboutStart(usedBefore) {
  about.started = true;
  const tried = memo("sessionStorage", Up.TRIED_KEY);
  if (tried && Up.updateArrived(VERSION, tried)) memoSet("sessionStorage", Up.TRIED_KEY, null);
  else if (tried) toast(`Version ${tried} has not arrived on this device yet. TAPE tries again later.`);
  const seen = memo("localStorage", Up.SEEN_KEY);
  try { about.latest = about.notes = await loadNotes(false); about.checked = Date.now(); } catch (e) { about.failed = true; }
  if (about.notes) {
    const { from, news } = Up.sinceLastRun(seen, VERSION, about.notes.releases, usedBefore || Date.now() - (tel.since || Date.now()) > USED_BEFORE_MS);
    about.seenBefore = from;
    if (news.length) {
      $("newsText").textContent = news.length === 1 ? `TAPE is now version ${VERSION}.` : `TAPE is now version ${VERSION}: ${news.length} updates since your last visit.`;
      $("newsBar").classList.remove("hide");
    } else memoSet("localStorage", Up.SEEN_KEY, VERSION);
  }
  showUpdate();
  setInterval(() => {
    if (document.hidden) return;
    memoSet("sessionStorage", Up.TRIED_KEY, null);                // a version that had not arrived is offered again
    if (about.worker) about.worker.update().catch(() => { /* next time */ });
    checkUpdate();
  }, Up.CHECK_EVERY_MS);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) checkUpdate(); });
}

async function start() {
  $("settings").innerHTML = svg("gear"); $("fGo").insertAdjacentHTML("afterbegin", svg("search")); $("tools").innerHTML = svg("tools"); $("lyricsBtn").innerHTML = svg("lyrics"); $("queueBtn").insertAdjacentHTML("afterbegin", svg("queue"));
  Object.assign(cloud, await settings.get("cloud", {}));
  driveToken = await settings.get("driveToken", null);
  // The page's own sign-in ID (config.json next to it): new devices, like the car, need not type it.
  site = await fetch(new URL("config.json", HOME || location.href), { cache: "no-store" }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  yt.own = await settings.get("ytKey", ""); yt.key = yt.own || site.youtubeApiKey || ""; yt.log = await settings.get("ytUsage", {});
  habits = await settings.get("listening", {});
  tel = { ...Tel.fresh(), ...(await settings.get("telemetry", {})) }; if (!tel.since) tel.since = Date.now();
  deviceId = await settings.get("deviceId", ""); if (!deviceId) { deviceId = People.newProfileId() + People.newProfileId().slice(0, 2); await settings.set("deviceId", deviceId); }
  telFileId = await settings.get("telemetryFile", ""); $("telOn").checked = (await settings.get("telemetryOn", true)) !== false;
  deviceName = await settings.get("deviceName", "") || guessName();
  listUse = await settings.get("playlistUse", {}); coverPick = await settings.get("coverPick", {}); station.recent = await settings.get("stations", []);
  await loadPlaying();
  if (!cloud.clientId && looksLikeClientId(site.googleClientId || "")) { cloud.clientId = site.googleClientId.trim(); await saveCloud(); }
  const setup = /[#&]setup=([\w-]+)/.exec(location.hash);
  if (setup) {                                                   // a setup link from another device
    history.replaceState(null, "", location.pathname + location.search);
    const got = decodeSetup(setup[1]);
    if (got) {
      if (got.clientId !== cloud.clientId) driveToken = null;
      const dev = deviceCarry(got.device); delete got.device;
      Object.assign(cloud, got, { mode: "drive" }); await saveCloud(); await settings.set("driveToken", driveToken);
      // It sounds as it did at the old address, and never louder than what was already chosen here.
      if ("volume" in dev && (!guard.chosen || dev.volume < guard.master)) { guard.setMaster(dev.volume); await settings.set("volume", dev.volume); }
      if (dev.muted) { guard.setMuted(true); await settings.set("muted", true); }
      if (dev.strong) guard.setStrong(true);
      for (const k of ["level", "theme", "size", "controls"]) if (dev[k] && !stored(k)) { try { localStorage.setItem(k, dev[k]); } catch (e) { /* this visit */ } if (k === "level") { levelOn = dev.level !== "off"; $("levelOn").checked = levelOn; } }
      if (dev.name && !await settings.get("deviceName", "")) { deviceName = dev.name; await settings.set("deviceName", deviceName); }
      if (dev.person && !await settings.get("profile", null)) await settings.set("profile", dev.person);      // checked against the list of people once that is read
      if (dev.resume && !await settings.get("resumeMode", "")) { play.resume = dev.resume; await settings.set("resumeMode", dev.resume); }
      if (dev.places) { resumeStore = { ...dev.places, ...resumeStore }; await settings.set("resume", resumeStore); }        // a place kept here wins
      applyVolume();
      toast("Google Drive set up. Sign in to see your music.");
    } else toast("That setup link is not complete");
  }
  // This copy of the player has moved (its site says where): offer the new address, with the Google set-up in the link.
  // Never by itself: what a browser stores belongs to an address, and the person decides when this device moves.
  const homeLink = () => movedLink(site.movedTo, location, { ...cloud, device: deviceCarry({ volume: guard.master, muted: guard.muted, strong: guard.strong,
    level: stored("level"), theme: stored("theme"), size: stored("size"), controls: stored("controls"),
    name: deviceName, person: people.me || whoHere, resume: play.resume, places: resumeStore }) });
  const whoHere = await settings.get("profile", null);                                   // who listens here, before the list of people is read
  const newHome = homeLink();
  if (newHome && !sessionStorage.getItem("movedLater")) {
    $("movedTo").textContent = newHome.replace(/^https:\/\//, "").replace(/#.*$/, "").replace(/\/$/, "");
    $("movedGo").href = newHome; for (const ev of ["pointerdown", "focus", "click"]) $("movedGo").addEventListener(ev, () => { $("movedGo").href = homeLink(); });   // the volume as it is when leaving
    $("movedBar").classList.remove("hide"); showUnsent(); setInterval(showUnsent, UNSENT_LOOK_MS);
  }
  const sp = new URLSearchParams(location.search);                // a link shared to the installed app (Android: Share → Music)
  const sharedText = [sp.get("title"), sp.get("text"), sp.get("url")].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  const shared = sharedText.match(/https?:\/\/\S+/);
  if (shared) {                          // the words shared with the link go along: the PC uses them only if the site gives no name
    history.replaceState(null, "", location.pathname + location.hash);
    const words = sharedText.replace(shared[0], "").replace(shared[0], "").trim();
    sharedLink = (words ? words + " " : "") + shared[0];
  }
  await auth.takeAnswer();
  if (cloud.clientId && !cloud.folderId && tokenValid(driveToken)) await findMusicFolder();
  const info = await findDesktop();
  if (info) {
    source = desktop; desktop.folder = info.folder || ""; desktop.version = String(info.version || "");
    document.body.classList.add("desktop");
    $("addWords").textContent = "Library"; $("add").classList.add("noPlus"); $("add").setAttribute("aria-label", "Library"); $("addEmpty").textContent = "Look for new songs";
    $("deskInfo").classList.remove("hide"); $("localAdd").classList.add("hide"); $("deskFolder").textContent = desktop.folder;
    $("empty").querySelector("p").textContent = info.folderExists === false
      ? "The music folder set in the desktop app does not exist yet: " + desktop.folder
      : "No songs in " + desktop.folder + " yet. Download or import some with the desktop app.";
    $("addEmpty").onclick = () => reload();
    KEY.lists = "playlistsPc"; KEY.last = "lastPc";
    find.canCollect = !!info.collect;
    fetch("api/tools/places", { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((j) => {      // only answered on this PC
      if (!j) return;
      tools.places = j; $("tools").classList.remove("hide"); $("tFake").checked = !!j.checkFake;
    }).catch(() => {});
    $("emptySettings").classList.add("hide");
    showPcSettings();
  } else if (cloud.mode === "drive") {
    source = drive; KEY.last = "lastDrive";
    document.body.classList.add("drive");
    await kept.load();
    $("localAdd").querySelector("p").textContent = "Songs are uploaded to your Google Drive music folder. Your PC then adds them to its library.";
    $("emptySettings").textContent = "Sign in";
    if (tokenValid(driveToken) && !cloud.email) {
      try { cloud.email = ((await new Drive(driveToken.token).about()).user || {}).emailAddress || ""; await saveCloud(); } catch (e) { /* not needed */ }
    }
    if (!tokenValid(driveToken) && looksLikeClientId(cloud.clientId) && cloud.folderId && navigator.onLine !== false && !sessionStorage.getItem("authSilentFailed")) {
      await auth.signIn({ silent: true });                     // comes back signed in, usually without a screen
      return;
    }
  }
  fillFindKinds();
  const regions = document.createElement("optgroup"); regions.label = "Regions (several countries' charts as one)";
  for (const [k, r] of Object.entries(REGIONS)) regions.append(new Option(`${r.icon} ${r.name}`, k));
  const lands = document.createElement("optgroup"); lands.label = "Countries";
  for (const [k, label] of Object.entries(COUNTRIES)) lands.append(new Option(label, k));
  $("fCountry").append(regions, lands);
  find.recent = await settings.get("findRecent", []);
  const region = (navigator.language || "").split("-")[1]?.toLowerCase();
  find.country = await settings.get("country", COUNTRIES[region] ? region : "us");
  find.countryUse = await settings.get("countryUse", {});
  find.sort = await settings.get("findSort", "relevance");
  find.topSource = await settings.get("topSource", "apple");
  setTopLang(await settings.get("topLang", ""));
  $("fCountry").value = find.country; renderCountryChips(); $("find").insertAdjacentHTML("afterbegin", svg("find"));
  for (const [key, label] of Object.entries(SORTS)) $("sort").add(new Option(label, key));
  $("prev").innerHTML = svg("prev"); $("next").innerHTML = svg("next"); $("lists").innerHTML = svg("lists");
  [state.sort, state.shuffle, state.repeat, state.nameOrder] = await Promise.all([
    settings.get("sort", "added"), settings.get("shuffle", false), settings.get("repeat", "off"), settings.get("nameOrder", "title-artist")]);
  if (!SORTS[state.sort]) state.sort = "added";
  $("sort").value = state.sort; $("nameOrder").value = state.nameOrder;
  setModeIcons(); setPlayIcon();
  showMode(); showNowFav();
  await restoreView();
  await reload();
  await loadPeople();
  await loadLists();
  refresh(false);
  let asked = false; try { asked = !!localStorage.getItem("profileAsked"); } catch (e) { /* private mode */ }
  if (source !== local && !people.me && !asked && people.read && (people.list.length || people.policy.allowNewProfiles)) openWho();   // only once the list was read: never an empty question
  if (viewMemory.scroll) requestAnimationFrame(() => { scroller.scrollTop = viewMemory.scroll; });
  setInterval(liveCheck, source === drive ? LIVE_MS.drive : LIVE_MS.desktop);
  if (source !== local) setInterval(pollLists, source === drive ? LIST_POLL_MS.drive : LIST_POLL_MS.desktop);
  if (sharedLink && (find.canCollect || source === drive)) {
    const sz = shazamShare(sharedLink);
    $("fLinks").value = sharedLink; find.tab = "links"; $("findDialog").showModal(); renderFind();
    $("fStatus").textContent = "Link received. Choose what to save it as, then press " + $("fLinksGo").textContent + ".";
    if (sz) fromShazam(sz);
  }
  if (panel.wish === "1" && state.current && !narrow()) setPanel(true, null, false);
  if (source === drive && tokenValid(driveToken)) {           // requests made before Drive was connected
    const waiting = (await settings.get("requests", [])).filter((r) => r.state === "waiting");
    if (waiting.length) {
      try { for (const r of waiting) await requestsApi.add(r); await settings.set("requests", []); toast(`${waiting.length} request(s) sent to your PC`); }
      catch (e) { /* next time */ }
    }
  }
  const last = await settings.get(KEY.last, null), note = takeReloadNote();
  if (note && state.byId.has(note.id) && !state.current) await goOnAfterReload(note);      // the page was reloaded: the song goes on where it was
  else if (last && state.byId.has(last.id) && !state.current) { state.order = state.shown.map((s) => s.id); playSong(last.id, last.position || 0, false); }   // not over a song started while the page was still opening
  hand.dismissed = await settings.get("nowDismissed", 0) || 0; lookForOthers();       // is another screen playing? offer to carry on here
  state.upNext = ((note || viewMemory).upNext || []).filter((id) => state.byId.has(id)); updateQueueBadge();
  if ((note ? note.lyrics : viewMemory.lyrics) && state.current) setLyricsOpen(true);
  if (note && note.scroll) requestAnimationFrame(() => { scroller.scrollTop = note.scroll; });
  pollRequests();
  if ("serviceWorker" in navigator && (location.protocol === "https:" || ["localhost", "127.0.0.1"].includes(location.hostname))) {
    navigator.serviceWorker.register("sw.js").then((reg) => { about.worker = reg; }, () => { /* offline use is optional */ });
    navigator.serviceWorker.addEventListener("controllerchange", () => checkUpdate());      // a new saved copy took over: is it a new version?
  }
  aboutStart(!!last);
}
if (!forwarding) start().catch((e) => { $("count").textContent = "Could not open the library: " + (e && e.message || e); });
