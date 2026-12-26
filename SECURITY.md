# Security Policy

## Reporting a Vulnerability

Please do **not** open a public GitHub issue for security vulnerabilities.

Instead, report vulnerabilities privately through [GitHub Security Advisories](https://github.com/andesec/dylen-t2/security/advisories/new) (or contact the maintainers privately through the Andesec GitHub organization). Include:

- A description of the issue and potential impact
- Minimal reproduction steps or proof-of-concept input
- Affected tool(s), browser/VS Code version, and commit or release version

We aim to acknowledge reports promptly and coordinate a fix before public disclosure.

## Security & Privacy Model

- **Client-side web tools:** Dylen T2 processes documents, JSON, PDFs, diffs, and encodings entirely in the browser. No user content is uploaded to an Andesec backend.
- **Third-party runtimes:** Vendored browser libraries live under `vendor/` with versions, upstream sources, licenses, and SHA-256 checksums recorded in [`vendor/MANIFEST.json`](vendor/MANIFEST.json) and [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
  - Markdown rendering sanitizes HTML output via DOMPurify before inserting into the DOM, and Mermaid initializes with `securityLevel: 'strict'`.
  - PDF.js runs with `isEvalSupported: false` and copies input buffers before worker transfer.
- **Optional on-device TTS downloads:** Local TTS downloads model/voice weights (Hugging Face) and WASM runtimes (jsDelivr for `phonon-tts@0.4.0` and `@huggingface/transformers@3.8.1` for Supertonic) only when synthesis is triggered.
- **VS Code extension webviews:** `vscode/extension.cjs` enforces a restrictive Content Security Policy (`default-src 'none'`, scoped `webview.cspSource`, `form-action 'none'`), validates `postMessage` origin and event trust, and restricts relative link navigation to the open workspace folder.
- **Local dev server:** `scripts/dev-server.py` binds to `127.0.0.1` by default and returns `404` for dotfiles and internal directories (`.git/`, `node_modules/`, etc.). Do not expose the dev server directly to untrusted networks.
