# Local changes to phonon-tts 0.4.0

Source: the npm tarball and integrity recorded in `provenance.json`.

- WASM binaries are intentionally omitted. `phonon-engine.js` supplies version-pinned
  jsDelivr URLs for all four builds; they download at runtime.
- `PhononTTS.load` accepts an optional `AbortSignal`. Aborting terminates the loading
  worker via the existing `dispose()` path, rejects pending initialization, and
  removes the abort listener when initialization settles. This lets Stop and engine
  changes cancel downloads/initialization without retaining a worker or stale result.
- `index.d.ts` documents that optional initialization signal. All other upstream
  JavaScript, declarations, and licence files are unchanged.

The optional initialization signal is a local extension, not an upstream 0.4.0 API.
