// Best-effort language detection for artist and title. No network.
// Same rules and word lists as the desktop collector, so both name a song's language the same way.
//
// Evidence, strongest first:
//   1. a language given with the song (set by hand, or stored with it)
//   2. the script of the title or artist (Urdu-only letters before the general Arabic range)
//   3. a short list of well-known artists
//   4. distinctive title words for languages usually written in Latin letters
//   5. the artist profile: the languages of the artist's other songs, most songs first
// Romanised Hindi and Urdu cannot be told apart from words alone, so the word lists say "Hindi/Urdu".

const ARTIST_MAP = {
  "diljit dosanjh": "Punjabi",
  "ap dhillon": "Punjabi",
  "sidhu moose wala": "Punjabi",
  "karan aujla": "Punjabi",
  "shubh": "Punjabi",
  "arijit singh": "Hindi",
  "neha kakkar": "Hindi",
  "shreya ghoshal": "Hindi",
  "sonu nigam": "Hindi",
  "pritam": "Hindi",
  "atif aslam": "Urdu",
  "ar rahman": "Tamil",
  "rahman": "Tamil",
  "illayaraja": "Tamil",
  "ilaiyaraaja": "Tamil"
};

const SCRIPT_RANGES = [
  [0x0900, 0x097F, "Hindi"],
  [0x0980, 0x09FF, "Bengali"],
  [0x0A00, 0x0A7F, "Punjabi"],
  [0x0A80, 0x0AFF, "Gujarati"],
  [0x0B80, 0x0BFF, "Tamil"],
  [0x0C00, 0x0C7F, "Telugu"],
  [0x0C80, 0x0CFF, "Kannada"],
  [0x0D00, 0x0D7F, "Malayalam"],
  [0x0600, 0x06FF, "Arabic"],
  [0xAC00, 0xD7AF, "Korean"],
  [0x3040, 0x30FF, "Japanese"],
  [0x4E00, 0x9FFF, "Chinese"],
];

const URDU_LETTERS = new Set(["ٹ", "پ", "چ", "ڈ", "ڑ", "ژ", "ک", "گ", "ں", "ھ", "ے"]);

// Weight 2 = rarely seen elsewhere, weight 1 = common in the language but shared with others.
const LEXICON = {
  "Punjabi": {
    2: ["akhiyan", "ankhiyan", "balle", "bhangra", "billo", "bolian", "boliyan", "chann", "dhol", "dholna", "gabru", 
       "gal", "gallan", "ishqa", "jatt", "jatti", "jind", "jindey", "jutti", "kaali", "karni", "kithay", "kithe", 
       "koka", "kokka", "kudi", "kudiyan", "laachi", "lakk", "laung", "maahi", "mainu", "menu", "mitran", "munda", 
       "mundeya", "mutiyaar", "naal", "nakhre", "pind", "rabba", "sajna", "sardar", "shona", "sohneya", "sohniye", 
       "tainu", "tenu", "yaaran"],
    1: ["da", "de", "di", "ghar", "mahi", "mere", "ni", "nu", "rang", "tere", "ve", "yaar"],
  },
  "Hindi/Urdu": {
    2: ["aaja", "aankhein", "aapko", "aashiqui", "afreen", "ajnabi", "baarish", "bhari", "chal", "chehra", "chehre", 
       "deewana", "dil", "dilbar", "diwana", "dua", "ghar", "hai", "hain", "humsafar", "ishq", "jaana", "jaanam", 
       "jaanan", "judaai", "kabhi", "kahin", "kaise", "khuda", "kya", "kyun", "mehboob", "mera", "meri", "mohabbat", 
       "mujhe", "mujhko", "nahi", "nahin", "pehli", "pyaar", "pyar", "qismat", "raat", "raatein", "raaten", "saath", 
       "sajde", "samjha", "sanam", "tadap", "tanha", "taron", "tera", "teri", "tujhe", "tujhko", "tum", "yaadein", 
       "zindagi"],
    1: ["ho", "jaan", "ka", "ke", "ki", "ko", "main", "rang", "se", "tu", "wo", "woh", "ye"],
  },
  "Spanish": {
    2: ["amor", "baila", "bailando", "beso", "besos", "bonita", "cielo", "conmigo", "contigo", "corazon", "corazón", 
       "cuando", "despacito", "donde", "dónde", "fuego", "gasolina", "loca", "loco", "mami", "mujer", "nadie", 
       "noche", "papi", "perreo", "porque", "quiero", "reggaeton", "siempre", "solo", "vida"],
    1: ["con", "el", "la", "las", "los", "mas", "mi", "más", "para", "por", "que", "sin", "te", "tú", "una", "yo"],
  },
  "Norwegian": {
    2: ["aldri", "alltid", "badeland", "deg", "fjell", "gutt", "går", "hjem", "hjerte", "hvem", "hvor", "ikke", 
       "ingen", "jeg", "jente", "kanskje", "kjærlighet", "meg", "natt", "skal", "sommer", "venner", "vinter"],
    1: ["alt", "du", "en", "er", "et", "og", "på", "som", "til", "vil"],
  },
  "English": {
    2: ["baby", "can't", "dance", "dancing", "don't", "dream", "dreams", "feel", "forever", "girl", "gonna", "heart", 
       "i'm", "love", "never", "night", "something", "the", "tonight", "wanna", "without", "yeah", "you're"],
    1: ["a", "all", "and", "are", "be", "in", "is", "it", "just", "like", "me", "my", "of", "on", "this", "to", "we", 
       "with", "you", "your"],
  },
};
for (const groups of Object.values(LEXICON)) for (const w of Object.keys(groups)) groups[w] = new Set(groups[w]);

// Letters that point to a language when they appear in a Latin title.
const LETTER_HINTS = {"æ": "Norwegian", "ø": "Norwegian", "å": "Norwegian", "ñ": "Spanish", "¿": "Spanish", "¡": "Spanish"};

export const MIN_SCORE = 2;   // lowest word score for a confident guess
export const MIN_LEAD = 1;    // and its lead over the runner-up

const NOISE_RE = /\((?:feat|ft|with|prod)[^)]*\)|\[[^\]]*\]|\((?:official|lyric|audio|video|remix|live|karaoke|mixed|slowed|reverb|acoustic|version)[^)]*\)/gi;
const WORD_RE = /\p{L}+(?:'\p{L}+)?/gu;
const SPLIT_ARTISTS_RE = /\s*(?:,|&|\bfeat\.?|\bft\.?|\bx\b|\band\b|\bvs\.?)\s*/i;

/** Language implied by the script of text, or "". */
export function scriptLanguage(text) {
  if (!text) return "";
  for (const ch of text) if (URDU_LETTERS.has(ch)) return "Urdu";
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    for (const [lo, hi, name] of SCRIPT_RANGES) if (cp >= lo && cp <= hi) return name;
  }
  return "";
}

/** Word-list scores for text: Map of language -> points, in word-list order. */
export function wordScores(text) {
  const clean = (text || "").replace(NOISE_RE, " ").toLowerCase();
  const scores = new Map();
  const add = (lang, n) => scores.set(lang, (scores.get(lang) || 0) + n);
  for (const word of clean.match(WORD_RE) || []) {
    for (const [lang, groups] of Object.entries(LEXICON)) {
      for (const [weight, words] of Object.entries(groups)) if (words.has(word)) add(lang, Number(weight));
    }
  }
  for (const [ch, lang] of Object.entries(LETTER_HINTS)) if (clean.includes(ch)) add(lang, 2);
  return scores;
}

/** The confident word-list language for text, or "" when the evidence is weak or tied. */
export function guessFromWords(text) {
  const ranked = [...wordScores(text)].sort((a, b) => b[1] - a[1]);
  if (!ranked.length || ranked[0][1] < MIN_SCORE) return "";
  if (ranked.length > 1 && ranked[0][1] - ranked[1][1] < MIN_LEAD) return "";
  return ranked[0][0];
}

/** Split "A & B feat. C" into ["a", "b", "c"]. */
export function splitArtists(artist) {
  return (artist || "").split(SPLIT_ARTISTS_RE).map((p) => (p || "").trim().toLowerCase()).filter(Boolean);
}

/**
 * Language from the song itself.
 * @returns {[string, string]} [language, source]; source is "given", "script", "artist map" or "words"; ["", ""] when unknown.
 */
export function directEvidence(artist, title, given = "") {
  const g = (given || "").trim();
  if (g && g.toUpperCase() !== "N/A") return [g, "given"];
  const s = scriptLanguage(title) || scriptLanguage(artist);
  if (s) return [s, "script"];
  for (const name of splitArtists(artist)) if (ARTIST_MAP[name]) return [ARTIST_MAP[name], "artist map"];
  const w = guessFromWords(title);
  return w ? [w, "words"] : ["", ""];
}

/**
 * Count known languages per artist.
 * @param {Iterable<{artist:string, title:string, given?:string}>} songs
 * @returns {Map<string, Map<string, number>>} artist (lower case) -> language -> songs
 */
export function buildProfile(songs) {
  const profile = new Map();
  for (const s of songs) {
    const [lang] = directEvidence(s.artist, s.title, s.given);
    if (!lang) continue;
    for (const name of splitArtists(s.artist)) {
      if (!profile.has(name)) profile.set(name, new Map());
      const m = profile.get(name);
      m.set(lang, (m.get(lang) || 0) + 1);
    }
  }
  return profile;
}

/** The artist's languages, most songs first. */
export function artistLanguages(artist, profile, limit = 2) {
  const total = new Map();
  for (const name of splitArtists(artist)) {
    for (const [lang, n] of (profile && profile.get(name)) || []) total.set(lang, (total.get(lang) || 0) + n);
  }
  return [...total].sort((a, b) => b[1] - a[1]).slice(0, limit).map((p) => p[0]);
}

/**
 * Languages for one song, best first.
 * @returns {{languages: string[], source: string}} Empty list when unknown; source "artist profile" when it comes from the artist's other songs.
 */
export function classify(artist, title, given = "", profile = null) {
  const [lang, source] = directEvidence(artist, title, given);
  if (lang) return { languages: [lang], source };
  const languages = artistLanguages(artist, profile);
  return languages.length ? { languages, source: "artist profile" } : { languages: [], source: "" };
}

/** Language chip colours: CSS variables, so day and night themes each use shades that read well on their background. */
export const CHIP_COLORS = Array.from({ length: 10 }, (_, i) => `var(--lang${i})`);
/** A stable colour for a language name. */
export function colorFor(name) {
  let h = 0;
  for (const ch of name || "") h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return CHIP_COLORS[h % CHIP_COLORS.length];
}
