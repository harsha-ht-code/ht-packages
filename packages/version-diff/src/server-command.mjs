/**
 * `version-diff server`: the one server for every project, run from anywhere.
 * `--install` makes macOS start it at login (a launchd agent that restarts it
 * if it stops), `--uninstall` removes that.
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import { startServer, DEFAULT_PORT } from './server.mjs';
import { listProjects, REGISTRY_FILE } from './registry.mjs';

const BIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../bin/version-diff.mjs');
const LABEL = 'com.holithemes.version-diff';
const PLIST = path.join(os.homedir(), 'Library', 'LaunchAgents', `${LABEL}.plist`);
const LOG = path.join(os.homedir(), 'Library', 'Logs', 'version-diff.log');

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' })[c]);
const tilde = (p) => (p.startsWith(os.homedir()) ? `~${p.slice(os.homedir().length)}` : p);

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
		console.log(`--install sets up macOS only. Elsewhere, have your system run this at login:\n  ${process.execPath} ${BIN} server --port ${port}`);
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
	fs.writeFileSync(PLIST, plistXml([process.execPath, bin, 'server', '--port', String(port)]));
	launchctl('bootout', `${domain}/${LABEL}`);
	if (!launchctl('bootstrap', domain, PLIST)) {
		console.error(`✖ launchctl could not load ${tilde(PLIST)}. Try: launchctl bootstrap ${domain} ${PLIST}`);
		process.exit(1);
	}
	console.log(`✅ The server starts at login and runs now: http://127.0.0.1:${port}/`);
	console.log(`   Runs: ${tilde(bin)} (with ${process.execPath})`);
	if (bin.includes(`${path.sep}node_modules${path.sep}`) && !bin.includes(`${path.sep}lib${path.sep}node_modules${path.sep}`)) {
		console.log('   That is a project\'s copy: the server follows that project\'s version. A global install (npm i -g) keeps it separate.');
	}
	console.log(`   Log: ${tilde(LOG)}. Remove: version-diff server --uninstall`);
}

function uninstall() {
	if (process.platform !== 'darwin') return console.log('--uninstall is for macOS only.');
	launchctl('bootout', `gui/${process.getuid()}/${LABEL}`);
	if (fs.existsSync(PLIST)) fs.unlinkSync(PLIST);
	console.log('✅ The server no longer starts at login, and is stopped.');
}

export async function runServerCommand(args) {
	const i = args.indexOf('--port');
	const port = (i > -1 && Number(args[i + 1])) || DEFAULT_PORT;
	if (args.includes('--install')) return install(port);
	if (args.includes('--uninstall')) return uninstall();
	try {
		const url = await startServer(port);
		console.log(`\n🌐 Version diff on ${url}  (${listProjects().length} projects, list: ${tilde(REGISTRY_FILE)}; Ctrl+C to stop)\n`);
	} catch (e) {
		console.error(e.code === 'EADDRINUSE' ? `✖ Port ${port} is taken. If it is version-diff, it is already running: http://127.0.0.1:${port}/` : `✖ ${e.message}`);
		process.exit(1);
	}
}
