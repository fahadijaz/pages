/* Keeps the player usable without internet. Network first, so a new version always wins; the saved copy is the fallback. */
var CACHE = "music-v32";
var FILES = ["./", "app.css", "app.js", "db.js", "tags.js", "library.js", "language.js", "find.js", "lyrics.js", "youtube.js", "wave.js", "playback.js", "motion.js", "select.js", "people.js", "drive.js", "qr.js", "manifest.webmanifest", "icon-192.png", "icon-512.png"];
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
  e.respondWith(fetch(e.request).then(function (r) {
    var copy = r.clone(); caches.open(CACHE).then(function (c) { c.put(e.request, copy); }); return r;
  }).catch(function () { return caches.match(e.request, { ignoreSearch: true }); }));
});
