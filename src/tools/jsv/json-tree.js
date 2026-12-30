/**
 * json-tree.js — Collapsible JSON tree view.
 *
 * Usage:
 *   const treeView = window.createJsonTreeView({
 *       roots: [treeRootEl, treeMobileEl],
 *       getEditor: () => editor,        // returns current CM EditorView
 *       EditorView: EditorView           // the CM EditorView class
 *   });
 *
 *   treeView.buildTree(text);
 *   treeView.debouncedBuildTree(text);
 *   treeView.expandAll();
 *   treeView.collapseAll();
 *
 * Depends on: json-repair.js (window.JsonRepair)
 */
(function () {
	'use strict';

	window.createJsonTreeView = function (config) {
		const { roots, getEditor, EditorView } = config;
		const MAX_TREE_DEPTH = 64;
		const BATCH_SIZE = 200;

		let currentOffsetMap = null;
		let currentTreeText = null;
		let lastData = null;
		let lastHasData = false;
		let activeRoot = null;
		let buildTreeTimer = null;
		let pendingTreeText = null;
		// Stores lazily-unrendered object/array metadata per node element without leaking references.
		let nodeMetaMap = new WeakMap();

		function pickActiveRoot() {
			const isMobile = window.innerWidth < 768;
			if (isMobile && roots[1]) return roots[1];
			return roots.find(r => r && r.offsetParent !== null) || roots[0] || null;
		}

		// Single delegated click listener per root handles toggles and jump-to-editor.
		roots.forEach(root => {
			if (!root) return;
			root.addEventListener('click', (e) => {
				const toggle = e.target.closest('.json-toggle');
				if (toggle && root.contains(toggle)) {
					e.stopPropagation();
					const node = toggle.closest('.json-node');
					if (!node) return;
					if (node.classList.contains('collapsed')) {
						ensureNodeChildren(node);
						node.classList.remove('collapsed');
					} else {
						node.classList.add('collapsed');
					}
					return;
				}
				const content = e.target.closest('.json-node-content');
				if (content && root.contains(content)) {
					e.stopPropagation();
					const node = content.closest('.json-node');
					if (node) jumpToNode(node);
				}
			});
		});

		window.addEventListener('resize', () => {
			if (!lastHasData) return;
			const nextRoot = pickActiveRoot();
			if (nextRoot && nextRoot !== activeRoot) {
				renderIntoRoot(nextRoot, lastData);
			}
		});

		function renderIntoRoot(targetRoot, data) {
			roots.forEach(r => { if (r) r.innerHTML = ''; });
			activeRoot = targetRoot;
			nodeMetaMap = new WeakMap();
			if (!targetRoot) return;
			const { warning } = window.JsonRepair.analyze(currentTreeText);
			if (warning) {
				const note = document.createElement('div');
				note.className = 'json-tree-warning';
				note.textContent = warning;
				targetRoot.appendChild(note);
			}
			targetRoot.appendChild(renderNode(null, data, true, null, [], new WeakSet()));
		}

		// ── buildTree ────────────────────────────────────────────────

		function buildTree(text) {
			// An explicit build supersedes any pending debounced one, so the tree is not rebuilt twice.
			if (buildTreeTimer) { clearTimeout(buildTreeTimer); buildTreeTimer = null; }
			pendingTreeText = null;
			const empty = '<div class="json-empty-message">Editor is empty. Paste or type JSON to see the tree view.</div>';
			roots.forEach(r => { if (r) r.innerHTML = ''; });
			currentOffsetMap = null;

			if (!text || text.trim() === '') {
				currentTreeText = null;
				lastData = null;
				lastHasData = false;
				activeRoot = null;
				nodeMetaMap = new WeakMap();
				roots.forEach(r => { if (r) r.innerHTML = empty; });
				return;
			}

			const { data, error, message: diagnostic } = window.JsonRepair.analyze(text);
			if (!error) {
				currentTreeText = text;
				lastData = data;
				lastHasData = true;
				try {
					renderIntoRoot(pickActiveRoot(), data);
					return;
				} catch (renderError) {
					console.error('[JSON Tree] Render failed', renderError);
				}
			}
			currentTreeText = null;
			lastData = null;
			lastHasData = false;
			activeRoot = null;
			nodeMetaMap = new WeakMap();
			roots.forEach(r => {
				if (!r) return;
				const container = document.createElement('div');
				container.className = 'json-error-container';
				const title = document.createElement('div');
				title.className = 'json-error-title';
				title.textContent = error ? 'Invalid JSON' : 'Tree unavailable';
				const message = document.createElement('div');
				message.className = 'json-error-message';
				message.textContent = diagnostic || 'Could not display this tree. Your text is still available.';
				container.append(title, message);
				r.replaceChildren(container);
				if (!error) return;
				const button = document.createElement('button');
				button.type = 'button';
				button.className = 'json-error-btn';
				button.textContent = 'Review repair';
				button.addEventListener('click', () => {
					if (typeof window.repairJsonAction === 'function') window.repairJsonAction();
				});
				container.appendChild(button);
			});
		}

		function debouncedBuildTree(text) {
			pendingTreeText = text;
			if (buildTreeTimer) clearTimeout(buildTreeTimer);
			buildTreeTimer = setTimeout(() => buildTree(text), 300);
		}

		function ensureNodeChildren(node, seen) {
			const meta = nodeMetaMap.get(node);
			if (!meta || meta.rendered) return;
			meta.rendered = true;
			const { value, isArray, currentPath, childrenEl } = meta;
			if (currentPath.length >= MAX_TREE_DEPTH) {
				const note = document.createElement('div');
				note.className = 'json-empty-message';
				note.textContent = `Maximum nesting depth (${MAX_TREE_DEPTH}) reached.`;
				childrenEl.appendChild(note);
				return;
			}
			const keys = isArray ? null : Object.keys(value);
			const count = isArray ? value.length : keys.length;
			let next = 0;
			const more = document.createElement('button');
			more.className = 'json-error-btn';
			more.type = 'button';
			function appendBatch(activeSeen) {
				more.remove();
				const frag = document.createDocumentFragment();
				const end = Math.min(next + BATCH_SIZE, count);
				for (; next < end; next++) {
					const key = isArray ? next : keys[next];
					frag.appendChild(renderNode(isArray ? null : key, value[key], next === count - 1,
						isArray ? next : null, currentPath, activeSeen));
				}
				if (next < count) {
					more.textContent = 'Show more (' + (count - next) + ' remaining)';
					frag.appendChild(more);
				}
				childrenEl.appendChild(frag);
			}
			more.onclick = () => appendBatch(new WeakSet());
			appendBatch(seen || new WeakSet());
		}

		function jumpToNode(node) {
			const pathKey = node.dataset.path;
			if (!pathKey) return;
			const editor = getEditor();
			if (!editor) return;

			const editorText = editor.state.doc.toString();
			let activeMap = currentOffsetMap;
			if (currentTreeText !== editorText) return;
			if (!activeMap) {
				try {
					activeMap = window.JsonRepair.buildOffsetMap(editorText);
					currentOffsetMap = activeMap;
				} catch (err) {
					console.error('[JSON Tree] Failed to build offset map:', err);
					return;
				}
			}

			if (!activeMap.has(pathKey)) return;

			const offset = activeMap.get(pathKey);
			if (offset < 0 || offset >= editorText.length) return;

			let end = offset;
			if (editorText[offset] === '"') {
				end++;
				while (end < editorText.length && editorText[end] !== '"') {
					if (editorText[end] === '\\') end++;
					end++;
				}
				end++;
			} else if (editorText[offset] === '{' || editorText[offset] === '[') {
				end = offset + 1;
			} else {
				while (end < editorText.length && /[^,\]\}\s]/.test(editorText[end])) end++;
			}

			editor.dispatch({
				selection: { anchor: offset, head: end },
				effects: EditorView.scrollIntoView(offset, { y: 'center' }),
				scrollIntoView: true
			});
			requestAnimationFrame(() => editor.focus());

			node.classList.add('tree-node-active');
			setTimeout(() => node.classList.remove('tree-node-active'), 600);
		}

		// ── renderNode ───────────────────────────────────────────────

		function renderNode(key, value, isLast, index, path, seen) {
			const node = document.createElement('div');
			const depth = path.length;
			const isObjVal = value !== null && typeof value === 'object';
			const isCircular = isObjVal && seen.has(value);
			const childCount = (isObjVal && !isCircular)
				? (Array.isArray(value) ? value.length : Object.keys(value).length)
				: 0;
			const shouldAutoExpand = isObjVal && !isCircular && depth < MAX_TREE_DEPTH &&
				(depth === 0 || (depth === 1 && childCount <= 12));
			node.className = shouldAutoExpand ? 'json-node' : 'json-node collapsed';

			const currentPath = index !== null ? [...path, index] : (key !== null ? [...path, key] : path);
			node.dataset.path = JSON.stringify(currentPath);

			const content = document.createElement('span');
			content.className = 'json-node-content';

			if (index !== null) {
				const indexSpan = document.createElement('span');
				indexSpan.className = 'json-index';
				indexSpan.textContent = `[${index}]`;
				content.appendChild(indexSpan);
			}

			if (key !== null) {
				const keySpan = document.createElement('span');
				keySpan.className = 'json-key';
				keySpan.textContent = JSON.stringify(key) + ": ";
				content.appendChild(keySpan);
			}

			if (isObjVal && !isCircular) {
				const isArray = Array.isArray(value);
				const openBracket = isArray ? '[' : '{';
				const closeBracket = isArray ? ']' : '}';

				const label = document.createElement('span');
				label.textContent = openBracket;
				content.appendChild(label);

				const ellipsis = document.createElement('span');
				ellipsis.className = 'json-ellipsis collapsed-only';
				ellipsis.textContent = '...';
				content.appendChild(ellipsis);

				const closeLabel = document.createElement('span');
				closeLabel.className = 'collapsed-only';
				closeLabel.textContent = closeBracket + (isLast ? '' : ',');
				content.appendChild(closeLabel);

				const meta = document.createElement('span');
				meta.className = 'json-meta';
				meta.textContent = `${childCount} ${isArray ? 'item' : 'field'}${childCount !== 1 ? 's' : ''}`;
				content.appendChild(meta);

				const toggle = document.createElement('div');
				toggle.className = 'json-toggle';
				node.appendChild(toggle);

				const children = document.createElement('div');
				children.className = 'json-children';

				nodeMetaMap.set(node, {
					value,
					isArray,
					currentPath,
					childrenEl: children,
					rendered: false
				});

				if (shouldAutoExpand) {
					seen.add(value);
					try {
						ensureNodeChildren(node, seen);
					} finally {
						seen.delete(value);
					}
				}
				node.appendChild(content);
				node.appendChild(children);

				const footer = document.createElement('div');
				footer.className = 'json-bracket-closing expanded-only';
				footer.textContent = closeBracket + (isLast ? '' : ',');
				node.appendChild(footer);
			} else {
				const valSpan = document.createElement('span');
				const type = isCircular ? 'null' : (value === null ? 'null' : typeof value);
				valSpan.className = `json-value-${type}`;
				valSpan.textContent = isCircular
					? '(circular)'
					: (type === 'string'
						? (JSON.stringify(value.length > 200 ? value.substring(0, 200) + '...' : value))
						: String(value));
				content.appendChild(valSpan);

				const badge = document.createElement('span');
				badge.className = `json-type-badge json-type-${type}`;
				badge.textContent = isCircular ? 'circular' : (type === 'string' ? `str·${value.length}` : type);
				content.appendChild(badge);

				if (!isLast) content.appendChild(document.createTextNode(','));
				node.appendChild(content);
			}

			return node;
		}

		// ── Expand / Collapse ────────────────────────────────────────

		function expandAll() {
			if (buildTreeTimer && pendingTreeText !== null) buildTree(pendingTreeText);
			const root = activeRoot || pickActiveRoot();
			if (!root) return;
			// Breadth-first expansion so lazily-created children are visited once in O(N).
			const MAX_EXPAND_NODES = 10000;
			const queue = Array.from(root.querySelectorAll('.json-node.collapsed'));
			let head = 0;
			let expanded = 0;
			while (head < queue.length && expanded < MAX_EXPAND_NODES) {
				const n = queue[head++];
				if (!n.classList.contains('collapsed')) continue;
				ensureNodeChildren(n);
				n.classList.remove('collapsed');
				expanded++;
				const childrenEl = n.querySelector(':scope > .json-children');
				if (childrenEl) {
					const subCollapsed = childrenEl.querySelectorAll(':scope > .json-node.collapsed');
					for (const child of subCollapsed) queue.push(child);
				}
			}
		}

		function collapseAll() {
			roots.forEach(root => {
				if (!root) return;
				root.querySelectorAll('.json-node').forEach(n => n.classList.add('collapsed'));
			});
		}

		// ── Public API ───────────────────────────────────────────────

		return { buildTree, debouncedBuildTree, expandAll, collapseAll };
	};
})();
