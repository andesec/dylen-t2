# Changelog

All notable updates to Dylen T2 are listed here. Release notes focused on the VS Code extension are also available in [`vscode/CHANGELOG.md`](vscode/CHANGELOG.md).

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
