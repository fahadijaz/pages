// Google Drive as the music library: sign-in, listing the music folder, streaming, small files.
// Sign-in uses Google's redirect ("implicit") flow, with no pop-up and no extra script, so it also works
// in browsers that block new windows. The user creates their own sign-in ID (OAuth client); see the
// setup steps in the page. Pure helpers come first and are tested with Node (dev/test_drive.mjs).

export const SCOPE = "https://www.googleapis.com/auth/drive";
export const FOLDER_TYPE = "application/vnd.google-apps.folder";
export const PLAYER_DIR = "_player";             // the PC keeps the library index, playlists and requests here
export const AUDIO_EXT = /\.(mp3|m4a|aac|flac|ogg|oga|opus|wav)$/i;
const AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";
const PAGE = 1000;
const EARLY_RENEW_MS = 120000;                 // treat a token as expired this long before it really is

// ---------------------------------------------------------------- pure helpers
/** The address Google sends the user back to: this page without query or fragment. */
export const pageAddress = (loc) => loc.origin + loc.pathname;

/**
 * The player's new address, when this copy of it has moved: the site's own config.json names it ("movedTo").
 * "" when there is none, when it is not a secure web address, or when this page already is that address.
 * The link carries the Google set-up (as a setup link does), so the device only has to sign in there.
 */
export function movedLink(movedTo, loc, cloud = {}) {
  let to;
  try { to = new URL(String(movedTo || "")); } catch (e) { return ""; }
  if (to.protocol !== "https:") return "";
  const there = to.origin + to.pathname.replace(/\/?$/, "/");
  if (pageAddress(loc).replace(/(index\.html)?$/, "").replace(/\/?$/, "/") === there) return "";
  return there + (cloud.clientId && cloud.folderId ? "#setup=" + encodeSetup(cloud) : "");
}

/** Google's sign-in address. silent = no screen when the user is already signed in and has agreed. */
export function authUrl(clientId, redirectUri, state, { hint = "", silent = false } = {}) {
  const q = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: "token", scope: SCOPE,
                                  include_granted_scopes: "true", state });
  if (hint) q.set("login_hint", hint);
  q.set("prompt", silent ? "none" : "select_account");      // the account picker always shows, so the right Google account is chosen
  return AUTH + "?" + q;
}

/** Read Google's answer from the address fragment. null when the fragment is not a sign-in answer. */
export function parseAnswer(hash, now = Date.now()) {
  const q = new URLSearchParams((hash || "").replace(/^#/, ""));
  if (!q.has("access_token") && !q.has("error")) return null;
  if (q.has("error")) return { error: q.get("error"), state: q.get("state") || "" };
  const scopes = (q.get("scope") || "").split(/\s+/);
  return { token: q.get("access_token"), expires: now + (Number(q.get("expires_in")) || 3600) * 1000, state: q.get("state") || "",
           full: scopes.includes(SCOPE) || !q.get("scope") };
}

export const tokenValid = (t, now = Date.now()) => !!(t && t.token && t.expires - EARLY_RENEW_MS > now);

/** A client ID looks like "123-abc.apps.googleusercontent.com". */
export const looksLikeClientId = (s) => /^[\w-]+\.apps\.googleusercontent\.com$/.test((s || "").trim());

/** Folder ID from a Drive link ("…/folders/ID…", "…?id=ID") or a bare ID. "" when none. */
export function folderIdFrom(text) {
  const s = (text || "").trim();
  const m = /\/folders\/([\w-]{10,})/.exec(s) || /[?&]id=([\w-]{10,})/.exec(s);
  if (m) return m[1];
  return /^[\w-]{10,}$/.test(s) ? s : "";
}

/** Setup shared with another device: client ID and folder, as text for a link. */
export function encodeSetup(o) {
  const json = JSON.stringify({ c: o.clientId || "", f: o.folderId || "", n: o.folderName || "", e: o.email || "", ...(o.device && Object.keys(o.device).length ? { d: o.device } : {}) });
  return btoa(unescape(encodeURIComponent(json))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function decodeSetup(text) {
  try {
    let s = (text || "").replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    const o = JSON.parse(decodeURIComponent(escape(atob(s))));
    if (!looksLikeClientId(o.c)) return null;
    const email = /^[^\s@]+@[^\s@]+$/.test(o.e || "") ? o.e : "";
    return { clientId: o.c, folderId: folderIdFrom(o.f), folderName: String(o.n || "").slice(0, 200), email, ...(o.d && typeof o.d === "object" ? { device: o.d } : {}) };
  } catch (e) { return null; }
}

/**
 * Folders inside the music folder, with their path. Folders starting with "_" (the player's own,
 * _duplicates, _replaced) are left out, like the desktop app does.
 * @param {{id:string, name:string, parents?:string[]}[]} folders  Every folder in the drive.
 * @returns {Map<string,string>} folder id -> path relative to the music folder ("" for the music folder).
 */
export function folderPaths(folders, rootId) {
  const children = new Map();
  for (const f of folders) for (const p of f.parents || []) { if (!children.has(p)) children.set(p, []); children.get(p).push(f); }
  const out = new Map([[rootId, ""]]), todo = [rootId];
  while (todo.length) {
    const id = todo.shift();
    for (const c of children.get(id) || []) {
      if (out.has(c.id) || c.name.startsWith("_")) continue;
      out.set(c.id, (out.get(id) ? out.get(id) + "/" : "") + c.name);
      todo.push(c.id);
    }
  }
  return out;
}

/** Audio files inside the music folder: {id, name, file (relative path), size, modified}. */
export function songFiles(files, paths) {
  const out = [];
  for (const f of files) {
    if (!AUDIO_EXT.test(f.name || "")) continue;
    const parent = (f.parents || []).find((p) => paths.has(p));
    if (parent === undefined) continue;
    const dir = paths.get(parent);
    out.push({ id: f.id, name: f.name, file: (dir ? dir + "/" : "") + f.name, size: Number(f.size) || 0, modified: Date.parse(f.modifiedTime || "") || 0 });
  }
  return out;
}

/** A Drive search for files of one kind ("q" in the Drive API). Quotes in names are escaped. */
export const quote = (s) => "'" + String(s).replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "'";

// ---------------------------------------------------------------- network
export class DriveError extends Error {
  constructor(message, status, help = "") { super(message); this.status = status; this.help = help; }
}

/** Plain words, and a page that fixes it, for Drive's own error messages. */
export function explainDriveError(message) {
  const m = /has not been used in project (\d+) before or it is disabled/i.exec(message || "");
  if (m) return { text: "The Google Drive API is switched off in your Google Cloud project. Open the link, press Enable, wait a minute and try again.",
                  help: `https://console.developers.google.com/apis/api/drive.googleapis.com/overview?project=${m[1]}` };
  if (/insufficient.*scope|insufficientPermissions/i.test(message || "")) return { text: "Drive access was not ticked when you signed in. Sign in again and tick it.", help: "" };
  return { text: message, help: "" };
}

/** Calls to the Drive API with one access token. */
export class Drive {
  constructor(token, fetchFn = (...a) => fetch(...a)) { this.token = token; this.fetch = fetchFn; }

  async call(url, init = {}) {
    const headers = { Authorization: "Bearer " + this.token, ...(init.headers || {}) };
    const r = await this.fetch(url, { ...init, headers });
    if (!r.ok) {
      let msg = r.status === 401 ? "signed out" : r.status === 403 ? "no permission" : r.status === 404 ? "not found" : "Drive answered " + r.status;
      try { const j = await r.json(); if (j.error && j.error.message && r.status !== 401) msg = j.error.message; } catch (e) { /* not JSON */ }
      const plain = explainDriveError(msg);
      throw new DriveError(plain.text, r.status, plain.help);
    }
    return r;
  }

  /** Every file matching a search, all pages. */
  async list(q, fields = "id,name,parents,size,modifiedTime,mimeType") {
    const out = [];
    let pageToken = "";
    do {
      const p = new URLSearchParams({ q, fields: `nextPageToken,files(${fields})`, pageSize: String(PAGE), spaces: "drive" });
      if (pageToken) p.set("pageToken", pageToken);
      const j = await (await this.call(`${API}/files?${p}`)).json();
      out.push(...(j.files || []));
      pageToken = j.nextPageToken || "";
    } while (pageToken);
    return out;
  }

  async about() { return (await this.call(`${API}/about?fields=user(displayName,emailAddress)`)).json(); }
  async meta(id) { return (await this.call(`${API}/files/${encodeURIComponent(id)}?fields=id,name,mimeType,trashed`)).json(); }

  /** Music folders the PC already uses: the folders that hold a _player folder. [{id, name}] */
  async findLibraries() {
    const marks = await this.list(`name = ${quote(PLAYER_DIR)} and mimeType = ${quote(FOLDER_TYPE)} and trashed = false`, "id,parents");
    const parents = [...new Set(marks.flatMap((m) => m.parents || []))];
    const out = [];
    for (const id of parents) {
      try { const m = await this.meta(id); if (!m.trashed) out.push({ id: m.id, name: m.name }); } catch (e) { /* not ours to read */ }
    }
    return out;
  }

  /** Folders whose name contains text (newest first), for the folder chooser. */
  findFolders(text) {
    const name = (text || "").trim();
    return this.list(`mimeType=${quote(FOLDER_TYPE)} and trashed=false` + (name ? ` and name contains ${quote(name)}` : ""), "id,name,modifiedTime,parents")
      .then((all) => all.filter((f) => !f.name.startsWith("_")));          // the player's own folders are never the music folder
  }

  /** The songs in the music folder and its subfolders, plus the player's own folder (or null). */
  async library(rootId) {
    const [folders, files] = await Promise.all([
      this.list(`mimeType=${quote(FOLDER_TYPE)} and trashed=false`, "id,name,parents"),
      this.list("mimeType contains 'audio/' and trashed=false"),
    ]);
    const player = folders.find((f) => f.name === PLAYER_DIR && (f.parents || []).includes(rootId)) || null;
    return { songs: songFiles(files, folderPaths(folders, rootId)), playerId: player ? player.id : null };
  }

  /** A child of a folder by name, or null. */
  async child(parentId, name, folder = false) {
    const q = `${quote(parentId)} in parents and name = ${quote(name)} and trashed=false` + (folder ? ` and mimeType=${quote(FOLDER_TYPE)}` : "");
    return (await this.list(q, "id,name,modifiedTime"))[0] || null;
  }

  async folder(parentId, name) {
    const found = await this.child(parentId, name, true);
    if (found) return found.id;
    const r = await this.call(`${API}/files?fields=id`, { method: "POST", headers: { "Content-Type": "application/json" },
                                                         body: JSON.stringify({ name, mimeType: FOLDER_TYPE, parents: [parentId] }) });
    return (await r.json()).id;
  }

  /** A file's content (whole, or a byte range "bytes=0-1023"). */
  async get(id, range = "") {
    return this.call(`${API}/files/${encodeURIComponent(id)}?alt=media`, range ? { headers: { Range: range } } : {});
  }

  async json(id) { return (await this.get(id)).json(); }

  /** Create a small file in a folder, or replace the content of an existing one (id). Returns the file id. */
  async put(parentId, name, text, type = "application/json", id = "") {
    if (id) {
      await this.call(`${UPLOAD}/files/${encodeURIComponent(id)}?uploadType=media`, { method: "PATCH", headers: { "Content-Type": type }, body: text });
      return id;
    }
    const boundary = "b" + Math.random().toString(36).slice(2);
    const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [parentId] })}\r\n` +
                 `--${boundary}\r\nContent-Type: ${type}\r\n\r\n${text}\r\n--${boundary}--`;
    const r = await this.call(`${UPLOAD}/files?uploadType=multipart&fields=id`, { method: "POST",
      headers: { "Content-Type": "multipart/related; boundary=" + boundary }, body });
    return (await r.json()).id;
  }

  /** Upload a song file into a folder, under name (default: its own name). Returns the new file's id. */
  async upload(parentId, file, name = "") {
    const start = await this.call(`${UPLOAD}/files?uploadType=resumable&fields=id`, { method: "POST",
      headers: { "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": file.type || "audio/mpeg" },
      body: JSON.stringify({ name: name || file.name, parents: [parentId] }) });
    const where = start.headers.get("Location");
    if (!where) throw new DriveError("Drive did not accept the upload", 0);
    const r = await this.fetch(where, { method: "PUT", headers: { Authorization: "Bearer " + this.token, "Content-Type": file.type || "audio/mpeg" }, body: file });
    if (!r.ok) throw new DriveError("upload stopped (" + r.status + ")", r.status);
    return (await r.json()).id;
  }
}
