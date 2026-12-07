/* Version diff report — syntax highlighting, inlined before report.js.
 *
 * A small line tokenizer for what this plugin ships: PHP, JS, CSS (and readme.txt
 * headings). It colours comments, strings, numbers, keywords, function calls,
 * PHP variables, constants / class names, and CSS selectors / properties.
 *
 * Diff hunks start mid-file, so state is carried line to line within a hunk (block
 * comments, template literals). A hunk that opens inside a docblock is caught by
 * its " * …" lines. It is a reading aid, not a parser: a rare miscolour is the
 * trade for zero dependencies in a single offline file.
 */
const CtcSyntax = (function () {
	'use strict';

	const words = (s) => new Set(s.split(' '));
	const KEYWORDS = {
		js: words('async await break case catch class const continue debugger default delete do else export extends finally for from function if import in instanceof let new of return static super switch this throw try typeof var void while with yield'),
		php: words('abstract and array as break callable case catch class clone const continue declare default do echo else elseif empty enddeclare endfor endforeach endif endswitch endwhile extends final finally fn for foreach function global goto if implements include include_once instanceof insteadof interface isset list match namespace new or print private protected public readonly require require_once return self parent static switch throw trait try unset use var while xor yield')
	};
	const LITERALS = /^(true|false|null|undefined|NaN|Infinity|TRUE|FALSE|NULL)$/;

	const EXT = { php: 'php', js: 'js', mjs: 'js', cjs: 'js', jsx: 'js', ts: 'js', json: 'js', css: 'css', scss: 'css', txt: 'txt', md: 'txt' };

	function langOf(path) {
		const m = /\.([a-z0-9]+)$/i.exec(path);
		return m ? EXT[m[1].toLowerCase()] || null : null;
	}

	// Per side, per hunk. fresh: no line seen yet, so a leading " *" means "inside a docblock"
	function createState() {
		return { block: null, fresh: true };
	}

	const isWordStart = (c) => /[A-Za-z_$]/.test(c);
	const isWord = (c) => /[\w$]/.test(c);

	/** @return {Array<[number, number, string]>} [start, end, class] spans */
	function tokenize(text, lang, st) {
		const out = [];
		const push = (s, e, c) => { if (e > s) out.push([s, e, c]); };
		const L = text.length;
		let i = 0;

		const wasFresh = st.fresh;
		st.fresh = false;

		if (lang === 'txt') {
			if (/^\s*=+ .+ =+\s*$/.test(text)) push(0, L, 'hl-h');
			return out;
		}

		// Carried-over block comment / template literal
		if (st.block === 'comment' || (wasFresh && lang !== 'txt' && /^\s*\*/.test(text))) {
			const end = text.indexOf('*/');
			if (end < 0) { st.block = 'comment'; push(0, L, 'hl-c'); return out; }
			push(0, end + 2, 'hl-c');
			st.block = null;
			i = end + 2;
		} else if (st.block === 'tpl') {
			const end = scanString(text, 0, '`');
			if (end > L) { push(0, L, 'hl-s'); return out; }
			push(0, end, 'hl-s');
			st.block = null;
			i = end;
		}

		return lang === 'css' ? tokCss(text, i, st, push, out) : tokCode(text, i, lang || 'js', st, push, out);
	}

	// Index just past the closing quote (or L + 1 if the line ends first)
	function scanString(text, from, quote) {
		let j = from;
		while (j < text.length) {
			if (text[j] === '\\') { j += 2; continue; }
			if (text[j] === quote) return j + 1;
			j++;
		}
		return text.length + 1;
	}

	function tokCode(text, i, lang, st, push, out) {
		const L = text.length;
		const kw = KEYWORDS[lang] || KEYWORDS.js;
		while (i < L) {
			const c = text[i];
			const n = text[i + 1];

			if (c === '/' && n === '*') {
				const end = text.indexOf('*/', i + 2);
				if (end < 0) { push(i, L, 'hl-c'); st.block = 'comment'; return out; }
				push(i, end + 2, 'hl-c');
				i = end + 2;
				continue;
			}
			if ((c === '/' && n === '/') || (lang === 'php' && c === '#' && n !== '[')) {
				push(i, L, 'hl-c');
				return out;
			}
			if (c === '"' || c === "'" || (c === '`' && lang === 'js')) {
				const end = scanString(text, i + 1, c);
				if (end > L) {
					push(i, L, 'hl-s');
					if (c === '`') st.block = 'tpl';
					return out;
				}
				push(i, end, 'hl-s');
				i = end;
				continue;
			}
			if (lang === 'php') {
				if (text.startsWith('<?php', i)) { push(i, i + 5, 'hl-k'); i += 5; continue; }
				if (c === '?' && n === '>') { push(i, i + 2, 'hl-k'); i += 2; continue; }
				if (c === '$' && n && isWordStart(n)) {
					let j = i + 1;
					while (j < L && isWord(text[j])) j++;
					push(i, j, text.slice(i, j) === '$this' ? 'hl-k' : 'hl-v');
					i = j;
					continue;
				}
			}
			if (/[0-9]/.test(c) && !isWord(text[i - 1] || '')) {
				let j = i;
				while (j < L && /[\w.]/.test(text[j])) j++;
				push(i, j, 'hl-n');
				i = j;
				continue;
			}
			if (isWordStart(c)) {
				let j = i;
				while (j < L && isWord(text[j])) j++;
				const w = text.slice(i, j);
				let k = j;
				while (text[k] === ' ') k++;
				const call = text[k] === '(';
				const prev = text[i - 1];
				const member = prev === '.' || (prev === '>' && text[i - 2] === '-') || (prev === ':' && text[i - 2] === ':');
				let cls = null;
				if (member) cls = call ? 'hl-f' : /^[A-Z][A-Z0-9_]+$/.test(w) ? 'hl-n' : null;
				else if (kw.has(w)) cls = 'hl-k';
				else if (LITERALS.test(w)) cls = 'hl-n';
				else if (call) cls = 'hl-f';
				else if (/^[A-Z][A-Z0-9_]+$/.test(w)) cls = 'hl-n';
				else if (/^[A-Z]/.test(w)) cls = 'hl-t';
				if (cls) push(i, j, cls);
				i = j;
				continue;
			}
			i++;
		}
		return out;
	}

	/*
	 * CSS, a line at a time. "prop: value" lines are declarations; a line with "{",
	 * or ending in ",", is a selector up to its "{" and declarations after it.
	 */
	function tokCss(text, i, st, push, out) {
		const L = text.length;
		const isProp = /^\s*(--)?[a-z][\w-]*\s*:(\s|$)/i.test(text.slice(i));
		const brace = text.indexOf('{', i);
		const code = text.replace(/\/\*.*?(\*\/|$)/g, '').trim();
		let selEnd = -1;
		if (!isProp && (brace >= 0 || /,$/.test(code))) selEnd = brace >= 0 ? brace : L;

		while (i < L) {
			const c = text[i];
			const n = text[i + 1];

			if (c === '/' && n === '*') {
				const end = text.indexOf('*/', i + 2);
				if (end < 0) { push(i, L, 'hl-c'); st.block = 'comment'; return out; }
				push(i, end + 2, 'hl-c');
				i = end + 2;
				continue;
			}
			if (c === '"' || c === "'") {
				const end = Math.min(scanString(text, i + 1, c), L);
				push(i, end, 'hl-s');
				i = end;
				continue;
			}

			// Selector part
			if (i < selEnd) {
				if (c === '@') {
					let j = i + 1;
					while (j < L && /[\w-]/.test(text[j])) j++;
					push(i, j, 'hl-k');
					i = j;
					continue;
				}
				if (!/[\s,{>+~()]/.test(c)) {
					let j = i;
					while (j < selEnd && !/[\s,{>+~()"']/.test(text[j]) && !(text[j] === '/' && text[j + 1] === '*')) j++;
					push(i, j, 'hl-sel');
					i = j;
					continue;
				}
				i++;
				continue;
			}

			// Declarations
			if (c === '!' && text.startsWith('!important', i)) { push(i, i + 10, 'hl-k'); i += 10; continue; }
			if (c === '#' && /[0-9a-f]/i.test(n || '')) {
				let j = i + 1;
				while (j < L && /[0-9a-f]/i.test(text[j])) j++;
				push(i, j, 'hl-n');
				i = j;
				continue;
			}
			if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(n || '')) || (c === '-' && /[0-9.]/.test(n || '') && !/[\w-]/.test(text[i - 1] || ''))) {
				let j = i + 1;
				while (j < L && /[\w.%]/.test(text[j])) j++;
				push(i, j, 'hl-n');
				i = j;
				continue;
			}
			if (/[A-Za-z-]/.test(c)) {
				let j = i;
				while (j < L && /[\w-]/.test(text[j])) j++;
				let k = j;
				while (text[k] === ' ') k++;
				const before = text.slice(0, i).trim();
				if (text[k] === ':' && (!before || /[{;]$/.test(before))) push(i, j, 'hl-p');
				else if (text[k] === '(') push(i, j, 'hl-f');
				else if (/^--/.test(text.slice(i, j))) push(i, j, 'hl-p');
				i = j;
				continue;
			}
			i++;
		}
		return out;
	}

	/**
	 * HTML for one line: token spans, with the word-diff range (if any) wrapped
	 * around them as one continuous highlight.
	 * @param {[number, number, string]|null} mark  [start, end, 'word-del'|'word-add']
	 */
	function paint(text, tokens, mark, esc) {
		const L = text.length;
		if (!L) return '';
		const cls = new Array(L).fill('');
		for (const [s, e, c] of tokens) for (let k = s; k < e; k++) cls[k] = c;
		const marked = (p) => Boolean(mark) && p >= mark[0] && p < mark[1];

		let html = '';
		let open = false;
		let k = 0;
		while (k < L) {
			const m = marked(k);
			let j = k + 1;
			while (j < L && cls[j] === cls[k] && marked(j) === m) j++;
			if (m && !open) { html += `<span class="${mark[2]}">`; open = true; }
			if (!m && open) { html += '</span>'; open = false; }
			const seg = esc(text.slice(k, j));
			html += cls[k] ? `<span class="${cls[k]}">${seg}</span>` : seg;
			k = j;
		}
		if (open) html += '</span>';
		return html;
	}

	return { langOf, createState, tokenize, paint };
})();
