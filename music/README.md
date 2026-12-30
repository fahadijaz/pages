# music

**This folder is the player's only source.** The site (`doodlestack.github.io/tape/`) serves a copy made by
`python tools/publish_pages.py <site checkout>`; edit here, never in the copy.
The script also checks that the page has every element the code needs.

A music player that runs in any modern browser (phone, computer, car screen). Songs are copied into the browser's own storage, so they play without internet. Nothing is uploaded anywhere.

| File | What it does |
|---|---|
| `index.html`, `app.css` | The page: library list, player bar, dialogs. Large touch targets, dark. |
| `app.js` | Page logic: draws only the visible rows, adds songs, plays them, remembers settings and the last position. |
| `db.js` | Storage. Song details and cover thumbnails in IndexedDB; audio in the browser's private file store, or IndexedDB where that cannot be written. |
| `tags.js` | Reads title, artist, album, year, genre and cover from MP3 (ID3v2.2 to 2.4), M4A and FLAC. Falls back to the file name. |
| `language.js` | Works out each song's language from its writing, a few known artists, title words and the artist's other songs. Same rules and word lists as the desktop collector. |
| `drive.js` | Google Drive as the library: sign-in with the user's own sign-in ID (redirect flow, no pop-up), listing the music folder and its subfolders, streaming, small files in `_player/`, uploads. |
| `qr.js` | QR code generator (Kazuhiko Arase, MIT) for the setup code shown to other devices. |
| `find.js` | Finding music to add: catalogue search and top songs (iTunes) in the shape the Find screen shows, request state labels. Regions and `LANGUAGE_CHARTS` (top songs by language). |
| `youtube.js` | Optional YouTube search with the person's own Data API key: request addresses, answers as songs, and the usage record (units per day against the 10,000 allowance). Used only where no PC is reachable and a key is saved. |
| `wave.js` | The big player's seek bar: loudness bars from audio samples, a drawn pattern until they are known, packing for storage, bar positions and the time a drag leads to. |
| `library.js` | Search (accents ignored), sorting, next/previous with shuffle and repeat, formatting. |
| `update.js`, `version.js`, `releases.json` | About TAPE. `version.js` (the version of the code beside it) and `releases.json` (newest version, served files, release history) are written by `python tools/release_notes.py` from `pyproject.toml` and `CHANGELOG.md`; never edit them by hand. `update.js` compares versions, picks the notes a device has not seen, and reads the note a page leaves for itself before a reload. |
| `listsync.js` | Saving playlists that several devices change: a change as steps, read again, apply, write, read once more. Rules for versions and deleted playlists. |
| `liststore.js` | The playlists of this device: what waits to be saved, the rounds with the stored playlists, looking for other devices' changes, restore and bring back. |
| `sw.js`, `manifest.webmanifest`, `icon-*.png` | Offline use and "install as app" where the browser offers it. |
| `dev/` | Checks run with Node, one file per module: `node web/player/dev/test_library.mjs` and so on. `test_tags.mjs` makes its own sample files with ffmpeg. `python -m pytest` runs them all when Node is installed (`tests/test_player_page.py`). |

## Using it

- **Add songs**: choose files or a folder, or drop files on the page (computer). Songs already in the library (same artist and title) are skipped.
- **Layout by screen**: the player bar always shows the title and adds buttons as the screen gets wider; narrow lists and tiles show fewer buttons; a touch screen that reports a mouse gets touch sizes after the first touch. A tap on a song right after scrolling or pressing something else is ignored.
- **People**: each device says once who is listening; hearts can be yours or everyone's, playlists yours, shared or open to all; *Remove…* hides a song for you or asks the PC to delete it. The PC decides the rules and the deletions.
- **Letter rail, tile actions, playlist icons, Listen**: a strip of letters beside A–Z lists; ⋮ on a tile offers Play next, Add to queue, Add to playlist; playlists can carry an icon; the 🎙 button records 10 seconds for the PC to name (recognition is switched on at the PC).
- **Weak connection**: if the network does not answer within 3 seconds, the copy saved on the device opens instead of a white page.
- **Look**: TAPE (`tape.css` over `app.css`, `tape.js`). `../music-v2/`, where it was tried first, forwards here.
- **Play**: tap a song; the list as shown becomes the play order. Shuffle, repeat (off, all, one), previous, next, seek. The heart marks favourites; the heart in the top bar shows only those. The ⋮ menu has *Play next* and *Remove from this browser*.
- **Language**: each song gets a language chip, worked out automatically; the ⋮ menu has *Change language*, and the other songs by that artist follow a correction. The language box above the list shows one language only.
- **Coming from the desktop app**: in *Add songs*, choose its `library_stats.json` and `app_state.json` to bring over favourites, play counts and the languages set by hand.
- **Artist view**: tap an artist's name (or *More by this artist* in ⋮) to see only their songs, with *Play* and *Shuffle*.
- **Playlists**: the list button in the top bar. Create, open, play, rename, delete, and save as an M3U file. *Add to playlist* is in each song's ⋮ menu.
- **Find music** (magnifier with a plus): search the catalogue by song, artist or album, or open *Top songs* for a country; ▶ plays a 30-second sample. *Get* asks for the song. When the page runs on a PC with the desktop app, the PC downloads it at once and shows progress under *Requests*. Elsewhere the request waits on the device until the shared music folder is connected.
- **Search** matches every word against title, artist, album and language. **Sort** by recently added, recently played, title, artist, album or most played.
- The last song and position come back (paused) on the next visit. After a reload of the same tab the song goes on playing where it was, with the play order, queue and view (see *Versions* below).

## Versions

- The TAPE icon and name at the top open **About**: the version, where the songs come from, the address, the device, the PC program's version, and a **Release history** tab. In the car layout, which has no title, About is the first line of Settings.
- A device that ran an earlier version is told once what came since ("TAPE is now version …", *What's new*). `localStorage` key `tape:seenVersion`.
- An open page asks for `releases.json` again every 15 minutes and when it becomes visible. A newer version there shows a bar with **Refresh**. Refresh notes the song, position, order, queue and view in `sessionStorage` (`tape:resume`), fetches every listed file past the browser's cache, checks that `version.js` is the new one, and only then reloads. If a file does not arrive nothing is reloaded.
- After the reload the note is used once: same song, same place, playing if it played. A plain reload of the tab does the same when the note is under a minute old; a copied or reopened tab never starts by itself. Where the browser refuses to play without a tap, the song waits and a bar offers *Go on playing*. All sound goes through `volume.js` as always.
- `sw.js` keeps one saved copy: on activation it removes this player's earlier ones (`music-v<lower number>`), and the fallback reads only its own.

## Google Drive

Settings (gear) → **Google Drive** walks through the setup with links and copy buttons:

1. Put the music folder in Google Drive on the PC (Google Drive for desktop) and make it the desktop app's download folder.
2. Create your own sign-in ID in Google Cloud: a project, the Drive API switched on, the sign-in screen in *Testing* with yourself as test user, and a *Web application* client whose JavaScript origin and redirect address are the two shown on the page.
3. Paste the Client ID, sign in, choose the music folder.
4. Show the setup code on other devices (scan, then sign in there).

Then every device plays the same songs straight from Drive (a service worker adds the sign-in to each request, so songs stream and seek without being downloaded first), covers are read from the start of each file and kept, and:

- favourites, languages and plays are sent to the PC as small files in `_player/requests/`; the PC applies them and publishes `_player/library.json` (names, albums, languages, favourites, plays) for every device;
- playlists live in `_player/playlists.json`, shared by all devices and the PC;
- *Get* in Find music leaves a request there; the PC downloads it while its web player server runs and reports progress in `_player/requests_status.json`;
- *Add songs* uploads to the music folder, named the way the PC names its songs.
- *Keep on this device* (song or playlist menu, or *Keep all favourites* in Settings) copies songs into this browser's storage. They play from there without internet or mobile data; when Drive cannot be reached the page shows the last listing cut to those songs. Settings shows the space used and can remove all copies (disconnecting Drive removes them too).

Sign-in lasts about an hour; the page then signs in again by itself (a short trip to Google and back).

## On a PC with the desktop app

The server in this repository serves this same page from the PC (`python webserver.py`, straight from this folder). The page then notices the PC (it answers `api/info`) and shows the PC's music folder instead of the browser's own library, sharing favourites, play counts and languages with the desktop app. On the PC, Find music also has **Links** (paste playlists, albums or song links and tick the tracks to get) and **Shazam CSV** (get the songs the CSV still lacks; the CSV's status column is filled in as they finish). A browser on the PC itself also gets **Library tools** (wrench): import songs from any folder or a whole drive, move duplicate files aside, and replace low-quality songs with better copies.

## Phone and car after the PC

Set up Google Drive in the online player on the PC (Settings → Google Drive, steps 1 to 5), then use step 6's code or link on the phone and sign in with the same Google account. "Access blocked … Error 403: access_denied" means that account is not on the test-user list of your sign-in ID (step 2).

## Lyrics and look

The lines button next to the time shows the song's lyrics from LRCLIB; timed lyrics follow the song and a tap on a line jumps there. Settings → *Look* chooses *Auto* (the device's day or night setting), *Night* or *Day*.

The page follows these rules: one skip link to the songs, tabs and dialogs work with the keyboard (arrows, Home, End, Esc), scrolling inside a list or dialog does not move the page behind it, buttons are at least 44 px on touch screens, notches and home bars are kept clear, a favourite is shown at once and put back if it could not be saved, and animations stop when the device asks for reduced motion.

## The car (no camera, slow typing)

Save the sign-in ID in `config.json` next to the page once (Settings → Google Drive → step 6 has *Copy* and *Open the file*; a sign-in ID is not a secret). Then any new device only needs the page address: open ⚙ → Google Drive → **Sign in**. The music folder is found by itself (the folder that holds the PC's `_player` folder). `config.json` may also hold `youtubeApiKey` (restrict the key to this page's address and to YouTube Data API v3 first; the file is public).

## Big player, tiles, folders

- The ⌃ button opens the big Now playing panel: half the screen on the left or right (⇄ or a two-finger swipe moves it; it opens by itself on car-sized touch screens), the whole screen on a phone.
- The grid button shows songs as tiles; *Show as* groups the library into folders (artists, albums, languages, genres, folders, years).
- Drop-downs are sheets of large options; filters in use are amber chips; search boxes always show ✕ when they hold text.
- Get new music → *Links · YouTube* sends any YouTube link (song, podcast, video) to the PC; the installed app is a share target on Android.

## Size, memory, popularity

Settings → *Look* has Size (*Auto*, *Compact*, *Large* for car screens) and *Even out loudness*. The page keeps itself up to date with new songs, remembers its view and queue on each device, and can sort by views and upload date online (looked up by the PC).

## Limits

- A browser that cannot open files (some car screens) cannot add songs yet; receiving songs from another device is the next step.
- The library lives in one browser on one device. Clearing the browser's site data removes it.
- OGG and Opus files play where the browser supports them, but their tags are not read (the file name is used).
