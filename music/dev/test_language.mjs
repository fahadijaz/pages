// Run: node web/player/dev/test_language.mjs   (same cases as the desktop collector's language tests)
import assert from "node:assert/strict";
import { classify, scriptLanguage, guessFromWords, buildProfile, splitArtists, colorFor } from "../language.js";

const SONGS = [
  ["Abrar Ul Haq", "Billo De Ghar"], ["Abrar Ul Haq", "Teri Gal Karni"], ["Abrar Ul Haq", "Ferrari"],
  ["Aamir Saleem", "Woh Taron Bhari Raaten"], ["DJ MøMø", "Alt går an på badeland (Karaoke)"],
  ["The Chainsmokers & Coldplay", "Something Just Like This"], ["Mishari Rashid Alafasy", "ايا من يدعي الفهم"],
  ["Diljit Dosanjh", "Born to Shine"], ["Some Band", "Anything", "Turkish"],
].map(([artist, title, given]) => ({ artist, title, given }));

assert.deepEqual(classify("Diljit Dosanjh", "Born to Shine", "Hindi"), { languages: ["Hindi"], source: "given" });
assert.deepEqual(classify("X", "Y", "N/A"), { languages: [], source: "" });
assert.deepEqual(classify("x", "ايا من يدعي الفهم").languages, ["Arabic"]);
assert.equal(scriptLanguage("دل کی بات"), "Urdu");
assert.equal(scriptLanguage("hello"), "");
assert.deepEqual(classify("Diljit Dosanjh & Sia", "Hass Hass"), { languages: ["Punjabi"], source: "artist map" });
assert.deepEqual(classify("Abrar Ul Haq", "Billo De Ghar").languages, ["Punjabi"]);
assert.deepEqual(classify("Aamir Saleem", "Woh Taron Bhari Raaten").languages, ["Hindi/Urdu"]);
assert.deepEqual(classify("DJ MøMø", "Alt går an på badeland (Karaoke)").languages, ["Norwegian"]);
assert.deepEqual(classify("A", "Something Just Like This").languages, ["English"]);
assert.equal(guessFromWords("Ferrari"), "");
assert.equal(guessFromWords("Yalla"), "");
const profile = buildProfile(SONGS);
assert.equal(profile.get("abrar ul haq").get("Punjabi"), 2);
assert.deepEqual(classify("Abrar Ul Haq", "Ferrari", "", profile), { languages: ["Punjabi"], source: "artist profile" });
assert.deepEqual(classify("Nobody", "Ferrari", "", profile), { languages: [], source: "" });
assert.deepEqual(splitArtists("A & B feat. C"), ["a", "b", "c"]);
assert.equal(colorFor("Punjabi"), colorFor("Punjabi"));
console.log("language: all checks passed");
