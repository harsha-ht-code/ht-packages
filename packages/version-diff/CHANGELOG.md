# Changelog

## Unreleased

- README: HoliThemes repos run it through ht-smart (`ht-smart:diff`), which installs it and runs
  the server in the background; the repos keep only their `versionDiff` settings.

## 0.3.0 — 2026-12-09

- Report: **Viewed marks are saved on disk** when served (`--serve`), in the repo's
  `.git/version-diff/viewed.json` (shared by its worktrees, never committed). A server restart,
  a new port or another browser keeps them; before, they lived only in the browser, per address.
  Marks the browser already has are moved there the first time the served report opens. File
  reports (`--open`) show the saved marks too and keep new ones in the browser.
- **One server for every project.** `version-diff --serve` opens the project in a single local
  server at `http://127.0.0.1:4790/` (and starts it if it isn't running). Its home page lists
  every project version-diff has run in (`~/.config/version-diff/projects.json`), and a folder
  can be added there; each project's report is at `/p/<folder-name>/`, with an "All projects"
  link in its header. `version-diff server` runs it from any folder; `--install` starts it at
  login (macOS launchd), `--uninstall` removes that. `--port <n>` changes the port.
- **The `port` setting is no longer used**: every project shares the one server, so remove
  `versionDiff.port` from package.json. The report's URLs are now relative to its project.
- `--no-open` skips opening the browser, for `--serve` and `--open`.
- Code: the project is passed per request (`src/project.mjs`) instead of read once from the
  working folder; `src/config.mjs` is replaced by `src/settings.mjs` + `src/project.mjs`, and
  the CLI moved to `src/cli.mjs` (`bin/version-diff.mjs` picks between it and `server`).

## 0.2.0 — 2026-12-05

- Report: **Show the whole file** button on each modified file (or press `e`): every line,
  before and after, with the changes marked, like GitHub's "Expand all". The file report
  carries whole files when they fit in 4 MB; the server fetches one per click (`/api/full`).

## 0.1.1 — 2026-12-05

- Report: going home (title, Top button, `t`) also scrolls the file tree back to its top,
  instead of leaving the first file highlighted and scrolled into view.

## 0.1.0 — 2026-12-05

- First release, moved from Click to Chat's own dev scripts so free and PRO share one copy.
- Text listing (`--markdown`, `--list`), HTML report (`--open`) and local server (`--serve`).
- Since-fork and Direct range modes; uncommitted edits included when head is the checked-out branch.
- Per-repo settings in the `versionDiff` key of `package.json`.
