/**
 * One local server for every project: `version-diff server` (from anywhere)
 * or `version-diff --serve` (from a project, which also opens that project).
 *
 *   /                 the projects (registry.mjs) and a box to add a folder
 *   /p/<slug>/        a project's report; ?base=…&head=… picks the pair, and a
 *                     reload picks up new commits and, when head is checked
 *                     out, uncommitted edits too
 *   /p/<slug>/api/…   what that report fetches (commit diffs, whole files,
 *                     Viewed marks)
 *
 * Each project request runs inside withProject(), so the git and report code
 * work on that project. Only listens on 127.0.0.1 and only answers for that
 * address; stops with Ctrl+C (Ctrl+Z only pauses it, and a paused server
 * keeps the port without answering).
 */

import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { generateDiffReport, commitFiles, wholeFileHunks } from './html.mjs';
import { resolveRef, currentBranch, detectBaseBranch } from './git-refs.mjs';
import { writeViewed } from './viewed.mjs';
import { loadProject, withProject, project } from './project.mjs';
import { listProjects, registerProject, forgetProject } from './registry.mjs';

export const DEFAULT_PORT = 4790;

// What a branch / tag / sha looks like; refs reach a shell command in the generator
const SAFE_REF = /^[\w][\w./@^~+-]*$/;
const BODY_LIMIT = 1024 * 1024;

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' })[c]);
const tilde = (p) => (p.startsWith(os.homedir()) ? `~${p.slice(os.homedir().length)}` : p);

const PAGE_STYLE = `body{font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;max-width:720px;margin:56px auto;padding:0 16px;color:#1f2328;background:#fff}
@media (prefers-color-scheme:dark){body{background:#0d1117;color:#e6edf3}a{color:#4493f8}}code{font-size:13px}`;

function errorPage(message, back = './', backLabel = 'Back to the default comparison') {
	return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Version diff</title><style>${PAGE_STYLE}</style></head>
<body><h2>Can't show that</h2><p>${message}</p><p><a href="${back}">${backLabel}</a></p></body></html>`;
}

/**
 * Registered folders with their address. The slug is the folder name, made
 * unique in registry order, so a project keeps its address.
 */
export function projectEntries() {
	const used = new Map();
	return listProjects().map((dir) => {
		const name = path.basename(dir).toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'project';
		const n = (used.get(name) || 0) + 1;
		used.set(name, n);
		return { dir, slug: n > 1 ? `${name}-${n}` : name, p: fs.existsSync(dir) ? loadProject(dir) : null };
	});
}

/** Read a JSON body sent by our own page: JSON only (a page elsewhere would need a preflight this server never answers) and a matching Origin. */
async function ownJson(req) {
	const origin = req.headers.origin;
	if ((origin && origin !== `http://${req.headers.host}`) || !/^application\/json\b/.test(req.headers['content-type'] || '')) return { error: 403 };
	let body = '';
	for await (const chunk of req) {
		body += chunk;
		if (body.length > BODY_LIMIT) return { error: 413 };
	}
	try {
		return { data: JSON.parse(body) };
	} catch (e) {
		return { error: 400 };
	}
}

/* ---------------------------------------------------------------- Home */

function homePage(entries) {
	const rows = entries.map(({ dir, slug, p }) => {
		if (!p) {
			return `<li class="missing"><div class="what"><strong>${escapeHtml(path.basename(dir))}</strong> <em>folder or repo not found</em><span>${escapeHtml(tilde(dir))}</span></div>` +
				`<button type="button" data-forget="${escapeHtml(slug)}">Forget</button></li>`;
		}
		const branch = withProject(p, currentBranch);
		return `<li><a class="what" href="/p/${escapeHtml(slug)}/"><strong>${escapeHtml(p.title)}</strong> <em>${escapeHtml(branch)}</em><span title="${escapeHtml(dir)}">${escapeHtml(tilde(dir))}</span></a>` +
			`<button type="button" class="quiet" data-forget="${escapeHtml(slug)}" title="Remove from this list (it comes back the next time version-diff runs there)">Forget</button></li>`;
	}).join('');
	return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Version diff · projects</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
:root{color-scheme:light dark;--fg:#1f2328;--mute:#59636e;--line:#d1d9e0;--bg:#fff;--soft:#f6f8fa;--blue:#0969da;--red:#d1242f}
@media (prefers-color-scheme:dark){:root{--fg:#e6edf3;--mute:#9198a1;--line:#3d444d;--bg:#0d1117;--soft:#151b23;--blue:#4493f8;--red:#f85149}}
body{font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:var(--bg);color:var(--fg);max-width:720px;margin:56px auto;padding:0 16px}
h1{font-size:20px;margin:0 0 4px}p.sub{color:var(--mute);margin:0 0 20px}
ul{list-style:none;margin:0 0 24px;padding:0;border:1px solid var(--line);border-radius:6px}
li{display:flex;align-items:center;gap:12px;padding:10px 12px 10px 16px;border-top:1px solid var(--line)}li:first-child{border-top:0}
li.empty{color:var(--mute);padding:16px}
.what{flex:1;min-width:0;color:inherit;text-decoration:none}a.what:hover strong{color:var(--blue);text-decoration:underline}
.what em{font-style:normal;font-size:12px;color:var(--mute);margin-left:6px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
.what span{display:block;color:var(--mute);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.missing .what{opacity:.6}
button,input{font:inherit;font-size:13px;border-radius:6px;border:1px solid var(--line);background:var(--soft);color:var(--fg)}
button{padding:4px 12px;cursor:pointer}button.quiet{border-color:transparent;background:none;color:var(--mute)}li:hover button.quiet{border-color:var(--line)}
form{display:flex;gap:8px}input{flex:1;padding:6px 10px;background:var(--bg)}form button{background:var(--blue);border-color:var(--blue);color:#fff}
.msg{color:var(--red);font-size:13px;margin:8px 0 0;min-height:1.5em}code{font-size:12px}
</style></head><body>
<h1>Version diff</h1>
<p class="sub">Every project on this computer. A project joins the list the first time version-diff runs in it, or add its folder here.</p>
<ul>${rows || '<li class="empty">No projects yet. Add a folder below, or run any version-diff command in a project (for example <code>npm run version:diff</code>).</li>'}</ul>
<form id="add"><input name="dir" placeholder="Project folder, e.g. ~/Sites/my-plugin" autocomplete="off" spellcheck="false" required><button type="submit">Add</button></form>
<p class="msg" id="msg"></p>
<script>
const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
	.then((r) => r.json().then((j) => ({ ok: r.ok, ...j })));
document.getElementById('add').addEventListener('submit', (e) => {
	e.preventDefault();
	post('/api/projects', { dir: e.target.dir.value.trim() }).then((r) => {
		if (r.ok) location.href = '/p/' + r.slug + '/';
		else document.getElementById('msg').textContent = r.error || 'Could not add that folder.';
	});
});
document.addEventListener('click', (e) => {
	const b = e.target.closest('[data-forget]');
	if (b) post('/api/forget', { slug: b.dataset.forget }).then(() => location.reload());
});
</script></body></html>`;
}

/** A folder typed on the home page: an existing folder inside a git repo. */
function addFolder(input) {
	if (typeof input !== 'string' || !input || input.length > 4096 || input.includes('\0')) return { error: 'Type a folder path.' };
	const dir = path.resolve(input.replace(/^~(?=$|\/)/, os.homedir()));
	let isDir = false;
	try { isDir = fs.statSync(dir).isDirectory(); } catch (e) { /* missing */ }
	if (!isDir) return { error: `No folder at ${tilde(dir)}.` };
	if (!loadProject(dir)) return { error: `${tilde(dir)} is not in a git repository.` };
	registerProject(dir);
	const entry = projectEntries().find((x) => x.dir === dir);
	return entry ? { slug: entry.slug } : { error: 'Could not save the project list.' };
}

/* -------------------------------------------------------------- Project */

/** Everything under /p/<slug>/, already inside withProject(). */
async function projectRoute(rest, url, req, send) {
	if (rest === 'api/viewed' && req.method === 'POST') {
		const { data, error } = await ownJson(req);
		if (error) return send(error, '{"error":"rejected"}', 'application/json');
		const prefix = data && data.prefix;
		const marks = data && data.marks;
		const ok = typeof prefix === 'string' && prefix.length < 512 && prefix.startsWith(`${project().storageKey}_rev_`) &&
			marks && typeof marks === 'object' && !Array.isArray(marks) &&
			Object.entries(marks).every(([p, v]) => p.length < 4096 && (v === null || /^[0-9a-f]{12}$/.test(v)));
		if (!ok) return send(400, '{"error":"bad request"}', 'application/json');
		try {
			writeViewed(prefix, marks);
			return send(200, '{"ok":true}', 'application/json');
		} catch (e) {
			console.error(e);
			return send(500, '{"error":"could not save"}', 'application/json');
		}
	}
	if (req.method !== 'GET') return send(405, 'Method not allowed', 'text/plain');

	if (rest === 'api/commit') {
		// One commit's own diff, for the report's commit view
		const sha = url.searchParams.get('sha') || '';
		const files = /^[0-9a-f]{7,40}$/i.test(sha) ? commitFiles(sha) : null;
		return files ? send(200, JSON.stringify({ files }), 'application/json') : send(404, '{"error":"unknown commit"}', 'application/json');
	}
	if (rest === 'api/full') {
		// One file whole, before and after, for "Show the whole file"
		const q = url.searchParams;
		const refs = ['base', 'head'].map((r) => { const v = q.get(r) || ''; return SAFE_REF.test(v) ? resolveRef(v) : null; });
		const file = q.get('path') || '';
		const oldPath = q.get('old') || '';
		const okPath = (p) => p && !p.startsWith('-') && !p.includes('\0');
		const hunks = refs[0] && refs[1] && okPath(file) && (!oldPath || okPath(oldPath))
			? wholeFileHunks({ base: refs[0].ref, head: refs[1].ref, direct: q.get('direct') === '1', worktree: q.get('wt') === '1', path: file, oldPath })
			: null;
		return hunks ? send(200, JSON.stringify({ hunks }), 'application/json') : send(404, '{"error":"no such file in this comparison"}', 'application/json');
	}
	if (rest !== '') return send(404, errorPage('No such page.'));

	// No pair asked: the last release against whatever is checked out right now
	const q = url.searchParams;
	const want = { base: q.get('base') || detectBaseBranch(), head: q.get('head') || currentBranch(), direct: q.get('direct') === '1' };
	const refs = {};
	for (const role of ['base', 'head']) {
		const res = SAFE_REF.test(want[role]) ? resolveRef(want[role]) : null;
		if (!res) return send(400, errorPage(`<code>${escapeHtml(want[role])}</code> is not a branch, tag, commit or shipped version.`));
		refs[role] = res.ref;
	}

	const started = Date.now();
	try {
		const worktree = q.get('wt') !== '0';
		const toggle = new URLSearchParams({ base: want.base, head: want.head, direct: want.direct ? '1' : '0' });
		if (worktree) toggle.set('wt', '0');
		const out = generateDiffReport(refs.base, refs.head, { direct: want.direct, write: false, embedCommits: false, embedFull: false, worktree, worktreeToggle: `?${toggle}`, homeUrl: '/' });
		console.log(`  ${project().title}: ${refs.base}${want.direct ? '..' : '...'}${refs.head}: ${out.totalFiles} files (+${out.totalAdd} / -${out.totalDel}) in ${Date.now() - started} ms`);
		return send(200, out.html);
	} catch (e) {
		console.error(e);
		return send(500, errorPage(`The report failed to build: <code>${escapeHtml(e.message)}</code>`));
	}
}

/* --------------------------------------------------------------- Server */

/**
 * @return {Promise<string>} the URL it listens on. Fails when the port is taken:
 *         the address is the one place every project lives, so it doesn't move.
 */
export function startServer(port = DEFAULT_PORT) {
	const server = http.createServer(async (req, res) => {
		const send = (code, body, type = 'text/html; charset=utf-8', extra = {}) => {
			res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', ...extra });
			res.end(body);
		};

		// Only answer for our own address: a page elsewhere can't rebind a hostname onto this port
		if (!/^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host || '')) return send(403, 'Forbidden', 'text/plain');
		const url = new URL(req.url, 'http://127.0.0.1');

		const m = url.pathname.match(/^\/p\/([^/]+)(\/.*)?$/);
		if (m) {
			const entry = projectEntries().find((x) => x.slug === m[1]);
			if (!entry || !entry.p) return send(404, errorPage('No such project here.', '/', 'All projects'));
			// The report's links are relative to its folder
			if (!m[2]) return send(301, '', 'text/plain', { Location: `/p/${entry.slug}/${url.search}` });
			return withProject(entry.p, () => projectRoute(m[2].slice(1), url, req, send));
		}

		if (req.method === 'POST' && (url.pathname === '/api/projects' || url.pathname === '/api/forget')) {
			const { data, error } = await ownJson(req);
			if (error) return send(error, '{"error":"rejected"}', 'application/json');
			if (url.pathname === '/api/forget') {
				const entry = projectEntries().find((x) => x.slug === (data && data.slug));
				if (entry) forgetProject(entry.dir);
				return send(200, '{"ok":true}', 'application/json');
			}
			const out = addFolder(data && data.dir);
			return send(out.error ? 400 : 200, JSON.stringify(out), 'application/json');
		}
		if (req.method !== 'GET') return send(405, 'Method not allowed', 'text/plain');
		if (url.pathname === '/favicon.ico') return send(204, '');
		// So `--serve` can tell this server from something else on the port
		if (url.pathname === '/api/info') return send(200, JSON.stringify({ app: 'version-diff' }), 'application/json');
		if (url.pathname === '/') return send(200, homePage(projectEntries()));
		return send(404, errorPage('No such page.', '/', 'All projects'));
	});

	return new Promise((resolve, reject) => {
		server.on('error', reject);
		server.listen(port, '127.0.0.1', () => resolve(`http://127.0.0.1:${port}/`));
	});
}

/** Is a version-diff server answering on `port`? */
export async function serverRunning(port = DEFAULT_PORT) {
	try {
		const res = await fetch(`http://127.0.0.1:${port}/api/info`, { signal: AbortSignal.timeout(800) });
		return res.ok && (await res.json()).app === 'version-diff';
	} catch (e) {
		return false;
	}
}
