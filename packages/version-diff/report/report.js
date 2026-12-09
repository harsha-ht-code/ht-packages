/* Version diff report page — inlined into the generated HTML by src/html.mjs.
 *
 * Everything below the header is rendered here from the embedded JSON (#diff-data):
 * the file tree, the commit list, and each file's diff. Diff tables are built only
 * when a card nears the viewport, and rebuilt when switching Split / Unified, so a
 * report with hundreds of files opens instantly.
 *
 * Each hunk arrives as raw unified-diff text ({ hd: "@@ … @@", l: " ctx\n-old\n+new" }).
 * rowsOf() turns it into side-by-side rows once, on first render:
 *   [leftNum, leftHtml, leftType, rightNum, rightHtml, rightType], types ctx | del | add | empty.
 */
(function () {
	'use strict';

	const DATA = JSON.parse(document.getElementById('diff-data').textContent);
	// localStorage prefix, per repo (config storageKey)
	const KEY = DATA.storageKey || 'version_diff';
	const FILES = DATA.files;
	const root = document.documentElement;
	const $ = (id) => document.getElementById(id);
	const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' })[c]);
	const num = (n) => n.toLocaleString();
	// Served by `version-diff --serve` (vs opened as a file)
	const LIVE = location.protocol === 'http:' || location.protocol === 'https:';
	// Since fork lists what head changed after the split; base may have taken the same change since
	const sameTitle = `${DATA.head} changed this file after it split from ${DATA.base}, but ${DATA.base} now has the same content (the change landed on both). Direct mode leaves it out.`;

	const store = {
		get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
		set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } },
		del: (k) => { try { localStorage.removeItem(k); } catch (e) { /* private mode */ } }
	};

	const ICON = {
		chevron: '<svg class="icon" viewBox="0 0 16 16"><path d="M12.78 5.22a.75.75 0 0 1 0 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L3.22 6.28a.75.75 0 0 1 1.06-1.06L8 8.94l3.72-3.72a.75.75 0 0 1 1.06 0Z"/></svg>',
		folder: '<svg class="icon folder-icon" viewBox="0 0 16 16"><path d="M1.75 1A1.75 1.75 0 0 0 0 2.75v10.5C0 14.22.78 15 1.75 15h12.5A1.75 1.75 0 0 0 16 13.25v-8.5A1.75 1.75 0 0 0 14.25 3H7.5a.25.25 0 0 1-.2-.1l-.9-1.2C6.07 1.26 5.55 1 5 1H1.75Z"/></svg>',
		copy: '<svg class="icon" viewBox="0 0 16 16"><path d="M0 6.75C0 5.78.78 5 1.75 5h1.5a.75.75 0 0 1 0 1.5h-1.5a.25.25 0 0 0-.25.25v7.5c0 .14.11.25.25.25h7.5a.25.25 0 0 0 .25-.25v-1.5a.75.75 0 0 1 1.5 0v1.5A1.75 1.75 0 0 1 9.25 16h-7.5A1.75 1.75 0 0 1 0 14.25Z"/><path d="M5 1.75C5 .78 5.78 0 6.75 0h7.5C15.22 0 16 .78 16 1.75v7.5A1.75 1.75 0 0 1 14.25 11h-7.5A1.75 1.75 0 0 1 5 9.25Zm1.75-.25a.25.25 0 0 0-.25.25v7.5c0 .14.11.25.25.25h7.5a.25.25 0 0 0 .25-.25v-7.5a.25.25 0 0 0-.25-.25Z"/></svg>',
		check: '<svg class="icon" viewBox="0 0 16 16"><path d="M13.78 4.22a.75.75 0 0 1 0 1.06l-7.25 7.25a.75.75 0 0 1-1.06 0L2.22 9.28a.75.75 0 0 1 1.06-1.06L6 10.94l6.72-6.72a.75.75 0 0 1 1.06 0Z"/></svg>',
		unfold: '<svg class="icon" viewBox="0 0 16 16"><path d="m8.177.677 2.896 2.896a.25.25 0 0 1-.177.427H8.75v1.25a.75.75 0 0 1-1.5 0V4H5.104a.25.25 0 0 1-.177-.427L7.823.677a.25.25 0 0 1 .354 0ZM7.25 10.75a.75.75 0 0 1 1.5 0V12h2.146a.25.25 0 0 1 .177.427l-2.896 2.896a.25.25 0 0 1-.354 0l-2.896-2.896A.25.25 0 0 1 5.104 12H7.25v-1.25Zm-5-2a.75.75 0 0 0 0-1.5h-.5a.75.75 0 0 0 0 1.5h.5ZM6 8a.75.75 0 0 1-.75.75h-.5a.75.75 0 0 1 0-1.5h.5A.75.75 0 0 1 6 8Zm2.25.75a.75.75 0 0 0 0-1.5h-.5a.75.75 0 0 0 0 1.5h.5ZM12 8a.75.75 0 0 1-.75.75h-.5a.75.75 0 0 1 0-1.5h.5A.75.75 0 0 1 12 8Zm2.25.75a.75.75 0 0 0 0-1.5h-.5a.75.75 0 0 0 0 1.5h.5Z"/></svg>',
		fold: '<svg class="icon" viewBox="0 0 16 16"><path d="M10.896 2H8.75V.75a.75.75 0 0 0-1.5 0V2H5.104a.25.25 0 0 0-.177.427l2.896 2.896a.25.25 0 0 0 .354 0l2.896-2.896A.25.25 0 0 0 10.896 2ZM8.75 15.25a.75.75 0 0 1-1.5 0V14H5.104a.25.25 0 0 1-.177-.427l2.896-2.896a.25.25 0 0 1 .354 0l2.896 2.896a.25.25 0 0 1-.177.427H8.75v1.25Zm-6.5-6.5a.75.75 0 0 0 0-1.5h-.5a.75.75 0 0 0 0 1.5h.5ZM6 8a.75.75 0 0 1-.75.75h-.5a.75.75 0 0 1 0-1.5h.5A.75.75 0 0 1 6 8Zm2.25.75a.75.75 0 0 0 0-1.5h-.5a.75.75 0 0 0 0 1.5h.5ZM12 8a.75.75 0 0 1-.75.75h-.5a.75.75 0 0 1 0-1.5h.5A.75.75 0 0 1 12 8Zm2.25.75a.75.75 0 0 0 0-1.5h-.5a.75.75 0 0 0 0 1.5h.5Z"/></svg>'
	};

	// Above this many changed lines a diff waits behind "Load diff" (deleted files always do)
	const LARGE_DIFF = 400;

	const state = {
		view: store.get(`${KEY}_view`) === 'unified' ? 'unified' : 'split',
		query: '',
		audit: store.get(`${KEY}_audit_mode`) || 'all',
		commits: new Set(), // selected commit indexes; empty = all commits
		commitSummary: '', // summary bar text while the commit view shows
		anchor: -1, // last clicked commit, for Shift-click ranges
		active: -1,
		loaded: new Set(), // deferred diffs the user chose to load
		whole: new Set(), // files shown whole (every line, before and after) instead of changes only
		rendered: new Set() // cards whose table is built for the current view
	};

	const reviewKey = (i) => DATA.storagePrefix + FILES[i].p;
	// A Viewed mark stores the diff's fingerprint; if the file changed since, it no longer counts.
	// Marks live on disk (the server saves them, the report embeds them) and in the browser as a
	// copy: the disk one survives a new port or browser, the browser one covers a file report.
	const saved = DATA.viewed || {};
	const markOf = (i) => saved[FILES[i].p] ?? store.get(reviewKey(i));
	const isReviewed = (i) => markOf(i) === FILES[i].v;
	const isStale = (i) => { const m = markOf(i); return m !== null && m !== FILES[i].v; };

	// Changes waiting to reach the server, sent together (Clear all is one request)
	let unsent = null;
	function saveMark(i, v) {
		const p = FILES[i].p;
		if (v === null) { delete saved[p]; store.del(reviewKey(i)); } else { saved[p] = v; store.set(reviewKey(i), v); }
		if (!LIVE) return;
		if (!unsent) {
			unsent = {};
			setTimeout(() => {
				const marks = unsent;
				unsent = null;
				fetch('/api/viewed', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefix: DATA.storagePrefix, marks }) })
					.then((r) => { if (!r.ok) throw new Error(r.status); })
					.catch((e) => console.warn('Viewed marks were not saved to disk; this browser still has them.', e));
			}, 0);
		}
		unsent[p] = v;
	}
	// Marks this browser has that the disk doesn't (saved before marks went to disk): move them over
	if (LIVE) FILES.forEach((f, i) => { const m = store.get(reviewKey(i)); if (m !== null && saved[f.p] === undefined) saveMark(i, m); });

	/* ------------------------------------------------------------------ Theme */

	// Settings menu: Auto (system) / Light / Dark
	(function () {
		const buttons = [...document.querySelectorAll('[data-theme-choice]')];
		const mq = window.matchMedia('(prefers-color-scheme: dark)');
		let pref = root.getAttribute('data-theme-pref') || 'auto';
		function apply() {
			const dark = pref === 'dark' || (pref === 'auto' && mq.matches);
			root.setAttribute('data-theme', dark ? 'dark' : 'light');
			buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themeChoice === pref)));
		}
		buttons.forEach((b) => b.addEventListener('click', () => {
			pref = b.dataset.themeChoice;
			store.set(`${KEY}_theme`, pref);
			apply();
		}));
		mq.addEventListener('change', () => { if (pref === 'auto') apply(); });
		apply();
	})();

	/* --------------------------------------------------------------- Popovers */

	// One open at a time; outside click or Escape closes
	const popovers = [...document.querySelectorAll('details.popover')];
	function closePopovers(except) {
		popovers.forEach((p) => { if (p !== except) p.open = false; });
	}
	popovers.forEach((p) => {
		p.addEventListener('toggle', () => { if (p.open) closePopovers(p); });
		p.addEventListener('keydown', (e) => {
			if (e.key !== 'Escape') return;
			e.stopPropagation();
			p.open = false;
			p.querySelector('summary').focus();
		});
	});
	document.addEventListener('click', (e) => {
		popovers.forEach((p) => { if (p.open && !p.contains(e.target)) p.open = false; });
	});

	/* ------------------------------------------------------------- Diff tables */

	const HUNK_RE = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

	// The changed middle of a modified line, as [start, end) ranges (common prefix / suffix stay plain)
	function wordDiff(del, add) {
		let start = 0;
		while (start < del.length && start < add.length && del[start] === add[start]) start++;
		let dEnd = del.length - 1;
		let aEnd = add.length - 1;
		while (dEnd >= start && aEnd >= start && del[dEnd] === add[aEnd]) { dEnd--; aEnd--; }
		// Whole line differs: highlighting all of it adds nothing
		if (start === 0 && dEnd === del.length - 1 && aEnd === add.length - 1) return [null, null];
		return [[start, dEnd + 1, 'word-del'], [start, aEnd + 1, 'word-add']];
	}

	/*
	 * Pair each run of removals with the additions that follow it, line by line, then
	 * colour each side in order: the old side reads ctx + removed lines, the new side
	 * ctx + added lines, each with its own tokenizer state (block comments carry over).
	 */
	function rowsOf(h, lang) {
		if (h.rows) return h.rows;
		const m = HUNK_RE.exec(h.hd);
		let o = m ? Number(m[1]) : 0;
		let n = m ? Number(m[2]) : 0;
		const lines = h.l ? h.l.split('\n') : [];
		const raw = []; // [oldNum, oldText, oldMark, oldType, newNum, newText, newMark, newType]
		let i = 0;
		while (i < lines.length) {
			if (lines[i][0] === ' ') {
				const t = lines[i].slice(1);
				raw.push([o++, t, null, 'ctx', n++, t, null, 'ctx']);
				i++;
				continue;
			}
			const dels = [];
			const adds = [];
			while (i < lines.length && (lines[i][0] === '-' || lines[i][0] === '+')) {
				(lines[i][0] === '-' ? dels : adds).push(lines[i].slice(1));
				i++;
			}
			if (!dels.length && !adds.length) { i++; continue; }
			for (let j = 0; j < Math.max(dels.length, adds.length); j++) {
				const d = dels[j];
				const a = adds[j];
				const [dm, am] = d && a ? wordDiff(d, a) : [null, null];
				raw.push([
					d === undefined ? '' : o++, d, dm, d === undefined ? 'empty' : 'del',
					a === undefined ? '' : n++, a, am, a === undefined ? 'empty' : 'add'
				]);
			}
		}

		const left = CtcSyntax.createState();
		const right = CtcSyntax.createState();
		const side = (text, mark, st) => {
			if (text === undefined) return '&nbsp;';
			const tokens = lang ? CtcSyntax.tokenize(text, lang, st) : [];
			return CtcSyntax.paint(text, tokens, mark, esc) || ' ';
		};
		h.rows = raw.map((r) => [r[0], side(r[1], r[2], left), r[3], r[4], side(r[5], r[6], right), r[7]]);
		return h.rows;
	}

	function rowSplit(r) {
		return `<tr class="diff-row"><td class="diff-num ${r[2]}">${r[0]}</td><td class="diff-code left-pane ${r[2]}">${r[1]}</td>` +
			`<td class="diff-num ${r[5]}">${r[3]}</td><td class="diff-code right-pane ${r[5]}">${r[4]}</td></tr>`;
	}

	// Added / deleted files get one full-width pane: the other side would be all stripes
	function rowSingle(r, side) {
		const [n, html, type] = side === 'left' ? [r[0], r[1], r[2]] : [r[3], r[4], r[5]];
		return `<tr class="diff-row"><td class="diff-num ${type}">${n}</td><td class="diff-code ${side}-pane ${type}">${html}</td></tr>`;
	}

	function unifiedLine(oldN, newN, html, type) {
		return `<tr class="diff-row"><td class="diff-num ${type}">${oldN}</td><td class="diff-num ${type}">${newN}</td><td class="diff-code ${type}">${html}</td></tr>`;
	}

	// Unified: each run of changed rows prints all its removals, then all its additions
	function rowsUnified(rows) {
		let out = '';
		let dels = '';
		let adds = '';
		const flush = () => { out += dels + adds; dels = ''; adds = ''; };
		for (const r of rows) {
			if (r[2] === 'ctx') {
				flush();
				out += unifiedLine(r[0], r[3], r[1], 'ctx');
				continue;
			}
			if (r[2] === 'del') dels += unifiedLine(r[0], '', r[1], 'del');
			if (r[5] === 'add') adds += unifiedLine('', r[3], r[4], 'add');
		}
		flush();
		return out;
	}

	function renderTable(f, labels) {
		const single = f.s[0] === 'A' ? 'right' : f.s[0] === 'D' ? 'left' : null;
		const base = `<span class="ref">${esc(labels ? labels.base : DATA.base)}</span>`;
		const head = `<span class="ref">${esc(labels ? labels.head : DATA.head)}</span>`;
		let cols;
		let colgroup;
		let thead;
		let body = '';

		if (single) {
			cols = 2;
			colgroup = '<col class="col-num"><col>';
			thead = single === 'right'
				? `<th colspan="2" class="head-header">New file in ${head}</th>`
				: `<th colspan="2" class="base-header">Deleted &mdash; as it was in ${base}</th>`;
		} else if (state.view === 'unified') {
			cols = 3;
			colgroup = '<col class="col-num"><col class="col-num"><col>';
			thead = `<th colspan="3">${base} &rarr; ${head}</th>`;
		} else {
			cols = 4;
			colgroup = '<col class="col-num"><col><col class="col-num"><col>';
			thead = `<th colspan="2" class="base-header">Base ${base}</th><th colspan="2" class="head-header">Head ${head}</th>`;
		}

		for (const h of f.h) {
			// A whole file is one hunk from line 1: its "@@ … @@" row says nothing
			if (!(f.whole && f.h.length === 1)) body += `<tr class="hunk-row"><td colspan="${cols}">${esc(h.hd)}</td></tr>`;
			const rows = rowsOf(h, f.lang);
			if (single) body += rows.map((r) => rowSingle(r, single)).join('');
			else if (state.view === 'unified') body += rowsUnified(rows);
			else body += rows.map(rowSplit).join('');
		}

		return `<table class="diff-table"><colgroup>${colgroup}</colgroup><thead><tr class="pane-header-row">${thead}</tr></thead><tbody>${body}</tbody></table>`;
	}

	function isDeferred(i) {
		const f = FILES[i];
		if (state.loaded.has(i) || state.whole.has(i) || !f.h.length) return false;
		return f.s[0] === 'D' || f.a + f.d > LARGE_DIFF;
	}

	function renderBody(i) {
		const f = FILES[i];
		const el = $(`body-${i}`);
		if (!f.h.length) {
			const note = f.b ? 'Binary file changed &mdash; not shown.'
				: f.s[0] === 'R' ? 'Renamed without content changes.'
					: 'No text changes (file mode or whitespace only).';
			el.innerHTML = `<div class="diff-note">${note}</div>`;
		} else if (isDeferred(i)) {
			const what = f.s[0] === 'D'
				? `This file was deleted (${num(f.d)} lines).`
				: `Large diff: ${num(f.a + f.d)} changed lines.`;
			el.innerHTML = `<div class="diff-placeholder">${what} <button type="button" class="btn-link" data-load="${i}">Load diff</button>` +
				`<span class="why">Hidden until asked for, to keep the page fast.</span></div>`;
		} else if (state.whole.has(i) && f.fh) {
			// Same file record, whole-file hunks: language and labels stay the same
			el.innerHTML = renderTable({ ...f, h: f.fh, whole: true });
		} else {
			el.innerHTML = renderTable(f);
		}
		state.rendered.add(i);
	}

	/* "Show the whole file": every line, before and after, with the changes marked
	   (GitHub's "Expand all"). Embedded in a file report when small enough; the
	   server sends one file per click. */
	const WHOLE = DATA.fullDiffs === 'embedded' ? 'embedded' : LIVE ? 'live' : 'none';
	const wholeTitle = (on) => (on ? 'Show changes only (e)' : 'Show the whole file, before and after (e)');
	function wholeNote(i, html) {
		const body = $(`body-${i}`);
		const old = body.querySelector('.whole-note');
		if (old) old.remove();
		body.insertAdjacentHTML('afterbegin', `<div class="diff-note whole-note">${html}</div>`);
	}

	async function toggleWhole(i) {
		const f = FILES[i];
		const btn = cards[i].querySelector('.whole-btn');
		if (!f.w || !btn) return;
		const on = !state.whole.has(i);
		cards[i].classList.remove('collapsed');
		if (on && !f.fh) {
			if (WHOLE !== 'live') {
				wholeNote(i, 'This report is too large to carry whole files. Run <code>npx version-diff --serve</code> to see them.');
				return;
			}
			btn.disabled = true;
			try {
				const q = new URLSearchParams({ base: DATA.base, head: DATA.head, path: f.p });
				if (f.o && f.o !== f.p) q.set('old', f.o);
				if (DATA.direct) q.set('direct', '1');
				if (DATA.uncommitted && DATA.uncommitted.length) q.set('wt', '1');
				const res = await fetch(`/api/full?${q}`);
				if (!res.ok) throw new Error('git could not show it');
				f.fh = (await res.json()).hunks;
			} catch (err) {
				wholeNote(i, `Could not load the whole file: ${esc(err.message)}. Is <code>version-diff --serve</code> still running?`);
				return;
			} finally {
				btn.disabled = false;
			}
		}
		on ? state.whole.add(i) : state.whole.delete(i);
		btn.setAttribute('aria-pressed', String(on));
		btn.title = wholeTitle(on);
		btn.innerHTML = on ? ICON.fold : ICON.unfold;
		renderBody(i);
		// Toggled from the sticky header deep in a long file: back to the file's first line
		if (cards[i].getBoundingClientRect().top < viewer.getBoundingClientRect().top) cards[i].scrollIntoView({ block: 'start' });
		syncCollapseLabel();
	}

	// Build tables only as cards approach the viewport
	const lazy = new IntersectionObserver((entries) => {
		for (const e of entries) {
			if (!e.isIntersecting) continue;
			const i = Number(e.target.dataset.idx);
			if (!state.rendered.has(i)) renderBody(i);
		}
	}, { root: $('diff-container'), rootMargin: '1500px 0px' });

	/* -------------------------------------------------------------- Cards */

	function diffstat(f) {
		const total = f.a + f.d;
		const filled = Math.min(5, total);
		const green = total ? Math.round((f.a / total) * filled) : 0;
		let out = '';
		for (let k = 0; k < 5; k++) out += `<i class="${k < green ? 'a' : k < filled ? 'd' : ''}"></i>`;
		return `<span class="diffstat" title="${num(f.a)} additions, ${num(f.d)} deletions">${out}</span>`;
	}

	function delta(f) {
		return (f.a ? `<span class="stat-add">+${num(f.a)}</span>` : '') + (f.d ? `<span class="stat-del">&minus;${num(f.d)}</span>` : '');
	}

	function cardHtml(f, i) {
		const letter = f.s[0];
		const title = f.o && f.o !== f.p
			? `<span class="old-path">${esc(f.o)} &rarr;</span> ${esc(f.p)}`
			: esc(f.p);
		const reviewed = isReviewed(i);
		const stale = isStale(i);
		return `<section class="diff-card${reviewed ? ' reviewed collapsed' : ''}${stale ? ' stale' : ''}" id="diff-${i}" data-idx="${i}">` +
			'<div class="diff-header">' +
			`<button type="button" class="btn-icon collapse-btn" title="Collapse / expand (x)">${ICON.chevron}</button>` +
			`<span class="status-icon ${letter}" title="${esc(f.st)}">${letter}</span>` +
			`<span class="diff-title" title="${esc(f.p)}">${title}</span>` +
			`<button type="button" class="btn-icon copy-path" data-copy="${esc(f.p)}" title="Copy file path">${ICON.copy}</button>` +
			'<span class="spacer"></span>' +
			(f.w ? `<button type="button" class="btn-icon whole-btn" data-whole="${i}" aria-pressed="false" title="${wholeTitle(false)}">${ICON.unfold}</button>` : '') +
			`<span class="file-delta">${delta(f)}</span>${diffstat(f)}` +
			'<span class="stale-label" title="You marked this file Viewed, and its diff has changed since">Changed since last view</span>' +
			(f.sb ? `<span class="same-label" title="${esc(sameTitle)}">Same in ${esc(DATA.base)} now</span>` : '') +
			`<label class="viewed-label" title="Mark reviewed (v)"><input type="checkbox" class="review-check" data-idx="${i}"${reviewed ? ' checked' : ''}> Viewed</label>` +
			'</div>' +
			`<div class="diff-body" id="body-${i}" data-idx="${i}"></div>` +
			'</section>';
	}

	FILES.forEach((f) => { f.lang = CtcSyntax.langOf(f.p); });

	const cardsEl = $('cards');
	cardsEl.innerHTML = FILES.map(cardHtml).join('');
	const cards = FILES.map((f, i) => $(`diff-${i}`));
	cards.forEach((c, i) => lazy.observe($(`body-${i}`)));

	/* ------------------------------------------------------------- File tree */

	// Nested folders, with single-child chains compressed ("new/admin2/assets")
	function buildTree() {
		const top = { dirs: new Map(), files: [] };
		FILES.forEach((f, i) => {
			const parts = f.p.split('/');
			const name = parts.pop();
			let node = top;
			for (const part of parts) {
				if (!node.dirs.has(part)) node.dirs.set(part, { dirs: new Map(), files: [] });
				node = node.dirs.get(part);
			}
			node.files.push({ name, i });
		});

		function compress(name, node) {
			while (node.files.length === 0 && node.dirs.size === 1) {
				const [childName, child] = node.dirs.entries().next().value;
				name += '/' + childName;
				node = child;
			}
			return [name, node];
		}

		let fid = 0;
		const folders = []; // { id, files: [idx...] }
		function render(node, depth) {
			let html = '';
			const dirs = [...node.dirs.entries()].sort((a, b) => a[0].localeCompare(b[0]));
			for (const [rawName, rawNode] of dirs) {
				const [name, dir] = compress(rawName, rawNode);
				const id = fid++;
				const inner = render(dir, depth + 1);
				const files = [];
				(function collect(n) { n.files.forEach((x) => files.push(x.i)); n.dirs.forEach(collect); })(dir);
				folders.push({ id, files });
				html += `<div class="tree-group" id="folder-${id}">` +
					`<div class="tree-row tree-folder" style="--depth:${depth}" data-folder="${id}" title="${esc(name)}">` +
					`<span class="chev">${ICON.chevron}</span>${ICON.folder}<span class="name">${esc(name)}</span></div>` +
					`<div class="tree-children">${inner}</div></div>`;
			}
			node.files.sort((a, b) => a.name.localeCompare(b.name)).forEach(({ name, i }) => {
				const f = FILES[i];
				html += `<a href="#diff-${i}" class="tree-row tree-file${isReviewed(i) ? ' reviewed' : ''}${isStale(i) ? ' stale' : ''}${f.sb ? ' same' : ''}" id="tree-${i}" data-idx="${i}" style="--depth:${depth}" title="${esc(f.p)}${f.sb ? ` (same in ${esc(DATA.base)} now)` : ''}">` +
					`<span class="status-icon ${f.s[0]}">${f.s[0]}</span><span class="name">${esc(name)}</span>` +
					`<span class="reviewed-mark">${ICON.check}</span><span class="file-delta">${delta(f)}</span></a>`;
			});
			return html;
		}

		$('file-list').innerHTML = render(top, 0);
		return folders;
	}

	const folders = buildTree();

	$('file-list').addEventListener('click', (e) => {
		const folder = e.target.closest('.tree-folder');
		if (folder) {
			folder.classList.toggle('closed');
			folder.nextElementSibling.hidden = folder.classList.contains('closed');
			return;
		}
		const file = e.target.closest('.tree-file');
		if (file) {
			e.preventDefault();
			const i = Number(file.dataset.idx);
			if (commitViewOn()) {
				// In the commit view: that file's change in the selected commits, else the full diff
				const card = [...$('commit-view').querySelectorAll('.diff-card')].find((c) => c.dataset.path === FILES[i].p);
				if (card) { card.classList.remove('collapsed'); card.scrollIntoView({ block: 'start' }); flashCard(card); return; }
				clearCommit();
				applyFilters();
			}
			focusCard(i, true);
		}
	});

	/* --------------------------------------------------------------- Commits */

	// Sidebar switch: Files / Commits
	const paneButtons = [...document.querySelectorAll('[data-pane]')];
	function showPane(name) {
		paneButtons.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.pane === name)));
		$('pane-files').hidden = name !== 'files';
		$('pane-commits').hidden = name !== 'commits';
	}
	paneButtons.forEach((b) => b.addEventListener('click', () => showPane(b.dataset.pane)));

	const plural = (n, word) => `${num(n)} ${word}${n === 1 ? '' : 's'}`;
	const dayLabel = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' });

	// "All commits" first (GitHub's "Show all changes"), then commits grouped by day
	function drawCommits() {
		const sel = state.commits;
		let html = `<li class="commit-row commit-all${sel.size ? '' : ' active'}" data-commit="all" role="option" aria-selected="${!sel.size}" tabindex="-1">` +
			'<span class="commit-check" aria-hidden="true"></span><div class="commit-body">' +
			'<div class="commit-subject">All commits</div>' +
			`<div class="commit-meta"><span>${plural(DATA.commits.length, 'commit')} · ${plural(FILES.length, 'file')}</span></div></div></li>`;
		let day = '';
		DATA.commits.forEach((c, k) => {
			if (c.d !== day) { day = c.d; html += `<li class="commit-day" role="presentation">Commits on ${esc(dayLabel(day))}</li>`; }
			const files = c.f.length;
			const on = sel.has(k);
			html += `<li class="commit-row${files ? '' : ' no-files'}${on ? ' active' : ''}" data-commit="${k}" role="option" aria-selected="${on}"${files ? ' tabindex="-1"' : ''} ` +
				`title="${esc(c.s)}${files ? '' : ' (no net change in the compared files)'}">` +
				`<span class="commit-check" aria-hidden="true">${ICON.check}</span><div class="commit-body">` +
				`<div class="commit-subject">${esc(c.s)}</div>` +
				`<div class="commit-meta"><span class="commit-sha" data-sha="${esc(c.h)}" title="Copy ${esc(c.h)}">${esc(c.h)}</span><span>${esc(c.a)}</span>` +
				`<span class="commit-files">${plural(files, 'file')}</span></div></div></li>`;
		});
		const list = $('commit-list');
		const focused = list.contains(document.activeElement) ? document.activeElement.dataset.commit : null;
		list.innerHTML = html;
		// One tab stop for the list (arrows move inside it); redraws keep the focused row
		const keep = (focused && list.querySelector(`[data-commit="${focused}"]`)) || list.querySelector('.commit-row.active') || list.querySelector('.commit-row');
		keep.tabIndex = 0;
		if (focused) keep.focus();
	}

	function selectCommits(next) {
		state.commits = next;
		drawCommits();
		applyFilters();
		drawCommitView();
		$('diff-container').scrollTo({ top: 0 });
	}

	// No Shift-click text selection across rows
	$('commit-list').addEventListener('mousedown', (e) => { if (e.shiftKey) e.preventDefault(); });
	// Keyboard: arrows move, Enter = just this one, Space = add / remove (like its tick box)
	$('commit-list').addEventListener('keydown', (e) => {
		const row = e.target.closest('.commit-row');
		if (!row) return;
		const rows = [...$('commit-list').querySelectorAll('.commit-row[tabindex]')];
		const at = rows.indexOf(row);
		const move = (to) => {
			const r = rows[Math.max(0, Math.min(rows.length - 1, to))];
			rows.forEach((x) => { x.tabIndex = -1; });
			r.tabIndex = 0;
			r.focus();
			r.scrollIntoView({ block: 'nearest' });
		};
		if (e.key === 'ArrowDown') { e.preventDefault(); move(at + 1); }
		else if (e.key === 'ArrowUp') { e.preventDefault(); move(at - 1); }
		else if (e.key === 'Home') { e.preventDefault(); move(0); }
		else if (e.key === 'End') { e.preventDefault(); move(rows.length - 1); }
		else if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			activateRow(row, { shiftKey: e.shiftKey, toggle: e.key === ' ' || e.metaKey || e.ctrlKey });
		}
	});

	$('commit-list').addEventListener('click', (e) => {
		const sha = e.target.closest('[data-sha]');
		if (sha) {
			navigator.clipboard.writeText(sha.dataset.sha).then(() => {
				sha.textContent = 'Copied';
				setTimeout(() => { sha.textContent = sha.dataset.sha; }, 1000);
			});
			return;
		}
		const row = e.target.closest('.commit-row');
		if (row) activateRow(row, { shiftKey: e.shiftKey, toggle: Boolean(e.target.closest('.commit-check')) || e.metaKey || e.ctrlKey });
	});

	function activateRow(row, how) {
		if (row.classList.contains('no-files')) return;
		if (row.dataset.commit === 'all') { state.anchor = -1; selectCommits(new Set()); return; }
		const k = Number(row.dataset.commit);
		let next;
		if (how.shiftKey && state.anchor > -1) {
			// Shift-click: the range from the last clicked commit (commits with no compared files skipped)
			next = new Set();
			const [from, to] = state.anchor < k ? [state.anchor, k] : [k, state.anchor];
			for (let j = from; j <= to; j++) if (DATA.commits[j].f.length) next.add(j);
		} else if (how.toggle) {
			// The tick box, Cmd/Ctrl-click or Space: add or remove this one, keep the rest
			next = new Set(state.commits);
			next.has(k) ? next.delete(k) : next.add(k);
		} else {
			// Plain click: just this commit (again on the only one selected: back to all)
			next = state.commits.size === 1 && state.commits.has(k) ? new Set() : new Set([k]);
		}
		state.anchor = k;
		selectCommits(next);
	}
	drawCommits();

	/* ------------------------------------------------------------ Commit view */

	/* With commits selected, the main column shows what THOSE commits changed, one
	   section per commit, oldest first (GitHub's commit view). The diffs come
	   embedded in the file (small ranges) or from the server (/api/commit). Without
	   either, selecting commits only narrows the file list, as the note says. */
	const COMMIT_DIFFS = DATA.commitDiffs === 'embedded' ? 'embedded' : LIVE ? 'live' : 'none';
	const commitViewOn = () => COMMIT_DIFFS !== 'none' && state.commits.size > 0;
	const commitCache = new Map();
	const commitCards = new Map(); // "k-j" -> { f, labels } for Load diff
	let commitDraw = 0;

	DATA.commits.forEach((c) => { if (c.x) c.x.forEach((f) => { f.lang = CtcSyntax.langOf(f.p); }); });
	if (COMMIT_DIFFS === 'none' && DATA.commits.length) {
		$('commit-mode-note').innerHTML = 'This report is too large to carry each commit\'s own changes, so selecting commits only narrows the file list. Run <code>npx version-diff --serve</code> to see them.';
		$('commit-mode-note').hidden = false;
	}

	async function loadCommit(k) {
		const c = DATA.commits[k];
		if (c.x) return c.x;
		if (commitCache.has(k)) return commitCache.get(k);
		const res = await fetch(`/api/commit?sha=${encodeURIComponent(c.h)}`);
		if (!res.ok) throw new Error(`git could not show ${c.h}`);
		const files = (await res.json()).files;
		files.forEach((f) => { f.lang = CtcSyntax.langOf(f.p); });
		commitCache.set(k, files);
		return files;
	}

	function commitCardHtml(f, key, labels) {
		commitCards.set(key, { f, labels });
		const letter = f.s[0];
		const title = f.o && f.o !== f.p ? `<span class="old-path">${esc(f.o)} &rarr;</span> ${esc(f.p)}` : esc(f.p);
		let body;
		if (!f.h.length) body = `<div class="diff-note">${f.b ? 'Binary file changed &mdash; not shown.' : f.s[0] === 'R' ? 'Renamed without content changes.' : 'No text changes.'}</div>`;
		else if (f.a + f.d > LARGE_DIFF) body = `<div class="diff-placeholder">Large diff: ${num(f.a + f.d)} changed lines. <button type="button" class="btn-link" data-load-commit="${key}">Load diff</button></div>`;
		else body = renderTable(f, labels);
		return `<section class="diff-card" data-path="${esc(f.p)}" data-key="${key}">` +
			'<div class="diff-header">' +
			`<button type="button" class="btn-icon collapse-btn" title="Collapse / expand">${ICON.chevron}</button>` +
			`<span class="status-icon ${letter}" title="${esc(f.st)}">${letter}</span>` +
			`<span class="diff-title" title="${esc(f.p)}">${title}</span>` +
			`<button type="button" class="btn-icon copy-path" data-copy="${esc(f.p)}" title="Copy file path">${ICON.copy}</button>` +
			`<span class="spacer"></span><span class="file-delta">${delta(f)}</span>${diffstat(f)}` +
			`</div><div class="diff-body">${body}</div></section>`;
	}

	async function drawCommitView() {
		const view = $('commit-view');
		const token = ++commitDraw;
		if (!commitViewOn()) {
			view.hidden = true;
			view.innerHTML = '';
			cardsEl.hidden = false;
			state.commitSummary = '';
			return;
		}
		cardsEl.hidden = true;
		view.hidden = false;
		$('no-match').hidden = true;
		const sel = [...state.commits].sort((a, b) => b - a); // oldest first
		if (sel.some((k) => !DATA.commits[k].x && !commitCache.has(k))) view.innerHTML = '<div class="commit-loading">Loading commit changes&hellip;</div>';
		let parts;
		try {
			parts = await Promise.all(sel.map(loadCommit));
		} catch (err) {
			if (token === commitDraw) view.innerHTML = `<div class="empty-state"><h3>Could not load that commit</h3><p>${esc(err.message)}. Is <code>version-diff --serve</code> still running?</p></div>`;
			return;
		}
		if (token !== commitDraw) return;
		commitCards.clear();
		let files = 0;
		let add = 0;
		let del = 0;
		view.innerHTML = sel.map((k, n) => {
			const c = DATA.commits[k];
			const fs = parts[n];
			files += fs.length;
			fs.forEach((f) => { add += f.a; del += f.d; });
			const labels = { base: `${c.h}^`, head: c.h };
			return '<section class="commit-section">' +
				`<div class="commit-section-head"><span class="commit-sha" data-sha="${esc(c.h)}" title="Copy ${esc(c.h)}">${esc(c.h)}</span>` +
				`<strong class="commit-section-subject">${esc(c.s)}</strong>` +
				`<span class="commit-section-meta">${esc(c.a)} &middot; ${esc(c.d)} &middot; ${plural(fs.length, 'file')} ${delta({ a: fs.reduce((t, f) => t + f.a, 0), d: fs.reduce((t, f) => t + f.d, 0) })}</span></div>` +
				(fs.length ? fs.map((f, j) => commitCardHtml(f, `${k}-${j}`, labels)).join('') + '<div class="diff-note filter-note" hidden>No file in this commit matches the filter.</div>' : '<div class="diff-note">No production file changes in this commit.</div>') +
				'</section>';
		}).join('');
		filterCommitView();
		state.commitSummary = `Showing changes in <strong>${plural(sel.length, 'commit')}</strong>: ${plural(files, 'file')} with <strong class="stat-add">${plural(add, 'addition')}</strong> and <strong class="stat-del">${plural(del, 'deletion')}</strong>`;
		$('summary-text').innerHTML = state.commitSummary;
		syncCollapseLabel();
		syncActive();
	}

	// The file filter (/) applies here too; a commit with nothing left shows a line saying so
	function filterCommitView() {
		const q = state.query.toLowerCase();
		$('commit-view').querySelectorAll('.commit-section').forEach((sec) => {
			let left = 0;
			sec.querySelectorAll('.diff-card').forEach((card) => {
				card.hidden = Boolean(q) && !card.dataset.path.toLowerCase().includes(q);
				if (!card.hidden) left++;
			});
			const note = sec.querySelector('.filter-note');
			if (note) note.hidden = !q || left > 0;
		});
	}

	$('commit-view').addEventListener('click', (e) => {
		const load = e.target.closest('[data-load-commit]');
		if (load) {
			const { f, labels } = commitCards.get(load.dataset.loadCommit);
			load.closest('.diff-body').innerHTML = renderTable(f, labels);
			return;
		}
		const sha = e.target.closest('[data-sha]');
		if (sha) navigator.clipboard.writeText(sha.dataset.sha).then(() => {
			sha.textContent = 'Copied';
			setTimeout(() => { sha.textContent = sha.dataset.sha; }, 1000);
		});
	});

	/* --------------------------------------------------------------- Reviewed */

	function updateProgress() {
		let reviewed = 0;
		FILES.forEach((f, i) => { if (isReviewed(i)) reviewed++; });
		const total = FILES.length;
		$('reviewed-count').textContent = reviewed;
		$('progress-bar').style.width = `${total ? Math.round((reviewed / total) * 100) : 0}%`;
		$('unreviewed-tab-count').textContent = total - reviewed;
		$('reviewed-tab-count').textContent = reviewed;
		$('celebration-banner').hidden = !(total > 0 && reviewed === total);
	}

	function setReviewed(i, on) {
		const card = cards[i];
		saveMark(i, on ? FILES[i].v : null);
		card.querySelector('.review-check').checked = on;
		card.classList.toggle('reviewed', on);
		card.classList.remove('stale');
		$(`tree-${i}`).classList.remove('stale');
		card.classList.toggle('collapsed', on);
		$(`tree-${i}`).classList.toggle('reviewed', on);
		updateProgress();
		applyFilters();
		// Collapsing a long file from its sticky header would leave the view far below it
		const viewer = $('diff-container');
		if (on && card.getBoundingClientRect().top < viewer.getBoundingClientRect().top) card.scrollIntoView({ block: 'start' });
	}

	$('btn-reset-audit').addEventListener('click', () => {
		if (!confirm('Clear all reviewed marks for this comparison?')) return;
		FILES.forEach((f, i) => { if (isReviewed(i) || isStale(i)) setReviewed(i, false); });
	});

	/* ---------------------------------------------------------- Card events */

	const viewer = $('diff-container');

	viewer.addEventListener('click', (e) => {
		const load = e.target.closest('[data-load]');
		if (load) {
			const i = Number(load.dataset.load);
			state.loaded.add(i);
			renderBody(i);
			return;
		}
		const whole = e.target.closest('[data-whole]');
		if (whole) { toggleWhole(Number(whole.dataset.whole)); return; }
		const copy = e.target.closest('[data-copy]');
		if (copy) {
			navigator.clipboard.writeText(copy.dataset.copy).then(() => {
				copy.innerHTML = ICON.check;
				setTimeout(() => { copy.innerHTML = ICON.copy; }, 1200);
			});
			return;
		}
		if (e.target.closest('.viewed-label')) return;
		const header = e.target.closest('.diff-header');
		if (header && !window.getSelection().toString()) {
			header.parentElement.classList.toggle('collapsed');
			syncCollapseLabel();
		}
	});

	viewer.addEventListener('change', (e) => {
		if (e.target.classList.contains('review-check')) setReviewed(Number(e.target.dataset.idx), e.target.checked);
	});

	viewer.addEventListener('mousedown', (e) => {
		const table = e.target.closest('.diff-table');
		if (!table) return;
		const cell = e.target.closest('.diff-code');
		table.dataset.select = cell && cell.classList.contains('left-pane') ? 'left'
			: cell && cell.classList.contains('right-pane') ? 'right' : '';
	});

	/* ------------------------------------------------------------ View switch */

	function setView(view) {
		state.view = view;
		store.set(`${KEY}_view`, view);
		document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
		// Rebuild what is built; the rest builds in the new view when it scrolls in
		[...state.rendered].forEach((i) => {
			state.rendered.delete(i);
			const r = $(`body-${i}`).getBoundingClientRect();
			if (r.bottom > -1500 && r.top < window.innerHeight + 1500) renderBody(i);
			else $(`body-${i}`).innerHTML = '';
		});
		// Commit view: rebuild only the tables shown, so folded files and loaded diffs stay as they are
		if (commitViewOn()) {
			$('commit-view').querySelectorAll('.diff-card').forEach((card) => {
				const body = card.querySelector('.diff-body');
				const c = commitCards.get(card.dataset.key);
				if (c && body.querySelector('.diff-table')) body.innerHTML = renderTable(c.f, c.labels);
			});
		}
	}
	document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
	document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === state.view)));

	const collapseBtn = $('btn-collapse-toggle');
	const visible = (i) => !cardsEl.hidden && !cards[i].hidden;
	const shownCards = () => (commitViewOn() ? [...$('commit-view').querySelectorAll('.diff-card')] : cards.filter((c, i) => visible(i)));
	const anyOpen = () => shownCards().some((c) => !c.classList.contains('collapsed'));
	function syncCollapseLabel() { collapseBtn.textContent = anyOpen() ? 'Collapse all' : 'Expand all'; }
	collapseBtn.addEventListener('click', () => {
		const collapse = anyOpen();
		shownCards().forEach((c) => c.classList.toggle('collapsed', collapse));
		syncCollapseLabel();
	});

	/* ---------------------------------------------------------------- Filters */

	const filterInput = $('filter-input');
	const auditTabs = [...document.querySelectorAll('.audit-tab')];

	function applyFilters() {
		const q = state.query.toLowerCase();
		const commitFiles = state.commits.size
			? new Set([...state.commits].flatMap((k) => DATA.commits[k].f))
			: null;
		let shown = 0;
		let add = 0;
		let del = 0;
		let same = 0;
		FILES.forEach((f, i) => {
			const reviewed = isReviewed(i);
			const match = (!q || f.p.toLowerCase().includes(q)) &&
				(state.audit === 'all' || (state.audit === 'reviewed') === reviewed) &&
				(!commitFiles || commitFiles.has(i));
			cards[i].hidden = !match;
			$(`tree-${i}`).hidden = !match;
			if (match) { shown++; add += f.a; del += f.d; if (f.sb) same++; }
		});
		folders.forEach((fo) => { $(`folder-${fo.id}`).hidden = !fo.files.some(visible); });

		const filtered = shown !== FILES.length;
		const sameNote = same ? ` <span class="same-note" title="${esc(sameTitle)}">&middot; ${num(same)} already the same in ${esc(DATA.base)}</span>` : '';
		$('summary-text').innerHTML = (filtered
			? `Showing <strong>${num(shown)} of ${plural(FILES.length, 'file')}</strong> with <strong class="stat-add">${plural(add, 'addition')}</strong> and <strong class="stat-del">${plural(del, 'deletion')}</strong>`
			: `Showing <strong>${plural(FILES.length, 'changed file')}</strong> with <strong class="stat-add">${plural(add, 'addition')}</strong> and <strong class="stat-del">${plural(del, 'deletion')}</strong>`) + sameNote;

		const chip = $('commit-chip');
		chip.hidden = !state.commits.size;
		const what = COMMIT_DIFFS === 'none' ? 'Files touched by' : 'Changes in';
		if (state.commits.size === 1) {
			const c = DATA.commits[[...state.commits][0]];
			$('commit-chip-text').textContent = `${what} ${c.h} · ${c.s}`;
		} else if (state.commits.size) {
			$('commit-chip-text').textContent = `${what} ${plural(state.commits.size, 'commit')}`;
		}
		if (commitViewOn()) {
			$('summary-text').innerHTML = state.commitSummary || 'Loading commit changes&hellip;';
			filterCommitView();
		}

		$('no-match').hidden = !(FILES.length > 0 && shown === 0) || commitViewOn();
		syncCollapseLabel();
		syncActive();
	}

	function setAudit(mode) {
		state.audit = mode;
		store.set(`${KEY}_audit_mode`, mode);
		auditTabs.forEach((t) => t.classList.toggle('active', t.dataset.audit === mode));
	}
	function clearCommit() {
		state.commits = new Set();
		state.anchor = -1;
		drawCommits();
		drawCommitView();
	}
	function clearFilters() {
		filterInput.value = '';
		state.query = '';
		setAudit('all');
		clearCommit();
		applyFilters();
	}

	filterInput.addEventListener('input', () => { state.query = filterInput.value.trim(); applyFilters(); });
	auditTabs.forEach((t) => t.addEventListener('click', () => { setAudit(t.dataset.audit); applyFilters(); }));
	$('btn-clear-filters').addEventListener('click', clearFilters);
	$('commit-chip-clear').addEventListener('click', () => { clearCommit(); applyFilters(); });

	/* ------------------------------------------------------------- Navigation */

	function setActive(i) {
		if (i === state.active) return;
		if (state.active > -1) $(`tree-${state.active}`).classList.remove('active');
		state.active = i;
		if (i < 0) return;
		const item = $(`tree-${i}`);
		item.classList.add('active');
		// Open any closed folder on the way so the active file is findable
		for (let el = item.parentElement; el && el.id !== 'file-list'; el = el.parentElement) {
			if (el.classList.contains('tree-children') && el.hidden) {
				el.hidden = false;
				el.previousElementSibling.classList.remove('closed');
			}
		}
		// At the very top of the page the tree stays at its own top (see toTop)
		if (!state.homing && viewer.scrollTop > 0) item.scrollIntoView({ block: 'nearest' });
	}

	// Going home takes the tree to its top too. The page's first file can sit low in
	// the tree (folders are listed before loose files), so while the page scrolls up
	// the tree must not follow the highlight back down.
	let homingTimer = 0;
	function stopHoming() {
		state.homing = false;
		clearTimeout(homingTimer);
	}

	// Active file = the last shown card whose top has passed the top of the viewer
	function syncActive() {
		if (commitViewOn()) {
			const c = cvCards()[cvTop()];
			const i = c && pathIdx.has(c.dataset.path) ? pathIdx.get(c.dataset.path) : -1;
			setActive(i > -1 && !$(`tree-${i}`).hidden ? i : -1);
			return;
		}
		const y = viewer.scrollTop + 48;
		let idx = -1;
		for (let i = 0; i < cards.length; i++) {
			if (!visible(i)) continue;
			const top = cards[i].offsetTop;
			if (idx === -1 || top <= y) idx = i;
			if (top > y) break;
		}
		setActive(idx);
	}

	const topBtn = $('btn-top');
	const toTop = () => {
		state.homing = true;
		clearTimeout(homingTimer);
		// Ends when the page reaches the top or on a hand scroll; the timer is only a safety net
		homingTimer = setTimeout(stopHoming, 5000);
		viewer.scrollTo({ top: 0, behavior: 'smooth' });
		$('file-list').scrollTo({ top: 0, behavior: 'smooth' });
	};
	// Scrolling by hand mid-way hands the tree back to the highlight
	['wheel', 'touchstart', 'mousedown', 'keydown'].forEach((t) => viewer.addEventListener(t, () => { if (state.homing) stopHoming(); }, { passive: true }));
	topBtn.addEventListener('click', toTop);
	$('brand-top').addEventListener('click', toTop);

	let tick = false;
	viewer.addEventListener('scroll', () => {
		if (tick) return;
		tick = true;
		requestAnimationFrame(() => {
			tick = false;
			syncActive();
			if (state.homing && viewer.scrollTop === 0) stopHoming();
			topBtn.hidden = viewer.scrollTop < 600;
		});
	}, { passive: true });

	function focusCard(i, flash) {
		const card = cards[i];
		if (!card) return;
		card.classList.remove('collapsed');
		if (!state.rendered.has(i)) renderBody(i);
		card.scrollIntoView({ block: 'start' });
		setActive(i);
		syncCollapseLabel();
		if (flash) flashCard(card);
	}

	// Brief ring + header tint on the card a jump landed on: a collapsed or not-yet-loaded
	// card is only a header tall, and without it the eye can't tell which one it is
	function flashCard(card) {
		card.classList.remove('flash');
		void card.offsetWidth; // restart when the same file is clicked again mid-flash
		card.classList.add('flash');
		card.addEventListener('animationend', function done(e) {
			if (e.target !== card) return;
			card.classList.remove('flash');
			card.removeEventListener('animationend', done);
		});
	}

	/* Commit view navigation: its own cards, in page order. The file at the top
	   also lights up in the tree, and "n" means the next one not yet Viewed in
	   the full comparison. */
	const pathIdx = new Map(FILES.map((f, i) => [f.p, i]));
	const cvCards = () => [...$('commit-view').querySelectorAll('.diff-card')].filter((c) => !c.hidden);
	function cvTop() {
		const y = viewer.scrollTop + 48;
		let at = -1;
		cvCards().forEach((c, n) => { if (at === -1 || c.offsetTop <= y) at = n; });
		return at;
	}
	function cvFocus(card) {
		if (!card) return;
		card.classList.remove('collapsed');
		card.scrollIntoView({ block: 'start' });
		syncCollapseLabel();
	}
	function cvStep(dir) {
		const list = cvCards();
		const at = cvTop();
		// At the very top, j opens the first file rather than skipping it
		const to = viewer.scrollTop < 8 && dir > 0 && at === 0 ? 0 : at + dir;
		cvFocus(list[Math.max(0, Math.min(list.length - 1, to))]);
	}
	function cvNextUnviewed() {
		const list = cvCards();
		const after = list.slice(cvTop() + 1).concat(list.slice(0, cvTop() + 1));
		cvFocus(after.find((c) => pathIdx.has(c.dataset.path) && !isReviewed(pathIdx.get(c.dataset.path))));
	}

	function step(dir) {
		if (commitViewOn()) { cvStep(dir); return; }
		const shownIdx = cards.map((c, i) => i).filter(visible);
		if (!shownIdx.length) return;
		let pos = shownIdx.indexOf(state.active);
		if (pos === -1) pos = dir > 0 ? -1 : shownIdx.length;
		focusCard(shownIdx[Math.max(0, Math.min(shownIdx.length - 1, pos + dir))]);
	}

	function nextUnreviewed() {
		if (commitViewOn()) { cvNextUnviewed(); return; }
		const todo = FILES.map((f, i) => i).filter((i) => !isReviewed(i));
		if (!todo.length) { viewer.scrollTo({ top: 0, behavior: 'smooth' }); return; }
		// Past the card currently at the top (scroll-margin puts it just below scrollTop)
		const y = viewer.scrollTop + 24;
		let target = todo.find((i) => visible(i) && cards[i].offsetTop > y);
		if (target === undefined) target = todo.find(visible);
		if (target === undefined) {
			clearFilters();
			target = todo.find((i) => cards[i].offsetTop > y);
			if (target === undefined) target = todo[0];
		}
		focusCard(target, true);
	}
	$('btn-next-unreviewed').addEventListener('click', nextUnreviewed);

	/* --------------------------------------------------------------- Keyboard */

	document.addEventListener('keydown', (e) => {
		if (e.metaKey || e.ctrlKey || e.altKey) return;
		if (e.target === filterInput) {
			if (e.key === 'Escape') filterInput.blur();
			return;
		}
		if (e.target.closest('textarea, select, [contenteditable], input:not([type="checkbox"]), .popover-panel')) return;

		const k = e.key;
		if (k === '/') { e.preventDefault(); showPane('files'); filterInput.focus(); filterInput.select(); }
		else if (k === 'n') nextUnreviewed();
		else if (k === 'j') step(1);
		else if (k === 'k') step(-1);
		else if (k === 'v' && state.active > -1 && !commitViewOn()) setReviewed(state.active, !isReviewed(state.active));
		else if (k === 'x' && commitViewOn()) { const c = cvCards()[cvTop()]; if (c) { c.classList.toggle('collapsed'); syncCollapseLabel(); } }
		else if (k === 'x' && state.active > -1) { cards[state.active].classList.toggle('collapsed'); syncCollapseLabel(); }
		else if (k === 's') setView(state.view === 'split' ? 'unified' : 'split');
		else if (k === 'e' && state.active > -1 && !commitViewOn()) toggleWhole(state.active);
		else if (k === 't') toTop();
		else if (k === 'c') { e.preventDefault(); comparePicker.openSearch(); }
		else if (k === 'Escape') {
			if (document.querySelector('details.popover[open]')) closePopovers();
			else if (state.commits.size) { clearCommit(); applyFilters(); }
		}
	});

	/* ---------------------------------------------------------- Sidebar width */

	(function () {
		const handle = $('sidebar-resizer');
		const saved = Number(store.get(`${KEY}_sidebar_w`));
		if (saved) root.style.setProperty('--sidebar-w', `${saved}px`);
		handle.addEventListener('mousedown', (e) => {
			e.preventDefault();
			handle.classList.add('dragging');
			const move = (ev) => {
				const w = Math.max(200, Math.min(600, ev.clientX));
				root.style.setProperty('--sidebar-w', `${w}px`);
			};
			const up = () => {
				handle.classList.remove('dragging');
				document.removeEventListener('mousemove', move);
				document.removeEventListener('mouseup', up);
				store.set(`${KEY}_sidebar_w`, parseInt(getComputedStyle(root).getPropertyValue('--sidebar-w'), 10));
			};
			document.addEventListener('mousemove', move);
			document.addEventListener('mouseup', up);
		});
	})();

	/* -------------------------------------------------------- Compare picker */

	// Served (version-diff --serve): Compare reloads with the new pair.
	// Opened as a file: the same picker builds the command to paste instead.
	const comparePicker = (function () {
		const REFS = DATA.refs || [];
		const live = location.protocol === 'http:' || location.protocol === 'https:';
		const pick = { base: DATA.base, head: DATA.head };
		let direct = Boolean(DATA.direct);
		const go = $('cmp-go');
		const modeButtons = [...document.querySelectorAll('[data-cmp-mode]')];
		const quote = (v) => (/^[\w./@-]+$/.test(v) ? v : `'${v.replace(/'/g, "'\\''")}'`);
		const labelOf = (n) => (REFS.find((r) => r.n === n) || { l: n }).l;
		const CARET = '<svg class="icon caret" viewBox="0 0 16 16" aria-hidden="true"><path d="m4.427 7.427 3.396 3.396a.25.25 0 0 0 .354 0l3.396-3.396A.25.25 0 0 0 11.396 7H4.604a.25.25 0 0 0-.177.427Z"/></svg>';

		$('cmp-live').hidden = !live;
		$('cmp-file').hidden = live;

		/* One searchable branch menu per side. Empty search shows the latest few;
		   typing searches all of them, and a sha or tag can be used as typed. */
		const pickers = {};
		function makePicker(role) {
			const box = $(`pick-${role}`);
			box.innerHTML = `<button type="button" class="ref-btn" aria-haspopup="listbox" aria-expanded="false"><span class="ref-val"></span>${CARET}</button>` +
				'<div class="ref-menu" hidden>' +
				`<input class="ref-search" type="text" placeholder="Find a branch or version" spellcheck="false" autocomplete="off" aria-label="Find the ${role === 'base' ? 'base' : 'compare'} branch">` +
				'<ul class="ref-list" role="listbox"></ul></div>';
			const btn = box.querySelector('.ref-btn');
			const menu = box.querySelector('.ref-menu');
			const input = box.querySelector('.ref-search');
			const list = box.querySelector('.ref-list');
			let items = [];
			let cursor = 0;

			const mark = (text, q) => {
				const at = q ? text.toLowerCase().indexOf(q) : -1;
				return at < 0 ? esc(text) : `${esc(text.slice(0, at))}<mark>${esc(text.slice(at, at + q.length))}</mark>${esc(text.slice(at + q.length))}`;
			};

			function draw() {
				const raw = input.value.trim();
				const q = raw.toLowerCase();
				const rows = [];
				if (!q) {
					const rel = REFS.filter((r) => r.r).slice(0, 5);
					const br = REFS.filter((r) => !r.r).slice(0, 8);
					if (rel.length) rows.push('Latest releases', ...rel);
					if (br.length) rows.push('Recent branches', ...br);
				} else {
					const hits = REFS.filter((r) => r.n.toLowerCase().includes(q) || r.l.toLowerCase().includes(q));
					const starts = (r) => (r.l.toLowerCase().startsWith(q) || r.n.toLowerCase().startsWith(q) ? 1 : 0);
					rows.push(...hits.sort((a, b) => starts(b) - starts(a)).slice(0, 50));
					// No branch matches: offer it as typed (a sha, tag or remote branch; the server checks it)
					if (!rows.length) rows.push({ n: raw, l: raw, d: '', typed: 1 });
				}
				items = rows.filter((r) => typeof r !== 'string');
				if (cursor >= items.length) cursor = 0;
				let k = 0;
				list.innerHTML = rows.map((r) => {
					if (typeof r === 'string') return `<li class="ref-group" role="presentation">${esc(r)}</li>`;
					const i = k++;
					const cls = `ref-item${r.n === pick[role] ? ' selected' : ''}${i === cursor ? ' cursor' : ''}`;
					if (r.typed) return `<li class="${cls}" role="option" data-k="${i}"><span class="ref-check"></span><span class="ref-name">Use <code>${esc(r.n)}</code> as typed</span></li>`;
					return `<li class="${cls}" role="option" aria-selected="${r.n === pick[role]}" data-k="${i}" title="${esc(r.n)}">` +
						`<span class="ref-check">${ICON.check}</span><span class="ref-name">${mark(r.l, q)}</span><span class="ref-date">${esc(r.d)}</span></li>`;
				}).join('') + (q ? '' : `<li class="ref-hint" role="presentation">Type to search all ${num(REFS.length)} branches</li>`);
			}

			function moveCursor(to) {
				if (!items.length) return;
				cursor = (to + items.length) % items.length;
				list.querySelectorAll('.ref-item').forEach((li) => li.classList.toggle('cursor', Number(li.dataset.k) === cursor));
				const li = list.querySelector('.ref-item.cursor');
				if (li) li.scrollIntoView({ block: 'nearest' });
			}

			function open() {
				Object.values(pickers).forEach((p) => p !== api && p.close());
				input.value = '';
				menu.hidden = false;
				btn.setAttribute('aria-expanded', 'true');
				draw();
				const sel = items.findIndex((r) => r.n === pick[role]);
				moveCursor(sel > -1 ? sel : 0);
				input.focus();
			}
			function close() {
				if (menu.hidden) return;
				menu.hidden = true;
				btn.setAttribute('aria-expanded', 'false');
			}
			function choose(r) {
				if (!r || !r.n) return;
				pick[role] = r.n;
				close();
				btn.focus();
				render();
			}

			btn.addEventListener('click', () => (menu.hidden ? open() : close()));
			input.addEventListener('input', () => { cursor = 0; draw(); });
			input.addEventListener('keydown', (e) => {
				if (e.key === 'ArrowDown') { e.preventDefault(); moveCursor(cursor + 1); }
				else if (e.key === 'ArrowUp') { e.preventDefault(); moveCursor(cursor - 1); }
				else if (e.key === 'Enter') { e.preventDefault(); choose(items[cursor]); }
				else if (e.key === 'Escape') { e.stopPropagation(); close(); btn.focus(); }
				else if (e.key === 'Tab') close();
			});
			list.addEventListener('mousedown', (e) => e.preventDefault()); // keep focus in the search box
			list.addEventListener('click', (e) => {
				const li = e.target.closest('.ref-item');
				if (li) choose(items[Number(li.dataset.k)]);
			});
			document.addEventListener('click', (e) => { if (!box.contains(e.target)) close(); });

			const api = { open, close, setLabel: () => { box.querySelector('.ref-val').textContent = labelOf(pick[role]); } };
			return api;
		}
		pickers.base = makePicker('base');
		pickers.head = makePicker('head');

		/* Recent comparisons: one click back to a pair seen before (this browser) */
		const RECENT_KEY = `${KEY}_recent`;
		const sameAs = (a, b) => a.b === b.b && a.h === b.h && Boolean(a.x) === Boolean(b.x);
		let recent = [];
		try { recent = JSON.parse(store.get(RECENT_KEY) || '[]'); } catch (e) { recent = []; }
		const now = { b: DATA.base, h: DATA.head, x: direct ? 1 : 0 };
		recent = [now, ...recent.filter((r) => r && !sameAs(r, now))].slice(0, 6);
		store.set(RECENT_KEY, JSON.stringify(recent));
		const others = recent.slice(1);
		$('cmp-recent').hidden = !others.length;
		$('cmp-recent').innerHTML = '<span class="cmp-recent-label">Recent</span>' + others.map((r, i) =>
			`<button type="button" class="recent-chip" data-recent="${i}" title="${esc(r.b)}${r.x ? '..' : '...'}${esc(r.h)}">` +
			`${esc(labelOf(r.b))} <span>${r.x ? '..' : '...'}</span> ${esc(labelOf(r.h))}</button>`).join('');
		$('cmp-recent').addEventListener('click', (e) => {
			const chip = e.target.closest('[data-recent]');
			if (!chip) return;
			const r = others[Number(chip.dataset.recent)];
			pick.base = r.b;
			pick.head = r.h;
			direct = Boolean(r.x);
			render();
			if (live) compare(e);
		});

		function render() {
			const b = pick.base;
			const h = pick.head;
			pickers.base.setLabel();
			pickers.head.setLabel();
			modeButtons.forEach((btn) => btn.setAttribute('aria-pressed', String((btn.dataset.cmpMode === 'direct') === direct)));
			$('cmp-help').innerHTML = direct
				? `Every difference between the two, including changes made on <code>${esc(b)}</code> after <code>${esc(h)}</code> branched off.`
				: `What <code>${esc(h)}</code> changed since it branched from <code>${esc(b)}</code>, like a pull request.`;
			$('cmp-cmd').textContent = `npx version-diff --open ${quote(b)} ${quote(h)}${direct ? ' --direct' : ''}`;
			const same = b === h;
			const current = b === DATA.base && h === DATA.head && direct === Boolean(DATA.direct);
			go.disabled = same || current;
			go.textContent = same ? 'Pick two different branches' : current ? 'Showing this now' : 'Compare';
			// New tab: any pair but two identical branches (the current one too, as a second copy)
			const tab = $('cmp-newtab');
			tab.href = compareUrl();
			tab.classList.toggle('is-disabled', same);
			tab.setAttribute('aria-disabled', String(same));
		}

		function compareUrl() {
			const q = new URLSearchParams({ base: pick.base, head: pick.head });
			if (direct) q.set('direct', '1');
			return `/?${q}`;
		}

		function compare(e) {
			// Cmd/Ctrl-click opens a new tab too
			if (e && (e.metaKey || e.ctrlKey)) { window.open(compareUrl(), '_blank', 'noopener'); return; }
			go.disabled = true;
			go.textContent = 'Comparing…';
			location.href = compareUrl();
		}

		modeButtons.forEach((btn) => btn.addEventListener('click', () => { direct = btn.dataset.cmpMode === 'direct'; render(); }));
		$('cmp-swap').addEventListener('click', () => {
			[pick.base, pick.head] = [pick.head, pick.base];
			render();
		});
		go.addEventListener('click', compare);
		$('cmp-copy').addEventListener('click', (e) => {
			navigator.clipboard.writeText($('cmp-cmd').textContent).then(() => {
				e.target.textContent = 'Copied';
				setTimeout(() => { e.target.textContent = 'Copy'; }, 1200);
			});
		});
		const details = document.querySelector('details.compare-picker');
		details.addEventListener('toggle', () => { if (!details.open) Object.values(pickers).forEach((p) => p.close()); });
		render();

		// "c": open the picker straight into the compare branch search
		return {
			openSearch() {
				details.open = true;
				pickers.head.open();
			}
		};
	})();

	/* ------------------------------------------------------------------- Init */

	setAudit(state.audit);
	updateProgress();
	applyFilters();

	// Test hook for headless checks
	window.__diffReport = { state, focusCard, setView, isReviewed, visible };
})();
