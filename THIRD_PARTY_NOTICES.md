# Third-Party Notices

Dylen T2 vendors the following third-party libraries locally under `vendor/` and loads one runtime library from a pinned CDN URL. Exact per-file SHA-256 checksums, versions, and bundling notes are recorded in [`vendor/MANIFEST.json`](vendor/MANIFEST.json).

## Vendored Libraries (`vendor/`)

| Library | Version | License | License File(s) | Upstream |
| --- | --- | --- | --- | --- |
| `pdfjs-dist` | `4.10.38` | Apache-2.0 | [`vendor/licenses/pdfjs-dist.LICENSE`](vendor/licenses/pdfjs-dist.LICENSE) | <https://github.com/mozilla/pdf.js> |
| `dompurify` | `3.5.2` | MPL-2.0 OR Apache-2.0 | [`vendor/licenses/dompurify.LICENSE`](vendor/licenses/dompurify.LICENSE), [`vendor/licenses/dompurify.LICENSE-MPL`](vendor/licenses/dompurify.LICENSE-MPL) | <https://github.com/cure53/DOMPurify> |
| `mermaid` | `13.0.0` | MIT | [`vendor/licenses/mermaid.LICENSE`](vendor/licenses/mermaid.LICENSE) | <https://github.com/mermaid-js/mermaid> |
| `marked` | `18.4.4` | MIT | [`vendor/licenses/marked.LICENSE`](vendor/licenses/marked.LICENSE) | <https://github.com/markedjs/marked> |
| `katex` | `0.19.2` | MIT | [`vendor/licenses/katex.LICENSE`](vendor/licenses/katex.LICENSE) | <https://github.com/KaTeX/KaTeX> |
| `prismjs` | `1.30.0` | MIT | [`vendor/licenses/prismjs.LICENSE`](vendor/licenses/prismjs.LICENSE) | <https://prismjs.com> |
| `jszip` | `3.10.2` | MIT OR GPL-3.0-or-later | [`vendor/licenses/jszip.LICENSE.markdown`](vendor/licenses/jszip.LICENSE.markdown) | <https://github.com/Stuk/jszip> |
| `pdf-lib` | `1.17.1` | MIT | [`vendor/licenses/pdf-lib.LICENSE.md`](vendor/licenses/pdf-lib.LICENSE.md) | <https://github.com/Hopding/pdf-lib> |
| `jsonrepair` | `3.15.0` | ISC | [`vendor/licenses/jsonrepair.LICENSE.md`](vendor/licenses/jsonrepair.LICENSE.md) | <https://github.com/josdejong/jsonrepair> |
| `yaml` (`MdvYaml`) | `2.9.1` | ISC | [`vendor/mdv-yaml.LICENSE`](vendor/mdv-yaml.LICENSE), [`vendor/licenses/yaml.LICENSE`](vendor/licenses/yaml.LICENSE) | <https://github.com/eemeli/yaml> |
| CodeMirror 6 bundles (`codemirror`, `@codemirror/*`, `@lezer/highlight`) | `codemirror@6.0.2` (see `vendor/MANIFEST.json`) | MIT | [`vendor/licenses/codemirror.LICENSE`](vendor/licenses/codemirror.LICENSE) | <https://github.com/codemirror> |
| `@codemirror/legacy-modes` (Diff Explorer language modes) | `6.5.5` | MIT | [`vendor/licenses/codemirror.LICENSE`](vendor/licenses/codemirror.LICENSE) | <https://github.com/codemirror/legacy-modes> |
| `diff-match-patch` (in `vendor/codemirror/cm-diff-bundle.js` and `vendor/codemirror/diff-match-patch.min.js`) | `1.0.5` | Apache-2.0 | [`vendor/licenses/diff-match-patch.LICENSE`](vendor/licenses/diff-match-patch.LICENSE) | <https://github.com/google/diff-match-patch> |
| `tailwindcss` | `3.4.19` | MIT | [`vendor/licenses/tailwindcss.LICENSE`](vendor/licenses/tailwindcss.LICENSE) | <https://github.com/tailwindlabs/tailwindcss> |
| `phonon-tts` (runtime JS only; WASM fetched at runtime) | `0.4.0` | MIT OR Apache-2.0 | [`vendor/phonon-tts/0.4.0/LICENSE-APACHE`](vendor/phonon-tts/0.4.0/LICENSE-APACHE), [`vendor/phonon-tts/0.4.0/LICENSE-MIT`](vendor/phonon-tts/0.4.0/LICENSE-MIT) | <https://github.com/gradium-ai/xn-ptts> |

Additional bundled dependency notices for Mermaid are preserved at the top of [`vendor/mermaid.min.js`](vendor/mermaid.min.js). Local modifications to `phonon-tts` 0.4.0 are documented in [`vendor/phonon-tts/0.4.0/LOCAL-CHANGES.md`](vendor/phonon-tts/0.4.0/LOCAL-CHANGES.md).

## External Runtime Dependencies

| Library | Version | License | Source | Used In |
| --- | --- | --- | --- | --- |
| `@huggingface/transformers` | `3.8.1` | Apache-2.0 | <https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1> | `src/tools/tts/tts-engine.js` |

Phonon 31M weights and the Gradium voice catalogue are downloaded at runtime from Hugging Face under Apache-2.0 (see [`README.md`](README.md) and [`src/tools/tts/phonon-model.json`](src/tools/tts/phonon-model.json)).
