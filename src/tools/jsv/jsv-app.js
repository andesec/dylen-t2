		const { EditorView, basicSetup, javascript, json, foldGutter, foldKeymap, foldService, keymap, HighlightStyle, syntaxHighlighting, tags } = window.CM_JS;
		const vscodeHost = typeof dylenEditorHost === 'undefined' ? null : dylenEditorHost;
		if (vscodeHost) {
			document.body.classList.add('ide-editor');
			document.querySelector('.app-header h1').textContent = 'JSON Viewer';
		}
		const fileListContainer = document.getElementById("file-list");
		const editorContainer = document.getElementById("editor-container");
		const treeContainer = document.getElementById("tree-container");
		const treeRoot = document.getElementById("json-tree-root");
		const treeMobile = document.getElementById("json-tree-mobile");
		const editorEl = document.getElementById("editor");
		const toggleViewBtn = document.getElementById("toggle-view-btn");
		const toggleText = document.getElementById("toggle-text");
		const downloadBtn = document.getElementById("download-btn");
		const saveChevronBtn = document.getElementById("save-chevron-btn");
		const saveDropdownMenu = document.getElementById("save-dropdown-menu");
		const copyToast = document.getElementById("copy-toast");
		const sourceBtn = document.getElementById("source-view-btn");
		const sidebar = document.getElementById("sidebar");

		const openBtn = document.getElementById("open-btn");
		const pasteBtn = document.getElementById("paste-btn");
		const newBtn = document.getElementById("new-btn");
		const fileInput = document.getElementById("file-input");

		if (pasteBtn) {
			pasteBtn.onclick = async () => {
				try {
					if (!navigator.clipboard || !window.isSecureContext) {
						throw new Error('Clipboard API unavailable');
					}
					const text = normalizePastedText(await navigator.clipboard.readText());
					if (text !== undefined && text !== null) {
						if (!editor) {
							initEditor(text, isJsonFile() ? "json" : "javascript");
						} else {
							const transaction = editor.state.update({
								changes: { from: 0, to: editor.state.doc.length, insert: text },
								selection: { anchor: text.length }
							});
							editor.dispatch(transaction);
							setTimeout(() => editor.focus(), 10);
						}

						toast("Pasted from clipboard!");
					}
				} catch (err) {
					console.error('Failed to read clipboard contents: ', err);
					toast("Use Ctrl+V / Cmd+V to paste", 'error', 3000);
				}
			};
		}

		const toggleSidebar = () => {
			document.body.classList.toggle("mobile-sidebar-active");
		};

		let loadedFiles = new Map();
		let currentFileName = null;
		let editor = null;
		let sourceJSON = null; // Store the original JSON when in resolved view
		let viewMode = "editor"; // 'editor' or 'tree'
		let lineWrap = true;
		// ── Tree View (extracted to json-tree.js) ─────────────────────
		const treeView = window.createJsonTreeView({
			roots: [treeRoot, treeMobile],
			getEditor: () => editor,
			EditorView
		});

		const NON_JSON_TREE_HTML = '<div class="text-gray-400 p-8 text-center italic">Not currently showing tree for non-JSON content.</div>';
		function showNonJsonTreeMessage() {
			if (treeRoot) treeRoot.innerHTML = NON_JSON_TREE_HTML;
			if (treeMobile) treeMobile.innerHTML = NON_JSON_TREE_HTML;
		}
		function debouncedBuildTree(text) { treeView.debouncedBuildTree(text); }
		function buildTree(text) { treeView.buildTree(text); }

		// ── Two-way sync state ─────────────────────────────────────────────
		let syncVersion = 0;           // Monotonically increasing counter
		let syncTargetOrigin = '*';     // Target origin for outbound messages
		let syncPendingChange = null;   // Pending contentChange payload
		let syncDebounceTimer = null;   // Debounce timer for contentChange
		let _syncLoadingContent = false; // True while loadContent is in flight
		let _streaming = false; // True while an appendContent stream is in progress
		const SYNC_DEBOUNCE_MS = 300;   // Debounce interval for contentChange

		// Helper: post message to parent with proper origin handling
		function syncPostMessage(payload) {
			try {
				window.parent?.postMessage(payload, syncTargetOrigin);
			} catch (e) {
				console.error('[jsv] syncPostMessage failed:', e);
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
					format: p.format,
					version: syncVersion,
					selection: p.selection
				});
			}
		}

		// Schedule a debounced contentChange post
		function syncScheduleChange(text, selection) {
			const format = currentFileName?.toLowerCase().endsWith('.json') ? 'json' : 'javascript';
			syncPendingChange = {
				text: text,
				filename: currentFileName || 'scratchpad.json',
				format: format,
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
					format: p.format,
					version: syncVersion,
					selection: p.selection
				});
			}, SYNC_DEBOUNCE_MS);
		}

		// Beforeunload: flush any pending changes
		window.addEventListener('beforeunload', () => {
			syncFlushImmediate();
			flushPendingSave();
		});

		// Dropdown handling
		const instanceDropdown = document.getElementById('instance-menu-dropdown');
		const instanceBtn = document.getElementById('instance-menu-btn');
		const toolsDropdown = document.getElementById('tools-menu-dropdown');
		const toolsBtn = document.getElementById('tools-menu-btn');

		function positionToolbarDropdown(menu, btn) {
			const r = btn.getBoundingClientRect();
			const vw = window.innerWidth;
			const width = menu.offsetWidth || 200;
			let left = r.left;
			if (left + width > vw - 8) left = Math.max(8, vw - width - 8);
			menu.style.position = 'fixed';
			menu.style.top = `${Math.round(r.bottom + 4)}px`;
			menu.style.left = `${Math.round(left)}px`;
			menu.style.zIndex = '1000';
		}

		instanceBtn.addEventListener('click', (e) => {
			e.stopPropagation();
			const isHidden = instanceDropdown.classList.contains('hidden');
			toolsDropdown.classList.add('hidden');
			if (isHidden) {
				instanceDropdown.classList.remove('hidden');
				positionToolbarDropdown(instanceDropdown, instanceBtn);
			} else {
				instanceDropdown.classList.add('hidden');
			}
		});

		toolsBtn.addEventListener('click', (e) => {
			e.stopPropagation();
			const isHidden = toolsDropdown.classList.contains('hidden');
			instanceDropdown.classList.add('hidden');
			if (isHidden) {
				toolsDropdown.classList.remove('hidden');
				positionToolbarDropdown(toolsDropdown, toolsBtn);
			} else {
				toolsDropdown.classList.add('hidden');
			}
		});

		// Close toolbar dropdowns after picking an action or pressing Escape.
		toolsDropdown.addEventListener('click', (e) => {
			if (e.target.closest('button, a')) toolsDropdown.classList.add('hidden');
		});
		instanceDropdown.addEventListener('click', (e) => {
			if (e.target.closest('button, a')) instanceDropdown.classList.add('hidden');
		});
		document.addEventListener('keydown', (e) => {
			if (e.key === 'Escape') {
				toolsDropdown.classList.add('hidden');
				instanceDropdown.classList.add('hidden');
			}
		});

		// Save dropdown handling
		function positionSaveDropdown() {
			if (window.innerWidth >= 768) {
				saveDropdownMenu.style.position = '';
				saveDropdownMenu.style.top = '';
				saveDropdownMenu.style.left = '';
				return;
			}
			const r = saveChevronBtn.getBoundingClientRect();
			const vw = window.innerWidth;
			const width = saveDropdownMenu.offsetWidth || 220;
			let left = r.right - width;
			if (left < 8) left = 8;
			if (left + width > vw) left = Math.max(8, vw - width - 8);
			saveDropdownMenu.style.position = 'fixed';
			saveDropdownMenu.style.top = `${r.bottom + 4}px`;
			saveDropdownMenu.style.left = `${left}px`;
		}

		saveChevronBtn.addEventListener('click', (e) => {
			e.stopPropagation();
			positionSaveDropdown();
			saveDropdownMenu.classList.toggle('visible');
			instanceDropdown.classList.add('hidden');
			toolsDropdown.classList.add('hidden');
		});

		window.addEventListener('click', (e) => {
			if (!e.target.closest('#dropdown-instance')) {
				instanceDropdown.classList.add('hidden');
			}
			if (!e.target.closest('#dropdown-tools')) {
				toolsDropdown.classList.add('hidden');
			}
			if (!e.target.closest('#save-dropdown-wrapper')) {
				saveDropdownMenu.classList.remove('visible');
			}
		});
		const JSV_STORAGE_KEY = window.name && window.name.startsWith('tab_')
			? `jsv_state_${window.name}`
			: 'jsv_state_default';

		let currentInstance = 0;
		let instances = [
			{ content: "", fileName: "scratchpad-1.json" },
			{ content: "", fileName: "scratchpad-2.json" },
			{ content: "", fileName: "scratchpad-3.json" }
		];

		function loadJsvState() {
			if (vscodeHost) return;
			try {
				const stored = localStorage.getItem(JSV_STORAGE_KEY);
				if (stored) {
					const data = JSON.parse(stored);
					if (data.instances) instances = data.instances;
					if (data.currentInstance !== undefined) currentInstance = data.currentInstance;
				}
			} catch (e) { }
		}

		function saveJsvState() {
			if (vscodeHost) return;
			try {
				localStorage.setItem(JSV_STORAGE_KEY, JSON.stringify({
					instances: instances,
					currentInstance: currentInstance
				}));
			} catch (e) { }
		}

		function extractStringValue(val) {
			if (val === null || val === undefined) return null;
			if (typeof val === 'string') {
				const s = val.trim();
				return s.length > 0 ? s : null;
			}
			if (typeof val === 'number' || typeof val === 'boolean') {
				return String(val).trim();
			}
			if (typeof val === 'object') {
				const objKeys = ['header', 'title', 'chapter', 'main', 'name', 'text', 'heading', 'label'];
				for (const k of objKeys) {
					if (typeof val[k] === 'string' && val[k].trim()) {
						return val[k].trim();
					}
				}
			}
			return null;
		}

		function deriveJsonTitle(text) {
			if (!text || typeof text !== 'string') return null;
			const trimmed = text.trim();
			if (!trimmed) return null;

			const candidateKeys = ['header', 'title', 'chapter', 'main'];

			// 1. Try standard JSON parse
			let data = null;
			try {
				data = JSON.parse(trimmed);
			} catch (e) {
				// 2. Try safeJsonParse from json-repair.js
				try {
					if (window.JsonRepair && typeof window.JsonRepair.safeJsonParse === 'function') {
						data = window.JsonRepair.safeJsonParse(trimmed);
					}
				} catch (e2) { }
			}

			if (data && typeof data === 'object') {
				const target = Array.isArray(data) ? data[0] : data;
				if (target && typeof target === 'object') {
					for (const key of candidateKeys) {
						if (key in target) {
							const extracted = extractStringValue(target[key]);
							if (extracted) {
								return extracted.length > 40 ? extracted.substring(0, 40) + '...' : extracted;
							}
						}
					}
				}
			}

			// 3. Fallback regex scan in exact sequence for in-progress typing / malformed syntax
			for (const key of candidateKeys) {
				const re = new RegExp(`["']?${key}["']?\\s*:\\s*["']?([^"',\r\n\\[\\]\\{\\}]+)["']?`, 'i');
				const match = trimmed.match(re);
				if (match && match[1]) {
					const val = match[1].trim();
					if (val) {
						return val.length > 40 ? val.substring(0, 40) + '...' : val;
					}
				}
			}

			return null;
		}

		function updateTabTitle() {
			// Title derivation parses the whole document; it runs once when a stream ends.
			if (_streaming) return;
			const text = editor ? editor.state.doc.toString() : "";
			const derived = deriveJsonTitle(text);
			let title = derived || currentFileName || "scratchpad.json";

			document.title = title;
			if (window.parent && window.parent !== window) {
				syncPostMessage({ type: 'titleChange', title: title, version: syncVersion });
			}
		}
		window.updateTabTitle = updateTabTitle;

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
			const charCount = text.length;
			const fileName = currentFileName || 'scratchpad.json';

			const parts = [];
			parts.push(fileName);
			parts.push(formatSize(bytes));
			parts.push(charCount.toLocaleString() + ' char' + (charCount !== 1 ? 's' : ''));

			el.textContent = parts.join(' · ');
		}
		window.updateFooterInfo = updateFooterInfo;

		// Title, footer and persistence each walk the whole document, so rapid edits
		// and stream chunks coalesce them into a single trailing update.
		const CHROME_UPDATE_DELAY_MS = 250;
		let chromeUpdateTimer = null;
		let chromeSavePending = false;

		function flushPendingSave() {
			if (!chromeSavePending) return;
			chromeSavePending = false;
			saveJsvState();
		}

		function flushChromeUpdate() {
			clearTimeout(chromeUpdateTimer);
			chromeUpdateTimer = null;
			flushPendingSave();
			updateTabTitle();
			updateFooterInfo();
		}

		function scheduleChromeUpdate(options = {}) {
			if (options.save) chromeSavePending = true;
			clearTimeout(chromeUpdateTimer);
			chromeUpdateTimer = setTimeout(flushChromeUpdate, CHROME_UPDATE_DELAY_MS);
		}

		window.addEventListener('pagehide', flushPendingSave);

		loadJsvState();

		function isJsonFile(name = currentFileName) {
			return !name || name.toLowerCase().endsWith(".json");
		}

		const themeHighlightStyle = HighlightStyle.define([
			{ tag: tags.keyword, color: "var(--code-keyword)" },
			{ tag: tags.operatorKeyword, color: "var(--code-keyword)" },
			{ tag: tags.propertyName, color: "var(--code-property)" },
			{ tag: tags.definition(tags.propertyName), color: "var(--code-property)" },
			{ tag: [tags.name, tags.deleted, tags.character, tags.macroName], color: "var(--code-property)" },
			{ tag: [tags.function(tags.variableName), tags.function(tags.propertyName), tags.labelName], color: "var(--code-function)" },
			{ tag: [tags.color, tags.constant(tags.name), tags.standard(tags.name)], color: "var(--code-number)" },
			{ tag: [tags.definition(tags.name), tags.separator], color: "var(--code-punctuation)" },
			{ tag: [tags.typeName, tags.className, tags.changed, tags.annotation, tags.modifier, tags.self, tags.namespace], color: "var(--code-class-name)" },
			{ tag: tags.number, color: "var(--code-number)" },
			{ tag: [tags.operator, tags.url, tags.escape, tags.regexp, tags.link, tags.special(tags.string)], color: "var(--code-operator)" },
			{ tag: [tags.meta, tags.comment, tags.lineComment, tags.blockComment], color: "var(--code-comment)" },
			{ tag: tags.strong, fontWeight: "bold" },
			{ tag: tags.emphasis, fontStyle: "italic" },
			{ tag: tags.strikethrough, textDecoration: "line-through" },
			{ tag: tags.link, color: "var(--code-comment)", textDecoration: "underline" },
			{ tag: tags.heading, fontWeight: "bold", color: "var(--code-property)" },
			{ tag: [tags.atom, tags.bool, tags.special(tags.variableName)], color: "var(--code-boolean)" },
			{ tag: tags.null, color: "var(--code-null)" },
			{ tag: [tags.processingInstruction, tags.string, tags.inserted], color: "var(--code-string)" },
			{ tag: [tags.bracket, tags.brace, tags.squareBracket, tags.punctuation], color: "var(--code-punctuation)" },
			{ tag: tags.invalid, color: "var(--danger)" }
		]);

		function isDarkMode() {
			const mode = document.documentElement.getAttribute('data-mode');
			if (mode === 'dark') return true;
			if (mode === 'light') return false;
			return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
		}

		function buildEditorThemeExtensions(isDark) {
			return [
				syntaxHighlighting(themeHighlightStyle),
				EditorView.theme({
					"&": {
						height: "100%",
						fontSize: "var(--editor-font-size)",
						fontFamily: "var(--font-mono)",
						backgroundColor: "var(--bg-content, var(--bg-root))",
						color: "var(--text-primary)"
					},
					".cm-scroller": { overflow: "auto", fontFamily: "var(--font-mono)" },
					".cm-content": { fontWeight: "400 !important", fontFamily: "var(--font-mono) !important" },
					".cm-line": { fontWeight: "400 !important", fontFamily: "var(--font-mono) !important" },
					".cm-gutters": {
						backgroundColor: "var(--bg-content, var(--bg-root))",
						borderRightColor: "var(--border-subtle)",
						color: "var(--text-tertiary)"
					},
					".cm-activeLineGutter": { backgroundColor: "var(--bg-surface-hover)" },
					".cm-activeLine": { backgroundColor: "var(--bg-surface-hover)" },
					".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--accent)", borderLeftWidth: "2px" },
					"&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground": {
						backgroundColor: isDark ? "rgb(79, 70, 229) !important" : "rgb(199, 210, 254) !important"
					},
					".cm-content ::selection": {
						backgroundColor: isDark ? "rgb(79, 70, 229) !important" : "rgb(199, 210, 254) !important",
						color: isDark ? "rgb(255, 255, 255) !important" : "rgb(15, 23, 42) !important"
					},
					".cm-panels": { backgroundColor: "var(--bg-surface-raised)", color: "var(--text-primary)" },
					".cm-searchMatch": { backgroundColor: "var(--accent-muted)", outline: "1px solid var(--accent)" }
				}, { dark: isDark })
			];
		}

		let _jsvEditorResizeObserver = null;
		function setupEditorResizeObserver() {
			if (_jsvEditorResizeObserver) return;
			if (typeof ResizeObserver === "function") {
				_jsvEditorResizeObserver = new ResizeObserver(() => {
					if (editor && editorContainer && !editorContainer.classList.contains("hidden")) {
						editor.requestMeasure();
					}
				});
				if (editorEl) _jsvEditorResizeObserver.observe(editorEl);
				if (editorContainer) _jsvEditorResizeObserver.observe(editorContainer);
			}
		}

		if (document.fonts && typeof document.fonts.ready?.then === "function") {
			document.fonts.ready.then(() => {
				if (editor) editor.requestMeasure();
			});
		}

		window.addEventListener("focus", () => {
			if (editor) editor.requestMeasure();
		});

		window.addEventListener("resize", () => {
			if (editor) editor.requestMeasure();
		});

		// High-performance bracket fold service to ensure all { and [ fold handles display reliably
		const bracketFoldService = foldService ? foldService.of((state, lineStart, lineEnd) => {
			const line = state.doc.lineAt(lineStart);
			const text = line.text;

			let bracketPos = -1;
			let openChar = "";
			let closeChar = "";
			let inString = false;
			let stringChar = "";

			for (let i = 0; i < text.length; i++) {
				const ch = text[i];
				if (inString) {
					if (ch === "\\") { i++; continue; }
					if (ch === stringChar) { inString = false; }
				} else {
					if (ch === '"' || ch === "'" || ch === '`') {
						inString = true;
						stringChar = ch;
					} else if (ch === "{" || ch === "[") {
						bracketPos = line.from + i;
						openChar = ch;
						closeChar = ch === "{" ? "}" : "]";
					}
				}
			}

			if (bracketPos === -1) return null;

			const docLength = state.doc.length;
			let depth = 1;
			inString = false;
			stringChar = "";

			const iter = state.doc.iterRange(bracketPos + 1, docLength);
			let curPos = bracketPos + 1;

			while (!iter.next().done) {
				const chunk = iter.value;
				if (!chunk) continue;
				for (let j = 0; j < chunk.length; j++) {
					const ch = chunk[j];
					const pos = curPos + j;
					if (inString) {
						if (ch === "\\") { j++; continue; }
						if (ch === stringChar) { inString = false; }
					} else {
						if (ch === '"' || ch === "'" || ch === '`') {
							inString = true;
							stringChar = ch;
						} else if (ch === openChar) {
							depth++;
						} else if (ch === closeChar) {
							depth--;
							if (depth === 0) {
								if (pos > lineEnd) {
									return { from: bracketPos + 1, to: pos };
								}
								return null;
							}
						}
					}
				}
				curPos += chunk.length;
			}

			return null;
		}) : [];

		// Initialize CodeMirror
		function initEditor(initialValue, language = (isJsonFile() ? "json" : "javascript"), readOnly = false) {
			let currentDoc;
			if (initialValue !== undefined && initialValue !== null) {
				currentDoc = initialValue;
			} else if (editor) {
				currentDoc = editor.state.doc.toString();
			} else {
				currentDoc = "";
			}
			if (editor) {
				editor.destroy();
			}
			const isDark = isDarkMode();
			const isJson = language === "json" || (!language && isJsonFile());
			const langExtension = isJson ? json() : javascript();
			const extensions = [
				basicSetup,
				bracketFoldService,
				langExtension,
				...buildEditorThemeExtensions(isDark),
				keymap.of(foldKeymap),
				keymap.of([{
					key: 'Tab',
					run: (view) => {
						const { state } = view;
						const { from, to } = state.selection.main;
						const fromLine = state.doc.lineAt(from);
						const toLine = state.doc.lineAt(to);
						if (fromLine.number !== toLine.number || !state.selection.main.empty) {
							const changes = [];
							for (let i = fromLine.number; i <= toLine.number; i++) {
								const line = state.doc.line(i);
								changes.push({ from: line.from, insert: '\t' });
							}
							view.dispatch({ changes, userEvent: 'input.indent' });
							return true;
						}
						view.dispatch(state.update(state.replaceSelection('\t'), { scrollIntoView: true, userEvent: 'input' }));
						return true;
					},
					shift: (view) => {
						const { state } = view;
						const { from, to } = state.selection.main;
						const fromLine = state.doc.lineAt(from);
						const toLine = state.doc.lineAt(to);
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
						return true;
					}
				}]),
				EditorView.editable.of(!readOnly),
				EditorView.domEventHandlers({
					paste(event, view) {
						const raw = event.clipboardData?.getData('text');
						if (typeof raw !== 'string') return false;
						const normalized = normalizePastedText(raw);
						if (normalized === raw) return false;
						event.preventDefault();
						const { from, to } = view.state.selection.main;
						view.dispatch({
							changes: { from, to, insert: normalized },
							selection: { anchor: from + normalized.length }
						});
						return true;
					}
				}),
				EditorView.updateListener.of((update) => {
					if (update.docChanged) {
						// Skip changes that originated from our own loadContent
						if (_syncLoadingContent) return;
						// Schedule a contentChange (debounced)
						const content = update.state.doc.toString();
						const sel = update.state.selection.main;
						const selection = { from: sel.from, to: sel.to };
						if (vscodeHost) {
							vscodeHost.send('edit', { before: update.startState.doc.toString(), text: content });
						} else {
							syncScheduleChange(content, selection);
						}
						instances[currentInstance].content = content;
						debouncedBuildTree(content);
						scheduleChromeUpdate({ save: true });
					}
				})
			];

			if (lineWrap) {
				extensions.push(EditorView.lineWrapping);
			}

			editor = new EditorView({
				doc: initialValue,
				extensions: extensions,
				parent: editorEl
			});

			updateTabTitle();
			updateFooterInfo();

			setupEditorResizeObserver();
			requestAnimationFrame(() => {
				if (editor) editor.requestMeasure();
			});

			if (!readOnly) {
				setTimeout(() => editor.focus(), 10);
			}
		}

		window.revertToSource = function () {
			if (sourceJSON !== null) {
				initEditor(sourceJSON, isJsonFile() ? "json" : "javascript", false);
				sourceJSON = null;
				sourceBtn.classList.add("hidden");
			}
		};

		function onJsvThemeUpdate() {
			if (editor) {
				const currentDoc = editor.state.doc.toString();
				initEditor(currentDoc, isJsonFile() ? "json" : "javascript");
			}
		}
		window.addEventListener("themechange", onJsvThemeUpdate);
		window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", onJsvThemeUpdate);

		window.toggleWrap = function () {
			lineWrap = !lineWrap;
			const btn = document.getElementById("wrap-toggle-btn");
			if (btn) {
				btn.classList.toggle("active", lineWrap);
			}
			if (editor) {
				const currentDoc = editor.state.doc.toString();
				initEditor(currentDoc, isJsonFile() ? "json" : "javascript");
			}
		};

		window.switchInstance = function (index) {
			if (index === currentInstance) return;

			// Save current instance content
			if (editor) {
				instances[currentInstance].fileName = currentFileName;
			}

			// Switch to new instance
			currentInstance = index;
			currentFileName = instances[index].fileName;
			sourceJSON = null;
			sourceBtn.classList.add("hidden");

			// Update UI
			document.getElementById("instance-label").textContent = `JSON ${index + 1}`;
			document.querySelectorAll(".instance-btn").forEach(btn => {
				btn.classList.remove("bg-blue-100", "dark:bg-blue-900/30");
				if (parseInt(btn.dataset.instance) === index) {
					btn.classList.add("bg-blue-100", "dark:bg-blue-900/30");
				}
			});

			// Update file list selection
			document.querySelectorAll(".file-item").forEach(el => el.classList.remove("active", "bg-blue-100", "dark:bg-blue-900/30"));

			// Load new instance content
			const isJson = currentFileName.toLowerCase().endsWith(".json");
			initEditor(instances[index].content, isJson ? "json" : "javascript");
			updateTabTitle();

			if (isJson || !instances[index].content.trim() || instances[index].content.trim().startsWith("{") || instances[index].content.trim().startsWith("[")) {
				buildTree(instances[index].content);
			} else {
				showNonJsonTreeMessage();
			}
		};

		// Initialize wrap button state
		document.getElementById("wrap-toggle-btn").classList.add("active");

		async function handleFileSelect(files) {
			fileListContainer.innerHTML = "";
			loadedFiles.clear();
			Array.from(files).forEach((file) => {
				loadedFiles.set(file.name, file);
				renderFileListItem(file.name);
			});
			if (loadedFiles.size === 0) {
				fileListContainer.innerHTML = '<div class="text-gray-400 text-xs italic p-8 text-center">Open files to begin.</div>';
			} else {
				document.body.classList.remove('sidebar-collapsed');
				localStorage.setItem('sidebar_collapsed', 'false');
				const filesPanel = document.getElementById("files-panel");
				if (filesPanel) filesPanel.classList.remove("collapsed");
				if (loadedFiles.size === 1) {
					const firstBtn = fileListContainer.querySelector('.file-item');
					if (firstBtn) firstBtn.click();
				}
			}
		}

		function renderFileListItem(name) {
			const btn = document.createElement("button");
			btn.className = "file-item w-full text-left px-3 py-2 rounded-lg text-xs font-medium transition-all truncate text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-800";
			btn.textContent = name;
			btn.onclick = () => displayFile(name, btn);
			fileListContainer.appendChild(btn);
		}

		function cleanLiteralNewlinesIfJson(text, filename) {
			return window.JsonRepair.cleanLiteralNewlinesIfJson(text, filename);
		}

		// Single-pass escape resolver so "\\n" becomes literal "\n" instead of backslash + newline.
		function resolveEscapes(str) {
			return str.replace(/\\(u[0-9a-fA-F]{4}|n|r|t|"|'|\\)/g, (match, esc) => {
				if (esc === 'n') return '\n';
				if (esc === 'r') return '\r';
				if (esc === 't') return '\t';
				if (esc === '"') return '"';
				if (esc === "'") return "'";
				if (esc === '\\') return '\\';
				if (esc.startsWith('u')) return String.fromCharCode(parseInt(esc.slice(1), 16));
				return match;
			});
		}

		// Linear trim for whitespace and literal \n, \r, \t escape sequences (no regex backtracking).
		function trimEscapedWhitespace(str) {
			let start = 0;
			let end = str.length;
			const isWs = (ch) => ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\f' || ch === '\v';
			while (start < end) {
				if (isWs(str[start])) { start++; continue; }
				if (str[start] === '\\' && start + 1 < end) {
					const next = str[start + 1].toLowerCase();
					if (next === 'n' || next === 'r' || next === 't') { start += 2; continue; }
				}
				break;
			}
			while (end > start) {
				if (isWs(str[end - 1])) { end--; continue; }
				if (end - 2 >= start && str[end - 2] === '\\') {
					const next = str[end - 1].toLowerCase();
					if (next === 'n' || next === 'r' || next === 't') { end -= 2; continue; }
				}
				break;
			}
			return str.slice(start, end);
		}

		function normalizePastedText(text) {
			if (typeof text !== 'string') return text;
			let result = text.trim();
			if (!result) return result;

			let prev;
			do {
				prev = result;
				// Trim spaces, actual newlines, and literal newlines (\n, \r, \t)
				result = trimEscapedWhitespace(result);

				// 1. Handle markdown code fences
				const leadingFence = result.match(/^```(?:json|javascript|js|typescript|ts)?\s*/i);
				if (leadingFence) {
					result = result.slice(leadingFence[0].length);
					result = result.trimEnd();
					if (result.endsWith('```')) {
						result = result.slice(0, -3);
					}
					result = result.trim();
					continue;
				}

				// 2. Handle stringified double-quoted or single-quoted JS/JSON strings
				if ((result.startsWith('"') && result.endsWith('"')) || (result.startsWith("'") && result.endsWith("'"))) {
					try {
						if (result.startsWith('"')) {
							const parsed = JSON.parse(result);
							if (typeof parsed === 'string') {
								result = parsed;
								continue;
							}
						} else {
							const unescaped = resolveEscapes(result.slice(1, -1));
							result = unescaped;
							continue;
						}
					} catch (e) {
						if (result.length >= 2) {
							result = result.slice(1, -1);
						}
					}
				}
			} while (result !== prev);

			// One final trim of literal and actual whitespace/newlines
			result = trimEscapedWhitespace(result);
			return result;
		}

		async function displayFile(name, element) {
			const file = loadedFiles.get(name);
			const text = await (file.text ? file.text() : readFileAsText(file));
			currentFileName = name;
			sourceJSON = null; // Reset sourceJSON when a new file is displayed
			sourceBtn.classList.add("hidden"); // Hide source button

			const normalizedText = normalizePastedText(text);
			const cleanedText = cleanLiteralNewlinesIfJson(normalizedText, name);

			// Save to current instance
			instances[currentInstance].content = cleanedText;
			instances[currentInstance].fileName = name;

			document.querySelectorAll(".file-item").forEach((el) => el.classList.remove("active", "bg-blue-100", "dark:bg-blue-900/30"));
			if (element) element.classList.add("active", "bg-blue-100", "dark:bg-blue-900/30");

			if (window.innerWidth < 768 && document.body.classList.contains("mobile-sidebar-active")) toggleSidebar();

			const isJson = name.toLowerCase().endsWith(".json");
			initEditor(cleanedText, isJson ? "json" : "javascript");
			updateTabTitle();

			if (isJson || !cleanedText.trim() || cleanedText.trim().startsWith("{") || cleanedText.trim().startsWith("[")) {
				buildTree(cleanedText);
			} else {
				showNonJsonTreeMessage();
			}
		}

		function safeJsonParse(text) {
			return window.JsonRepair.safeJsonParse(text);
		}

		// tokenize and buildOffsetMap are now in json-repair.js

		// buildTree and renderNode are now in json-tree.js

		function copyToClipboard(text) {
			if (navigator.clipboard && window.isSecureContext) {
				navigator.clipboard.writeText(text).then(() => {
					toast("Copied!");
				}).catch(() => fallbackCopy(text));
			} else {
				fallbackCopy(text);
			}
		}

		window.prettify = () => {
			if (!editor) return;
			try {
				const content = editor.state.doc.toString();
				const parsed = safeJsonParse(content);
				const formatted = JSON.stringify(parsed, null, 2);
				editor.dispatch({
					changes: { from: 0, to: editor.state.doc.length, insert: formatted }
				});
			} catch (e) {
				alert("Only valid JSON (or almost valid JSON) can be prettified.");
			}
		};

		window.transform = (type) => {
			if (!editor) return;
			const content = editor.state.doc.toString();
			let result = "";
			try {
				if (type === "escapeJSON") {
					// If it's already wrapped in quotes and seems like a JSON string, don't double escape
					if (content.startsWith('"') && content.endsWith('"') && !content.includes("\n")) {
						result = content;
					} else {
						result = JSON.stringify(content);
					}
				} else if (type === "unescapeJSON") {
					try {
						// Attempt to parse as a full JSON string first
						const parsed = JSON.parse(content);
						result = typeof parsed === "string" ? parsed : content;
					} catch (e) {
						// If it's just the inner content of a string, try wrapping it
						try {
							result = JSON.parse(`"${content}"`);
						} catch (e2) {
							result = content;
						}
					}
				} else if (type === "resolveNewlines") {
					sourceJSON = content; // Save the original
					result = resolveEscapes(content);
					initEditor(result, "javascript", false); // Show in editor, NOT read-only
					sourceBtn.classList.remove("hidden");
					return;
				} else if (type === "cleanJSON") {
					try {
						const parsed = safeJsonParse(content);
						result = JSON.stringify(parsed, null, 2);
					} catch (e) {
						// Final fallback
						result = content.replace(/\\n/g, "\n").replace(/\\"/g, '"');
					}
				}

				editor.dispatch({
					changes: { from: 0, to: editor.state.doc.length, insert: result }
				});
				// Removed manual buildTree call as updateListener handles it
			} catch (e) {
				console.error("[JSV] Transformation failed:", e);
				toast("Transformation failed. Check that the JSON is valid.", 'error', 3000);
			}
		};

		window.repairJsonAction = () => {
			if (!editor) return;
			const content = editor.state.doc.toString();
			if (!content.trim()) {
				toast("Editor is empty — nothing to repair.");
				return;
			}
			try {
				const parsed = safeJsonParse(content);
				const formatted = JSON.stringify(parsed, null, 2);
				editor.dispatch({
					changes: { from: 0, to: editor.state.doc.length, insert: formatted }
				});
				toast("JSON successfully repaired and formatted!");
			} catch (e) {
				console.error("[repairJsonAction] failed:", e);
				toast("Could not repair this JSON automatically.", 'error', 3000);
			}
		};

		window.showPreview = (content) => {
			// Legacy function, no longer used as we show in main editor
		};

		window.closePreview = () => {
			// Legacy function
		};

		window.copyResolved = () => {
			// Legacy function
		};

		// ── JSON → Markdown transformer (extracted to json-to-markdown.js) ──

		function transformJsonToMarkdown() {
			if (!editor) return null;
			const content = editor.state.doc.toString();
			if (!content.trim()) {
				toast('Editor is empty — nothing to transform.');
				return null;
			}
			let data;
			try {
				data = safeJsonParse(content);
			} catch (e) {
				console.error('[JSV] Invalid JSON:', e);
				toast('Invalid JSON — check for syntax issues or try Auto-Fix.', 'error', 3000);
				return null;
			}
			const markdown = window.J2MD.toMarkdown(data);
			if (!markdown) {
				toast('JSON produced empty markdown.');
				return null;
			}
			return { markdown, filename: window.J2MD.deriveFilename(data, currentFileName) };
		}

		window.copyJsonAsMarkdown = async function () {
			const result = transformJsonToMarkdown();
			if (!result) return;
			try {
				if (navigator.clipboard && window.isSecureContext) {
					await navigator.clipboard.writeText(result.markdown);
				} else {
					fallbackCopy(result.markdown);
				}
				toast(`Copied ${result.filename} (${result.markdown.length} chars)`);
			} catch (e) {
				console.error('[JSV] Copy failed:', e);
				toast('Could not copy to clipboard.', 'error', 3000);
			}
		};

		// Forward the transformed markdown to mdv.html.
		// - If running inside workspace.html, ask the workspace parent to
		//   open a new mdv tab and forward the content via loadContent.
		// - Otherwise, open mdv.html in a new browser tab and post the
		//   content once it's ready.
		// - As a bonus, if there's an mdv iframe already mounted somewhere
		//   in this window (e.g. a sibling preview), post to it directly.
		window.sendJsonToMarkdown = function () {
			const result = transformJsonToMarkdown();
			if (!result) return;
			const payload = {
				type: 'loadContent',
				filename: result.filename,
				text: result.markdown,
				options: { lockFilename: true }
			};

			// 1. Workspace parent (tabbed host) — ask it to open a new tab.
			const localOrigin = window.location.origin && window.location.origin !== 'null'
				? window.location.origin : '*';
			if (window.parent && window.parent !== window) {
				const targetOrigin = syncTargetOrigin && syncTargetOrigin !== '*'
					? syncTargetOrigin : localOrigin;
				window.parent.postMessage({
					type: 'openMdPreview',
					filename: result.filename,
					text: result.markdown
				}, targetOrigin);
				toast(`Sent to MD (workspace): ${result.filename}`);
				return;
			}

			// 2. Sibling mdv iframe already on the page.
			const sibling = document.querySelector('iframe[src$="mdv.html"], iframe[name^="tab_"][src$="mdv.html"]');
			if (sibling && sibling.contentWindow) {
				const trySend = () => {
					try { sibling.contentWindow.postMessage(payload, localOrigin); } catch (e) { }
				};
				trySend();
				setTimeout(trySend, 300);
				setTimeout(trySend, 800);
				toast(`Sent to MD: ${result.filename}`);
				return;
			}

			// 3. Standalone: open mdv.html in a new tab and post on ready.
			const win = window.open('mdv.html', '_blank');
			if (!win) {
				toast('Pop-up blocked — allow pop-ups to open MD Explorer.', 'error', 3000);
				return;
			}
			const trySend = () => {
				try { win.postMessage(payload, localOrigin); } catch (e) { }
			};
			trySend();
			setTimeout(trySend, 300);
			setTimeout(trySend, 800);
			setTimeout(trySend, 1500);
			toast(`Opened MD Explorer: ${result.filename}`);
		};

		toggleViewBtn.onclick = () => {
			const isMobile = window.innerWidth < 768;
			if (isMobile) {
				// Mobile: toggle bottom panel
				const treePanel = document.getElementById('bottom-tree-panel');
				if (!treePanel) return;
				const isCollapsed = treePanel.classList.toggle('collapsed');
				toggleText.textContent = isCollapsed ? 'Tree' : 'Tree ✓';
			} else {
				// Desktop: toggle sidebar tree panel
				const sidebarTreePanel = document.getElementById('sidebar-tree-panel');
				if (!sidebarTreePanel) return;
				const isCollapsed = sidebarTreePanel.classList.toggle('collapsed');
				toggleText.textContent = isCollapsed ? 'Tree' : 'Tree ✓';
			}
		};

		// Expand/Collapse all — delegate to treeView module
		window.expandAllTree = () => treeView.expandAll();
		window.collapseAllTree = () => treeView.collapseAll();


		// ── Sidebar Panel Toggle & Resize ──────────────────
		(function () {
			const sidebarEl = document.getElementById('sidebar');
			const panels = Array.from(sidebarEl.querySelectorAll('.sidebar-panel'));
			const resizers = Array.from(sidebarEl.querySelectorAll('.sidebar-resizer'));

			// Toggle panel collapse on header click
			panels.forEach(panel => {
				const header = panel.querySelector('.sidebar-panel-header');
				header.addEventListener('click', (e) => {
					if (e.target.closest('.tree-action')) return;
					const isCollapsed = panel.classList.toggle('collapsed');
					if (isCollapsed) {
						panel.style.flex = '';
					}
				});
			});

			// Resizer drag
			let activeResizer = null, resizerAbove = null, resizerBelow = null;
			let startY = 0, startAboveH = 0, startBelowH = 0;

			function getExpandedNeighbors(resizerEl) {
				let above = null, below = null;
				let prev = resizerEl.previousElementSibling;
				while (prev) {
					if (prev.classList.contains('sidebar-panel') && !prev.classList.contains('collapsed')) { above = prev; break; }
					prev = prev.previousElementSibling;
				}
				let next = resizerEl.nextElementSibling;
				while (next) {
					if (next.classList.contains('sidebar-panel') && !next.classList.contains('collapsed')) { below = next; break; }
					next = next.nextElementSibling;
				}
				return { above, below };
			}

			resizers.forEach(r => {
				r.addEventListener('pointerdown', (e) => {
					const nb = getExpandedNeighbors(r);
					if (!nb.above || !nb.below) return;
					activeResizer = r;
					resizerAbove = nb.above;
					resizerBelow = nb.below;
					startY = e.clientY;
					startAboveH = resizerAbove.getBoundingClientRect().height;
					startBelowH = resizerBelow.getBoundingClientRect().height;
					document.body.style.cursor = 'ns-resize';
					document.body.classList.add('select-none');
					e.preventDefault();
				});
			});

			document.addEventListener('pointermove', (e) => {
				if (activeResizer) {
					const delta = e.clientY - startY;
					resizerAbove.style.flex = `0 0 ${Math.max(40, startAboveH + delta)}px`;
					resizerBelow.style.flex = `0 0 ${Math.max(40, startBelowH - delta)}px`;
				}
				if (isResizingH) {
					const newWidth = Math.max(160, Math.min(600, e.clientX));
					sidebarEl.style.width = `${newWidth}px`;
				}
			});

			document.addEventListener('pointerup', () => {
				if (activeResizer) {
					activeResizer = null; resizerAbove = null; resizerBelow = null;
					document.body.style.cursor = '';
					document.body.classList.remove('select-none');
				}
			});

			// Sidebar width resizing (Horizontal)
			const hResizer = document.getElementById('sidebar-h-resizer');
			let isResizingH = false;
			hResizer.addEventListener('pointerdown', (e) => {
				isResizingH = true;
				document.body.style.cursor = 'ew-resize';
				document.body.classList.add('select-none');
				e.preventDefault();
			});
			document.addEventListener('pointerup', () => {
				if (isResizingH) {
					isResizingH = false;
					document.body.style.cursor = '';
					document.body.classList.remove('select-none');
				}
			});
		})();

		// ── Bottom Tree Panel Toggle & Resize ──────────────
		(function () {
			const bottomPanel = document.getElementById('bottom-tree-panel');
			const bottomHeader = bottomPanel.querySelector('.bottom-tree-header');
			const bottomResizer = document.getElementById('bottom-resizer');
			const editorContainer = document.getElementById('editor-container');

			bottomHeader.addEventListener('click', (e) => {
				if (e.target.closest('.tree-action')) return;
				const isCollapsed = bottomPanel.classList.toggle('collapsed');
				toggleText.textContent = isCollapsed ? 'Tree' : 'Tree ✓';
				if (isCollapsed) {
					editorContainer.style.flex = '';
					bottomPanel.style.flex = '';
				}
			});

			// Resizer drag
			let isResizing = false;
			let startY = 0;
			let startEditorH = 0;
			let startPanelH = 0;

			bottomResizer.addEventListener('pointerdown', (e) => {
				if (bottomPanel.classList.contains('collapsed')) return;
				isResizing = true;
				startY = e.clientY;
				startEditorH = editorContainer.getBoundingClientRect().height;
				startPanelH = bottomPanel.getBoundingClientRect().height;
				document.body.style.cursor = 'ns-resize';
				document.body.classList.add('select-none');
				e.preventDefault();
			});

			document.addEventListener('pointermove', (e) => {
				if (!isResizing) return;
				const delta = e.clientY - startY;
				const newEditorH = Math.max(100, startEditorH + delta);
				const newPanelH = Math.max(100, startPanelH - delta);
				editorContainer.style.flex = `0 0 ${newEditorH}px`;
				bottomPanel.style.flex = `0 0 ${newPanelH}px`;
			});

			document.addEventListener('pointerup', () => {
				if (isResizing) {
					isResizing = false;
					document.body.style.cursor = '';
					document.body.classList.remove('select-none');
				}
			});
		})();

		let toastTimer = null;
		function toast(msg, variant = 'default', duration = 2000) {
			if (!copyToast) return;
			clearTimeout(toastTimer);
			copyToast.textContent = msg;
			copyToast.classList.toggle('toast-error', variant === 'error');
			copyToast.classList.add('visible');
			toastTimer = setTimeout(() => {
				copyToast.classList.remove('visible');
				copyToast.classList.remove('toast-error');
				toastTimer = null;
			}, duration);
		}

		function getSuggestedJsonFilename(defaultExt = '.json') {
			const text = (sourceJSON !== null ? sourceJSON : (editor ? editor.state.doc.toString() : '')).trim();
			let name = null;

			try {
				if (text && (text.startsWith('{') || text.startsWith('['))) {
					const data = JSON.parse(text);
					if (data && typeof data === 'object') {
						if (typeof data.title === 'string' && data.title.trim()) name = data.title.trim();
						else if (typeof data.heading === 'string' && data.heading.trim()) name = data.heading.trim();
						else if (typeof data.name === 'string' && data.name.trim()) name = data.name.trim();
						else if (typeof data.topic === 'string' && data.topic.trim()) name = data.topic.trim();
						else if (typeof data.main === 'string' && data.main.trim()) name = data.main.trim();
						else if (data.metadata && typeof data.metadata.title === 'string') name = data.metadata.title.trim();
					}
				}
			} catch (e) {
				const m = text.match(/"(?:title|heading|name|topic|main)"\s*:\s*"([^"]+)"/);
				if (m && m[1]) name = m[1].trim();
			}

			if (name) {
				let clean = name.replace(/[/\\:*?"<>|]/g, '').trim();
				if (clean) {
					if (!clean.toLowerCase().endsWith(defaultExt.toLowerCase())) {
						clean += defaultExt;
					}
					return clean;
				}
			}

			if (currentFileName && currentFileName !== 'scratchpad.json' && currentFileName !== 'data.json') {
				const base = currentFileName.replace(/\.[^.]+$/, '');
				return `${base}${defaultExt}`;
			}
			return `data${defaultExt}`;
		}

		function promptSaveFilename(suggestedName, titleText = "Save File") {
			return new Promise((resolve) => {
				const modal = document.getElementById("save-filename-modal");
				const form = document.getElementById("save-modal-form");
				const input = document.getElementById("save-modal-input");
				const titleEl = document.getElementById("save-modal-title");
				const closeBtn = document.getElementById("save-modal-close-btn");
				const cancelBtn = document.getElementById("save-modal-cancel-btn");

				if (!modal || !input || !form) {
					const res = window.prompt("Enter file name:", suggestedName);
					resolve(res ? res.trim() : null);
					return;
				}

				if (titleEl) titleEl.textContent = titleText;
				input.value = suggestedName || "data.json";

				let settled = false;
				function finish(val) {
					if (settled) return;
					settled = true;
					modal.close();
					cleanup();
					resolve(val);
				}

				function onSubmit(e) {
					e.preventDefault();
					const val = input.value.trim();
					finish(val || suggestedName);
				}

				function onCancel() {
					finish(null);
				}

				function onModalClose() {
					finish(null);
				}

				function cleanup() {
					form.removeEventListener("submit", onSubmit);
					if (cancelBtn) cancelBtn.removeEventListener("click", onCancel);
					if (closeBtn) closeBtn.removeEventListener("click", onCancel);
					modal.removeEventListener("close", onModalClose);
				}

				form.addEventListener("submit", onSubmit);
				if (cancelBtn) cancelBtn.addEventListener("click", onCancel);
				if (closeBtn) closeBtn.addEventListener("click", onCancel);
				modal.addEventListener("close", onModalClose);

				modal.showModal();
				input.focus();
				const dotIdx = input.value.lastIndexOf('.');
				if (dotIdx > 0) {
					input.setSelectionRange(0, dotIdx);
				} else {
					input.select();
				}
			});
		}

		window.saveJson = async () => {
			if (!editor) return;
			saveDropdownMenu.classList.remove('visible');
			if (vscodeHost) {
				vscodeHost.send('save');
				return;
			}
			const suggested = getSuggestedJsonFilename('.json');
			const chosen = await promptSaveFilename(suggested, "Save RAW JSON");
			if (!chosen) return;

			let filename = chosen.trim();
			if (!filename.toLowerCase().endsWith('.json') && !filename.includes('.')) {
				filename += '.json';
			}
			currentFileName = filename;
			if (instances[currentInstance]) {
				instances[currentInstance].fileName = filename;
			}
			updateTabTitle();
			updateFooterInfo();
			saveJsvState();

			const text = sourceJSON !== null ? sourceJSON : editor.state.doc.toString();
			download(text, filename);
			toast("Saved as " + filename);
		};

		window.saveFormattedJson = async () => {
			if (!editor) return;
			saveDropdownMenu.classList.remove('visible');
			if (vscodeHost) {
				try {
					const text = sourceJSON !== null ? sourceJSON : editor.state.doc.toString();
					const formatted = JSON.stringify(JSON.parse(text), null, 2);
					if (formatted !== editor.state.doc.toString()) {
						editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: formatted } });
					}
					vscodeHost.send('save');
				} catch (e) {
					console.error('[JSV] Failed to format JSON for save:', e);
					toast("Invalid JSON — cannot format for save");
				}
				return;
			}
			const suggested = getSuggestedJsonFilename('.formatted.json');
			const chosen = await promptSaveFilename(suggested, "Save Formatted JSON");
			if (!chosen) return;

			let filename = chosen.trim();
			if (!filename.toLowerCase().endsWith('.json') && !filename.includes('.')) {
				filename += '.json';
			}

			try {
				const text = sourceJSON !== null ? sourceJSON : editor.state.doc.toString();
				const formatted = JSON.stringify(JSON.parse(text), null, 2);
				download(formatted, filename);
				toast("Saved as " + filename);
			} catch (e) {
				console.error('[JSV] Failed to format JSON for save:', e);
				toast("Invalid JSON — cannot format for save");
			}
		};

		window.copyRawJson = () => {
			if (!editor) return;
			const text = sourceJSON !== null ? sourceJSON : editor.state.doc.toString();
			if (navigator.clipboard && window.isSecureContext) {
				navigator.clipboard.writeText(text).then(() => toast("RAW JSON copied to clipboard")).catch(() => fallbackCopy(text));
			} else {
				fallbackCopy(text);
			}
			saveDropdownMenu.classList.remove('visible');
		};

		window.copyFormattedJson = () => {
			if (!editor) return;
			try {
				const text = sourceJSON !== null ? sourceJSON : editor.state.doc.toString();
				const formatted = JSON.stringify(JSON.parse(text), null, 2);
				if (navigator.clipboard && window.isSecureContext) {
					navigator.clipboard.writeText(formatted).then(() => toast("Formatted JSON copied to clipboard")).catch(() => fallbackCopy(formatted));
				} else {
					fallbackCopy(formatted);
				}
			} catch (e) {
				alert("Invalid JSON - cannot format for copy");
			}
			saveDropdownMenu.classList.remove('visible');
		};

		window.copyEditorContents = () => {
			if (!editor) return;
			const text = editor.state.doc.toString();
			if (navigator.clipboard && window.isSecureContext) {
				navigator.clipboard.writeText(text).then(() => toast("Editor contents copied to clipboard")).catch(() => fallbackCopy(text));
			} else {
				fallbackCopy(text);
			}
		};

		function fallbackCopy(text) {
			const ta = document.createElement("textarea");
			ta.value = text;
			ta.style.position = "fixed";
			ta.style.left = "-9999px";
			document.body.appendChild(ta);
			ta.select();
			try {
				document.execCommand("copy");
				toast("Editor contents copied to clipboard");
			} catch {
				toast("Copy failed — please copy manually");
			}
			document.body.removeChild(ta);
		}

		function download(text, filename) {
			const blob = new Blob([text], { type: "application/json" });
			const url = URL.createObjectURL(blob);
			const a = document.createElement("a");
			a.href = url;
			a.download = filename;
			a.click();
			URL.revokeObjectURL(url);
		}

		downloadBtn.onclick = () => window.saveJson();

		window.addEventListener('keydown', (e) => {
			if (!vscodeHost && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && !e.shiftKey && !e.altKey) {
				e.preventDefault();
				window.saveJson();
			}
		});

		function readFileAsText(file) {
			return new Promise((resolve) => {
				const reader = new FileReader();
				reader.onload = (e) => resolve(e.target.result);
				reader.readAsText(file);
			});
		}

		openBtn.onclick = () => {
			if (vscodeHost) vscodeHost.send('openFile');
			else fileInput.click();
		};

		window.createNewScratchpad = function () {
			// Save current content before creating new
			// State is automatically saved via updateListener
			currentFileName = "scratchpad.json";
			instances[currentInstance].fileName = "scratchpad.json";
			instances[currentInstance].content = "";
			sourceJSON = null; // Clear source JSON
			sourceBtn.classList.add("hidden"); // Hide source button
			initEditor("", "json");
			updateTabTitle();
			if (window.innerWidth < 768 && document.body.classList.contains("mobile-sidebar-active")) toggleSidebar();
		};

		newBtn.onclick = createNewScratchpad;
		fileInput.onchange = (e) => handleFileSelect(e.target.files);

		// Initialize
		(function init() {
			if (vscodeHost) {
				vscodeHost.connect(({ filename, text }) => {
					currentFileName = filename;
					instances[currentInstance] = { fileName: filename, content: text };
					_syncLoadingContent = true;
					try {
						if (!editor) {
							initEditor(text, 'json');
						} else {
							const current = editor.state.doc;
							const next = editor.state.toText(text);
							if (!current.eq(next)) {
								editor.dispatch({ changes: { from: 0, to: current.length, insert: next } });
							}
						}
						buildTree(editor.state.doc.toString());
						updateTabTitle();
						updateFooterInfo();
					} finally {
						_syncLoadingContent = false;
					}
				});
				return;
			}
			currentFileName = instances[currentInstance].fileName;
			const isJson = currentFileName.toLowerCase().endsWith(".json");

			const normalizedContent = normalizePastedText(instances[currentInstance].content);
			const cleanedContent = cleanLiteralNewlinesIfJson(normalizedContent, currentFileName);
			instances[currentInstance].content = cleanedContent;
			initEditor(cleanedContent, isJson ? "json" : "javascript");

			if (cleanedContent.trim()) {
				buildTree(cleanedContent);
			} else {
				showNonJsonTreeMessage();
			}

			// Update UI
			document.getElementById("instance-label").textContent = `JSON ${currentInstance + 1}`;
			document.querySelectorAll(".instance-btn").forEach(btn => {
				btn.classList.remove("bg-blue-100", "dark:bg-blue-900/30");
				if (parseInt(btn.dataset.instance) === currentInstance) {
					btn.classList.add("bg-blue-100", "dark:bg-blue-900/30");
				}
			});

			if (window.parent && window.parent !== window) {
				const targetOrigin = window.location.origin && window.location.origin !== 'null'
					? window.location.origin : '*';
				window.parent.postMessage({
					type: 'toolSelection',
					url: window.location.pathname.split('/').pop() + window.location.search
				}, targetOrigin);
				// Send ready message after editor is initialized
				setTimeout(() => {
					syncPostMessage({
						type: 'ready',
						format: currentFileName?.toLowerCase().endsWith('.json') ? 'json' : 'javascript',
						version: syncVersion
					});
				}, 50);
			}
			updateTabTitle();
			updateFooterInfo();
		})();

		// ── postMessage API: receive content from parent frame ─────────────
		// Shared origin validation for the postMessage sync API, mirroring the
		// pattern loadContent uses: default syncTargetOrigin to the sender's
		// origin (or the explicit options.targetOrigin override), normalising
		// event.origin values ("null"/"") that are not valid postMessage
		// targets into '*'.
		function _syncResolveTargetOrigin(event, msg) {
			if (msg.options?.targetOrigin) return msg.options.targetOrigin;
			const origin = event.origin;
			// "null" is what a file:// or sandboxed host reports; postMessage
			// throws on it, so fall back to the wildcard.
			if (!origin || origin === 'null' || origin === 'null://null') return '*';
			return origin;
		}

		// Only the embedding parent (or the window that opened this one) may drive
		// the editor; messages from any other frame are ignored.
		function _syncIsTrustedSource(event) {
			if (window.parent && window.parent !== window && event.source === window.parent) return true;
			return Boolean(window.opener) && event.source === window.opener;
		}

		// When the host pins options.targetOrigin, it must match the real sender origin.
		function _syncOriginMatches(event, msg) {
			const expected = msg.options?.targetOrigin;
			if (!expected) return true;
			if (!event.origin || event.origin === 'null' || event.origin === 'null://null') return true;
			return event.origin === expected;
		}

		window.addEventListener('message', function (event) {
			if (vscodeHost) return;
			const msg = event.data;
			if (!msg || !msg.type) return;
			if (!_syncIsTrustedSource(event)) return;
			if (!_syncOriginMatches(event, msg)) {
				try {
					event.source.postMessage({
						type: 'error',
						code: 'origin_mismatch',
						message: 'options.targetOrigin does not match the sender origin.'
					}, event.origin);
				} catch (e) {
					console.error('[jsv sync] Failed to report origin mismatch:', e);
				}
				return;
			}

			if (msg.type === 'appendContent') {
				syncTargetOrigin = _syncResolveTargetOrigin(event, msg);

				// Drop any pending contentChange: it holds a pre-stream snapshot
				// that would otherwise land after streamEndAck with a higher
				// version, and hosts treat higher versions as newer.
				clearTimeout(syncDebounceTimer);
				syncDebounceTimer = null;
				syncPendingChange = null;

				const text = typeof msg.text === 'string' ? msg.text : '';

				if (!editor) {
					_syncLoadingContent = true;
					try {
						if (typeof msg.filename === 'string') currentFileName = msg.filename;
						initEditor(text, isJsonFile() ? 'json' : 'javascript');
						updateTabTitle();
						updateFooterInfo();
					} finally {
						_syncLoadingContent = false;
					}
					_streaming = true;
					return;
				}

				if (!_streaming) {
					_streaming = true;
				}

				if (typeof msg.filename === 'string') currentFileName = msg.filename;

				if (text) {
					_syncLoadingContent = true;
					try {
						const end = editor.state.doc.length;
						editor.dispatch({
							changes: { from: end, insert: text },
							effects: EditorView.scrollIntoView(end + text.length)
						});
					} finally {
						_syncLoadingContent = false;
					}
					scheduleChromeUpdate();
				}
				return;
			}

			if (msg.type === 'streamEnd') {
				syncTargetOrigin = _syncResolveTargetOrigin(event, msg);

				clearTimeout(syncDebounceTimer);
				syncDebounceTimer = null;
				syncPendingChange = null;

				_streaming = false;
				if (typeof msg.filename === 'string') currentFileName = msg.filename;
				updateTabTitle();
				updateFooterInfo();

				// Chunks arrive verbatim, so the whole-document cleanup that
				// loadContent applies (code-fence stripping, literal newlines)
				// has to happen once here — an LLM streaming ```json fences
				// would otherwise fail to parse.
				const rawFinal = editor ? editor.state.doc.toString() : '';
				const finalText = cleanLiteralNewlinesIfJson(normalizePastedText(rawFinal), currentFileName || '');
				if (editor && finalText !== rawFinal) {
					_syncLoadingContent = true;
					try {
						editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: finalText } });
					} finally {
						_syncLoadingContent = false;
					}
				}
				const isJson = (currentFileName || '').toLowerCase().endsWith('.json');
				const trimmed = finalText.trim();
				if (isJson || !trimmed || trimmed.startsWith('{') || trimmed.startsWith('[')) {
					buildTree(finalText);
				} else {
					showNonJsonTreeMessage();
				}
				// Streamed appends bypass the updateListener, so instances[]
				// still holds pre-stream content; sync it before persisting.
				instances[currentInstance].content = finalText;
				if (currentFileName) instances[currentInstance].fileName = currentFileName;
				chromeSavePending = false;
				saveJsvState();

				syncVersion++;
				const replyVersion = syncVersion;
				if (!msg.options?.skipAcks && event.source) {
					const format = currentFileName?.toLowerCase().endsWith('.json') ? 'json' : 'javascript';
					event.source.postMessage({
						type: 'streamEndAck',
						filename: currentFileName || 'scratchpad.json',
						format: format,
						version: replyVersion,
						length: editor ? editor.state.doc.length : 0
					}, syncTargetOrigin);
				}
				return;
			}

			if (msg.type === 'setViewMode') {
				if (msg.mode !== 'code' && msg.mode !== 'render') return;
				syncTargetOrigin = _syncResolveTargetOrigin(event, msg);

				if (msg.mode === 'render') {
					const currentText = editor ? editor.state.doc.toString() : '';
					const isJson = (currentFileName || '').toLowerCase().endsWith('.json');
					const trimmed = currentText.trim();
					if (isJson || !trimmed || trimmed.startsWith('{') || trimmed.startsWith('[')) {
						buildTree(currentText);
					} else {
						showNonJsonTreeMessage();
					}
				}
				return;
			}

			if (msg.type !== 'loadContent') return;

			// Binary payload: jsv.html is a text/JSON editor and does not
			// render PDFs. Surface a red toast and bail.
			if (msg.bytes && !(typeof msg.text === 'string' && msg.text.length > 0)) {
				toast('jsv.html does not accept PDF bytes — load PDFs in pdf.html', 'error', 3000);
				syncPostMessage({
					type: 'error',
					code: 'load_failed',
					message: 'jsv.html does not accept PDF bytes — load PDFs in pdf.html'
				});
				return;
			}

			const text = typeof msg.text === 'string' ? msg.text : '';
			const filename = typeof msg.filename === 'string' ? msg.filename : `scratchpad-${currentInstance + 1}.json`;

			// Store targetOrigin for outbound messages (default to the sender's origin)
			syncTargetOrigin = _syncResolveTargetOrigin(event, msg);

			// A plain loadContent always supersedes any in-progress stream.
			_streaming = false;

			// Cancel any pending contentChange (content is being replaced)
			clearTimeout(syncDebounceTimer);
			syncDebounceTimer = null;
			syncPendingChange = null;

			// Set loading flag to skip change events from initEditor
			_syncLoadingContent = true;
			try {
				// Update state
				currentFileName = filename;
				sourceJSON = null;
				sourceBtn.classList.add('hidden');
				const normalizedText = normalizePastedText(text);
				const cleanedText = cleanLiteralNewlinesIfJson(normalizedText, filename);
				instances[currentInstance].content = cleanedText;
				instances[currentInstance].fileName = filename;

				// Auto-detect language from filename extension
				const isJson = filename.toLowerCase().endsWith('.json');
				const lang = isJson ? 'json' : 'javascript';
				initEditor(cleanedText, lang);
				updateTabTitle();
				updateFooterInfo();
				saveJsvState();

				// Rebuild tree for JSON-shaped content; otherwise show the
				// existing "not JSON" hint used in displayFile()
				const trimmed = cleanedText.trim();
				if (isJson || !trimmed || trimmed.startsWith('{') || trimmed.startsWith('[')) {
					buildTree(cleanedText);
				} else {
					showNonJsonTreeMessage();
				}

				// Increment version and acknowledge back to sender
				syncVersion++;
				const replyVersion = syncVersion;
				if (event.source) {
					event.source.postMessage({
						type: 'loadContentAck',
						filename: filename,
						format: lang,
						version: replyVersion
					}, syncTargetOrigin);
				}

				// Show visual feedback for successful load
				toast(`Loaded: ${filename}`);
			} finally {
				// Clear loading flag even if init/render/storage throws
				_syncLoadingContent = false;
			}
		});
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
