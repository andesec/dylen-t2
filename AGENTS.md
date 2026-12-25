# Dylen T2 — Agent Instructions & Guardrails

## Core Instructions

- **English-First, Clear Copy**: Write all UI copy, documentation, and neutral examples in clear English, structured cleanly so additional languages can be added later without rework.
- **No Silent Fallbacks or Assumptions**: Never assume a fallback or default that wasn't discussed. Always check the repository for the source of truth.
- **Clarification**: If any requirement, instruction, or expected behavior is ambiguous or missing, pause and clarify before proceeding.
- **Graceful Error Handling**: Never expose raw system exception traces or technical error dumps to the user in the UI. Return user-friendly, empathetic error messages while logging full diagnostic details to `console.error` internally.
- **No Guesswork or Speculation**: Source of truth is the codebase and context.
- **Token & Research Efficiency**: Be direct and strategic in analysis. Break down large files and avoid redundant reads.
- **Testing**: Do not write, edit, or run automated or browser tests unless explicitly requested. The user verifies functionality manually.
- **No Unrequested Backwards Compatibility**: Do not add unnecessary deprecated fallback shims or legacy paths unless explicitly asked.
- **Do Not Write Normalization Layers**: Emit the correct value at the source instead. When two components disagree on a data shape or name, fix the producer so it emits what the consumer needs. Do not add converters, canonicalizers, alias maps, or `normalize*()` helpers between internal representations.

---

## Styling & Design System Rules

- **Source of Truth**: All colors, icons, and theme tokens are defined in [`theme.css`](theme.css).
- **Strictly No Transparency / Opacity**: Do NOT use `opacity`, `transparency`, `rgba()`, `hsla()`, or `color-mix()` for structural layout. Use `rgb()` for solid colors and semantic CSS variables.
- **Permitted Exceptions**:
  - The `.glass` CSS class (and `var(--glass-bg)` / `var(--border-glass)`) for large panels.
  - `var(--modal-backdrop)` for standard modal overlays.
  - Opacity used strictly within CSS animations/transitions.
- **No Inline Styles**: Never use inline `style="..."` attributes on elements. Always use semantic CSS classes in `<style>` blocks or stylesheets.
- **Progress Bars**: Must use `--bg-progress-track` and `--bg-progress-fill`.

---

## Canonical Widget Classification (Source: Dylen Catalog)

Widgets supported in [`dylen-shorthand.js`](dylen-shorthand.js) and viewers are partitioned into:

### Passive Widgets (18 types)
`markdown`, `graph`, `flipcards`, `illustration`, `equationviewer`, `stepflow`, `flowdiagram`, `caselet`, `dialogues`, `terminaldemo`, `codeviewer`, `conversation`, `listening`, `table`, `2dplotter`, `3dplotter`, `sectionvisual`, `instrumentdemo`

### Interactive Widgets (26 types)
`translations`, `fillblank`, `swipecards`, `truefalse`, `longanswer`, `shortanswer`, `audiorecording`, `mathsolver`, `roleplay`, `guidedscenario`, `interactiveterminal`, `liveterminal`, `codereview`, `codingchallenge`, `mcqs`, `fenster`, `fusion`, `connections`, `sequences`, `pictureprobe`, `taskcheck`, `livecall`, `checklist`, `offscreentask`, `flashcards`, `instrument`

- **Subsection Architecture**: `illustration` and `markdown` are regular subsection-level widgets in the `WidgetItem` union. The Section model only contains subsections.
- **Legacy Removed Widgets**: Do not introduce `paragraph`, `callouts`, `warn`, `warning`, `success`, `info`, `ol`, `ul`, `error`, `err`, `tip`, or `treeview`.

---

## Local Agent Workspace (`agent/`, gitignored)

- When present locally, use `agent/` in the project root to persist investigation notes, decisions, and architecture memory (`agent/memory/architecture.md`).
- Check `agent/memory/` before re-exploring the codebase or investigating recurring symptoms. Do not link to `agent/` from public documentation.

---

## Development, Packaging & Embedding Workflow

- **Zero-build Static Architecture**: Plain HTML/CSS/JS. Run locally with any static HTTP server:
  ```bash
  python3 server.py 8000
  # or
  python3 -m http.server 8000
  ```
- **VS Code Extension**: Packaged directly from this repository's web assets via [`vscode/package.sh`](vscode/package.sh) (see [`vscode/README.md`](vscode/README.md)). Any shared asset added or removed for `mdv.html` or `jsv.html` must stay in sync with `vscode/package.sh`.
- **Embedding API & Two-Way Sync**: Tools (`mdv.html`, `jsv.html`, etc.) communicate with host frames via the bidirectional `postMessage` protocol documented in [`embed.html`](embed.html) and [`docs/mdv-two-way-sync.md`](docs/mdv-two-way-sync.md).
