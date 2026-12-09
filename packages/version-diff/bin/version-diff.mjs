#!/usr/bin/env node

/**
 * version-diff: review only the files that ship. Commands and flags: src/cli.mjs
 * (`version-diff --help`); `version-diff hub`: src/hub.mjs. The hub runs outside
 * any project, so it is dispatched before the per-project settings load.
 */

if (process.argv[2] === 'hub') {
	const { runHub } = await import('../src/hub.mjs');
	await runHub(process.argv.slice(3));
} else {
	await import('../src/cli.mjs');
}
