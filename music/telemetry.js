// Usage notes a device keeps and sends to the PC (into the music folder in Google Drive, or to the PC directly), so the PC can
// show how the player is used on each device. Pure functions; the page wires them up. Only counts, names of songs played on
// this device, and error messages: no searches typed, no sign-ins.

/** Most error messages kept, most different counters kept, longest counter name. */
export const MAX_ERRORS = 30, MAX_COUNTERS = 300, MAX_NAME = 60;
/** Minutes between two sends while the page is open (it also sends when the page is hidden). */
export const SEND_MINUTES = 10;

export const fresh = () => ({ since: 0, counts: {}, errors: [], hours: Array(24).fill(0), days: {} });

/** One more of something (a tab, a swipe, a window opened, a feature used). */
export function count(t, name, n = 1) {
  const key = String(name).slice(0, MAX_NAME);
  if (!(key in t.counts) && Object.keys(t.counts).length >= MAX_COUNTERS) return t;
  t.counts[key] = (t.counts[key] || 0) + n;
  return t;
}

/** An error the page met; the same message again only raises its count. */
export function error(t, message, now = Date.now()) {
  const m = String(message || "error").slice(0, 300), hit = t.errors.find((e) => e.m === m);
  if (hit) { hit.n++; hit.last = now; } else t.errors = [...t.errors, { m, n: 1, first: now, last: now }].slice(-MAX_ERRORS);
  return t;
}

/** Seconds listened, by hour of the day and by date (local time). */
export function listened(t, seconds, now = Date.now()) {
  if (!(seconds > 0)) return t;
  const d = new Date(now), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  t.hours[d.getHours()] += Math.round(seconds);
  t.days[day] = (t.days[day] || 0) + Math.round(seconds);
  const keep = Object.keys(t.days).sort().slice(-60);                     // two months of days
  t.days = Object.fromEntries(keep.map((k) => [k, t.days[k]]));
  return t;
}

/** The report sent to the PC: who and what device, the usage notes, and the listening summary. */
export function report({ id, name, person, source, screen, look, ua }, t, summary, now = Date.now()) {
  return { id, name: name || "Device", person: person || "", source, screen, look, ua: String(ua || "").slice(0, 200), sent: now,
           since: t.since || now, counts: t.counts, errors: t.errors, hours: t.hours, days: t.days, listening: summary };
}

/** Is a device id safe as a file name? */
export const goodId = (id) => /^[a-z0-9]{8,32}$/.test(String(id || ""));
