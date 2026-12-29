// The volume guard: everything TAPE plays goes through here, and nothing gets louder than TAPE's volume.
//
//   what you hear = the device's own volume × TAPE's volume × how far this song is turned down
//
// A page cannot read or set the device's volume; it only decides how much of it to use. The rules:
//   - Not known never means loud. No saved volume: START_VOLUME. No known level for an item: UNKNOWN_LEVEL.
//   - Every <audio>/<video> is caught when it is told to play, wherever that happens in the code, also one nobody
//     registered: the browser's own play() and volume are wrapped below. app.js imports this file, so without it nothing
//     in the player runs (no guard, no sound).
//   - Set, then read back. Checked again on every media event and several times a second while something plays.
//   - A browser that does not take the volume gets the sound routed through a gain of our own (Web Audio). Where that
//     is not possible either, the item is not played.
//   - Players of other sites (YouTube, SoundCloud) stay silent and covered until they report the volume we asked for.
// tests/test_volume_guard.py fails when any other file sets a volume, unmutes or opens an audio output.

export const START_VOLUME = 0.5;           // a device without a saved volume
export const UNKNOWN_LEVEL = 0.6;          // an item nobody gave a level
export const EASE_MS = 1500;               // the first sound after opening the page comes up this slowly
export const WATCH_MS = 200;
const KEY = "tapeVolume", KEY_MUTED = "tapeMuted", KEY_STRONG = "tapeVolumeStrong";
const SLACK = 0.011;

export const valid = (v) => typeof v === "number" && v >= 0 && v <= 1;
/** The volume to start with from every place it may be saved: the lowest valid one, else START_VOLUME. */
export function startVolume(...saved) {
  const ok = saved.filter(valid);
  return ok.length ? Math.min(...ok) : START_VOLUME;
}
/** The share of the device's volume an item may use. Anything unknown counts as quiet, never as full. */
export function limitOf({ master, muted, level, ease = 1 }) {
  if (muted) return 0;
  return (valid(master) ? master : START_VOLUME) * (valid(level) ? level : UNKNOWN_LEVEL) * (valid(ease) ? ease : 0);
}

/** One guard for a window. Tests make their own; the page uses `guard` below. */
export function makeGuard(win) {
  const proto = win.HTMLMediaElement.prototype;
  const nativeVolume = Object.getOwnPropertyDescriptor(proto, "volume"), nativeMuted = Object.getOwnPropertyDescriptor(proto, "muted");
  const nativePlay = proto.play;
  const read = (el) => nativeVolume.get.call(el), write = (el, v) => nativeVolume.set.call(el, v);
  const store = { get(k) { try { return win.localStorage.getItem(k); } catch (e) { return null; } },
                  set(k, v) { try { win.localStorage.setItem(k, v); } catch (e) { /* this visit */ } } };
  const number = (text) => (text === null || text === "" ? null : Number(text));
  const levels = new WeakMap(), known = new WeakMap(), live = new Set(), frames = new Set(), listeners = [];
  const saved = number(store.get(KEY));
  const g = { master: valid(saved) ? saved : START_VOLUME, chosen: valid(saved), muted: store.get(KEY_MUTED) === "1", caught: 0, strong: false, blocked: "" };
  let settled = valid(saved), easeFrom = 0, ctx = null;
  const tell = (what) => { for (const f of listeners) { try { f(what); } catch (e) { /* a listener never stops the guard */ } } };

  // ---- does this browser take a volume at all? (iPhone and iPad do not)
  function obeys() { try { const a = win.document.createElement("audio"); write(a, 0.25); return Math.abs(read(a) - 0.25) < SLACK; } catch (e) { return false; } }
  g.obeys = obeys();
  g.strong = !g.obeys || store.get(KEY_STRONG) === "1";

  const ease = () => (easeFrom ? Math.min(1, (win.performance.now() - easeFrom) / EASE_MS) : 0);
  function levelOf(el) { try { const l = levels.get(el); return typeof l === "function" ? l() : l; } catch (e) { return null; } }
  g.limit = (el) => (settled ? limitOf({ master: g.master, muted: g.muted, level: levelOf(el), ease: ease() }) : 0);

  // ---- our own gain, for browsers that do not take a volume
  function route(el) {
    const k = known.get(el);
    if (k.gain) return true;
    try {
      const Ctx = win.AudioContext || win.webkitAudioContext;
      if (!ctx) {
        ctx = new Ctx();
        try { if (win.navigator.audioSession) win.navigator.audioSession.type = "playback"; } catch (e) { /* older iPhones */ }
      }
      const gain = ctx.createGain(); gain.gain.value = 0; gain.connect(ctx.destination);
      ctx.createMediaElementSource(el).connect(gain);           // from here on the element has no other way out
      k.gain = gain;
      return true;
    } catch (e) { return false; }
  }
  function block(el, why) { g.blocked = why; try { nativeMuted.set.call(el, true); el.pause(); } catch (e) { /* gone */ } tell("blocked"); }

  /** Bring one element to its limit and make sure it is there. False when it could not be limited (it is then stopped). */
  function enforce(el) {
    const k = known.get(el), want = g.limit(el);
    if (!g.strong) {
      const now = read(el);
      if (now > (k.last ?? 1) + SLACK && k.last !== undefined) { g.caught++; tell("caught"); }
      if (Math.abs(now - want) > 0.0005) write(el, want);
      k.last = want;
      if (Math.abs(read(el) - want) < SLACK) { if (nativeMuted.get.call(el) !== g.muted) nativeMuted.set.call(el, g.muted); return true; }
      g.strong = true; g.caught++; tell("strong");               // it says it plays at something else: do not trust it any more
    }
    if (!k.gain && !live.has(el)) return true;                   // not playing: routed when it is told to play (needs a tap on phones)
    if (!route(el)) { block(el, "This browser does not let TAPE set the volume, so TAPE does not play here."); return false; }
    write(el, 1);                                                // all of the turning down happens in our gain
    if (Math.abs(k.gain.gain.value - want) > 0.0005) { k.gain.gain.cancelScheduledValues(0); k.gain.gain.value = want; }
    if (nativeMuted.get.call(el) !== g.muted) nativeMuted.set.call(el, g.muted);
    if (ctx.state !== "running" && !el.paused) ctx.resume().catch(() => {});       // suspended is silent, never loud
    return true;
  }
  const EVENTS = ["volumechange", "loadstart", "loadedmetadata", "canplay", "play", "playing", "ratechange", "seeked", "timeupdate", "emptied"];
  /** Take an element under guard (again is fine). */
  function adopt(el) {
    if (known.has(el)) return;
    known.set(el, {});
    for (const ev of EVENTS) el.addEventListener(ev, () => enforce(el));
    el.addEventListener("playing", () => { if (!easeFrom) easeFrom = win.performance.now(); live.add(el); enforce(el); });
    for (const ev of ["pause", "ended", "emptied"]) el.addEventListener(ev, () => { if (el.paused) live.delete(el); });
    enforce(el);
  }
  proto.play = function play() {
    adopt(this); live.add(this);
    if (!enforce(this)) return Promise.reject(new win.DOMException(g.blocked, "NotSupportedError"));
    return nativePlay.call(this);
  };
  Object.defineProperty(proto, "volume", { configurable: true, enumerable: true, get() { return read(this); },
    set(v) { adopt(this); void v; enforce(this); } });          // the limit decides, whoever asks
  win.document.addEventListener("play", (e) => { if (e.target instanceof win.HTMLMediaElement) { adopt(e.target); live.add(e.target); enforce(e.target); } }, true);
  win.document.querySelectorAll("audio, video").forEach(adopt);
  win.setInterval(() => { for (const el of live) enforce(el); for (const f of frames) f.check(); }, WATCH_MS);
  const all = () => { for (const el of live) enforce(el); for (const f of frames) f.check(); };
  const everyKnown = () => { win.document.querySelectorAll("audio, video").forEach((el) => { adopt(el); enforce(el); }); all(); };
  for (const ev of ["visibilitychange", "resume"]) win.document.addEventListener(ev, everyKnown);
  for (const ev of ["pageshow", "focus"]) win.addEventListener(ev, everyKnown);
  win.navigator.mediaDevices?.addEventListener?.("devicechange", everyKnown);       // another speaker: set it again
  win.addEventListener("storage", (e) => {                       // changed in another window of the player
    if (e.key === KEY && valid(number(e.newValue))) { g.master = Number(e.newValue); g.chosen = true; everyKnown(); tell("changed"); }
    if (e.key === KEY_MUTED) { g.muted = e.newValue === "1"; everyKnown(); tell("changed"); }
  });

  // ---- what the rest of the player may do
  g.on = (f) => listeners.push(f);
  g.refresh = everyKnown;
  g.setLevel = (el, level) => { levels.set(el, level); adopt(el); enforce(el); };
  g.setMaster = (v) => { if (!valid(v)) return; g.master = v; g.chosen = true; settled = true; store.set(KEY, String(v)); everyKnown(); tell("changed"); };
  g.setMuted = (m) => { g.muted = !!m; store.set(KEY_MUTED, g.muted ? "1" : "0"); everyKnown(); tell("changed"); };
  /** The volume from the player's own storage has been read (or could not be: null). Until then nothing sounds. */
  g.settle = (fromDb) => {
    if (g.chosen || valid(fromDb)) { g.master = startVolume(number(store.get(KEY)), fromDb); g.chosen = true; store.set(KEY, String(g.master)); }
    settled = true; everyKnown(); tell("changed");
  };
  win.setTimeout(() => { if (!settled) g.settle(null); }, 3000);
  g.setStrong = (on) => { store.set(KEY_STRONG, on ? "1" : "0"); g.strong = !g.obeys || !!on || g.strong; everyKnown(); };

  /**
   * A player of another site in a frame. `cover` lies over it until it reports our volume; when it does not within
   * `waitMs`, `fail` is called and the frame is emptied.
   */
  g.openFrame = (frame, cover, url, fail, waitMs = 9000) => {
    const site = frameSite(url);
    if (!site || g.strong) { fail(); return () => {}; }          // no way to turn it down here
    const want = () => Math.round(limitOf({ master: g.master, muted: g.muted, level: UNKNOWN_LEVEL }) * 100);
    const send = (m) => frame.contentWindow?.postMessage(JSON.stringify(m), site.origin);
    let ok = false, asked = 0; const born = win.performance.now();
    const f = { check() {
      const now = win.performance.now();
      if (!ok && now - born > waitMs) { close(); fail(); return; }
      if (now - asked > 600) { asked = now; site.ask(send, want()); }
    } };
    const heard = (e) => {
      if (e.source !== frame.contentWindow || e.origin !== site.origin) return;
      let m; try { m = typeof e.data === "string" ? JSON.parse(e.data) : e.data; } catch (x) { return; }
      const v = site.volume(m, send); if (v === null) return;
      if (v > want() + 1) { site.set(send, want()); if (ok) { g.caught++; tell("caught"); } }
      else if (!ok) { ok = true; cover.classList.add("hide"); site.start(send); }
    };
    function close() { frames.delete(f); win.removeEventListener("message", heard); frame.src = "about:blank"; cover.classList.remove("hide"); }
    cover.classList.remove("hide"); win.addEventListener("message", heard); frame.src = site.src; frames.add(f);
    return close;
  };
  return g;
}

/** How to talk to an embedded player: silent address, asking and setting the volume, reading its answer, starting it. */
export function frameSite(url) {
  let u; try { u = new URL(url); } catch (e) { return null; }
  if (/(^|\.)youtube(-nocookie)?\.com$/.test(u.hostname)) {
    u.searchParams.set("enablejsapi", "1"); u.searchParams.set("mute", "1");
    const cmd = (send, func, args = []) => send({ event: "command", func, args, id: 1, channel: "widget" });
    const set = (send, v) => cmd(send, "setVolume", [v]);
    return { origin: u.origin, src: u.href, set, ask(send, v) { send({ event: "listening", id: 1, channel: "widget" }); set(send, v); },
             volume: (m) => (typeof m?.info?.volume === "number" ? m.info.volume : null), start(send) { cmd(send, "unMute"); } };
  }
  if (u.hostname === "w.soundcloud.com") {
    u.searchParams.set("auto_play", "false");
    const set = (send, v) => send({ method: "setVolume", value: v });
    return { origin: u.origin, src: u.href, set, ask(send, v) { set(send, v); send({ method: "getVolume" }); },
             volume: (m) => (m?.method === "getVolume" && typeof m.value === "number" ? m.value : null), start(send) { send({ method: "play" }); } };
  }
  return null;
}

/** A soft tone as a sound file, for checking by ear whether the browser really turns things down. Soft even at full. */
export function toneBlob(seconds = 1.2, hz = 440, peak = 0.08, rate = 22050) {
  const n = Math.round(seconds * rate), b = new DataView(new ArrayBuffer(44 + n * 2));
  const text = (at, s) => { for (let i = 0; i < s.length; i++) b.setUint8(at + i, s.charCodeAt(i)); };
  text(0, "RIFF"); b.setUint32(4, 36 + n * 2, true); text(8, "WAVEfmt "); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
  b.setUint32(24, rate, true); b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); text(36, "data"); b.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) b.setInt16(44 + i * 2, Math.sin(2 * Math.PI * hz * i / rate) * peak * 32767 * Math.min(1, i / 800, (n - i) / 800), true);
  return new Blob([b.buffer], { type: "audio/wav" });
}

export const guard = typeof window === "undefined" ? null : makeGuard(window);
