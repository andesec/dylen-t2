		MdvComments.init();
		applyPendingInitialComments();

		// ── Two-way sync: send ready message ─────────────────────────────
		if (vscodeHost) {
			openBtn.title = 'Open Markdown File';
			openChevron?.remove();
			document.querySelector('.app-header a[href="index.html"]').remove();

			let loadedDocument = false;
			vscodeHost.connect(({ filename, text }) => {
				currentFileName = filename;
				_syncLoadingContent = true;
				try {
					const current = editor.state.doc;
					const next = editor.state.toText(text);
					if (!current.eq(next)) {
						editor.dispatch({ changes: { from: 0, to: current.length, insert: next } });
					}
					if (!loadedDocument) {
						loadedDocument = true;
						isEditing = false;
						previewDirty = true;
						updateViewMode();
					} else {
						updatePreview();
					}
					updateTabTitle();
				} finally {
					_syncLoadingContent = false;
				}
			});
		} else if (window.parent && window.parent !== window) {
			// Send toolSelection as always (for backward compatibility)
			const localOrigin = window.location.origin && window.location.origin !== 'null'
				? window.location.origin : '*';
			window.parent.postMessage({
				type: 'toolSelection',
				url: window.location.pathname.split('/').pop() + window.location.search
			}, localOrigin);
			// Send ready message after editor is initialized
			// Use setTimeout to ensure initEditor has completed
			setTimeout(() => {
				syncPostMessage({
					type: 'ready',
					format: 'markdown',
					version: syncVersion
				});
			}, 50);
		} else if (window.opener && window.name.startsWith('tab_utv_') && location.origin !== 'null') {
			window.opener.postMessage({ type: 'ready' }, location.origin);
		}

		// Shared origin resolution for the postMessage sync API. Default syncTargetOrigin
		// to the sender's origin (or the explicit options.targetOrigin override),
		// normalising event.origin values ("null"/"") into '*'.
		function _syncResolveTargetOrigin(event, msg) {
			if (msg.options?.targetOrigin) return msg.options.targetOrigin;
			const origin = event.origin;
			if (!origin || origin === 'null' || origin === 'null://null') return '*';
			return origin;
		}

		// Only the embedding parent (or the window that opened this one) may drive
		// the editor. Anything else — notably the sandboxed iframes rendered from
		// untrusted Markdown — is ignored.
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

		// ── postMessage API: receive content from parent frame ─────────────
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
					console.error('[mdv sync] Failed to report origin mismatch:', e);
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
						initEditor(text);
						updateTabTitle();
					} finally {
						_syncLoadingContent = false;
					}
					_streaming = true;
					isEditing = true;
					updateViewMode();
					return;
				}

				if (!_streaming) {
					_streaming = true;
					isEditing = true;
					updateViewMode();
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
					previewDirty = true;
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

				isEditing = false;
				previewDirty = true;
				updateViewMode();
				saveMdvState();

				let ackOrigin = event.origin;
				if (!ackOrigin || ackOrigin === 'null' || ackOrigin === 'null://null') {
					ackOrigin = '*';
				}
				syncVersion++;
				const replyVersion = syncVersion;
				if (!msg.options?.skipAcks && event.source) {
					event.source.postMessage({
						type: 'streamEndAck',
						filename: currentFileName,
						format: 'markdown',
						version: replyVersion,
						length: editor ? editor.state.doc.length : 0
					}, ackOrigin);
				}
				return;
			}

			if (msg.type === 'setViewMode') {
				if (msg.mode !== 'code' && msg.mode !== 'render') return;
				syncTargetOrigin = _syncResolveTargetOrigin(event, msg);

				isEditing = (msg.mode === 'code');
				updateViewMode();
				return;
			}

			// ── requestAssets: hand the markdown + its images to the host ──────
			// Same pipeline the "Export with Assets (.zip)" menu item uses, but
			// the bundle is posted back instead of downloaded. Bytes travel as
			// ArrayBuffer (structured-cloneable); a Blob URL would be scoped to
			// this origin and unreadable by the host.
			if (msg.type === 'requestAssets') {
				syncTargetOrigin = _syncResolveTargetOrigin(event, msg);

				if (!editor || !window.MdvAssets || typeof window.MdvAssets.buildAssetBundle !== 'function') {
					syncPostMessage({
						type: 'error',
						code: 'asset_export_failed',
						message: 'Asset export is unavailable in this session.'
					});
					return;
				}

				const mdText = editor.state.doc.toString();
				const baseName = (currentFileName || 'Untitled').replace(/\.\w+$/, '');

				window.MdvAssets.buildAssetBundle(mdText, baseName).then(function (bundle) {
					// syncPostMessage routes to syncTargetOrigin (the sender's real
					// origin), never msg.options.targetOrigin — see the note at the
					// top of the sync block.
					syncPostMessage({
						type: 'assetsResult',
						markdown: bundle.markdown,
						filename: baseName + '.md',
						format: 'markdown',
						assets: bundle.assets,
						version: syncVersion
					});
				}).catch(function (e) {
					// A document with no collectable images is a normal outcome for a host
					// asking for the bundle, not a failure — reply with an empty asset list
					// and the untouched text (no rewrite happened, so mdText is canonical).
					// The builder still throws so exportWithAssets' toast keeps working.
					if (e && e.code === 'no_assets') {
						syncPostMessage({
							type: 'assetsResult',
							markdown: mdText,
							filename: baseName + '.md',
							format: 'markdown',
							assets: [],
							version: syncVersion
						});
						return;
					}
					syncPostMessage({
						type: 'error',
						code: 'asset_export_failed',
						message: (e && e.message) ? e.message : 'Asset export failed.'
					});
				});
				return;
			}

			if (msg.type !== 'loadContent' && msg.type !== 'load_content') return;

			// Binary payload: mdv.html is a markdown editor and does not
			// render PDFs. Surface a toast and bail.
			if (msg.bytes && !(typeof msg.text === 'string' && msg.text.length > 0)) {
				const warn = 'mdv.html does not accept PDF bytes — load PDFs in pdf.html';
				if (window.MdvComments && typeof window.MdvComments.toast === 'function') {
					window.MdvComments.toast(warn);
				} else {
					console.warn(warn);
				}
				syncPostMessage({
					type: 'error',
					code: 'load_failed',
					message: warn
				});
				return;
			}

			const text = typeof msg.text === 'string' ? msg.text : (typeof msg.content === 'string' ? msg.content : (typeof msg.markdown === 'string' ? msg.markdown : (typeof msg.data === 'string' ? msg.data : '')));
			const filename = typeof msg.filename === 'string' ? msg.filename : (typeof msg.fileName === 'string' ? msg.fileName : (typeof msg.name === 'string' ? msg.name : 'Untitled.md'));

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

				// Reinitialise editor with new content and render once
				initEditor(text);
				if (window.isEditing) {
					isEditing = false;
					updateViewMode();
				} else {
					updatePreview();
				}
				updateTabTitle();
				saveMdvState();

				if (msg.options?.openImagesPanel) {
					const imgPanel = document.getElementById('images-panel');
					if (imgPanel) {
						imgPanel.classList.remove('collapsed');
					}
				}

				// Increment version and acknowledge back to sender.
				let ackOrigin = event.origin;
				if (!ackOrigin || ackOrigin === 'null' || ackOrigin === 'null://null') {
					ackOrigin = '*';
				}
				syncVersion++;
				const replyVersion = syncVersion;
				if (event.source) {
					event.source.postMessage({
						type: 'loadContentAck',
						filename: filename,
						format: 'markdown',
						version: replyVersion
					}, ackOrigin);
				}

				// Show visual feedback for successful load
				if (window.MdvComments && typeof window.MdvComments.toast === 'function') {
					MdvComments.toast(`Loaded: ${filename}`);
				}
			} finally {
				// Clear loading flag even if init/render/storage throws
				_syncLoadingContent = false;
			}
		});

		// ── Visual feedback helper for sync operations ─────────────────
		function showSyncToast(msg, isError) {
			if (window.MdvComments && typeof window.MdvComments.toast === 'function') {
				MdvComments.toast(msg);
			} else {
				console.info('[mdv sync] ' + msg);
			}
		}

		window.promptSaveFilename = function(suggestedName, titleText = "Save File") {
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
				input.value = suggestedName || "Untitled.md";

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
		};

		window.addEventListener('keydown', (e) => {
			if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && !e.shiftKey && !e.altKey) {
				e.preventDefault();
				if (typeof window.saveMarkdownOnly === 'function') {
					window.saveMarkdownOnly();
				}
			}
		});
