		const inputEl = document.getElementById('input');
		const outputEl = document.getElementById('output');
		const toastEl = document.getElementById('toast');

		const UTV_STORAGE_KEY = window.name && window.name.startsWith('tab_') 
			? `utv_state_${window.name}` 
			: 'utv_state_default';

		function loadState() {
			try {
				const stored = localStorage.getItem(UTV_STORAGE_KEY);
				if (stored) {
					const data = JSON.parse(stored);
					inputEl.value = data.input || '';
					outputEl.value = data.output || '';
				}
			} catch (e) {}
		}

		function saveState() {
			try {
				localStorage.setItem(UTV_STORAGE_KEY, JSON.stringify({
					input: inputEl.value,
					output: outputEl.value
				}));
			} catch (e) {}
		}

		inputEl.addEventListener('input', saveState);
		outputEl.addEventListener('input', saveState);

		function utf8ToBase64(text) {
			const bytes = new TextEncoder().encode(text);
			let binary = '';
			for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
			return btoa(binary);
		}

		function base64ToUtf8(b64) {
			const normalized = b64.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
			const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
			const binary = atob(padded);
			const bytes = new Uint8Array(binary.length);
			for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
			return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
		}

		// Single-pass escape resolver so "\\n" becomes literal "\n" instead of backslash + newline.
		function resolveEscapes(text) {
			return text.replace(/\\(u[0-9a-fA-F]{4}|n|r|t|"|\\)/g, (match, esc) => {
				if (esc === 'n') return '\n';
				if (esc === 'r') return '\r';
				if (esc === 't') return '\t';
				if (esc === '"') return '"';
				if (esc === '\\') return '\\';
				if (esc.startsWith('u')) return String.fromCharCode(parseInt(esc.slice(1), 16));
				return match;
			});
		}

		function transform(type) {
			const text = inputEl.value;
			if (!text) return;

			try {
				let result = '';
				switch (type) {
					case 'b64e': result = utf8ToBase64(text); break;
					case 'b64d': result = base64ToUtf8(text); break;
					case 'urie': result = encodeURIComponent(text); break;
					case 'urid': result = decodeURIComponent(text); break;
					case 'resolve': result = resolveEscapes(text); break;
				}
				outputEl.value = result;
				saveState();
				showToast('Transformation successful!');
			} catch (e) {
				console.error('[utv] Transform failed:', e);
				showToast('Operation failed. Check that the input is valid for this transform.', true);
			}
		}

		function swap() {
			const temp = inputEl.value;
			inputEl.value = outputEl.value;
			outputEl.value = temp;
			saveState();
		}

		function clearText(target) {
			document.getElementById(target).value = '';
			saveState();
		}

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

		function copyOutput() {
			if (!outputEl.value) return;
			if (navigator.clipboard && window.isSecureContext) {
				navigator.clipboard.writeText(outputEl.value).then(() => {
					showToast('Copied to clipboard!');
				}).catch(() => { fallbackCopy(outputEl.value); showToast('Copied to clipboard!'); });
			} else {
				fallbackCopy(outputEl.value);
				showToast('Copied to clipboard!');
			}
		}

		async function pasteText(target) {
			try {
				if (!navigator.clipboard || !window.isSecureContext) {
					throw new Error('Clipboard API unavailable');
				}
				const text = await navigator.clipboard.readText();
				if (text !== undefined && text !== null) {
					const el = document.getElementById(target);
					el.value = text;
					saveState();
					showToast('Pasted from clipboard!');
				}
			} catch (err) {
				console.error('Failed to read clipboard: ', err);
				showToast('Use Ctrl+V / Cmd+V to paste');
			}
		}

		let toastTimer = null;
		function showToast(msg, isError = false) {
			clearTimeout(toastTimer);
			toastEl.textContent = msg;
			toastEl.classList.toggle('toast-error', isError);
			toastEl.classList.add('visible');
			toastTimer = setTimeout(() => {
				toastEl.classList.remove('visible');
				toastEl.classList.remove('toast-error');
				toastTimer = null;
			}, isError ? 3000 : 2000);
		}

		loadState();
		if (window.parent && window.parent !== window) {
			const targetOrigin = window.location.origin && window.location.origin !== 'null'
				? window.location.origin : '*';
			window.parent.postMessage({
				type: 'toolSelection',
				url: window.location.pathname.split('/').pop() + window.location.search
			}, targetOrigin);
		}
