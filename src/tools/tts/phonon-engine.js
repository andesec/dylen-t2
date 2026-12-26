const RUNTIME_BASE = 'https://cdn.jsdelivr.net/npm/phonon-tts@0.4.0/';
const CACHE_NAME = 'phonon-tts-v1';
const manifestUrl = new URL('./phonon-model.json', import.meta.url);

let manifestPromise;
let instance;
let loading;
let revision = 0;

export async function getPhononManifest() {
  if (!manifestPromise) {
    manifestPromise = fetch(manifestUrl).then(response => {
      if (!response.ok) throw new Error(`Phonon catalogue HTTP ${response.status}`);
      return response.json();
    }).catch(error => {
      manifestPromise = undefined;
      throw error;
    });
  }
  return manifestPromise;
}

export async function loadPhonon({ signal, onProgress }) {
  signal.throwIfAborted();
  if (instance) return instance;
  // Serialize initialization as well as generation; never download two copies at once.
  if (loading) {
    await loading;
    signal.throwIfAborted();
    return loadPhonon({ signal, onProgress });
  }
  const loadRevision = revision;
  loading = (async () => {
    const [manifest, { PhononTTS }] = await Promise.all([
      getPhononManifest(), import('../../../vendor/phonon-tts/0.4.0/index.js'),
    ]);
    signal.throwIfAborted();
    const base = `https://huggingface.co/${manifest.repository}/resolve/${manifest.revision}/`;
    const voicesBase = `https://huggingface.co/${manifest.voiceRepository}/resolve/${manifest.voiceRevision}/`;
    const voices = { default: `${base}default-voice.safetensors` };
    for (const voice of manifest.voices) voices[voice.voice_id] = voicesBase + voice.filename;
    const loaded = await PhononTTS.load({
      lang: 'en', quant: 'q8', device: 'auto', cache: true, signal,
      model: {
        weights: { q8: `${base}model.q8.gguf` },
        config: `${base}config.json`, tokenizer: `${base}tokenizer.json`,
        voices, defaultVoice: 'default',
      },
      wasmUrl: `${RUNTIME_BASE}wasm/phonon_tts_bg.wasm`,
      simdWasmUrl: `${RUNTIME_BASE}wasm/phonon_tts_simd_bg.wasm`,
      threadsWasmUrl: `${RUNTIME_BASE}wasm-threads/phonon_tts_bg.wasm`,
      threadsSimdWasmUrl: `${RUNTIME_BASE}wasm-threads/phonon_tts_simd_bg.wasm`,
      onProgress: progress => {
        if (!signal.aborted && loadRevision === revision) onProgress(progress);
      },
    });
    if (signal.aborted || loadRevision !== revision) {
      loaded.dispose();
      throw new DOMException('Phonon loading cancelled', 'AbortError');
    }
    instance = loaded;
    return loaded;
  })();
  try {
    return await loading;
  } finally {
    loading = undefined;
  }
}

export function disposePhonon() {
  revision++;
  instance?.dispose();
  instance = undefined;
}

// The package writes worker downloads asynchronously. Check storage rather than claiming
// that a successful generation guarantees persistent/offline availability.
export async function getPhononCacheStatus(voice) {
  const manifest = await getPhononManifest();
  const base = `https://huggingface.co/${manifest.repository}/resolve/${manifest.revision}/`;
  const voiceEntry = manifest.voices.find(entry => entry.voice_id === voice);
  const urls = ['model.q8.gguf', 'config.json', 'tokenizer.json', 'default-voice.safetensors'].map(file => base + file);
  if (voiceEntry) urls.push(`https://huggingface.co/${manifest.voiceRepository}/resolve/${manifest.voiceRevision}/${voiceEntry.filename}`);
  try {
    if (!globalThis.caches) return 'unavailable';
    const cache = await caches.open(CACHE_NAME);
    const entries = await Promise.all(urls.map(url => cache.match(url)));
    return entries.every(Boolean) ? 'cached' : 'incomplete';
  } catch (error) {
    console.error('[Local TTS] Cache access failed', error);
    return 'unavailable';
  }
}
