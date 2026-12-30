/* Keeps the player usable without internet. Network first, so a new version always wins; the saved copy is the fallback. */
var CACHE = "music-v47";
/* How long to wait for the network before the saved copy is shown. */
var NET_WAIT_MS = 3000;
var FILES = ["./", "app.css", "tape.css", "tape.js", "icon.svg", "app.js", "volume.js", "version.js", "update.js", "releases.json", "db.js", "tags.js", "library.js", "listsync.js", "liststore.js", "language.js", "find.js", "lyrics.js", "voice.js", "handoff.js", "youtube.js", "wave.js", "playback.js", "motion.js", "select.js", "people.js", "telemetry.js", "drive.js", "qr.js", "manifest.webmanifest", "icon-192.png", "icon-512.png"];
self.addEventListener("install", function (e) {
  // Past the browser's own cache: a saved copy must hold the files of one version, never an older file that was still "fresh".
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES.map(function (f) { return new Request(f, { cache: "reload" }); })); })
    .then(function () { return self.skipWaiting(); }));
});
/* Saved copies of earlier versions go (only this player's: the names "music-v<number>"). Kept, the oldest one answered first
   whenever the network was slow, so a weak connection could show a months-old player. Songs are not kept in these.
   Only lower numbers are removed: while a newer version is being saved, the one before it must not take its files away. */
var NUMBER = Number(CACHE.replace("music-v", ""));
function tidy() {
  return caches.keys().then(function (names) {
    return Promise.all(names.filter(function (n) { var m = /^music-v(\d+)$/.exec(n); return m && Number(m[1]) < NUMBER; }).map(function (n) { return caches.delete(n); }));
  }).catch(function () { /* next time */ });
}
self.addEventListener("activate", function (e) { e.waitUntil(tidy().then(function () { return self.clients.claim(); })); });
self.addEventListener("fetch", function (e) {
  var url = new URL(e.request.url);
  // Songs in Google Drive: the page asks for ./drive-stream?id=…&t=…; this adds the sign-in to the request and
  // passes byte ranges through, so a song streams and seeks without being downloaded first.
  if (url.origin === location.origin && /\/drive-stream$/.test(url.pathname)) {
    var headers = { Authorization: "Bearer " + (url.searchParams.get("t") || "") };
    var range = e.request.headers.get("Range");
    if (range) { headers.Range = range; }
    e.respondWith(fetch("https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(url.searchParams.get("id") || "") + "?alt=media",
                        { headers: headers }));
    return;
  }
  if (e.request.method !== "GET" || url.origin !== location.origin) { return; }
  if (e.request.mode === "navigate") { e.waitUntil(tidy()); }      // the version before this one may have saved a last file after it was replaced
  // Network first, but a slow or stuck connection (car hotspot, weak signal) must not leave the page white: after NET_WAIT_MS the
  // saved copy is used, and the fresh one is still saved for next time when it arrives.
  e.respondWith(new Promise(function (resolve) {
    var done = false;
    function give(r) { if (!done && r) { done = true; resolve(r); } }
    function saved() { return caches.open(CACHE).then(function (c) { return c.match(e.request, { ignoreSearch: true }); }); }
    var timer = setTimeout(function () { saved().then(give); }, NET_WAIT_MS);
    fetch(e.request).then(function (r) {
      if (r.ok) { var copy = r.clone(); caches.open(CACHE).then(function (c) { c.put(e.request, copy); }); }
      clearTimeout(timer); give(r);
    }, function () {
      clearTimeout(timer); saved().then(function (c) { give(c || Response.error()); });
    });
  }));
});
