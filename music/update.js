// Versions, release notes and the note a page leaves for itself before it reloads. Pure: no page, no storage, no network.
// app.js does the fetching, the storing and the drawing; dev/test_update.mjs checks this file with Node.

/** How often an open page asks whether a newer version is out, and the shortest time between two asks. */
export const CHECK_EVERY_MS = 15 * 60 * 1000, CHECK_GAP_MS = 60 * 1000, FIRST_CHECK_MS = 20 * 1000;
/** A page that reloads goes on playing only when the note it left is this fresh: a plain reload, and an update (which fetches files first). */
export const RELOAD_FRESH_MS = 60 * 1000, UPDATE_FRESH_MS = 5 * 60 * 1000;
/** Where the note is kept (sessionStorage: this tab only, gone when the tab closes) and the last version this device has seen. */
export const RESUME_KEY = "tape:resume", SEEN_KEY = "tape:seenVersion", LATER_KEY = "tape:updateLater", TRIED_KEY = "tape:updateTried";
/** Releases shown before "Show earlier versions". */
export const HISTORY_FIRST = 12;

/** "2.31.0+b2" → [2, 31, 0]; anything unreadable → null. */
export function parseVersion(v) {
  const m = /^\s*v?(\d+)\.(\d+)\.(\d+)/.exec(String(v ?? ""));
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
/** -1, 0 or 1; an unreadable version counts as older than any readable one, two unreadable ones as equal. */
export function compareVersions(a, b) {
  const x = parseVersion(a), y = parseVersion(b);
  if (!x || !y) return x ? 1 : y ? -1 : 0;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
}
export const isNewer = (a, b) => compareVersions(a, b) > 0;

/** The release list of a notes file as the page can trust it: readable versions, text only, newest first. */
export function cleanNotes(data) {
  const list = Array.isArray(data?.releases) ? data.releases : [];
  const releases = list.filter((r) => r && parseVersion(r.version)).map((r) => ({
    version: parseVersion(r.version).join("."), date: /^\d{4}-\d{2}-\d{2}$/.test(r.date || "") ? r.date : "",
    lead: typeof r.lead === "string" ? r.lead : "", notes: (Array.isArray(r.notes) ? r.notes : []).filter((n) => typeof n === "string" && n) }));
  releases.sort((a, b) => compareVersions(b.version, a.version));
  const version = parseVersion(data?.version) ? parseVersion(data.version).join(".") : releases[0]?.version || "";
  const files = (Array.isArray(data?.files) ? data.files : []).filter((f) => typeof f === "string" && /^[\w.-]+$/.test(f) && !f.startsWith("."));
  return { version, date: /^\d{4}-\d{2}-\d{2}$/.test(data?.date || "") ? data.date : releases[0]?.date || "", files, releases };
}
/** Releases newer than `after` and not newer than `upTo` (left out: no upper end), newest first. */
export function releasesBetween(releases, after, upTo) {
  return (releases || []).filter((r) => isNewer(r.version, after) && (!upTo || !isNewer(r.version, upTo)));
}
/** The version just before `version` in the list, or "" when it is the oldest. */
export function versionBefore(releases, version) {
  return (releases || []).find((r) => isNewer(version, r.version))?.version || "";
}

/**
 * What a device is told when it opens: nothing on its first run or when nothing changed, else the versions it has not seen.
 * `seen` is the version it showed last (""/null: never noted); `used` says it has been used before this version kept notes,
 * so its first noted run still names what the running version brought.
 */
export function sinceLastRun(seen, running, releases, used = false) {
  const from = parseVersion(seen) ? seen : used ? versionBefore(releases, running) : "";
  if (!from || !isNewer(running, from)) return { from: "", news: [] };
  return { from: parseVersion(from).join("."), news: releasesBetween(releases, from, running) };
}

/** The label a release carries in the history. */
export function releaseTag(version, { running, seenBefore = "", ready = "" } = {}) {
  if (compareVersions(version, running) === 0) return "This version";
  if (isNewer(version, running)) return ready && !isNewer(version, ready) ? "Ready to load" : "";
  return seenBefore && isNewer(version, seenBefore) ? "New since your last visit" : "";
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "2026-12-30" → "30 December 2026"; anything else comes back as it is. */
export function prettyDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  return m && MONTHS[Number(m[2]) - 1] ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : String(iso || "");
}

/** The note a page leaves before it reloads: what was playing, where, and what the screen showed. */
export function makeSnapshot({ now, version, update = false, id, position, playing, order, played, upNext, panel, lyrics, scroll }) {
  return { v: 1, at: now, from: version, update: !!update, id: id || "", position: Math.max(0, Number(position) || 0), playing: !!playing && !!id,
           order: (order || []).slice(0, 5000), played: (played || []).slice(0, 5000), upNext: (upNext || []).slice(0, 500),
           panel: !!panel, lyrics: !!lyrics, scroll: Math.max(0, Number(scroll) || 0) };
}
/**
 * The note as the new page may use it, or null. A plain note counts only after a real reload of the same tab and for a minute:
 * a copied tab, a tab the browser brought back, or a page opened later must not start to play by itself.
 * A note left for an update counts for five minutes, whichever way the page came back (a sign-in may lie in between).
 */
export function readSnapshot(raw, { now, navigation = "" } = {}) {
  let s = raw;
  if (typeof raw === "string") { try { s = JSON.parse(raw); } catch (e) { return null; } }
  if (!s || typeof s !== "object" || s.v !== 1 || typeof s.at !== "number" || !(now >= s.at)) return null;
  const age = now - s.at;
  if (s.update ? age > UPDATE_FRESH_MS : age > RELOAD_FRESH_MS || navigation !== "reload") return null;
  const ids = (a) => (Array.isArray(a) ? a.filter((x) => typeof x === "string") : []);
  return { ...makeSnapshot({ ...s, now: s.at, version: s.from, order: ids(s.order), played: ids(s.played), upNext: ids(s.upNext),
                             id: typeof s.id === "string" ? s.id : "" }), from: String(s.from || "") };
}

/** After "Refresh" the page should run `wanted`. Still older means the new files have not arrived (a cache in between): say so, once. */
export function updateArrived(running, wanted) { return !parseVersion(wanted) || !isNewer(wanted, running); }
