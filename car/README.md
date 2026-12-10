# car

Web pages meant for a car's built-in browser (large touch targets, dark, no installs).

| Path | What it is |
|---|---|
| `index.html` | Start page linking to the pages below. |
| `test/` | Capability test. Checks what the browser supports (files and folders on a USB stick, changing files, audio and video formats, speech, sensors, storage, speed, other devices on the same Wi-Fi, installing pages as apps, links to other apps, downloads and where they are saved, the folder layout of a chosen folder (names only, read only)) and shows the result as a QR code. Scanning the code opens the same page on a phone as a readable report to copy or share. Nothing is uploaded; one optional step sends a request to github.com and another contacts only devices on the local network. |
| `test/sw.js`, `test/manifest.webmanifest`, `test/icon-*.png` | Let the test check offline use and "install as app". |
| `test/qr.js` | QR code generator (Kazuhiko Arase, MIT), bundled so the test needs no other site. |

Everything in this folder is static and self-contained. To add a test, append to the `TESTS`, `EVENTS` or `QUESTIONS` lists in `test/index.html`; the order is part of the result format, so only add at the end.
