# Dylen T2 Architecture

Dylen T2 is a zero-build, 100% client-side web toolkit and VS Code custom-editor extension. All public HTML entrypoints live at the repository root so hosted URLs (`https://t2.dylen.app/*.html`), iframe integrations, and saved workspace tabs stay stable.

## Design Principles

- **Zero-build static runtime:** Plain HTML, CSS, and JavaScript served directly by any static HTTP server (no mandatory root bundler or compile step).
- **Privacy-first execution:** Document editing, Markdown/JSON rendering, PDF splitting/conversion, diffing, encoding, and speech synthesis run on-device.
- **Single source of truth for design tokens:** Shared colors, typography, layout chrome, and icon font definitions live in [`src/shared/theme.css`](../src/shared/theme.css).
- **Shared web and IDE viewers:** The VS Code extension packages the exact same `mdv.html` and `jsv.html` viewer assets used on the web.

## Directory Layers

| Layer | Path | Responsibility |
| --- | --- | --- |
| Entrypoints | `*.html` | Thin static HTML shells providing DOM structure, asset loading order, and stable public URLs |
| Brand assets | `assets/brand/` | Logo, favicons, and Apple touch icon |
| Shared runtime | `src/shared/` | `theme.css`, `theme.js`, and `footer.js` (`APP_VERSION`) |
| Shell pages | `src/shell/` | Landing page (`index`), tabbed workspace (`workspace`), tool picker (`tools`), and embedding docs/sandbox (`embed`) |
| Tools | `src/tools/<tool>/` | Self-contained tool CSS and JS modules (`mdv`, `jsv`, `tts`, `pdf`, `pdf2md`, `diff`, `utv`) |
| Third-party libs | `vendor/` | Vendored runtimes (`codemirror/`, `prism/`, `pdfjs/`, `katex/`, `phonon-tts/`), upstream licenses, and `vendor/MANIFEST.json` |
| Tooling | `scripts/` | Hardened dev server (`dev-server.py`) and zero-dependency static verifier (`check-repo.mjs`) |
| IDE wrapper | `vscode/` | VS Code / Open VSX extension host, `assets.manifest.json`, and `package.sh` |

## Tool Registry

| Tool | Entrypoint | Key Modules |
| --- | --- | --- |
| Tabbed Workspace | `workspace.html` | `src/shell/workspace.css`, `src/shell/workspace.js` |
| Tool Picker | `tools.html` | `src/shell/tools.css`, `src/shell/tools.js` |
| MD Explorer | `mdv.html` | `src/tools/mdv/*`, `src/tools/tts/tts-engine.js`, Marked, KaTeX, DOMPurify, Prism, Mermaid (lazy), `MdvYaml`, JSZip, CodeMirror 6 |
| JSON Explorer | `jsv.html` | `src/tools/jsv/*`, `jsonrepair`, CodeMirror 6 |
| Local TTS | `tts.html` | `src/tools/tts/*` (classic `tts-bootstrap.js` → ES module `tts-page.js`), Supertonic (`@huggingface/transformers`), Phonon 31M (`vendor/phonon-tts/0.4.0/`) |
| PDF Splitter | `pdf.html` | `src/tools/pdf/*`, `pdf-lib`, `vendor/pdfjs/*` |
| PDF → Markdown | `pdf2md.html` | `src/tools/pdf2md/*`, `vendor/pdfjs/*`, JSZip |
| Diff Explorer | `diff.html` | `src/tools/diff/*`, CodeMirror 6 + `diff-match-patch` |
| Base64 & URL | `utv.html` | `src/tools/utv/*` |
| Embedding API | `embed.html` | `src/shell/embed.css`, `src/shell/embed.js` |

## Embedding & Two-Way Sync

Tools embedded inside iframes communicate with host applications over `window.postMessage` (supporting streaming chunks, ready signals, asset exports, and full sync). See [`docs/mdv-two-way-sync.md`](mdv-two-way-sync.md) and the interactive sandbox in [`embed.html`](../embed.html).

## Base64 & URL

The editor runs one local worker per conversion, query inspection, file read or step preview. Cancelling terminates that worker. Values are strings or byte arrays. Files are read in full. Invalid UTF-8 and data containing a zero byte stay in the binary viewer, which displays 256 bytes per page. Recipes contain only step options and field selections. Named text drafts are independent and saved on request.

**Open in** creates a new same-origin tab. Standalone pages use a unique window name for isolated storage. Workspace reserves a fresh tab and keeps the pending transfer in memory. After the expected destination sends `ready`, it receives one `loadContent` message for JSON or Markdown, or `loadComparison` with `left` and `right` strings for Diff. The sender waits for `loadContentAck` and stops waiting after ten seconds. Cancellation cannot recall a delivery already sent. The destination uses its own local document storage. Workspace saves a generic title for these tabs.

## VS Code Custom Editor Architecture

[`vscode/extension.cjs`](../vscode/extension.cjs) registers custom text editors for `.md`/`.markdown` (`dylenT2.markdown`) and `.json` (`dylenT2.json`). Each webview:

1. Injects a strict Content Security Policy and `<base href="...">` pointing to the packaged `app/` directory.
2. Loads [`vscode/editor-host.js`](../vscode/editor-host.js), bridging VS Code's document model, save/undo/redo commands, active theme mode, and workspace-scoped relative links to the web viewers.
3. Stages only the files and directories listed in [`vscode/assets.manifest.json`](../vscode/assets.manifest.json), verified against `mdv.html`/`jsv.html` references by [`scripts/check-repo.mjs`](../scripts/check-repo.mjs).
