# Dylen T2 (T-Square)

<p align="center">
  <img src="logo.png" alt="Dylen T2 logo" width="72" height="72">
</p>

A collection of lightweight, **fully client-side** tools to edit, view, and format your text and documents — Markdown, JSON, PDF, diffs, Base64, encryption payloads, and high-quality text-to-speech. Zero build steps, private, fast, runs 100% in your browser (and in VS Code).

**Live app:** [https://t2.dylen.app](https://t2.dylen.app)

---

## Tools

| Tool | Description |
| --- | --- |
| **Tabbed Workspace** | Unified interface that opens multiple tools in tabs, preserving context as you switch between them. |
| **Markdown Viewer (MD Explorer)** | Preview and render Markdown with live formatting, YAML front-matter tables, math (KaTeX), diagrams (Mermaid), comments, print/PDF export, and read-aloud. |
| **Local TTS** | Choose Supertonic or English-only Phonon 31M. Generate speech on your device, stream Phonon playback, and download completed WAV audio. |
| **JSON Viewer** | View, format, repair, and explore JSON data with an interactive tree viewer and Dylen Shorthand conversion. |
| **PDF Splitter** | Split PDF files into smaller documents based on custom page ranges. Private and fast, runs in the browser. |
| **PDF → Markdown** | Convert PDFs to clean Markdown with extracted images. Auto-detects headers, footers, tables, and lists. |
| **Diff Explorer** | Compare two files or text snippets side-by-side with character-level highlighting, move detection, and a live symbol outline. |
| **Base64 & URI** | Encode and decode Base64 strings and URIs, with support for special characters. |
| **Encryption Utility** | Decrypt payloads with custom keys and IVs. One-click handoff to the JSON viewer for decrypted results. |
| **Embedding API** | Embed tools into host web applications via iframe with two-way `postMessage` synchronization and streaming. |

## Features

- **100% client-side** — every tool runs in the browser; nothing is uploaded.
- **Privacy-first** — your files, secrets, and text never leave your machine.
- **WebGPU + WASM TTS** — high-quality speech synthesis without any cloud API.
- **Tabbed Workspace** — keep state across tools without losing context.
- **VS Code Extension** — open `.md`, `.markdown`, and `.json` files directly in MD Explorer and JSON Viewer inside your editor.
- **No build step** — plain HTML/CSS/JS. Serve the directory and you're done.
- **Responsive UI** — works on desktop and mobile, with light/dark theming and Dylen design tokens.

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

# any static server works; a few options:
python3 server.py 8000
# or
python3 -m http.server 8000
# or
npx serve .
```

Then open <http://localhost:8000/index.html> in your browser.

> Some browser APIs (e.g. WebGPU, module workers, ES module imports) require a real HTTP server rather than a `file://` URL.

### VS Code Extension

The `vscode/` directory packages **MD Explorer** (`.md`, `.markdown`) and **JSON Viewer** (`.json`) as native custom editors using the exact same viewer assets as the web app.

See [`vscode/README.md`](vscode/README.md) for local `.vsix` packaging (`sh vscode/package.sh /path/to/dylen-t2.vsix`) and Marketplace / Open VSX publishing steps.

## Project layout

```text
dylen-t2/
├── index.html           # Landing page with all tool cards
├── workspace.html       # Tabbed workspace shell (loads tools in iframes)
├── tools.html           # In-frame tool picker for the workspace
├── mdv.html             # Markdown viewer (MD Explorer)
├── mdv-assets.js        # Markdown image/asset export helpers
├── mdv-comments.*       # Markdown inline comments UI & styling
├── mdv-print.js         # Native print / Save-to-PDF formatting
├── jsv.html             # JSON viewer
├── jsv.css              # JSON viewer styles
├── json-repair.js       # Multi-pass JSON repair wrapper
├── json-to-markdown.js  # JSON → Markdown conversion
├── json-tree.js         # Interactive JSON tree renderer
├── dylen-shorthand.js   # Dylen lesson/widget shorthand converter
├── tts.html             # Local text-to-speech UI
├── tts-engine.js        # Shared Supertonic engine (also used by MD read-aloud)
├── tts-page.js          # Standalone TTS controls and playback
├── phonon-engine.js     # Lazy Phonon loading and cache status
├── phonon-model.json    # Pinned public checkpoint and English voice catalogue
├── tts-stream-player.js # Short-window PCM playback and WAV export
├── pdf.html / pdf.css   # PDF splitter
├── pdf2md.*             # PDF → Markdown converter (HTML, CSS, engine)
├── diff.html            # Diff Explorer
├── utv.html             # Base64 / URI tool
├── edu.html / edu.css   # Encryption utility
├── embed.html           # Embedding API & interactive sandbox
├── theme.css / theme.js # Shared Dylen design tokens, Phosphor icons & theme switching
├── footer.js            # Shared footer injection
├── server.py            # Local no-cache dev HTTP server
├── docs/                # Public specifications (two-way embedding sync)
├── vscode/              # VS Code / Open VSX custom-editor extension
└── vendor/              # Vendored third-party libraries and licenses
```

## Tech notes

- **Supertonic:** the existing Transformers.js 3.8.1 integration downloads ONNX models and voices from Hugging Face. Its shared engine and Markdown read-aloud are unchanged.
- **Phonon, Phase 1:** `phonon-tts` 0.4.0, public `gradium/phonon-31m-en` at `52433c46975bfa13144c56204c9f4ee1c5b148aa`, and 37 English catalogue presets plus the checkpoint default. The catalogue revision and exact model file sizes are in `phonon-model.json`.
- **Runtime downloads:** local JavaScript starts the worker; WASM downloads from version-pinned jsDelivr URLs, and model/voice files download directly from pinned Hugging Face URLs. No model files or WASM binaries are included in this repository. Base model assets total 65,049,306 bytes, plus one WASM build (or an additional build if threaded initialization fails) and any selected additional voice. Package provenance and a small initialization-cancellation patch are documented in `vendor/phonon-tts/0.4.0/`.
- **Playback:** Phonon streams into a short Web Audio scheduling window. Pause stops playback while generation continues; Stop discards incomplete audio and closes the active worker. Seeking and WAV export become available after generation succeeds. Export stays at the original synthesis speed; the speed slider changes playback.
- **Caching and browser support:** the package caches model/voice downloads with the Cache API; the UI checks whether those entries exist. Storage restrictions and eviction can require downloading again. WASM uses the browser HTTP cache. HTTPS or localhost, module workers, WebAssembly SIMD, and Web Audio are required. WebGPU is selected automatically when available; otherwise CPU is used, with the actual device/thread count and reason displayed. No new isolation headers or whole-site offline installation are required or supplied.
- **Phonon, Phase 2:** multilingual 40M is deferred until a runtime download route for its gated files is decided. No authentication token is embedded in T2.
- **Embedding & Two-Way Sync:** see [`embed.html`](embed.html) and [`docs/mdv-two-way-sync.md`](docs/mdv-two-way-sync.md).
- **Markdown:** rendered client-side with Marked, KaTeX, Prism, Mermaid, and YAML front-matter parsing.
- **JSON:** parsed natively and rendered into an interactive tree with auto-repair and Dylen shorthand formatting.
- **PDF:** parsed and split in-browser using `pdf-lib`.
- **PDF → Markdown:** text extraction and image capture via `pdf.js`, ZIP bundling via `JSZip`.
- **Diff:** character-level diffing with move detection.

## Contributing

Bug fixes, performance improvements, and well-scoped feature pull requests are welcome. Please keep PRs focused, follow the design and coding guidelines in [`AGENTS.md`](AGENTS.md), and include a clear description of what changed and how you verified it.

## License

[MIT](./LICENSE) — © 2026 Andesec.

Third-party runtime licenses are retained under `vendor/`. Phonon 31M and the supplied voice catalogue are by [Gradium](https://gradium.ai/phonon), under [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0). The deferred 40M weights have a separate CC BY-NC 4.0 license; they are not included or enabled.

## Credits

Made with care by [Andesec](https://github.com/andesec).
