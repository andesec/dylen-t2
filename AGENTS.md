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

- **Source of Truth**: All colors, icons, and theme tokens are defined in [`src/shared/theme.css`](src/shared/theme.css).
- **Strictly No Transparency / Opacity**: Do NOT use `opacity`, `transparency`, `rgba()`, `hsla()`, or `color-mix()` for structural layout. Use `rgb()` for solid colors and semantic CSS variables.
- **Permitted Exceptions**:
  - The `.glass` CSS class (and `var(--glass-bg)` / `var(--border-glass)`) for large panels.
  - `var(--modal-backdrop)` for standard modal overlays.
  - Opacity used strictly within CSS animations/transitions.
- **No Inline Styles**: Never use inline `style="..."` attributes on elements. Always use semantic CSS classes in `<style>` blocks or stylesheets.
- **Progress Bars**: Must use `--bg-progress-track` and `--bg-progress-fill`.

---

## Local Agent Workspace (`agent/`, gitignored)

- When present locally, use `agent/` in the project root to persist investigation notes, decisions, and architecture memory (`agent/memory/architecture.md`).
- Check `agent/memory/` before re-exploring the codebase or investigating recurring symptoms. Do not link to `agent/` from public documentation.

---

## Development, Packaging & Embedding Workflow

- **Zero-build Static Architecture**: Plain HTML/CSS/JS with stable root HTML entrypoints and organized modules under `src/`, `assets/`, `vendor/`, and `scripts/`. Run locally with:
  ```bash
  python3 scripts/dev-server.py 8000
  ```
- **Static Verification**: Run `node scripts/check-repo.mjs` (or `make check`) to validate syntax, asset paths, version parity, `vscode/assets.manifest.json`, and `vendor/MANIFEST.json` checksums.
- **VS Code Extension**: Packaged directly from this repository's web assets via [`vscode/package.sh`](vscode/package.sh) and [`vscode/assets.manifest.json`](vscode/assets.manifest.json) (see [`docs/vscode-extension.md`](docs/vscode-extension.md)). Any shared asset added or removed for `mdv.html` or `jsv.html` must stay in sync with `vscode/assets.manifest.json`.
- **Embedding API & Two-Way Sync**: Tools (`mdv.html`, `jsv.html`, etc.) communicate with host frames via the bidirectional `postMessage` protocol documented in [`embed.html`](embed.html) and [`docs/mdv-two-way-sync.md`](docs/mdv-two-way-sync.md).
