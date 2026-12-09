/**
 * Viewed marks on disk, so they outlive the browser's storage: a server
 * restart on another port, another browser, or a cleared profile keeps them.
 *
 * One JSON file in the repo's git folder (shared by its worktrees, never
 * committed): { "<comparison prefix>": { "<path>": "<diff fingerprint>" } }.
 */

import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { project } from './project.mjs';

// The marks file of each repo, found once: repo root → path ('' when git can't say)
const files = new Map();
function viewedFile() {
	const root = project().root;
	if (!files.has(root)) {
		try {
			const dir = execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: root, stdio: ['pipe', 'pipe', 'ignore'] }).toString().trim();
			files.set(root, path.join(path.resolve(root, dir), 'version-diff', 'viewed.json'));
		} catch (e) {
			files.set(root, '');
		}
	}
	return files.get(root);
}

function readAll() {
	try {
		return JSON.parse(fs.readFileSync(viewedFile(), 'utf8')) || {};
	} catch (e) {
		return {};
	}
}

/** Marks for one comparison: { path: fingerprint }. */
export function readViewed(prefix) {
	const marks = readAll()[prefix];
	return marks && typeof marks === 'object' ? marks : {};
}

/** Apply { path: fingerprint | null } to one comparison (null removes). */
export function writeViewed(prefix, changes) {
	const target = viewedFile();
	if (!target) return false;
	const all = readAll();
	const marks = { ...(all[prefix] || {}) };
	for (const [p, v] of Object.entries(changes)) {
		if (v === null) delete marks[p];
		else marks[p] = String(v);
	}
	if (Object.keys(marks).length) all[prefix] = marks;
	else delete all[prefix];
	fs.mkdirSync(path.dirname(target), { recursive: true });
	// Write then rename, so a crash mid-write can't leave half a file
	fs.writeFileSync(`${target}.tmp`, JSON.stringify(all, null, '\t'));
	fs.renameSync(`${target}.tmp`, target);
	return true;
}
