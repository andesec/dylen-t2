# Contributing to Dylen T2

Thanks for helping improve Dylen T2. This repository is a zero-build, client-side web toolkit and VS Code custom-editor extension.

## Local Development

Start the hardened local no-cache dev server (binds `127.0.0.1` by default and returns `404` for dotfiles, `.git/`, and local tooling directories):

```bash
python3 scripts/dev-server.py 8000
# or: make serve
```

Then open <http://localhost:8000/index.html>.

> Browser APIs such as ES modules, Web Workers, WebGPU, and Cache API require HTTP(S) rather than `file://`.

## Repository Layout

- Root `*.html`: stable public entrypoints for `t2.dylen.app`, embedded iframes, and existing workspace state.
- `assets/brand/`: logo, favicons, and Apple touch icon.
- `src/shared/`: shared design tokens (`theme.css`), theme switching (`theme.js`), and footer version injection (`footer.js`).
- `src/shell/`: stylesheets and scripts for `index.html`, `workspace.html`, `tools.html`, and `embed.html`.
- `src/tools/<tool>/`: tool-specific CSS and JavaScript modules (`mdv`, `jsv`, `tts`, `pdf`, `pdf2md`, `diff`, `utv`).
- `vendor/`: pinned third-party libraries grouped under `codemirror/`, `prism/`, `pdfjs/`, `katex/`, `phonon-tts/`, and `licenses/`, tracked with SHA-256 checksums in `vendor/MANIFEST.json`.
- `vscode/`: VS Code / Open VSX extension wrapper, packaging script (`vscode/package.sh`), and packaging manifest (`vscode/assets.manifest.json`).
- `scripts/`: local dev server (`dev-server.py`) and zero-dependency static verifier (`check-repo.mjs`).
- `docs/`: public architecture and embedding protocol documentation.

## Guidelines

- Follow [`AGENTS.md`](AGENTS.md) closely — in particular:
  - Keep the zero-build static architecture (no mandatory root build step).
  - Use semantic CSS classes and theme tokens from [`src/shared/theme.css`](src/shared/theme.css); avoid inline styles and structural transparency/opacity.
  - Keep shared assets added or removed for `mdv.html` or `jsv.html` in sync with [`vscode/assets.manifest.json`](vscode/assets.manifest.json).
  - Keep `APP_VERSION` in `src/shared/footer.js` aligned with `version` in `vscode/package.json` when cutting a release.
  - Do not add automated/browser test suites unless explicitly requested.

## Verification Before Opening a PR

1. Run the static repository verifier:
   ```bash
   node scripts/check-repo.mjs
   # or: make check
   ```
2. Manually verify the affected tool(s) in a browser via `python3 scripts/dev-server.py 8000` (and in VS Code if your change affects `mdv.html`, `jsv.html`, or `vscode/`).
3. If you modified or added vendored files, update `vendor/MANIFEST.json`, `vendor/licenses/`, and `THIRD_PARTY_NOTICES.md`.

## Pull Requests

Keep PRs focused and small, describe the user-visible change clearly, note which manual checks you performed, and confirm `node scripts/check-repo.mjs` passes.
