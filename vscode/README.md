# Dylen T2 — MD & JSON Explorer

Open Markdown and JSON files directly in sleek, offline-first custom editors inside VS Code and compatible IDEs.

| File Types | Custom Editor |
| --- | --- |
| `.md`, `.markdown` | **MD Explorer** — live preview/source split, YAML front-matter tables, KaTeX math, lazy-loaded Mermaid diagrams with zoom modal, resizable tables, outline, and print/PDF export |
| `.json` | **JSON Explorer** — formatted CodeMirror editor, auto-expanded interactive Tree View, one-click JSON repair, escape/unescape tools, and Markdown export |

## Highlights

- **Automatic VS Code Theme Sync + 7 Dylen Orbit Palettes:** Follows your IDE's active Light/Dark theme automatically, with instant switching across `Classic`, `Focus`, `Forest`, `Ocean`, `Cliff`, `Library`, and `Aurora`.
- **Native IDE Editing:** Uses your editor's real document model, undo/redo stack, and `Cmd/Ctrl+S` save workflow. Switch back to plain text anytime via **Reopen Editor With… → Text Editor**.
- **Resizable Sidebars:** Drag the sidebar edge to resize Outline, Files, or Tree View (double-click to reset).
- **100% Local & Private:** Runs completely inside the local webview with zero cloud uploads. *(Optional Markdown read-aloud downloads its TTS runtime only if clicked.)*

## Build From Source

From the repository root:

```sh
sh vscode/package.sh /absolute/path/dylen-t2.vsix
```

Install locally via **Extensions: Install from VSIX…** in VS Code, Cursor, Windsurf, or Antigravity.

## Publish a Release

Pushing a version bump in `vscode/package.json` (kept in sync with `APP_VERSION` in `footer.js`) to `main` triggers [`.github/workflows/publish-vscode.yml`](../.github/workflows/publish-vscode.yml), which checks for an existing `v<version>` tag, builds one `.vsix`, publishes it to both registries, and creates the GitHub Release. It can also be triggered manually via `workflow_dispatch`.

Configure publishing once:
- [Visual Studio Marketplace](https://code.visualstudio.com/api/working-with-extensions/publishing-extension) — **Trusted Publishing** policy for `andesec/dylen-t2` workflow `publish-vscode.yml` (OIDC, no PAT required)
- `OVSX_PAT` repository secret — access token for [Open VSX Registry](https://github.com/eclipse-openvsx/openvsx/wiki/Publishing-Extensions)

Manual publishing of the same `.vsix` artifact also remains available using an authorized `dylen` publisher account (`vsce publish` or Marketplace Upload UI, and `ovsx publish`).
