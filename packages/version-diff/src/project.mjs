/**
 * The project the code is working on. The CLI works on the one in its folder
 * (useProject); the server works on many, one per request (withProject), so
 * nothing below the request handler needs a project passed in. Git and report
 * code read it with project().
 */

import { AsyncLocalStorage } from 'async_hooks';
import { readSettings } from './settings.mjs';

const perRequest = new AsyncLocalStorage();
let fallback = null;

/** A project's settings plus what the git code needs, or null when `dir` is not in a git repo. */
export function loadProject(dir) {
	const settings = readSettings(dir);
	if (!settings) return null;
	return {
		...settings,
		dir,
		// The production pathspecs, quoted for a shell command line
		pathspec: settings.production.map((p) => `'${String(p).replace(/'/g, `'\\''`)}'`).join(' ')
	};
}

/** The CLI's project: used whenever no request has set one. */
export function useProject(p) {
	fallback = p;
}

/** Run `fn` (and everything it awaits) against project `p`. */
export function withProject(p, fn) {
	return perRequest.run(p, fn);
}

export function project() {
	const p = perRequest.getStore() || fallback;
	if (!p) throw new Error('version-diff: no project selected');
	return p;
}
