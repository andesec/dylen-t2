# Changelog

All notable updates to Dylen T2 are listed here. Release notes focused on the VS Code extension are also available in [`vscode/CHANGELOG.md`](vscode/CHANGELOG.md).

## 1.7.2

- **Prevent iOS focus zoom.** Restored viewport zoom lock (`maximum-scale=1.0, user-scalable=no`) alongside `viewport-fit=cover` across web app pages so tapping into editors or inputs no longer zooms the view on iOS Safari and the installed iOS PWA.

## 1.7.1

- **Syntax highlighting in Unified view.** Diff Explorer now colors code using the automatically detected language or your manual selection. Line and word changes stay highlighted in both light and dark themes.

## 1.7.0

- **Chain conversions in Base64 & URL.** Inspect a link, select a query field and add steps to decode or format its value. Preview, reorder and save steps as a reusable recipe.
- **Convert text and files.** Work with Base64url, hex, HTML entities, JSON strings and distinct URL formats. Download decoded files and inspect binary data in a paged hex viewer.
- **Open results in other tools.** Send text to JSON Explorer or MD Explorer, or compare it with the original in Diff Explorer. Each opens in a fresh tab.
- **Control editing and storage.** Resize the panes, adjust zoom, enable Live conversion or run manually. Use Save draft to keep text across reloads. Earlier automatic saves are available under Drafts.

## 1.6.1

- **Keep JSON values intact.** Pasting preserves quoted strings. Format preserves large numbers and repeated fields. Tree View warns when it rounds numbers or hides repeated fields.
- **Review repairs before applying them.** Format flags invalid JSON. Fix/Clean JSON previews the proposed change and leaves the original untouched if repair fails.
- **Keep edits and undo history.** Unescape Newlines opens a read-only preview. Switching word wrap or themes preserves Undo.
- **Browse large collections.** Tree View displays up to 200 entries at a time in each branch. Choose Show more to load the next group.
- **Reset scratchpads safely.** New asks before clearing a nonempty scratchpad and resets the tree with the editor.

## 1.6.0

- **Review changes in Diff Explorer.** Jump between edits with the arrow buttons, F7 or Shift+F7. Fold unchanged lines and expand any section to see more context.
- **Follow edits across lines.** Split view aligns matching text, and both views highlight changes that span multiple lines. A background worker compares long edits without a time cutoff.
- **Read and copy code.** Adjust text size from 50% to 250% and copy either document, including folded lines.
- **More languages.** Diff Explorer recognizes Kotlin, Rust, Swift, C++, C#, Java and more by filename. It also looks for distinctive syntax in pasted snippets.

## 1.5.3

- **Sidebar button on phones:** The sidebar button no longer disappears in Safari and the installed iPhone app.
- **Cleaner phone toolbar:** Header controls now share one plain style with even sizes and spacing. Save keeps an accent colour, and a light tint shows what is switched on.

## 1.5.2

- **Phone header fixes:** The sidebar button now stays put while the row scrolls, header controls share one size and colour scheme, and inactive workspace tabs have a border.

## 1.5.1

- **Diagram zoom fixed:** Expanded Mermaid diagrams keep their theme colors, text and connector lines.
- **More room on phones:** Tool headers are now one swipeable row with a fixed sidebar button, and workspace tabs have more width.
- **Release-gated web deploys:** Vercel production builds only when the version changes.

## 1.5.0

- **Stronger security across tools:** Fixed Symbol Outline XSS in Diff Explorer, hardened Markdown sanitization against DOM clobbering, scoped Mermaid rendering to explicit nodes, enforced parent/opener & origin validation across `postMessage` sync handlers, allowlisted workspace tab URLs, tightened remote asset fetching, validated embedded comment IDs, and hardened the VS Code release workflow.
- **Faster editing & rendering:** Eliminated JSON repair freezes on malformed/truncated input, debounced keystroke work in Markdown and JSON Explorers, skipped hidden preview renders while editing, made JSON Tree rendering lazy (single active root, BFS `Expand all`, depth cap), optimized Diff move detection and char-diff budgets, stopped redundant PDF page canvas re-rendering, and fixed listener/editor/cache leaks.
- **Bug fixes & UI/UX polish:** Fixed PDF→Markdown table/prose extraction, transparent PNG alpha detection and 1200 px print cap in Markdown Explorer, fenced-image exclusion and Pictures sidebar `RESIZE ALL` wrapping, error toast recovery across JSON and Base64/URL tools, consistent single-pass newline/escape unescaping, `embed.html` horizontal overflow, `tts.html` layout and Supertonic cleanup, and `jsv.html` dropdown dismissal and `Expand all` flush.
- **Reusable test suite:** Added `test-data/` fixtures and `test-data/README.md` for autonomous browser smoke testing across all tools.

## 1.4.0

- **Updated engines & stronger security:** Upgraded Markdown, math, diagram, code highlighting, JSON repair, and PDF engines to their latest releases, hardened PDF loading, and fixed unsafe error/filename rendering across JSON, Markdown, and Embed pages.
- **Truly offline Markdown viewing:** Markdown read-aloud now stays completely idle until you turn it on, with zero background downloads on open.
- **Smoother theme & VS Code experience:** Fixed a brief light/dark flash when opening files in VS Code, aligned editor selection colors with the active theme mode, fixed undo/redo inside inputs and dialogs, and enabled **Save Formatted JSON** directly in VS Code.
- **Streamlined toolset:** Removed unused legacy encryption and shorthand utilities for a cleaner, more focused suite, and fixed a workspace home-redirect toggle edge case.
- **Cleaner open-source structure:** Organized source code, styles, brand assets, third-party notices, and maintainer docs cleanly while keeping every web URL unchanged.

## 1.3.0

- **More room for your content:** Compact single-row desktop headers, tighter controls, and slimmer sidebars across Markdown, JSON, and Diff views.
- **Refined readability:** Softer bold and table typography, cleaner split buttons, and consistent sidebar dividers across tools.
- **Reliable multi-row table comments:** Inline comments spanning multiple table rows or blocks now highlight cleanly without disrupting layouts.
- **Better read-aloud phrasing:** Improved spoken handling for inline code, table rows, quotes, and long passages.

## 1.2.0

- **Automatic theme sync & 7 palettes:** Follows VS Code's Light/Dark mode automatically and adds all 7 color palettes (Focus, Classic, Forest, Ocean, Cliff, Library, and Aurora).
- **Resizable sidebars:** Drag the sidebar divider to resize Outline, Files, or Tree panels, or double-click to reset.
- **Faster startup:** Diagrams load on demand only when a document uses them, reducing startup time and extension size.
- **Cleaner IDE toolbar:** Refined buttons, a single Save action, and automatically expanded JSON trees.

## 1.1.5

- Added resizable Markdown table columns, front-matter metadata tables, and improved editor and preview spacing.
