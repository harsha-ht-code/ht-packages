/**
 * One project's settings, read without side effects: the CLI reads its own
 * (config.mjs), the hub reads every registered project's.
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

/** Settings of the project in `cwd` (its package.json "versionDiff"), or null outside a git repo. */
export function readSettings(cwd) {
	const root = gitRoot(cwd);
	if (!root) return null;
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
