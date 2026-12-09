/**
 * Local server for the version diff report: `version-diff --serve`.
 *
 * The report file can't run git, so as a file its branch picker ends in a
 * command to paste. Served, the picker just loads /?base=…&head=… and the
 * report is generated for that pair on the spot. A reload picks up new
 * commits and, when head is the checked-out branch, uncommitted edits too.
 * Only listens on 127.0.0.1 and stops with Ctrl+C (Ctrl+Z only pauses it,
 * and a paused server keeps the port without answering).
 */

import http from 'http';
import { generateDiffReport, commitFiles, wholeFileHunks } from './html.mjs';
import { resolveRef, currentBranch } from './git-refs.mjs';
import { writeViewed } from './viewed.mjs';
import { config } from './config.mjs';

// What a branch / tag / sha looks like; refs reach a shell command in the generator
const SAFE_REF = /^[\w][\w./@^~+-]*$/;

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' })[c]);

function errorPage(message) {
	return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Version diff</title>
<style>body{font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;max-width:560px;margin:80px auto;padding:0 16px;color:#1f2328}
@media (prefers-color-scheme:dark){body{background:#0d1117;color:#e6edf3}a{color:#4493f8}}code{font-size:13px}</style></head>
<body><h2>Can't compare that</h2><p>${message}</p><p><a href="/">Back to the default comparison</a></p></body></html>`;
}

const VIEWED_BODY_LIMIT = 1024 * 1024;

/**
 * Save Viewed marks: { prefix, marks: { path: fingerprint | null } }.
 * JSON only, from our own page: a page elsewhere can't send that without a
 * preflight this server never answers, and its Origin would not match.
 */
function saveViewed(req, send) {
	const origin = req.headers.origin;
	if ((origin && origin !== `http://${req.headers.host}`) || !/^application\/json\b/.test(req.headers['content-type'] || '')) {
		return send(403, '{"error":"forbidden"}', 'application/json');
	}
	let body = '';
	req.on('data', (chunk) => {
		body += chunk;
		if (body.length > VIEWED_BODY_LIMIT) req.destroy();
	});
	req.on('end', () => {
		let data;
		try { data = JSON.parse(body); } catch (e) { data = null; }
		const prefix = data && data.prefix;
		const marks = data && data.marks;
		const ok = typeof prefix === 'string' && prefix.length < 512 && prefix.startsWith(`${config.storageKey}_rev_`) &&
			marks && typeof marks === 'object' && !Array.isArray(marks) &&
			Object.entries(marks).every(([p, v]) => p.length < 4096 && (v === null || /^[0-9a-f]{12}$/.test(v)));
		if (!ok) return send(400, '{"error":"bad request"}', 'application/json');
		try {
			writeViewed(prefix, marks);
			send(200, '{"ok":true}', 'application/json');
		} catch (e) {
			console.error(e);
			send(500, '{"error":"could not save"}', 'application/json');
		}
	});
}

/**
 * @param {{base:string, head:string|null, direct:boolean}} defaults  the pair "/" shows;
 *        head null = whichever branch is checked out at the time of the request
 * @param {{idleMinutes?: number}} options  idleMinutes: exit after that long with no request
 *        (the hub starts servers on demand and lets unused ones go)
 * @return {Promise<string>} the URL it listens on
 */
export function startServer(defaults, port = 4790, options = {}) {
	let idleTimer = null;
	const idleMs = (options.idleMinutes || 0) * 60 * 1000;
	const resetIdle = () => {
		if (!idleMs) return;
		clearTimeout(idleTimer);
		idleTimer = setTimeout(() => {
			console.log(`\nUnused for ${options.idleMinutes} minutes: stopping.`);
			process.exit(0);
		}, idleMs);
	};
	resetIdle();

	const server = http.createServer((req, res) => {
		resetIdle();
		const send = (code, body, type = 'text/html; charset=utf-8') => {
			res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
			res.end(body);
		};

		// Only answer for our own address: a page elsewhere can't rebind a hostname onto this port
		if (!/^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host || '')) return send(403, 'Forbidden', 'text/plain');
		const url = new URL(req.url, 'http://127.0.0.1');
		if (url.pathname === '/api/viewed' && req.method === 'POST') return saveViewed(req, send);
		if (req.method !== 'GET') return send(405, 'Method not allowed', 'text/plain');

		if (url.pathname === '/favicon.ico') return send(204, '');
		// Which project this is, so the hub can tell its own server from another one on the port
		if (url.pathname === '/api/info') return send(200, JSON.stringify({ root: config.root, title: config.title }), 'application/json');
		if (url.pathname === '/api/commit') {
			// One commit's own diff, for the report's commit view
			const sha = url.searchParams.get('sha') || '';
			const files = /^[0-9a-f]{7,40}$/i.test(sha) ? commitFiles(sha) : null;
			return files ? send(200, JSON.stringify({ files }), 'application/json') : send(404, '{"error":"unknown commit"}', 'application/json');
		}
		if (url.pathname === '/api/full') {
			// One file whole, before and after, for "Show the whole file"
			const q = url.searchParams;
			const refs = ['base', 'head'].map((r) => { const v = q.get(r) || ''; return SAFE_REF.test(v) ? resolveRef(v) : null; });
			const path = q.get('path') || '';
			const oldPath = q.get('old') || '';
			const okPath = (p) => p && !p.startsWith('-') && !p.includes('\0');
			const hunks = refs[0] && refs[1] && okPath(path) && (!oldPath || okPath(oldPath))
				? wholeFileHunks({ base: refs[0].ref, head: refs[1].ref, direct: q.get('direct') === '1', worktree: q.get('wt') === '1', path, oldPath })
				: null;
			return hunks ? send(200, JSON.stringify({ hunks }), 'application/json') : send(404, '{"error":"no such file in this comparison"}', 'application/json');
		}
		if (url.pathname !== '/') return send(404, errorPage('No such page.'));

		const q = url.searchParams;
		const asked = q.has('base') || q.has('head');
		const want = {
			base: q.get('base') || defaults.base,
			head: q.get('head') || defaults.head || currentBranch(),
			direct: asked ? q.get('direct') === '1' : defaults.direct
		};

		const refs = {};
		for (const role of ['base', 'head']) {
			const input = want[role];
			const res = SAFE_REF.test(input) ? resolveRef(input) : null;
			if (!res) return send(400, errorPage(`<code>${escapeHtml(input)}</code> is not a branch, tag, commit or shipped version.`));
			refs[role] = res.ref;
		}

		const started = Date.now();
		try {
			const worktree = q.get('wt') !== '0';
			const toggle = new URLSearchParams({ base: want.base, head: want.head, direct: want.direct ? '1' : '0' });
			if (worktree) toggle.set('wt', '0');
			const out = generateDiffReport(refs.base, refs.head, { direct: want.direct, write: false, embedCommits: false, embedFull: false, worktree, worktreeToggle: `/?${toggle}` });
			console.log(`  ${refs.base}${want.direct ? '..' : '...'}${refs.head}: ${out.totalFiles} files (+${out.totalAdd} / -${out.totalDel}) in ${Date.now() - started} ms`);
			send(200, out.html);
		} catch (e) {
			console.error(e);
			send(500, errorPage(`The report failed to build: <code>${escapeHtml(e.message)}</code>`));
		}
	});

	// The port is part of the page's origin, and the browser keeps recent comparisons and
	// settings per origin (Viewed marks are on disk): keep it fixed, and only move on when it is taken
	return new Promise((resolve, reject) => {
		let tries = 0;
		server.on('error', (e) => {
			if (e.code === 'EADDRINUSE' && tries++ < 10) server.listen(++port, '127.0.0.1');
			else reject(e);
		});
		server.on('listening', () => {
			if (tries) console.warn(`\n⚠️  Port ${port - tries} is busy, so this runs on ${port}. Recent comparisons and settings are kept per address, so the ones from ${port - tries} won't show here (Viewed marks still do).\n    If an older server was paused with Ctrl+Z, it still holds that port: \`lsof -ti tcp:${port - tries} | xargs kill\` frees it.`);
			resolve(`http://127.0.0.1:${port}/`);
		});
		server.listen(port, '127.0.0.1');
	});
}
