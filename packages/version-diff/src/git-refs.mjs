/**
 * Git ref helpers for the version-diff tools: pick the default base (last
 * shipped release), resolve whatever the user typed to a commit, and list
 * branches for the report's compare picker.
 */

import fs from 'fs';
import { execFileSync } from 'child_process';
import { config } from './config.mjs';

const ROOT_DIR = config.root;

function git(args) {
	try {
		return execFileSync('git', args, { cwd: ROOT_DIR, maxBuffer: 16 * 1024 * 1024, stdio: ['pipe', 'pipe', 'ignore'] })
			.toString()
			.trim();
	} catch {
		return null;
	}
}

function readLedger() {
	try {
		return JSON.parse(fs.readFileSync(config.ledger, 'utf8')).releases || [];
	} catch {
		return [];
	}
}

/** Full sha of a ref, or null if git doesn't know it. */
function commitOf(ref) {
	return git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]);
}

function compareVersionsDesc(a, b) {
	const va = a.split('.').map(Number);
	const vb = b.split('.').map(Number);
	for (let i = 0; i < Math.max(va.length, vb.length); i++) {
		const d = (vb[i] || 0) - (va[i] || 0);
		if (d) return d;
	}
	return 0;
}

/**
 * The last shipped release: the ledger's newest version as a branch (release/<v>
 * or bare <v>, local or origin) or its recorded commit; without a ledger, the
 * highest release/* branch, then main / master. Bare version branches are not
 * guessed without the ledger: they can be releases still being prepared.
 */
export function detectBaseBranch() {
	const latest = readLedger()[0];
	if (latest) {
		const v = latest.version;
		for (const ref of [`release/${v}`, v, `origin/release/${v}`, `origin/${v}`]) {
			if (commitOf(ref)) return ref;
		}
		const sha = latest.commit && commitOf(latest.commit);
		if (sha) return sha.slice(0, 9);
	}

	const names = (git(['for-each-ref', '--format=%(refname:short)', 'refs/heads/release/', 'refs/remotes/origin/release/']) || '')
		.split('\n')
		.filter(Boolean)
		.map((r) => r.replace(/^origin\//, ''));
	const versions = [...new Set(names)].map((r) => r.replace('release/', '')).filter((v) => /^\d+(\.\d+)+$/.test(v)).sort(compareVersionsDesc);
	if (versions.length) return `release/${versions[0]}`;
	return ['main', 'master', 'origin/main', 'origin/master'].find(commitOf) || 'HEAD';
}

export function currentBranch() {
	const name = git(['rev-parse', '--abbrev-ref', 'HEAD']);
	return name && name !== 'HEAD' ? name : 'HEAD';
}

/**
 * Resolve what the user typed. Any branch, tag or sha works as is; a bare
 * version that is not itself a ref (e.g. "4.46") falls back to release/4.46,
 * then origin/release/4.46, then that release's commit in dev/releases.json.
 *
 * @return {{input:string, ref:string, sha:string, via:string}|null}
 */
export function resolveRef(input) {
	if (commitOf(input)) return { input, ref: input, sha: commitOf(input), via: 'git' };

	if (/^\d+(\.\d+)+$/.test(input)) {
		for (const ref of [`release/${input}`, `origin/release/${input}`]) {
			const sha = commitOf(ref);
			if (sha) return { input, ref, sha, via: 'release branch' };
		}
		const row = readLedger().find((r) => r.version === input && r.commit);
		const sha = row && commitOf(row.commit);
		if (sha) return { input, ref: sha.slice(0, 9), sha, via: 'releases.json commit' };
	}

	return null;
}

/** Local branches, newest commit first — for --list and the report's compare picker. */
export function listRefs() {
	const branches = (git(['for-each-ref', '--sort=-committerdate', '--format=%(refname:short)\t%(committerdate:short)', 'refs/heads/']) || '')
		.split('\n')
		.filter(Boolean)
		.map((line) => {
			const [name, date] = line.split('\t');
			return { name, date };
		});
	return branches;
}
