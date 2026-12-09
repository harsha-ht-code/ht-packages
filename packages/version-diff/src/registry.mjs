/**
 * The projects the server lists: every folder version-diff has run in, or that
 * was added on its home page.
 * ~/.config/version-diff/projects.json (or $XDG_CONFIG_HOME): { "projects": ["/abs/dir", …] }.
 */

import fs from 'fs';
import os from 'os';
import path from 'path';

export const REGISTRY_FILE = path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'version-diff', 'projects.json');

export function listProjects() {
	try {
		const list = JSON.parse(fs.readFileSync(REGISTRY_FILE, 'utf8')).projects;
		return Array.isArray(list) ? list.filter((d) => typeof d === 'string') : [];
	} catch (e) {
		return [];
	}
}

function save(list) {
	fs.mkdirSync(path.dirname(REGISTRY_FILE), { recursive: true });
	fs.writeFileSync(`${REGISTRY_FILE}.tmp`, JSON.stringify({ projects: list }, null, '\t'));
	fs.renameSync(`${REGISTRY_FILE}.tmp`, REGISTRY_FILE);
}

/** Add a project folder; writes only when it is new. Never throws: the CLI must not fail over it. */
export function registerProject(dir) {
	try {
		const abs = path.resolve(dir);
		const list = listProjects();
		if (!list.includes(abs)) save([...list, abs]);
		return true;
	} catch (e) {
		return false;
	}
}

export function forgetProject(dir) {
	const list = listProjects();
	if (list.includes(dir)) save(list.filter((d) => d !== dir));
}
