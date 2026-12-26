/* ============================================
   MDV Comments System — Logic
   Depends on globals from mdv.html:
	 contentArea, editor, currentFileName,
	 isEditing, updatePreview()
   ============================================ */

(function () {
	"use strict";

	// ── State ──────────────────────────────────────
	let comments = [];
	let pendingSelection = null;

	// Expose for mdv.html integration
	window.MdvComments = {
		init,
		applyHighlights,
		parseFromMarkdown,
		renderSidebarComments,
		getComments: () => comments,
		setComments: (c) => { comments = c; renderSidebarComments(); updateBadge(); },
		clearComments: () => { comments = []; renderSidebarComments(); updateBadge(); if (window.saveMdvState) window.saveMdvState(); },
		toast,
		closeSaveDropdown,
	};

	// ── DOM refs (set in init) ─────────────────────
	let contentEl, bubbleEl, panelEl, panelQuoteEl,
		panelInputEl, tooltipEl, tooltipTextEl,
		tooltipMetaEl, toastEl;

	// ── Initialisation ─────────────────────────────
	function init() {
		contentEl = document.getElementById("content");
		bubbleEl = document.getElementById("comment-bubble");
		panelEl = document.getElementById("comment-panel");
		panelQuoteEl = document.getElementById("comment-panel-quote");
		panelInputEl = document.getElementById("comment-panel-input");
		tooltipEl = document.getElementById("comment-tooltip");
		tooltipTextEl = document.getElementById("comment-tooltip-text");
		tooltipMetaEl = document.getElementById("comment-tooltip-meta");
		toastEl = document.getElementById("comment-toast");

		setupSelectionListener();
		setupPanelButtons();
		setupTooltipButtons();
		setupSaveDropdown();
	}

	// ── Selection → Bubble ─────────────────────────
	function setupSelectionListener() {
		contentEl.addEventListener("mouseup", handleTextSelection);
		contentEl.addEventListener("touchend", () => {
			setTimeout(handleTextSelection, 150);
		});

		document.addEventListener("mousedown", (e) => {
			if (!bubbleEl.contains(e.target)) {
				bubbleEl.style.display = "none";
			}
			if (!tooltipEl.contains(e.target) &&
				!e.target.classList.contains("comment-highlight")) {
				hideTooltip();
			}
		});

		bubbleEl.addEventListener("click", () => {
			bubbleEl.style.display = "none";
			if (pendingSelection) openPanel(pendingSelection.quote);
		});
	}

	function handleTextSelection() {
		if (typeof isEditing !== "undefined" && isEditing) return;
		const sel = window.getSelection();
		if (!sel || sel.isCollapsed || !sel.rangeCount) return;

		const range = sel.getRangeAt(0);
		if (!contentEl.contains(range.commonAncestorContainer)) return;

		const quote = sel.toString().trim();
		if (!quote) return;

		pendingSelection = { quote };
		const rect = range.getBoundingClientRect();
		bubbleEl.style.top = (rect.bottom + 6) + "px";
		bubbleEl.style.left = (rect.left + rect.width / 2 - 50) + "px";
		bubbleEl.style.display = "block";
	}

	// ── Comment Panel ──────────────────────────────
	function openPanel(quote) {
		panelQuoteEl.textContent = `"${quote.length > 120 ? quote.slice(0, 120) + "…" : quote}"`;
		panelInputEl.value = "";
		panelEl.classList.add("visible");
		setTimeout(() => panelInputEl.focus(), 350);
	}

	function closePanel() {
		panelEl.classList.remove("visible");
		pendingSelection = null;
	}

	function setupPanelButtons() {
		document.getElementById("comment-cancel-btn").addEventListener("click", closePanel);
		document.getElementById("comment-save-btn").addEventListener("click", () => {
			const text = panelInputEl.value.trim();
			if (text && pendingSelection) {
				addComment(pendingSelection.quote, text);
				toast("Comment added");
			}
			closePanel();
		});

		// Ctrl+Enter to save
		panelInputEl.addEventListener("keydown", (e) => {
			if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
				document.getElementById("comment-save-btn").click();
			}
		});
	}

	// ── Comment CRUD ───────────────────────────────
	function addComment(quote, text) {
		const comment = {
			id: "c" + Date.now() + Math.random().toString(36).slice(2, 6),
			quote,
			text,
			createdAt: new Date().toISOString(),
		};
		comments.push(comment);
		window.getSelection().removeAllRanges();
		applyHighlights();
		updateBadge();
		renderSidebarComments();
		if (window.saveMdvState) {
			window.saveMdvState();
		}
	}

	function deleteComment(id) {
		comments = comments.filter((c) => c.id !== id);
		applyHighlights();
		updateBadge();
		renderSidebarComments();
		toast("Comment removed");
		if (window.saveMdvState) {
			window.saveMdvState();
		}
	}

	// ── Highlight Application ──────────────────────
	const STRUCTURAL_FORBIDDEN_PARENTS = new Set([
		"TABLE", "THEAD", "TBODY", "TFOOT", "TR", "COLGROUP", "UL", "OL",
		"SCRIPT", "STYLE", "NOSCRIPT", "SVG"
	]);
	const BLOCK_BOUNDARY_TAGS = new Set([
		"TD", "TH", "TR", "P", "LI", "H1", "H2", "H3", "H4", "H5", "H6",
		"BLOCKQUOTE", "DIV", "PRE", "DT", "DD", "FIGCAPTION", "SUMMARY"
	]);

	function getClosestBlockAncestor(node) {
		let cur = node.parentElement;
		while (cur && cur !== contentEl) {
			if (BLOCK_BOUNDARY_TAGS.has(cur.tagName)) return cur;
			cur = cur.parentElement;
		}
		return contentEl;
	}

	function isHighlightableTextNode(tn) {
		const parent = tn.parentElement;
		if (!parent) return false;
		if (STRUCTURAL_FORBIDDEN_PARENTS.has(parent.tagName)) return false;
		if (parent.closest(".heading-fold-toggle, .anchor, .mdv-table-resize-handle, .tts-speak-btn, .btn-run-code, .katex-mathml")) {
			return false;
		}
		return true;
	}

	function applyHighlights() {
		if (!contentEl || contentEl.classList.contains("hidden")) {
			console.log("[MDV Comments] applyHighlights skipped: contentEl hidden or missing");
			return;
		}

		// Strip existing marks and normalize each affected parent once
		const dirtyParents = new Set();
		contentEl.querySelectorAll("mark.comment-highlight").forEach((m) => {
			const parent = m.parentNode;
			if (!parent) return;
			while (m.firstChild) parent.insertBefore(m.firstChild, m);
			parent.removeChild(m);
			dirtyParents.add(parent);
		});
		dirtyParents.forEach((p) => p.normalize());

		console.log("[MDV Comments] Applying highlights for", comments.length, "comments");
		comments.forEach((c) => highlightQuote(c.quote, c.id));
	}

	function highlightQuote(quote, commentId) {
		const walker = document.createTreeWalker(contentEl, NodeFilter.SHOW_TEXT);
		const textNodes = [];
		let node;
		while ((node = walker.nextNode())) {
			if (isHighlightableTextNode(node)) textNodes.push(node);
		}

		// Build searchable text with virtual spaces across block/table-cell boundaries
		// so multi-row table & multi-paragraph selections match without corrupting DOM.
		let searchableText = "";
		const charMap = []; // index -> { node, offset } | null (synthetic separator)
		let prevBlock = null;

		for (const tn of textNodes) {
			const block = getClosestBlockAncestor(tn);
			if (prevBlock && block !== prevBlock && searchableText.length > 0 && !/\s$/.test(searchableText)) {
				searchableText += " ";
				charMap.push(null);
			}
			prevBlock = block;
			const val = tn.textContent;
			for (let i = 0; i < val.length; i++) {
				searchableText += val[i];
				charMap.push({ node: tn, offset: i });
			}
		}

		// Try exact match first, then flexible-whitespace match across cells/blocks
		let idx = searchableText.indexOf(quote);
		let matchLen = quote.length;

		if (idx === -1) {
			const words = quote.trim().split(/\s+/).filter(Boolean);
			if (words.length >= 1) {
				const pattern = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+");
				const re = new RegExp(pattern);
				const m = searchableText.match(re);
				if (m) {
					idx = m.index;
					matchLen = m[0].length;
				}
			}
		}

		if (idx === -1) {
			console.log("[MDV Comments] Quote not found in DOM:", quote.substring(0, 60));
			return; // orphaned
		}

		// Collect contiguous per-TextNode slices so we NEVER wrap across <td>/<tr>/<p>/<li>
		const slices = [];
		const qEnd = idx + matchLen;
		let currentSlice = null;

		for (let i = idx; i < qEnd; i++) {
			const entry = charMap[i];
			if (!entry) {
				if (currentSlice) {
					slices.push(currentSlice);
					currentSlice = null;
				}
				continue;
			}
			if (currentSlice && currentSlice.node === entry.node && currentSlice.endOffset === entry.offset) {
				currentSlice.endOffset = entry.offset + 1;
			} else {
				if (currentSlice) slices.push(currentSlice);
				currentSlice = { node: entry.node, startOffset: entry.offset, endOffset: entry.offset + 1 };
			}
		}
		if (currentSlice) slices.push(currentSlice);

		// Wrap each TextNode slice individually (reverse order preserves offsets if a node appears twice)
		for (let i = slices.length - 1; i >= 0; i--) {
			const { node: textNode, startOffset, endOffset } = slices[i];
			if (!textNode.parentNode) continue;
			const sub = textNode.textContent.slice(startOffset, endOffset);
			if (!/\S/.test(sub)) continue;

			let targetNode = textNode;
			if (endOffset < targetNode.length) {
				targetNode.splitText(endOffset);
			}
			if (startOffset > 0) {
				targetNode = targetNode.splitText(startOffset);
			}

			const mark = document.createElement("mark");
			mark.className = "comment-highlight";
			mark.dataset.commentId = commentId;
			targetNode.parentNode.insertBefore(mark, targetNode);
			mark.appendChild(targetNode);

			mark.addEventListener("click", (e) => {
				e.stopPropagation();
				const c = comments.find((x) => x.id === commentId);
				if (c) showTooltip(c, mark);
			});
		}
	}

	// ── Tooltip ────────────────────────────────────
	function showTooltip(comment, anchorEl) {
		tooltipTextEl.textContent = comment.text;
		tooltipMetaEl.textContent = new Date(comment.createdAt).toLocaleString();
		tooltipEl.dataset.commentId = comment.id;
		tooltipEl.style.display = "block";

		const rect = anchorEl.getBoundingClientRect();

		// Position after display so we can measure
		requestAnimationFrame(() => {
			const tw = tooltipEl.offsetWidth;
			const th = tooltipEl.offsetHeight;
			let top = rect.bottom + 8;
			let left = rect.left;

			if (top + th > window.innerHeight) top = rect.top - th - 8;
			if (left + tw > window.innerWidth) left = window.innerWidth - tw - 10;
			if (left < 10) left = 10;

			tooltipEl.style.top = top + "px";
			tooltipEl.style.left = left + "px";
		});
	}

	function hideTooltip() {
		tooltipEl.style.display = "none";
	}

	function setupTooltipButtons() {
		document.getElementById("comment-tooltip-close").addEventListener("click", () => {
			const id = tooltipEl.dataset.commentId;
			if (id) deleteComment(id);
			hideTooltip();
		});
	}

	// ── Markdown Serialisation ─────────────────────
	const START_TAG = "<!-- mdv-comments:start -->";
	const END_TAG = "<!-- mdv-comments:end -->";

	function parseFromMarkdown(text) {
		const si = text.indexOf(START_TAG);
		const ei = text.indexOf(END_TAG);
		if (si !== -1 && ei !== -1 && ei > si) {
			const json = text.substring(si + START_TAG.length, ei).trim();
			try {
				const parsed = JSON.parse(json);
				if (!Array.isArray(parsed)) throw new Error("Embedded comments must be an array.");
				// Ids end up in attribute selectors and DOM attributes, so only accept a strict shape.
				const valid = parsed.filter((c) =>
					c && typeof c === "object" &&
					typeof c.id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(c.id) &&
					typeof c.quote === "string" && typeof c.text === "string");
				const md = text.substring(0, si).trimEnd();
				return { markdown: md, comments: valid };
			} catch (e) {
				console.error("Failed to parse embedded comments:", e);
			}
		}
		return { markdown: text, comments: [] };
	}

	function serializeComments(mdText) {
		if (!comments.length) return mdText;
		return mdText.trimEnd() + "\n\n" +
			START_TAG + "\n" +
			JSON.stringify(comments, null, 2) + "\n" +
			END_TAG + "\n";
	}

	// ── Save / Export ──────────────────────────────
	function downloadFile(content, name, type) {
		const blob = new Blob([content], { type });
		const url = URL.createObjectURL(blob);
		const a = document.createElement("a");
		a.href = url;
		a.download = name;
		a.click();
		URL.revokeObjectURL(url);
	}

	function getSuggestedMarkdownFilename(defaultExt = ".md") {
		const text = window.editor ? window.editor.state.doc.toString() : "";
		let heading = null;

		const lines = text.split(/\r?\n/);
		for (const line of lines) {
			const trimmed = line.trim();
			if (trimmed.startsWith("#")) {
				const h = trimmed.replace(/^#+\s*/, "").trim();
				if (h) {
					heading = h;
					break;
				}
			}
		}

		if (!heading) {
			const fmM = text.match(/^---\r?\n[\s\S]*?title:\s*["']?([^"'\r\n]+)["']?[\s\S]*?---/);
			if (fmM && fmM[1]) {
				heading = fmM[1].trim();
			}
		}

		if (heading) {
			let clean = heading.replace(/[/\\:*?"<>|]/g, "").trim();
			if (clean) {
				if (!clean.toLowerCase().endsWith(defaultExt.toLowerCase())) {
					clean += defaultExt;
				}
				return clean;
			}
		}

		if (window.currentFileName && window.currentFileName !== "Untitled.md" && window.currentFileName !== "scratchpad.md") {
			const base = window.currentFileName.replace(/\.[^.]+$/, "");
			return `${base}${defaultExt}`;
		}
		return `Untitled${defaultExt}`;
	}

	window.saveMarkdownOnly = async function () {
		if (!window.editor) return;
		closeSaveDropdown();
		if (typeof dylenEditorHost !== 'undefined') {
			dylenEditorHost.send('save');
			return;
		}
		const suggested = getSuggestedMarkdownFilename(".md");
		const chosen = typeof window.promptSaveFilename === "function"
			? await window.promptSaveFilename(suggested, "Save Markdown")
			: window.prompt("Save Markdown as:", suggested);
		if (!chosen) return;

		let filename = chosen.trim();
		if (!filename.toLowerCase().endsWith(".md") && !filename.includes(".")) {
			filename += ".md";
		}
		window.currentFileName = filename;
		if (typeof window.updateTabTitle === "function") window.updateTabTitle();

		downloadFile(window.editor.state.doc.toString(), filename, "text/markdown");
		toast("Saved as " + filename);
	};

	window.saveMarkdownWithComments = async function () {
		if (!window.editor) return;
		closeSaveDropdown();
		const suggested = getSuggestedMarkdownFilename(".md");
		const chosen = typeof window.promptSaveFilename === "function"
			? await window.promptSaveFilename(suggested, "Save MD + Comments")
			: window.prompt("Save MD + Comments as:", suggested);
		if (!chosen) return;

		let filename = chosen.trim();
		if (!filename.toLowerCase().endsWith(".md") && !filename.includes(".")) {
			filename += ".md";
		}
		const md = window.editor.state.doc.toString();
		if (typeof dylenEditorHost === 'undefined') {
			window.currentFileName = filename;
			if (typeof window.updateTabTitle === "function") window.updateTabTitle();
		}
		const output = serializeComments(md);
		downloadFile(output, filename, "text/markdown");
		toast(comments.length ? "Saved " + filename + " with " + comments.length + " comment(s)" : "Saved as " + filename);
	};

	window.exportComments = async function (withQuotes) {
		if (!comments.length) {
			toast("No comments to export");
			closeSaveDropdown();
			return;
		}
		closeSaveDropdown();
		const baseSuggested = getSuggestedMarkdownFilename("").replace(/\.md$/i, "");
		const suggested = (baseSuggested || "comments") + "-comments.md";
		const chosen = typeof window.promptSaveFilename === "function"
			? await window.promptSaveFilename(suggested, "Export Comments")
			: window.prompt("Export comments as:", suggested);
		if (!chosen) return;

		let filename = chosen.trim();
		if (!filename.toLowerCase().endsWith(".md") && !filename.includes(".")) {
			filename += ".md";
		}

		let output = "# Comments — " + (window.currentFileName || "Untitled") + "\n";
		output += "# Exported " + new Date().toLocaleString() + "\n\n";

		comments.forEach((c, i) => {
			output += "---\n";
			output += "### Comment " + (i + 1) + "\n";
			if (withQuotes) {
				output += "> \"" + c.quote + "\"\n\n";
			}
			output += c.text + "\n\n";
		});

		downloadFile(output, filename, "text/markdown");
		toast("Comments exported as " + filename);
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

	async function copyToClipboard(text, successMsg) {
		try {
			if (navigator.clipboard && window.isSecureContext) {
				await navigator.clipboard.writeText(text);
			} else {
				fallbackCopy(text);
			}
			toast(successMsg || "Copied to clipboard");
		} catch (err) {
			console.error("Failed to copy:", err);
			toast("Copy failed");
		}
		closeSaveDropdown();
	}

	window.copyMarkdownOnly = function () {
		if (!window.editor) return;
		copyToClipboard(window.editor.state.doc.toString(), "Markdown copied");
	};

	window.copyMarkdownWithComments = function () {
		if (!window.editor) return;
		const md = window.editor.state.doc.toString();
		const output = serializeComments(md);
		copyToClipboard(output, "Markdown + Comments copied");
	};

	window.copyCommentsToClipboard = function (withQuotes) {
		if (!comments.length) {
			toast("No comments to copy");
			closeSaveDropdown();
			return;
		}
		let output = "# Comments — " + (window.currentFileName || "Untitled") + "\n\n";
		comments.forEach((c, i) => {
			output += "---\n";
			output += "### Comment " + (i + 1) + "\n";
			if (withQuotes) {
				output += "> \"" + c.quote + "\"\n\n";
			}
			output += c.text + "\n\n";
		});
		copyToClipboard(output.trim(), "Comments copied");
	};

	// ── Save Dropdown ──────────────────────────────
	function setupSaveDropdown() {
		const chevron = document.getElementById("save-chevron-btn");
		const mainBtn = document.getElementById("save-main-btn");
		const menu = document.getElementById("save-dropdown-menu");
		if (!chevron || !mainBtn || !menu) return;

		const originalParent = menu.parentNode;

		function mountToBody() {
			if (menu.parentNode !== document.body) {
				document.body.appendChild(menu);
			}
		}

		function unmountFromBody() {
			if (originalParent && menu.parentNode !== originalParent) {
				originalParent.appendChild(menu);
			}
		}

		function measureMenu() {
			// Briefly show the menu off-screen so we can read its real size
			const prevVisible = menu.classList.contains("visible");
			const prevVisibility = menu.style.visibility;
			if (!prevVisible) {
				menu.style.visibility = "hidden";
				menu.classList.add("visible");
			}
			const width = menu.offsetWidth || 220;
			const height = menu.offsetHeight || 0;
			if (!prevVisible) {
				menu.classList.remove("visible");
				menu.style.visibility = prevVisibility;
			}
			return { width, height };
		}

		function positionMenu() {
			const r = chevron.getBoundingClientRect();
			const vw = window.innerWidth;
			const vh = window.innerHeight;
			const { width: measuredWidth, height } = measureMenu();

			// Constrain width so a fixed-position menu doesn't stretch to fill the viewport
			const width = Math.min(Math.max(measuredWidth, 220), vw - 16);
			menu.style.width = `${width}px`;

			let left = r.right - width;
			if (left < 8) left = 8;
			if (left + width > vw - 8) left = Math.max(8, vw - width - 8);

			let top = r.bottom + 4;
			// If the menu would overflow the bottom, open it upward when there is room
			if (top + height > vh - 8 && r.top - height - 4 > 8) {
				top = r.top - height - 4;
			}

			menu.style.position = "fixed";
			menu.style.top = `${top}px`;
			menu.style.left = `${left}px`;
		}

		function openMenu() {
			if (typeof closeOpenDropdown === "function") closeOpenDropdown();
			mountToBody();
			positionMenu();
			menu.classList.add("visible");
			chevron.setAttribute("aria-expanded", "true");
		}

		function closeMenu() {
			menu.classList.remove("visible");
			chevron.setAttribute("aria-expanded", "false");
			// Move back so it stays with the component when hidden
			unmountFromBody();
			menu.style.width = "";
		}

		function toggleFromPointer(e) {
			e.stopPropagation();
			if (menu.classList.contains("visible")) {
				closeMenu();
			} else {
				openMenu();
				// Force a reflow so iOS reliably renders the fixed menu
				void menu.offsetHeight;
			}
		}

		chevron.addEventListener("click", toggleFromPointer);

		// iOS PWA / Safari sometimes swallows click inside scroll containers;
		// also listen to touch end and deduplicate against the click.
		let touchHandled = false;
		// A swipe that starts on the chevron scrolls the header and must not open the menu
		let touchStartX = 0;
		chevron.addEventListener("touchstart", (e) => {
			touchStartX = e.changedTouches[0].clientX;
		}, { passive: true });
		chevron.addEventListener("touchend", (e) => {
			if (Math.abs(e.changedTouches[0].clientX - touchStartX) > 10) return;
			e.preventDefault();
			if (!touchHandled) {
				touchHandled = true;
				toggleFromPointer(e);
				setTimeout(() => { touchHandled = false; }, 300);
			}
		});

		chevron.addEventListener("keydown", (e) => {
			if (e.key === "Enter" || e.key === " ") {
				e.preventDefault();
				if (menu.classList.contains("visible")) {
					closeMenu();
				} else {
					openMenu();
				}
			}
		});

		mainBtn.addEventListener("click", () => {
			window.saveMarkdownOnly();
		});

		document.addEventListener("click", (e) => {
			if (!menu.contains(e.target) && !chevron.contains(e.target)) {
				closeMenu();
			}
		});

		document.addEventListener("keydown", (e) => {
			if (e.key === "Escape") closeMenu();
		});
	}

	function closeSaveDropdown() {
		const menu = document.getElementById("save-dropdown-menu");
		const chevron = document.getElementById("save-chevron-btn");
		const wrapper = document.getElementById("save-dropdown-wrapper");
		if (menu) {
			menu.classList.remove("visible");
			menu.style.width = "";
			if (wrapper && menu.parentNode !== wrapper) wrapper.appendChild(menu);
		}
		if (chevron) chevron.setAttribute("aria-expanded", "false");
	}

	// ── Sidebar Comments Panel ─────────────────────
	function renderSidebarComments() {
		const listEl = document.getElementById("sidebar-comments-list");
		const countEl = document.getElementById("sidebar-comment-count");
		if (!listEl) return;

		if (countEl) countEl.textContent = comments.length > 0 ? comments.length : "";

		if (comments.length === 0) {
			listEl.innerHTML = '<div class="text-gray-400 text-xs italic p-8 text-center">No comments yet.</div>';
			return;
		}

		listEl.innerHTML = "";
		comments.forEach((c) => {
			const item = document.createElement("div");
			item.className = "sidebar-comment-item";
			item.dataset.commentId = c.id;

			const quoteEl = document.createElement("div");
			quoteEl.className = "sidebar-comment-item-quote";
			quoteEl.textContent = c.quote.length > 80 ? c.quote.slice(0, 80) + "…" : c.quote;

			const textEl = document.createElement("div");
			textEl.className = "sidebar-comment-item-text";
			textEl.textContent = c.text;

			const metaEl = document.createElement("div");
			metaEl.className = "sidebar-comment-item-meta";
			metaEl.textContent = new Date(c.createdAt).toLocaleString();

			item.appendChild(quoteEl);
			item.appendChild(textEl);
			item.appendChild(metaEl);

			item.addEventListener("click", () => navigateToComment(c));
			listEl.appendChild(item);
		});
	}

	function navigateToComment(comment) {
		// Switch to view mode if in editor mode
		if (typeof isEditing !== "undefined" && isEditing) {
			const toggleBtn = document.getElementById("toggle-edit-btn");
			if (toggleBtn) toggleBtn.click();
			// Wait for preview to render before scrolling
			setTimeout(() => scrollToCommentMark(comment), 120);
		} else {
			scrollToCommentMark(comment);
		}

		// Close sidebar on mobile devices to reveal the comment/preview
		if (window.innerWidth < 768) {
			if (document.body.classList.contains("mobile-sidebar-active")) {
				document.body.classList.remove("mobile-sidebar-active");
			}
		}
	}

	function scrollToCommentMark(comment) {
		const marks = Array.from(document.querySelectorAll(`.comment-highlight[data-comment-id="${CSS.escape(comment.id)}"]`));
		if (marks.length > 0) {
			marks[0].scrollIntoView({ behavior: "smooth", block: "center" });
			marks.forEach((m) => {
				m.classList.add("comment-highlight-flash");
				setTimeout(() => m.classList.remove("comment-highlight-flash"), 1000);
			});
			showTooltip(comment, marks[0]);
		} else {
			toast("Comment not found in current view");
		}
	}

	// ── Badge ──────────────────────────────────────
	function updateBadge() {
		let badge = document.getElementById("comment-count-badge");
		if (comments.length > 0) {
			if (!badge) {
				badge = document.createElement("span");
				badge.id = "comment-count-badge";
				badge.className = "comment-count-badge";
				document.getElementById("save-main-btn").appendChild(badge);
			}
			badge.textContent = comments.length;
		} else if (badge) {
			badge.remove();
		}
	}

	// ── Toast ──────────────────────────────────────
	function toast(msg) {
		toastEl.textContent = msg;
		toastEl.classList.add("visible");
		setTimeout(() => toastEl.classList.remove("visible"), 2000);
	}
})();
