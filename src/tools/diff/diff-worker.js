'use strict';

// This worker owns a single snapshot. The editor terminates it on the next edit.
importScripts('../../../vendor/codemirror/diff-match-patch.min.js');

self.onmessage = ({ data: { sources, options } }) => {
  const dmp = new DiffMatchPatch();
  // No deadlines. Even the line comparison must finish before we pair replacements.
  dmp.Diff_Timeout = 0;
  const encoded = dmp.diff_linesToChars_(norm(sources[0], options), norm(sources[1], options));
  const diffs = dmp.diff_main(encoded.chars1, encoded.chars2, false);
  dmp.diff_charsToLines_(diffs, encoded.lineArray);

  const layout = compareBlocks(diffs);
  const jobs = layout.changes.filter(block => block.count.every(Boolean) &&
    block.start.every((line, side) => !layout.moved[side].has(line)));
  self.postMessage({ layout, done: !jobs.length });
  if (!jobs.length) return;

  // Keep raw document offsets even when comparison options ignore some characters.
  const starts = sources.map(text => {
    const offsets = [0];
    for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) offsets.push(i + 1);
    return offsets;
  });
  for (const block of jobs) {
    block.from = block.start.map((line, side) => starts[side][line - 1]);
    block.to = block.start.map((line, side) => {
      const next = starts[side][line - 1 + block.count[side]];
      return next === undefined ? sources[side].length : next - 1;
    });
    block.size = block.to[0] - block.from[0] + block.to[1] - block.from[1];
  }

  // Finish small edits first. Batch only the delivery of marks, never the work.
  jobs.sort((a, b) => a.size - b.size);
  let marks = [new Map(), new Map()];
  let sent = performance.now();
  for (let i = 0; i < jobs.length; i++) {
    const block = jobs[i];
    const texts = sources.map((text, side) => text.slice(block.from[side], block.to[side]));
    refine(dmp, texts, options, block, marks);
    const done = i === jobs.length - 1;
    if (done || performance.now() - sent >= 100) {
      self.postMessage({ marks, done });
      marks = [new Map(), new Map()];
      sent = performance.now();
    }
  }
};

// ── normalise ───────────────────────────────────────────────
function norm(text, opts) {
  if (opts.normalizeTypo) {
    // Normalize typographic punctuation to plain ASCII equivalents
    text = text
      .replace(/[\u2018\u2019\u201A\u201B\u2032\u2035\u02BC]/g, "'")
      .replace(/[\u201C\u201D\u201E\u201F\u2033\u2036]/g, '"')
      .replace(/[\u2013\u2014\u2015\u2212]/g, '-')
      .replace(/\u2026/g, '...')
      .replace(/[\u00A0\u202F\u2009\u2008]/g, ' ');
  }
  if (opts.ignoreWS) {
    // Trim leading/trailing whitespace per line and collapse internal whitespace
    text = text.split('\n').map(l => l.trim().replace(/[ \t]+/g, ' ')).join('\n');
  }
  if (opts.caseInsensitive) text = text.toLowerCase();
  return text;
}

// ── line count helper ───────────────────────────────────────
function lineCount(text) {
  if (!text) return 0;
  const p = text.split('\n');
  return (p.length > 1 && p[p.length - 1] === '') ? p.length - 1 : p.length;
}

// ── move detection ───────────────────────────────────────────
function detectMovedBlocks(lineDiffs) {
  const delSegs = [];
  const insByKey = new Map();
  let lLine = 1, rLine = 1;

  for (const [op, text] of lineDiffs) {
    const cnt = lineCount(text);
    const key = text.trim();
    if (op === -1) {
      delSegs.push({ key, fromLine: lLine, toLine: lLine + cnt - 1 });
      lLine += cnt;
    } else if (op === 1) {
      if (key) {
        let bucket = insByKey.get(key);
        if (!bucket) { bucket = { items: [], cursor: 0 }; insByKey.set(key, bucket); }
        bucket.items.push({ fromLine: rLine, toLine: rLine + cnt - 1 });
      }
      rLine += cnt;
    } else {
      lLine += cnt;
      rLine += cnt;
    }
  }

  const movedFromLines = new Set();
  const movedToLines   = new Set();

  for (const del of delSegs) {
    if (!del.key) continue;
    const bucket = insByKey.get(del.key);
    if (!bucket || bucket.cursor >= bucket.items.length) continue;
    const ins = bucket.items[bucket.cursor++];
    for (let l = del.fromLine; l <= del.toLine; l++) movedFromLines.add(l);
    for (let l = ins.fromLine; l <= ins.toLine; l++) movedToLines.add(l);
  }

  return { movedFromLines, movedToLines };
}

function compareBlocks(diffs) {
  const { movedFromLines, movedToLines } = detectMovedBlocks(diffs);
  const result = { blocks: [], changes: [], gaps: [], moved: [movedFromLines, movedToLines] };
  const cursor = [1, 1];
  for (let i = 0; i < diffs.length;) {
    const block = { start: [...cursor], count: [0, 0], changed: diffs[i][0] !== 0 };
    result.blocks.push(block);
    do {
      const [op, text] = diffs[i++];
      const size = lineCount(text);
      if (op !== 1) block.count[0] += size;
      if (op !== -1) block.count[1] += size;
    } while (block.changed && i < diffs.length && diffs[i][0] !== 0);
    for (const side of [0, 1]) cursor[side] += block.count[side];
    if (block.changed) {
      block.index = result.changes.push(block) - 1;
    } else if (i < diffs.length || result.changes.length) {
      const before = result.changes.length ? 3 : 0;
      const length = block.count[0] - before - (i < diffs.length ? 3 : 0);
      if (length >= 5) {
        const start = block.start.map(n => n + before);
        block.gap = { start, length, key: start.join('-') + '-' + length };
        result.gaps.push(block.gap);
      }
    }
  }
  return result;
}

function refine(dmp, texts, options, block, marks) {
  const positions = [0, 0];
  const parts = dmp.diff_main(texts[0], texts[1], false);
  // Merge incidental letter matches inside rewrites before placing word boundaries.
  dmp.diff_cleanupSemantic(parts);

  // Completely rewritten blocks already have a full-line tint. Preserve even a
  // short shared identifier or phrase in a large edit, regardless of its ratio.
  if (!parts.some(([op, text]) => !op && /[\p{L}\p{N}_]/u.test(text)) &&
      parts.some(([op]) => op === -1) && parts.some(([op]) => op === 1)) return;

  const edits = [[], []];
  for (let i = 0; i < parts.length;) {
    if (!parts[i][0]) {
      const length = parts[i++][1].length;
      positions[0] += length;
      positions[1] += length;
      continue;
    }
    const changed = ['', ''];
    while (i < parts.length && parts[i][0]) {
      const [op, value] = parts[i++];
      changed[op === -1 ? 0 : 1] += value;
    }
    const different = norm(changed[0], options) !== norm(changed[1], options);
    // Prefer the boundary before a shared space when inserting a complete sentence.
    // Both placements describe the same text, but this keeps the next sentence intact.
    const added = changed[0] || changed[1];
    const shift = (!changed[0] || !changed[1]) && added.endsWith(' ') &&
      texts.every((text, s) => text[positions[s] - 1] === ' ');
    for (const s of [0, 1]) {
      let from = positions[s];
      positions[s] += changed[s].length;
      if (!different) continue;
      let to = positions[s];
      if (shift) { from--; to--; }
      const text = texts[s];
      // A shared UTF-16 surrogate is not a shared character.
      if (from > 0 && from < text.length && /[\uDC00-\uDFFF]/.test(text[from])) from--;
      if (to < text.length && /[\uDC00-\uDFFF]/.test(text[to])) to++;
      const last = edits[s].at(-1);
      if (last && last[1] >= from) last[1] = Math.max(last[1], to);
      else edits[s].push([from, to]);
    }
  }

  // Project the ordered edits onto source lines in a single forward pass per side.
  for (const side of [0, 1]) {
    const text = texts[side];
    let number = block.start[side], end = text.indexOf('\n');
    for (const [from, to] of edits[side]) {
      let start = from;
      while (end !== -1 && end < start) {
        number++;
        end = text.indexOf('\n', end + 1);
      }
      for (;;) {
        const ranges = marks[side].get(number) || [];
        const stop = end === -1 ? to : Math.min(end, to);
        ranges.push([block.from[side] + start, block.from[side] + stop]);
        marks[side].set(number, ranges);
        if (end === -1 || to <= end + 1) break;
        number++;
        start = end + 1;
        end = text.indexOf('\n', start);
      }
    }
  }
}
