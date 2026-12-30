# Dylen T2 (T-Square)

<p align="center">
  <img src="assets/brand/logo.png" alt="Dylen T2 logo" width="72" height="72">
</p>

A collection of lightweight, **fully client-side** tools to edit, view, and format your text and documents — Markdown, JSON, PDF, diffs, Base64, and high-quality text-to-speech. Zero build steps, private, fast, runs 100% in your browser (and in VS Code).

**Live app:** [https://t2.dylen.app](https://t2.dylen.app)

---

## Tools

| Tool | Description |
| --- | --- |
| **Tabbed Workspace** | Unified interface that opens multiple tools in tabs, preserving context as you switch between them. |
| **Markdown Viewer (MD Explorer)** | Preview and render Markdown with live formatting, YAML front-matter tables, math (KaTeX), diagrams (Mermaid), comments, print/PDF export, and read-aloud. |
| **Local TTS** | Choose Supertonic or English-only Phonon 31M. Generate speech on your device, stream Phonon playback, and download completed WAV audio. |
| **JSON Viewer** | View, format, repair, and explore JSON data with an interactive tree viewer. |
| **PDF Splitter** | Split PDF files into smaller documents based on custom page ranges. Private and fast, runs in the browser. |
| **PDF → Markdown** | Convert PDFs to clean Markdown with extracted images. Auto-detects headers, footers, tables, and lists. |
| **Diff Explorer** | Compare two files or text snippets side-by-side with character-level highlighting, move detection, and a live symbol outline. |
| **Base64 & URL** | Convert Base64, Base64url, hex, URLs, JSON and HTML entities. Inspect query fields, save recipes and download decoded files. |
| **Embedding API** | Embed tools into host web applications via iframe with two-way `postMessage` synchronization and streaming. |

## Features

- **100% client-side** — every tool runs in the browser; nothing is uploaded.
- **Privacy-first** — your files, secrets, and text never leave your machine.
- **WebGPU + WASM TTS** — high-quality speech synthesis without any cloud API.
- **Tabbed Workspace** — keep state across tools without losing context.
- **VS Code Extension** — open `.md`, `.markdown`, and `.json` files directly in MD Explorer and JSON Viewer inside your editor.
- **No build step** — plain HTML/CSS/JS. Serve the directory and you're done.
- **Responsive UI** — works on desktop and mobile, with light/dark theming and Dylen design tokens.

## Base64 & URL

Paste text or open one file, then choose a format and an action. **Run** repeats the selected steps. **Live** is optional for text. Choose **Add step** to chain conversions and select a step to preview, disable, move or remove it.

For example, paste `?tag=a&payload=eyJpZCI6NDJ9&tag=b`, choose **Inspect query** and use the payload row. Add **Base64 → Decode** and choose **Run** to see `{"id":42}`. **Open in** can send that result to JSON Explorer, MD Explorer or Diff Explorer in a fresh tab.

**Recipes** save operations and field choices locally. **Save draft** stores both text panes in this browser. Unsaved input disappears on reload. Files are processed in memory, so available browser memory determines the practical file size. Binary output has a paged hex preview and a download button.

## Getting started

### Use it online

Open the live app:

> [https://t2.dylen.app](https://t2.dylen.app)

Enable GitHub Pages for this repo (Settings → Pages → `Deploy from a branch` → `main` / root) to publish your own hosted copy.

### Run it locally

This project has no build step. Clone and serve the directory:

```bash
git clone https://github.com/andesec/dylen-t2.git
cd dylen-t2

# any static server works; recommended local dev server (binds 127.0.0.1, blocks dotfiles and internal directories):
python3 scripts/dev-server.py 8000
# or
python3 -m http.server 8000
# or
npx serve .
```

Then open <http://localhost:8000/index.html> in your browser.

> Some browser APIs (e.g. WebGPU, module workers, ES module imports) require a real HTTP server rather than a `file://` URL.

### VS Code Extension

The `vscode/` directory packages **MD Explorer** (`.md`, `.markdown`) and **JSON Viewer** (`.json`) as native custom editors using the exact same viewer assets as the web app.

See [`docs/vscode-extension.md`](docs/vscode-extension.md) for local `.vsix` packaging (`sh vscode/package.sh /path/to/dylen-t2.vsix`) and Marketplace / Open VSX publishing steps, or [`vscode/README.md`](vscode/README.md) for the extension overview.

## Project layout

```text
dylen-t2/
├── index.html           # Landing page with all tool cards
├── workspace.html       # Tabbed workspace shell (loads tools in iframes)
├── tools.html           # In-frame tool picker for the workspace
├── mdv.html             # Markdown viewer (MD Explorer)
├── jsv.html             # JSON viewer (JSON Explorer)
├── diff.html            # Diff Explorer
├── pdf.html             # PDF splitter
├── pdf2md.html          # PDF → Markdown converter
├── tts.html             # Local text-to-speech UI
├── utv.html             # Base64 / URI tool
├── embed.html           # Embedding API & interactive sandbox
├── assets/
│   └── brand/           # Logo, favicons, and Apple touch icon
├── src/
│   ├── shared/          # theme.css, theme.js, footer.js
│   ├── shell/           # index.*, workspace.*, tools.*, embed.* CSS/JS
│   └── tools/
│       ├── mdv/         # MD Explorer CSS/JS (app, tts, sync, comments, assets, print)
│       ├── jsv/         # JSON Explorer CSS/JS (app, tree, repair, to-markdown)
│       ├── tts/         # Local TTS CSS/JS (bootstrap, page, engine, phonon, model JSON, stream player)
│       ├── pdf/         # PDF Splitter CSS/JS
│       ├── pdf2md/      # PDF → Markdown CSS/JS
│       ├── diff/        # Diff Explorer CSS/JS
│       └── utv/         # Base64 / URI CSS/JS
├── scripts/
│   ├── dev-server.py    # Hardened local no-cache dev server (binds 127.0.0.1)
│   └── check-repo.mjs   # Zero-dependency static verifier run locally & in CI
├── docs/                # Public architecture & two-way embedding sync docs
├── vscode/              # VS Code / Open VSX custom-editor extension + assets.manifest.json
└── vendor/              # Vendored libraries (codemirror/, prism/, pdfjs/, katex/, phonon-tts/, licenses/, MANIFEST.json)
```

## Tech notes

- **Supertonic:** the existing Transformers.js 3.8.1 integration downloads ONNX models and voices from Hugging Face. Its shared engine and Markdown read-aloud are unchanged.
- **Phonon, Phase 1:** `phonon-tts` 0.4.0, public `gradium/phonon-31m-en` at `52433c46975bfa13144c56204c9f4ee1c5b148aa`, and 37 English catalogue presets plus the checkpoint default. The catalogue revision and exact model file sizes are in `src/tools/tts/phonon-model.json`.
- **Runtime downloads:** local JavaScript starts the worker; WASM downloads from version-pinned jsDelivr URLs, and model/voice files download directly from pinned Hugging Face URLs. No model files or WASM binaries are included in this repository. Base model assets total 65,049,306 bytes, plus one WASM build (or an additional build if threaded initialization fails) and any selected additional voice. Package provenance and a small initialization-cancellation patch are documented in `vendor/phonon-tts/0.4.0/`.
- **Playback:** Phonon streams into a short Web Audio scheduling window. Pause stops playback while generation continues; Stop discards incomplete audio and closes the active worker. Seeking and WAV export become available after generation succeeds. Export stays at the original synthesis speed; the speed slider changes playback.
- **Caching and browser support:** the package caches model/voice downloads with the Cache API; the UI checks whether those entries exist. Storage restrictions and eviction can require downloading again. WASM uses the browser HTTP cache. HTTPS or localhost, module workers, WebAssembly SIMD, and Web Audio are required. WebGPU is selected automatically when available; otherwise CPU is used, with the actual device/thread count and reason displayed. No new isolation headers or whole-site offline installation are required or supplied.
- **Phonon, Phase 2:** multilingual 40M is deferred until a runtime download route for its gated files is decided. No authentication token is embedded in T2.
- **Embedding & Two-Way Sync:** see [`embed.html`](embed.html) and [`docs/mdv-two-way-sync.md`](docs/mdv-two-way-sync.md).
- **Markdown:** rendered client-side with Marked, KaTeX, Prism, Mermaid, and YAML front-matter parsing.
- **JSON:** parsed natively and rendered into an interactive tree with auto-repair.
- **PDF:** parsed and split in-browser using `pdf-lib`.
- **PDF → Markdown:** text extraction and image capture via `pdf.js`, ZIP bundling via `JSZip`.
- **Diff:** character-level diffing with move detection.

## Contributing

Bug fixes, performance improvements, and well-scoped feature pull requests are welcome. Please see [`CONTRIBUTING.md`](CONTRIBUTING.md), follow the design and coding guidelines in [`AGENTS.md`](AGENTS.md), and run `node scripts/check-repo.mjs` before opening a PR.

## License

[MIT](./LICENSE) — © 2026 Andesec.

Third-party runtime licenses are retained under `vendor/`. Phonon 31M and the supplied voice catalogue are by [Gradium](https://gradium.ai/phonon), under [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0). The deferred 40M weights have a separate CC BY-NC 4.0 license; they are not included or enabled.

## Credits

Made with care by [Andesec](https://github.com/andesec).
