# Changelog

## Unreleased

- Report: **Viewed marks are saved on disk** when served (`--serve`), in the repo's
  `.git/version-diff/viewed.json` (shared by its worktrees, never committed). A server restart,
  a new port or another browser keeps them; before, they lived only in the browser, per address.
  Marks the browser already has are moved there the first time the served report opens. File
  reports (`--open`) show the saved marks too and keep new ones in the browser.
- **Hub:** `version-diff hub` is one page for every project, at `http://127.0.0.1:4780/`.
  Projects add themselves the first time any version-diff command runs in them
  (`~/.config/version-diff/projects.json`). Opening one starts its server on its own port, or
  reuses the one already running; servers the hub started stop after 60 minutes unused.
  `version-diff hub --install` starts the hub at login (macOS launchd), `--uninstall` removes it.
- Server: `--no-open` (don't open the browser), `--idle <minutes>` (stop when unused), and
  `/api/info` (which project a server belongs to, so the hub can reuse it).
- The CLI moved to `src/cli.mjs`; `bin/version-diff.mjs` only picks between it and the hub.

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
