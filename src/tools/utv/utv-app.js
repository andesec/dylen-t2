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

		function transform(type) {
			const text = inputEl.value;
			if (!text) return;

			try {
				let result = '';
				switch (type) {
					case 'b64e': result = btoa(unescape(encodeURIComponent(text))); break;
					case 'b64d': result = decodeURIComponent(escape(atob(text))); break;
					case 'urie': result = encodeURIComponent(text); break;
					case 'urid': result = decodeURIComponent(text); break;
					case 'resolve':
						result = text.replace(/\\n/g, "\n")
							.replace(/\\r/g, "\r")
							.replace(/\\t/g, "\t")
							.replace(/\\"/g, '"')
							.replace(/\\u([0-9a-fA-F]{4})/g, (match, grp) => {
								return String.fromCharCode(parseInt(grp, 16));
							});
						break;
				}
				outputEl.value = result;
				saveState();
				showToast('Transformation successful!');
			} catch (e) {
				alert('Operation failed: ' + e.message);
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

		function showToast(msg) {
			toastEl.textContent = msg;
			toastEl.classList.add('visible');
			setTimeout(() => toastEl.classList.remove('visible'), 2000);
		}

		loadState();
		if (window.parent && window.parent !== window) {
			window.parent.postMessage({
				type: 'toolSelection',
				url: window.location.pathname.split('/').pop() + window.location.search
			}, '*');
		}
