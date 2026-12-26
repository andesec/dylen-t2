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

		// ── Copy buttons ────────────────────────────────────────────────────
		document.querySelectorAll('.copy-btn').forEach(btn => {
			btn.addEventListener('click', async () => {
				const block = btn.closest('.code-block');
				const code = block.querySelector('pre code').innerText;
				try {
					if (navigator.clipboard && window.isSecureContext) {
						await navigator.clipboard.writeText(code);
					} else {
						fallbackCopy(code);
					}
					btn.textContent = 'Copied';
					btn.classList.add('copied');
					setTimeout(() => {
						btn.textContent = 'Copy';
						btn.classList.remove('copied');
					}, 1400);
				} catch (e) {
					btn.textContent = 'Failed';
					setTimeout(() => (btn.textContent = 'Copy'), 1400);
				}
			});
		});

		// ── Live demo wiring ────────────────────────────────────────────────
		const PRESETS = {
			mdv: {
				welcome: '# Welcome to mdv.html\n\nThis markdown was **sent from the docs page** via `postMessage`.\n\n- Edit me in the iframe\n- Or send new content from the toolbar above',
				lorem: '# Lorem Ipsum\n\nLorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.\n\n## Section\n\n- Ut enim ad minim veniam\n- Quis nostrud exercitation\n- Ullamco laboris nisi',
				code: '# Code Sample\n\n```javascript\nfunction greet(name) {\n  console.log(`Hello, ${name}!`);\n}\n\ngreet("world");\n```\n\n```python\ndef fib(n):\n    a, b = 0, 1\n    for _ in range(n):\n        yield a\n        a, b = b, a + b\n```'
			},
			jsv: {
				package: '{\n  "name": "dylen-t2-embed",\n  "version": "1.0.0",\n  "description": "Embeddable text utilities",\n  "main": "index.js",\n  "scripts": {\n    "start": "node index.js",\n    "test": "echo \\"no tests yet\\""\n  },\n  "dependencies": {}\n}',
				users: '{\n  "users": [\n    { "id": 1, "name": "Alice", "role": "admin" },\n    { "id": 2, "name": "Bob", "role": "editor" },\n    { "id": 3, "name": "Charlie", "role": "viewer" }\n  ],\n  "total": 3\n}',
				js: '// A small JavaScript sample\nclass Greeter {\n  constructor(name) {\n    this.name = name;\n  }\n  greet() {\n    return `Hello, ${this.name}!`;\n  }\n}\n\nconst g = new Greeter("world");\nconsole.log(g.greet());'
			}
		};

		const FILES = { mdv: 'mdv-preset', jsv: 'jsv-preset', pdf: 'pdf-file' };

		function bindDemo(prefix, kind) {
			const frame = document.getElementById(`${prefix}-frame`);
			const status = document.getElementById(`${prefix}-status`);
			const sendBtn = document.getElementById(`${prefix}-send`);
			const customInput = document.getElementById(`${prefix}-custom`);
			const presetSelect = document.getElementById(`${prefix}-preset`);
			const resetBtn = document.getElementById(`${prefix}-reset`);

			function setStatus(msg, ok) {
				if (ok === true || ok === false) {
					const span = document.createElement('span');
					span.className = ok ? 'ok' : 'err';
					span.textContent = msg;
					status.replaceChildren(span);
				} else {
					status.textContent = msg;
				}
			}

			function whenReady() {
				return new Promise((resolve) => {
					let settled = false;
					let timerId = null;
					function finish() {
						if (settled) return;
						settled = true;
						if (timerId !== null) clearTimeout(timerId);
						window.removeEventListener('message', onMsg);
						resolve();
					}
					function onMsg(e) {
						if (e.origin !== window.location.origin) return;
						if ((e.data?.type === 'ready' || e.data?.type === 'toolSelection') && e.source === frame.contentWindow) {
							finish();
						}
					}
					window.addEventListener('message', onMsg);
					if (frame.contentWindow?.document?.readyState === 'complete') {
						// already loaded; resolve next tick
						timerId = setTimeout(finish, 50);
					}
				});
			}

			window.addEventListener('message', (e) => {
				if (e.origin !== window.location.origin || e.source !== frame.contentWindow) return;
				if (e.data?.type === 'loadContentAck') {
					setStatus(`✓ loaded “${e.data.filename}” as ${e.data.format}`, true);
				} else if (e.data?.type === 'titleChange') {
					document.title = `Embed docs — ${e.data.title}`;
				}
			});

			(async () => {
				setStatus('waiting for iframe…');
				await whenReady();
				setStatus('iframe ready');
			})();

			sendBtn.addEventListener('click', async () => {
				let content, filename;
				if (kind === 'pdf') {
					const file = document.getElementById(FILES[prefix]).files[0];
					if (!file) { setStatus('choose a PDF first', false); return; }
					content = await file.arrayBuffer();
					filename = file.name;
				} else {
					filename = `${presetSelect.value}.${kind === 'mdv' ? 'md' : (presetSelect.value === 'js' ? 'js' : 'json')}`;
					content = customInput.value.trim() || PRESETS[prefix][presetSelect.value];
				}
				const targetOrigin = window.location.origin && window.location.origin !== 'null'
					? window.location.origin : '*';
				frame.contentWindow.postMessage({
					type: 'loadContent',
					filename,
					[kind === 'pdf' ? 'bytes' : 'text']: content
				}, targetOrigin);
				setStatus(`sending “${filename}”…`);
			});

			if (resetBtn) {
				resetBtn.addEventListener('click', () => {
					const targetOrigin = window.location.origin && window.location.origin !== 'null'
						? window.location.origin : '*';
					frame.contentWindow.postMessage({
						type: 'loadContent',
						filename: kind === 'pdf' ? 'document.pdf' : `empty.${kind === 'mdv' ? 'md' : 'json'}`,
						text: ''
					}, targetOrigin);
					customInput.value = '';
					setStatus('cleared', true);
				});
			}

			// Enable PDF send button when a file is chosen
			if (kind === 'pdf') {
				document.getElementById(FILES[prefix]).addEventListener('change', (e) => {
					sendBtn.disabled = !e.target.files[0];
				});
			}
		}

		bindDemo('mdv', 'mdv');
		bindDemo('jsv', 'jsv');
		bindDemo('pdf', 'pdf');

		// ── Tool selection announcement ─────────────────────────────────────
		if (window.parent && window.parent !== window) {
			const targetOrigin = window.location.origin && window.location.origin !== 'null'
				? window.location.origin : '*';
			window.parent.postMessage({
				type: 'toolSelection',
				url: 'embed.html'
			}, targetOrigin);
		}
