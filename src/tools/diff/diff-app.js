'use strict';

const {
  EditorView, EditorState, basicSetup, Compartment,
  oneDark, defaultHighlightStyle, oneDarkHighlightStyle,
  language: languageFacet, syntaxTree, highlightTree,
  javascript, json, python, markdown, css, html, sql, xml,
  diff_match_patch,
  Decoration, WidgetType, StateEffect, StateField, StreamLanguage,
} = window.CM_DIFF;

// ── decoration setup ────────────────────────────────────────
function mapDuringEdit(ranges, tr) {
  let replaced = false;
  tr.changes.iterChangedRanges((from, to) => {
    if (from === 0 && to === tr.startState.doc.length) replaced = true;
  });
  return replaced ? Decoration.none : ranges.map(tr.changes);
}

const setDecosEffect = StateEffect.define();
const decoField = StateField.define({
  create: () => Decoration.none,
  update(decos, tr) {
    // Keep folds in place during the debounce so typing doesn't expand the document.
    if (tr.docChanged) return mapDuringEdit(decos, tr);
    for (const e of tr.effects) if (e.is(setDecosEffect)) decos = e.value;
    return decos;
  },
  provide: f => EditorView.decorations.from(f),
});

// ── compartments ────────────────────────────────────────────
const themeL = new Compartment(), themeR = new Compartment();
const langL  = new Compartment(), langR  = new Compartment();
const wrapL  = new Compartment(), wrapR  = new Compartment();

// ── state ───────────────────────────────────────────────────
let editorL = null, editorR = null;
let viewMode = window.innerWidth < 768 ? 'unified' : 'split';
let outlineOpen = true;
let diffTimer = null;
let syncingScroll = false;
let currentLang = 'auto';
let opts = { ignoreWS: false, caseInsensitive: false, normalizeTypo: false, wordWrap: false, fold: false, zoom: 100 };
const STORAGE = window.name && window.name.startsWith('tab_') ? 'difftool-v2_' + window.name : 'difftool-v2';

const isDark = () => {
  const mode = document.documentElement.getAttribute('data-mode');
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  const t = document.documentElement.getAttribute('data-theme');
  if (t === 'dark') return true;
  if (t === 'light') return false;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
};
const theme  = () => isDark() ? oneDark : [];

// ── language detection ──────────────────────────────────────
// One list drives file detection, drag-and-drop and the manual language menu.
// Stream modes use the same CodeMirror instance as the built-in parsers.
const languages = {
  c:            { label: 'C', file: /\.(c|h)$/i },
  cpp:          { label: 'C++', file: /\.(cpp|cxx|cc|c\+\+|hpp|hxx|hh|ipp|tpp|inl|ixx|cppm)$/i },
  csharp:       { label: 'C#', file: /\.(cs|csx)$/i },
  cmake:        { label: 'CMake', file: /(^CMakeLists\.txt$|\.cmake$)/i },
  css:          { label: 'CSS', file: /\.(css|scss)$/i, create: css },
  dart:         { label: 'Dart', file: /\.dart$/i },
  diff:         { label: 'Diff', file: /\.(diff|patch)$/i },
  dockerFile:   { label: 'Dockerfile', file: /(^Dockerfile(\..*)?$|\.dockerfile$)/i },
  go:           { label: 'Go', file: /\.go$/i },
  groovy:       { label: 'Groovy', file: /\.(groovy|gradle)$/i },
  html:         { label: 'HTML', file: /\.html?$/i, create: html },
  java:         { label: 'Java', file: /\.java$/i },
  javascript:   { label: 'JavaScript', file: /\.[cm]?jsx?$/i, create: () => javascript({ jsx: true }) },
  json:         { label: 'JSON', file: /\.jsonc?$/i, create: json },
  kotlin:       { label: 'Kotlin', file: /\.kts?$/i },
  lua:          { label: 'Lua', file: /\.lua$/i },
  markdown:     { label: 'Markdown', file: /\.(mdx?|markdown)$/i, create: markdown },
  objectiveC:   { label: 'Objective-C', file: /\.m$/i },
  objectiveCpp: { label: 'Objective-C++', file: /\.mm$/i },
  perl:         { label: 'Perl', file: /\.(pl|pm)$/i },
  powerShell:   { label: 'PowerShell', file: /\.(ps1|psm1|psd1)$/i },
  protobuf:     { label: 'Protocol Buffers', file: /\.proto$/i },
  python:       { label: 'Python', file: /\.(py|pyw|pyi)$/i, create: python },
  r:            { label: 'R', file: /\.r$/i },
  ruby:         { label: 'Ruby', file: /(^Gemfile$|^Rakefile$|\.(rb|rake|gemspec)$)/i },
  rust:         { label: 'Rust', file: /\.rs$/i },
  scala:        { label: 'Scala', file: /\.(scala|sc)$/i },
  shell:        { label: 'Shell', file: /\.(sh|bash|zsh|bashrc|zshrc)$/i },
  sql:          { label: 'SQL', file: /\.sql$/i, create: sql },
  swift:        { label: 'Swift', file: /\.swift$/i },
  toml:         { label: 'TOML', file: /\.toml$/i },
  typescript:   { label: 'TypeScript', file: /\.[cm]?ts$/i, create: () => javascript({ typescript: true }) },
  tsx:          { label: 'TSX', file: /\.tsx$/i, create: () => javascript({ typescript: true, jsx: true }) },
  xml:          { label: 'XML', file: /\.(xml|svg|xsl|xsd)$/i, create: xml },
  yaml:         { label: 'YAML', file: /\.ya?ml$/i },
  text:         { label: 'Plain Text', file: /\.txt$/i, create: () => [] },
};
const languageSelect = document.getElementById('lang-select');
const languageKeys = Object.keys(languages);
for (const key of languageKeys) languageSelect.add(new Option(languages[key].label, key));

function langForName(name) {
  return languageKeys.find(key => languages[key].file.test(name));
}

// File names take precedence. For unnamed snippets, look for distinctive
// declarations instead of treating ordinary prose or braces as source code.
function snippetLanguage(text) {
  if (/^[ \t]*package \w+[ \t]*$[\s\S]*^[ \t]*func \w+\(/m.test(text)) return 'go';
  if (/^[ \t]*(?:import (?:Foundation|SwiftUI|UIKit|AppKit)\b|(?:private |public |static |final |class )*func \w+\s*\(|guard (?:let|var) \w+\s*=|struct \w+\s*:\s*View\b)/m.test(text)) return 'swift';
  if (/^[ \t]*(?:(?:private |public |suspend |override |inline )*fun \w+\s*\(|data class \w+\s*\(|import kotlin\.)/m.test(text)) return 'kotlin';
  if (/^[ \t]*(?:(?:pub |async |unsafe )*fn \w+\s*\(|use (?:std|crate|super)::|impl \w+ for \w+|#\[derive\()|\bprintln!\(/m.test(text)) return 'rust';
  if (/^[ \t]*(?:#\s*include\s*<(?:iostream|vector|string|memory|algorithm|bits\/stdc\+\+\.h)>|using namespace std;)|\bstd::\w+/m.test(text)) return 'cpp';
  if (/^[ \t]*#\s*include\s*<(stdio|stdlib|string|stdint)\.h>/m.test(text)) return 'c';
  if (/^[ \t]*(?:using System[.;]|namespace [\w.]+;)|\b(?:Console\.Write(?:Line)?|static void Main)\s*\(/m.test(text)) return 'csharp';
  if (/^[ \t]*(?:import (?:java|javax)\.|public (?:final |abstract )?class \w+|public static void main\s*\()|\bSystem\.out\.print/m.test(text)) return 'java';
  if (/^#!.*\b(?:ba|z)?sh\b/.test(text)) return 'shell';
  if (/^#!.*\bpython[\d.]*\b|^[ \t]*(?:async )?def \w+\(.*\).*:\s*$/m.test(text)) return 'python';
  if (/^[ \t]*(?:export )?(?:async )?function \w+\s*\(|^[ \t]*(?:const|let) \w+\s*=\s*\(.*\)\s*=>/m.test(text)) return 'javascript';
}

function updateLanguages(left, right) {
  const names = ['lbl-left', 'lbl-right'].map(id => document.getElementById(id).textContent);
  const keys = [left, right].map((text, side) => {
    if (currentLang !== 'auto') return currentLang;
    if (names[side]) return langForName(names[side]) || 'text';
    return snippetLanguage(text.slice(0, 8192)) || langForName(names[1 - side]) || 'text';
  });
  const labels = keys.map(key => languages[key].label);
  languageSelect.title = `Original: ${labels[0]} · Modified: ${labels[1]}`;
  for (const [side, view, compartment] of [[0, editorL, langL], [1, editorR, langR]]) {
    const key = keys[side];
    const language = languages[key];
    if (!language.create && !window.CM_DIFF_MODES?.[key]) {
      showToast('Language highlighting could not load. Refresh the page to try again.');
      continue;
    }
    if (!language.extension) {
      language.extension = language.create ? language.create() : StreamLanguage.define(window.CM_DIFF_MODES[key]);
    }
    if (compartment.get(view.state) !== language.extension) {
      view.dispatch({ effects: compartment.reconfigure(language.extension) });
    }
  }
}

// ── initialization ──────────────────────────────────────────

let _diffResizeObserver = null;
let _diffWindowListenersAttached = false;

function setupDiffEditorObservers() {
  if (!_diffWindowListenersAttached) {
    _diffWindowListenersAttached = true;
    const measureBoth = () => {
      if (editorL) editorL.requestMeasure();
      if (editorR) editorR.requestMeasure();
      queueAlignment();
    };
    window.addEventListener('focus', measureBoth);
    window.addEventListener('resize', measureBoth);
    if (document.fonts && typeof document.fonts.ready?.then === 'function') {
      document.fonts.ready.then(measureBoth);
    }
  }
  if (_diffResizeObserver) {
    _diffResizeObserver.disconnect();
    _diffResizeObserver = null;
  }
  if (typeof ResizeObserver === 'function') {
    _diffResizeObserver = new ResizeObserver(() => {
      if (editorL) editorL.requestMeasure();
      if (editorR) editorR.requestMeasure();
      queueAlignment();
    });
    const elL = document.getElementById('editor-left');
    const elR = document.getElementById('editor-right');
    if (elL) _diffResizeObserver.observe(elL);
    if (elR) _diffResizeObserver.observe(elR);
  }
}

function createEditors(leftDoc = '', rightDoc = '') {
  review = null;
  expanded.clear();
  // Destroy existing
  if (editorL) { editorL.destroy(); editorL = null; }
  if (editorR) { editorR.destroy(); editorR = null; }

  editorL = new EditorView({
    state: EditorState.create({
      doc: leftDoc,
      extensions: [
        basicSetup,
        themeL.of(theme()),
        langL.of([]),
        wrapL.of(opts.wordWrap ? EditorView.lineWrapping : []),
        decoField, spaceField,
        EditorView.theme({ '&':{ height:'100%', width:'100%', fontFamily:'var(--font-mono)' }, '.cm-scroller':{ overflow:'auto', fontFamily:'var(--font-mono)' }, '.cm-content':{ fontFamily:'var(--font-mono)' }, '.cm-line':{ fontFamily:'var(--font-mono)' } }),
        EditorView.updateListener.of(editorUpdated),
        EditorView.domEventHandlers({ scroll: syncScrollFromLeft }),
      ],
    }),
    parent: document.getElementById('editor-left'),
  });

  editorR = new EditorView({
    state: EditorState.create({
      doc: rightDoc,
      extensions: [
        basicSetup,
        themeR.of(theme()),
        langR.of([]),
        wrapR.of(opts.wordWrap ? EditorView.lineWrapping : []),
        decoField, spaceField,
        EditorView.theme({ '&':{ height:'100%', width:'100%', fontFamily:'var(--font-mono)' }, '.cm-scroller':{ overflow:'auto', fontFamily:'var(--font-mono)' }, '.cm-content':{ fontFamily:'var(--font-mono)' }, '.cm-line':{ fontFamily:'var(--font-mono)' } }),
        EditorView.updateListener.of(editorUpdated),
        EditorView.domEventHandlers({ scroll: syncScrollFromRight }),
      ],
    }),
    parent: document.getElementById('editor-right'),
  });

  setupDiffEditorObservers();
  requestAnimationFrame(() => {
    if (editorL) editorL.requestMeasure();
    if (editorR) editorR.requestMeasure();
  });

  // Apply visual theme identifiers to editor containers
  const updateEditorThemes = () => {
    const isDarkMode = isDark();
    [editorL, editorR].forEach(ed => {
      if (!ed) return;
      ed.dom.classList.toggle('theme-dark', isDarkMode);
      ed.dom.classList.toggle('theme-light', !isDarkMode);
    });
  };
  updateEditorThemes();

  updateEmptyState();
  scheduleDiff();
  updateTabTitle();
}

// ── scroll sync ─────────────────────────────────────────────
function syncScrollFromLeft() {
  if (syncingScroll) return;
  syncingScroll = true;
  requestAnimationFrame(() => {
    const sl = editorL?.scrollDOM, sr = editorR?.scrollDOM;
    if (sl && sr) sr.scrollTop = sl.scrollTop;
    syncingScroll = false;
  });
}
function syncScrollFromRight() {
  if (syncingScroll) return;
  syncingScroll = true;
  requestAnimationFrame(() => {
    const sl = editorL?.scrollDOM, sr = editorR?.scrollDOM;
    if (sl && sr) sl.scrollTop = sr.scrollTop;
    syncingScroll = false;
  });
}

// ── apply typography ────────────────────────────────────────
function applyTypography(text) {
  let ellipses = 0, dashes = 0, dquotes = 0, squotes = 0;

  let t = text
    // Ellipsis: ... → …
    .replace(/\.\.\.(?!\.)/g, (m) => { ellipses++; return '\u2026'; })
    // Em-dash: --- or -- → —
    .replace(/---/g, (m) => { dashes++; return '\u2014'; })
    .replace(/--/g,  (m) => { dashes++; return '\u2014'; })
    // Opening double quote: after start-of-line, whitespace, or open bracket
    .replace(/(^|[\s\(\[\{\u2014])"(?=[^\s])/gm, (m, p1) => { dquotes++; return p1 + '\u201C'; })
    // Remaining " → closing double quote
    .replace(/"/g, (m) => { dquotes++; return '\u201D'; })
    // Apostrophes in contractions (it's, don't, we're)
    .replace(/(\w)'(\w)/g, (m, a, b) => { squotes++; return a + '\u2019' + b; })
    // Opening single quote: after start-of-line, whitespace, open bracket
    .replace(/(^|[\s\(\[\{\u2014])'(?=[^\s])/gm, (m, p1) => { squotes++; return p1 + '\u2018'; })
    // Remaining ' → closing single quote / apostrophe
    .replace(/'/g, (m) => { squotes++; return '\u2019'; });

  return { result: t, counts: { ellipses, dashes, dquotes, squotes } };
}

// ── background comparison ────────────────────────────────────────
// A worker owns one document snapshot. Its first message enables navigation
// and folding, then it sends character ranges for the same source offsets.
let comparison = null;
let afterLayout = null;
const unified = document.getElementById('unified-content');
const previous = document.getElementById('change-prev');
const next = document.getElementById('change-next');
const fold = document.getElementById('fold-unchanged');
const retry = document.getElementById('diff-retry');
const changeCount = document.getElementById('change-count');
let review = null, active = 0, pending = false;
const expanded = new Set();

function controls() {
  const count = review?.changes.length || 0;
  previous.disabled = next.disabled = pending || count < 2;
  fold.disabled = pending || !review?.gaps.length;
  fold.setAttribute('aria-pressed', String(opts.fold));
  changeCount.textContent = pending ? '…' : count ? `${active + 1} of ${count}` : '0 changes';
  changeCount.setAttribute('aria-busy', String(pending || !!comparison));
  changeCount.title = pending ? 'Comparing lines' : comparison ? 'Highlighting edits' : 'Change position';
}

function stopComparison() {
  clearTimeout(diffTimer);
  diffTimer = null;
  comparison?.terminate();
  comparison = null;
}

function scheduleDiff() {
  stopComparison();
  afterLayout = null;
  pending = true;
  retry.hidden = true;
  controls();
  diffTimer = setTimeout(runDiff, 200);
}

function comparisonFailed(error) {
  console.error('Comparison failed', error);
  stopComparison();
  afterLayout = null;
  if (pending) {
    review = null;
    unified.replaceChildren();
    document.getElementById('diff-stats').replaceChildren();
    for (const view of [editorL, editorR]) view.dispatch({ effects: [
      setDecosEffect.of(Decoration.none), setSpace.of(Decoration.none)
    ] });
  }
  pending = false;
  controls();
  retry.hidden = false;
  showToast('Could not finish comparing. Your text is still here. Try again.');
}

function runDiff() {
  stopComparison();
  pending = true;
  retry.hidden = true;
  const docs = [editorL.state.doc, editorR.state.doc];
  const sources = docs.map(doc => doc.toString());
  try {
    updateLanguages(...sources);
    updateEmptyState();
    updateOutline(sources[0]);
    controls();
    const worker = new Worker('src/tools/diff/diff-worker.js');
    comparison = worker;
    worker.onerror = worker.onmessageerror = event => {
      if (comparison === worker) comparisonFailed(event.error || event);
    };
    worker.onmessage = ({ data: { layout, marks, done } }) => {
      if (comparison !== worker) return;
      try {
        if (done) stopComparison();
        if (layout) {
          showLayout(layout, docs);
          const action = afterLayout;
          afterLayout = null;
          if (action) requestAnimationFrame(() => {
            if (!pending && review?.docs === docs) action();
          });
        } else {
          for (const side of [0, 1]) {
            for (const [line, ranges] of marks[side]) review.marks[side].set(line, ranges);
          }
          if (marks[0].size || marks[1].size) paint();
          else controls();
        }
      } catch (error) {
        comparisonFailed(error);
      }
    };
    worker.postMessage({ sources, options: opts });
  } catch (error) {
    comparisonFailed(error);
  }
  saveToStorage();
}

function showLayout(layout, docs) {
  const old = review?.changes[active];
  review = { ...layout, docs, marks: [new Map(), new Map()], syntax: [] };
  active = 0;
  if (old) {
    const distance = block => Math.abs(block.start[0] - old.start[0]) + Math.abs(block.start[1] - old.start[1]);
    review.changes.forEach((block, i) => {
      if (distance(block) < distance(review.changes[active])) active = i;
    });
  }
  const keys = new Set(review.gaps.map(g => g.key));
  for (const key of expanded) if (!keys.has(key)) expanded.delete(key);
  // A freshly edited line can become unchanged. Never fold away the typing cursor.
  if (opts.fold) {
    [editorL, editorR].forEach((view, side) => {
      if (!view.hasFocus) return;
      const number = docs[side].lineAt(view.state.selection.main.head).number;
      const gap = review.gaps.find(g => number >= g.start[side] && number < g.start[side] + g.length);
      if (gap) expanded.add(gap.key);
    });
  }
  updateStats();
  pending = false;
  paint();
}

function lineClass(block, side, number) {
  if (!block.changed) return '';
  const moved = review.moved[side].has(number);
  const cls = moved ? (side ? 'diff-move-to' : 'diff-move-from') : (side ? 'diff-add-line' : 'diff-del-line');
  return cls + (block.index === active ? ' diff-current' : '');
}

function markClass(side, from, to) {
  return (side ? 'diff-add-char' : 'diff-del-char') + (from === to ? ' diff-point' : '');
}

function gapLabel(gap) {
  return expanded.has(gap.key) ? `Collapse ${gap.length} unchanged lines` : `${gap.length} hidden lines`;
}

class Point extends WidgetType {
  constructor(cls) { super(); this.cls = cls; }
  eq(other) { return this.cls === other.cls; }
  toDOM() {
    const marker = document.createElement('span');
    marker.className = this.cls;
    return marker;
  }
}

class FoldButton extends WidgetType {
  constructor(gap) {
    super();
    this.key = gap.key;
    this.label = gapLabel(gap);
  }
  eq(other) { return this.key === other.key && this.label === other.label; }
  get estimatedHeight() { return 28; }
  toDOM() {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'diff-fold';
    button.dataset.gap = this.key;
    button.textContent = this.label;
    button.setAttribute('aria-expanded', String(expanded.has(this.key)));
    return button;
  }
}

function paint() {
  controls();
  if (!review) return;
  if (viewMode === 'unified') return renderUnified();
  [editorL, editorR].forEach((view, side) => {
    const doc = view.state.doc, ranges = [];
    for (const block of review.blocks) {
      if (block.changed) {
        for (let n = block.start[side]; n < block.start[side] + block.count[side]; n++) {
          const line = doc.line(n);
          ranges.push(Decoration.line({ class: lineClass(block, side, n) }).range(line.from));
          for (const [from, to] of review.marks[side].get(n) || []) {
            const cls = markClass(side, from, to);
            ranges.push(from === to
              ? Decoration.widget({ widget: new Point(cls), side: 1 }).range(from)
              : Decoration.mark({ class: cls }).range(from, to));
          }
        }
      } else if (opts.fold && block.gap) {
        const gap = block.gap, start = gap.start[side];
        const from = doc.line(start).from;
        const widget = new FoldButton(gap);
        ranges.push(expanded.has(gap.key)
          ? Decoration.widget({ widget, block: true, side: -1 }).range(from)
          : Decoration.replace({ widget, block: true }).range(from, doc.line(start + gap.length - 1).to));
      }
    }
    view.dispatch({ effects: setDecosEffect.of(Decoration.set(ranges, true)) });
  });
  queueAlignment();
}

// Parse each source independently so removed lines and folds never change
// the syntax of the other side. Reuse tokens across worker batches and folds.
function unifiedTokens(view, side) {
  const { state } = view;
  const language = state.facet(languageFacet);
  if (!language) return [];
  const style = state.facet(EditorView.darkTheme) ? oneDarkHighlightStyle : defaultHighlightStyle;
  const cached = review.syntax[side];
  if (cached?.language === language && cached.style === style) return cached.tokens;

  const tokens = [];
  try {
    const doc = review.docs[side];
    // Stream modes may skip offscreen ranges even in a full-length editor tree.
    let tree = syntaxTree(state);
    if (language instanceof StreamLanguage || tree.length !== doc.length) {
      tree = language.parser.parse(doc.toString());
    }
    highlightTree(tree, style, (from, to, cls) => tokens.push({ from, to, cls }));
  } catch (error) {
    console.error('Unified syntax highlighting failed', error);
    tokens.length = 0;
    showToast('Could not highlight the code. Your changes are still visible.');
  }
  review.syntax[side] = { language, style, tokens };
  return tokens;
}

// Each side is rendered in document order. Clip tokens at line and edit
// boundaries so a single edit can wrap several colors or split a token.
function unifiedText(tokens) {
  const escape = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  let index = 0;
  return (line, from, to) => {
    let html = '';
    while (from < to) {
      while (index < tokens.length && tokens[index].to <= from) index++;
      const token = tokens[index];
      const styled = token && token.from <= from;
      const end = Math.min(to, styled ? token.to : token?.from ?? to);
      const text = escape(line.text.slice(from - line.from, end - line.from));
      html += styled ? `<span class="${token.cls}">${text}</span>` : text;
      from = end;
    }
    return html;
  };
}

function renderUnified() {
  const writers = [editorL, editorR].map((view, side) => unifiedText(unifiedTokens(view, side)));
  let html = '';
  for (const block of review.blocks) {
    if (block.changed) html += `<section data-change="${block.index}">`;
    for (const side of block.changed ? [0, 1] : [0]) {
      const gap = block.gap;
      for (let n = block.start[side]; n < block.start[side] + block.count[side]; n++) {
        if (opts.fold && gap && n === gap.start[side]) {
          const open = expanded.has(gap.key);
          html += `<button class="diff-fold" data-gap="${gap.key}" aria-expanded="${open}">${gapLabel(gap)}</button>`;
          if (!open) { n += gap.length - 1; continue; }
        }
        const line = review.docs[side].line(n);
        const prefix = !block.changed ? ' ' : review.moved[side].has(n) ? '⇕' : side ? '+' : '−';
        html += `<div data-line="${side}-${n}" class="diff-row ${lineClass(block, side, n)}"><span class="diff-prefix">${prefix}</span>`;
        const write = writers[side];
        let pos = line.from;
        for (const [from, to] of review.marks[side].get(n) || []) {
          html += write(line, pos, from);
          html += `<span class="${markClass(side, from, to)}">${write(line, from, to)}</span>`;
          pos = to;
        }
        html += write(line, pos, line.to) + '</div>';
      }
    }
    if (block.changed) html += '</section>';
  }
  unified.innerHTML = html;
}

// Keep spacers separate from text marks so navigation never resets measured heights.
const setSpace = StateEffect.define();
const spaceField = StateField.define({
  create: () => Decoration.none,
  update(value, tr) {
    for (const e of tr.effects) if (e.is(setSpace)) return e.value;
    return tr.docChanged ? mapDuringEdit(value, tr) : value;
  },
  provide: f => EditorView.decorations.from(f),
});

class Spacer extends WidgetType {
  constructor(height) { super(); this.height = height; }
  get estimatedHeight() { return this.height; }
  eq(other) { return this.height === other.height; }
  toDOM() {
    const wrapper = document.createElement('div');
    const gap = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    gap.setAttribute('height', this.height);
    gap.setAttribute('width', '100%');
    gap.setAttribute('aria-hidden', 'true');
    gap.classList.add('diff-spacer');
    wrapper.append(gap);
    return wrapper;
  }
}

let aligning = false;
function queueAlignment() {
  if (aligning || pending || !review || viewMode !== 'split') return;
  aligning = true;
  requestAnimationFrame(() => {
    aligning = false;
    if (pending || !review || viewMode !== 'split') return;
    const views = [editorL, editorR];
    const old = views.map(v => v.state.field(spaceField).iter());
    const offsets = [0, 0], ranges = [[], []];
    // lineBlockAt includes earlier spacers. Remove their height before adding the new ones.
    function align(lines) {
      const positions = views.map((v, s) => lines ? v.state.doc.line(lines[s]).from : v.state.doc.length);
      const tops = views.map((v, s) => {
        const it = old[s];
        while (it.value && (!lines || it.from < positions[s])) {
          offsets[s] -= it.value.spec.widget.height;
          it.next();
        }
        return offsets[s] + (lines ? v.lineBlockAt(positions[s]).top : v.contentHeight);
      });
      const height = Math.abs(tops[0] - tops[1]);
      if (height < 0.5) return;
      const side = tops[0] < tops[1] ? 0 : 1;
      offsets[side] += height;
      const widget = new Spacer(height);
      ranges[side].push(Decoration.widget({ widget, block: true, side: lines ? -1 : 1 }).range(positions[side]));
    }
    if (window.innerWidth >= 768 && review.changes.length) {
      for (const block of review.blocks) {
        if (block.changed) continue;
        align(block.start);
        if (!opts.wordWrap) continue;
        // Check visible wrapped context as the virtualized editors measure it.
        const [a, b] = block.start;
        const start = Math.max(1, editorL.state.doc.lineAt(editorL.viewport.from).number - a);
        const end = Math.min(block.count[0], editorL.state.doc.lineAt(editorL.viewport.to).number - a + 1);
        for (let i = start; i < end; i++) {
          const gap = block.gap;
          if (opts.fold && gap && !expanded.has(gap.key) && a+i >= gap.start[0] && a+i < gap.start[0]+gap.length) {
            i = gap.start[0] + gap.length - a - 1;
            continue;
          }
          align([a+i, b+i]);
        }
      }
      align(null);
    }
    views.forEach((v, s) => {
      const existing = v.state.field(spaceField);
      const it = existing.iter();
      if (existing.size === ranges[s].length && ranges[s].every(r => {
        const equal = r.from === it.from && Math.abs(r.value.spec.widget.height - it.value.spec.widget.height) < 0.5;
        it.next();
        return equal;
      })) return;
      v.dispatch({ effects: setSpace.of(Decoration.set(ranges[s], true)) });
    });
  });
}

function reveal(view, number) {
  if (!opts.fold || pending || !review) return;
  const s = view === editorL ? 0 : 1;
  const gap = review.gaps.find(g => number >= g.start[s] && number < g.start[s] + g.length);
  if (gap && !expanded.has(gap.key)) {
    expanded.add(gap.key);
    paint();
    return true;
  }
}

function editorUpdated(update) {
  if (update.docChanged) {
    update.changes.iterChangedRanges((from, to) => {
      if (!from && to === update.startState.doc.length) {
        review = null;
        expanded.clear();
      }
    });
    scheduleDiff();
  } else if (update.selectionSet && opts.fold) {
    const view = update.view;
    requestAnimationFrame(() => {
      if (view !== editorL && view !== editorR) return;
      const pos = view.state.selection.main.head;
      if (reveal(view, view.state.doc.lineAt(pos).number))
        view.dispatch({ effects: EditorView.scrollIntoView(pos) });
    });
  }
  if (update.geometryChanged || update.viewportChanged) queueAlignment();
}

function centerChange() {
  if (pending) return;
  const block = review?.changes[active];
  if (!block) return;
  if (viewMode === 'unified') {
    unified.querySelector(`[data-change="${active}"]`)?.scrollIntoView({ block: 'center' });
  } else {
    const side = block.count[0] ? 0 : 1;
    const view = side ? editorR : editorL;
    const pos = view.state.doc.line(block.start[side]).from;
    view.dispatch({ effects: EditorView.scrollIntoView(pos, { y: 'center' }) });
  }
}

function navigate(delta) {
  if (pending || !review?.changes.length) return;
  const total = review.changes.length;
  const previousIndex = active;
  active = (active + delta + total) % total;
  if (viewMode === 'unified') {
    controls();
    unified.querySelectorAll(`[data-change="${previousIndex}"] .diff-row`).forEach(row => row.classList.remove('diff-current'));
    unified.querySelectorAll(`[data-change="${active}"] .diff-row`).forEach(row => row.classList.add('diff-current'));
  } else paint();
  centerChange();
}
previous.onclick = () => navigate(-1);
next.onclick = () => navigate(1);
retry.onclick = runDiff;
document.addEventListener('keydown', event => {
  if (event.defaultPrevented || event.key !== 'F7' || event.altKey || event.ctrlKey || event.metaKey || next.disabled) return;
  event.preventDefault();
  navigate(event.shiftKey ? -1 : 1);
});
fold.onclick = () => {
  opts.fold = !opts.fold;
  expanded.clear();
  paint();
  saveToStorage();
  requestAnimationFrame(centerChange);
};
document.querySelector('main').addEventListener('click', event => {
  const button = event.target.closest('button[data-gap]');
  if (!button || pending) return;
  const key = button.dataset.gap;
  const pane = button.closest('.cm-scroller') || unified;
  const top = button.getBoundingClientRect().top;
  if (expanded.has(key)) expanded.delete(key);
  else expanded.add(key);
  paint();
  requestAnimationFrame(() => {
    const replacement = pane.querySelector(`[data-gap="${key}"]`);
    if (!replacement) return;
    pane.scrollTop += replacement.getBoundingClientRect().top - top;
    replacement.focus({ preventScroll: true });
  });
});

function updateStats() {
  const el = document.getElementById('diff-stats');
  const [left, right] = review.docs.map(doc => doc.lines - Number(doc.line(doc.lines).length === 0));
  let added = 0, removed = 0;
  for (const block of review.changes) {
    removed += block.count[0];
    added += block.count[1];
  }
  el.innerHTML = `
    <span class="stat-add inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold text-emerald-600 bg-emerald-500/10">+${added}</span>
    <span class="stat-del inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold text-rose-600 bg-rose-500/10">−${removed}</span>
    <span class="text-[var(--text-tertiary)] text-[11px]">${left}↔${right} lines</span>`;
  el.classList.remove('hidden');
  el.classList.add('flex');
}

// ── empty state ─────────────────────────────────────────────
function updateEmptyState() {
  const hasContent = (editorL?.state.doc.length ?? 0) + (editorR?.state.doc.length ?? 0) > 0;
  document.getElementById('empty-state').classList.toggle('hidden', hasContent);
}

// ── tab title sync ──────────────────────────────────────────
function updateTabTitle() {
  const leftName = document.getElementById('lbl-left').textContent.trim() || 'Untitled Left';
  const rightName = document.getElementById('lbl-right').textContent.trim() || 'Untitled Right';
  const titleString = `${leftName} ↔ ${rightName} | Diff Explorer`;
  document.title = titleString;

  // Sync title changes with the parent workspace environment
  if (window.parent && window.parent !== window) {
    const targetOrigin = window.location.origin && window.location.origin !== 'null'
      ? window.location.origin : '*';
    window.parent.postMessage({
      type: 'titleChange',
      title: `${leftName} ↔ ${rightName}`
    }, targetOrigin);
  }
}

// ── outline ─────────────────────────────────────────────────
function updateOutline(content) {
  const el = document.getElementById('outline-list');
  if (!content?.trim()) { el.innerHTML = '<div class="text-[var(--text-tertiary)] italic p-4 text-center">No content yet.</div>'; return; }

  const symbols = [];
  content.split('\n').forEach((line, i) => {
    const md  = line.match(/^(#{1,6})\s+(.+)/);
    const fn  = line.match(/^(?:export\s+)?(?:async\s+)?function[\s*]+(\w+)/);
    const cls = line.match(/^(?:export\s+)?(?:abstract\s+)?class\s+(\w+)/);
    const arr = line.match(/^(?:export\s+)?(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s*)?\(?.*?\)?\s*=>/);
    const pyd = line.match(/^(?:\s*)def\s+(\w+)/);
    const pyc = line.match(/^class\s+(\w+)/);
    if (md)  symbols.push({ level: md[1].length,  text: md[2],          line: i, icon: '§' });
    else if (fn)  symbols.push({ level: 1, text: fn[1]+'()',  line: i, icon: 'ƒ' });
    else if (cls) symbols.push({ level: 1, text: cls[1],       line: i, icon: '⊡' });
    else if (arr) symbols.push({ level: 2, text: arr[1]+' →', line: i, icon: 'ƒ' });
    else if (pyd) symbols.push({ level: 2, text: 'def '+pyd[1]+'()', line: i, icon: 'ƒ' });
    else if (pyc) symbols.push({ level: 1, text: 'class '+pyc[1], line: i, icon: '⊡' });
  });

  if (!symbols.length) { el.innerHTML = '<div class="text-[var(--text-tertiary)] italic p-4 text-center">No symbols found.</div>'; return; }

  // Build with DOM APIs so file content (headings, comments) is never parsed as HTML.
  const fragment = document.createDocumentFragment();
  symbols.forEach(s => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `file-item hover:text-violet-600 dark:hover:text-violet-400 transition-colors duration-150 py-1 outline-indent-${Math.min(6, Math.max(1, s.level))}`;
    button.dataset.line = String(s.line);
    button.title = `Line ${s.line + 1}: ${s.text}`;
    const icon = document.createElement('span');
    icon.className = 'outline-icon opacity-60 font-mono shrink-0 mr-1.5';
    icon.textContent = s.icon;
    const label = document.createElement('span');
    label.className = 'truncate';
    label.textContent = s.text;
    button.append(icon, label);
    fragment.appendChild(button);
  });
  el.replaceChildren(fragment);
}

document.getElementById('outline-list').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-line]');
  if (button) window.jumpToLine(Number(button.dataset.line));
});

window.jumpToLine = function(lineIdx) {
  if (pending) {
    afterLayout = () => window.jumpToLine(lineIdx);
    return;
  }
  const number = lineIdx + 1;
  reveal(editorL, number);
  const block = review?.blocks.find(b => number >= b.start[0] && number < b.start[0] + b.count[0]);
  const target = block ? block.start[1] + Math.min(number - block.start[0], Math.max(0, block.count[1] - 1)) : number;
  if (viewMode === 'unified') {
    unified.querySelector(`[data-line="0-${lineIdx + 1}"]`)?.scrollIntoView({ block: 'center' });
  } else [editorL, editorR].forEach(ed => {
    if (!ed) return;
    const doc = ed.state.doc;
    const l   = Math.min(ed === editorL ? number : target, doc.lines);
    const pos = doc.line(l).from;
    ed.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'center' }) });
    
    // Smooth flash indicator
    ed.dom.classList.add('outline-flash');
    setTimeout(() => ed.dom.classList.remove('outline-flash'), 700);
  });

  // Close overlay drawer instantly on mobile interaction to maximize visibility
  if (window.innerWidth < 768) {
    document.body.classList.remove('mobile-sidebar-active');
  }
};

// ── view mode ────────────────────────────────────────────────
window.setView = function(mode) {
  viewMode = mode;
  document.getElementById('view-split').classList.toggle('hidden', mode !== 'split');
  document.getElementById('view-unified').classList.toggle('hidden', mode !== 'unified');

  const bs = document.getElementById('btn-view-split');
  const bu = document.getElementById('btn-view-unified');
  
  bs.classList.remove('active');
  bu.classList.remove('active');
  
  (mode === 'split' ? bs : bu).classList.add('active');
  if (!editorL) return;
  if (pending) {
    afterLayout = centerChange;
    if (diffTimer !== null) runDiff();
  } else {
    paint();
    requestAnimationFrame(centerChange);
  }
  saveToStorage();
};

// ── outline toggle ────────────────────────────────────────────
window.toggleOutline = function() {
  const sidebar = document.getElementById('outline-sidebar');
  const btn     = document.getElementById('btn-outline');
  if (window.innerWidth < 768) {
    const active = document.body.classList.toggle('mobile-sidebar-active');
    btn.classList.toggle('bg-violet-600', active);
    btn.classList.toggle('text-white', active);
    btn.classList.toggle('border-violet-600', active);
    return;
  }
  outlineOpen = !outlineOpen;
  if (outlineOpen) {
    sidebar.classList.remove('outline-closed');
    btn.classList.add('bg-violet-600','text-white','border-violet-600');
  } else {
    sidebar.classList.add('outline-closed');
    btn.classList.remove('bg-violet-600','text-white','border-violet-600');
  }
  window.dispatchEvent(new Event('resize'));
};

// ── file loading ─────────────────────────────────────────────
function readFile(file) {
  return new Promise(res => { const r = new FileReader(); r.onload = e => res(e.target.result); r.readAsText(file); });
}

async function loadLeft(file) {
  const text = await readFile(file);
  document.getElementById('lbl-left').textContent = file.name;
  editorL.dispatch({ changes: { from: 0, to: editorL.state.doc.length, insert: text } });
  updateTabTitle();
}

async function loadRight(file) {
  const text = await readFile(file);
  document.getElementById('lbl-right').textContent = file.name;
  editorR.dispatch({ changes: { from: 0, to: editorR.state.doc.length, insert: text } });
  updateTabTitle();
}

const isText = f => f.type.startsWith('text') || !!langForName(f.name) || /\.php$/i.test(f.name);

// Handle drop target feedback consistently across entire body element
document.body.addEventListener('dragover',  e => { e.preventDefault(); document.body.classList.add('drop-active'); });
document.body.addEventListener('dragleave', e => { document.body.classList.remove('drop-active'); });
document.body.addEventListener('drop', async e => {
  e.preventDefault();
  document.body.classList.remove('drop-active');
  const files = Array.from(e.dataTransfer.files).filter(isText);
  if (files[0]) await loadLeft(files[0]);
  if (files[1]) await loadRight(files[1]);
});

document.getElementById('btn-open-left').onclick   = () => document.getElementById('file-input-left').click();
document.getElementById('btn-open-right').onclick  = () => document.getElementById('file-input-right').click();
document.getElementById('btn-open-left-u').onclick  = () => document.getElementById('file-input-left').click();
document.getElementById('btn-open-right-u').onclick = () => document.getElementById('file-input-right').click();
document.getElementById('file-input-left').onchange  = e => e.target.files[0] && loadLeft(e.target.files[0]);
document.getElementById('file-input-right').onchange = e => e.target.files[0] && loadRight(e.target.files[0]);

async function copyFromDiff(side) {
  const view = side === 'left' ? editorL : editorR;
  const name = side === 'left' ? 'Original' : 'Modified';
  if (!view.state.doc.length) {
    showToast(`${name} is empty. Nothing was copied.`);
    return;
  }
  try {
    await navigator.clipboard.writeText(view.state.doc.toString());
    showToast(`${name} copied.`);
  } catch (error) {
    console.error('Could not copy diff text', error);
    showToast('Could not copy. Allow clipboard access and try again.');
  }
}

document.querySelectorAll('[data-copy]').forEach(button => {
  button.onclick = () => copyFromDiff(button.dataset.copy);
});

async function pasteToDiff(side) {
  try {
    if (!navigator.clipboard || !window.isSecureContext) {
      throw new Error('Clipboard API unavailable');
    }
    const text = await navigator.clipboard.readText();
    if (text !== undefined && text !== null) {
      const view = side === 'left' ? editorL : editorR;
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
      // The Paste button replaces the source, so its old filename no longer applies.
      document.getElementById('lbl-' + side).textContent = '';
      updateTabTitle();
      showToast('Pasted from clipboard!');
    }
  } catch (err) {
    console.error('Failed to read clipboard: ', err);
    showToast('Use Ctrl+V / Cmd+V to paste');
  }
}

document.getElementById('btn-paste-left').onclick = () => pasteToDiff('left');
document.getElementById('btn-paste-right').onclick = () => pasteToDiff('right');
document.getElementById('btn-paste-left-u').onclick = () => pasteToDiff('left');
document.getElementById('btn-paste-right-u').onclick = () => pasteToDiff('right');

// ── options ──────────────────────────────────────────────────
const zoomOut = document.getElementById('zoom-out');
const zoomIn = document.getElementById('zoom-in');
const zoomLevel = document.getElementById('zoom-level');

function applyZoom() {
  document.querySelector('main').dataset.zoom = opts.zoom;
  zoomLevel.textContent = opts.zoom + '%';
  zoomOut.disabled = opts.zoom <= 50;
  zoomIn.disabled = opts.zoom >= 250;
  editorL?.requestMeasure();
  editorR?.requestMeasure();
  queueAlignment();
}

function setZoom(percent) {
  opts.zoom = Math.max(50, Math.min(250, percent));
  applyZoom();
  saveToStorage();
}

zoomOut.onclick = () => setZoom(opts.zoom - 10);
zoomIn.onclick = () => setZoom(opts.zoom + 10);
zoomLevel.onclick = () => setZoom(100);

document.getElementById('opt-wrap').onchange = e => {
  opts.wordWrap = e.target.checked;
  const ext = opts.wordWrap ? EditorView.lineWrapping : [];
  editorL?.dispatch({ effects: wrapL.reconfigure(ext) });
  editorR?.dispatch({ effects: wrapR.reconfigure(ext) });
  saveToStorage();
};
document.getElementById('opt-ws').onchange   = e => { opts.ignoreWS        = e.target.checked; scheduleDiff(); };
document.getElementById('opt-ci').onchange   = e => { opts.caseInsensitive = e.target.checked; scheduleDiff(); };
document.getElementById('opt-typo').onchange = e => { opts.normalizeTypo   = e.target.checked; scheduleDiff(); };
document.getElementById('btn-typeset').onclick = () => {
  if (!editorR) { showToast('Load a Modified file first.'); return; }
  try {
    const original = editorR.state.doc.toString();
    const { result, counts } = applyTypography(original);
    const total = counts.ellipses + counts.dashes + counts.dquotes + counts.squotes;
    if (total === 0) {
      showToast('Modified already uses typographic punctuation \u2014 nothing to convert.');
      return;
    }
    editorR.dispatch({ changes: { from: 0, to: editorR.state.doc.length, insert: result } });
    const parts = [];
    if (counts.dquotes)  parts.push(`${counts.dquotes} \u201Cdouble quotes\u201D`);
    if (counts.squotes)  parts.push(`${counts.squotes} \u2018single quotes\u2019`);
    if (counts.dashes)   parts.push(`${counts.dashes} \u2014 dashes`);
    if (counts.ellipses) parts.push(`${counts.ellipses} \u2026 ellipses`);
    showToast('\u2713 Typeset: ' + parts.join(', '));
  } catch (err) {
    showToast('Typeset error: ' + err.message);
    console.error('Typeset failed:', err);
  }
};
languageSelect.onchange = () => {
  currentLang = languageSelect.value;
  updateLanguages(editorL.state.doc.toString(), editorR.state.doc.toString());
  if (viewMode === 'unified' && review && !pending) renderUnified();
  saveToStorage();
};

// ── export ───────────────────────────────────────────────────
document.getElementById('btn-copy-patch').onclick = () => {
  const dmp = new diff_match_patch();
  const patches = dmp.patch_make(editorL.state.doc.toString(), editorR.state.doc.toString());
  const patchText = dmp.patch_toText(patches);
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(patchText).catch(() => {
      const textarea = document.createElement('textarea');
      textarea.value = patchText;
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    });
  } else {
    const textarea = document.createElement('textarea');
    textarea.value = patchText;
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
  }
  showToast('Patch copied!');
  document.getElementById('dd-export-menu').classList.remove('visible');
};
document.getElementById('btn-save-html').onclick = () => {
  const e = s => s.replace(/&/g,'&amp;').replace(/</g,'&lt;');
  const blob = new Blob([`<!doctype html><html><head><meta charset="UTF-8"><title>Diff Report</title>
<style>body{display:flex;gap:1rem;padding:1rem;font-family:monospace;font-size:12px}pre{flex:1;border:1px solid #ddd;padding:1rem;border-radius:6px;overflow:auto}</style>
</head><body><pre><b>Original</b>\n\n${e(editorL.state.doc.toString())}</pre><pre><b>Modified</b>\n\n${e(editorR.state.doc.toString())}</pre></body></html>`], { type:'text/html' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download:'diff-report.html' });
  a.click(); URL.revokeObjectURL(a.href);
  document.getElementById('dd-export-menu').classList.remove('visible');
};

// ── clear ────────────────────────────────────────────────────
document.getElementById('btn-clear').onclick = () => {
  // Replace direct window confirm alert with a custom toast confirmation/action trigger
  localStorage.removeItem(STORAGE);
  document.getElementById('lbl-left').textContent = '';
  document.getElementById('lbl-right').textContent = '';
  createEditors('', '');
  document.getElementById('diff-stats').classList.add('hidden');
  document.getElementById('diff-stats').classList.remove('flex');
  showToast('Workspace cleared.');
};

// ── dropdowns ────────────────────────────────────────────────
[['btn-export','dd-export-menu'], ['btn-options','dd-options-menu']].forEach(([btnId, menuId]) => {
  const btn  = document.getElementById(btnId);
  const menu = document.getElementById(menuId);
  if (!btn || !menu) return;

  function positionMenu() {
    const r = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const width = menu.offsetWidth || 220;
    let left = r.left;
    if (left + width > vw - 12) left = Math.max(12, vw - width - 12);
    menu.style.position = 'fixed';
    menu.style.top = `${r.bottom + 4}px`;
    menu.style.left = `${left}px`;
    menu.style.zIndex = '1000';
  }

  btn.addEventListener('click', e => {
    e.stopPropagation();
    const isVisible = menu.classList.contains('visible');
    document.querySelectorAll('.dropdown-menu, .save-dropdown-menu').forEach(m => m.classList.remove('visible'));
    if (!isVisible) {
      menu.classList.add('visible');
      positionMenu();
    }
  });

  menu.addEventListener('click', e => {
    e.stopPropagation();
  });
});

// Close all active dropdown menus when clicking elsewhere on the page
document.addEventListener('click', () => {
  document.getElementById('dd-export-menu')?.classList.remove('visible');
  document.getElementById('dd-options-menu')?.classList.remove('visible');
});

// ── toast ────────────────────────────────────────────────────
let toastTimer;
function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('visible'), 2500);
}

// ── localStorage ─────────────────────────────────────────────
function saveToStorage() {
  if (!editorL) return;
  try {
    localStorage.setItem(STORAGE, JSON.stringify({
      left: editorL.state.doc.toString(),
      right: editorR.state.doc.toString(),
      leftName:  document.getElementById('lbl-left').textContent,
      rightName: document.getElementById('lbl-right').textContent,
      viewMode, opts, lang: currentLang,
    }));
  } catch (error) {
    console.error('Diff storage failed', error);
    showToast('Your comparison is open, but could not be saved on this device.');
  }
}

function loadFromStorage() {
  try {
    const s = JSON.parse(localStorage.getItem(STORAGE));
    if (!s) return false;
    if (s.opts) opts = { ...opts, ...s.opts };
    if (s.lang === 'auto' || languageKeys.includes(s.lang)) { currentLang = s.lang; languageSelect.value = s.lang; }
    if (s.leftName)  document.getElementById('lbl-left').textContent  = s.leftName;
    if (s.rightName) document.getElementById('lbl-right').textContent = s.rightName;
    document.getElementById('opt-wrap').checked = opts.wordWrap ?? false;
    document.getElementById('opt-ws').checked   = opts.ignoreWS;
    document.getElementById('opt-ci').checked   = opts.caseInsensitive;
    document.getElementById('opt-typo').checked = opts.normalizeTypo ?? false;
    if (s.left || s.right) {
      createEditors(s.left || '', s.right || '');
      if (s.viewMode) setView(s.viewMode);
      return true;
    }
  } catch (_) {}
  return false;
}

// ── responsive ───────────────────────────────────────────────
window.addEventListener('resize', () => {
  if (window.innerWidth < 768 && viewMode === 'split') setView('unified');
});

// ── theme watch ──────────────────────────────────────────────
function applyEditorTheme() {
  const t = theme();
  editorL?.dispatch({ effects: themeL.reconfigure(t) });
  editorR?.dispatch({ effects: themeR.reconfigure(t) });
  if (viewMode === 'unified' && review && !pending) renderUnified();
  
  const isDarkMode = isDark();
  [editorL, editorR].forEach(ed => {
    if (!ed) return;
    ed.dom.classList.toggle('theme-dark', isDarkMode);
    ed.dom.classList.toggle('theme-light', !isDarkMode);
  });
}
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyEditorTheme);
window.addEventListener('themechange', applyEditorTheme);

// ── boot ─────────────────────────────────────────────────────
(function boot() {
  setView(viewMode);
  // Mark outline btn active by default
  document.getElementById('btn-outline').classList.add('bg-violet-600','text-white','border-violet-600');
  if (!loadFromStorage()) createEditors('', '');
  applyZoom();

  const fromWorkspace = window.parent !== window && new URLSearchParams(location.search).get('from') === 'utv';
  const sender = fromWorkspace ? window.parent : window.name.startsWith('tab_utv_') && window.opener;
  if (sender && location.origin !== 'null' && !editorL.state.doc.length && !editorR.state.doc.length) {
    const receive = event => {
      const msg = event.data;
      if (event.source !== sender || event.origin !== location.origin || msg?.type !== 'loadComparison') return;
      window.removeEventListener('message', receive);
      if (typeof msg.left !== 'string' || typeof msg.right !== 'string' ||
          editorL.state.doc.length || editorR.state.doc.length) {
        sender.postMessage({ type: 'error', code: 'load_failed' }, location.origin);
        return;
      }
      document.getElementById('lbl-left').textContent = 'Input';
      document.getElementById('lbl-right').textContent = 'Output';
      createEditors(msg.left, msg.right);
      saveToStorage();
      sender.postMessage({ type: 'loadContentAck' }, location.origin);
    };
    window.addEventListener('message', receive);
    setTimeout(() => window.removeEventListener('message', receive), 10000);
    sender.postMessage({ type: 'ready' }, location.origin);
  }

  if (window.parent && window.parent !== window) {
    const targetOrigin = window.location.origin && window.location.origin !== 'null'
      ? window.location.origin : '*';
    window.parent.postMessage({
      type: 'toolSelection',
      url: window.location.pathname.split('/').pop() + window.location.search
    }, targetOrigin);
  }
})();
