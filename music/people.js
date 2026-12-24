// Who is listening: profiles for a household. Pure functions; the page wires them up.
// Not security: anyone who can open the library can read all of it. The PC writes the files; devices send changes.

/** Choices per setting, as the PC stores them; the first is the default. */
export const POLICY = { favourites: ["both", "shared", "private"], playlists: ["both", "shared", "private"], habits: ["private", "shared"], allowNewProfiles: [true, false] };
export const DEFAULT_POLICY = Object.fromEntries(Object.entries(POLICY).map(([k, v]) => [k, v[0]]));
/** Who may see and change a playlist that has an owner. */
export const SHARES = { all: "Everyone can play it, only I change it", edit: "Everyone can play and change it", private: "Only me" };
/** The favourites filter: whose hearts count. */
export const FAV_FILTERS = { mine: "My favourites", all: "Everyone's favourites", both: "Mine and everyone's" };

/** A new profile id (lowercase letters and digits, as the PC accepts). */
export function newProfileId(random = Math.random) {
  let s = ""; while (s.length < 10) s += Math.floor(random() * 36).toString(36);
  return s;
}

/** The initial shown on the settings button. */
export const initialOf = (name) => ([...String(name || "").trim()][0] || "?").toUpperCase();

/** Whether a device with this profile keeps its own hearts. */
export const ownHearts = (policy, me) => !!me && (policy || DEFAULT_POLICY).favourites !== "shared";
/** Whether the shared ("everyone") heart is offered. */
export const sharedHearts = (policy, me) => !me || (policy || DEFAULT_POLICY).favourites !== "private";

/** Is a song a favourite under a filter? `mine` is the set of files I marked; `song.fav` is the shared heart. */
export function isFav(song, mine, filter = "mine") {
  const m = !!(mine && mine.has(song.file)), all = !!song.fav;
  return filter === "all" ? all : filter === "both" ? m || all : m;
}

/** The filter that follows when the favourites button is pressed: off → mine → everyone's → both → off. */
export function nextFavFilter(now, policy, me) {
  if (!ownHearts(policy, me)) return now ? "" : "all";
  if (!sharedHearts(policy, me)) return now ? "" : "mine";
  return { "": "mine", mine: "all", all: "both", both: "" }[now || ""];
}

/** Can this profile see a playlist? Playlists without owner are everyone's. */
export const canSee = (pl, me, admin = false) => admin || !pl.owner || pl.share !== "private" || pl.owner === me;
/** Can this profile change a playlist (add, take out, rename, delete)? */
export const canEdit = (pl, me, admin = false) => admin || !pl.owner || pl.owner === me || pl.share === "edit";
/** How a new playlist starts under the policy. */
export const newShare = (policy) => ((policy || DEFAULT_POLICY).playlists === "private" ? "private" : "all");
/** Which shares the policy allows to choose. */
export function sharesAllowed(policy) {
  const p = (policy || DEFAULT_POLICY).playlists;
  return p === "shared" ? ["all", "edit"] : p === "private" ? ["private"] : ["all", "edit", "private"];
}

/**
 * Who this device is, after asking the PC (or Google Drive) who exists.
 *
 * `kept` is the person saved on the device, `got` the answer ({profiles: [...]}; null or without a list when it could
 * not be read: signed out, offline, PC not running), `pending` what the device sent and the PC has not taken in yet.
 * The device's person is given up (`forget`) only when a list was really read and that person is not on it. An answer
 * that could not be read never forgets anyone. `noFile` in the answer means nobody has been written down yet, which is
 * not the same as "removed".
 */
export function whoAmI(kept, got, pending) {
  if (!kept || !kept.id) return { me: null, forget: false };
  const read = !!got && Array.isArray(got.profiles);
  if (!read || got.noFile) return { me: kept, forget: false };
  const found = got.profiles.find((p) => p.id === kept.id);
  if (found) return { me: found, forget: false };
  if (pending && pending.newProfile === kept.id) return { me: kept, forget: false };
  return { me: null, forget: true };
}

/** What to keep with a change of mine until the PC has it; a person the PC does not know yet stays marked as new. */
export function pendingMine(was, profile, data, at) {
  return { profile, data, at, ...(was && was.newProfile === profile ? { newProfile: profile } : {}) };
}

/**
 * My data as the device should use it: what the PC wrote, unless this device changed something the PC has not
 * taken in yet (through Google Drive that takes a minute). `pending` is {data, at} kept on the device.
 */
export function mergeMine(fromPc, pending) {
  const pc = fromPc || { fav: [], hidden: [], updated: "" };
  if (!pending || !pending.data) return pc;
  const pcTime = Date.parse(pc.updated || "") || 0;
  return pending.at > pcTime ? pending.data : pc;
}

/** Turn one of my changes into my data at once (the PC does the same when it gets the change). */
export function applyMine(mine, change) {
  const out = { fav: [...(mine?.fav || [])], hidden: [...(mine?.hidden || [])], updated: mine?.updated || "" };
  for (const [key, field] of [["fav", "fav"], ["hide", "hidden"]]) {
    const c = change[key]; if (!c || !c.file) continue;
    out[field] = out[field].filter((f) => f !== c.file); if (c.on) out[field].push(c.file);
  }
  if (change.mark && change.mark.file && !out.hidden.includes(change.mark.file)) out.hidden.push(change.mark.file);
  return out;
}
