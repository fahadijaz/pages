/* The calmer look (TAPE). Same worker as ../music/sw.js, with this folder's files and the shared player code from ../music/.
   Keeps the player usable without internet. Network first, so a new version always wins; the saved copy is the fallback. */
var CACHE = "hum-v5";
/* How long to wait for the network before the saved copy is shown. */
var NET_WAIT_MS = 3000;
var FILES = ["./", "v2.css", "v2.js", "icon.svg", "manifest.webmanifest", "icon-192.png", "icon-512.png", "../music/app.css", "../music/app.js", "../music/db.js", "../music/tags.js", "../music/library.js", "../music/language.js", "../music/find.js", "../music/lyrics.js", "../music/voice.js", "../music/handoff.js", "../music/youtube.js", "../music/wave.js", "../music/playback.js", "../music/motion.js", "../music/select.js", "../music/people.js", "../music/telemetry.js", "../music/drive.js", "../music/qr.js"];
self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });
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
  // Network first, but a slow or stuck connection (car hotspot, weak signal) must not leave the page white: after NET_WAIT_MS the
  // saved copy is used, and the fresh one is still saved for next time when it arrives.
  e.respondWith(new Promise(function (resolve) {
    var done = false;
    function give(r) { if (!done && r) { done = true; resolve(r); } }
    function saved() { return caches.match(e.request, { ignoreSearch: true }); }
    var timer = setTimeout(function () { saved().then(give); }, NET_WAIT_MS);
    fetch(e.request).then(function (r) {
      if (r.ok) { var copy = r.clone(); caches.open(CACHE).then(function (c) { c.put(e.request, copy); }); }
      clearTimeout(timer); give(r);
    }, function () {
      clearTimeout(timer); saved().then(function (c) { give(c || Response.error()); });
    });
  }));
});
