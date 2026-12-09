/**
 * The HTML report: compares two git refs and renders a self-contained,
 * GitHub-compare-style page of ONLY production files (see settings.mjs): file
 * tree, commits, split / unified diffs with syntax colours, Viewed tracking.
 * The page's CSS and JS live in ../report/ and are inlined here; this file
 * parses git and embeds the data.
 */

import fs from 'fs';
import path from 'path';
import { execSync, execFileSync } from 'child_process';
import { createHash } from 'crypto';
import { fileURLToPath } from 'url';
import { project } from './project.mjs';
import { detectBaseBranch, currentBranch, listRefs } from './git-refs.mjs';
import { readViewed } from './viewed.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Same diff text whatever the user's git config (color.ui=always, diff.noprefix, an external diff tool)
const DIFF_OPTS = '--no-color --no-ext-diff --src-prefix=a/ --dst-prefix=b/';

// Above this, a file report leaves out each commit's own diff (the server fetches them instead)
const COMMIT_EMBED_LIMIT = 3 * 1024 * 1024;
// Same for whole files ("Show the whole file"): the server fetches them per click
const FULL_EMBED_LIMIT = 4 * 1024 * 1024;
// Context lines that cover a whole file: one hunk from the first line to the last
const WHOLE_FILE = '-U100000';

function runGit(command) {
	try {
		return execSync(command, { cwd: project().root, maxBuffer: 64 * 1024 * 1024, stdio: ['pipe', 'pipe', 'ignore'] }).toString();
	} catch (error) {
		return null;
	}
}

/**
 * Production files with edits not yet committed: tracked changes (staged or not)
 * plus new untracked files. Only asked when head is the checked-out branch.
 */
function uncommittedFiles() {
	const tracked = (runGit(`git diff --no-color --name-only HEAD -- ${project().pathspec}`) || '').split('\n').filter(Boolean);
	const untracked = (runGit(`git ls-files --others --exclude-standard -- ${project().pathspec}`) || '').split('\n').filter(Boolean);
	return { tracked, untracked };
}

/** A new untracked file as a diff against nothing (git exits 1 when there is a difference). */
function untrackedDiff(file) {
	const args = ['diff', '--no-index', ...DIFF_OPTS.split(' '), '--', '/dev/null', file];
	try {
		return execFileSync('git', args, { cwd: project().root, maxBuffer: 64 * 1024 * 1024, stdio: ['pipe', 'pipe', 'ignore'] }).toString();
	} catch (e) {
		return e.stdout ? e.stdout.toString() : '';
	}
}

/**
 * The git diff range for a comparison, as one string for runGit. With uncommitted
 * edits included, the diff runs from the fork point (or base, direct) to the working
 * folder; otherwise base...head (since fork) or base..head (direct).
 */
function diffRange(base, head, direct, worktree) {
	const forkPoint = direct ? base : (runGit(`git merge-base '${base}' HEAD`) || '').trim();
	return worktree && forkPoint ? `'${forkPoint}'` : `'${base}'${direct ? '..' : '...'}'${head}'`;
}

function escapeHtml(str) {
	if (!str) return '';
	return str
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#039;');
}

/** A file's status from its diff header, for diffs without --name-status (one commit's). */
function headerStatus(lines) {
	let status = 'M';
	let oldFile = null;
	for (const l of lines) {
		if (l.startsWith('@@')) break;
		if (l.startsWith('new file mode')) status = 'A';
		else if (l.startsWith('deleted file mode')) status = 'D';
		else if (l.startsWith('rename from ')) { status = 'R'; oldFile = l.slice(12); }
	}
	return { status, oldFile };
}

/**
 * Split a unified git diff into files and hunks. Hunk lines stay raw (" ", "+", "-"
 * prefixed): the page pairs them into rows, escapes them and marks word changes only
 * when a file is actually shown, which keeps the embedded data near the raw diff's size.
 */
function parseGitDiff(diffText, statusMap) {
	const files = [];
	if (!diffText || !diffText.trim()) return files;

	for (const chunk of diffText.split(/^diff --git /m).filter(Boolean)) {
		const lines = chunk.split('\n');
		const pathMatch = (lines[0] || '').match(/a\/(.+?)\s+b\/(.+)$/);
		if (!pathMatch) continue;

		const filePath = pathMatch[2];
		const entry = statusMap.get(filePath) || headerStatus(lines);
		const hunks = [];
		let hunk = null;
		let additions = 0;
		let deletions = 0;

		for (let i = 1; i < lines.length; i++) {
			const line = lines[i];
			if (line.startsWith('@@')) {
				hunk = { header: line, lines: [] };
				hunks.push(hunk);
			} else if (hunk && (line[0] === ' ' || line[0] === '+' || line[0] === '-')) {
				// "\ No newline at end of file" and blank trailing lines are skipped
				hunk.lines.push(line);
				if (line[0] === '+') additions++;
				else if (line[0] === '-') deletions++;
			}
		}

		files.push({
			file: filePath,
			oldFile: entry.oldFile,
			status: { A: 'Added', D: 'Deleted', R: 'Renamed', C: 'Copied', T: 'Type changed' }[entry.status[0]] || 'Modified',
			rawStatus: entry.status,
			binary: lines.some((l) => /^Binary files .* differ$/.test(l)),
			additions,
			deletions,
			hunks
		});
	}

	return files;
}

const ASSET_DIR = path.join(__dirname, '../report');

/** Inline a report asset; refuses content that would end its own tag early. */
function readAsset(name, closingTag) {
	const text = fs.readFileSync(path.join(ASSET_DIR, name), 'utf8');
	if (text.toLowerCase().includes(closingTag)) {
		throw new Error(`${name} contains "${closingTag}", which would break the inlined report`);
	}
	return text;
}

/**
 * Branches for the compare picker: release branches first (newest version on
 * top), then the rest by last commit. Release branches are named both ways,
 * release/4.39 (older) and 4.49 (newer); a version with both keeps full names.
 * @return {Array<{n:string, l:string, d:string, r:number}>} name, label, date, is-release
 */
function refData(refs) {
	const ver = (n) => n.replace('release/', '').split('.').map(Number);
	const byVersionDesc = (a, b) => {
		const va = ver(a.name);
		const vb = ver(b.name);
		for (let i = 0; i < Math.max(va.length, vb.length); i++) if ((vb[i] || 0) !== (va[i] || 0)) return (vb[i] || 0) - (va[i] || 0);
		return 0;
	};
	const releases = refs.filter((r) => /^(release\/)?\d+(\.\d+)+$/.test(r.name)).sort(byVersionDesc);
	const labelCount = new Map();
	releases.forEach((r) => { const l = r.name.replace('release/', ''); labelCount.set(l, (labelCount.get(l) || 0) + 1); });
	const label = (n) => (labelCount.get(n.replace('release/', '')) > 1 ? n : n.replace('release/', ''));
	const branches = refs.filter((r) => !releases.includes(r));
	return [
		...releases.map((r) => ({ n: r.name, l: label(r.name), d: r.date, r: 1 })),
		...branches.map((r) => ({ n: r.name, l: r.name, d: r.date, r: 0 }))
	];
}

/**
 * Attach each commit's own production diff as commits[k].x, in one git call.
 * Returns false (and attaches nothing) when it would add more than
 * COMMIT_EMBED_LIMIT to the file.
 */
function embedCommitDiffs(base, head, commits) {
	if (!commits.length) return false;
	const out = runGit(`git log -p --no-merges ${DIFF_OPTS} --format=%x1e%h '${base}'..'${head}' -- ${project().pathspec}`);
	if (!out || out.length > COMMIT_EMBED_LIMIT) return false;
	const byHash = new Map();
	for (const rec of out.split('\x1e').filter((r) => r.trim())) {
		const nl = rec.indexOf('\n');
		byHash.set(rec.slice(0, nl).trim(), parseGitDiff(rec.slice(nl + 1), new Map()).map(toClientFile));
	}
	commits.forEach((c) => { c.x = byHash.get(c.h) || []; });
	return true;
}

/** Files whose whole text adds something to the diff: changed both sides (added / deleted files already show every line). */
const hasTwoSides = (f) => (f.rawStatus[0] === 'M' || f.rawStatus[0] === 'R') && f.hunks.length > 0;

/**
 * Attach each modified file's whole-file diff as f.full, in one git call.
 * Returns false (and attaches nothing) when it would add more than FULL_EMBED_LIMIT.
 */
function embedWholeFiles(range, files) {
	const wanted = files.filter(hasTwoSides);
	if (!wanted.length) return false;
	const paths = wanted.flatMap((f) => (f.oldFile ? [f.oldFile, f.file] : [f.file]));
	const out = runGit(`git diff ${DIFF_OPTS} ${WHOLE_FILE} ${range} -- ${paths.map((p) => `'${p.replace(/'/g, "'\\''")}'`).join(' ')}`);
	if (!out || out.length > FULL_EMBED_LIMIT) return false;
	const byPath = new Map(parseGitDiff(out, new Map()).map((f) => [f.file, f]));
	wanted.forEach((f) => { const w = byPath.get(f.file); if (w) f.full = w.hunks; });
	return true;
}

/**
 * One file's whole-file diff, for the server's /api/full: the same comparison as the
 * report, with every line as context. Null when git can't show it.
 * @param {{base:string, head:string, direct:boolean, worktree:boolean, path:string, oldPath?:string}} q
 */
export function wholeFileHunks(q) {
	// Same rule as the report: the working folder counts only when head is checked out
	// (untracked files are new files, which never ask: their diff is already whole)
	const local = q.worktree && (q.head === currentBranch() || q.head === 'HEAD') ? uncommittedFiles() : null;
	const worktree = Boolean(local && local.tracked.length + local.untracked.length);
	const forkPoint = q.direct ? q.base : (runGit(`git merge-base '${q.base}' HEAD`) || '').trim();
	const range = worktree && forkPoint ? [forkPoint] : [`${q.base}${q.direct ? '..' : '...'}${q.head}`];
	const paths = q.oldPath && q.oldPath !== q.path ? [q.oldPath, q.path] : [q.path];
	let out;
	try {
		out = execFileSync('git', ['diff', ...DIFF_OPTS.split(' '), '-M', WHOLE_FILE, ...range, '--', ...paths], { cwd: project().root, maxBuffer: 64 * 1024 * 1024, stdio: ['pipe', 'pipe', 'ignore'] }).toString();
	} catch (e) {
		return null;
	}
	const f = parseGitDiff(out, new Map()).find((x) => x.file === q.path);
	return f ? f.hunks.map(toClientHunk) : null;
}

/** One commit's own production diff, for the server's /api/commit. */
export function commitFiles(sha) {
	const out = runGit(`git show ${DIFF_OPTS} --format= -p '${sha}' -- ${project().pathspec}`);
	return out === null ? null : parseGitDiff(out, new Map()).map(toClientFile);
}

/**
 * Commits in head that base doesn't have, limited to production paths, each
 * with the indexes of the compared files it touched (for the commit filter).
 */
function getCommits(base, head, pathspecStr, files) {
	const out = runGit(`git log --no-merges --no-color --date=short --format=%x1e%h%x1f%an%x1f%ad%x1f%s --name-only '${base}'..'${head}' -- ${pathspecStr}`) || '';
	const idxByPath = new Map();
	files.forEach((f, i) => {
		idxByPath.set(f.file, i);
		if (f.oldFile) idxByPath.set(f.oldFile, i);
	});
	return out
		.split('\x1e')
		.filter((rec) => rec.trim())
		.map((rec) => {
			const [meta, ...paths] = rec.split('\n');
			const [h, a, d, subject] = meta.split('\x1f');
			const touched = new Set();
			for (const p of paths) {
				const i = idxByPath.get(p.trim());
				if (i !== undefined) touched.add(i);
			}
			return { h, a, d, s: subject, f: [...touched] };
		});
}

const toClientHunk = (h) => ({ hd: h.header, l: h.lines.join('\n') });

/** Compact per-file shape the page renders from (see report.js). */
function toClientFile(f) {
	return {
		p: f.file,
		o: f.oldFile,
		s: f.rawStatus,
		st: f.status,
		a: f.additions,
		d: f.deletions,
		b: f.binary ? 1 : 0,
		sb: f.sameInBase ? 1 : 0,
		h: f.hunks.map(toClientHunk),
		// Whole file, before and after, when embedded (file reports); the server sends it on request
		...(f.full ? { fh: f.full.map(toClientHunk) } : {}),
		// Has a before and an after worth showing whole
		w: hasTwoSides(f) ? 1 : 0,
		// Fingerprint of this diff: a Viewed mark stores it, so a later change re-opens the file
		v: createHash('sha1').update(`${f.rawStatus}\0${f.hunks.map((h) => h.header + '\n' + h.lines.join('\n')).join('\0')}`).digest('hex').slice(0, 12)
	};
}

/**
 * @param {string} baseRef
 * @param {string} headRef
 * @param {{direct?: boolean}} options  direct = two-dot (tree vs tree)
 *        instead of three-dot (head's changes since it forked from base).
 */
export function generateDiffReport(baseRef, headRef, options = {}) {
	const base = baseRef || detectBaseBranch();
	const head = headRef || currentBranch();
	const direct = Boolean(options.direct);
	const pathspecStr = project().pathspec;

	// Head is the checked-out branch: compare the working folder, so edits show before they are committed
	const local = head === currentBranch() || head === 'HEAD' ? uncommittedFiles() : { tracked: [], untracked: [] };
	const pending = local.tracked.length + local.untracked.length;
	const worktree = pending > 0 && options.worktree !== false;
	const range = diffRange(base, head, direct, worktree);

	let rawDiff = runGit(`git diff ${DIFF_OPTS} ${range} -- ${pathspecStr}`) || '';
	if (worktree) rawDiff += local.untracked.map(untrackedDiff).join('');

	// Status per file. Tab-separated; renames/copies are "R075\told\tnew", keyed by the new path
	const nameStatusOutput = runGit(`git diff --no-color --name-status ${range} -- ${pathspecStr}`) || '';
	const statusMap = new Map();
	for (const line of nameStatusOutput.split('\n').filter(Boolean)) {
		const parts = line.split('\t');
		statusMap.set(parts[parts.length - 1], { status: parts[0], oldFile: parts.length > 2 ? parts[1] : null });
	}
	if (worktree) local.untracked.forEach((f) => statusMap.set(f, { status: 'A', oldFile: null }));

	const files = parseGitDiff(rawDiff, statusMap);

	// Since fork, a file can list as changed while base already has the same content
	// (the same fix landed on both branches): flag those against base as it is now
	if (!direct) {
		const nowDiffers = new Set(
			(runGit(`git diff --no-color --name-only '${base}' ${worktree ? '' : `'${head}'`} -- ${pathspecStr}`) || '').split('\n').filter(Boolean)
		);
		if (worktree) local.untracked.forEach((f) => nowDiffers.add(f));
		files.forEach((f) => { f.sameInBase = !nowDiffers.has(f.file); });
	}
	// Whole files (before and after) for "Show the whole file"; skipped when served (fetched per click)
	const fullEmbedded = options.embedFull === false ? false : embedWholeFiles(range, files);
	const commits = getCommits(base, head, pathspecStr, files);
	// Each commit's own diff, for the commit view; skipped when served (fetched per click)
	const embedded = options.embedCommits === false ? false : embedCommitDiffs(base, head, commits);

	const totalAdd = files.reduce((acc, f) => acc + f.additions, 0);
	const totalDel = files.reduce((acc, f) => acc + f.deletions, 0);

	const refs = listRefs();

	const KEY = project().storageKey;
	const storagePrefix = `${KEY}_rev_${base}_${head}${direct ? '_direct' : ''}_`;
	const data = {
		base,
		head,
		direct,
		storageKey: KEY,
		storagePrefix,
		// Viewed marks saved on disk (viewed.mjs); the browser's own copy fills any gap
		viewed: readViewed(storagePrefix),
		files: files.map(toClientFile),
		commits,
		commitDiffs: embedded ? 'embedded' : 'none',
		fullDiffs: fullEmbedded ? 'embedded' : 'none',
		uncommitted: worktree ? [...local.tracked, ...local.untracked] : [],
		refs: refData(refs)
	};
	// "<" escaped so no string in the data can close the <script> element
	const dataJson = JSON.stringify(data).replace(/</g, '\\u003c');

	// Header note on uncommitted edits: shown and counted, or left out (the server links the other way)
	const pendingList = [...local.tracked, ...local.untracked].slice(0, 15).join('\n') + (pending > 15 ? `\n… and ${pending - 15} more` : '');
	const pendingLabel = `${pending} uncommitted ${pending === 1 ? 'file' : 'files'}`;
	const pendingTag = (cls, text, title) =>
		options.worktreeToggle
			? `<a class="${cls}" href="${escapeHtml(options.worktreeToggle)}" title="${escapeHtml(title)}">${text}</a>`
			: `<span class="${cls}" title="${escapeHtml(title)}">${text}</span>`;
	const pendingNote = !pending
		? ''
		: worktree
			? pendingTag('uncommitted-tag', `+ ${pendingLabel}`, `Your working folder is included, so these edits show before they are committed:\n${pendingList}${options.worktreeToggle ? '\n\nClick to show commits only.' : ''}`)
			: pendingTag('uncommitted-tag is-off', `${pendingLabel} not shown`, `Commits only. Not shown:\n${pendingList}${options.worktreeToggle ? '\n\nClick to include them.' : ''}`);

	const rangeTitle = direct
		? 'Direct (two-dot): everything that differs between the two trees'
		: `Since fork (three-dot): only what ${head} changed after it branched from ${base}`;

	const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(base)} ${direct ? '..' : '...'} ${escapeHtml(head)} · Production diff</title>
  <script>
    // Theme before first paint: saved choice, else follow the system
    (function () {
      var pref = 'auto';
      try { pref = localStorage.getItem(${JSON.stringify(`${KEY}_theme`)}) || 'auto'; } catch (e) {}
      var dark = pref === 'dark' || (pref === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
      document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
      document.documentElement.setAttribute('data-theme-pref', pref);
    })();
  </script>
  <style>
${readAsset('report.css', '</style')}
  </style>
</head>
<body>
  <header>
    <div class="header-group">
      ${options.homeUrl ? `<a class="home-link" href="${escapeHtml(options.homeUrl)}" title="All projects"><svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M1.75 1h4.5c.97 0 1.75.78 1.75 1.75v4.5C8 8.22 7.22 9 6.25 9h-4.5C.78 9 0 8.22 0 7.25v-4.5C0 1.78.78 1 1.75 1Zm0 1.5a.25.25 0 0 0-.25.25v4.5c0 .14.11.25.25.25h4.5a.25.25 0 0 0 .25-.25v-4.5a.25.25 0 0 0-.25-.25ZM11.75 1h2.5c.97 0 1.75.78 1.75 1.75v2.5C16 6.22 15.22 7 14.25 7h-2.5C10.78 7 10 6.22 10 5.25v-2.5C10 1.78 10.78 1 11.75 1Zm0 1.5a.25.25 0 0 0-.25.25v2.5c0 .14.11.25.25.25h2.5a.25.25 0 0 0 .25-.25v-2.5a.25.25 0 0 0-.25-.25ZM1.75 11h2.5c.97 0 1.75.78 1.75 1.75v.5C6 14.22 5.22 15 4.25 15h-2.5C.78 15 0 14.22 0 13.25v-.5C0 11.78.78 11 1.75 11Zm0 1.5a.25.25 0 0 0-.25.25v.5c0 .14.11.25.25.25h2.5a.25.25 0 0 0 .25-.25v-.5a.25.25 0 0 0-.25-.25ZM9.75 9h4.5c.97 0 1.75.78 1.75 1.75v2.5c0 .97-.78 1.75-1.75 1.75h-4.5C8.78 15 8 14.22 8 13.25v-2.5C8 9.78 8.78 9 9.75 9Zm0 1.5a.25.25 0 0 0-.25.25v2.5c0 .14.11.25.25.25h4.5a.25.25 0 0 0 .25-.25v-2.5a.25.25 0 0 0-.25-.25Z"/></svg></a>` : ''}
      <div class="brand-title" id="brand-top" title="Back to top">
        <span>${escapeHtml(project().title)}</span>
        <span class="brand-badge">Production diff</span>
      </div>
      <details class="popover compare-picker">
        <summary class="branches-tag" title="${escapeHtml(rangeTitle)}. Click to compare other branches.">
          <span class="ref">${escapeHtml(base)}</span>${direct ? '..' : '...'}<span class="ref">${escapeHtml(head)}</span>
          <span class="range-mode">${direct ? 'direct' : 'since fork'}</span>
          <svg class="icon caret" viewBox="0 0 16 16" aria-hidden="true"><path d="m4.427 7.427 3.396 3.396a.25.25 0 0 0 .354 0l3.396-3.396A.25.25 0 0 0 11.396 7H4.604a.25.25 0 0 0-.177.427Z"/></svg>
        </summary>
        <div class="popover-panel compare-panel">
          <h4>Compare branches</h4>
          <div class="cmp-recent" id="cmp-recent" hidden></div>
          <div class="cmp-row">
            <div class="cmp-field"><span>base</span><div class="ref-pick" id="pick-base"></div></div>
            <span class="cmp-arrow" aria-hidden="true">&larr;</span>
            <div class="cmp-field"><span>compare</span><div class="ref-pick" id="pick-head"></div></div>
            <button type="button" class="btn btn-square" id="cmp-swap" title="Swap base and compare" aria-label="Swap base and compare"><svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M5.22 14.78a.75.75 0 0 0 1.06-1.06L4.56 12h8.69a.75.75 0 0 0 0-1.5H4.56l1.72-1.72a.75.75 0 0 0-1.06-1.06l-3 3a.75.75 0 0 0 0 1.06l3 3Zm5.56-6.5a.75.75 0 1 1-1.06-1.06l1.72-1.72H2.75a.75.75 0 0 1 0-1.5h8.69L9.72 2.28a.75.75 0 0 1 1.06-1.06l3 3a.75.75 0 0 1 0 1.06l-3 3Z"/></svg></button>
          </div>
          <div class="segmented cmp-mode" role="group" aria-label="Range">
            <button type="button" data-cmp-mode="fork">Since fork</button>
            <button type="button" data-cmp-mode="direct">Direct</button>
          </div>
          <p class="cmp-help" id="cmp-help"></p>
          <div class="cmp-live" id="cmp-live" hidden>
            <button class="btn btn-primary cmp-go" id="cmp-go" type="button">Compare</button>
            <a class="btn btn-square cmp-newtab" id="cmp-newtab" target="_blank" rel="noopener" title="Compare in a new tab" aria-label="Compare in a new tab"><svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.75 2h3.5a.75.75 0 0 1 0 1.5h-3.5a.25.25 0 0 0-.25.25v8.5c0 .138.112.25.25.25h8.5a.25.25 0 0 0 .25-.25v-3.5a.75.75 0 0 1 1.5 0v3.5A1.75 1.75 0 0 1 12.25 14h-8.5A1.75 1.75 0 0 1 2 12.25v-8.5C2 2.784 2.784 2 3.75 2Zm6.854-1h4.146a.25.25 0 0 1 .25.25v4.146a.25.25 0 0 1-.427.177L13.03 4.03 9.28 7.78a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042l3.75-3.75-1.543-1.543A.25.25 0 0 1 10.604 1Z"/></svg></a>
          </div>
          <div class="cmp-file" id="cmp-file">
            <div class="cmp-cmd"><code id="cmp-cmd"></code><button class="btn" id="cmp-copy" type="button">Copy</button></div>
            <p class="cmp-note">Paste it in the terminal (plugin folder) and this page regenerates. To switch right here instead, run <code>npx version-diff --serve</code>.</p>
          </div>
        </div>
      </details>
      ${pendingNote}
    </div>

    <div class="header-group">
      <div class="audit-progress" title="Files marked Viewed in this comparison (the server saves them in the repo's .git folder; a file report keeps them in this browser)">
        <span>Viewed <strong id="reviewed-count">0</strong> / ${files.length}</span>
        <div class="progress-bar-bg"><div class="progress-bar-fill" id="progress-bar"></div></div>
        <button class="btn-subtle" id="btn-reset-audit" type="button" title="Clear all Viewed marks">Reset</button>
      </div>
      <button class="btn" id="btn-next-unreviewed" type="button" title="Jump to the next file not yet viewed">Next unviewed <kbd>n</kbd></button>
      <details class="popover settings-menu">
        <summary class="btn btn-square" title="Settings" aria-label="Settings"><svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 0a8.2 8.2 0 0 1 .701.031C9.444.095 9.99.645 10.16 1.29l.288 1.107c.018.066.079.158.212.224.231.114.454.243.668.386.123.082.233.09.299.071l1.103-.303c.644-.176 1.392.021 1.82.63.27.385.506.792.704 1.218.315.675.111 1.422-.364 1.891l-.814.806c-.049.048-.098.147-.088.294.016.257.016.515 0 .772-.01.147.038.246.088.294l.814.806c.475.469.679 1.216.364 1.891a7.977 7.977 0 0 1-.704 1.217c-.428.61-1.176.807-1.82.63l-1.102-.302c-.067-.019-.177-.011-.3.071a5.909 5.909 0 0 1-.668.386c-.133.066-.194.158-.211.224l-.29 1.106c-.168.646-.715 1.196-1.458 1.26a8.006 8.006 0 0 1-1.402 0c-.743-.064-1.289-.614-1.458-1.26l-.289-1.106c-.018-.066-.079-.158-.212-.224a5.738 5.738 0 0 1-.668-.386c-.123-.082-.233-.09-.299-.071l-1.103.303c-.644.176-1.392-.021-1.82-.63a8.12 8.12 0 0 1-.704-1.218c-.315-.675-.111-1.422.363-1.891l.815-.806c.05-.048.098-.147.088-.294a6.214 6.214 0 0 1 0-.772c.01-.147-.038-.246-.088-.294l-.815-.806C.635 6.045.431 5.298.746 4.623a7.92 7.92 0 0 1 .704-1.217c.428-.61 1.176-.807 1.82-.63l1.102.302c.067.019.177.011.3-.071.214-.143.437-.272.668-.386.133-.066.194-.158.211-.224l.29-1.106C6.009.645 6.556.095 7.299.03 7.53.01 7.764 0 8 0Zm-.571 1.525c-.036.003-.108.036-.137.146l-.289 1.105c-.147.561-.549.967-.998 1.189-.173.086-.34.183-.5.29-.417.278-.97.423-1.529.27l-1.103-.303c-.109-.03-.175.016-.195.045-.22.312-.412.644-.573.99-.014.031-.021.11.059.19l.815.806c.411.406.562.957.53 1.456a4.709 4.709 0 0 0 0 .582c.032.499-.119 1.05-.53 1.456l-.815.806c-.081.08-.073.159-.059.19.162.346.353.677.573.989.02.03.085.076.195.046l1.102-.303c.56-.153 1.113-.008 1.53.27.161.107.328.204.501.29.447.222.85.629.997 1.189l.289 1.105c.029.109.101.143.137.146a6.6 6.6 0 0 0 1.142 0c.036-.003.108-.036.137-.146l.289-1.105c.147-.561.549-.967.998-1.189.173-.086.34-.183.5-.29.417-.278.97-.423 1.529-.27l1.103.303c.109.029.175-.016.195-.045.22-.313.411-.644.573-.99.014-.031.021-.11-.059-.19l-.815-.806c-.411-.406-.562-.957-.53-1.456a4.709 4.709 0 0 0 0-.582c-.032-.499.119-1.05.53-1.456l.815-.806c.081-.08.073-.159.059-.19a6.464 6.464 0 0 0-.573-.989c-.02-.03-.085-.076-.195-.046l-1.102.303c-.56.153-1.113.008-1.53-.27a4.44 4.44 0 0 0-.501-.29c-.447-.222-.85-.629-.997-1.189l-.289-1.105c-.029-.11-.101-.143-.137-.146a6.6 6.6 0 0 0-1.142 0ZM11 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM9.5 8a1.5 1.5 0 1 0-3.001.001A1.5 1.5 0 0 0 9.5 8Z"/></svg></summary>
        <div class="popover-panel settings-panel">
          <section>
            <h4>Theme</h4>
            <div class="segmented" role="group" aria-label="Theme">
              <button type="button" data-theme-choice="auto">Auto</button>
              <button type="button" data-theme-choice="light">Light</button>
              <button type="button" data-theme-choice="dark">Dark</button>
            </div>
            <p class="settings-note">Auto follows your system setting.</p>
          </section>
          <section>
            <h4>Keyboard shortcuts</h4>
            <dl class="shortcut-list">
              <dt><kbd>j</kbd> <kbd>k</kbd></dt><dd>Next / previous file</dd>
              <dt><kbd>n</kbd></dt><dd>Next unviewed file</dd>
              <dt><kbd>v</kbd></dt><dd>Mark file viewed</dd>
              <dt><kbd>x</kbd></dt><dd>Collapse / expand file</dd>
              <dt><kbd>s</kbd></dt><dd>Split / unified view</dd>
              <dt><kbd>e</kbd></dt><dd>Whole file / changes only</dd>
              <dt><kbd>t</kbd></dt><dd>Back to top</dd>
              <dt><kbd>/</kbd></dt><dd>Filter files</dd>
              <dt><kbd>c</kbd></dt><dd>Compare other branches</dd>
              <dt><kbd>Esc</kbd></dt><dd>Leave the filter, close menus, clear the commit selection</dd>
            </dl>
          </section>
        </div>
      </details>
    </div>
  </header>

  <div class="app-container">
    <aside class="sidebar">
      <div class="pane-switch" role="tablist" aria-label="Sidebar">
        <button type="button" role="tab" data-pane="files" aria-selected="true">Files <span class="count">${files.length}</span></button>
        <button type="button" role="tab" data-pane="commits" aria-selected="false"${commits.length ? '' : ' hidden'}>Commits <span class="count">${commits.length.toLocaleString()}</span></button>
      </div>

      <div class="sidebar-pane" id="pane-files">
        <div class="sidebar-top">
          <input type="search" id="filter-input" class="search-input" placeholder="Filter files  ( / )" autocomplete="off">
          <div class="audit-tabs">
            <button class="audit-tab active" type="button" data-audit="all">All ${files.length}</button>
            <button class="audit-tab" type="button" data-audit="unreviewed">To view <span id="unreviewed-tab-count">${files.length}</span></button>
            <button class="audit-tab" type="button" data-audit="reviewed">Viewed <span id="reviewed-tab-count">0</span></button>
          </div>
        </div>
        <nav class="file-tree" id="file-list" aria-label="Changed files"></nav>
      </div>

      <div class="sidebar-pane" id="pane-commits" hidden>
        <p class="pane-note">In <code>${escapeHtml(head)}</code>, not in <code>${escapeHtml(base)}</code>. Click a commit to see its changes. Tick the box (or <kbd>&#8984;</kbd>-click) to add more; <kbd>Shift</kbd>-click for a range.</p>
        <p class="pane-note pane-warn" id="commit-mode-note" hidden></p>
        <ul class="commit-list" id="commit-list"></ul>
      </div>
      <div class="sidebar-resizer" id="sidebar-resizer" title="Drag to resize"></div>
    </aside>

    <main class="diff-viewer" id="diff-container">
      <div class="summary-bar">
        <div>
          <span class="summary-text" id="summary-text">Showing <strong>${files.length} changed files</strong> with <strong class="stat-add">${totalAdd.toLocaleString()} additions</strong> and <strong class="stat-del">${totalDel.toLocaleString()} deletions</strong></span>
          <span class="filter-chip" id="commit-chip" hidden><span id="commit-chip-text"></span><button type="button" id="commit-chip-clear" title="Show all files">&times;</button></span>
        </div>
        <div class="summary-actions">
          <div class="segmented" role="group" aria-label="Diff view">
            <button type="button" data-view="split">Split</button>
            <button type="button" data-view="unified">Unified</button>
          </div>
          <button class="btn" id="btn-collapse-toggle" type="button">Collapse all</button>
        </div>
      </div>

      <div id="celebration-banner" class="celebration-banner" hidden>
        <strong>Every production file is viewed</strong>
        <div class="sub">All files between <code>${escapeHtml(base)}</code> and <code>${escapeHtml(head)}</code> are marked Viewed.</div>
      </div>

      <div id="no-match" class="empty-state" hidden>
        <h3>No files match these filters</h3>
        <button class="btn" id="btn-clear-filters" type="button">Clear filters</button>
      </div>

      ${files.length === 0 ? `<div class="empty-state"><h3>No production changes</h3><p>No production files differ between <code>${escapeHtml(base)}</code> and <code>${escapeHtml(head)}</code>.</p></div>` : ''}

      <div id="cards"></div>
      <div id="commit-view" class="commit-view" hidden></div>
    </main>
  </div>

  <button class="btn back-to-top" id="btn-top" type="button" title="Back to top (t)" hidden><svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.47 7.78a.75.75 0 0 1 0-1.06l4-4a.75.75 0 0 1 1.06 0l4 4a.75.75 0 0 1-1.06 1.06L8.75 5.06v7.19a.75.75 0 0 1-1.5 0V5.06L4.53 7.78a.75.75 0 0 1-1.06 0Z"/></svg> Top</button>

  <script type="application/json" id="diff-data">${dataJson}</script>
  <script>
${readAsset('highlight.js', '</script')}
${readAsset('report.js', '</script')}
  </script>
</body>
</html>
`;

	// The server renders per request and leaves the file alone
	const outFile = path.join(project().reportDir, 'index.html');
	if (options.write !== false) {
		fs.mkdirSync(project().reportDir, { recursive: true });
		fs.writeFileSync(outFile, html);
	}

	return {
		file: outFile,
		html,
		base,
		head,
		direct,
		totalFiles: files.length,
		totalAdd,
		totalDel
	};
}
