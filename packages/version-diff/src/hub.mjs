/**
 * `version-diff hub`: one page for every project, so no project needs its
 * server started by hand. Projects add themselves (registry.mjs: any
 * version-diff run in a folder). Opening one starts its server on its own
 * port (this package's CLI, run in that folder with --serve), or reuses the
 * one already running there; a server the hub started stops after IDLE
 * minutes unused. `--install` starts the hub at login (macOS launchd).
 *
 * Like the report server it only listens on 127.0.0.1 and only answers for
 * that address; it starts servers only for folders in the registry.
 */

import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn, execFileSync } from 'child_process';
import { createHash } from 'crypto';
import { fileURLToPath } from 'url';
import { readSettings } from './settings.mjs';
import { listProjects, forgetProject, REGISTRY_FILE } from './registry.mjs';

const BIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../bin/version-diff.mjs');
const DEFAULT_PORT = 4780;
const IDLE_MINUTES = 60;
const START_TIMEOUT = 30 * 1000;
const LABEL = 'com.holithemes.version-diff-hub';
const PLIST = path.join(os.homedir(), 'Library', 'LaunchAgents', `${LABEL}.plist`);
const LOG = path.join(os.homedir(), 'Library', 'Logs', 'version-diff-hub.log');

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' })[c]);
const idOf = (dir) => createHash('sha1').update(dir).digest('hex').slice(0, 10);
const tilde = (p) => (p.startsWith(os.homedir()) ? `~${p.slice(os.homedir().length)}` : p);

// Servers this hub started: dir → { proc, url, ready: Promise<string>, log: string[] }
const children = new Map();
// Output of the last server that failed to start, per folder, for the error page
const failed = new Map();

/** Is the version-diff server for `root` answering on `port`? */
async function probe(port, root) {
	try {
		const res = await fetch(`http://127.0.0.1:${port}/api/info`, { signal: AbortSignal.timeout(600) });
		if (!res.ok) return false;
		return (await res.json()).root === root;
	} catch (e) {
		return false;
	}
}

function project(dir) {
	const settings = fs.existsSync(dir) ? readSettings(dir) : null;
	return { dir, id: idOf(dir), settings };
}

async function status(p) {
	const child = children.get(p.dir);
	if (child && child.url) return { state: 'hub', url: child.url };
	if (child) return { state: 'starting' };
	if (p.settings && await probe(p.settings.port, p.settings.root)) return { state: 'running', url: `http://127.0.0.1:${p.settings.port}/` };
	return { state: 'stopped' };
}

/** The project's server address: the running one, or a new one started in its folder. */
function ensureServer(p) {
	const known = children.get(p.dir);
	if (known) return known.ready;
	// Registered before any await, so two clicks start one server
	const entry = { proc: null, url: null, log: [] };
	children.set(p.dir, entry);
	entry.ready = (async () => {
		if (await probe(p.settings.port, p.settings.root)) {
			// Started outside the hub (npm run version:diff:serve): use it, don't own it
			children.delete(p.dir);
			return `http://127.0.0.1:${p.settings.port}/`;
		}
		const url = await new Promise((resolve, reject) => {
			const proc = spawn(process.execPath, [BIN, '--serve', '--no-open', '--idle', String(IDLE_MINUTES)], { cwd: p.dir, stdio: ['ignore', 'pipe', 'pipe'] });
			entry.proc = proc;
			const timer = setTimeout(() => { failed.set(p.dir, entry.log.join('\n')); proc.kill(); reject(new Error('it did not start in time')); }, START_TIMEOUT);
			// Keep reading: a full pipe would stall the server
			const take = (chunk) => {
				for (const line of chunk.toString().split('\n').filter(Boolean)) {
					entry.log.push(line);
					if (entry.log.length > 40) entry.log.shift();
					const m = !entry.url && line.match(/on (http:\/\/127\.0\.0\.1:\d+\/)/);
					if (m) { entry.url = m[1]; clearTimeout(timer); resolve(entry.url); }
				}
			};
			proc.stdout.on('data', take);
			proc.stderr.on('data', take);
			proc.on('exit', (code) => {
				clearTimeout(timer);
				if (children.get(p.dir) === entry) children.delete(p.dir);
				if (entry.url) console.log(`${p.settings.title}: server stopped`);
				else { failed.set(p.dir, entry.log.join('\n')); reject(new Error(`it exited (${code})`)); }
			});
		});
		console.log(`${p.settings.title}: server on ${url}`);
		return url;
	})();
	return entry.ready;
}

function page(rows) {
	const body = rows.length
		? rows.map(({ p, s }) => {
			const title = p.settings ? p.settings.title : path.basename(p.dir);
			const state = !p.settings ? 'missing' : s.state;
			// The real port: a server moves on when its own is taken
			const at = s.url ? `:${new URL(s.url).port}` : p.settings ? `:${p.settings.port}` : '';
			const label = { hub: `Running on ${at}`, running: `Running on ${at} (started outside the hub)`, starting: 'Starting…', stopped: 'Stopped', missing: 'Folder or repo not found' }[state];
			const actions = !p.settings
				? `<button type="button" data-forget="${p.id}">Forget</button>`
				: `<a class="open" href="/open?id=${p.id}">Open</a>${state === 'hub' ? ` <button type="button" data-stop="${p.id}">Stop</button>` : ''}`;
			return `<li class="${state}"><span class="dot" title="${escapeHtml(label)}"></span>` +
				`<div class="what"><strong>${escapeHtml(title)}</strong> <em>${escapeHtml(label)}</em><span title="${escapeHtml(p.dir)}">${escapeHtml(tilde(p.dir))}</span></div>` +
				`<div class="act">${actions}</div></li>`;
		}).join('')
		: `<li class="empty">No projects yet. Run any version-diff command in a project once (for example <code>npm run version:diff</code>) and it shows here.</li>`;
	return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Version diff · projects</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
:root{color-scheme:light dark;--fg:#1f2328;--mute:#59636e;--line:#d1d9e0;--bg:#fff;--soft:#f6f8fa;--blue:#0969da;--green:#1a7f37}
@media (prefers-color-scheme:dark){:root{--fg:#e6edf3;--mute:#9198a1;--line:#3d444d;--bg:#0d1117;--soft:#151b23;--blue:#4493f8;--green:#3fb950}}
body{font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:var(--bg);color:var(--fg);max-width:720px;margin:56px auto;padding:0 16px}
h1{font-size:20px;margin:0 0 4px}p.sub{color:var(--mute);margin:0 0 20px}
ul{list-style:none;margin:0;padding:0;border:1px solid var(--line);border-radius:6px}
li{display:flex;align-items:center;gap:12px;padding:12px 16px;border-top:1px solid var(--line)}li:first-child{border-top:0}
li.empty{color:var(--mute)}.what{flex:1;min-width:0}.what span{display:block;color:var(--mute);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.what em{font-style:normal;color:var(--mute);font-size:12px;margin-left:6px}
.dot{width:8px;height:8px;border-radius:50%;background:var(--line);flex:none}.hub .dot,.running .dot{background:var(--green)}.missing .what{opacity:.6}
.act{display:flex;gap:8px}a.open,button{font:inherit;font-size:13px;padding:4px 12px;border-radius:6px;border:1px solid var(--line);background:var(--soft);color:var(--fg);cursor:pointer;text-decoration:none}
a.open{background:var(--blue);border-color:var(--blue);color:#fff}code{font-size:12px}
</style></head><body>
<h1>Version diff</h1>
<p class="sub">Open a project and its server starts on its own port; one the hub started stops after ${IDLE_MINUTES} minutes unused.</p>
<ul>${body}</ul>
<script>
document.addEventListener('click', (e) => {
	const b = e.target.closest('[data-stop],[data-forget]');
	if (!b) return;
	const action = b.dataset.stop ? 'stop' : 'forget';
	if (action === 'forget' && !confirm('Remove this project from the list? It comes back the next time version-diff runs in it.')) return;
	fetch('/api/' + action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: b.dataset.stop || b.dataset.forget }) })
		.then(() => location.reload());
});
</script></body></html>`;
}

function errorPage(title, detail) {
	return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Version diff</title>
<style>body{font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;max-width:640px;margin:80px auto;padding:0 16px;color:#1f2328}
@media (prefers-color-scheme:dark){body{background:#0d1117;color:#e6edf3}a{color:#4493f8}}pre{font-size:12px;white-space:pre-wrap}</style></head>
<body><h2>${escapeHtml(title)}</h2>${detail ? `<pre>${escapeHtml(detail)}</pre>` : ''}<p><a href="/">Back to projects</a></p></body></html>`;
}

function startHub(port) {
	const server = http.createServer(async (req, res) => {
		const send = (code, body, type = 'text/html; charset=utf-8', extra = {}) => {
			res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', ...extra });
			res.end(body);
		};
		if (!/^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host || '')) return send(403, 'Forbidden', 'text/plain');
		const url = new URL(req.url, 'http://127.0.0.1');
		const find = (id) => listProjects().map(project).find((p) => p.id === id);

		if (req.method === 'POST' && (url.pathname === '/api/stop' || url.pathname === '/api/forget')) {
			// JSON from our own page only (same guard as the report server's /api/viewed)
			const origin = req.headers.origin;
			if ((origin && origin !== `http://${req.headers.host}`) || !/^application\/json\b/.test(req.headers['content-type'] || '')) return send(403, '{"error":"forbidden"}', 'application/json');
			let body = '';
			for await (const chunk of req) { body += chunk; if (body.length > 4096) return send(413, '{}', 'application/json'); }
			let id = '';
			try { id = String(JSON.parse(body).id || ''); } catch (e) { /* bad body */ }
			const p = find(id);
			if (!p) return send(404, '{"error":"unknown project"}', 'application/json');
			if (url.pathname === '/api/stop') { const c = children.get(p.dir); if (c && c.proc) c.proc.kill(); }
			else forgetProject(p.dir);
			return send(200, '{"ok":true}', 'application/json');
		}
		if (req.method !== 'GET') return send(405, 'Method not allowed', 'text/plain');
		if (url.pathname === '/favicon.ico') return send(204, '');

		if (url.pathname === '/open') {
			const p = find(url.searchParams.get('id') || '');
			if (!p || !p.settings) return send(404, errorPage('No such project here.'));
			try {
				return send(302, '', 'text/plain', { Location: await ensureServer(p) });
			} catch (e) {
				return send(500, errorPage(`${p.settings.title}: the server did not start (${e.message}).`, failed.get(p.dir) || ''));
			}
		}
		if (url.pathname !== '/') return send(404, errorPage('No such page.'));

		const projects = listProjects().map(project);
		const rows = await Promise.all(projects.map(async (p) => ({ p, s: p.settings ? await status(p) : { state: 'missing' } })));
		send(200, page(rows));
	});

	const stopAll = () => { for (const c of children.values()) if (c.proc) c.proc.kill(); process.exit(0); };
	process.on('SIGINT', stopAll);
	process.on('SIGTERM', stopAll);

	server.on('error', (e) => {
		console.error(e.code === 'EADDRINUSE' ? `✖ Port ${port} is taken (is the hub already running? Open http://127.0.0.1:${port}/).` : `✖ ${e.message}`);
		process.exit(1);
	});
	server.listen(port, '127.0.0.1', () => {
		console.log(`\n🗂  Version diff hub on http://127.0.0.1:${port}/  (${listProjects().length} projects, list: ${tilde(REGISTRY_FILE)}; Ctrl+C to stop)\n`);
	});
}

const plistXml = (args) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>Label</key><string>${LABEL}</string>
	<key>ProgramArguments</key>
	<array>
${args.map((a) => `		<string>${escapeHtml(a)}</string>`).join('\n')}
	</array>
	<key>EnvironmentVariables</key>
	<dict>
		<key>PATH</key><string>${escapeHtml(process.env.PATH || '/usr/bin:/bin:/usr/sbin:/sbin')}</string>
	</dict>
	<key>RunAtLoad</key><true/>
	<key>KeepAlive</key><true/>
	<key>StandardOutPath</key><string>${escapeHtml(LOG)}</string>
	<key>StandardErrorPath</key><string>${escapeHtml(LOG)}</string>
</dict>
</plist>
`;

function launchctl(...args) {
	try {
		execFileSync('launchctl', args, { stdio: ['ignore', 'ignore', 'pipe'] });
		return true;
	} catch (e) {
		return false;
	}
}

function install(port) {
	if (process.platform !== 'darwin') {
		console.log(`--install sets up macOS only. Elsewhere, have your system run this at login:\n  ${process.execPath} ${BIN} hub --port ${port}`);
		return;
	}
	const bin = fs.realpathSync(BIN);
	if (bin.includes(`${path.sep}_npx${path.sep}`)) {
		console.error('✖ This copy runs from the npx cache, which gets cleared. Install it first, then run --install again:\n  npm install -g @holithemes/version-diff');
		process.exit(1);
	}
	const domain = `gui/${process.getuid()}`;
	fs.mkdirSync(path.dirname(PLIST), { recursive: true });
	fs.mkdirSync(path.dirname(LOG), { recursive: true });
	fs.writeFileSync(PLIST, plistXml([process.execPath, bin, 'hub', '--port', String(port)]));
	launchctl('bootout', `${domain}/${LABEL}`);
	if (!launchctl('bootstrap', domain, PLIST)) {
		console.error(`✖ launchctl could not load ${tilde(PLIST)}. Try: launchctl bootstrap ${domain} ${PLIST}`);
		process.exit(1);
	}
	console.log(`✅ The hub starts at login and runs now: http://127.0.0.1:${port}/`);
	console.log(`   Runs: ${tilde(bin)} (with ${process.execPath})`);
	if (bin.includes(`${path.sep}node_modules${path.sep}`) && !bin.includes(`${path.sep}lib${path.sep}node_modules${path.sep}`)) {
		console.log('   That is a project\'s copy: the hub follows that project\'s version. A global install (npm i -g) keeps it separate.');
	}
	console.log(`   Log: ${tilde(LOG)}. Remove: version-diff hub --uninstall`);
}

function uninstall() {
	if (process.platform !== 'darwin') return console.log('--uninstall is for macOS only.');
	launchctl('bootout', `gui/${process.getuid()}/${LABEL}`);
	if (fs.existsSync(PLIST)) fs.unlinkSync(PLIST);
	console.log('✅ The hub no longer starts at login (and is stopped). Servers it started stop with it.');
}

export async function runHub(args) {
	const i = args.indexOf('--port');
	const port = (i > -1 && Number(args[i + 1])) || DEFAULT_PORT;
	if (args.includes('--install')) return install(port);
	if (args.includes('--uninstall')) return uninstall();
	startHub(port);
}
