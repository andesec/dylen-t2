		// ── Lazy Engine Loader (no network requests until Read Aloud is used) ──
		let ttsEnginePromise = null;
		function getTtsEngine() {
			if (!ttsEnginePromise) {
				ttsEnginePromise = import('../tts/tts-engine.js').catch((err) => {
					ttsEnginePromise = null;
					throw err;
				});
			}
			return ttsEnginePromise;
		}

		// ── State ────────────────────────────────────────────────
		let ttsPipeline = null;
		let pipelineDevice = 'wasm';

		let speakModeActive = false;
		let readBlocks = [];
		let currentBlockIdx = -1;
		let savedBlockIdx = -1;
		let isPlaying = false;
		let isScanning = false;
		let playbackToken = 0;
		const MAX_PREFETCH_CACHE = 4;
		let prefetchCache = new Map(); // blockIdx -> Blob
		let prefetchQueue = new Set(); // blockIdxes currently being synthesized

		// ── DOM Refs ─────────────────────────────────────────────
		const playerBar = document.getElementById('tts-player-bar');
		const ppBtn = document.getElementById('tts-play-pause-btn');
		const prevBtn = document.getElementById('tts-prev-btn');
		const nextBtn = document.getElementById('tts-next-btn');
		const closeBtn = document.getElementById('tts-close-btn');
		const ppIcon = document.getElementById('tts-pp-icon');
		const barText = document.getElementById('tts-bar-block-text');
		const barLabel = document.getElementById('tts-bar-block-label');
		const voiceSelect = document.getElementById('tts-bar-voice');
		const speedSelect = document.getElementById('tts-bar-speed');
		const spinner = document.getElementById('tts-spinner');
		const progressFill = document.getElementById('tts-progress-fill');
		const audioEl = document.getElementById('tts-audio-el');
		const toggleDot = document.getElementById('tts-toggle-dot');
		const contentArea = document.getElementById('content');

		// ── Hardware Detection ────────────────────────────────────
		async function detectDevice() {
			try {
				const engine = await getTtsEngine();
				pipelineDevice = await engine.detectDevice();
			} catch (err) {
				console.error('[TTS] Engine module load failed', err);
			}
		}

		// ── Pipeline Loader ───────────────────────────────────────
		async function getPipeline() {
			if (ttsPipeline) return ttsPipeline;
			setBarText('Loading TTS model (' + pipelineDevice.toUpperCase() + ')…', 'Downloading');
			spinner.classList.add('active');
			try {
				const engine = await getTtsEngine();
				pipelineDevice = await engine.detectDevice();
				ttsPipeline = await engine.initPipeline(pipelineDevice);
				setBarText('TTS model loaded', 'Ready');
			} catch (err) {
				console.error('[TTS] Pipeline init failed', err);
				setBarText('Read-aloud requires an internet connection on first use.', 'Unavailable');
			} finally {
				spinner.classList.remove('active');
			}
			return ttsPipeline;
		}

		// ── Text Extraction ───────────────────────────────────────
		function cleanTextOf(el) {
			const clone = el.cloneNode(true);
			// Strip interactive UI controls and math rendering duplicates, keep inline <code> readable
			clone.querySelectorAll('.heading-fold-toggle, .anchor, .mdv-table-resize-handle, .tts-speak-btn, .btn-run-code, .katex-html, pre').forEach(n => n.remove());
			if (el.tagName === 'TR') {
				const cells = Array.from(clone.querySelectorAll('th, td'))
					.map(cell => cell.textContent.replace(/\s+/g, ' ').trim())
					.filter(Boolean);
				return cells.join(', ');
			}
			return clone.textContent.replace(/\s+/g, ' ').trim();
		}

		// ── Block Scanning ────────────────────────────────────────
		const BLOCK_SELECTORS = 'p, h1, h2, h3, h4, h5, h6, blockquote, li, tbody tr';

		function scanBlocks() {
			isScanning = true;

			// Remove any previous wrappers and inline table speak buttons
			contentArea.querySelectorAll('.tts-block-wrapper').forEach(w => {
				const child = w.firstElementChild;
				if (child) w.replaceWith(child);
			});
			contentArea.querySelectorAll('.tts-table-speak-btn').forEach(btn => btn.remove());
			contentArea.querySelectorAll('.tts-active-block').forEach(el => el.classList.remove('tts-active-block'));
			readBlocks = [];

			if (!speakModeActive) { isScanning = false; return; }

			const els = Array.from(contentArea.querySelectorAll(BLOCK_SELECTORS))
				.filter(el => {
					const parent = el.parentElement;
					if (!parent) return false;
					// Skip nested duplicates: li inside li, p inside li/blockquote/td/th
					if (el.tagName === 'LI' && el.parentElement.closest('li')) return false;
					if (el.tagName === 'P' && el.closest('li, blockquote, td, th')) return false;
					if (el.tagName === 'BLOCKQUOTE' && el.parentElement.closest('blockquote')) return false;
					return cleanTextOf(el).length > 0;
				});

			els.forEach((el, idx) => {
				const text = cleanTextOf(el);
				// Never wrap <tr> inside a <div> (that breaks HTML table structure)
				if (el.tagName === 'TR') {
					const lastCell = el.querySelector('td:last-child, th:last-child');
					if (lastCell) {
						const btn = document.createElement('button');
						btn.className = 'tts-speak-btn tts-table-speak-btn';
						btn.title = 'Read aloud from this row';
						btn.setAttribute('aria-label', 'Read aloud from this row');
						btn.innerHTML = '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.536 8.464a5 5 0 010 7.072M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"></path></svg>';
						btn.onclick = (e) => { e.stopPropagation(); startFromBlock(idx); };
						lastCell.appendChild(btn);
					}
					readBlocks.push({ el, wrapper: el, text });
					return;
				}

				// Wrap non-table block so we can position the speak button
				const wrapper = document.createElement('div');
				wrapper.className = 'tts-block-wrapper';
				el.parentNode.insertBefore(wrapper, el);
				wrapper.appendChild(el);

				const btn = document.createElement('button');
				btn.className = 'tts-speak-btn';
				btn.title = 'Read aloud from here';
				btn.setAttribute('aria-label', 'Read aloud from here');
				btn.innerHTML = '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.536 8.464a5 5 0 010 7.072M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"></path></svg>';
				btn.onclick = (e) => { e.stopPropagation(); startFromBlock(idx); };
				wrapper.appendChild(btn);

				readBlocks.push({ el, wrapper, text });
			});

			isScanning = false;
		}

		// ── Synthesis ─────────────────────────────────────────────
		async function synthesizeBlock(idx) {
			if (prefetchCache.has(idx)) return prefetchCache.get(idx);
			if (prefetchQueue.has(idx)) {
				while (prefetchQueue.has(idx)) await new Promise(r => setTimeout(r, 80));
				return prefetchCache.get(idx) || null;
			}
			prefetchQueue.add(idx);
			try {
				const pipe = await getPipeline();
				if (!pipe) return null;
				const engine = await getTtsEngine();
				const block = readBlocks[idx];
				if (!block || !block.text) return null;
				const voice = voiceSelect.value;
				const embedding = await engine.loadEmbedding(voice);
				const output = await engine.synthesize(pipe, block.text, embedding, 1.0, 10);
				if (!output || !output.audio || output.audio.length === 0) return null;
				const blob = engine.audioToWavBlob(output.audio, output.sampling_rate);
				prefetchCache.set(idx, blob);
				while (prefetchCache.size > MAX_PREFETCH_CACHE) {
					const oldestKey = prefetchCache.keys().next().value;
					prefetchCache.delete(oldestKey);
				}
				return blob;
			} catch (err) {
				console.error('[TTS] Synthesis error at block', idx, err);
				return null;
			} finally {
				prefetchQueue.delete(idx);
			}
		}

		// ── Playback ──────────────────────────────────────────────
		function setBarText(text, label) {
			barText.textContent = text || '—';
			if (label !== undefined) barLabel.textContent = label;
		}

		function updateProgress() {
			if (readBlocks.length === 0) { progressFill.style.width = '0%'; return; }
			const pct = ((currentBlockIdx + 1) / readBlocks.length) * 100;
			progressFill.style.width = pct + '%';
		}

		function setBlockActive(idx) {
			readBlocks.forEach((b, i) => {
				b.wrapper.classList.toggle('tts-active-block', i === idx);
			});
			if (readBlocks[idx]) {
				const el = readBlocks[idx].el;
				el.scrollIntoView({ behavior: 'smooth', block: 'center' });
			}
		}

		function setPPIcon(playing) {
			if (playing) {
				ppIcon.innerHTML = '<path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"></path>';
			} else {
				ppIcon.innerHTML = '<path d="M8 5v14l11-7z"></path>';
			}
		}

		async function playBlock(idx) {
			if (idx < 0 || idx >= readBlocks.length) {
				stopAll();
				return;
			}
			const myToken = ++playbackToken;
			currentBlockIdx = idx;
			setBlockActive(idx);
			updateProgress();
			setBarText(readBlocks[idx].text.slice(0, 100) + (readBlocks[idx].text.length > 100 ? '…' : ''), `Block ${idx + 1} of ${readBlocks.length}`);

			// Enable/disable nav buttons
			prevBtn.disabled = idx === 0;
			nextBtn.disabled = false;
			ppBtn.disabled = false;

			spinner.classList.add('active');
			isPlaying = true;
			setPPIcon(true);

			const blob = await synthesizeBlock(idx);
			if (myToken !== playbackToken || !isPlaying) return; // Superseded or stopped while synthesizing
			spinner.classList.remove('active');

			if (!blob) {
				// Attempt next block on empty/failed synthesis
				playBlock(idx + 1);
				return;
			}

			// Revoke previous object URLs to avoid memory leaks
			if (audioEl.src && audioEl.src.startsWith('blob:')) {
				URL.revokeObjectURL(audioEl.src);
			}
			const url = URL.createObjectURL(blob);
			audioEl.src = url;
			audioEl.playbackRate = parseFloat(speedSelect.value) || 1.0;
			try {
				await audioEl.play();
			} catch (err) {
				console.error('[TTS] Playback error at block', idx, err);
				if (myToken === playbackToken && isPlaying) playBlock(idx + 1);
				return;
			}

			// Prefetch next blocks in background
			for (let i = 1; i <= 3; i++) {
				if (idx + i < readBlocks.length) {
					synthesizeBlock(idx + i); // Fire and forget
				}
			}
		}

		audioEl.onended = () => {
			if (!isPlaying) return;
			playBlock(currentBlockIdx + 1);
		};

		// ── Controls ──────────────────────────────────────────────
		function stopAll() {
			playbackToken++;
			isPlaying = false;
			setPPIcon(false);
			audioEl.pause();
			if (audioEl.src && audioEl.src.startsWith('blob:')) {
				URL.revokeObjectURL(audioEl.src);
			}
			audioEl.src = '';
			spinner.classList.remove('active');
			ppBtn.disabled = readBlocks.length === 0;
			prevBtn.disabled = true;
			nextBtn.disabled = true;
			readBlocks.forEach(b => b.wrapper.classList.remove('tts-active-block'));
			progressFill.style.width = '0%';
			setBarText(readBlocks.length > 0 ? 'Finished — press Play to replay' : 'Select a paragraph to begin', 'TTS Reader');
			currentBlockIdx = -1;
		}

		function startFromBlock(idx) {
			playerBar.classList.add('visible');
			playBlock(idx);
		}

		ppBtn.onclick = () => {
			if (isPlaying) {
				isPlaying = false;
				audioEl.pause();
				setPPIcon(false);
			} else {
				if (currentBlockIdx === -1 && readBlocks.length > 0) {
					startFromBlock(0);
				} else {
					isPlaying = true;
					setPPIcon(true);
					if (audioEl.src && !audioEl.ended && audioEl.readyState >= 2) {
						audioEl.playbackRate = parseFloat(speedSelect.value) || 1.0;
						audioEl.play();
					} else {
						playBlock(currentBlockIdx >= 0 ? currentBlockIdx : 0);
					}
				}
			}
		};

		prevBtn.onclick = () => {
			if (currentBlockIdx > 0) {
				prefetchCache.clear();
				playBlock(currentBlockIdx - 1);
			}
		};

		nextBtn.onclick = () => {
			if (currentBlockIdx < readBlocks.length - 1) {
				prefetchCache.delete(currentBlockIdx); // Keep next block cache
				playBlock(currentBlockIdx + 1);
			} else {
				stopAll();
			}
		};

		closeBtn.onclick = () => {
			if (speakModeActive) {
				window.ttsToggleSpeakMode();
			} else {
				stopAll();
				playerBar.classList.remove('visible');
			}
		};

		// Invalidate cache when voice changes, update playback rate immediately on speed change
		voiceSelect.onchange = () => { prefetchCache.clear(); };
		speedSelect.onchange = () => {
			if (audioEl) {
				audioEl.playbackRate = parseFloat(speedSelect.value) || 1.0;
			}
		};

		// ── Speak Mode Toggle ─────────────────────────────────────
		window.ttsToggleSpeakMode = function () {
			speakModeActive = !speakModeActive;
			toggleDot.classList.toggle('visible', speakModeActive);

			if (!speakModeActive) {
				savedBlockIdx = currentBlockIdx;
				stopAll();
				playerBar.classList.remove('visible');
				// Remove wrappers and inline table speak buttons
				contentArea.querySelectorAll('.tts-block-wrapper').forEach(w => {
					const child = w.firstElementChild;
					if (child) w.replaceWith(child);
				});
				contentArea.querySelectorAll('.tts-table-speak-btn').forEach(btn => btn.remove());
				readBlocks = [];
			} else {
				// Only available in view mode
				if (window.isEditing) {
					// Force view mode
					document.getElementById('toggle-edit-btn').click();
				}
				// Delay slightly to let preview render
				setTimeout(() => {
					scanBlocks();
					detectDevice();
					playerBar.classList.add('visible');
					if (savedBlockIdx >= 0 && savedBlockIdx < readBlocks.length) {
						currentBlockIdx = savedBlockIdx;
						setBlockActive(currentBlockIdx);
						const txt = readBlocks[currentBlockIdx].text;
						setBarText(txt.slice(0, 100) + (txt.length > 100 ? '…' : ''), `Block ${currentBlockIdx + 1} of ${readBlocks.length}`);
						ppBtn.disabled = false;
						prevBtn.disabled = currentBlockIdx === 0;
						nextBtn.disabled = false;
					}
				}, 100);
			}
		};

		// Re-scan blocks whenever the preview content updates
		// Hook into content mutations in view mode
		const contentObserver = new MutationObserver(() => {
			if (isScanning) return;
			if (speakModeActive && !window.isEditing) {
				// Invalidate old entries and re-scan after a brief debounce
				clearTimeout(contentObserver._debounce);
				contentObserver._debounce = setTimeout(() => {
					const wasPlayingIdx = currentBlockIdx;
					scanBlocks();
					if (wasPlayingIdx >= 0) setBlockActive(Math.min(wasPlayingIdx, readBlocks.length - 1));
				}, 300);
			}
		});
		contentObserver.observe(contentArea, { childList: true, subtree: false });

		window.addEventListener('pagehide', () => {
			if (audioEl && audioEl.src && audioEl.src.startsWith('blob:')) {
				URL.revokeObjectURL(audioEl.src);
			}
			prefetchCache.clear();
		});
