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

import { readSettings } from './settings.mjs';

function load() {
	const settings = readSettings(process.cwd());
	if (!settings) {
		console.error('✖ version-diff: not inside a git repository.');
		process.exit(1);
	}
	return settings;
}

export const config = load();

/** The production pathspecs, quoted for a shell command line. */
export const PATHSPEC = config.production.map((p) => `'${String(p).replace(/'/g, `'\\''`)}'`).join(' ');
