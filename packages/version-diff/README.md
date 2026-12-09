# @holithemes/version-diff

Review what changed between two releases, **production files only**: the files that ship to users, without tests, dev scripts and build output.

- **Text:** the changed production files, in the terminal or as Markdown.
- **Report:** a GitHub-compare-style page with a file tree, commits, split / unified diffs, a whole-file view (before and after, every line), and "Viewed" marks. With `--serve` the marks are saved in `.git/version-diff/viewed.json`, so a restart, another port or another browser keeps them.
- **Server:** the same page served from `127.0.0.1`. Its branch picker switches pairs on the spot, and a reload picks up new commits and uncommitted edits.
- **Hub:** one page for every project; each server starts when you open it (`version-diff hub --install` runs it at login).

No dependencies, just Node 18+ and git.

[npm](https://www.npmjs.com/package/@holithemes/version-diff) · [Source](https://github.com/holithemes/ht-packages/tree/main/packages/version-diff) · [Changelog](./CHANGELOG.md)

## Install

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
npm run version:diff:serve                # the report from http://127.0.0.1:<port>/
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

## Hub: every project on one page

Working on several projects? Instead of starting each project's server by hand, run one hub:

```bash
npm install -g @holithemes/version-diff   # once: the hub runs outside any project
version-diff hub --install                # macOS: starts the hub at login, and now
```

Then open **http://127.0.0.1:4780/**. It lists every project version-diff has run in (any command, once, adds it to `~/.config/version-diff/projects.json`). **Open** starts that project's server on its own port and takes you there; if the server is already running (say from `npm run version:diff:serve`), it is reused. A server the hub started stops after 60 minutes unused, or with **Stop**.

- `version-diff hub` runs it in the terminal instead (Ctrl+C stops it and the servers it started). `--port <n>` changes 4780.
- `version-diff hub --uninstall` removes the login item. The log is `~/Library/Logs/version-diff-hub.log`.
- The hub runs its own copy of version-diff for every project, with each project's `versionDiff` settings. After `npm update -g @holithemes/version-diff`, run `--install` again so the login item picks up the new copy.
- `--install` is macOS only (launchd). Elsewhere, have your system run `version-diff hub` at login.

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
  "port": 4790,
  "ledger": "dev/releases.json",
  "reportDir": "dev/reports/version-diff"
}
```

| Field | Default | What it does |
|---|---|---|
| `title` | package.json `name` | Header of the report. |
| `production` | the whole repo minus `dev/`, `tests/`, `e2e/`, dotfiles, `*.md`, `*.min.*`, lock and package files | [Git pathspecs](https://git-scm.com/docs/gitglossary#Documentation/gitglossary.txt-aiddefpathspecapathspec) of the files that ship. Mirror the bundle script. |
| `storageKey` | from the package name | localStorage prefix for theme, view, recent comparisons and the browser's copy of Viewed marks. Give each repo its own. |
| `port` | `4790` | Port for `--serve`. Keep it fixed and different per repo: browsers keep recent comparisons and settings per address. |
| `ledger` | `dev/releases.json` | `{ "releases": [{ "version": "4.48", "commit": "…" }] }`, newest first. Optional. |
| `reportDir` | `dev/reports/version-diff` | Where `--open` writes `index.html`. Add it to `.gitignore`. |

## Server notes

- It listens on `127.0.0.1` only and answers only requests addressed to that host. Refs are validated before they reach git.
- `--no-open` skips opening the browser; `--idle <minutes>` stops the server after that long without a request (the hub uses both).
- Stop it with **Ctrl+C**. Ctrl+Z only pauses it, and a paused server keeps the port without answering. If the port is taken, the next free one is used, and the console prints how to free the usual one.
