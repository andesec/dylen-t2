# Dylen T2 — Autonomous Test Data Suite

Self-contained fixtures for smoke-testing every tool, security fix, performance cap, and UI/UX flow in **Dylen T2** without external dependencies.

## Quick Start (for AI Agents & Developers)

1. Start the local dev server (zero build step, serves only `127.0.0.1`):
   ```bash
   python3 scripts/dev-server.py 8000
   ```
2. Open tools at `http://127.0.0.1:8000/<page>.html`.
3. Optionally verify static checks first:
   ```bash
   node scripts/check-repo.mjs
   ```
4. Check the browser console for **zero uncaught errors**, zero CSP/origin errors, and verify none of the XSS flags (`window.__xss_mdv`, `window.__xss_jsv`, `window.__xss_diff`) ever become defined.

---

## Fixture Matrix

### 1. Landing, Shell & Workspace (`index.html`, `tools.html`, `workspace.html`, `embed.html`)
- Navigate `index.html` → verify all tool cards render, theme switcher works (light/dark/palette).
- Open `workspace.html`:
  - Open at least 2 tool tabs via the `+` tool picker.
  - Switch between tabs and verify theme changes propagate without console errors.
  - Close a tab and verify confirmation/cleanup.
- Open `embed.html`:
  - Confirm docs text specifies checking **both** `event.origin` *and* `event.source`.
  - Use the live demo toolbar for `mdv.html`, `jsv.html`, and `pdf.html` (load `test-data/pdf/sample-multipage-table.pdf`).

### 2. Markdown Explorer (`mdv.html`)
| File | What to Test | Expected Result |
| :--- | :--- | :--- |
| `mdv/rich-document.md` | Full preview, YAML frontmatter, KaTeX math, Mermaid flowchart, tables, disabled task checkboxes, cross-ref `(§2)`, runnable HTML, editable Markdown fence, bare ```` ``` ```` fence, inline SVG data URI, fenced image URL, embedded comments | Everything renders cleanly; editing the bare fence does **not** insert `undefined`; only `c_valid_01` comment loads (malformed ID is dropped); asset export ignores `example.invalid/do-not-fetch.png`. |
| `mdv/security-xss-clobber.md` | Security & DOM clobbering | Heading `Sidebar` gets `id="mdv-h-sidebar"`; `#mermaid-modal`, `window.DOMPurify`, `window.MdvComments` remain intact; `<form>`, `<input>`, `<button>` are stripped; clicking **Run** → **Attempt Hijack** does **not** overwrite the parent document; `window.__xss_mdv` is `undefined`. |
| `mdv/double-code-blocks.md` | Paste / clean | Both code blocks and middle prose survive intact (not unwrapped). |
| `mdv/escaped-newlines.md` | `resolveNewlines` action | `\n`, `\t`, `\"`, `\u2764` resolve; `\\n` becomes literal `\n` (not backslash + newline). |

Also test: Edit → View toggle, typing rapidly in Edit mode (no lag), resizing window, and Read Aloud button lazy-loading (no network request to Hugging Face/jsDelivr until clicked).

### 3. JSON Explorer (`jsv.html`)
| File | What to Test | Expected Result |
| :--- | :--- | :--- |
| `jsv/complex-widgets.json` | Tree view, `expandAll`, `collapseAll`, `Copy as MD` / `Send to MD` | `largeSection` (>12 keys) starts collapsed and expands lazily on click; `J2MD` keeps `hint`, `explanation`, and `Lang: en`. |
| `jsv/malformed-repair.txt` | Auto-Fix / tree repair | Comments, single quotes, trailing commas, unquoted keys, Python `True`/`False`/`None`, and inner unescaped quotes parse and repair cleanly. |
| `jsv/truncated-stream.txt` | Stream / repair resilience | No UI freeze or uncaught exception. |
| `jsv/xss-invalid.json` | Invalid JSON error UI | Shows friendly DOM error message (not raw `e.message`), `window.__xss_jsv` is `undefined`. |
| `jsv/deep-nested.json` | Depth cap | Tree stops gracefully at depth 64 (`Maximum nesting depth (64) reached.`); `J2MD` stops gracefully without stack overflow. |
| `jsv/large-array-30kb.json` | Performance | Parses & renders active tree smoothly without main-thread stall; `expandAll` completes cleanly. |
| `jsv/escaped-string.txt` | `resolveNewlines` | Single-pass unescape preserves `\\n` as literal `\n` and resolves `\u2764` to `❤`. |

Also test: triggering an error toast (e.g. invalid JSON → `Copy as MD`) shows a **red** toast, and subsequent normal toasts still appear properly.

### 4. Diff Explorer (`diff.html`)
| Left File | Right File | What to Test | Expected Result |
| :--- | :--- | :--- | :--- |
| `diff/left-sample.md` | `diff/right-sample.md` | Split & Unified views, stats, moved block detection | Moved `## Notes` block highlights as moved; intra-line char edits highlight; stats reflect line diff counts. |
| `diff/left-xss-outline.py` | `diff/right-xss-outline.py` | Symbol Outline XSS & click-to-jump | Heading text renders literally with no HTML execution; `window.__xss_diff` is `undefined`; clicking an outline button scrolls editors to the line and flashes. |
| `diff/large-minified-pair-left.txt` | `diff/large-minified-pair-right.txt` | Long-line diff budget | Responsive with no main-thread freeze (3,000+ char line skips expensive char diff safely). |

### 5. Base64 & URL Utility (`utv.html`)
Use `utv/samples.json`:
- `b64-utf8-emoji` (`b64e`) → exact Base64 match including emoji & accented chars.
- `b64-urlsafe-unpadded-ws` (`b64d`) → decodes cleanly despite `-`, `_`, missing padding, and newline whitespace.
- `b64-invalid-error-toast` (`b64d`) → shows **red** toast (no blocking `alert()`).
- `uri-roundtrip` (`urie` / `urid`) → matches expected URI string.
- `single-pass-escapes` (`resolve`) → `\\n` becomes literal `\n`, `\u2764` becomes `❤`.

### 6. PDF Splitter (`pdf.html`)
- Load `pdf/sample-multipage-table.pdf` → confirm **3 Pages** thumbnails render, split range `1-2`, verify download action works without errors.
- Immediately load `pdf/sample-simple-2page.pdf` → confirm **2 Pages** thumbnails replace the first PDF cleanly (no stale thumbnails!).

### 7. PDF → Markdown (`pdf2md.html`)
- Load `pdf/sample-multipage-table.pdf` → confirm 3-page thumbnails render and modal zoom opens cleanly.
- Click **Convert** → verify the output Markdown contains:
  - Headings (`Dylen T2 Quarterly Report`, `1. Executive Summary`, `2. Release Metrics Table`)
  - The 3-column Markdown table
  - Short standalone prose lines (`Yes`, `Note`, `Total`) preserved (not dropped by table filtering)
  - Embedded preview iframe loads the generated Markdown cleanly.

### 8. Local TTS (`tts.html`)
- Verify header/footer layout renders properly (with `vendor/tailwind.min.css` loaded).
- Verify engine selector, voice buttons, speed slider, sample text loader, and char counter work cleanly.
- *(Note: actual audio synthesis downloads model weights from Hugging Face/jsDelivr on demand — skip network download in offline smoke tests.)*
- Paste `tts/narration-sample.md` to verify sentence chunking counter and UI responsiveness.

---

## Re-Checking After Edits

Remember to also verify that `scripts/dev-server.py` blocks private paths:
- `GET http://127.0.0.1:8000/.git/config` → `404`
- `GET http://127.0.0.1:8000/agent/` → `404`
- `GET http://127.0.0.1:8000/node_modules/` → `404`
