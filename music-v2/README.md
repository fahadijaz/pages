# TAPE: the calmer look of the music player

This folder is the same player as `../music/` with a new, quieter layout (**TAPE**: Tagged And Played Everywhere; first called Hum). It runs the same code
(`../music/app.js` and its modules) and only brings its own page (`index.html`), look (`v2.css`), its few own behaviours (`v2.js`), icon, manifest and offline
helper (`sw.js`).

- **Everything is shared with `../music/`**: Google sign-in, the Drive music folder, settings, profiles, playlists and songs kept
  on the device (same site, same storage). Open either page; both show the same library.
- **Sign-in**: Google only returns to the address registered for the player (`../music/`). This page sends the sign-in there and
  that page passes it straight back here, so nothing needs to change in Google Cloud.
- **Install**: open this page, then the browser menu → *Install app* / *Add to Home screen*. It installs as **TAPE**, separate from
  the old player.
- **Updating**: when `../music/` changes, raise `CACHE` in this folder's `sw.js` too (the offline copy holds both folders' files).
- **Big player and car**: follow the design kept in the music app's repository (`docs/design/`). Phone: cover, name, heart, the sound
  wave with two times, previous / play / next, and one quiet row (lyrics, speed, station, up next, ⋯). Wide touch screens (car):
  covers on the left, the playing song in a narrow panel on the right; lyrics fill the left side in large type.
- **Checks**: `python3 music-v2/dev/check_page.py` (needs Playwright with Chromium).
