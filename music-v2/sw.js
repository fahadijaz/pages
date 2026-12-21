/* TAPE moved to ../music/. This worker replaces the one this address used to have: it removes that offline copy and
   itself, so the page here (a forward to ../music/) always comes from the network. */
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (names) {
    return Promise.all(names.filter(function (n) { return /^hum-v\d+$/.test(n); }).map(function (n) { return caches.delete(n); }));
  }).then(function () { return self.registration.unregister(); }));
});
