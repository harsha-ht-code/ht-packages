/**
 * Where the repo is and what it ships. Everything specific to one plugin comes
 * from the "versionDiff" key of the package.json in the folder npm runs from;
 * every field is optional.
 *
 *   "versionDiff": {
 *     "title": "Click to Chat",                 // report header; default: package.json name
 *     "production": ["plugin.php", "inc/", ":(exclude)*.min.js"],  // git pathspecs of shipped files
 *     "storageKey": "ctc_diff",                 // localStorage prefix (Viewed marks, theme, …)
 *     "port": 4790,                             // --serve port; keep it fixed: recent comparisons and settings are saved per address
 *     "ledger": "dev/releases.json",            // { releases: [{ version, commit }] }, newest first
 *     "reportDir": "dev/reports/version-diff"   // where --open writes index.html
 *   }
 */

import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

// Whole repo minus the usual development-only paths
const DEFAULT_PRODUCTION = [
	'.',
	':(exclude)node_modules',
	':(exclude)vendor',
	':(exclude)dev',
	':(exclude)e2e',
	':(exclude)tests',
	':(exclude)test',
	':(exclude).*',
	':(exclude)*.md',
	':(exclude)*.min.js',
	':(exclude)*.min.css',
	':(exclude)package.json',
	':(exclude)package-lock.json',
	':(exclude)composer.json',
	':(exclude)composer.lock'
];

function gitRoot(cwd) {
	try {
		return execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd, stdio: ['pipe', 'pipe', 'ignore'] }).toString().trim();
	} catch {
		return null;
	}
}

function readPackage(dir) {
	try {
		return JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
	} catch {
		return {};
	}
}

function load() {
	const cwd = process.cwd();
	const root = gitRoot(cwd);
	if (!root) {
		console.error('✖ version-diff: not inside a git repository.');
		process.exit(1);
	}
	const pkg = readPackage(cwd);
	const own = pkg.versionDiff || {};
	const name = String(pkg.name || path.basename(root));

	return {
		root,
		title: own.title || name,
		production: Array.isArray(own.production) && own.production.length ? own.production : DEFAULT_PRODUCTION,
		storageKey: (own.storageKey || `${name.replace(/^@[^/]+\//, '').replace(/[^\w]+/g, '_')}_diff`).replace(/[^\w-]/g, '_'),
		port: Number(own.port) || 4790,
		ledger: path.resolve(root, own.ledger || 'dev/releases.json'),
		reportDir: path.resolve(root, own.reportDir || 'dev/reports/version-diff')
	};
}

export const config = load();

/** The production pathspecs, quoted for a shell command line. */
export const PATHSPEC = config.production.map((p) => `'${String(p).replace(/'/g, `'\\''`)}'`).join(' ');
