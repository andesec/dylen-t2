    const MAX_TABS = 10;
    const STORAGE_KEY = 'dylen_workspace_tabs';
    const LEGACY_STORAGE_KEY = 'andesec_workspace_tabs';
    const WORKSPACE_REDIRECT_KEY = 'dylen_text_tools_always_open_workspace';
    const LEGACY_WORKSPACE_REDIRECT_KEY = 'text_tools_always_open_workspace';
    const NEW_TAB_URL = 'tools.html';
    
    let tabs = [];
    let activeTabId = null;
    let tabIdCounter = 0;

    const tabsContainer = document.getElementById('tabs-container');
    const contentContainer = document.getElementById('workspace-content');
    const addTabBtn = document.getElementById('add-tab-btn');
    const workspaceRedirectToggle = document.getElementById('workspaceRedirectToggle');
    const toolPicker = document.getElementById('tool-picker');

    const TOOL_MAP = {
      'mdv.html': { name: 'MD Explorer', icon: 'ph ph-file-md', bg: 'tool-bg-mdv' },
      'jsv.html': { name: 'JSON Explorer', icon: 'ph ph-code', bg: 'tool-bg-jsv' },
      'diff.html': { name: 'Diff Explorer', icon: 'ph ph-git-diff', bg: 'tool-bg-diff' },
      'tts.html': { name: 'Local TTS', icon: 'ph ph-speaker-high', bg: 'tool-bg-tts' },
      'pdf2md.html': { name: 'PDF → Markdown', icon: 'ph ph-file-text', bg: 'tool-bg-pdf2md' },
      'pdf.html': { name: 'PDF Splitter', icon: 'ph ph-file-pdf', bg: 'tool-bg-pdf' },
      'utv.html': { name: 'Base64 & URL', icon: 'ph ph-arrows-left-right', bg: 'tool-bg-utv' }
    };

    // Pages a workspace tab may load. Anything else (external origins,
    // protocol-relative paths, javascript: URLs, other site paths) is rejected.
    const ALLOWED_TAB_PAGES = new Set([...Object.keys(TOOL_MAP), NEW_TAB_URL]);
    const POST_TARGET_ORIGIN = window.location.origin !== 'null' ? window.location.origin : '*';

    function sanitizeTabUrl(rawUrl) {
      if (typeof rawUrl !== 'string' || rawUrl === '') return NEW_TAB_URL;
      try {
        const base = new URL(window.location.href);
        const resolved = new URL(rawUrl, base);
        if (resolved.origin !== base.origin) return NEW_TAB_URL;
        const dir = base.pathname.replace(/[^/]*$/, '');
        if (!resolved.pathname.startsWith(dir)) return NEW_TAB_URL;
        const page = resolved.pathname.slice(dir.length);
        if (!ALLOWED_TAB_PAGES.has(page)) return NEW_TAB_URL;
        return page + resolved.search + resolved.hash;
      } catch (e) {
        console.error('Rejected invalid tab URL:', e);
        return NEW_TAB_URL;
      }
    }

    function getToolItems() {
      return Object.entries(TOOL_MAP).map(([url, info]) => ({
        url,
        name: info.name,
        icon: info.icon,
        bg: info.bg
      }));
    }

    /** Create a tool-badge DOM element */
    function createToolBadge(icon, bg, extraClass) {
      const badge = document.createElement('span');
      badge.className = `tool-badge ${bg || ''}${extraClass ? ' ' + extraClass : ''}`;
      const i = document.createElement('i');
      i.className = icon || '';
      badge.appendChild(i);
      return badge;
    }

    let toolPickerOpen = false;
    let toolPickerActiveIndex = 0;

    function renderToolPicker() {
      if (!toolPicker) return;
      toolPicker.innerHTML = '';
      const items = getToolItems();
      items.forEach(({ url, name, icon, bg }, index) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tool-picker-item';
        btn.setAttribute('role', 'menuitem');
        btn.dataset.url = url;
        btn.dataset.name = name;
        btn.dataset.index = String(index);

        const badgeEl = createToolBadge(icon, bg);

        const labelEl = document.createElement('span');
        labelEl.textContent = name;

        const metaEl = document.createElement('span');
        metaEl.className = 'tool-picker-meta';
        metaEl.textContent = url;

        btn.appendChild(badgeEl);
        btn.appendChild(labelEl);
        btn.appendChild(metaEl);

        btn.addEventListener('click', () => {
          openSelectedTool(url, name);
        });
        btn.addEventListener('focus', () => {
          toolPickerActiveIndex = index;
        });

        toolPicker.appendChild(btn);
      });
    }

    function setToolPickerOpen(open) {
      if (!toolPicker || !addTabBtn) return;
      toolPickerOpen = open;
      toolPicker.hidden = !open;
      addTabBtn.setAttribute('aria-expanded', open ? 'true' : 'false');

      if (open) {
        positionToolPicker();
        toolPickerActiveIndex = 0;
        focusToolPickerItem(toolPickerActiveIndex);
      }
    }

    function toggleToolPicker() {
      setToolPickerOpen(!toolPickerOpen);
    }

    function closeToolPicker() {
      setToolPickerOpen(false);
    }

    function positionToolPicker() {
      if (!toolPicker || !addTabBtn) return;
      const btnRect = addTabBtn.getBoundingClientRect();
      const margin = 8;
      const viewportWidth = document.documentElement.clientWidth;
      const viewportHeight = document.documentElement.clientHeight;

      toolPicker.style.left = '0px';
      toolPicker.style.top = '0px';
      const pickerRect = toolPicker.getBoundingClientRect();

      const desiredTop = Math.min(btnRect.bottom + margin, viewportHeight - pickerRect.height - margin);
      const desiredLeft = Math.min(
        Math.max(margin, btnRect.right - pickerRect.width),
        viewportWidth - pickerRect.width - margin
      );

      toolPicker.style.top = `${Math.max(margin, desiredTop)}px`;
      toolPicker.style.left = `${desiredLeft}px`;
    }

    function focusToolPickerItem(index) {
      if (!toolPicker) return;
      const items = Array.from(toolPicker.querySelectorAll('.tool-picker-item'));
      if (items.length === 0) return;
      const clamped = ((index % items.length) + items.length) % items.length;
      toolPickerActiveIndex = clamped;
      items[clamped].focus();
    }

    function openSelectedTool(url, name) {
      closeToolPicker();
      if (tabs.length >= MAX_TABS) {
        alert('Maximum limit of ' + MAX_TABS + ' tabs reached.');
        return;
      }
      createTab(url, name);
    }

    function getNextToolNumber(name) {
      let max = 0;
      tabs.forEach(t => {
        if (t.assignedName && t.assignedName.startsWith(name + '-')) {
          const num = parseInt(t.assignedName.substring(name.length + 1));
          if (!isNaN(num) && num > max) max = num;
        }
      });
      return max + 1;
    }

    function init() {
      if (workspaceRedirectToggle) {
        let shouldRedirect = false;
        try {
          shouldRedirect = localStorage.getItem(WORKSPACE_REDIRECT_KEY) === 'true' ||
            localStorage.getItem(LEGACY_WORKSPACE_REDIRECT_KEY) === 'true';
        } catch (e) { /* storage unavailable */ }
        workspaceRedirectToggle.checked = shouldRedirect;
        workspaceRedirectToggle.addEventListener('change', () => {
          try {
            localStorage.setItem(WORKSPACE_REDIRECT_KEY, workspaceRedirectToggle.checked ? 'true' : 'false');
            localStorage.removeItem(LEGACY_WORKSPACE_REDIRECT_KEY);
          } catch (e) { /* storage unavailable */ }
        });
      }
      loadState();
      
      if (tabs.length === 0) {
        createTab(NEW_TAB_URL, 'New Tab');
      } else {
        renderTabs();
        if (!tabs.find(t => t.id === activeTabId)) {
          activeTabId = tabs[0].id;
        }
        activateTab(activeTabId);
      }

      renderToolPicker();

      addTabBtn.addEventListener('click', (e) => {
        if (e.shiftKey) {
          if (tabs.length < MAX_TABS) {
            createTab(NEW_TAB_URL, 'New Tab');
          } else {
            alert('Maximum limit of ' + MAX_TABS + ' tabs reached.');
          }
          return;
        }
        toggleToolPicker();
      });

      addTabBtn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggleToolPicker();
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          setToolPickerOpen(true);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          closeToolPicker();
        }
      });

      document.addEventListener('keydown', (e) => {
        if (!toolPickerOpen) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          closeToolPicker();
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          focusToolPickerItem(toolPickerActiveIndex + 1);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          focusToolPickerItem(toolPickerActiveIndex - 1);
        } else if (e.key === 'Enter') {
          e.preventDefault();
          const items = Array.from(toolPicker.querySelectorAll('.tool-picker-item'));
          const active = items[toolPickerActiveIndex];
          if (!active) return;
          if (!active.dataset.url || !active.dataset.name) return;
          openSelectedTool(active.dataset.url, active.dataset.name);
        }
      });

      document.addEventListener('mousedown', (e) => {
        if (!toolPickerOpen) return;
        if (toolPicker.contains(e.target)) return;
        if (addTabBtn && addTabBtn.contains(e.target)) return;
        closeToolPicker();
      });

      document.addEventListener('focusin', (e) => {
        if (!toolPickerOpen) return;
        if (toolPicker.contains(e.target)) return;
        if (addTabBtn && addTabBtn.contains(e.target)) return;
        closeToolPicker();
      });

      window.addEventListener('resize', () => {
        if (!toolPickerOpen) return;
        positionToolPicker();
      });

      document.addEventListener('scroll', () => {
        if (!toolPickerOpen) return;
        positionToolPicker();
      }, true);
    }

    function getToolInfo(url) {
      if (!url) return null;
      const cleanUrl = url.split('?')[0].split('#')[0];
      const pathParts = cleanUrl.split('/');
      const filename = pathParts[pathParts.length - 1];
      return TOOL_MAP[filename] || null;
    }

    function loadState() {
      try {
        let stored = localStorage.getItem(STORAGE_KEY);
        if (!stored) {
          stored = localStorage.getItem(LEGACY_STORAGE_KEY);
          if (stored) {
            localStorage.setItem(STORAGE_KEY, stored);
            localStorage.removeItem(LEGACY_STORAGE_KEY);
          }
        }
        if (stored) {
          const parsed = JSON.parse(stored);
          tabs = Array.isArray(parsed.tabs) ? parsed.tabs.filter(t => t && Number.isInteger(t.id)) : [];
          activeTabId = parsed.activeTabId ?? null;
          tabs.forEach(t => { t.url = sanitizeTabUrl(t.url); });
          // Find max id, resolve tool info, and clean up legacy data
          tabs.forEach(t => {
            if (t.id >= tabIdCounter) tabIdCounter = t.id + 1;
            // Clean up legacy iconClass property
            delete t.iconClass;
            const info = getToolInfo(t.url);
            if (info) {
              t.icon = info.icon;
              t.bg = info.bg;
              if (!t.url.includes('show_chrome=1')) {
                t.url += (t.url.includes('?') ? '&' : '?') + 'show_chrome=1';
              }
              // Fix corrupted or legacy titles from migration
              if (t.title) {
                t.title = t.title
                  .replace(/\s*[-—]\s*Andesec(\s*Text\s*Tools)?/gi, '')
                  .replace(/\s*[-—]\s*Text\s*Tools/gi, '')
                  .trim();
                if (t.title.startsWith('ph ') || t.title.startsWith('ph-') || t.title === 'Tool' || t.title === 'New Tab') {
                  t.title = t.assignedName || info.name;
                }
              }
            }
          });
        }
      } catch (e) {
        console.error('Failed to load tabs state', e);
      }
    }

    function saveState() {
      const stateToSave = {
        // Viewers can derive live titles from the user's document. Keep
        // converted values out of the saved list, even after a reload.
        tabs: tabs.map(t => ({
          id: t.id, url: t.url, assignedName: t.assignedName, icon: t.icon, bg: t.bg,
          title: new URLSearchParams(t.url.split('?')[1]).get('from') === 'utv'
            ? t.assignedName || getToolInfo(t.url)?.name : t.title
        })),
        activeTabId: activeTabId
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stateToSave));
    }

    function createTab(url, title) {
      const id = tabIdCounter++;
      const info = getToolInfo(url);
      let targetUrl = url;
      if (url && url !== NEW_TAB_URL && !targetUrl.includes('show_chrome=1')) {
        targetUrl += (targetUrl.includes('?') ? '&' : '?') + 'show_chrome=1';
      }
      const tab = { id, url: targetUrl, title, icon: info ? info.icon : null, bg: info ? info.bg : null };
      tabs.push(tab);
      activeTabId = id;
      saveState();
      renderTabs();
      activateTab(id);
    }

    function closeTab(id, event) {
      event.stopPropagation();
      if (!confirm('Are you sure you want to close this tab? All saved data for this tool will be permanently deleted.')) {
        return;
      }

      const idx = tabs.findIndex(t => t.id === id);
      if (idx === -1) return;
      
      finishConversion(id, 'The new tab closed. Retry or copy the output.');
      for (const [target, job] of conversions) {
        if (job.sourceId === id) finishConversion(target, 'Source closed.');
      }

      // Cleanup localStorage for this tab's tool data
      const tabSuffix = `_tab_${id}`;
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key && key.endsWith(tabSuffix)) {
          localStorage.removeItem(key);
        }
      }

      // Remove DOM elements
      const tabEl = document.getElementById(`tab-${id}`);
      const iframeEl = document.getElementById(`iframe-${id}`);
      if (tabEl) tabEl.remove();
      if (iframeEl) iframeEl.remove();
      
      tabs.splice(idx, 1);
      
      if (tabs.length === 0) {
        createTab(NEW_TAB_URL, 'New Tab');
        return;
      }

      if (activeTabId === id) {
        // Activate the one to the left, or right if it was the first
        const nextIdx = Math.max(0, idx - 1);
        activeTabId = tabs[nextIdx].id;
      }
      
      saveState();
      renderTabs();
      activateTab(activeTabId);
    }

    function activateTab(id) {
      activeTabId = id;
      
      // Update Tab UI
      document.querySelectorAll('.workspace-tab').forEach(el => {
        if (el.id === `tab-${id}`) {
          el.classList.add('active');
          el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
        } else {
          el.classList.remove('active');
        }
      });
      
      // Update Iframes
      let iframe = document.getElementById(`iframe-${id}`);
      if (!iframe) {
        const tabData = tabs.find(t => t.id === id);
        if (!tabData) return;
        iframe = document.createElement('iframe');
        iframe.id = `iframe-${id}`;
        iframe.name = `tab_${id}`;
        iframe.className = 'workspace-iframe';
        const safeUrl = sanitizeTabUrl(tabData.url);
        const urlObj = new URL(safeUrl, window.location.href);
        urlObj.searchParams.set('show_chrome', '1');
        iframe.src = urlObj.pathname + urlObj.search + urlObj.hash;
        
        iframe.onload = () => {
          try {
            // Update URL and Title
            const pathParts = iframe.contentWindow.location.pathname.split('/');
            const newUrlPath = pathParts[pathParts.length - 1];
            const newUrl = newUrlPath + iframe.contentWindow.location.search;
            
            let newTitle = iframe.contentDocument.title || 'Tool';
            if (newTitle === 'Text Tools - Andesec' || newTitle === 'Dylen T2' || newTitle === 'Select a Tool' || newTitle === 'Select a Tool — Dylen T2') {
              newTitle = 'New Tab';
            }
            
            const toolInfo = TOOL_MAP[newUrlPath];
            const t = tabs.find(x => x.id === id);
            
            if (t) {
              t.url = newUrl;
              if (toolInfo) {
                t.icon = toolInfo.icon;
                t.bg = toolInfo.bg;
                if (!t.assignedName) {
                  const num = getNextToolNumber(toolInfo.name);
                  t.assignedName = `${toolInfo.name}-${num}`;
                }
                const defaultTitles = [
                  'Markdown Viewer',
                  'Markdown Explorer', 
                  'Markdown Explorer — Dylen T2',
                  'JSON Viewer', 
                  'JSON Explorer — Dylen T2',
                  'JS Explorer',
                  'New Tab', 
                  'Tool', 
                  'Text Tools - Andesec', 
                  'Dylen T2',
                  'Select a Tool',
                  'Select a Tool — Dylen T2',
                  'Diff Tool',
                  'Diff Tool — Text Tools',
                  'Diff Explorer — Dylen T2',
                  'Base64 & URI',
                  'Base64 & URI Utility — Andesec',
                  'Base64 & URI Utility — Dylen T2',
                  'UTV - URI & Base64 Utility',
                  'PDF Splitter',
                  'PDF Explorer — Andesec',
                  'PDF Explorer — Dylen T2',
                  'PDF Splitter - Andesec',
                  'PDF Splitter — Dylen T2',
                  'PDF → Markdown',
                  'PDF → Markdown — Andesec',
                  'PDF → Markdown — Dylen T2',
                  'Local TTS',
                  'Supertonic TTS Player - Andesec',
                  'Local TTS — Dylen T2'
                ];
                if (defaultTitles.includes(newTitle)) {
                  newTitle = t.assignedName;
                }
              } else {
                t.assignedName = null;
                t.icon = null;
                t.bg = null;
              }
              
              t.title = newTitle;
              
              // Update Tab UI immediately without re-rendering everything if possible
              const titleEl = document.getElementById(`tab-title-${id}`);
              if (titleEl) {
                titleEl.innerHTML = '';
                if (t.icon && t.bg) {
                  titleEl.appendChild(createToolBadge(t.icon, t.bg));
                }
                const textNode = document.createTextNode(newTitle);
                titleEl.appendChild(textNode);
              }
              updateBrowserTitle();
              saveState();
            }

            if (window.ThemeManager) {
              try {
                iframe.contentWindow.postMessage({
                  type: 'theme_change',
                  theme: window.ThemeManager.getTheme(),
                  mode: window.ThemeManager.getMode(),
                  resolvedMode: window.ThemeManager.getResolvedMode()
                }, POST_TARGET_ORIGIN);
              } catch (e) {}
            }
          } catch(e) {
             // cross-origin or other error
          }
        };
        
        contentContainer.appendChild(iframe);
      }
      
      document.querySelectorAll('.workspace-iframe').forEach(el => {
        if (el.id === `iframe-${id}`) {
          el.classList.add('active');
          try {
            el.contentWindow?.dispatchEvent(new Event('resize'));
          } catch (e) {
            // ignore cross-origin
          }
        } else {
          el.classList.remove('active');
        }
      });
      
      updateBrowserTitle();
      saveState();
    }

    function updateBrowserTitle() {
      const activeTab = tabs.find(t => t.id === activeTabId);
      if (activeTab) {
        document.title = activeTab.title;
      } else {
        document.title = 'Dylen T2';
      }
    }

    function renderTabs() {
      tabsContainer.innerHTML = '';
      tabs.forEach(tab => {
        const tabEl = document.createElement('div');
        tabEl.className = 'workspace-tab';
        tabEl.id = `tab-${tab.id}`;
        if (tab.id === activeTabId) tabEl.classList.add('active');
        
        tabEl.onclick = () => activateTab(tab.id);
        
        const titleEl = document.createElement('span');
        titleEl.className = 'workspace-tab-title';
        titleEl.id = `tab-title-${tab.id}`;
        
        // Resolve icon/bg from TOOL_MAP if not already on tab
        const info = getToolInfo(tab.url);
        const icon = tab.icon || (info ? info.icon : null);
        const bg = tab.bg || (info ? info.bg : null);
        if (icon && bg) {
          titleEl.appendChild(createToolBadge(icon, bg));
        }
        const textNode = document.createTextNode(tab.title);
        titleEl.appendChild(textNode);
        titleEl.title = tab.title;
        
        const closeBtn = document.createElement('div');
        closeBtn.className = 'workspace-tab-close';
        closeBtn.innerHTML = '<i class="ph ph-x text-xs"></i>';
        closeBtn.onclick = (e) => closeTab(tab.id, e);
        
        tabEl.appendChild(titleEl);
        tabEl.appendChild(closeBtn);
        tabsContainer.appendChild(tabEl);
      });
    }

    // Conversion handoffs live only in memory. Bind both ends to their exact
    // iframe and document so navigation or delayed ready events cannot retarget them.
    const conversions = new Map();

    function frameAt(frame, page) {
      return frame?.isConnected && frame.contentDocument?.location.pathname === new URL(page, location.href).pathname;
    }

    function finishConversion(id, error) {
      const job = conversions.get(id);
      if (!job) return;
      clearTimeout(job.timer);
      conversions.delete(id);
      if (!frameAt(job.sender, 'utv.html')) return;
      job.sender.contentWindow.postMessage({ type: 'conversionStatus', id: job.request, error }, POST_TARGET_ORIGIN);
      if (!error && activeTabId === job.sourceId) activateTab(id);
    }

    function conversionMessage(event, data) {
      const sender = Array.from(document.querySelectorAll('.workspace-iframe')).find(f => f.contentWindow === event.source);
      if (!sender || event.origin === 'null') return;
      const sourceId = Number(sender.id.slice('iframe-'.length));
      if (data.type === 'openConversion') {
        if (!frameAt(sender, 'utv.html') || !['jsv.html', 'mdv.html', 'diff.html'].includes(data.tool)) return;
        if (data.payload?.type !== (data.tool === 'diff.html' ? 'loadComparison' : 'loadContent')) return;
        if (tabs.length >= MAX_TABS) {
          sender.contentWindow.postMessage({ type: 'conversionStatus', id: data.id,
            error: 'Workspace is full. Close a tab and retry, or copy the output.' }, POST_TARGET_ORIGIN);
          return;
        }
        let id;
        try {
          // Another window may have left documents above our highest tab ID.
          const keys = Object.keys(localStorage);
          while (keys.some(key => key.endsWith('_tab_' + tabIdCounter))) tabIdCounter++;
          id = tabIdCounter;
          const job = { sender, sourceId, request: data.id, tool: data.tool, payload: data.payload };
          conversions.set(id, job);
          job.timer = setTimeout(() => finishConversion(id, 'The new tab did not confirm. Check it before retrying.'), 10000);
          createTab(data.tool + '?from=utv', TOOL_MAP[data.tool].name);
          activateTab(sourceId);
        } catch (err) {
          console.error('[workspace] Could not open the conversion', err);
          const error = 'Workspace could not open a tab. Check site storage or copy the result manually.';
          if (id === undefined) {
            sender.contentWindow.postMessage({ type: 'conversionStatus', id: data.id, error }, POST_TARGET_ORIGIN);
          } else {
            finishConversion(id, error);
            if (!document.getElementById('iframe-' + id)) {
              tabs = tabs.filter(t => t.id !== id);
              activeTabId = sourceId;
              renderTabs();
            }
          }
        }
        return;
      }
      if (data.type === 'cancelConversion') {
        for (const [id, job] of conversions) {
          if (job.sender === sender && job.request === data.id) {
            clearTimeout(job.timer);
            conversions.delete(id);
          }
        }
        return;
      }
      const job = conversions.get(sourceId);
      if (!job || !frameAt(sender, job.tool) || !frameAt(job.sender, 'utv.html')) return;
      if (data.type === 'ready' && job.payload) {
        event.source.postMessage(job.payload, POST_TARGET_ORIGIN);
        job.payload = null;
      } else if (data.type === 'loadContentAck' && !job.payload) {
        finishConversion(sourceId);
      } else if (data.type === 'error') {
        finishConversion(sourceId, 'Could not load the result. Try again or copy it manually.');
      }
    }

    window.addEventListener('message', (event) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data;
      if (!data || typeof data !== 'object') return;

      if (['openConversion', 'cancelConversion', 'ready', 'loadContentAck', 'error'].includes(data.type)) {
        conversionMessage(event, data);
      }

      // ── openMdPreview: any iframe asking us to open a new mdv tab ──
      if (data.type === 'openMdPreview') {
        // Validate the source is one of our iframes (defence-in-depth)
        const sourceIframe = Array.from(document.querySelectorAll('.workspace-iframe'))
          .find(f => f.contentWindow === event.source);
        if (!sourceIframe) return;
        if (tabs.length >= MAX_TABS) {
          alert('Maximum limit of ' + MAX_TABS + ' tabs reached.');
          return;
        }
        const id = tabIdCounter++;
        const tab = { id, url: 'mdv.html?show_chrome=1', title: 'New Tab', pendingPreview: { filename: data.filename, text: data.text } };
        tabs.push(tab);
        activeTabId = id;
        saveState();
        renderTabs();
        activateTab(id);
        return;
      }

      // ── ready: forwarded by mdv.html on iframe load ──
      // If the source tab has a pendingPreview, ship the markdown now.
      if (data.type === 'ready' && event.source) {
        const sourceIframe = Array.from(document.querySelectorAll('.workspace-iframe'))
          .find(f => f.contentWindow === event.source);
        if (sourceIframe) {
          const id = parseInt(sourceIframe.id.replace('iframe-', ''));
          const t = tabs.find(x => x.id === id);
          if (t && t.pendingPreview) {
            const payload = t.pendingPreview;
            t.pendingPreview = null;
            try {
              event.source.postMessage({
                type: 'loadContent',
                filename: payload.filename,
                text: payload.text,
                options: { lockFilename: true }
              }, POST_TARGET_ORIGIN);
            } catch (e) {
              console.error('[workspace] Failed to send pending preview:', e);
            }
            return;
          }
        }
      }

      if (data.type === 'toolSelection') {
        // Find which iframe sent the message
        const iframe = Array.from(document.querySelectorAll('.workspace-iframe')).find(
          f => f.contentWindow === event.source
        );
        if (!iframe) return;
        
        const id = parseInt(iframe.id.replace('iframe-', ''));
        const t = tabs.find(x => x.id === id);
        if (!t) return;
        
        const safeUrl = sanitizeTabUrl(data.url);
        const urlPath = safeUrl.split('?')[0].split('#')[0];
        const toolInfo = TOOL_MAP[urlPath];
        
        t.url = safeUrl;
        if (toolInfo) {
          if (!t.assignedName) {
            const num = getNextToolNumber(toolInfo.name);
            t.assignedName = `${toolInfo.name}-${num}`;
          }
          t.icon = toolInfo.icon;
          t.bg = toolInfo.bg;
          t.title = t.assignedName;
        } else {
          t.assignedName = null;
          t.icon = null;
          t.bg = null;
          t.title = 'New Tab';
        }
        
        // Update Tab UI immediately without re-rendering everything if possible
        const titleEl = document.getElementById(`tab-title-${id}`);
        if (titleEl) {
          titleEl.innerHTML = '';
          if (t.icon && t.bg) {
            titleEl.appendChild(createToolBadge(t.icon, t.bg));
          }
          const textNode = document.createTextNode(t.title);
          titleEl.appendChild(textNode);
          titleEl.title = t.title;
        }
        updateBrowserTitle();
        saveState();
      } else if (data.type === 'titleChange') {
        const iframe = Array.from(document.querySelectorAll('.workspace-iframe')).find(
          f => f.contentWindow === event.source
        );
        if (!iframe) return;
        
        const id = parseInt(iframe.id.replace('iframe-', ''));
        const t = tabs.find(x => x.id === id);
        if (!t) return;
        
        t.title = data.title;
        
        const titleEl = document.getElementById(`tab-title-${id}`);
        if (titleEl) {
          titleEl.innerHTML = '';
          if (t.icon && t.bg) {
            titleEl.appendChild(createToolBadge(t.icon, t.bg));
          }
          const textNode = document.createTextNode(t.title);
          titleEl.appendChild(textNode);
          titleEl.title = t.title;
        }
        updateBrowserTitle();
        saveState();
      }
    });

    // Initialize
    init();
