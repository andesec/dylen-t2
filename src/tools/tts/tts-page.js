import { detectDevice, initPipeline, loadEmbedding, synthesize, audioToWavBlob, formatTime, stripMarkdownForTTS, clearPipeline } from './tts-engine.js';
import { StreamPlayer } from './tts-stream-player.js';

const $ = id => document.getElementById(id);
const engineSelect = $('engine-select');
const languageSelect = $('language-select');
const phononVoice = $('phonon-voice');
const supertonicVoices = $('supertonic-voices');
const voiceButtons = [...supertonicVoices.querySelectorAll('button')];
const textarea = $('tts-textarea');
const generateButton = $('synthesize-trigger');
const generateLabel = $('synthesize-label');
const stopButton = $('stop-trigger');
const playButton = $('player-play-btn');
const timeline = $('player-timeline');
const downloadButton = $('player-download-btn');
const speedSlider = $('speed-slider');
const volumeSlider = $('player-volume');
const audio = $('audio-player');
const canvas = $('canvas-visualizer');
const context2d = canvas.getContext('2d');
const status = $('engine-status');
const cacheStatus = $('cache-status');
const originalLanguages = [...languageSelect.options].map(option => [option.value, option.textContent]);
const samples = [
  'Welcome to Local TTS. Speech is generated entirely on your device. Choose an engine and voice, then enter the text you want to hear.',
  'Client-side speech synthesis keeps your text on your device. Model files are downloaded before the first generation. Later generations can reuse cached files when the browser has retained them.',
  'Local TTS offers Supertonic and Phonon as separate speech engines. Phonon can stream audio while generation continues. Browser capabilities determine whether it runs on the GPU or CPU.',
];

let selectedVoice = 'M1';
let devicePromise;
let pipeline;
let phononModulePromise;
let phononModule;
let streamPlayer;
let activeJob;
let generation = 0;
let activeBlob;
let audioUrl;
let outputName;
let mediaContext;
let mediaAnalyser;
let animationFrame;
let visualizerAnalyser;
let visualizerData;
let visualizerBackground;
let visualizerFill;
let lastProgressUpdate = 0;
let cleanupFailed = false;

function log(message, type = 'info') {
  const row = document.createElement('div');
  row.className = 'console-log-line';
  const stamp = document.createElement('span');
  stamp.className = 'log-timestamp';
  stamp.textContent = `[${new Date().toLocaleTimeString()}]`;
  const text = document.createElement('span');
  text.className = `log-text ${type}`;
  text.textContent = message;
  row.append(stamp, text);
  const terminal = $('console-terminal');
  terminal.append(row);
  // Progress updates use one status row, and even repeated operations keep logs bounded.
  while (terminal.childElementCount > 200) terminal.firstElementChild.remove();
  terminal.scrollTop = terminal.scrollHeight;
}

function reportError(message, error) {
  console.error('[Local TTS]', message, error);
  status.textContent = message;
  log(message, 'error');
}

function setPlaying(playing) {
  playButton.innerHTML = `<i class="ph ph-${playing ? 'pause' : 'play'} text-base" aria-hidden="true"></i>`;
  playButton.setAttribute('aria-label', playing ? 'Pause audio' : 'Play audio');
}

function clearCanvas() {
  const colors = getComputedStyle(document.documentElement);
  visualizerBackground = colors.getPropertyValue('--bg-surface').trim();
  visualizerFill = colors.getPropertyValue('--accent').trim();
  context2d.fillStyle = visualizerBackground;
  context2d.fillRect(0, 0, canvas.width, canvas.height);
}

function stopVisualizer() {
  cancelAnimationFrame(animationFrame);
  animationFrame = undefined;
  clearCanvas();
}

function startVisualizer(analyser) {
  stopVisualizer();
  visualizerAnalyser = analyser;
  visualizerData = new Uint8Array(analyser.frequencyBinCount);
  function draw() {
    analyser.getByteFrequencyData(visualizerData);
    context2d.fillStyle = visualizerBackground;
    context2d.fillRect(0, 0, canvas.width, canvas.height);
    context2d.fillStyle = visualizerFill;
    const width = canvas.width / visualizerData.length;
    for (let i = 0; i < visualizerData.length; i++) {
      const height = visualizerData[i] * canvas.height / 255;
      context2d.fillRect(i * width, canvas.height - height, Math.max(1, width - 2), height);
    }
    animationFrame = requestAnimationFrame(draw);
  }
  draw();
}

function disposeStreamPlayer() {
  const player = streamPlayer;
  streamPlayer = undefined;
  player?.dispose()?.catch(error => console.error('[Local TTS] Audio cleanup failed', error));
}

function resetAudio() {
  disposeStreamPlayer();
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  if (audioUrl) URL.revokeObjectURL(audioUrl);
  audioUrl = undefined;
  activeBlob = undefined;
  outputName = undefined;
  playButton.disabled = true;
  timeline.disabled = true;
  downloadButton.disabled = true;
  timeline.value = 0;
  $('player-time-elapsed').textContent = '0:00';
  $('player-time-total').textContent = '0:00';
  $('vis-placeholder').classList.remove('is-hidden');
  setPlaying(false);
  stopVisualizer();
}

function cancelCurrent() {
  generation++;
  activeJob?.controller.abort();
  activeJob?.stream?.cancel();
  // Termination also interrupts a voice fetch before the worker starts emitting PCM.
  if (activeJob?.engine === 'phonon') phononModule?.disposePhonon();
  resetAudio();
  $('download-status').hidden = true;
  stopButton.disabled = true;
  // Supertonic has no abort hook. Hold its slot until inference settles so a retry
  // cannot overlap it; the generation id prevents stopped audio being installed.
  status.textContent = activeJob ? 'Stopping… waiting for the current operation to finish.' : '';
}

function getPhononModule() {
  if (!phononModulePromise) {
    phononModulePromise = import('./phonon-engine.js').then(module => {
      phononModule = module;
      return module;
    }).catch(error => {
      phononModulePromise = undefined;
      throw error;
    });
  }
  return phononModulePromise;
}

async function releaseSupertonic() {
  if (!pipeline) return;
  const previous = pipeline;
  pipeline = undefined;
  clearPipeline();
  try {
    await previous.dispose();
  } catch (error) {
    cleanupFailed = true;
    throw error;
  }
}

function describeRuntime(instance) {
  let deviceReason = instance.deviceReason;
  let threadsReason = instance.threadsReason;
  if (deviceReason.startsWith('WebGPU failed to start:')) {
    console.error('[Local TTS] GPU initialization failed', deviceReason);
    deviceReason = 'WebGPU could not start; speech is running on the CPU';
  }
  if (threadsReason.startsWith('threads failed to start:')) {
    console.error('[Local TTS] CPU thread initialization failed', threadsReason);
    threadsReason = 'Extra CPU threads could not start; using one thread';
  }
  return `${deviceReason}. ${threadsReason}.`;
}

async function showCacheStatus(id, voice) {
  const module = await getPhononModule();
  const state = await module.getPhononCacheStatus(voice);
  if (id !== generation || engineSelect.value !== 'phonon') return;
  cacheStatus.textContent = {
    cached: 'Model and selected voice are cached. Browser storage can still be cleared or evicted.',
    incomplete: 'Model or voice files are not fully cached yet. Network access may be needed next time.',
    unavailable: 'Browser caching is unavailable. Files will need to download again on the next visit.',
  }[state];
  generateLabel.textContent = state === 'cached' ? 'Generate & Play' : 'Download & Generate';
  if (!activeJob && !activeBlob) {
    status.textContent = state === 'cached'
      ? 'Choose a Phonon voice, then press Generate & Play.'
      : 'Choose a Phonon voice, then press Download & Generate. File progress will appear here.';
  }
}

async function changeEngine() {
  cancelCurrent();
  const id = generation;
  const isPhonon = engineSelect.value === 'phonon';
  $('phonon-voice-group').hidden = !isPhonon;
  $('phonon-attribution').hidden = !isPhonon;
  supertonicVoices.parentElement.hidden = isPhonon;
  languageSelect.replaceChildren(...(isPhonon ? [['en', 'English (en)']] : originalLanguages)
    .map(([value, label]) => new Option(label, value)));
  cacheStatus.textContent = '';
  generateLabel.textContent = isPhonon ? 'Download & Generate' : 'Synthesize Audio';
  $('hardware-status-dot').className = 'hardware-dot';
  $('hardware-status-text').textContent = isPhonon ? 'Phonon · not loaded' : 'Supertonic';
  if (!isPhonon) {
    if (phononModulePromise) {
      const module = await phononModulePromise;
      if (id !== generation) return;
      module.disposePhonon();
    }
    if (id === generation && !activeJob) status.textContent = '';
    return;
  }
  if (!activeJob) await releaseSupertonic();
  if (id !== generation) return;
  phononVoice.value = 'default';
  phononVoice.disabled = true;
  status.textContent = 'Loading Phonon voice choices…';
  try {
    const module = await getPhononModule();
    const manifest = await module.getPhononManifest();
    if (id !== generation) return;
    phononVoice.replaceChildren(new Option('Checkpoint default', 'default'), ...manifest.voices
      .map(voice => new Option(`${voice.name} · ${voice.locale}`, voice.voice_id)));
    const total = Object.values(manifest.files).reduce((sum, size) => sum + size, 0);
    status.textContent = `English only · ${(total / 1000000).toFixed(1)} MB of model files on first use, plus runtime and any additional voice.`;
    await showCacheStatus(id, 'default');
  } catch (error) {
    if (id === generation) reportError('The Phonon voice list could not load. Switch engines and try again.', error);
  } finally {
    if (id === generation) phononVoice.disabled = false;
  }
}

function progressUpdate(id, { file, loaded, total, cached }) {
  if (id !== generation) return;
  const now = performance.now();
  if (!cached && loaded !== total && now - lastProgressUpdate < 100) return;
  lastProgressUpdate = now;
  $('download-status').hidden = false;
  $('download-text').textContent = `${cached ? 'Read from cache' : 'Downloading'}: ${file} · ${(loaded / 1000000).toFixed(1)} MB${total ? ` / ${(total / 1000000).toFixed(1)} MB` : ''}`;
  const progress = $('download-progress');
  if (total) progress.value = loaded / total * 100;
  else progress.removeAttribute('value');
}

function loadCompletedAudio(blob, name) {
  activeBlob = blob;
  outputName = name;
  audioUrl = URL.createObjectURL(blob);
  audio.src = audioUrl;
  audio.playbackRate = Number(speedSlider.value);
  audio.volume = Number(volumeSlider.value) / 100;
  audio.load();
  playButton.disabled = false;
  timeline.disabled = true;
  downloadButton.disabled = false;
  stopButton.disabled = false;
  $('vis-placeholder').classList.add('is-hidden');
}

async function generate() {
  if (activeJob || cleanupFailed) return;
  const text = stripMarkdownForTTS(textarea.value.trim());
  if (!text.trim()) {
    status.textContent = 'Enter some readable text to generate speech.';
    return;
  }
  cancelCurrent();
  const id = generation;
  const engine = engineSelect.value;
  const job = { controller: new AbortController(), engine };
  activeJob = job;
  const { signal } = job.controller;
  const voice = engine === 'phonon' ? phononVoice.value : selectedVoice;
  generateButton.disabled = true;
  generateButton.setAttribute('aria-busy', 'true');
  generateButton.classList.add('generating');
  stopButton.disabled = false;
  status.textContent = 'Preparing speech…';
  const started = performance.now();
  log(`Preparing ${engine === 'phonon' ? 'Phonon' : 'Supertonic'} speech.`);
  try {
    if (engine === 'phonon') {
      // Resume from the button's gesture, before awaiting imports or model downloads.
      const player = new StreamPlayer({
        speed: Number(speedSlider.value), volume: Number(volumeSlider.value) / 100,
        onUpdate(position, duration) {
          if (id !== generation) return;
          $('player-time-elapsed').textContent = formatTime(position);
          $('player-time-total').textContent = formatTime(duration);
          timeline.max = duration;
          timeline.value = position;
        },
        onEnded() {
          if (id !== generation || streamPlayer !== player) return;
          disposeStreamPlayer();
          setPlaying(false);
          stopVisualizer();
          $('player-time-elapsed').textContent = '0:00';
          timeline.value = 0;
        },
      });
      streamPlayer = player;
      await player.resume();
      const module = await getPhononModule();
      const instance = await module.loadPhonon({ signal, onProgress: data => progressUpdate(id, data) });
      signal.throwIfAborted();
      $('download-status').hidden = true;
      $('hardware-status-dot').classList.toggle('webgpu', instance.device === 'webgpu');
      $('hardware-status-text').textContent = `${instance.device === 'webgpu' ? 'WebGPU' : 'CPU'} · ${instance.threads} thread${instance.threads === 1 ? '' : 's'}`;
      const runtimeDescription = describeRuntime(instance);
      status.textContent = `Generating speech · ${runtimeDescription}`;
      const stream = instance.stream(text, { voice, signal });
      job.stream = stream;
      for await (const pcm of stream) {
        signal.throwIfAborted();
        if (!pcm.length) continue;
        const first = player.duration === 0;
        player.append(pcm, stream.sampleRate);
        if (first) {
          playButton.disabled = false;
          $('vis-placeholder').classList.add('is-hidden');
          setPlaying(!player.paused);
          if (!player.paused) startVisualizer(player.analyser);
          log(`Playback started after ${Math.round(performance.now() - started)} ms (including initialization).`, 'system');
        }
      }
      const stats = await stream.done;
      signal.throwIfAborted();
      if (stats.cancelled) throw new DOMException('Speech cancelled', 'AbortError');
      const blob = await player.toWavBlob(signal);
      signal.throwIfAborted();
      loadCompletedAudio(blob, `phonon_${voice}`);
      player.complete();
      status.textContent = `Generation complete · ${runtimeDescription}`;
      await showCacheStatus(id, voice);
    } else {
      status.textContent = 'Loading Supertonic…';
      devicePromise ??= detectDevice();
      const device = await devicePromise;
      signal.throwIfAborted();
      pipeline ??= await initPipeline(device, data => {
        if (id !== generation) return;
        if (data.status === 'progress') status.textContent = `Loading Supertonic${Number.isFinite(data.progress) ? ` · ${Math.round(data.progress)}%` : ''}…`;
      });
      signal.throwIfAborted();
      const embedding = await loadEmbedding(voice);
      signal.throwIfAborted();
      status.textContent = 'Generating speech…';
      const output = await synthesize(pipeline, text, embedding, 1.0, 10, { preStripped: true });
      signal.throwIfAborted();
      if (!output.audio?.length) throw new Error('Supertonic returned no audio');
      loadCompletedAudio(audioToWavBlob(output.audio, output.sampling_rate), `supertonic_${voice}`);
      status.textContent = 'Audio ready. Press Play to listen.';
    }
    signal.throwIfAborted();
    log(`Generation completed in ${Math.round(performance.now() - started)} ms.`, 'system');
  } catch (error) {
    if (id === generation) {
      resetAudio();
      if (engine === 'phonon' && phononModulePromise) (await phononModulePromise).disposePhonon();
      else if (!pipeline) clearPipeline();
      if (error.name === 'NotAllowedError') reportError('Your browser blocked audio playback. Allow audio for this site and try again.', error);
      else reportError('Speech could not be generated. Check your connection and available browser storage, then try again.', error);
    }
  } finally {
    if (signal.aborted && job.stream) {
      try { await job.stream.done; }
      catch (error) { console.error('[Local TTS] Cancelled stream cleanup', error); }
    }
    if (engineSelect.value !== 'supertonic' && pipeline) {
      try { await releaseSupertonic(); }
      catch (error) { reportError('The previous speech engine could not close. Reload this page before generating again.', error); }
    }
    activeJob = undefined;
    generateButton.disabled = cleanupFailed;
    generateButton.setAttribute('aria-busy', 'false');
    generateButton.classList.remove('generating');
    $('download-status').hidden = true;
    if (id !== generation && !cleanupFailed) status.textContent = 'Stopped. You can generate again.';
    stopButton.disabled = !activeBlob && !streamPlayer;
  }
}

async function playPause() {
  const id = generation;
  try {
    if (streamPlayer) {
      const player = streamPlayer;
      if (player.paused) {
        await player.resume();
        if (id !== generation || streamPlayer !== player) return;
        setPlaying(true);
        startVisualizer(player.analyser);
      } else {
        streamPlayer.pause();
        setPlaying(false);
        stopVisualizer();
      }
    } else if (audio.paused) {
      if (!mediaContext) {
        mediaContext = new AudioContext();
        mediaAnalyser = mediaContext.createAnalyser();
        mediaAnalyser.fftSize = 256;
        mediaContext.createMediaElementSource(audio).connect(mediaAnalyser);
        mediaAnalyser.connect(mediaContext.destination);
      }
      await mediaContext.resume();
      if (id !== generation) return;
      await audio.play();
      if (id !== generation) return;
      setPlaying(true);
      startVisualizer(mediaAnalyser);
    } else {
      audio.pause();
      setPlaying(false);
      stopVisualizer();
    }
  } catch (error) {
    if (id !== generation) return;
    setPlaying(false);
    stopVisualizer();
    reportError('Audio could not play. Allow audio for this site and try again.', error);
  }
}

engineSelect.onchange = () => {
  generateButton.disabled = true;
  const changed = changeEngine();
  const id = generation;
  changed.catch(error => {
    if (id === generation) reportError('The engine could not be changed. Please try again.', error);
  }).finally(() => {
    if (id === generation) generateButton.disabled = Boolean(activeJob) || cleanupFailed;
  });
};
languageSelect.onchange = cancelCurrent;
phononVoice.onchange = () => {
  cancelCurrent();
  const id = generation;
  showCacheStatus(id, phononVoice.value).catch(error => {
    if (id === generation) reportError('Cache information could not be read. Please try again.', error);
  });
};
voiceButtons.forEach(button => {
  button.setAttribute('aria-pressed', String(button.classList.contains('active')));
  button.onclick = () => {
    cancelCurrent();
    selectedVoice = button.dataset.voice;
    for (const item of voiceButtons) {
      const selected = item === button;
      item.classList.toggle('active', selected);
      item.setAttribute('aria-pressed', String(selected));
    }
  };
});
speedSlider.oninput = () => {
  const speed = Number(speedSlider.value);
  $('speed-val').textContent = `${speed.toFixed(1)}x`;
  audio.playbackRate = speed;
  streamPlayer?.setSpeed(speed);
};
volumeSlider.oninput = () => {
  const volume = Number(volumeSlider.value) / 100;
  audio.volume = volume;
  streamPlayer?.setVolume(volume);
};
generateButton.onclick = () => generate().catch(error => reportError('Speech could not start. Please try again.', error));
stopButton.onclick = cancelCurrent;
playButton.onclick = playPause;
timeline.oninput = () => {
  // Seeking is enabled only once a complete WAV exists.
  const wasPlaying = streamPlayer ? !streamPlayer.paused : !audio.paused;
  disposeStreamPlayer();
  stopVisualizer();
  audio.currentTime = Number(timeline.value);
  $('player-time-elapsed').textContent = formatTime(audio.currentTime);
  if (wasPlaying && audio.paused) playPause();
  else if (wasPlaying) startVisualizer(mediaAnalyser);
};
audio.onloadedmetadata = () => {
  if (!activeBlob || !Number.isFinite(audio.duration)) return;
  timeline.max = audio.duration;
  timeline.disabled = false;
  $('player-time-total').textContent = formatTime(audio.duration);
};
audio.ontimeupdate = () => {
  if (streamPlayer) return;
  timeline.value = audio.currentTime;
  $('player-time-elapsed').textContent = formatTime(audio.currentTime);
};
audio.onended = () => {
  setPlaying(false);
  stopVisualizer();
  timeline.value = 0;
  $('player-time-elapsed').textContent = '0:00';
};
audio.onerror = () => {
  if (!audioUrl || !audio.error) return;
  const error = audio.error;
  cancelCurrent();
  reportError('The generated audio could not be opened. Please generate it again.', error);
};
downloadButton.onclick = () => {
  if (!activeBlob) return;
  const link = document.createElement('a');
  link.href = audioUrl;
  link.download = `${outputName}_${Date.now()}.wav`;
  document.body.append(link);
  link.click();
  link.remove();
};
window.loadSampleText = index => {
  textarea.value = samples[index - 1];
  textarea.dispatchEvent(new Event('input'));
};
textarea.oninput = () => { $('char-counter').textContent = `${textarea.value.length} / 5000`; };
$('console-clear-btn').onclick = () => $('console-terminal').replaceChildren();
new MutationObserver(() => {
  if (animationFrame) startVisualizer(visualizerAnalyser);
  else clearCanvas();
}).observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme'] });
window.addEventListener('pagehide', event => {
  cancelCurrent();
  releaseSupertonic().catch(error => console.error('[Local TTS] Supertonic cleanup failed', error));
  if (phononModulePromise) phononModulePromise.then(module => module.disposePhonon()).catch(error => console.error('[Local TTS] Model cleanup failed', error));
  if (!event.persisted) {
    mediaContext?.close().catch(error => console.error('[Local TTS] Audio cleanup failed', error));
    mediaContext = undefined;
  }
});
if (window.parent !== window) {
  const targetOrigin = window.location.origin && window.location.origin !== 'null'
    ? window.location.origin : '*';
  window.parent.postMessage({ type: 'toolSelection', url: window.location.pathname.split('/').pop() + window.location.search }, targetOrigin);
}
clearCanvas();
engineSelect.value = 'supertonic';
languageSelect.value = 'en';
$('speed-val').textContent = `${Number(speedSlider.value).toFixed(1)}x`;
window.loadSampleText(1);
$('hardware-status-text').textContent = 'Supertonic';
