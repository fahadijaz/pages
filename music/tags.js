// Reads song tags (title, artist, album, year, genre, cover) from MP3, M4A and FLAC files.
// Pure functions over a Blob/File; no page access, so it also runs in tests.

const LATIN1 = new TextDecoder("latin1");
const UTF8 = new TextDecoder("utf-8");
const MAX_TAG_BYTES = 16 * 1024 * 1024;

/** Read part of a blob as bytes. */
async function bytes(blob, start, end) {
  return new Uint8Array(await blob.slice(start, Math.min(end, blob.size)).arrayBuffer());
}

function decodeText(enc, data) {
  let text;
  if (enc === 0) text = LATIN1.decode(data);
  else if (enc === 3) text = UTF8.decode(data);
  else if (enc === 2) text = new TextDecoder("utf-16be").decode(data);
  else {
    const le = !(data[0] === 0xfe && data[1] === 0xff);
    const body = (data[0] === 0xff && data[1] === 0xfe) || (data[0] === 0xfe && data[1] === 0xff) ? data.subarray(2) : data;
    text = new TextDecoder(le ? "utf-16le" : "utf-16be").decode(body);
  }
  return text.replace(/\0+$/g, "").split("\0")[0].trim();
}

/** Index just past a terminator (one zero byte, or two for UTF-16) starting at pos. */
function afterTerminator(data, pos, enc) {
  if (enc === 1 || enc === 2) {
    for (let i = pos; i + 1 < data.length; i += 2) if (data[i] === 0 && data[i + 1] === 0) return i + 2;
    return data.length;
  }
  const at = data.indexOf(0, pos);
  return at < 0 ? data.length : at + 1;
}

const synchsafe = (d, o) => ((d[o] & 0x7f) << 21) | ((d[o + 1] & 0x7f) << 14) | ((d[o + 2] & 0x7f) << 7) | (d[o + 3] & 0x7f);
const be32 = (d, o) => ((d[o] << 24) | (d[o + 1] << 16) | (d[o + 2] << 8) | d[o + 3]) >>> 0;
const le32 = (d, o) => (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0;

function emptyTags() {
  return { title: "", artist: "", album: "", year: "", genre: "", picture: null };
}

/** Parse an ID3v2.2 / 2.3 / 2.4 tag body (after the 10-byte header). */
export function parseId3(body, major) {
  const out = emptyTags();
  const v22 = major === 2;
  const idLen = v22 ? 3 : 4;
  const headLen = v22 ? 6 : 10;
  const names = v22
    ? { TT2: "title", TP1: "artist", TAL: "album", TYE: "year", TCO: "genre" }
    : { TIT2: "title", TPE1: "artist", TALB: "album", TYER: "year", TDRC: "year", TCON: "genre" };
  let pos = 0;
  while (pos + headLen <= body.length) {
    const id = LATIN1.decode(body.subarray(pos, pos + idLen));
    if (!/^[A-Z0-9]+$/.test(id)) break;                       // padding reached
    let size;
    if (v22) size = (body[pos + 3] << 16) | (body[pos + 4] << 8) | body[pos + 5];
    else size = major === 4 ? synchsafe(body, pos + 4) : be32(body, pos + 4);
    const start = pos + headLen;
    if (size <= 0 || start + size > body.length) break;
    const data = body.subarray(start, start + size);
    if (names[id] && !out[names[id]]) {
      let value = decodeText(data[0], data.subarray(1));
      if (names[id] === "year") value = (value.match(/\d{4}/) || [""])[0];
      if (names[id] === "genre") value = value.replace(/^\(\d+\)/, "");
      out[names[id]] = value;
    } else if ((id === "APIC" || id === "PIC") && !out.picture) {
      const enc = data[0];
      let p, mime;
      if (v22) { mime = "image/" + LATIN1.decode(data.subarray(1, 4)).toLowerCase().replace("jpg", "jpeg"); p = 4; }
      else { const end = data.indexOf(0, 1); mime = LATIN1.decode(data.subarray(1, end)) || "image/jpeg"; p = end + 1; }
      p += 1;                                                  // picture type
      p = afterTerminator(data, p, enc);                       // description
      if (p < data.length) out.picture = { mime: mime.includes("/") ? mime : "image/" + mime, data: data.slice(p) };
    }
    pos = start + size;
  }
  return out;
}

/** Parse FLAC metadata blocks (bytes after the "fLaC" marker). */
export function parseFlac(data) {
  const out = emptyTags();
  let pos = 0;
  while (pos + 4 <= data.length) {
    const last = data[pos] & 0x80, type = data[pos] & 0x7f;
    const size = (data[pos + 1] << 16) | (data[pos + 2] << 8) | data[pos + 3];
    const block = data.subarray(pos + 4, pos + 4 + size);
    if (type === 4 && block.length >= 8) {                     // Vorbis comments
      let p = 4 + le32(block, 0);
      const count = le32(block, p); p += 4;
      const map = { TITLE: "title", ARTIST: "artist", ALBUM: "album", DATE: "year", GENRE: "genre" };
      for (let i = 0; i < count && p + 4 <= block.length; i++) {
        const len = le32(block, p); p += 4;
        const text = UTF8.decode(block.subarray(p, p + len)); p += len;
        const eq = text.indexOf("=");
        const key = map[text.slice(0, eq).toUpperCase()];
        if (key && !out[key]) out[key] = key === "year" ? (text.slice(eq + 1).match(/\d{4}/) || [""])[0] : text.slice(eq + 1).trim();
      }
    } else if (type === 6 && !out.picture && block.length > 32) {
      let p = 4;
      const mimeLen = be32(block, p); p += 4;
      const mime = LATIN1.decode(block.subarray(p, p + mimeLen)); p += mimeLen;
      const descLen = be32(block, p); p += 4 + descLen + 16;
      const picLen = be32(block, p); p += 4;
      out.picture = { mime: mime || "image/jpeg", data: block.slice(p, p + picLen) };
    }
    pos += 4 + size;
    if (last) break;
  }
  return out;
}

/** Parse the contents of an MP4 "moov" box. */
export function parseMoov(moov) {
  const out = emptyTags();
  const names = { "©nam": "title", "©ART": "artist", aART: "artist", "©alb": "album", "©day": "year", "©gen": "genre" };
  function walk(data, path) {
    let pos = 0;
    while (pos + 8 <= data.length) {
      const size = be32(data, pos);
      const type = LATIN1.decode(data.subarray(pos + 4, pos + 8));
      if (size < 8 || pos + size > data.length) break;
      const inner = data.subarray(pos + 8, pos + size);
      if (type === "udta" || type === "ilst") walk(inner, path + "/" + type);
      else if (type === "meta") walk(inner.subarray(4), path + "/meta");       // 4 bytes version and flags
      else if (path.endsWith("/ilst") && inner.length >= 16 && LATIN1.decode(inner.subarray(4, 8)) === "data") {
        const kind = be32(inner, 8);
        const value = inner.subarray(16, be32(inner, 0));
        if (names[type] && !out[names[type]]) {
          const text = UTF8.decode(value).trim();
          out[names[type]] = names[type] === "year" ? (text.match(/\d{4}/) || [""])[0] : text;
        } else if (type === "covr" && !out.picture) {
          out.picture = { mime: kind === 14 ? "image/png" : "image/jpeg", data: value.slice() };
        }
      }
      pos += size;
    }
  }
  walk(moov, "");
  return out;
}

/**
 * Guess artist and title from a file name.
 * @param {string} name  File name with extension.
 * @param {"title-artist"|"artist-title"} order  How the library names its files.
 */
export function fromFileName(name, order = "title-artist") {
  let stem = name.replace(/\.[A-Za-z0-9]{2,5}$/, "").replace(/^\s*\(?\d{1,3}\)?\s*[._)-]\s*(?=\D)/, "").trim();
  stem = stem.replace(/\s*[\[(](official|lyrics?|audio|video|hd|hq|4k)[^\])]*[\])]/gi, "").trim();
  const at = stem.indexOf(" - ");
  if (at < 0) return { title: stem, artist: "" };
  const left = stem.slice(0, at).trim(), right = stem.slice(at + 3).trim();
  return order === "artist-title" ? { artist: left, title: right } : { title: left, artist: right };
}

/**
 * Read tags from an audio file. Never throws: unreadable files give empty tags.
 * @param {Blob} file
 * @returns {Promise<{title:string, artist:string, album:string, year:string, genre:string, picture:{mime:string,data:Uint8Array}|null}>}
 */
export async function readTags(file) {
  try {
    const head = await bytes(file, 0, 12);
    if (head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33) {          // "ID3"
      const size = Math.min(synchsafe(head, 6), MAX_TAG_BYTES);
      let body = await bytes(file, 10, 10 + size);
      if (head[5] & 0x40) {                                                   // extended header
        const ext = head[3] === 4 ? synchsafe(body, 0) : be32(body, 0) + 4;
        body = body.subarray(ext);
      }
      return parseId3(body, head[3]);
    }
    if (head[0] === 0x66 && head[1] === 0x4c && head[2] === 0x61 && head[3] === 0x43) {   // "fLaC"
      return parseFlac(await bytes(file, 4, 4 + MAX_TAG_BYTES));
    }
    if (LATIN1.decode(head.subarray(4, 8)) === "ftyp") {
      let pos = 0;
      for (let guard = 0; guard < 64 && pos + 8 <= file.size; guard++) {
        const h = await bytes(file, pos, pos + 16);
        let size = be32(h, 0);
        const type = LATIN1.decode(h.subarray(4, 8));
        let headLen = 8;
        if (size === 1) { size = be32(h, 8) * 4294967296 + be32(h, 12); headLen = 16; }
        if (size === 0) size = file.size - pos;
        if (type === "moov") return parseMoov(await bytes(file, pos + headLen, pos + Math.min(size, MAX_TAG_BYTES)));
        if (size < 8) break;
        pos += size;
      }
    }
  } catch (e) { /* fall through to empty tags */ }
  return emptyTags();
}
