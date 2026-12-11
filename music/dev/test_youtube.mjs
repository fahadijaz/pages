import assert from "node:assert/strict";
import { looksLikeApiKey, searchUrl, videosUrl, isoSeconds, splitTitle, parseItems, parseVideos, toSongs, addUsage, usageSummary, quotaDay, DAILY_QUOTA } from "../youtube.js";

assert.ok(looksLikeApiKey("AIza" + "x".repeat(35)) && !looksLikeApiKey("GOCSPX-abc") && !looksLikeApiKey(""));
assert.ok(searchUrl("K", "tere bin", { max: 80 }).includes("maxResults=50") && searchUrl("K", "a").includes("videoCategoryId=10"));
assert.ok(!searchUrl("K", "Top Punjabi Songs", { type: "playlist" }).includes("videoCategoryId"));
assert.ok(videosUrl("K", ["a", "b"]).includes("id=a%2Cb"));
assert.equal(isoSeconds("PT1H2M3S"), 3723); assert.equal(isoSeconds("PT45S"), 45); assert.equal(isoSeconds(""), 0);
assert.deepEqual(splitTitle("AURORA - Runaway (Official Video) [4K]", "AuroraVEVO"), { artist: "AURORA", title: "Runaway" });
assert.deepEqual(splitTitle("Murder Song (5, 4, 3, 2, 1)", "AURORA - Topic"), { artist: "AURORA", title: "Murder Song (5, 4, 3, 2, 1)" });
const items = parseItems({ items: [{ id: { videoId: "v1" }, snippet: { title: "Kygo - Firestone &amp; more", channelTitle: "KygoVEVO", publishedAt: "2014-12-01T00:00:00Z", thumbnails: { medium: { url: "t.jpg" } } } },
  { id: { playlistId: "PL1" }, snippet: { title: "Top Punjabi Songs", channelTitle: "x" } }, { snippet: { title: "Private video", resourceId: { videoId: "v9" } } }] });
assert.equal(items.length, 2); assert.equal(items[1].playlist, true);
const songs = toSongs(items, parseVideos({ items: [{ id: "v1", statistics: { viewCount: "12" }, contentDetails: { duration: "PT4M31S" } }] }));
assert.deepEqual(songs, [{ artist: "Kygo", title: "Firestone & more", url: "https://www.youtube.com/watch?v=v1", link: "https://www.youtube.com/watch?v=v1", duration: 271, views: 12,
  art: "t.jpg", year: "2014", channel: "KygoVEVO", official: true, album: "", preview: "" }]);
let log = addUsage({}, 101, "2026-12-10"); log = addUsage(log, 101, "2026-12-11"); log = addUsage(log, 2, "2026-12-11"); log = addUsage(log, 100, "2026-11-01");
const sum = usageSummary(log, "2026-12-11");
assert.deepEqual([sum.today, sum.left, sum.week, sum.month, sum.searchesLeft], [103, DAILY_QUOTA - 103, 204, 204, 97]);
assert.equal(log["2026-12-11"].calls, 2);
let big = {}; for (let i = 0; i < 100; i++) big = addUsage(big, 1, `2026-${String(1 + Math.floor(i / 28)).padStart(2, "0")}-${String(1 + (i % 28)).padStart(2, "0")}`);
assert.equal(Object.keys(big).length, 90);
assert.equal(quotaDay(new Date("2026-12-11T05:00:00Z")), "2026-12-10");       // still the 10th in California
console.log("youtube: all checks passed");
