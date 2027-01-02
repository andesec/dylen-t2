# Changelog

## 1.7.2

- This release keeps the extension version in sync with Dylen T2. The iOS viewport focus-zoom fix applies to the web app. The extension's Markdown and JSON tools are unchanged.

## 1.7.1

- This release keeps the extension version in sync with Dylen T2. The syntax highlighting fix applies to Diff Explorer in the web app. The extension's Markdown and JSON tools are unchanged.

## 1.7.0

- This release keeps the extension version in sync with Dylen T2. Conversion recipes, file handling and the new Base64 & URL editor are available in the web app. The VS Code extension still provides Markdown and JSON editing.

## 1.6.1

- **Keep JSON values intact.** Pasting preserves quoted strings. Format preserves large numbers and repeated fields. Tree View warns when it rounds numbers or hides repeated fields.
- **Review repairs before applying them.** Format flags invalid JSON. Fix/Clean JSON previews the proposed change and leaves the original untouched if repair fails.
- **Keep edits and undo history.** Unescape Newlines opens a read-only preview. Switching word wrap or themes preserves Undo.
- **Browse large collections.** Tree View displays up to 200 entries at a time in each branch. Choose Show more to load the next group.

## 1.6.0

- This release keeps the extension version in sync with Dylen T2. The new Diff Explorer features are available in the web app. The extension's Markdown and JSON tools are unchanged.

## 1.5.3

- **Cleaner toolbar in narrow panels:** Header controls now share one plain style with even sizes and spacing. Save keeps an accent colour, and a light tint shows what is switched on.

## 1.5.2

- **Phone header fixes:** The sidebar button now stays put while the row scrolls, and header buttons share one size and colour scheme.

## 1.5.1

- **Diagram zoom fixed:** Expanded Mermaid diagrams keep their colors, text and connector lines.
- **More room on phones:** Header actions now sit in one swipeable row, with the sidebar button fixed in place.

## 1.5.0

- **Stronger Markdown security:** Hardened Markdown sanitization against DOM clobbering, scoped Mermaid rendering to newly created diagram nodes, restricted embedded comment IDs with strict validation and `CSS.escape()`, and hardened remote image export fetching (no credentials, timeout, byte cap, MIME check, fenced-block skip).
- **Faster Markdown & JSON editing:** Eliminated JSON repair freezes on malformed or truncated input, debounced keystroke persistence/title/footer updates, skipped hidden preview renders while editing, added lazy single-root JSON tree rendering with depth caps and BFS **Expand all**, and cleaned up nested runnable code editors and TTS prefetch caches.
- **Reliability & UI/UX fixes:** Fixed transparent PNG alpha preservation on print export, single-pass escape unescaping, Pictures sidebar fenced-image exclusion and `RESIZE ALL` button wrapping, bare fence editing, error toast recovery, **Tools** dropdown dismissal, and safe `try/finally` sync guards.

## 1.4.0

- **Truly offline by default:** Markdown read-aloud no longer loads anything in the background — voice files are only fetched if you actually turn read-aloud on.
- **Smoother theme & editing experience:** Fixed a brief light/dark flash on open when your IDE theme differs from your system theme, aligned editor selection highlights with the active light/dark mode, and fixed undo/redo inside dialogs and input fields.
- **Save formatted JSON directly in your editor:** Choosing **Save Formatted JSON** now formats and saves your open file cleanly inside VS Code.
- **Updated rendering & security:** Updated Markdown, math, diagram, syntax highlighting, and JSON repair engines to their latest releases, with safer error display for malformed JSON files.
- **Cleaner extension overview:** Streamlined the extension description and details page to focus on everyday features.

## 1.3.0

- **More room for your content:** Sleeker single-row toolbars, tighter spacing, and slimmer sidebars across Markdown and JSON views.
- **Refined readability:** Balanced heading and table typography with cleaner toolbar controls and unified sidebar dividers.
- **Reliable comments on tables:** Highlighting comments across multiple table rows or sections now keeps table layouts intact.
- **Clearer read-aloud playback:** Improved phrasing across inline code, table rows, quotes, and long passages.

## 1.2.0

- **Automatic theme sync & 7 palettes:** Matches your editor's Light or Dark mode automatically, with instant switching across Focus, Classic, Forest, Ocean, Cliff, Library, and Aurora.
- **Resizable sidebars:** Drag the sidebar border to resize Outline, Files, or Tree panels, or double-click to reset.
- **Faster startup:** Diagrams now load only when a document includes them, making everyday Markdown files open faster.
- **Streamlined IDE toolbar:** Cleaner buttons, a single Save action, and automatically expanded JSON trees for quick browsing.

## 1.1.5

- Added resizable Markdown table columns, clean tables for front-matter metadata, and improved editor and preview spacing.
