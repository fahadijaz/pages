# shajra

A family tree tool in Urdu and English. It runs in the browser, installs as an app and works without internet.
Address: https://fahadijaz.github.io/pages/shajra/

**Only the empty tool is here.** A family tree stays in the storage of the device it was typed on. Never add a tree, a backup or an exported file to this folder: this repository is public.

| File | What it does |
|---|---|
| `index.html` | The whole tool, with its font (Noto Nastaliq Urdu, SIL Open Font License 1.1). |
| `sw.js` | Offline copy. Network first, the saved copy after 3 seconds. It handles only this folder's files. Raise the number in its cache name whenever it changes. |
| `manifest.webmanifest`, `icon-*.png` | "Install as app". |

Do not move or rename this folder: installed copies, and the trees saved in them, belong to this address.
The source is kept elsewhere and copied here, so edit there and not in this copy.
