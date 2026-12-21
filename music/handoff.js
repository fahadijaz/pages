// One song, several screens: each device notes what it is playing in the shared music folder, and another device
// can carry on from there. This file is the plain part (what a note holds, which note to offer, the words for it);
// app.js writes and reads the notes. Tested in dev/test_handoff.mjs.

export const NOW_DIR = "now";                  // inside the player's folder: one small file per device
export const NOTE_EVERY_MS = 30000;            // while playing, the note is renewed this often
export const LOOK_EVERY_MS = 60000;            // how often an open page looks for other devices' notes
export const STALE_MS = 6 * 3600000;           // older notes are not offered
export const MIN_LEFT_S = 15;                  // a song this close to its end is not worth carrying over
const NEXT_MAX = 30;

/** The note a device leaves: who, which song (id and "artist|title" key), where in it, playing or paused, what follows. */
export function nowNote(device, song, key, position, playing, nextKeys = [], at = Date.now()) {
  return { v: 1, device: { id: device.id, name: device.name || "" }, id: song.id, key, title: song.title || "", artist: song.artist || "",
           duration: Math.round(song.duration || 0), position: Math.max(0, Math.round(position || 0)), playing: !!playing, at,
           next: nextKeys.slice(0, NEXT_MAX) };
}

/** Where that device is in the song by now: a playing song has moved on since the note was written. */
export function positionNow(note, now = Date.now()) {
  const moved = note.playing ? Math.max(0, (now - note.at) / 1000) : 0;
  return Math.round(note.position + moved);
}

const valid = (n) => !!(n && n.v === 1 && n.device && n.device.id && n.key && typeof n.at === "number");

/**
 * The note worth offering here, or null: the newest one from another device, not stale, not dismissed,
 * and with enough of the song left (a playing song that has ended by now is over).
 */
export function noteToOffer(notes, myId, now = Date.now(), dismissedAt = 0) {
  const fit = notes.filter((n) => valid(n) && n.device.id !== myId && now - n.at <= STALE_MS && n.at > dismissedAt
    && (!n.duration || positionNow(n, now) < n.duration - MIN_LEFT_S));
  return fit.sort((a, b) => b.at - a.at)[0] || null;
}

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
/** "12 min ago", "2 h ago", or "" when it is fresh. */
export function ago(ms) {
  const min = Math.round(ms / 60000);
  return min < 2 ? "" : min < 90 ? `${min} min ago` : `${Math.round(min / 60)} h ago`;
}
/** The line shown with the offer: "Car is playing So High · Sidhu Moose Wala", or "Phone stopped at 1:24 in So High, 12 min ago". */
export function offerText(note, now = Date.now()) {
  const who = note.device.name || "Another device", song = note.title + (note.artist ? " · " + note.artist : "");
  if (note.playing && now - note.at <= 2 * NOTE_EVERY_MS + 15000) return `${who} is playing ${song}`;
  const when = ago(now - note.at);
  return `${who} stopped at ${clock(positionNow({ ...note, playing: false }))} in ${song}${when ? ", " + when : ""}`;
}
/** Where to start here: a little before where the other device is (the walk to the car takes a moment); a note that stopped renewing counts as paused. */
export function startAt(note, now = Date.now()) {
  const live = note.playing && now - note.at <= 2 * NOTE_EVERY_MS + 15000;
  const at = live ? positionNow(note, now) : note.position;
  return Math.max(0, Math.min(at, (note.duration || at + 1) - 1) - 2);
}
