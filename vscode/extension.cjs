const vscode = require('vscode');
const EDITORS = [
	{ id: 'dylenT2.markdown', page: 'mdv.html', name: 'MD Explorer', extensions: ['md', 'markdown'] },
	{ id: 'dylenT2.json', page: 'jsv.html', name: 'JSON Explorer', extensions: ['json'] }
];

function resolveHostMode(theme) {
	const kind = theme?.kind ?? vscode.window.activeColorTheme?.kind;
	return kind === vscode.ColorThemeKind.Light || kind === vscode.ColorThemeKind.HighContrastLight
		? 'light'
		: 'dark';
}

function escapeAttribute(value) {
	return String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
}

function report(error, message) {
	console.error('[Dylen T2]', error);
	void vscode.window.showErrorMessage(message);
}

function applyChange(document, before, text) {
	const original = document.getText();
	if (original.replaceAll('\r\n', '\n') !== before) {
		throw new Error('The document changed before the editor update arrived.');
	}

	const updated = document.eol === vscode.EndOfLine.CRLF ? text.replaceAll('\n', '\r\n') : text;
	if (original === updated) return true;

	let start = 0;
	while (start < original.length && start < updated.length && original[start] === updated[start]) {
		start++;
	}
	let oldEnd = original.length;
	let newEnd = updated.length;
	while (oldEnd > start && newEnd > start && original[oldEnd - 1] === updated[newEnd - 1]) {
		oldEnd--;
		newEnd--;
	}

	const edit = new vscode.WorkspaceEdit();
	edit.replace(document.uri, new vscode.Range(document.positionAt(start), document.positionAt(oldEnd)), updated.slice(start, newEnd));
	return vscode.workspace.applyEdit(edit);
}

async function openRelativeLink(document, root, href) {
	const uri = document.uri;
	const directory = vscode.Uri.joinPath(uri, '..');
	const encodedPath = directory.path.split('/').map(encodeURIComponent).join('/');
	const base = new URL(`https://dylen.invalid${encodedPath.replace(/\/?$/, '/')}`);
	const link = new URL(href, base);
	if (link.origin !== base.origin) return;

	const targetPath = decodeURIComponent(link.pathname);
	if (targetPath.includes('\\')) throw new Error('The linked file has an invalid path.');
	const target = vscode.Uri.joinPath(uri.with({ path: '/', query: '', fragment: '' }), targetPath.slice(1));
	if (target.path !== root.path && !target.path.startsWith(root.path.replace(/\/?$/, '/'))) {
		throw new Error('The linked file is outside the current workspace.');
	}

	await vscode.commands.executeCommand('vscode.open', target.with({ fragment: link.hash.slice(1) }));
}

function activate(context) {
	const app = vscode.Uri.joinPath(context.extensionUri, 'app');
	for (const viewer of EDITORS) {
		context.subscriptions.push(vscode.window.registerCustomEditorProvider(viewer.id, {
			async resolveCustomTextEditor(document, panel) {
				const { webview } = panel;
				const fileDir = vscode.Uri.joinPath(document.uri, '..');
				const fileRoot = vscode.workspace.getWorkspaceFolder(document.uri)?.uri ?? fileDir;
				webview.options = { enableScripts: true, localResourceRoots: [app, context.extensionUri, fileRoot] };
				const assets = webview.asWebviewUri(app).toString() + '/';
				const fileBase = webview.asWebviewUri(fileDir).toString().replace(/\/?$/, '/');
				const bridge = webview.asWebviewUri(vscode.Uri.joinPath(context.extensionUri, 'editor-host.js'));
				const resource = webview.cspSource;
				const csp = [
					"default-src 'none'", `base-uri ${resource}`, "form-action 'none'", 'frame-src about: blob:',
					`script-src ${resource} 'unsafe-inline' 'wasm-unsafe-eval' https://cdn.jsdelivr.net`,
					`style-src ${resource} 'unsafe-inline' https://fonts.googleapis.com`,
					`font-src ${resource} data: https://fonts.gstatic.com`, `img-src ${resource} https: data: blob:`,
					"media-src blob:", `connect-src ${resource} https:`, 'worker-src blob:'
				].join('; ');

				let ready = false;
				let expectedText;
				let pending = Promise.resolve();
				const filename = document.uri.path.split('/').pop();
				const publish = () => webview.postMessage({ type: 'document', filename, text: document.getText() });
				const changeListener = vscode.workspace.onDidChangeTextDocument((event) => {
					if (ready && event.document === document && event.contentChanges.length &&
						document.getText().replaceAll('\r\n', '\n') !== expectedText) void publish();
				});
				const themeListener = vscode.window.onDidChangeActiveColorTheme((colorTheme) => {
					void webview.postMessage({ type: 'hostTheme', mode: resolveHostMode(colorTheme) });
				});

				const messages = webview.onDidReceiveMessage((message) => {
					if (message?.type === 'ready') {
						ready = true;
						void publish();
						return;
					}
					if (!ready) return;

					pending = pending.then(async () => {
						switch (message?.type) {
							case 'edit':
								if (typeof message.before !== 'string' || typeof message.text !== 'string') return;
								expectedText = message.text;
								try {
									if (!await applyChange(document, message.before, message.text)) {
										throw new Error('VS Code rejected the document update.');
									}
								} finally {
									expectedText = undefined;
								}
								break;
							case 'save':
								if (!await document.save()) throw new Error('VS Code did not save the document.');
								break;
							case 'undo':
							case 'redo':
								if (panel.active) await vscode.commands.executeCommand(message.type);
								break;
							case 'openFile': {
								const files = await vscode.window.showOpenDialog({
									defaultUri: fileDir, canSelectMany: true,
									filters: { [viewer.name]: viewer.extensions }
								});
								for (const file of files ?? []) await vscode.commands.executeCommand('vscode.open', file);
								break;
							}
							case 'openLink':
								if (typeof message.href === 'string') await openRelativeLink(document, fileRoot, message.href);
								break;
						}
					}).catch(async (error) => {
						if (message?.type === 'edit') {
							report(error, 'This file changed in your IDE. Dylen has reloaded the current version.');
							await publish();
						} else {
							report(error, 'Dylen T2 could not complete that action.');
						}
					});
				});
				panel.onDidDispose(() => {
					messages.dispose();
					changeListener.dispose();
					themeListener.dispose();
				});

				try {
					const bytes = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(app, viewer.page));
					const html = new TextDecoder().decode(bytes);
					webview.html = html.replace('<head>', () => `<head>
<meta http-equiv="Content-Security-Policy" content="${escapeAttribute(csp)}">
<base href="${escapeAttribute(assets)}">
<style>body { padding-inline: 0; }</style>
<script src="${escapeAttribute(bridge)}" data-file-base="${escapeAttribute(fileBase)}" data-host-mode="${resolveHostMode()}"></script>`);
				} catch (error) {
					report(error, `Dylen T2 could not load ${viewer.name}.`);
					webview.html = `<p>${viewer.name} could not load. Reopen this file with the Text Editor to continue.</p>`;
				}
			}
		}, { webviewOptions: { retainContextWhenHidden: true } }));
	}
}

module.exports = { activate };
