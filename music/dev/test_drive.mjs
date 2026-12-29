// Run: node web/player/dev/test_drive.mjs
import assert from "node:assert/strict";
import { explainDriveError, pageAddress, authUrl, parseAnswer, tokenValid, looksLikeClientId, folderIdFrom, encodeSetup, decodeSetup,
         folderPaths, songFiles, quote, Drive, SCOPE, movedLink } from "../drive.js";

assert.equal(pageAddress({ origin: "https://fahadijaz.github.io", pathname: "/pages/music/" }), "https://fahadijaz.github.io/pages/music/");
const u = new URL(authUrl("1-x.apps.googleusercontent.com", "https://h/p/", "s1", { hint: "me@x.com", silent: true }));
assert.equal(u.searchParams.get("response_type"), "token");
assert.equal(u.searchParams.get("scope"), SCOPE);
assert.equal(u.searchParams.get("redirect_uri"), "https://h/p/");
assert.equal(u.searchParams.get("prompt"), "none");
assert.equal(u.searchParams.get("login_hint"), "me@x.com");
assert.equal(new URL(authUrl("c", "r", "s")).searchParams.get("prompt"), "select_account");

assert.deepEqual(parseAnswer("#state=s1&access_token=abc&token_type=Bearer&expires_in=3599&scope=" + encodeURIComponent(SCOPE), 1000),
  { token: "abc", expires: 1000 + 3599000, state: "s1", full: true });
assert.equal(parseAnswer("#access_token=a&scope=https://www.googleapis.com/auth/drive.file", 0).full, false);
assert.deepEqual(parseAnswer("#error=interaction_required&state=s2"), { error: "interaction_required", state: "s2" });
assert.equal(parseAnswer("#r=3.11"), null);
assert.equal(parseAnswer(""), null);
assert.ok(tokenValid({ token: "a", expires: 10 * 60000 }, 0));
assert.ok(!tokenValid({ token: "a", expires: 60000 }, 0));          // about to run out counts as expired
assert.ok(!tokenValid(null));

assert.ok(looksLikeClientId(" 123-abc_D.apps.googleusercontent.com "));
assert.ok(!looksLikeClientId("GOCSPX-secret") && !looksLikeClientId("https://x.apps.googleusercontent.com"));
const ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz012345";
assert.equal(folderIdFrom(`https://drive.google.com/drive/u/0/folders/${ID}?usp=sharing`), ID);
assert.equal(folderIdFrom(`https://drive.google.com/open?id=${ID}`), ID);
assert.equal(folderIdFrom(` ${ID} `), ID);
assert.equal(folderIdFrom("My Music"), "");

const code = encodeSetup({ clientId: "123-abc.apps.googleusercontent.com", folderId: ID, folderName: "Musikk Ø", email: "me@gmail.com" });
assert.ok(/^[\w-]+$/.test(code));
assert.deepEqual(decodeSetup(code), { clientId: "123-abc.apps.googleusercontent.com", folderId: ID, folderName: "Musikk Ø", email: "me@gmail.com" });
assert.equal(decodeSetup(encodeSetup({ clientId: "123-abc.apps.googleusercontent.com", email: "not an address" })).email, "");
assert.equal(decodeSetup("not base64!"), null);
assert.equal(decodeSetup(encodeSetup({ clientId: "nope" })), null);

const folders = [{ id: "A", name: "Kygo", parents: ["R"] }, { id: "B", name: "Live", parents: ["A"] }, { id: "P", name: "_player", parents: ["R"] },
                 { id: "D", name: "_duplicates", parents: ["R"] }, { id: "X", name: "Elsewhere", parents: ["root"] }, { id: "L", name: "loop", parents: ["L"] }];
const paths = folderPaths(folders, "R");
assert.deepEqual([...paths], [["R", ""], ["A", "Kygo"], ["B", "Kygo/Live"]]);
const files = [{ id: "1", name: "Firestone - Kygo.mp3", parents: ["R"], size: "100", modifiedTime: "2026-12-01T00:00:00Z" },
               { id: "2", name: "Stargazing - Kygo.M4A", parents: ["B"] }, { id: "3", name: "old.mp3", parents: ["D"] },
               { id: "4", name: "x.mp3", parents: ["X"] }, { id: "5", name: "notes.txt", parents: ["R"] }];
assert.deepEqual(songFiles(files, paths).map((f) => [f.id, f.file, f.size]), [["1", "Firestone - Kygo.mp3", 100], ["2", "Kygo/Live/Stargazing - Kygo.M4A", 0]]);
assert.equal(quote("Kari's \\ music"), "'Kari\\'s \\\\ music'");

// network class against a fake fetch
const calls = [];
const fake = async (url, init = {}) => {
  calls.push([url, init]);
  const u2 = new URL(url);
  if (u2.pathname.endsWith("/files") && init.method !== "POST") {
    const page = u2.searchParams.get("pageToken");
    const json = page ? { files: [{ id: "f2", name: "b" }] } : { files: [{ id: "f1", name: "a" }], nextPageToken: "p2" };
    return new Response(JSON.stringify(json), { status: 200 });
  }
  if (url.includes("uploadType=resumable")) return new Response("", { status: 200, headers: { Location: "https://upload/session1" } });
  if (url === "https://upload/session1") return new Response(JSON.stringify({ id: "new1" }), { status: 200 });
  if (url.includes("uploadType=multipart")) return new Response(JSON.stringify({ id: "m1" }), { status: 200 });
  if (url.includes("alt=media")) return new Response("x", { status: init.headers.Range ? 206 : 200 });
  return new Response(JSON.stringify({ error: { message: "Nope" } }), { status: 403 });
};
const d = new Drive("tok", fake);
assert.deepEqual((await d.list("q")).map((f) => f.id), ["f1", "f2"]);                       // follows pages
assert.equal(calls[0][1].headers.Authorization, "Bearer tok");
assert.equal(await d.upload("R", new Blob(["abc"], { type: "audio/mpeg" })), "new1");
assert.equal(calls.at(-1)[1].method, "PUT");
assert.equal(await d.put("P", "r.json", "{}"), "m1");
assert.ok(calls.at(-1)[1].body.includes('"parents":["P"]'));
assert.equal((await d.get("f1", "bytes=0-9")).status, 206);
await assert.rejects(() => d.meta("f1"), /Nope/);
const ex = explainDriveError("Google Drive API has not been used in project 790960144539 before or it is disabled. Enable it by visiting");
assert.ok(ex.help.endsWith("project=790960144539") && ex.text.includes("switched off"));
assert.equal(explainDriveError("other").text, "other");
// the player has moved: the old address offers the new one, with the set-up in the link
const oldPage = { origin: "https://old.example", pathname: "/pages/music/" }, setUp = { clientId: "1-a.apps.googleusercontent.com", folderId: "1AbCdEfGhIjKlMnOpQrStUvWxYz012345", folderName: "Music", email: "a@b.c" };
assert.equal(movedLink("https://new.example/tape", oldPage), "https://new.example/tape/");
const withSetup = movedLink("https://new.example/tape/", oldPage, setUp);
assert.ok(withSetup.startsWith("https://new.example/tape/#setup="));
assert.deepEqual(decodeSetup(withSetup.split("#setup=")[1]), setUp);
assert.equal(movedLink("https://new.example/tape/", oldPage, { clientId: setUp.clientId }), "https://new.example/tape/");   // no folder chosen: nothing to carry
assert.equal(movedLink("https://new.example/tape/", { origin: "https://new.example", pathname: "/tape/" }), "");            // already there
assert.equal(movedLink("https://new.example/tape/", { origin: "https://new.example", pathname: "/tape/index.html" }), "");
assert.equal(movedLink("", oldPage), ""); assert.equal(movedLink(undefined, oldPage), "");
assert.equal(movedLink("http://new.example/tape/", oldPage), ""); assert.equal(movedLink("javascript:alert(1)", oldPage), "");
// a moved address carries the device's sound and look in the link; an ordinary setup link has none
{
  const cfg = { clientId: "123456789012-abcdefghijklmnopqrstuvwxyz012345.apps.googleusercontent.com", folderId: "1AbCdEfGhIjKlMnOpQrStUvWxYz012345", folderName: "Music", email: "" };
  assert.equal(decodeSetup(encodeSetup(cfg)).device, undefined);
  const link = movedLink("https://new.example/tape/", { origin: "https://old.example", pathname: "/music/" }, { ...cfg, device: { volume: 0.3, level: "on" } });
  assert.deepEqual(decodeSetup(link.split("#setup=")[1]).device, { volume: 0.3, level: "on" });
}
console.log("drive: all checks passed");
