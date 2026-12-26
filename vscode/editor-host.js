const dylenEditorHost = (() => {
	const vscode = acquireVsCodeApi();
	const fileBase = new URL(document.currentScript.dataset.fileBase);
	const initialMode = document.currentScript.dataset.hostMode || '';
	const send = (type, details) => vscode.postMessage({ type, ...details });

	function relativePath(value) {
		const trimmed = typeof value === 'string' ? value.trim() : '';
		return Boolean(trimmed) && !/^(?:[a-z][a-z0-9+.-]*:|[/\\#])/i.test(trimmed);
	}

	return {
		initialMode,
		send,
		resolveImage(src) {
			if (!relativePath(src)) return src;
			return new URL(src, fileBase).href;
		},
		connect(receive) {
			window.addEventListener('message', (event) => {
				// VS Code replaces window.parent in the webview, but sends from the same origin.
				if (!event.isTrusted || event.origin !== window.origin || event.source === window ||
					event.data?.type !== 'document' || typeof event.data.filename !== 'string' ||
					typeof event.data.text !== 'string') return;
				receive(event.data);
			});
			document.addEventListener('click', (event) => {
				const link = event.target.closest('a[href]');
				const href = link?.getAttribute('href');
				if (!link?.closest('#content') || !relativePath(href)) return;
				event.preventDefault();
				event.stopPropagation();
				send('openLink', { href });
			});
			window.addEventListener('keydown', (event) => {
				if (event.defaultPrevented || event.altKey || !(event.metaKey || event.ctrlKey)) return;
				const key = event.key.toLowerCase();
				const targetTag = event.target?.tagName;
				const isNativeField = targetTag === 'INPUT' || targetTag === 'TEXTAREA';
				const command = key === 's' && !event.shiftKey ? 'save'
					: !isNativeField && key === 'z' ? (event.shiftKey ? 'redo' : 'undo')
					: !isNativeField && key === 'y' ? 'redo' : null;
				if (command) {
					event.preventDefault();
					event.stopPropagation();
					send(command);
				}
			}, true);
			send('ready');
		}
	};
})();
