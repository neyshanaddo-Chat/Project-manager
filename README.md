# Project manager

An installable app (PWA) that keeps a main 100-day project and smaller projects, and always shows the next small step and how long it takes.

**Live:** https://neyshanaddo-chat.github.io/Project-manager/

- `index.html`: the page, header, bottom bar, light/dark and auto-update.
- `style.css` and `fonts/`: the shared look, copied unchanged from Calendar so the apps match. The fonts are under the SIL Open Font License.
- `projects.css`: this app's own parts.
- `art/`: Mini Me and his backyard, drawn by Mini Me's own code.
- `data.js`: saved data and the connections to the other apps.
- `app.js`: the screens.

All data stays on the device. This repo is public, so never put real projects, notes or keys in it.

## Storage
The apps on this web address share localStorage. Never clear it, and only write these keys:
- `projects.v1`: this app's own data.
- `cycle`: the main 100-day project, shared with Calendar and read by Mini Me: `{ title, start, days: { "YYYY-MM-DD": true }, src }`. Re-read before every save; only the tapped day changes. If the name or start date differs, the app asks.
- `events`: Calendar's list. Only items whose id starts with `projects-` are added, changed or removed.
- `projects.summary.v1`: for Mini Me: `{ v: 1, updated, projects: [{ id, title, hundred, status, target, percent, lastWorked, next: { id, text, mins, due } or null }] }`. Dates are YYYY-MM-DD or empty. The main project is first. For the 100-day project `percent` is days ticked, and `target` is Day 100 unless another date is set.

My Life's IndexedDB (`life-manager`) is only read, and only opened once it exists.

## Updating
Bump `APP_VERSION` in `index.html` **and** `version.json` on every change, and add any new file to `FILES` in `sw.js`.
