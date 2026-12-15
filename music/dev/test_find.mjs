// Run: node web/player/dev/test_find.mjs   (same samples as the desktop collector's tests)
import assert from "node:assert/strict";
import { shazamShare, lookupUrl, mergeCharts, placeName, REGIONS, topPlayed, topPlayedUrl, catalogueUrl, topUrl, catalogueSongs, topSongs, stateLabel, isActive } from "../find.js";

const url = catalogueUrl(" kygo ", "artist", "NO", 500);
assert.ok(url.includes("term=kygo") && url.includes("attribute=artistTerm") && url.includes("country=no") && url.includes("limit=200"));
assert.ok(!catalogueUrl("x").includes("attribute"));
assert.equal(topUrl("N-O!", 10), "https://itunes.apple.com/no/rss/topsongs/limit=10/json");
assert.deepEqual(catalogueSongs({ results: [
  { wrapperType: "track", artistName: "Kygo", trackName: "Firestone", collectionName: "Cloud Nine", releaseDate: "2014-12-01T08:00:00Z",
    primaryGenreName: "Dance", artworkUrl100: "https://x/100x100bb.jpg", previewUrl: "https://p.m4a", trackTimeMillis: 271000, trackViewUrl: "https://music.apple.com/x", country: "NOR" },
  { wrapperType: "track", artistName: "KYGO", trackName: "Firestone (Official Video)" },
  { wrapperType: "collection", artistName: "Kygo", collectionName: "Album" }, { artistName: "", trackName: "No artist" }, "junk"] }),
  [{ artist: "Kygo", title: "Firestone", album: "Cloud Nine", year: "2014", genre: "Dance", art: "https://x/200x200bb.jpg", preview: "https://p.m4a", duration: 271, link: "https://music.apple.com/x", country: "NOR" }]);
assert.deepEqual(catalogueSongs(null), []);
assert.deepEqual(catalogueSongs({ results: "x" }), []);
assert.deepEqual(topSongs({ feed: { entry: [
  { "im:name": { label: "Song" }, "im:artist": { label: "Singer" }, id: { label: "https://music.apple.com/song" }, "im:image": [{ label: "s.png" }, { label: "big.png" }],
    "im:collection": { "im:name": { label: "Album" } }, category: { attributes: { label: "Pop" } }, "im:releaseDate": { label: "2026-11-01T00:00:00-07:00" },
    link: [{ attributes: { rel: "alternate", type: "text/html", href: "https://page" } }, { attributes: { rel: "enclosure", type: "audio/x-m4a", href: "https://prev.m4a" } }] },
  { "im:name": { label: "" } }, "junk"] } }),
  [{ artist: "Singer", title: "Song", album: "Album", year: "2026", genre: "Pop", art: "big.png", preview: "https://prev.m4a", duration: 0, link: "https://music.apple.com/song" }]);
assert.equal(topSongs({ feed: { entry: { "im:name": { label: "One" }, "im:artist": { label: "A" } } } })[0].title, "One");
assert.deepEqual(topSongs({}), []);
assert.equal(stateLabel({ state: "downloading", pct: 41.6 }), "Downloading 42 %");
assert.equal(stateLabel({ state: "failed", error: "HTTP 403" }), "Failed: HTTP 403");
assert.equal(stateLabel({ state: "waiting" }), "Waiting for your PC");
assert.ok(isActive({ state: "queued" }) && !isActive({ state: "done" }));
{
  const played = topPlayed({ feed: { results: [{ artistName: "Atif Aslam", name: "Song", releaseDate: "2025-05-01", url: "https://music.apple.com/pk/1",
    artworkUrl100: "https://a/100x100bb.jpg", genres: [{ name: "Pop" }] }, { name: "no artist" }] } });
  assert.deepEqual(played, [{ artist: "Atif Aslam", title: "Song", album: "", year: "2025", genre: "Pop", art: "https://a/200x200bb.jpg", preview: "", duration: 0, link: "https://music.apple.com/pk/1" }]);
  assert.ok(topPlayedUrl("PK", 60).endsWith("/pk/music/most-played/100/songs.json"));
}
{
  const merged = mergeCharts([[{ artist: "A", title: "One" }, { artist: "B", title: "Two" }], [{ artist: "b", title: "two" }, { artist: "C", title: "Three" }]]);
  assert.deepEqual(merged.map((s) => [s.title, s.charts]), [["Two", 2], ["One", 1], ["Three", 1]]);
  assert.equal(placeName("r:nordic"), "Nordics"); assert.equal(placeName("pk"), "Pakistan"); assert.equal(placeName("zz"), "ZZ");
  assert.ok(REGIONS["r:southasia"].countries.includes("pk"));
}
{
  const { embedUrl } = await import("../find.js");
  assert.equal(embedUrl("https://www.youtube.com/watch?v=abc12345&list=x"), "https://www.youtube-nocookie.com/embed/abc12345?autoplay=1&playsinline=1");
  assert.ok(embedUrl("https://soundcloud.com/kashi/sham?in=a").startsWith("https://w.soundcloud.com/player/?url=https%3A%2F%2Fsoundcloud.com%2Fkashi%2Fsham&auto_play=true"));
  assert.equal(embedUrl("https://music.apple.com/x"), ""); assert.equal(embedUrl(""), "");
}
console.log("find: all checks passed");

// A song shared from Shazam: the shared words name it; a /song/ link alone still gives the catalogue id and its title words.
assert.deepEqual(shazamShare("I used Shazam to discover Stand By Me by Ben E. King. https://www.shazam.com/song/1440841224/stand-by-me"),
  { artist: "Ben E. King", title: "Stand By Me", appleId: "1440841224", url: "https://www.shazam.com/song/1440841224/stand-by-me" });
assert.deepEqual(shazamShare("https://www.shazam.com/song/1033456598/firestone-feat-conrad-sewell."),
  { artist: "", title: "firestone feat conrad sewell", appleId: "1033456598", url: "https://www.shazam.com/song/1033456598/firestone-feat-conrad-sewell" });
assert.equal(shazamShare("https://www.shazam.com/track/300974231").appleId, "");
assert.equal(shazamShare("https://youtu.be/abc"), null);
assert.equal(lookupUrl("12a3"), "https://itunes.apple.com/lookup?id=123&entity=song");
console.log("find: shazam share checks passed");
