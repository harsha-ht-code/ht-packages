/**
 * version-diff — compare two git refs and review ONLY the files that ship.
 * Run it from the repo's root (an npm script does that). Settings: the
 * "versionDiff" key in that folder's package.json, see src/settings.mjs.
 *
 *   version-diff [base] [head] [--direct] [--markdown]   list the production files that changed
 *   version-diff --open  [base] [head] [--direct]        HTML report (file), opened in the browser
 *   version-diff --serve [base] [head] [--direct]        this project in the one local server
 *                                                        (started if it isn't running): its branch
 *                                                        picker switches pairs, a reload picks up
 *                                                        new commits and uncommitted edits
 *   version-diff --list                                  branches, newest first
 *   version-diff server [--install | --uninstall]        the one server, from any folder (server-command.mjs)
 *
 * Defaults: base = last shipped release (ledger, else highest release/*),
 * head = the checked-out branch (with --serve: whatever is checked out when the page loads).
 *
 * Range modes:
 *   default   base...head  — what head changed since it forked from base (PR view)
 *   --direct  base..head   — every difference between the two trees, including
 *                            changes that landed on base after the fork
 */

import path from 'path';
import { execSync } from 'child_process';
import { loadProject, useProject } from './project.mjs';
import { detectBaseBranch, currentBranch, resolveRef, listRefs } from './git-refs.mjs';
import { registerProject } from './registry.mjs';

const args = process.argv.slice(2);
const has = (flag) => args.includes(flag);

const config = loadProject(process.cwd());
if (!config) {
	console.error('✖ version-diff: not inside a git repository.');
	process.exit(1);
}
useProject(config);
const PATHSPEC = config.pathspec;
// The server's home page lists every project version-diff has run in
registerProject(process.cwd());

const isMarkdown = has('--markdown');
const isDirect = has('--direct');

const C = { reset: '\x1b[0m', red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m', cyan: '\x1b[36m', bold: '\x1b[1m', dim: '\x1b[2m' };

if (has('--help') || has('-h')) {
	console.log(`version-diff [base] [head] [--direct] [--markdown] | --open | --serve | --list

  (no flag)  production files that changed between base and head
  --open     HTML report → ${path.relative(config.root, config.reportDir)}/index.html
  --serve    this project in the local server, http://127.0.0.1:4790/ (started if it isn't
             running; Ctrl+C stops it). --port <n>: another port; --no-open: no browser
  --list     branches, newest first
  --direct   tree vs tree (base..head) instead of since fork (base...head)

  server     the one server for every project, from any folder: version-diff server
             --port <n>, --install / --uninstall: start it at login (macOS)

Settings: "versionDiff" in package.json (title, production, storageKey, ledger, reportDir).`);
	process.exit(0);
}

function runGit(command) {
	try {
		return execSync(command, { cwd: config.root, maxBuffer: 64 * 1024 * 1024, stdio: ['pipe', 'pipe', 'ignore'] }).toString().trim();
	} catch {
		return null;
	}
}

function openInBrowser(target) {
	const command = process.platform === 'win32' ? 'start ""' : process.platform === 'darwin' ? 'open' : 'xdg-open';
	try {
		execSync(`${command} "${target}"`, { stdio: 'ignore' });
	} catch {
		// No browser to open: the path / URL is printed anyway
	}
}

/**
 * Turn a typed ref into one git can diff, or exit with the reason. The
 * resolution is printed so a surprise (a bare "4.48" branch winning over
 * release/4.48) is visible.
 */
function resolveOrExit(input, role) {
	const res = resolveRef(input);
	if (!res) {
		console.error(`${C.red}✖ Unknown ${role} ref: '${input}'. Not a branch, tag, commit, or shipped version.${C.reset}`);
		console.error('  See branches: version-diff --list');
		process.exit(1);
	}
	if (!isMarkdown) {
		const via = res.ref === input ? '' : ` → ${res.ref} (${res.via})`;
		console.log(`${C.cyan}${role.padEnd(4)}${C.reset} ${input}${via} @ ${res.sha.slice(0, 9)}`);
	}
	return res.ref;
}

const STATUS = { A: 'Added', M: 'Modified', D: 'Deleted', R: 'Renamed', C: 'Copied', T: 'Type changed' };

function parseNameStatus(out) {
	return (out || '').split('\n').filter(Boolean).map((line) => {
		const parts = line.split('\t');
		return { raw: parts[0], status: STATUS[parts[0][0]] || parts[0], file: parts[parts.length - 1] };
	});
}

/** Production files between base and head; the rest only counted. */
function review(base, head, direct) {
	const op = direct ? '..' : '...';
	const range = `'${base}'${op}'${head}'`;
	const mode = direct ? 'direct' : 'since fork';
	const prod = parseNameStatus(runGit(`git diff --no-color --name-status ${range} -- ${PATHSPEC}`));
	const all = parseNameStatus(runGit(`git diff --no-color --name-status ${range}`));
	const other = all.length - prod.length;

	if (isMarkdown) {
		let md = `### ${config.title}: \`${base}\`${op}\`${head}\` (${mode})\n\n`;
		md += `**Production files** (${prod.length}):\n`;
		md += prod.length
			? prod.map((f) => `* ${f.raw[0] === 'A' ? '🟢' : f.raw[0] === 'D' ? '🔴' : '🟡'} **${f.status}**: \`${f.file}\``).join('\n') + '\n'
			: '* ✅ No production changes. Only development files changed.\n';
		md += `\n${other} other changed ${other === 1 ? 'file' : 'files'} (development, tests, build output) not listed.\n`;
		console.log(md);
		return;
	}

	console.log(`\n${C.bold}${C.cyan}${config.title}: ${base}${op}${head} (${mode})${C.reset}`);
	console.log(`\n${C.bold}Production files (${prod.length}):${C.reset}`);
	if (!prod.length) console.log(`  ${C.green}No production changes. Only development files changed.${C.reset}`);
	for (const f of prod) {
		const color = f.raw[0] === 'A' ? C.green : f.raw[0] === 'D' ? C.red : C.yellow;
		console.log(`  [${color}${f.status}${C.reset}] ${f.file}`);
	}
	console.log(`\n${C.dim}${other} other changed ${other === 1 ? 'file' : 'files'} (development, tests, build output) not listed.${C.reset}`);
	console.log(`\nSide by side: ${C.green}npx version-diff --open ${base} ${head}${direct ? ' --direct' : ''}${C.reset}`);
}

if (has('--list')) {
	console.log(`${C.bold}Local branches (newest commit first):${C.reset}`);
	for (const b of listRefs()) console.log(`  ${b.date}  ${b.name}`);
	console.log(`\nDefault base: ${detectBaseBranch()}`);
	process.exit(0);
}

// Flag values, so they aren't taken for refs
const valueOf = (flag) => { const i = args.indexOf(flag); return i > -1 ? args[i + 1] : undefined; };
const positional = args.filter((a, i) => !a.startsWith('-') && args[i - 1] !== '--port');
if (positional.length > 2) {
	console.error(`${C.red}✖ Expected at most two refs (base, head), got: ${positional.join(' ')}${C.reset}`);
	process.exit(1);
}

const base = resolveOrExit(positional[0] || detectBaseBranch(), 'base');
const head = resolveOrExit(positional[1] || currentBranch(), 'head');

if (has('--serve')) {
	// Loaded only here: the server pulls in the report generator
	const { startServer, serverRunning, projectEntries, DEFAULT_PORT } = await import('./server.mjs');
	const port = Number(valueOf('--port')) || DEFAULT_PORT;
	const entry = projectEntries().find((x) => x.dir === process.cwd());
	if (!entry) {
		console.error(`${C.red}✖ Could not add this folder to the project list.${C.reset}`);
		process.exit(1);
	}
	// Refs typed: open that pair. None: the page follows whatever is checked out when it loads
	const q = new URLSearchParams();
	if (positional[0]) q.set('base', base);
	if (positional[1]) q.set('head', head);
	if (isDirect) q.set('direct', '1');
	const page = (root) => `${root}p/${entry.slug}/${String(q) ? `?${q}` : ''}`;
	const show = (url) => {
		if (!has('--no-open')) openInBrowser(url);
	};
	if (await serverRunning(port)) {
		const url = page(`http://127.0.0.1:${port}/`);
		console.log(`\n🌐 Already running: ${url}\n`);
		show(url);
	} else {
		startServer(port)
			.then((root) => {
				console.log(`\n🌐 Version diff on ${page(root)}  (every project: ${root}; Ctrl+C to stop)\n`);
				show(page(root));
			})
			.catch((e) => {
				console.error(`${C.red}✖ Could not start the server: ${e.code === 'EADDRINUSE' ? `port ${port} is taken by something else (an older version-diff?). Stop it, or use --port.` : e.message}${C.reset}`);
				process.exit(1);
			});
	}
} else if (has('--open')) {
	const { generateDiffReport } = await import('./html.mjs');
	const res = generateDiffReport(base, head, { direct: isDirect });
	console.log(`\n✅ Production diff: ${res.totalFiles} files (+${res.totalAdd} / -${res.totalDel})`);
	console.log(`📄 Report: ${path.relative(config.root, res.file)}\n`);
	if (!has('--no-open')) openInBrowser(res.file);
} else {
	review(base, head, isDirect);
}
