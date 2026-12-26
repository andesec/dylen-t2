# Changelog

## 1.3.0

- **Compact Single-Row Desktop Headers & Density Pass:** Unified MD Explorer, JSON Explorer, and Diff Explorer into a single `42px` desktop header (`36px` inside Tabbed Workspace), tightened desktop controls to `28px`, removed nested editor card gutters, and slimmed default sidebar widths.
- **Refined Typography & Chrome:** Softened Markdown bold (`550`) and table header (`500`) weights, fixed split-button divider colors (`Open` / `Save`), and unified `1px` sidebar resizer handles across all tools.
- **Safe Multi-Row Table Comments:** Comment highlighting now wraps individual text nodes so selections spanning multiple table rows or blocks never break table structure.
- **TTS Chunking & Read-Aloud Reliability:** Kept inline code readable, added table row support, prevented sentence shredding on quotes/parentheses, added hard chunk-length splitting, and tightened silence trimming and Markdown stripping.

## 1.2.0

- **VS Code Theme Sync & Dylen Orbit Palettes:** Automatically tracks VS Code's active Light/Dark theme in System mode and adds all 7 Dylen Orbit palettes (`Focus` default, plus `Classic`, `Forest`, `Ocean`, `Cliff`, `Library`, `Aurora`).
- **Draggable Sidebar Resizing:** Drag the sidebar border to resize Outline/Files/Tree panels (persisted across sessions; double-click to reset).
- **Faster Startup & Smaller Package:** Lazy-loads Mermaid only when diagrams are present, trims legacy KaTeX font duplicates, and removes redundant icon bundle copies.
- **Cleaner IDE Toolbar:** Sleeker ghost toolbar buttons, single primary `Save` action, auto-expanded shallow JSON trees, and hidden browser-only controls.

## 1.1.5

- Added resizable Markdown table columns, YAML front-matter tables, and tightened IDE editor/preview padding.
