#!/usr/bin/env node

/**
 * version-diff: review only the files that ship. Project commands and flags:
 * src/cli.mjs (`version-diff --help`). `version-diff server`: the one server for
 * every project (src/server-command.mjs); it runs from any folder, so it is
 * dispatched before a project's settings load.
 */

if (process.argv[2] === 'server') {
	const { runServerCommand } = await import('../src/server-command.mjs');
	await runServerCommand(process.argv.slice(3));
} else {
	await import('../src/cli.mjs');
}
