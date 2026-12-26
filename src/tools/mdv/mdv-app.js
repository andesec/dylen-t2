		const { EditorView, basicSetup, markdown, oneDark } = window.CM_MD || {};
		const vscodeHost = typeof dylenEditorHost === 'undefined' ? null : dylenEditorHost;
		if (vscodeHost) document.body.classList.add('ide-editor');

		const openBtn = document.getElementById("open-btn");
		const pasteBtn = document.getElementById("paste-btn");
		const fileInput = document.getElementById("file-input");
		const fileListContainer = document.getElementById("file-list");
		const contentArea = document.getElementById("content");
		const editorContainer = document.getElementById("editor-container");
		const editorEl = document.getElementById("editor");
		const emptyState = document.getElementById("empty-state");
		const sidebar = document.getElementById("sidebar");
		const zoomLabel = document.getElementById("zoom-level");
		const editControls = document.getElementById("edit-controls");
		const toggleEditBtn = document.getElementById("toggle-edit-btn");
		const toggleText = document.getElementById("toggle-text");
		let loadedFiles = new Map();
		let currentZoom = 1.0;
		var isEditing = true;
		var currentFileName = "Untitled.md";
		var editor = null;
		const nestedEditors = new Set();
		function destroyNestedEditors() {
			nestedEditors.forEach((ed) => {
				try { ed.destroy(); } catch (e) { /* already destroyed */ }
			});
			nestedEditors.clear();
		}
		let lineWrap = true;
		let currentFileHandle = null;
		let _isEditingWidgetCode = false;

		function updateMarkdownCodeBlock(blockIndex, newCode) {
			if (!editor) return;
			const text = editor.state.doc.toString();
			let currentIndex = 0;
			// Match only ```html fences (matching the preview runnable button selector)
			const regex = /(^|\n)([`~]{3,})(html)\s*\n([\s\S]*?)\n\2(?=\n|$)/g;
			let match;
			let found = false;

			while ((match = regex.exec(text)) !== null) {
				if (currentIndex === blockIndex) {
					const matchStart = match.index;
					const matchEnd = regex.lastIndex;
					// Reconstruct code block with the same delimiter and type (default empty for bare fences)
					const newBlock = match[1] + match[2] + (match[3] || "") + "\n" + newCode + "\n" + match[2];
					const replacedText = text.substring(0, matchStart) + newBlock + text.substring(matchEnd);
					
					_isEditingWidgetCode = true;
					const transaction = editor.state.update({
						changes: { from: 0, to: text.length, insert: replacedText }
					});
					editor.dispatch(transaction);
					_isEditingWidgetCode = false;
					found = true;
					break;
				}
				currentIndex++;
			}
		}

		function updateMarkdownFenceBlock(blockIndex, newCode) {
			if (!editor) return;
			const text = editor.state.doc.toString();
			let currentIndex = 0;
			// Match code fences: ```markdown, ```md, or bare ``` fences with no
			// language info-string at all (case-insensitive).
			const regex = /(^|\n)([`~]{3,})(markdown|md)?[ \t]*\n([\s\S]*?)\n\2(?=\n|$)/gi;
			let match;

			while ((match = regex.exec(text)) !== null) {
				if (currentIndex === blockIndex) {
					const matchStart = match.index;
					const matchEnd = regex.lastIndex;
					// Reconstruct code block with the same delimiter and type (default empty for bare fences)
					const newBlock = match[1] + match[2] + (match[3] || "") + "\n" + newCode + "\n" + match[2];
					const replacedText = text.substring(0, matchStart) + newBlock + text.substring(matchEnd);

					_isEditingWidgetCode = true;
					const transaction = editor.state.update({
						changes: { from: 0, to: text.length, insert: replacedText }
					});
					editor.dispatch(transaction);
					_isEditingWidgetCode = false;
					break;
				}
				currentIndex++;
			}
		}

		function convertToRunnable(container, preEl, blockIndex) {
			const codeEl = preEl.querySelector('code');
			const initialCode = codeEl ? codeEl.textContent : "";

			// Remove the floating button
			const runBtn = container.querySelector('.btn-run-code');
			if (runBtn) runBtn.remove();

			// Create the Tab header and panels viewport
			const header = document.createElement('div');
			header.className = 'runnable-header';
			header.innerHTML = `
				<div class="runnable-tabs">
					<button class="runnable-tab active" data-tab="0">Source</button>
					<button class="runnable-tab" data-tab="1">Editor</button>
					<button class="runnable-tab" data-tab="2">Preview</button>
				</div>
				<button class="runnable-close-btn" title="Revert to static code">
					<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path>
					</svg>
				</button>
			`;

			const viewport = document.createElement('div');
			viewport.className = 'runnable-panels-viewport';
			viewport.innerHTML = `
				<div class="runnable-panels-wrapper">
					<div class="runnable-panel panel-source"></div>
					<div class="runnable-panel panel-editor">
						<div class="runnable-editor-el"></div>
					</div>
					<div class="runnable-panel panel-iframe">
						<iframe class="runnable-iframe-el" sandbox="allow-scripts"></iframe>
					</div>
				</div>
			`;

			container.appendChild(header);
			container.appendChild(viewport);

			const panelsWrapper = viewport.querySelector('.runnable-panels-wrapper');
			const panelSource = viewport.querySelector('.panel-source');
			const panelEditorEl = viewport.querySelector('.runnable-editor-el');
			const iframeEl = viewport.querySelector('.runnable-iframe-el');

			// Move the original preEl into panelSource
			panelSource.appendChild(preEl);

			// Initialize iframe content
			iframeEl.srcdoc = initialCode;

			// Set up tabs switching
			const tabs = header.querySelectorAll('.runnable-tab');
			tabs.forEach(tab => {
				tab.onclick = () => {
					tabs.forEach(t => t.classList.remove('active'));
					tab.classList.add('active');
					const tabIdx = parseInt(tab.getAttribute('data-tab'), 10);
					panelsWrapper.style.transform = `translateX(-${(tabIdx * 100) / 3}%)`;
				};
			});

			let innerEditor = null;

			// Set up close button to revert
			const closeBtn = header.querySelector('.runnable-close-btn');
			closeBtn.onclick = () => {
				// Revert container back to simple preEl
				container.innerHTML = "";
				container.appendChild(preEl);

				// Re-add floating run button
				const newRunBtn = document.createElement('button');
				newRunBtn.className = 'btn-run-code';
				newRunBtn.innerHTML = `
					<svg class="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
						<path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clip-rule="evenodd"></path>
					</svg>
					<span>Run</span>
				`;
				container.appendChild(newRunBtn);
				newRunBtn.onclick = () => {
					convertToRunnable(container, preEl, blockIndex);
				};

				// Destroy CodeMirror instance if exists
				if (innerEditor) {
					nestedEditors.delete(innerEditor);
					innerEditor.destroy();
				}
			};

			// Initialize CodeMirror inside Panel 2 (Editor)
			const isDark = isDarkMode();
			innerEditor = new EditorView({
				doc: initialCode,
				extensions: [
					basicSetup,
					markdown(),
					isDark ? oneDark : [],
					EditorView.theme({
						"&": { height: "100%", fontSize: "var(--editor-font-size)", backgroundColor: "var(--bg-content, var(--bg-root))", color: "var(--text-primary)" },
						".cm-scroller": { overflow: "auto", fontFamily: "var(--font-mono)" },
						".cm-content": { fontWeight: "400 !important", fontFamily: "var(--font-mono) !important" },
						".cm-line": { fontWeight: "400 !important" },
						".cm-gutters": { backgroundColor: "var(--bg-content, var(--bg-root))", borderRightColor: "var(--border-subtle)", color: "var(--text-tertiary)" }
					}),
					EditorView.lineWrapping,
					EditorView.updateListener.of((update) => {
						if (update.docChanged) {
							const newCode = update.state.doc.toString();

							// 1. Update running iframe
							iframeEl.srcdoc = newCode;

							// 2. Update Tab 1 code and re-prism highlight
							if (codeEl) {
								codeEl.textContent = newCode;
								Prism.highlightElement(codeEl);
							}

							// 3. Update main editor document
							updateMarkdownCodeBlock(blockIndex, newCode);
						}
					})
				],
				parent: panelEditorEl
			});
			nestedEditors.add(innerEditor);
		}

		function buildMdFenceToolbar(container, preEl, codeEl, blockIndex) {
			const toolbar = document.createElement('div');
			toolbar.className = 'md-fence-toolbar';
			toolbar.innerHTML = `
				<button class="btn-run-code" data-action="preview" title="Render as Markdown">
					<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"></path>
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"></path>
					</svg>
					<span>Preview</span>
				</button>
				<button class="btn-run-code" data-action="editor" title="Edit Markdown">
					<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"></path>
					</svg>
					<span>Editor</span>
				</button>
				<button class="btn-run-code" data-action="copy" title="Copy Markdown">
					<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"></path>
					</svg>
					<span>Copy</span>
				</button>
			`;
			container.appendChild(toolbar);

			toolbar.querySelector('[data-action="copy"]').onclick = () => {
				const text = codeEl.textContent;
				if (navigator.clipboard && window.isSecureContext) {
					navigator.clipboard.writeText(text).then(() => {
						if (window.MdvComments && typeof MdvComments.toast === "function") MdvComments.toast('Markdown copied');
					}).catch(() => { fallbackCopy(text); if (window.MdvComments && typeof MdvComments.toast === "function") MdvComments.toast('Markdown copied'); });
				} else {
					fallbackCopy(text);
					if (window.MdvComments && typeof MdvComments.toast === "function") MdvComments.toast('Markdown copied');
				}
			};
			toolbar.querySelector('[data-action="preview"]').onclick = () => {
				convertMarkdownToRunnable(container, preEl, blockIndex, 'preview');
			};
			toolbar.querySelector('[data-action="editor"]').onclick = () => {
				convertMarkdownToRunnable(container, preEl, blockIndex, 'editor');
			};

			return toolbar;
		}

		function convertMarkdownToRunnable(container, preEl, blockIndex, initialPanel) {
			const codeEl = preEl.querySelector('code');
			const initialCode = codeEl ? codeEl.textContent : "";

			// Remove the collapsed toolbar
			const toolbar = container.querySelector('.md-fence-toolbar');
			if (toolbar) toolbar.remove();

			// Create the tab header and panels viewport
			const header = document.createElement('div');
			header.className = 'runnable-header';
			header.innerHTML = `
				<div class="runnable-tabs">
					<button class="runnable-tab" data-tab="0">Editor</button>
					<button class="runnable-tab" data-tab="1">Preview</button>
					<button class="runnable-tab" data-tab="2">View</button>
				</div>
				<button class="btn-run-code" data-action="copy" title="Copy Markdown">
					<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"></path>
					</svg>
				</button>
				<button class="runnable-close-btn" title="Revert to static code">
					<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path>
					</svg>
				</button>
			`;

			const viewport = document.createElement('div');
			viewport.className = 'runnable-panels-viewport';
			viewport.innerHTML = `
				<div class="runnable-panels-wrapper" style="width: 300%;">
					<div class="runnable-panel panel-editor" style="width: 33.3333%;">
						<div class="runnable-editor-el"></div>
					</div>
					<div class="runnable-panel panel-preview" style="width: 33.3333%;">
						<div class="markdown-preview-content prose dark:prose-invert"></div>
					</div>
					<div class="runnable-panel panel-source" style="width: 33.3333%; overflow: auto;">
					</div>
				</div>
			`;

			if (preEl.parentNode) preEl.parentNode.removeChild(preEl);
			container.innerHTML = "";
			container.appendChild(header);
			container.appendChild(viewport);

			const panelsWrapper = viewport.querySelector('.runnable-panels-wrapper');
			const panelSource = viewport.querySelector('.panel-source');
			const panelEditorEl = viewport.querySelector('.runnable-editor-el');
			const previewContentEl = viewport.querySelector('.markdown-preview-content');

			// Move the original preEl into panelSource
			panelSource.appendChild(preEl);

			// Initial render of the preview panel
			renderMarkdown(previewContentEl, initialCode);

			// Copy button (always available once expanded too)
			header.querySelector('[data-action="copy"]').onclick = () => {
				const text = innerEditor ? innerEditor.state.doc.toString() : codeEl.textContent;
				if (navigator.clipboard && window.isSecureContext) {
					navigator.clipboard.writeText(text).then(() => {
						if (window.MdvComments && typeof MdvComments.toast === "function") MdvComments.toast('Markdown copied');
					}).catch(() => { fallbackCopy(text); if (window.MdvComments && typeof MdvComments.toast === "function") MdvComments.toast('Markdown copied'); });
				} else {
					fallbackCopy(text);
					if (window.MdvComments && typeof MdvComments.toast === "function") MdvComments.toast('Markdown copied');
				}
			};

			let innerEditor = null;
			let editorInitialised = false;

			// Set up tab switching
			const tabs = header.querySelectorAll('.runnable-tab');
			const activateTab = (tabIdx) => {
				tabs.forEach(t => t.classList.remove('active'));
				tabs[tabIdx].classList.add('active');
				panelsWrapper.style.transform = `translateX(-${(tabIdx * 100) / 3}%)`;

				if (tabIdx === 0 && !editorInitialised) {
					editorInitialised = true;
					const isDark = isDarkMode();
					innerEditor = new EditorView({
						doc: codeEl.textContent,
						extensions: [
							basicSetup,
							markdown(),
							isDark ? oneDark : [],
							EditorView.theme({
								"&": { height: "100%", fontSize: "var(--editor-font-size)", backgroundColor: "var(--bg-content, var(--bg-root))", color: "var(--text-primary)" },
								".cm-scroller": { overflow: "auto", fontFamily: "var(--font-mono)" },
								".cm-content": { fontWeight: "400 !important", fontFamily: "var(--font-mono) !important" },
								".cm-line": { fontWeight: "400 !important" },
								".cm-gutters": { backgroundColor: "var(--bg-content, var(--bg-root))", borderRightColor: "var(--border-subtle)", color: "var(--text-tertiary)" }
							}),
							EditorView.lineWrapping,
							EditorView.updateListener.of((update) => {
								if (update.docChanged) {
									const newCode = update.state.doc.toString();
									// 1. Update the preview pane
							renderMarkdown(previewContentEl, newCode);
									// 2. Update the underlying source code and re-highlight
									if (codeEl) {
										codeEl.textContent = newCode;
										if (Array.from(codeEl.classList).some(c => c.startsWith('language-'))) {
											Prism.highlightElement(codeEl);
										}
									}
									// 3. Update main editor document
									updateMarkdownFenceBlock(blockIndex, newCode);
								}
							})
						],
						parent: panelEditorEl
					});
					nestedEditors.add(innerEditor);
				}

				if (tabIdx === 1) {
					const currentCode = innerEditor ? innerEditor.state.doc.toString() : codeEl.textContent;
					renderMarkdown(previewContentEl, currentCode);
				}
			};

			tabs.forEach(tab => {
				tab.onclick = () => activateTab(parseInt(tab.getAttribute('data-tab'), 10));
			});

			const initialIdx = initialPanel === 'editor' ? 0 : (initialPanel === 'preview' ? 1 : 2);
			activateTab(initialIdx);

			// Close button reverts to the collapsed toolbar state
			const closeBtn = header.querySelector('.runnable-close-btn');
			closeBtn.onclick = () => {
				if (preEl.parentNode) preEl.parentNode.removeChild(preEl);
				container.innerHTML = "";
				container.appendChild(preEl);
				buildMdFenceToolbar(container, preEl, codeEl, blockIndex);

				if (innerEditor) {
					nestedEditors.delete(innerEditor);
					innerEditor.destroy();
				}
			};
		}

		// ── Two-way sync state ─────────────────────────────────────────────
		let syncVersion = 0;           // Monotonically increasing counter
		let syncTargetOrigin = '*';     // Target origin for outbound messages
		let syncPendingChange = null;   // Pending contentChange payload
		let syncDebounceTimer = null;   // Debounce timer for contentChange
		let _syncLoadingContent = false; // True while loadContent is in flight
		let _streaming = false; // True while an appendContent stream is in progress
		const SYNC_DEBOUNCE_MS = 300;   // Debounce interval for contentChange

		// Helper: post message to parent with proper origin handling.
		// CRITICAL: always send to event.origin (the parent's origin from the
		// inbound loadContent), NOT to syncTargetOrigin. The targetOrigin
		// option in loadContent is meant as a security constraint ("only
		// accept loadContent from this origin"), not as the outbound target.
		// Using it as the outbound target causes the browser to silently
		// drop messages whenever the host sets it to the iframe's own
		// origin (a common mistake — the host should set it to its own
		// origin, or omit it entirely).
		function syncPostMessage(payload) {
			try {
				window.parent?.postMessage(payload, syncTargetOrigin);
			} catch (e) {
				console.error('[mdv] syncPostMessage failed:', e);
			}
		}

		// Flush any pending contentChange immediately (used on unload)
		function syncFlushImmediate() {
			if (syncDebounceTimer) {
				clearTimeout(syncDebounceTimer);
				syncDebounceTimer = null;
			}
			if (syncPendingChange) {
				syncVersion++;
				const p = syncPendingChange;
				syncPendingChange = null;
				syncPostMessage({
					type: 'contentChange',
					text: p.text,
					filename: p.filename,
					format: 'markdown',
					version: syncVersion,
					selection: p.selection
				});
			}
		}

		// Schedule a debounced contentChange post
		function syncScheduleChange(text, selection) {
			syncPendingChange = {
				text: text,
				filename: currentFileName || 'Untitled.md',
				selection: selection
			};
			clearTimeout(syncDebounceTimer);
			syncDebounceTimer = setTimeout(() => {
				if (!syncPendingChange) return;
				syncVersion++;
				const p = syncPendingChange;
				syncPendingChange = null;
				syncDebounceTimer = null;
				syncPostMessage({
					type: 'contentChange',
					text: p.text,
					filename: p.filename,
					format: 'markdown',
					version: syncVersion,
					selection: p.selection
				});
			}, SYNC_DEBOUNCE_MS);
		}

		// Beforeunload / pagehide: flush any pending sync & storage writes
		window.addEventListener('beforeunload', () => {
			clearTimeout(previewUpdateTimer);
			clearTimeout(chromeUpdateTimer);
			syncFlushImmediate();
			flushMdvPendingSave();
		});
		window.addEventListener('pagehide', () => {
			clearTimeout(previewUpdateTimer);
			clearTimeout(chromeUpdateTimer);
			flushMdvPendingSave();
		});

		const isFileSystemApiSupported = (() => {
			try {
				return "showDirectoryPicker" in window && window.top.location.origin === window.location.origin;
			} catch {
				return false;
			}
		})();
		const MDV_STORAGE_KEY = window.name && window.name.startsWith('tab_')
			? `mdv_state_${window.name}`
			: 'mdv_state_default';
		let pendingInitialComments = null;
		let previewDirty = true;
		let previewUpdateTimer = null;
		let chromeUpdateTimer = null;
		let mdvSavePending = false;
		let mermaidRenderGen = 0;

		function getCurrentComments() {
			if (window.MdvComments && typeof MdvComments.getComments === "function") {
				return MdvComments.getComments() || [];
			}
			return Array.isArray(pendingInitialComments) ? pendingInitialComments : [];
		}

		function saveMdvState() {
			if (!editor || vscodeHost) return;
			mdvSavePending = false;

			const state = {
				markdown: editor.state.doc.toString(),
				comments: getCurrentComments()
			};

			try {
				localStorage.setItem(MDV_STORAGE_KEY, JSON.stringify(state));
			} catch (e) {
				console.error('[mdv] Failed to persist state:', e);
			}
		}

		function flushMdvPendingSave() {
			if (!mdvSavePending) return;
			saveMdvState();
		}

		function scheduleMdvChromeUpdate(options = {}) {
			if (options.save) mdvSavePending = true;
			clearTimeout(chromeUpdateTimer);
			chromeUpdateTimer = setTimeout(() => {
				chromeUpdateTimer = null;
				flushMdvPendingSave();
				updateTabTitle();
				updateFooterInfo();
			}, 250);
		}

		function schedulePreviewUpdate() {
			clearTimeout(previewUpdateTimer);
			previewUpdateTimer = setTimeout(() => {
				previewUpdateTimer = null;
				if (!isEditing) updatePreview();
			}, 200);
		}

		function loadMdvState() {
			if (vscodeHost) return '';
			let raw = null;
			try {
				raw = localStorage.getItem(MDV_STORAGE_KEY);
			} catch (e) {
				console.error('[mdv] Failed to read state:', e);
				return '';
			}
			if (!raw) return "";

			try {
				const state = JSON.parse(raw);
				if (state && typeof state === "object") {
					const loadedComments = Array.isArray(state.comments) ? state.comments : [];
					if (window.MdvComments && typeof MdvComments.setComments === "function") {
						MdvComments.setComments(loadedComments);
						pendingInitialComments = null;
					} else {
						// mdv-comments.js loads after mdv-app.js; defer applying until init completes.
						pendingInitialComments = loadedComments;
					}
					return typeof state.markdown === "string" ? state.markdown : "";
				}
			} catch (e) {
				return raw;
			}

			return "";
		}

		function applyPendingInitialComments() {
			if (!pendingInitialComments || !window.MdvComments || typeof MdvComments.setComments !== "function") return;
			const commentsToApply = pendingInitialComments;
			pendingInitialComments = null;
			MdvComments.setComments(commentsToApply);
			if (commentsToApply.length > 0 && typeof MdvComments.applyHighlights === "function") {
				MdvComments.applyHighlights();
			}
		}

		function updateTabTitle() {
			const text = editor ? editor.state.doc.toString() : "";
			let title = currentFileName || "Untitled.md";

			const trimmed = text.trimStart();
			if (trimmed.startsWith('# ')) {
				const lineEnd = trimmed.indexOf('\n');
				const firstLine = lineEnd === -1 ? trimmed : trimmed.substring(0, lineEnd);
				const heading = firstLine.substring(2).trim();
				if (heading) {
					title = heading.length > 30 ? heading.substring(0, 30) + '...' : heading;
				}
			}

			document.title = title;
			if (window.parent && window.parent !== window) {
				syncPostMessage({ type: 'titleChange', title: title, version: syncVersion });
			}
		}
		window.updateTabTitle = updateTabTitle;

		function buildEditorThemeExtensions(isDark) {
			return [
				isDark ? oneDark : [],
				EditorView.theme({
					"&": { height: "100%", fontSize: "var(--editor-font-size)", fontFamily: "var(--font-mono)", backgroundColor: "var(--bg-content, var(--bg-root))", color: "var(--text-primary)" },
					".cm-scroller": { overflow: "auto", fontFamily: "var(--font-mono)" },
					".cm-content": { fontWeight: "400 !important", fontFamily: "var(--font-mono) !important" },
					".cm-line": { fontWeight: "400 !important", fontFamily: "var(--font-mono) !important" },
					".cm-gutters": { backgroundColor: "var(--bg-content, var(--bg-root))", borderRightColor: "var(--border-subtle)", color: "var(--text-tertiary)" },
					".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--accent)", borderLeftWidth: "2px" },
					"&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground": {
						backgroundColor: isDark ? "rgb(79, 70, 229) !important" : "rgb(199, 210, 254) !important"
					},
					".cm-content ::selection": {
						backgroundColor: isDark ? "rgb(79, 70, 229) !important" : "rgb(199, 210, 254) !important",
						color: isDark ? "rgb(255, 255, 255) !important" : "rgb(15, 23, 42) !important"
					}
				}, { dark: isDark })
			];
		}

		let _editorResizeObserver = null;
		function setupEditorResizeObserver() {
			if (_editorResizeObserver) return;
			if (typeof ResizeObserver === "function") {
				_editorResizeObserver = new ResizeObserver(() => {
					if (editor && isEditing && editorContainer && !editorContainer.classList.contains("hidden")) {
						editor.requestMeasure();
					}
				});
				if (editorEl) _editorResizeObserver.observe(editorEl);
				if (editorContainer) _editorResizeObserver.observe(editorContainer);
			}
		}

		if (document.fonts && typeof document.fonts.ready?.then === "function") {
			document.fonts.ready.then(() => {
				if (editor && isEditing) {
					editor.requestMeasure();
				}
			});
		}

		window.addEventListener("focus", () => {
			if (editor && isEditing) {
				editor.requestMeasure();
			}
		});

		// Initialize CodeMirror
		function initEditor(initialValue, preserveSelection = false) {
			let currentDoc;
			let currentSel = null;
			if (initialValue !== undefined && initialValue !== null) {
				currentDoc = initialValue;
			} else if (editor) {
				currentDoc = editor.state.doc.toString();
			} else {
				currentDoc = "";
			}

			if (editor) {
				if (preserveSelection) {
					currentSel = editor.state.selection;
				}
				editor.destroy();
			}

			const isDark = isDarkMode();
			const extensions = [
				basicSetup,
				markdown(),
				...buildEditorThemeExtensions(isDark),
				EditorView.domEventHandlers({
					keydown(event, view) {
						if (event.key === 'Tab') {
							event.preventDefault();
							const { state } = view;
							const { from, to } = state.selection.main;
							const fromLine = state.doc.lineAt(from);
							const toLine = state.doc.lineAt(to);
							
							if (event.shiftKey) {
								// Shift+Tab: Dedent
								const changes = [];
								for (let i = fromLine.number; i <= toLine.number; i++) {
									const line = state.doc.line(i);
									if (line.text.startsWith('\t')) {
										changes.push({ from: line.from, to: line.from + 1 });
									} else {
										const m = line.text.match(/^ {1,4}/);
										if (m) changes.push({ from: line.from, to: line.from + m[0].length });
									}
								}
								if (changes.length) view.dispatch({ changes, userEvent: 'delete.dedent' });
							} else {
								// Tab: Indent
								if (fromLine.number !== toLine.number || !state.selection.main.empty) {
									const changes = [];
									for (let i = fromLine.number; i <= toLine.number; i++) {
										const line = state.doc.line(i);
										changes.push({ from: line.from, insert: '\t' });
									}
									view.dispatch({ changes, userEvent: 'input.indent' });
								} else {
									view.dispatch(state.update(state.replaceSelection('\t'), { scrollIntoView: true, userEvent: 'input' }));
								}
							}
							return true;
						}
					},
					paste(event, view) {
						const text = (event.clipboardData || window.clipboardData).getData('text');
						if (text) {
							let cleaned = text;
							if (window.MdvComments) {
								const parsed = MdvComments.parseFromMarkdown(cleaned);
								cleaned = parsed.markdown;
								if (parsed.comments && parsed.comments.length > 0) {
									MdvComments.setComments(parsed.comments);
									saveMdvState();
								}
							}
							cleaned = cleanMarkdownQuotesAndBackticks(cleaned);

							event.preventDefault();
							const transaction = view.state.update({
								changes: view.state.selection.ranges.map(range => ({
									from: range.from,
									to: range.to,
									insert: cleaned
								})),
								selection: { anchor: view.state.selection.main.from + cleaned.length }
							});
							view.dispatch(transaction);
							return true;
						}
					}
				}),
				EditorView.updateListener.of((update) => {
					if (update.docChanged) {
						// Skip changes that originated from our own loadContent
						// (initEditor called while _syncLoadingContent is true)
						if (_syncLoadingContent) return;
						// Schedule a contentChange (debounced)
						const text = update.state.doc.toString();
						const sel = update.state.selection.main;
						const selection = { from: sel.from, to: sel.to };
						if (vscodeHost) {
							vscodeHost.send('edit', { before: update.startState.doc.toString(), text });
						} else {
							syncScheduleChange(text, selection);
						}
						scheduleMdvChromeUpdate({ save: true });
						if (_isEditingWidgetCode) return;
						previewDirty = true;
						if (!isEditing) {
							schedulePreviewUpdate();
						}
					}
				})
			];

			if (lineWrap) {
				extensions.push(EditorView.lineWrapping);
			}

			editor = new EditorView({
				doc: currentDoc,
				extensions: extensions,
				parent: editorEl
			});

			if (currentSel) {
				try {
					editor.dispatch({ selection: currentSel });
				} catch (e) {}
			}

			setupEditorResizeObserver();
			previewDirty = true;
			if (isEditing && editorContainer && !editorContainer.classList.contains("hidden")) {
				requestAnimationFrame(() => {
					if (editor) editor.requestMeasure();
				});
			}
		}

		function setHeadingFolded(heading, folded) {
			heading.classList.toggle('heading-folded', folded);
			const level = parseInt(heading.tagName.substring(1), 10);
			let el = heading.nextElementSibling;
			while (el) {
				if (/^H[1-6]$/.test(el.tagName) && parseInt(el.tagName.substring(1), 10) <= level) break;
				el.style.display = folded ? 'none' : '';
				el = el.nextElementSibling;
			}
		}
		window.setHeadingFolded = setHeadingFolded;

		function navigateToSectionHeading(targetHeading) {
			if (!targetHeading) return;

			// Unfold any folded ancestor headings
			let el = targetHeading.previousElementSibling;
			const targetLevel = parseInt(targetHeading.tagName.substring(1), 10) || 6;
			while (el) {
				if (/^H[1-6]$/.test(el.tagName)) {
					const l = parseInt(el.tagName.substring(1), 10);
					if (l < targetLevel && el.classList.contains('heading-folded')) {
						setHeadingFolded(el, false);
					}
				}
				el = el.previousElementSibling;
			}
			if (targetHeading.classList.contains('heading-folded')) {
				setHeadingFolded(targetHeading, false);
			}

			targetHeading.scrollIntoView({ behavior: 'smooth', block: 'start' });

			targetHeading.classList.remove('section-target-highlight');
			void targetHeading.offsetWidth;
			targetHeading.classList.add('section-target-highlight');
			setTimeout(() => {
				targetHeading.classList.remove('section-target-highlight');
			}, 2000);
		}
		window.navigateToSectionHeading = navigateToSectionHeading;

		function enhanceContent() {
		window.enhanceContent = enhanceContent;
			// ── GFM Alerts: transform > [!NOTE] blockquotes ──
			contentArea.querySelectorAll('blockquote').forEach(bq => {
				const firstP = bq.querySelector('p');
				if (!firstP) return;
				const match = firstP.textContent.match(/^\[!([A-Z]+)\]/);
				if (!match) return;
				const types = { NOTE: 'note', TIP: 'tip', IMPORTANT: 'important', WARNING: 'warning', CAUTION: 'caution' };
				const type = types[match[1]];
				if (!type) return;
				firstP.innerHTML = firstP.innerHTML.replace(/^\[!([A-Z]+)\]\s*/, '');
				const wrapper = document.createElement('div');
				wrapper.className = 'markdown-alert markdown-alert-' + type;
				// Build title row
				const icons = {
					note: '<path d="M0 8a8 8 0 1 1 16 0A8 8 0 0 1 0 8Zm8-6.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM6.5 7.75h.5A.75.75 0 0 1 7.75 8v3a.75.75 0 0 1-.75.75h-.5a.75.75 0 0 1 0-1.5h.25V8.5h-.25a.75.75 0 0 1 0-1.5ZM8 6a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z"/>',
					tip: '<path d="M8 1.5c-2.363 0-4 1.69-4 3.75 0 .984.424 1.625.984 2.304l.214.253c.223.264.47.556.673.848.284.411.537.896.621 1.491a.75.75 0 0 1-1.484.212c-.04-.282-.163-.547-.37-.847a8.456 8.456 0 0 0-.542-.68c-.084-.1-.173-.205-.268-.32C3.201 7.75 2.5 6.766 2.5 5.25 2.5 2.31 4.863 0 8 0s5.5 2.31 5.5 5.25c0 1.516-.701 2.5-1.328 3.259-.095.115-.184.22-.268.319-.207.245-.383.453-.542.68-.208.3-.33.565-.37.848a.75.75 0 0 1-1.485-.212c.085-.595.337-1.08.621-1.491.203-.292.45-.584.673-.848l.214-.253C11.576 7.375 12 6.734 12 5.75 12 3.19 10.363 1.5 8 1.5ZM6.823 11.585a.75.75 0 0 0-.497 1.038l.397.91a.75.75 0 0 0 1.364-.622l-.397-.91a.75.75 0 0 0-.867-.416ZM7.5 14.25V15a.75.75 0 0 0 1.5 0v-.75a.75.75 0 0 0-1.5 0Z"/>',
					important: '<path d="M0 1.75C0 .784.784 0 1.75 0h12.5C15.216 0 16 .784 16 1.75v9.5A1.75 1.75 0 0 1 14.25 13H8.06l-2.574 2.573A1.458 1.458 0 0 1 3 14.543V13H1.75A1.75 1.75 0 0 1 0 11.25Zm8 4.5a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm.75 2.5a.75.75 0 0 0-1.5 0v2.5a.75.75 0 0 0 1.5 0Z"/>',
					warning: '<path d="M6.457 1.047c.659-1.234 2.427-1.234 3.086 0l6.082 11.378A1.75 1.75 0 0 1 14.082 15H1.918a1.75 1.75 0 0 1-1.543-2.575Zm1.763.707a.25.25 0 0 0-.44 0L1.698 13.132a.25.25 0 0 0 .22.368h12.164a.25.25 0 0 0 .22-.368Zm.53 3.996v2.5a.75.75 0 0 1-1.5 0v-2.5a.75.75 0 0 1 1.5 0ZM9 11a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z"/>',
					caution: '<path d="M4.47.22A.749.749 0 0 1 5 0h6c.199 0 .389.079.53.22l4.25 4.25c.141.14.22.331.22.53v6a.749.749 0 0 1-.22.53l-4.25 4.25A.749.749 0 0 1 11 16H5a.749.749 0 0 1-.53-.22L.22 11.53A.749.749 0 0 1 0 11V5c0-.199.079-.389.22-.53Zm.84 1.28L1.5 5.31v5.38l3.81 3.81h5.38l3.81-3.81V5.31L10.69 1.5ZM8 4a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 8 4Zm0 8a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z"/>'
				};
				const title = match[1].charAt(0) + match[1].slice(1).toLowerCase();
				wrapper.innerHTML = '<p class="markdown-alert-title"><svg viewBox="0 0 16 16" xmlns="http://www.w3.org/2000/svg">' + (icons[type] || icons.note) + '</svg>' + title + '</p>';
				// Move all children from blockquote into wrapper
				while (bq.firstChild) wrapper.appendChild(bq.firstChild);
				bq.replaceWith(wrapper);
			});

			// ── Heading Anchor Links + Folding + Section Map ──
			const sectionHeadingMap = new Map();
			contentArea.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach(h => {
				const isNew = !h.querySelector('.anchor');
				const rawText = h.dataset.cleanHeadingText || h.textContent.trim();
				if (isNew) {
					h.dataset.cleanHeadingText = rawText;
				}

				// Extract section number if present
				// Matches: "1. Motivation" -> "1", "3.1 iframe..." -> "3.1", "4.3.1..." -> "4.3.1", "Section 4: ..." -> "4", "§4..." -> "4"
				const secMatch = rawText.match(/^(?:§\s*|Section\s+|Sec\.\s+)?(\d+(?:\.\d+)*[a-zA-Z]?)(?:\.|\b)/i);
				if (secMatch) {
					const secNumber = secMatch[1].replace(/\.+$/, '');
					h.dataset.sectionNumber = secNumber;
					if (!sectionHeadingMap.has(secNumber)) {
						sectionHeadingMap.set(secNumber, h);
					}
				}

				if (isNew) {
					let id = rawText.toLowerCase().replace(/\s+/g, '-').replace(/[^\w-]/g, '');
					if (isReservedDocumentId(id, contentArea)) {
						id = 'mdv-h-' + id;
					}
					h.id = id;
					const a = document.createElement('a');
					a.className = 'anchor';
					a.href = '#' + id;
					a.setAttribute('aria-hidden', 'true');
					a.innerHTML = '<svg viewBox="0 0 16 16" xmlns="http://www.w3.org/2000/svg"><path d="M7.775 3.275a.75.75 0 0 1 1.06 0l1.25-1.25a2 2 0 1 1 2.83 2.83l-2.5 2.5a2 2 0 0 1-2.83 0 .75.75 0 0 0-1.06 1.06 3.5 3.5 0 0 0 4.95 0l2.5-2.5a3.5 3.5 0 0 0-4.95-4.95l-1.25 1.25a.75.75 0 0 0 0 1.06Z"/></svg>';
					h.insertBefore(a, h.firstChild);

					const foldBtn = document.createElement('button');
					foldBtn.className = 'heading-fold-toggle';
					foldBtn.setAttribute('aria-label', 'Toggle section');
					foldBtn.innerHTML = '<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>';
					foldBtn.onclick = (e) => {
						e.preventDefault();
						e.stopPropagation();
						setHeadingFolded(h, !h.classList.contains('heading-folded'));
					};
					h.insertBefore(foldBtn, h.firstChild);
				}

				// Also index explicit id on heading (e.g. section-4, sec-4)
				if (h.id) {
					const idMatch = h.id.match(/^(?:section|sec)-?(\d+(?:\.\d+)*[a-zA-Z]?)$/i);
					if (idMatch && !sectionHeadingMap.has(idMatch[1])) {
						sectionHeadingMap.set(idMatch[1], h);
					}
				}
			});

			// ── Smart Section Cross-References: linkify (§N), (§N.M), §N to matching headings ──
			if (sectionHeadingMap.size > 0) {
				const walker = document.createTreeWalker(
					contentArea,
					NodeFilter.SHOW_TEXT,
					{
						acceptNode(node) {
							if (!node.nodeValue || !node.nodeValue.includes('§')) {
								return NodeFilter.FILTER_REJECT;
							}
							let p = node.parentElement;
							while (p && p !== contentArea) {
								const tag = p.tagName;
								if (tag === 'A' || tag === 'PRE' || tag === 'CODE' || tag === 'BUTTON' ||
									tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'MATH' ||
									p.classList.contains('katex') ||
									p.classList.contains('runnable-code-container') ||
									p.classList.contains('anchor') ||
									p.classList.contains('heading-fold-toggle') ||
									p.classList.contains('mdv-fence-toolbar')) {
									return NodeFilter.FILTER_REJECT;
								}
								p = p.parentElement;
							}
							return NodeFilter.FILTER_ACCEPT;
						}
					}
				);

				const nodesToProcess = [];
				let currentNode;
				while ((currentNode = walker.nextNode())) {
					nodesToProcess.push(currentNode);
				}

				const secRefRegex = /(§{1,2})\s*(\d+(?:\.\d+)*[a-zA-Z]?)/g;

				nodesToProcess.forEach(textNode => {
					const text = textNode.nodeValue;
					if (!text || !text.includes('§')) return;

					secRefRegex.lastIndex = 0;
					let lastIndex = 0;
					let match;
					let hasMatch = false;
					const fragment = document.createDocumentFragment();

					while ((match = secRefRegex.exec(text)) !== null) {
						const fullMatch = match[0];
						const rawSec = match[2];
						const secKey = rawSec.replace(/\.+$/, '');
						const targetHeading = sectionHeadingMap.get(secKey);

						if (targetHeading) {
							hasMatch = true;
							if (match.index > lastIndex) {
								fragment.appendChild(document.createTextNode(text.substring(lastIndex, match.index)));
							}

							const link = document.createElement('a');
							link.className = 'section-ref-link';
							link.href = '#' + (targetHeading.id || ('sec-' + secKey));
							link.dataset.sectionRef = secKey;
							link.textContent = fullMatch;

							const headingTitle = targetHeading.dataset.cleanHeadingText || targetHeading.textContent.trim();
							link.title = `Jump to ${fullMatch}: ${headingTitle}`;

							link.addEventListener('click', (e) => {
								e.preventDefault();
								e.stopPropagation();
								navigateToSectionHeading(targetHeading);
							});

							fragment.appendChild(link);
							lastIndex = secRefRegex.lastIndex;
						}
					}

					if (hasMatch) {
						if (lastIndex < text.length) {
							fragment.appendChild(document.createTextNode(text.substring(lastIndex)));
						}
						if (textNode.parentNode) {
							textNode.parentNode.replaceChild(fragment, textNode);
						}
					}
				});
			}

			// ── Runnable HTML Code Fences ──
			const codeBlocks = contentArea.querySelectorAll('pre code.language-html');
			codeBlocks.forEach((codeEl, blockIndex) => {
				const preEl = codeEl.parentNode;
				if (!preEl || preEl.tagName !== 'PRE') return;

				// Skip if already wrapped in a runnable container
				if (preEl.parentNode && preEl.parentNode.classList.contains('runnable-code-container')) {
					return;
				}

				// Create wrapper container
				const container = document.createElement('div');
				container.className = 'runnable-code-container';
				container.setAttribute('data-block-index', blockIndex);

				// Insert container in place of preEl
				preEl.parentNode.insertBefore(container, preEl);
				container.appendChild(preEl);

				// Floating "Run" button
				const runBtn = document.createElement('button');
				runBtn.className = 'btn-run-code';
				runBtn.innerHTML = `
					<svg class="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
						<path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clip-rule="evenodd"></path>
					</svg>
					<span>Run</span>
				`;
				container.appendChild(runBtn);

				runBtn.onclick = () => {
					convertToRunnable(container, preEl, blockIndex);
				};
			});

			// ── Markdown Code Fences (language: markdown, md, or no language at all) ──
			const markdownBlocks = Array.from(contentArea.querySelectorAll('pre > code')).filter(codeEl => {
				const langClass = Array.from(codeEl.classList).find(c => c.startsWith('language-'));
				if (!langClass) return true; // no info-string at all — treat as markdown
				return /^language-(markdown|md)$/i.test(langClass);
			});
			markdownBlocks.forEach((codeEl, blockIndex) => {
				const preEl = codeEl.parentNode;
				if (!preEl || preEl.tagName !== 'PRE') return;

				// Skip if already wrapped in a runnable container
				if (preEl.parentNode && preEl.parentNode.classList.contains('runnable-code-container')) {
					return;
				}

				// Create wrapper container
				const container = document.createElement('div');
				container.className = 'runnable-code-container';
				container.setAttribute('data-md-block-index', blockIndex);

				// Insert container in place of preEl
				preEl.parentNode.insertBefore(container, preEl);
				container.appendChild(preEl);

				// Always-visible Preview/Editor/Copy toolbar
				buildMdFenceToolbar(container, preEl, codeEl, blockIndex);
			});

			// ── In-Preview Image Enhancement: Delete overlay & URL captions ──
			const imgs = contentArea.querySelectorAll('img');
			imgs.forEach((img, imgIndex) => {
				if (img.closest('.mdv-image-container')) return;

				const src = img.getAttribute('src') || '';
				const alt = img.getAttribute('alt') || '';
				const isRemoteUrl = /^https?:\/\//i.test(src);

				const container = document.createElement('div');
				container.className = 'mdv-image-container';

				img.parentNode.insertBefore(container, img);
				container.appendChild(img);

				// Delete button overlay in top-right corner
				const delBtn = document.createElement('button');
				delBtn.type = 'button';
				delBtn.className = 'mdv-image-delete-btn';
				delBtn.title = 'Delete image from document';
				delBtn.setAttribute('aria-label', 'Delete image');
				delBtn.innerHTML = '<svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor"><path d="M3.72 3.72a.75.75 0 0 1 1.06 0L8 6.94l3.22-3.22a.749.749 0 0 1 1.275.326.749.749 0 0 1-.215.734L9.06 8l3.22 3.22a.749.749 0 0 1-.326 1.275.749.749 0 0 1-.734-.215L8 9.06l-3.22 3.22a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042L6.94 8 3.72 4.78a.75.75 0 0 1 0-1.06Z"/></svg>';
				delBtn.onclick = (e) => {
					e.preventDefault();
					e.stopPropagation();
					deleteImageFromDoc(src, alt, imgIndex);
				};
				container.appendChild(delBtn);

				// Enhance with resize controls, visible caption, and portrait detection
				if (window.MdvPrint && typeof window.MdvPrint.enhanceImage === 'function') {
					window.MdvPrint.enhanceImage(container, img, imgIndex, src, alt);
				}

				// If remote URL, render URL caption below the image
				if (isRemoteUrl) {
					const urlBar = document.createElement('div');
					urlBar.className = 'mdv-image-url-bar';
					urlBar.innerHTML = `
						<svg class="mdv-image-url-icon" viewBox="0 0 16 16" width="11" height="11" fill="currentColor"><path d="M7.775 3.275a.75.75 0 0 0 1.06 1.06l1.25-1.25a2 2 0 1 1 2.83 2.83l-2.5 2.5a2 2 0 0 1-2.83 0 .75.75 0 0 0-1.06 1.06 3.5 3.5 0 0 0 4.95 0l2.5-2.5a3.5 3.5 0 0 0-4.95-4.95l-1.25 1.25zm-.55 9.45a.75.75 0 0 0-1.06-1.06l-1.25 1.25a2 2 0 1 1-2.83-2.83l2.5-2.5a2 2 0 0 1 2.83 0 .75.75 0 0 0 1.06-1.06 3.5 3.5 0 0 0-4.95 0l-2.5 2.5a3.5 3.5 0 0 0 4.95 4.95l1.25-1.25z"/></svg>
						<a href="${escapeHtml(src)}" target="_blank" rel="noopener noreferrer" class="mdv-image-url-link" title="${escapeHtml(src)}">${escapeHtml(src)}</a>
					`;
					container.appendChild(urlBar);
				}
			});
		}

		// Internal document anchor navigation (supports section links, TOC links, etc.)
		if (contentArea) {
			contentArea.addEventListener('click', (e) => {
				const link = e.target.closest('a[href^="#"]');
				if (!link || link.classList.contains('anchor') || link.classList.contains('section-ref-link')) return;
				const href = link.getAttribute('href');
				if (!href || href === '#') return;
				const targetId = decodeURIComponent(href.slice(1));
				const target = document.getElementById(targetId) || contentArea.querySelector(`[name="${CSS.escape(targetId)}"]`);
				if (target) {
					e.preventDefault();
					if (/^H[1-6]$/.test(target.tagName)) {
						navigateToSectionHeading(target);
					} else {
						target.scrollIntoView({ behavior: 'smooth', block: 'start' });
					}
				}
			});
		}

		function isDarkMode() {
			const mode = document.documentElement.getAttribute('data-mode');
			if (mode === 'dark') return true;
			if (mode === 'light') return false;
			return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
		}

		function getMermaidTheme() {
			return isDarkMode() ? 'dark' : 'default';
		}

		let mermaidLoadPromise = null;

		function configureMermaid() {
			if (typeof mermaid === 'undefined') return;
			mermaid.initialize({
				startOnLoad: false,
				theme: getMermaidTheme(),
				securityLevel: 'strict'
			});
		}

		function ensureMermaidLoaded() {
			if (typeof mermaid !== 'undefined') return Promise.resolve(mermaid);
			if (mermaidLoadPromise) return mermaidLoadPromise;
			mermaidLoadPromise = new Promise((resolve, reject) => {
				const script = document.createElement('script');
				script.src = 'vendor/mermaid.min.js';
				script.onload = () => {
					if (typeof mermaid === 'undefined') {
						mermaidLoadPromise = null;
						reject(new Error('Mermaid library did not initialize.'));
						return;
					}
					configureMermaid();
					resolve(mermaid);
				};
				script.onerror = () => {
					mermaidLoadPromise = null;
					reject(new Error('Failed to load vendor/mermaid.min.js'));
				};
				document.head.appendChild(script);
			});
			return mermaidLoadPromise;
		}

		function initMermaid() {
			configureMermaid();

			const onThemeUpdate = () => {
				configureMermaid();
				updatePreview();
				if (editor) {
					initEditor(editor.state.doc.toString(), true);
				}
			};

			window.addEventListener("themechange", onThemeUpdate);
			if (window.matchMedia) {
				window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", onThemeUpdate);
			}
		}

		async function renderMermaidDiagrams() {
			const gen = ++mermaidRenderGen;
			if (contentArea.querySelectorAll('pre code.language-mermaid').length === 0) return;
			try {
				await ensureMermaidLoaded();
			} catch (err) {
				console.error('[mermaid] lazy load failed:', err);
				return;
			}
			if (gen !== mermaidRenderGen) return;
			const codeBlocks = contentArea.querySelectorAll('pre code.language-mermaid');
			if (codeBlocks.length === 0) return;

			const items = [];
			codeBlocks.forEach((codeEl, index) => {
				const preEl = codeEl.parentElement;
				if (!preEl || preEl.tagName !== 'PRE') return;

				const source = codeEl.textContent;
				const wrapper = document.createElement('button');
				wrapper.type = 'button';
				wrapper.className = 'mermaid-wrapper';

				const diagramDiv = document.createElement('div');
				diagramDiv.className = 'mermaid';
				diagramDiv.id = 'mermaid-' + Date.now() + '-' + index;
				diagramDiv.textContent = source;

				const zoomHint = document.createElement('div');
				zoomHint.className = 'mermaid-zoom-hint';
				zoomHint.innerHTML = `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v6m3-3H7"></path></svg><span>Click to zoom</span>`;

				wrapper.appendChild(diagramDiv);
				wrapper.appendChild(zoomHint);
				preEl.parentNode.insertBefore(wrapper, preEl);

				wrapper.addEventListener('click', () => {
					if (diagramDiv.querySelector('svg')) {
						openMermaidModal(diagramDiv);
					}
				});

				items.push({ preEl, diagramDiv, source });
			});

			// Remove original code blocks
			items.forEach(({ preEl }) => {
				if (preEl.parentNode) preEl.parentNode.removeChild(preEl);
			});

			try {
				await mermaid.run({ nodes: items.map(({ diagramDiv }) => diagramDiv), suppressErrors: true });
			} catch (err) {
				console.error('[mermaid] run failed:', err);
			}
			if (gen !== mermaidRenderGen) return;

			// Fallback for any block that didn't produce an SVG
			items.forEach(({ diagramDiv, source }) => {
				if (!diagramDiv.isConnected) return;
				if (!diagramDiv.querySelector('svg')) {
					diagramDiv.innerHTML = '';
					const errorBox = document.createElement('div');
					errorBox.className = 'mermaid-error';
					errorBox.textContent = 'Mermaid diagram failed to render.';
					const pre = document.createElement('pre');
					const code = document.createElement('code');
					code.className = 'language-mermaid';
					code.textContent = source;
					pre.appendChild(code);
					diagramDiv.appendChild(errorBox);
					diagramDiv.appendChild(pre);
					Prism.highlightElement(code);

					// Disable zoom on failure
					const wrapper = diagramDiv.parentElement;
					if (wrapper && wrapper.classList.contains('mermaid-wrapper')) {
						wrapper.classList.add('no-zoom');
						const hint = wrapper.querySelector('.mermaid-zoom-hint');
						if (hint) hint.remove();
					}
				}
			});
		}

		function openMermaidModal(diagramDiv) {
			const modal = document.getElementById('mermaid-modal');
			const svgContainer = document.getElementById('mermaid-modal-svg-container');
			const viewport = document.getElementById('mermaid-modal-viewport');
			if (!modal || !svgContainer || !viewport) return;

			const svg = diagramDiv.querySelector('svg');
			if (!svg) return;

			// Clear previous content
			svgContainer.innerHTML = '';

			const clonedSvg = svg.cloneNode(true);
			// Remove explicit width/height constraints on the SVG itself so it fits the container
			clonedSvg.removeAttribute('width');
			clonedSvg.removeAttribute('style');
			svgContainer.appendChild(clonedSvg);

			// Calculate natural size from viewBox
			const viewBox = clonedSvg.getAttribute('viewBox');
			let naturalWidth = 800;
			let naturalHeight = 600;
			if (viewBox) {
				const parts = viewBox.split(/\s+/);
				if (parts.length === 4) {
					naturalWidth = parseFloat(parts[2]) || 800;
					naturalHeight = parseFloat(parts[3]) || 600;
				}
			}

			svgContainer.style.width = naturalWidth + 'px';
			svgContainer.style.height = naturalHeight + 'px';

			// State for zoom/pan
			let scale = 1;
			let translateX = 0;
			let translateY = 0;
			let isDragging = false;
			let startX = 0;
			let startY = 0;

			function applyTransform() {
				svgContainer.style.transform = `translate(${translateX}px, ${translateY}px) scale(${scale})`;
			}

			function resetZoom() {
				const viewportRect = viewport.getBoundingClientRect();
				const scaleX = viewportRect.width / naturalWidth;
				const scaleY = viewportRect.height / naturalHeight;
				// Fit with some padding
				scale = Math.min(scaleX, scaleY, 1.5) * 0.9;
				translateX = (viewportRect.width - naturalWidth * scale) / 2;
				translateY = (viewportRect.height - naturalHeight * scale) / 2;
				applyTransform();
			}

			// Show modal
			modal.showModal();

			// Wait a tick for layout to stabilize, then reset zoom
			setTimeout(resetZoom, 50);

			// Add event listeners specific to this session
			const resetBtn = document.getElementById('mermaid-modal-reset');
			const closeBtn = document.getElementById('mermaid-modal-close');

			const onReset = () => resetZoom();
			const onClose = () => modal.close();

			resetBtn.addEventListener('click', onReset);
			closeBtn.addEventListener('click', onClose);

			// Wheel zooming
			const onWheel = (e) => {
				e.preventDefault();
				const zoomFactor = 1.1;
				const nextScale = e.deltaY < 0 ? scale * zoomFactor : scale / zoomFactor;
				const boundedScale = Math.max(0.1, Math.min(10, nextScale));

				const rect = viewport.getBoundingClientRect();
				const mouseX = e.clientX - rect.left;
				const mouseY = e.clientY - rect.top;

				const factor = boundedScale / scale;
				translateX = mouseX - (mouseX - translateX) * factor;
				translateY = mouseY - (mouseY - translateY) * factor;
				scale = boundedScale;

				applyTransform();
			};
			viewport.addEventListener('wheel', onWheel, { passive: false });

			// Pointer panning/pinching
			let activePointers = [];
			let initialPinchDistance = 0;
			let initialPinchScale = 1;

			const onPointerDown = (e) => {
				viewport.setPointerCapture(e.pointerId);
				activePointers.push(e);

				if (activePointers.length === 1) {
					isDragging = true;
					startX = e.clientX - translateX;
					startY = e.clientY - translateY;
				} else if (activePointers.length === 2) {
					isDragging = false;
					initialPinchDistance = getDistance(activePointers[0], activePointers[1]);
					initialPinchScale = scale;
				}
			};

			const onPointerMove = (e) => {
				const index = activePointers.findIndex(p => p.pointerId === e.pointerId);
				if (index === -1) return;
				activePointers[index] = e;

				if (isDragging && activePointers.length === 1) {
					translateX = e.clientX - startX;
					translateY = e.clientY - startY;
					applyTransform();
				} else if (activePointers.length === 2) {
					const newDistance = getDistance(activePointers[0], activePointers[1]);
					if (initialPinchDistance > 0 && newDistance > 0) {
						const pinchFactor = newDistance / initialPinchDistance;
						const nextScale = Math.max(0.1, Math.min(10, initialPinchScale * pinchFactor));

						const midX = (activePointers[0].clientX + activePointers[1].clientX) / 2;
						const midY = (activePointers[0].clientY + activePointers[1].clientY) / 2;
						const rect = viewport.getBoundingClientRect();
						const viewportMidX = midX - rect.left;
						const viewportMidY = midY - rect.top;

						const factor = nextScale / scale;
						translateX = viewportMidX - (viewportMidX - translateX) * factor;
						translateY = viewportMidY - (viewportMidY - translateY) * factor;
						scale = nextScale;

						applyTransform();
					}
				}
			};

			const onPointerUp = (e) => {
				activePointers = activePointers.filter(p => p.pointerId !== e.pointerId);
				if (activePointers.length < 2) {
					initialPinchDistance = 0;
				}
				if (activePointers.length === 1) {
					isDragging = true;
					startX = activePointers[0].clientX - translateX;
					startY = activePointers[0].clientY - translateY;
				} else {
					isDragging = false;
				}
			};

			viewport.addEventListener('pointerdown', onPointerDown);
			viewport.addEventListener('pointermove', onPointerMove);
			viewport.addEventListener('pointerup', onPointerUp);
			viewport.addEventListener('pointercancel', onPointerUp);

			// iOS touch overrides to prevent native zoom/scrolling inside diagram modal
			const onTouchStart = (e) => {
				if (e.touches.length > 1) {
					e.preventDefault();
				}
			};
			const onTouchMove = (e) => {
				e.preventDefault();
			};
			viewport.addEventListener('touchstart', onTouchStart, { passive: false });
			viewport.addEventListener('touchmove', onTouchMove, { passive: false });

			function getDistance(p1, p2) {
				const dx = p1.clientX - p2.clientX;
				const dy = p1.clientY - p2.clientY;
				return Math.sqrt(dx * dx + dy * dy);
			}

			let onBackdropClick = null;

			// Clean up when modal closes
			const onModalClose = () => {
				modal.removeEventListener('close', onModalClose);
				if (onBackdropClick) modal.removeEventListener('click', onBackdropClick);
				resetBtn.removeEventListener('click', onReset);
				closeBtn.removeEventListener('click', onClose);
				viewport.removeEventListener('wheel', onWheel);
				viewport.removeEventListener('pointerdown', onPointerDown);
				viewport.removeEventListener('pointermove', onPointerMove);
				viewport.removeEventListener('pointerup', onPointerUp);
				viewport.removeEventListener('pointercancel', onPointerUp);
				viewport.removeEventListener('touchstart', onTouchStart);
				viewport.removeEventListener('touchmove', onTouchMove);
				svgContainer.innerHTML = '';
			};
			modal.addEventListener('close', onModalClose);

			// Fallback for light-dismiss on non-supporting browsers
			if (!('closedBy' in HTMLDialogElement.prototype)) {
				onBackdropClick = (event) => {
					if (event.target !== modal) return;
					const rect = modal.getBoundingClientRect();
					const isDialogContent = (
						rect.top <= event.clientY &&
						event.clientY <= rect.top + rect.height &&
						rect.left <= event.clientX &&
						event.clientX <= rect.left + rect.width
					);
					if (!isDialogContent) {
						modal.close();
					}
				};
				modal.addEventListener('click', onBackdropClick);
			}
		}

		function escapeHtml(str) {
			if (typeof str !== "string") return "";
			return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
		}

		function deleteImageFromDoc(targetSrc, targetAlt, globalImageIndex) {
			if (!editor) return;
			const doc = editor.state.doc;
			const text = doc.toString();

			const IMAGE_RE = /!\[((?:[^\[\]\\]|\\.)*)\]\(\s*(?:<([^>]+)>|((?:[^\s()\\]|\\.|\([^\s()]*\))+))(?:\s+(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\((?:[^)\\]|\\.)*\)))?\s*\)|<img\s+[^>]*src=["']([^"']+)["'][^>]*\/?>/gi;

			const matches = [];
			let m;
			while ((m = IMAGE_RE.exec(text)) !== null) {
				const matchedSrc = m[2] || m[3] || m[4] || '';
				const matchedAlt = m[1] || '';
				matches.push({
					from: m.index,
					to: m.index + m[0].length,
					fullMatch: m[0],
					src: matchedSrc,
					alt: matchedAlt
				});
			}

			let chosenMatch = null;
			if (globalImageIndex !== undefined && matches[globalImageIndex] && (matches[globalImageIndex].src === targetSrc || decodeURIComponent(matches[globalImageIndex].src) === decodeURIComponent(targetSrc))) {
				chosenMatch = matches[globalImageIndex];
			} else {
				chosenMatch = matches.find(item => item.src === targetSrc || decodeURIComponent(item.src) === decodeURIComponent(targetSrc));
			}

			if (!chosenMatch) {
				if (window.MdvComments && typeof window.MdvComments.toast === "function") {
					window.MdvComments.toast("Could not locate image in markdown source");
				}
				return;
			}

			let from = chosenMatch.from;
			let to = chosenMatch.to;

			const line = doc.lineAt(from);
			const lineText = line.text;
			const matchStartInLine = from - line.from;
			const matchEndInLine = to - line.from;

			const before = lineText.slice(0, matchStartInLine).trim();
			const after = lineText.slice(matchEndInLine).trim();

			if (!before && !after) {
				if (line.number < doc.lines) {
					from = line.from;
					to = line.to + 1;
				} else if (line.number > 1) {
					from = doc.line(line.number - 1).to;
					to = line.to;
				} else {
					from = line.from;
					to = line.to;
				}
			}

			editor.dispatch({
				changes: { from, to, insert: '' }
			});

			updatePreview();

			if (window.MdvComments && typeof window.MdvComments.toast === "function") {
				window.MdvComments.toast("Image removed from document");
			}
		}

		function updateImageList() {
			if (!editor) return;
			const text = editor.state.doc.toString();
			const imageList = document.getElementById("image-list");
			const countBadge = document.getElementById("sidebar-image-count");
			if (!imageList) return;

			const IMAGE_SCAN_RE = /!\[((?:[^\[\]\\]|\\.)*)\]\(\s*(?:<([^>]+)>|((?:[^\s()\\]|\\.|\([^\s()]*\))+))(?:\s+(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\((?:[^)\\]|\\.)*\)))?\s*\)|<img\s+[^>]*src=["']([^"']+)["'][^>]*\/?>/gi;

			// Skip images inside CommonMark fenced code blocks so code examples aren't listed as pictures.
			const fencedRanges = [];
			const fenceLineRe = /[^\n]*(?:\n|$)/g;
			let openFence = null;
			let fm;
			while ((fm = fenceLineRe.exec(text)) !== null && fm[0].length > 0) {
				const body = fm[0].replace(/\r?\n$/, "");
				if (!openFence) {
					const f = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(body);
					if (f && !(f[1][0] === "`" && f[2].includes("`"))) {
						openFence = { char: f[1][0], length: f[1].length, start: fm.index };
					}
				} else {
					const c = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(body);
					if (c && c[1][0] === openFence.char && c[1].length >= openFence.length) {
						fencedRanges.push([openFence.start, fm.index + fm[0].length]);
						openFence = null;
					}
				}
			}
			if (openFence) fencedRanges.push([openFence.start, text.length]);

			const doc = editor.state.doc;
			const images = [];
			let m;
			while ((m = IMAGE_SCAN_RE.exec(text)) !== null) {
				if (fencedRanges.some(([start, end]) => m.index >= start && m.index < end)) continue;
				const src = m[2] || m[3] || m[4] || '';
				const alt = m[1] || '';
				const line = doc.lineAt(m.index).number;
				images.push({
					index: images.length,
					src,
					alt,
					line,
					charOffset: m.index
				});
			}

			if (countBadge) {
				countBadge.textContent = images.length > 0 ? images.length : "";
			}

			const imagesToolbar = document.querySelector('.sidebar-images-toolbar');
			if (imagesToolbar) {
				imagesToolbar.classList.toggle('hidden', images.length === 0);
			}

			if (images.length === 0) {
				imageList.innerHTML = '<div class="text-[var(--text-tertiary)] text-xs italic p-8 text-center">No pictures found.</div>';
				return;
			}

			imageList.innerHTML = images.map((img, i) => {
				const displayTitle = img.alt ? escapeHtml(img.alt) : (img.src.startsWith('data:') ? 'Image ' + (i + 1) : escapeHtml(img.src.split('/').pop()?.split('?')[0] || ('Picture ' + (i + 1))));
				const displaySub = img.src.startsWith('data:') ? 'Inline data' : escapeHtml(img.src.replace(/^https?:\/\//i, ''));
				return `
					<div class="sidebar-image-card" data-image-index="${i}" data-line="${img.line}" data-src="${escapeHtml(img.src)}" data-alt="${escapeHtml(img.alt)}" title="${displayTitle}">
						<div class="sidebar-image-card-thumb">
							<img src="${escapeHtml(img.src)}" alt="${escapeHtml(img.alt)}" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" />
							<div class="hidden w-full h-full items-center justify-center text-[var(--text-tertiary)] bg-[var(--bg-surface)]">
								<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg>
							</div>
							<span class="sidebar-image-card-badge">#${i + 1}</span>
							<button type="button" class="sidebar-image-card-delete" title="Delete image from document" aria-label="Delete image">
								<svg viewBox="0 0 16 16" width="12" height="12" fill="currentColor"><path d="M3.72 3.72a.75.75 0 0 1 1.06 0L8 6.94l3.22-3.22a.749.749 0 0 1 1.275.326.749.749 0 0 1-.215.734L9.06 8l3.22 3.22a.749.749 0 0 1-.326 1.275.749.749 0 0 1-.734-.215L8 9.06l-3.22 3.22a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042L6.94 8 3.72 4.78a.75.75 0 0 1 0-1.06Z"/></svg>
							</button>
						</div>
						<div class="sidebar-image-card-meta">
							<div class="sidebar-image-card-title">${displayTitle}</div>
							<div class="sidebar-image-card-sub">${displaySub}</div>
						</div>
					</div>
				`;
			}).join('');

			imageList.querySelectorAll(".sidebar-image-card").forEach(item => {
				const idx = parseInt(item.getAttribute("data-image-index"), 10);
				const lineNum = parseInt(item.getAttribute("data-line"), 10);
				const src = item.getAttribute("data-src") || "";
				const alt = item.getAttribute("data-alt") || "";

				item.addEventListener("click", (e) => {
					if (e.target.closest(".sidebar-image-card-delete")) return;
					scrollToImage(idx, lineNum, src);
				});

				const delBtn = item.querySelector(".sidebar-image-card-delete");
				if (delBtn) {
					delBtn.addEventListener("click", (e) => {
						e.preventDefault();
						e.stopPropagation();
						deleteImageFromDoc(src, alt, idx);
					});
				}
			});
		}

		function scrollToImage(imageIndex, lineNum, src) {
			if (isEditing && editor) {
				const pos = editor.state.doc.line(lineNum).from;
				editor.dispatch({
					selection: { anchor: pos, head: pos },
					scrollIntoView: true
				});
				editor.focus();
			} else {
				const containers = contentArea.querySelectorAll(".mdv-image-container");
				let targetEl = containers[imageIndex];
				if (!targetEl) {
					const allImgs = contentArea.querySelectorAll("img");
					for (const img of allImgs) {
						if (img.getAttribute("src") === src) {
							targetEl = img.closest(".mdv-image-container") || img;
							break;
						}
					}
				}
				if (targetEl) {
					targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
					targetEl.classList.remove("mdv-image-highlight");
					void targetEl.offsetWidth;
					targetEl.classList.add("mdv-image-highlight");
					setTimeout(() => {
						targetEl?.classList?.remove("mdv-image-highlight");
					}, 2000);
				}
			}
			if (window.innerWidth < 768) {
				document.body.classList.remove("mobile-sidebar-active");
			}
		}

		const mdvColumnWidths = new WeakMap();
		let mdvTableId = 0;

		function addTableResizeHandles(table, scroll, widths) {
			const headers = Array.from(table.tHead?.rows[0]?.cells ?? []);
			// Markdown tables have one header cell for each column. Leave merged HTML tables alone.
			if (!headers.length || table.tHead.rows.length !== 1 ||
				Array.from(table.rows).some(row => row.cells.length !== headers.length ||
					Array.from(row.cells).some(cell => cell.colSpan !== 1 || cell.rowSpan !== 1))) return;

			const minWidth = 24;
			const maxWidth = 8192;
			const tableId = String(++mdvTableId);
			scroll.dataset.mdvTableId = tableId;
			table.classList.add('mdv-table-resizable');
			let sheet;

			headers.forEach((header, index) => {
				const handle = document.createElement('span');
				handle.className = 'mdv-table-resize-handle';
				handle.tabIndex = 0;
				handle.title = 'Drag to resize column';
				handle.setAttribute('role', 'separator');
				handle.setAttribute('aria-orientation', 'vertical');
				handle.setAttribute('aria-label', `Resize ${header.textContent.trim() || `column ${index + 1}`}`);
				handle.setAttribute('aria-valuemin', String(minWidth));
				handle.setAttribute('aria-valuemax', String(maxWidth));

				const measureWidth = () => {
					const { paddingLeft, paddingRight } = getComputedStyle(header);
					return header.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight);
				};
				const setHandleValue = (width) => {
					handle.setAttribute('aria-valuenow', String(Math.max(minWidth, Math.min(maxWidth, Math.round(width)))));
				};

				let rule;
				const setWidth = (width) => {
					const value = Math.max(minWidth, Math.min(maxWidth, Math.round(width)));
					if (!sheet) {
						const style = document.createElement('style');
						scroll.append(style);
						sheet = style.sheet;
					}
					if (!rule) {
						const selector = `[data-mdv-table-id="${tableId}"] > table > :is(thead, tbody, tfoot) > tr > :nth-child(${index + 1}) > .mdv-table-cell`;
						const position = sheet.insertRule(`${selector} { max-width: none; }`, sheet.cssRules.length);
						rule = sheet.cssRules[position];
					}
					rule.style.setProperty('width', `${value}px`);
					widths.set(index, value);
					setHandleValue(value);
				};

				let drag;
				handle.addEventListener('pointerdown', (event) => {
					if (event.button !== 0 || !event.isPrimary) return;
					event.preventDefault();
					handle.focus({ preventScroll: true });
					const direction = getComputedStyle(header).direction === 'rtl' ? -1 : 1;
					drag = { start: event.clientX, width: measureWidth(), direction };
					handle.setPointerCapture(event.pointerId);
				});
				handle.addEventListener('pointermove', (event) => {
					if (!drag || !handle.hasPointerCapture(event.pointerId)) return;
					setWidth(drag.width + (event.clientX - drag.start) * drag.direction);
				});
				handle.addEventListener('lostpointercapture', () => { drag = null; });
				handle.addEventListener('keydown', (event) => {
					if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
					event.preventDefault();
					const direction = getComputedStyle(header).direction === 'rtl' ? -1 : 1;
					const step = event.key === 'ArrowRight' ? 8 : -8;
					setWidth(measureWidth() + step * direction);
				});
				handle.addEventListener('focus', () => setHandleValue(measureWidth()));
				header.append(handle);
				if (widths.has(index)) setWidth(widths.get(index));
				else setHandleValue(measureWidth());
			});
		}

		function readFrontMatter(text) {
			const block = /^\uFEFF?---[ \t]*\r?\n((?:[^\n]*\n)*?)---[ \t]*(?:\r?\n|$)/.exec(text);
			if (!block) return;

			const yaml = block[1];
			let metadata;
			try {
				metadata = MdvYaml.parseDocument(yaml, { schema: 'failsafe', prettyErrors: false });
			} catch (error) {
				console.error('Could not read Markdown front matter:', error);
				return;
			}
			if (metadata.errors.length || !MdvYaml.isMap(metadata.contents) || !metadata.contents.items.length) return;

			const table = document.createElement('table');
			table.className = 'mdv-front-matter';
			table.setAttribute('aria-label', 'Document metadata');
			const tbody = table.createTBody();
			const displayText = node => {
				if (!node) return '';
				if (MdvYaml.isScalar(node)) return String(node.value ?? '');
				return yaml.slice(node.range[0], node.range[1]).trimEnd();
			};
			for (const { key, value } of metadata.contents.items) {
				const row = tbody.insertRow();
				const label = document.createElement('th');
				label.scope = 'row';
				label.textContent = displayText(key);
				row.append(label);
				row.insertCell().textContent = displayText(value);
			}
			return { table, length: block[0].length };
		}

		// Names that could clobber critical globals or document properties via DOM clobbering.
		const RESERVED_CLOBBER_NAMES = new Set([
			'DOMPurify', 'marked', 'Prism', 'mermaid', 'editor', 'MdvComments',
			'MdvAssets', 'CM_MD', 'dylenEditorHost', 'body', 'forms', 'images',
			'links', 'scripts', 'cookie', 'location'
		]);

		// True when `id`/`name` belongs to an element outside the rendered document
		// or collides with a reserved global/document property.
		function isReservedDocumentId(id, container) {
			if (!id) return false;
			if (RESERVED_CLOBBER_NAMES.has(id)) return true;
			const existing = document.getElementById(id);
			return Boolean(existing) && !container.contains(existing);
		}

		function hardenSanitizedContent(fragment, container) {
			// Only disabled task-list checkboxes may remain as form controls.
			for (const input of fragment.querySelectorAll('input')) {
				const isTaskCheckbox = input.getAttribute('type') === 'checkbox' && input.hasAttribute('disabled');
				if (!isTaskCheckbox) input.remove();
			}
			for (const el of fragment.querySelectorAll('[id], [name]')) {
				if (isReservedDocumentId(el.getAttribute('id'), container)) el.removeAttribute('id');
				if (isReservedDocumentId(el.getAttribute('name'), container)) el.removeAttribute('name');
			}
		}

		function renderMarkdown(container, text) {
			const frontMatter = readFrontMatter(text);
			const bodyStart = frontMatter?.length ?? 0;
			const content = DOMPurify.sanitize(marked.parse(text.slice(bodyStart)), {
				RETURN_DOM_FRAGMENT: true,
				FORBID_TAGS: ['form', 'button', 'select', 'option', 'textarea']
			});
			hardenSanitizedContent(content, container);
			if (frontMatter) content.prepend(frontMatter.table);
			if (vscodeHost) {
				for (const image of content.querySelectorAll('img[src]')) {
					const src = image.getAttribute('src');
					image.setAttribute('src', vscodeHost.resolveImage(src));
				}
			}
			let tableState = mdvColumnWidths.get(container);
			if (!tableState || tableState.text !== text || tableState.filename !== currentFileName) {
				tableState = { text, filename: currentFileName, widths: [] };
				mdvColumnWidths.set(container, tableState);
			}

			container.replaceChildren(content);
			container.querySelectorAll('table').forEach((table, index) => {
				const scroll = document.createElement('div');
				scroll.className = 'mdv-table-scroll';
				scroll.tabIndex = 0;
				scroll.setAttribute('role', 'region');
				scroll.setAttribute('aria-label', 'Scrollable table');
				table.before(scroll);
				scroll.append(table);
				for (const row of table.rows) {
					for (const cell of row.cells) {
						const cellContent = document.createElement('div');
						cellContent.className = 'mdv-table-cell';
						cellContent.append(...cell.childNodes);
						cell.append(cellContent);
					}
				}
				tableState.widths[index] ??= new Map();
				addTableResizeHandles(table, scroll, tableState.widths[index]);
			});
			return bodyStart;
		}

		function updatePreview() {
			if (previewUpdateTimer) {
				clearTimeout(previewUpdateTimer);
				previewUpdateTimer = null;
			}
			if (editor) {
				// enhanceContent() only runs in View mode, so keep previewDirty true
				// when rendering while editing so switching to View enhances interactive blocks.
				previewDirty = isEditing;
				destroyNestedEditors();
				const text = editor.state.doc.toString();
				const bodyStart = renderMarkdown(contentArea, text);
				if (!isEditing) enhanceContent();
				updateOutline(text, bodyStart);
				updateImageList();
				Prism.highlightAllUnder(contentArea);
				renderMermaidDiagrams();
				if (window.MdvComments) MdvComments.applyHighlights();
				updateFooterInfo();
			}
		}
		window.updatePreview = updatePreview;

		function formatSize(bytes) {
			if (bytes < 1024) return bytes + ' B';
			if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
			return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
		}

		function updateFooterInfo() {
			const el = document.getElementById('footer-file-info');
			if (!el || !editor) return;
			const text = editor.state.doc.toString();
			const bytes = new TextEncoder().encode(text).length;
			const lines = editor.state.doc.lines;
			const parts = [];
			if (currentFileName) parts.push(currentFileName);
			parts.push(formatSize(bytes));
			parts.push(lines + ' line' + (lines !== 1 ? 's' : ''));
			el.textContent = parts.join(' · ');
		}

		function updateOutline(text, bodyStart) {
			const outlineList = document.getElementById("outline-list");
			const headings = [];

			const lines = text.slice(bodyStart).split("\n");
			const lineOffset = text.slice(0, bodyStart).split("\n").length - 1;
			let inCodeBlock = false;
			let codeBlockLang = "";
			let currentHeadingLevel = 0;
			let codeBlockHeadingLevel = 1;

			lines.forEach((line, bodyLine) => {
				const index = bodyLine + lineOffset;
				const trimmed = line.trim();
				// Check for code fence start/end
				if (trimmed.startsWith("```") || trimmed.startsWith("~~~")) {
					if (!inCodeBlock) {
						inCodeBlock = true;
						// Extract language
						const langMatch = trimmed.match(/^[`~]{3,}\s*(\w*)/);
						codeBlockLang = (langMatch && langMatch[1]) ? langMatch[1] : "code";
						const blockLevel = Math.min(currentHeadingLevel + 1, 6);
						headings.push({
							level: blockLevel,
							text: `Code (${codeBlockLang})`,
							line: index
						});
						codeBlockHeadingLevel = Math.min(blockLevel + 1, 6);
					} else {
						inCodeBlock = false;
					}
					return;
				}

				if (inCodeBlock) {
					// Check for comments or headings inside the code block
					const match = line.match(/^(#{1,6})\s+(.+)$/);
					if (match) {
						const innerLevel = match[1].length;
						const absoluteLevel = Math.min(codeBlockHeadingLevel + (innerLevel - 1), 6);
						headings.push({
							level: absoluteLevel,
							text: match[2].trim(),
							line: index
						});
					}
				} else {
					const match = line.match(/^(#{1,6})\s+(.+)$/);
					if (match) {
						const level = match[1].length;
						currentHeadingLevel = level;
						headings.push({
							level: level,
							text: match[2].trim(),
							line: index
						});
					}
				}
			});

			if (headings.length === 0) {
				outlineList.innerHTML = '<div class="text-gray-400 text-xs italic p-8 text-center">No headings found.</div>';
				return;
			}

			outlineList.innerHTML = headings.map((h, i) => `
				<button 
					data-index="${i}"
					data-line="${h.line}"
					data-text="${encodeURIComponent(h.text)}"
					class="outline-item w-full text-left px-3 py-1.5 rounded-md text-[11px] transition-all truncate hover:bg-[var(--bg-surface-hover)]"
					data-level="${h.level}"
				>
					${h.text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")}
				</button>
			`).join("");

			outlineList.querySelectorAll(".outline-item").forEach(btn => {
				btn.onclick = () => {
					const line = parseInt(btn.getAttribute("data-line"), 10);
					const text = decodeURIComponent(btn.getAttribute("data-text"));
					scrollToHeading(line, text);
				};
			});
		}

		function stripMarkdown(text) {
			if (typeof text !== "string") return "";
			return text
				.replace(/`([^`]+)`/g, "$1") // inline code
				.replace(/\*\*([^*]+)\*\*/g, "$1") // bold
				.replace(/\*([^*]+)\*/g, "$1") // italic
				.replace(/__([^_]+)__/g, "$1") // bold
				.replace(/_([^_]+)_/g, "$1") // italic
				.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1") // links
				.replace(/\\(.)/g, "$1") // escaped characters
				.trim();
		}

		window.scrollToHeading = (line, originalText) => {
			if (isEditing && editor) {
				const pos = editor.state.doc.line(line + 1).from;
				editor.dispatch({
					selection: { anchor: pos, head: pos },
					scrollIntoView: true
				});
				editor.focus();
			} else {
				// Find heading in contentArea
				const headers = contentArea.querySelectorAll("h1, h2, h3, h4, h5, h6");
				let found = false;
				const cleanMDText = stripMarkdown(originalText).replace(/\s+/g, " ");
				for (const h of headers) {
					const cleanHTMLText = h.textContent.trim().replace(/\s+/g, " ");
					if (cleanHTMLText === cleanMDText) {
						h.scrollIntoView({ behavior: "smooth", block: "start" });
						found = true;
						break;
					}
				}
				if (!found) {
					const codeBlocks = contentArea.querySelectorAll("pre");
					for (const pre of codeBlocks) {
						const cleanPreText = pre.textContent.replace(/\s+/g, " ");
						if (cleanPreText.includes(cleanMDText)) {
							pre.scrollIntoView({ behavior: "smooth", block: "start" });
							break;
						}
					}
				}
			}
			// Close sidebar on mobile devices to reveal the heading
			if (window.innerWidth < 768) {
				if (document.body.classList.contains("mobile-sidebar-active")) {
					toggleSidebar();
				}
			}
		};

		window.toggleWrap = function () {
			lineWrap = !lineWrap;
			const btn = document.getElementById("wrap-toggle-btn");
			if (btn) {
				btn.classList.toggle("active", lineWrap);
			}
			if (contentArea) {
				contentArea.classList.toggle("wrap-code", lineWrap);
			}
			if (editor) {
				const currentDoc = editor.state.doc.toString();
				initEditor(currentDoc);
			}
		};

		// Initialize wrap button state
		const wrapBtn = document.getElementById("wrap-toggle-btn");
		if (wrapBtn) {
			wrapBtn.classList.toggle("active", lineWrap);
		}
		if (contentArea) {
			contentArea.classList.toggle("wrap-code", lineWrap);
		}

		const toggleSidebar = () => {
			document.body.classList.toggle("mobile-sidebar-active");
		};


		const mathExtension = {
			name: 'math',
			level: 'inline',
			start(src) { return src.indexOf('$'); },
			tokenizer(src, tokens) {
				const blockRule = /^\$\$\n?([\s\S]+?)\n?\$\$/;
				const inlineRule = /^\$((?:\S)|(?:\S[\s\S]*?\S))\$(?!\d)/;

				let match;
				if (match = blockRule.exec(src)) {
					return {
						type: 'math',
						raw: match[0],
						text: match[1].trim(),
						displayMode: true
					};
				} else if (match = inlineRule.exec(src)) {
					return {
						type: 'math',
						raw: match[0],
						text: match[1].trim(),
						displayMode: false
					};
				}
			},
			renderer(token) {
				// Repair common LaTeX commands that can be corrupted before rendering.
				// Scope this to math only so normal text and intentional tabs are untouched.
				const repairedText = token.text
					// \text and \times can become a tab followed by ext/imes when markdown
					// passes through a JS string literal.
					.replace(/\t(?=(?:ext|imes)\b)/g, "\\t")
					// \mathbf can arrive as plain mathbf when an upstream parser strips the
					// backslash. Only repair the command form immediately before `{...}`.
					.replace(/(^|[^\\\w])mathbf(?=\s*\{)/g, "$1\\mathbf");
				try {
					return katex.renderToString(repairedText, {
						displayMode: token.displayMode,
						throwOnError: false
					});
				} catch (e) {
					console.error('KaTeX error:', e);
					return token.raw;
				}
			}
		};

		marked.use({ extensions: [mathExtension] });

		// prism-markdown.min.js only registers Prism.languages.markdown; alias
		// "md" so ```md fences get highlighted too, not just ```markdown.
		if (Prism.languages.markdown && !Prism.languages.md) {
			Prism.languages.md = Prism.languages.markdown;
		}

		marked.setOptions({
			breaks: true,
			gfm: true
		});

		initMermaid();

		window.changeZoom = function (delta) {
			currentZoom = Math.min(Math.max(0.5, currentZoom + delta), 2.5);
			document.documentElement.style.setProperty("--reader-font-size", `${currentZoom}rem`);
			zoomLabel.textContent = `${Math.round(currentZoom * 100)}%`;
		};

		async function handleFileSelect(files) {
			fileListContainer.innerHTML = "";
			loadedFiles.clear();
			Array.from(files).forEach((file) => {
				const lower = file.name.toLowerCase();
				if (lower.endsWith(".md") || lower.endsWith(".markdown") || lower.endsWith(".txt")) {
					loadedFiles.set(file.name, { file: file, handle: null });
					renderFileListItem(file.name);
				}
			});
			if (loadedFiles.size === 0) {
				fileListContainer.innerHTML = '<div class="p-4 text-center text-xs text-red-500">No Markdown or text files found.</div>';
			} else {
				document.body.classList.remove('sidebar-collapsed');
				localStorage.setItem('sidebar_collapsed', 'false');
				const docsPanel = document.getElementById("documents-panel");
				if (docsPanel) docsPanel.classList.remove("collapsed");
				if (loadedFiles.size === 1) {
					const firstBtn = fileListContainer.querySelector('.file-item');
					if (firstBtn) firstBtn.click();
				}
			}
		}

		function renderFileListItem(name) {
			const btn = document.createElement("button");
			btn.className = "file-item";
			const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
			icon.setAttribute("class", "w-4 h-4 shrink-0 text-[var(--text-tertiary)]");
			icon.setAttribute("fill", "currentColor");
			icon.setAttribute("viewBox", "0 0 20 20");
			const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
			path.setAttribute("d", "M4 4a2 2 0 012-2h4.586A1 1 0 0111.293 2.707l2 2A1 1 0 0113.586 6H16a2 2 0 012 2v8a2 2 0 01-2 2H6a2 2 0 01-2-2V4z");
			icon.appendChild(path);
			const label = document.createElement("span");
			label.className = "truncate";
			label.textContent = name;
			btn.append(icon, label);
			btn.onclick = () => displayFile(name, btn);
			fileListContainer.appendChild(btn);
		}

		function cleanMarkdownQuotesAndBackticks(text) {
			if (typeof text !== "string") return text;
			let t = text.trim();
			let changed = true;
			while (changed) {
				changed = false;
				if (t.startsWith('"') && t.endsWith('"')) {
					t = t.slice(1, -1).trim();
					changed = true;
				}
				if (t.startsWith('```') && t.endsWith('```')) {
					const inner = t.slice(3, -3);
					// Only unwrap if there is no intermediate closing fence (otherwise the doc
					// simply starts and ends with separate code blocks).
					const hasInnerClose = /\n[ \t]*```[ \t]*(?:\n|$)/.test(inner);
					if (!hasInnerClose) {
						t = inner.trim();
						const firstNewLine = t.indexOf('\n');
						if (firstNewLine !== -1) {
							const firstLine = t.slice(0, firstNewLine).trim();
							if (/^[a-zA-Z0-9_-]+$/.test(firstLine)) {
								t = t.slice(firstNewLine + 1).trim();
							}
						}
						changed = true;
					}
				}
			}
			return t;
		}

		async function displayFile(name, element) {
			const item = loadedFiles.get(name);
			if (!item) return;

			let file, handle;
			if (item.handle !== undefined) {
				file = item.file;
				handle = item.handle;
			} else {
				file = item;
				handle = null;
			}

			let text = await (file.text ? file.text() : readFileAsText(file));
			text = cleanMarkdownQuotesAndBackticks(text);
			currentFileName = name;
			currentFileHandle = handle;

			// Toggle Reload and Overwrite buttons based on whether we have a file handle
			const reloadBtn = document.getElementById("reload-btn");
			const overwriteBtn = document.getElementById("overwrite-btn");
			if (handle) {
				if (reloadBtn) reloadBtn.classList.remove("hidden");
				if (overwriteBtn) overwriteBtn.classList.remove("hidden");
			} else {
				if (reloadBtn) reloadBtn.classList.add("hidden");
				if (overwriteBtn) overwriteBtn.classList.add("hidden");
			}

			// Parse embedded comments if present
			if (window.MdvComments) {
				const parsed = MdvComments.parseFromMarkdown(text);
				text = parsed.markdown;
				MdvComments.setComments(parsed.comments);
			}

			document.querySelectorAll(".file-item").forEach((el) => el.classList.remove("active"));
			if (element) element.classList.add("active");

			// Initialize editor with current text and render once
			initEditor(text);
			if (window.innerWidth < 1024) {
				isEditing = false;
				updateViewMode();
			} else {
				updatePreview();
			}
			updateTabTitle();

			if (window.innerWidth < 768 && document.body.classList.contains("mobile-sidebar-active")) toggleSidebar();
		}

		function updateViewMode() {
			if (isEditing) {
				contentArea.classList.add("hidden");
				editorContainer.classList.remove("hidden");
				toggleText.textContent = "View";
				toggleEditBtn.style.background = "var(--accent)";
				toggleEditBtn.style.color = "#fff";
				toggleEditBtn.style.borderColor = "var(--accent)";
				if (editor) {
					editor.requestMeasure();
					requestAnimationFrame(() => {
						if (editor) editor.requestMeasure();
					});
				}
			} else {
				contentArea.classList.remove("hidden");
				editorContainer.classList.add("hidden");
				toggleText.textContent = "Edit";
				toggleEditBtn.style.background = "";
				toggleEditBtn.style.color = "";
				toggleEditBtn.style.borderColor = "";
				if (previewDirty) {
					updatePreview();
				}
			}
		}

		toggleEditBtn.onclick = () => {
			isEditing = !isEditing;
			updateViewMode();
		};

		window.addEventListener('resize', () => {
			if (isEditing && editor) editor.requestMeasure();
		});



		function readFileAsText(file) {
			return new Promise((resolve) => {
				const reader = new FileReader();
				reader.onload = (e) => resolve(e.target.result);
				reader.readAsText(file);
			});
		}

		async function openDirectoryPicker() {
			try {
				const dirHandle = await window.showDirectoryPicker();
				fileListContainer.innerHTML = "";
				loadedFiles.clear();
				for await (const entry of dirHandle.values()) {
					if (entry.kind === "file" && (entry.name.toLowerCase().endsWith(".md") || entry.name.toLowerCase().endsWith(".markdown") || entry.name.toLowerCase().endsWith(".txt"))) {
						const file = await entry.getFile();
						loadedFiles.set(entry.name, { file: file, handle: entry });
						renderFileListItem(entry.name);
					}
				}
				if (loadedFiles.size === 0) {
					fileListContainer.innerHTML = '<div class="p-4 text-center text-xs text-red-500">No Markdown or text files found.</div>';
				} else {
					document.body.classList.remove('sidebar-collapsed');
					localStorage.setItem('sidebar_collapsed', 'false');
					const docsPanel = document.getElementById("documents-panel");
					if (docsPanel) docsPanel.classList.remove("collapsed");
					if (loadedFiles.size === 1) {
						const firstBtn = fileListContainer.querySelector('.file-item');
						if (firstBtn) firstBtn.click();
					}
				}
			} catch (e) {
				if (e.name !== "AbortError") console.error(e);
			}
			closeOpenDropdown();
		}

		async function openFilePickerFS() {
			try {
				const fileHandles = await window.showOpenFilePicker({
					multiple: true,
					types: [
						{
							description: 'Markdown and Text Files',
							accept: {
								'text/markdown': ['.md', '.markdown'],
								'text/plain': ['.txt']
							}
						}
					]
				});
				fileListContainer.innerHTML = "";
				loadedFiles.clear();
				for (const handle of fileHandles) {
					const file = await handle.getFile();
					loadedFiles.set(handle.name, { file: file, handle: handle });
					renderFileListItem(handle.name);
				}
				if (loadedFiles.size === 0) {
					fileListContainer.innerHTML = '<div class="p-4 text-center text-xs text-red-500">No Markdown or text files found.</div>';
				} else {
					document.body.classList.remove('sidebar-collapsed');
					localStorage.setItem('sidebar_collapsed', 'false');
					const docsPanel = document.getElementById("documents-panel");
					if (docsPanel) docsPanel.classList.remove("collapsed");
					if (loadedFiles.size === 1) {
						const firstBtn = fileListContainer.querySelector('.file-item');
						if (firstBtn) firstBtn.click();
					}
				}
			} catch (e) {
				if (e.name !== "AbortError") console.error(e);
			}
			closeOpenDropdown();
		}

		window.reloadFile = async function () {
			if (!currentFileName || !currentFileHandle) return;
			try {
				const file = await currentFileHandle.getFile();
				let text = await (file.text ? file.text() : readFileAsText(file));

				if (window.MdvComments) {
					const parsed = MdvComments.parseFromMarkdown(text);
					text = parsed.markdown;
					MdvComments.setComments(parsed.comments);
				}

				if (editor) {
					const transaction = editor.state.update({
						changes: { from: 0, to: editor.state.doc.length, insert: text }
					});
					editor.dispatch(transaction);
				} else {
					initEditor(text);
				}
				updatePreview();

				const item = loadedFiles.get(currentFileName);
				if (item) {
					item.file = file;
				}

				if (window.MdvComments && typeof window.MdvComments.toast === "function") {
					window.MdvComments.toast("File reloaded");
				} else {
					alert("File reloaded");
				}
			} catch (e) {
				console.error("Failed to reload file:", e);
				alert("Failed to reload file from disk. Please make sure the app has permissions.");
			}
		};

		window.overwriteOriginalFile = async function () {
			if (!currentFileName || !currentFileHandle) return;
			try {
				if (!editor) return;
				let content = editor.state.doc.toString();

				if (window.MdvComments) {
					const commentsList = MdvComments.getComments();
					if (commentsList && commentsList.length > 0) {
						const START_TAG = "<!-- mdv-comments:start -->";
						const END_TAG = "<!-- mdv-comments:end -->";
						content = content.trimEnd() + "\n\n" +
							START_TAG + "\n" +
							JSON.stringify(commentsList, null, 2) + "\n" +
							END_TAG + "\n";
					}
				}

				const writable = await currentFileHandle.createWritable();
				await writable.write(content);
				await writable.close();

				const file = await currentFileHandle.getFile();
				loadedFiles.set(currentFileName, { file: file, handle: currentFileHandle });

				if (window.MdvComments && typeof window.MdvComments.toast === "function") {
					window.MdvComments.toast("Changes saved directly");
				} else {
					alert("Changes saved directly");
				}
			} catch (e) {
				console.error("Failed to overwrite file:", e);
				alert("Failed to save changes back to disk. Please verify write permissions.");
			}
		};

		openBtn.onclick = async () => {
			if (vscodeHost) {
				vscodeHost.send('openFile');
			} else if (isFileSystemApiSupported) {
				await openDirectoryPicker();
			} else {
				fileInput.click();
			}
		};

		const openChevron = document.getElementById("open-chevron-btn");
		const openMenu = document.getElementById("open-dropdown-menu");
		const openWrapper = document.getElementById("open-dropdown-wrapper");

		if (!isFileSystemApiSupported) {
			if (openChevron) openChevron.classList.add("hidden");
			openBtn.classList.add("single-btn");
		}

		function measureOpenMenu() {
			const prevVisible = openMenu.classList.contains("visible");
			const prevVisibility = openMenu.style.visibility;
			if (!prevVisible) {
				openMenu.style.visibility = "hidden";
				openMenu.classList.add("visible");
			}
			const width = openMenu.offsetWidth || 180;
			const height = openMenu.offsetHeight || 0;
			if (!prevVisible) {
				openMenu.classList.remove("visible");
				openMenu.style.visibility = prevVisibility;
			}
			return { width, height };
		}

		function positionOpenMenu() {
			if (!openChevron || !openMenu) return;
			const r = openChevron.getBoundingClientRect();
			const vw = window.innerWidth;
			const vh = window.innerHeight;
			const { width: measuredWidth, height } = measureOpenMenu();

			const width = Math.min(Math.max(measuredWidth, 180), vw - 16);
			openMenu.style.width = `${width}px`;

			let left = r.right - width;
			if (left < 8) left = 8;
			if (left + width > vw - 8) left = Math.max(8, vw - width - 8);

			let top = r.bottom + 4;
			if (top + height > vh - 8 && r.top - height - 4 > 8) {
				top = r.top - height - 4;
			}

			openMenu.style.position = "fixed";
			openMenu.style.top = `${top}px`;
			openMenu.style.left = `${left}px`;
		}

		function openOpenMenu() {
			if (window.MdvComments && typeof window.MdvComments.closeSaveDropdown === "function") {
				window.MdvComments.closeSaveDropdown();
			}
			if (openMenu.parentNode !== document.body) {
				document.body.appendChild(openMenu);
			}
			positionOpenMenu();
			openMenu.classList.add("visible");
			if (openChevron) openChevron.setAttribute("aria-expanded", "true");
		}

		function closeOpenDropdown() {
			if (openMenu) {
				openMenu.classList.remove("visible");
				openMenu.style.width = "";
				if (openWrapper && openMenu.parentNode !== openWrapper) {
					openWrapper.appendChild(openMenu);
				}
			}
			if (openChevron) openChevron.setAttribute("aria-expanded", "false");
		}
		window.closeOpenDropdown = closeOpenDropdown;

		function toggleOpenDropdown(e) {
			e.stopPropagation();
			if (openMenu && openMenu.classList.contains("visible")) {
				closeOpenDropdown();
			} else {
				openOpenMenu();
			}
		}

		if (openChevron) {
			openChevron.addEventListener("click", toggleOpenDropdown);

			let openTouchHandled = false;
			openChevron.addEventListener("touchend", (e) => {
				e.preventDefault();
				if (!openTouchHandled) {
					openTouchHandled = true;
					toggleOpenDropdown(e);
					setTimeout(() => { openTouchHandled = false; }, 300);
				}
			});

			openChevron.addEventListener("keydown", (e) => {
				if (e.key === "Enter" || e.key === " ") {
					e.preventDefault();
					toggleOpenDropdown(e);
				}
			});
		}

		document.addEventListener("click", (e) => {
			if (openMenu && !openMenu.contains(e.target) && openChevron && !openChevron.contains(e.target)) {
				closeOpenDropdown();
			}
		});

		document.addEventListener("keydown", (e) => {
			if (e.key === "Escape") closeOpenDropdown();
		});

		if (pasteBtn) {
			pasteBtn.onclick = async () => {
				try {
					if (!navigator.clipboard || !window.isSecureContext) {
						throw new Error('Clipboard API unavailable');
					}
					let text = await navigator.clipboard.readText();
					if (text !== undefined && text !== null) {
						// Parse embedded comments if present
						if (window.MdvComments) {
							const parsed = MdvComments.parseFromMarkdown(text);
							text = parsed.markdown;
							MdvComments.setComments(parsed.comments);
							saveMdvState();
						}
						text = cleanMarkdownQuotesAndBackticks(text);
						if (!editor) {
							initEditor(text);
						} else {
							const transaction = editor.state.update({
								changes: { from: 0, to: editor.state.doc.length, insert: text },
								selection: { anchor: text.length }
							});
							editor.dispatch(transaction);
						}

						if (!editor.hasFocus) {
							setTimeout(() => editor.focus(), 10);
						}
						updatePreview();
					}
				} catch (err) {
					console.error('Failed to read clipboard contents: ', err);
					alert("Use Ctrl+V / Cmd+V to paste");
				}
			};
		}

		fileInput.onchange = (e) => handleFileSelect(e.target.files);



		// ── Sidebar Panel Toggle & Resize ──────────────────
		(function () {
			const sidebarEl = document.getElementById("sidebar");
			const panels = Array.from(sidebarEl.querySelectorAll(".sidebar-panel"));
			const resizers = Array.from(sidebarEl.querySelectorAll(".sidebar-resizer"));

			// Toggle panel collapse (Outline panel is always expanded)
			panels.forEach(panel => {
				if (panel.id === "outline-panel") return;
				const header = panel.querySelector(".sidebar-panel-header");
				if (header) {
					header.addEventListener("click", (e) => {
						const isCollapsed = panel.classList.toggle("collapsed");
						if (isCollapsed) {
							panel.style.flex = "";
						}
					});
				}
			});

			// Resizer drag logic
			let activeResizer = null;
			let resizerAbove = null;
			let resizerBelow = null;
			let startY = 0;
			let startAboveH = 0;
			let startBelowH = 0;

			function getExpandedNeighbors(resizerEl) {
				let above = null, below = null;
				let prev = resizerEl.previousElementSibling;
				while (prev) {
					if (prev.classList.contains('sidebar-panel') && !prev.classList.contains('collapsed')) {
						above = prev; break;
					}
					prev = prev.previousElementSibling;
				}
				let next = resizerEl.nextElementSibling;
				while (next) {
					if (next.classList.contains('sidebar-panel') && !next.classList.contains('collapsed')) {
						below = next; break;
					}
					next = next.nextElementSibling;
				}
				return { above, below };
			}

			resizers.forEach(r => {
				r.addEventListener("pointerdown", (e) => {
					const neighbors = getExpandedNeighbors(r);
					if (!neighbors.above || !neighbors.below) return;
					activeResizer = r;
					resizerAbove = neighbors.above;
					resizerBelow = neighbors.below;
					startY = e.clientY;
					startAboveH = resizerAbove.getBoundingClientRect().height;
					startBelowH = resizerBelow.getBoundingClientRect().height;
					document.body.style.cursor = "ns-resize";
					document.body.classList.add("select-none");
					e.preventDefault();
				});
			});

			document.addEventListener("pointermove", (e) => {
				if (!activeResizer) return;
				const delta = e.clientY - startY;
				const newAbove = Math.max(40, startAboveH + delta);
				const newBelow = Math.max(40, startBelowH - delta);
				resizerAbove.style.flex = `0 0 ${newAbove}px`;
				resizerBelow.style.flex = `0 0 ${newBelow}px`;
			});

			document.addEventListener("pointerup", () => {
				if (activeResizer) {
					activeResizer = null;
					resizerAbove = null;
					resizerBelow = null;
					document.body.style.cursor = "";
					document.body.classList.remove("select-none");
				}
			});
		})();

		window.resolveNewlines = function () {
			if (editor) {
				const currentText = editor.state.doc.toString();
				// Single-pass unescape so "\\n" becomes literal "\n" instead of backslash + newline.
				const newText = currentText.replace(/\\(u[0-9a-fA-F]{4}|n|r|t|"|\\)/g, (match, esc) => {
					if (esc === 'n') return '\n';
					if (esc === 'r') return '\r';
					if (esc === 't') return '\t';
					if (esc === '"') return '"';
					if (esc === '\\') return '\\';
					if (esc.startsWith('u')) return String.fromCharCode(parseInt(esc.slice(1), 16));
					return match;
				});
				if (currentText !== newText) {
					editor.dispatch({
						changes: { from: 0, to: currentText.length, insert: newText }
					});
				}
			}
		};

		window.copyEditorContents = function () {
			if (!editor) return;
			const text = editor.state.doc.toString();
			const toastMsg = 'Editor contents copied';
			if (navigator.clipboard && window.isSecureContext) {
				navigator.clipboard.writeText(text).then(() => {
					if (window.MdvComments && typeof window.MdvComments.toast === 'function') {
						window.MdvComments.toast(toastMsg);
					}
				}).catch(() => {
					fallbackCopy(text);
					if (window.MdvComments && typeof window.MdvComments.toast === 'function') {
						window.MdvComments.toast(toastMsg);
					}
				});
			} else {
				fallbackCopy(text);
				if (window.MdvComments && typeof window.MdvComments.toast === 'function') {
					window.MdvComments.toast(toastMsg);
				}
			}
		};

		function fallbackCopy(text) {
			const ta = document.createElement("textarea");
			ta.value = text;
			ta.style.position = "fixed";
			ta.style.left = "-9999px";
			document.body.appendChild(ta);
			ta.select();
			try { document.execCommand("copy"); } catch { /* silent */ }
			document.body.removeChild(ta);
		}

		// Initial setup
		initEditor(loadMdvState());
		updateViewMode();
		if (isEditing) {
			updatePreview();
		}
		updateTabTitle();

		// ── Iframe Embed Mode + Shared Sidebar Toggle ─────────────────────
		(function () {
			const urlParams = new URLSearchParams(window.location.search);
			const showChrome = urlParams.get('show_chrome') === '1';

			const isInsideFrame = window.parent && window.parent !== window;
			const iframeMode = isInsideFrame && !showChrome && !vscodeHost;

			if (iframeMode) {
				document.body.classList.add('iframe-mode');
			}

			const sidebarToggleBtn = document.getElementById('sidebar-toggle-btn');
			const sidebarEl = document.getElementById('sidebar');
			if (!sidebarToggleBtn || !sidebarEl) return;

			function updateToggleIcon(collapsed) {
				const collapseIcon = sidebarToggleBtn.querySelector('.icon-collapse');
				const expandIcon = sidebarToggleBtn.querySelector('.icon-expand');
				if (collapseIcon) collapseIcon.style.display = collapsed ? 'none' : 'block';
				if (expandIcon) expandIcon.style.display = collapsed ? 'block' : 'none';
				sidebarToggleBtn.title = collapsed ? 'Show sidebar' : 'Hide sidebar';
			}

			if (iframeMode) {
				let collapsed = true;
				sidebarEl.classList.add('iframe-sidebar-collapsed');
				updateToggleIcon(collapsed);

				sidebarToggleBtn.addEventListener('click', () => {
					collapsed = !collapsed;
					sidebarEl.classList.toggle('iframe-sidebar-collapsed', collapsed);
					updateToggleIcon(collapsed);
				});
			} else {
				if (localStorage.getItem('sidebar_collapsed') === 'true') {
					document.body.classList.add('sidebar-collapsed');
				}
				sidebarToggleBtn.onclick = () => {
					if (window.innerWidth < 768) {
						toggleSidebar();
					} else {
						const collapsed = document.body.classList.toggle('sidebar-collapsed');
						localStorage.setItem('sidebar_collapsed', collapsed ? 'true' : 'false');
					}
				};
			}
		})();
