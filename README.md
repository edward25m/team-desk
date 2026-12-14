# Team Desk (desktop app)

Team Desk for Windows. It runs the same page as Team Desk in Claude, but keeps
all records on the PC in `Documents\team desk\data`, so it works with or
without internet.

- **Install:** download `Team-Desk-Setup-x.y.z.exe` from the latest
  [release](../../releases/latest) and run it. It installs for your Windows
  account only (no admin needed). If installing is blocked, use
  `Team-Desk-portable-x.y.z.exe`, which runs without installing (no automatic
  updates).
- **Updates:** when the PC is online, the app checks for a new release every
  few hours and installs it when you restart.
- **Backups:** one file a day, `Documents\team desk\backup\Team Desk backup.json`.
- **Matching with Claude:** Team Desk in Claude, installed as an app on the same
  PC with file access on, merges its records with this app's every few minutes
  while it is open. The newest change to each record wins.

No records are stored in this repository: only the app's code.

## How it is built

- `src/team-desk.html`: the Team Desk page exactly as published in Claude.
- `src/bg-*.jpg`: the slide backgrounds for PowerPoint downloads.
- `scripts/prepare.js`: makes `app/index.html` and `app/page.js` from it
  (desktop shim first, local Excel and PowerPoint libraries loaded after the
  page is drawn, local fonts, page script in its own file so Electron keeps it
  compiled between launches).
- `app/td-shim.js`: answers the page's storage, download and file calls with
  files on the PC.
- `main.js`, `preload.js`: the Electron window (served as `app://teamdesk/`,
  shown once the page has drawn), file access and updates.
- Raise `version` in package.json and push to main: GitHub Actions builds the
  installer and publishes release `vX.Y.Z`.
