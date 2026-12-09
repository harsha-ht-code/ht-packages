# @holithemes/version-diff

Review what changed between two releases, **production files only**: the files that ship to users, without tests, dev scripts and build output.

- **Text:** the changed production files, in the terminal or as Markdown.
- **Report:** a GitHub-compare-style page with a file tree, commits, split / unified diffs, a whole-file view (before and after, every line), and "Viewed" marks. When served, the marks are saved in the repo's `.git/version-diff/viewed.json`, so a restart or another browser keeps them.
- **Server:** one local server for every project, at `http://127.0.0.1:4790/`. Its home page lists your projects; each report's branch picker switches pairs on the spot, and a reload picks up new commits and uncommitted edits.

No dependencies, just Node 18+ and git.

> **HoliThemes repos run it through ht-smart:** `ht-smart:diff`, from inside any repo. ht-smart installs this package, starts the server in the background and keeps it updated (a `git pull` in ht-smart is enough). The repos themselves hold only their `versionDiff` settings: no dependency, no npm scripts. Setup, commands and a test checklist: `dev/version-diff/README.md` in the ht-smart repo. The rest of this page is for using the package on its own.

[npm](https://www.npmjs.com/package/@holithemes/version-diff) · [Source](https://github.com/holithemes/ht-packages/tree/main/packages/version-diff) · [Changelog](./CHANGELOG.md)

## Install (on its own)

```bash
npm install --save-dev @holithemes/version-diff
```

```json
"scripts": {
  "version:diff": "version-diff",
  "version:diff:open": "version-diff --open",
  "version:diff:serve": "version-diff --serve"
}
```

## Use

```bash
npm run version:diff                      # last release vs the checked-out branch, as text
npm run version:diff -- 4.48 dev          # any two refs; a bare version also finds release/4.48
npm run version:diff -- --markdown        # the text listing as Markdown (for a PR or issue)
npm run version:diff:open                 # HTML report, written to dev/reports/version-diff/
npm run version:diff:serve                # this project in the local server (started if needed)
npx version-diff --list                   # branches, newest first, and the default base
```

Add `--direct` to any of them to change the range mode:

| Mode | Range | Shows |
|---|---|---|
| Since fork (default) | `base...head` | What head changed after it branched from base, like a pull request. |
| Direct | `base..head` | Every difference between the two trees, including changes made only on base. |

Use **Direct** when both branches still get commits, for example a release branch and `dev` that receive the same fixes. In Since fork mode, a file that base already has with the same content is labelled "Same in base now".

**Defaults:**

- **base** is the last shipped release: the newest version in the ledger, found as `release/<v>`, a bare `<v>` branch, or the ledger's commit. Without a ledger it is the highest `release/*` branch.
- **head** is the checked-out branch. When head is the checked-out branch, uncommitted edits are included, and the header says how many. In the server, a link on that note switches to commits only.

## One server for every project

`npm run version:diff:serve` (or `version-diff --serve`) opens this project in the local server at `http://127.0.0.1:4790/`, and starts the server if it isn't running. Every project shares that one server:

- **`/`** lists your projects with their checked-out branch. A project joins the list the first time any version-diff command runs in it, or paste its folder into the box on that page. The list is `~/.config/version-diff/projects.json`.
- **`/p/<folder-name>/`** is that project's report.

To have it always there, without starting it from a project:

```bash
npm install -g @holithemes/version-diff   # once: the server runs outside any project
version-diff server --install             # macOS: starts it at login, and now
```

- `version-diff server` runs it in the terminal instead (Ctrl+C stops it). `--port <n>` changes 4790 (for `--serve` too).
- `version-diff server --uninstall` removes the login item. The log is `~/Library/Logs/version-diff.log`.
- The server runs its own copy of version-diff for every project, with each project's `versionDiff` settings. After `npm update -g @holithemes/version-diff`, run `--install` again so the login item uses the new copy.
- `--install` is macOS only (launchd). Elsewhere, have your system run `version-diff server` at login.

## Configure

Add a `versionDiff` key to the `package.json` in the folder you run it from. Every field is optional:

```json
"versionDiff": {
  "title": "Click to Chat",
  "production": [
    "click-to-chat.php",
    "readme.txt",
    "new/",
    ":(exclude)*min.js",
    ":(exclude)*.md"
  ],
  "storageKey": "ctc_diff",
  "ledger": "dev/releases.json",
  "reportDir": "dev/reports/version-diff"
}
```

| Field | Default | What it does |
|---|---|---|
| `title` | package.json `name` | Header of the report. |
| `production` | the whole repo minus `dev/`, `tests/`, `e2e/`, dotfiles, `*.md`, `*.min.*`, lock and package files | [Git pathspecs](https://git-scm.com/docs/gitglossary#Documentation/gitglossary.txt-aiddefpathspecapathspec) of the files that ship. Mirror the bundle script. |
| `storageKey` | from the package name | localStorage prefix for theme, view, recent comparisons and the browser's copy of Viewed marks. Give each repo its own: every project shares the server's address. |
| `ledger` | `dev/releases.json` | `{ "releases": [{ "version": "4.48", "commit": "…" }] }`, newest first. Optional. |
| `reportDir` | `dev/reports/version-diff` | Where `--open` writes `index.html`. Add it to `.gitignore`. |

## Server notes

- It listens on `127.0.0.1` only and answers only requests addressed to that host. Refs are validated before they reach git.
- `--no-open` skips opening the browser (with `--serve` and `--open`).
- Stop it with **Ctrl+C**. Ctrl+Z only pauses it, and a paused server keeps the port without answering. If the port is taken by something else, it says so instead of moving: the address is where every project lives.
