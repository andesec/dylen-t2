/**
 * Dylen T2 — Theme Manager & Shared Shell Behaviors
 * Manages Dylen Orbit themes (classic, focus, forest, ocean, cliff, library, aurora)
 * and modes (light, dark, system / VS Code host sync).
 * Synchronizes across iframes and windows via postMessage and localStorage,
 * and wires draggable horizontal sidebar resizing across sidebar tools.
 */

(function () {
  'use strict';

  const THEMES = [
    { id: 'focus',   name: 'Focus',   icon: 'ph-circle' },
    { id: 'classic', name: 'Classic', icon: 'ph-circle-half' },
    { id: 'forest',  name: 'Forest',  icon: 'ph-tree' },
    { id: 'ocean',   name: 'Ocean',   icon: 'ph-waves' },
    { id: 'cliff',   name: 'Cliff',   icon: 'ph-mountains' },
    { id: 'library', name: 'Library', icon: 'ph-books' },
    { id: 'aurora',  name: 'Aurora',  icon: 'ph-sparkle' }
  ];

  // Tag iframe context so embedded tools hide redundant theme switcher
  const IS_IFRAME = Boolean(window.parent && window.parent !== window);
  // Outbound theme messages go to same-origin frames only ('null' origins, e.g. file://, cannot be targeted).
  const SELF_ORIGIN = window.location.origin && window.location.origin !== 'null' ? window.location.origin : '*';
  if (IS_IFRAME) {
    document.documentElement.classList.add('inside-iframe');
  }

  const MODES = [
    { id: 'light',  name: 'Light',  icon: 'ph-sun' },
    { id: 'dark',   name: 'Dark',   icon: 'ph-moon' },
    { id: 'system', name: 'System', icon: 'ph-desktop' }
  ];

  const STORAGE_KEY_THEME = 'color-theme';
  const STORAGE_KEY_MODE = 'theme-mode';
  const DEFAULT_THEME = 'focus';
  const DEFAULT_MODE = 'system';

  function detectHostMode() {
    const editorHost = typeof dylenEditorHost !== 'undefined' ? dylenEditorHost : window.dylenEditorHost;
    if (editorHost && editorHost.initialMode) {
      const m = editorHost.initialMode;
      if (m === 'dark' || m === 'light') return m;
    }
    const body = document.body;
    if (body) {
      if (body.classList.contains('vscode-dark') || body.classList.contains('vscode-high-contrast')) {
        return 'dark';
      }
      if (body.classList.contains('vscode-light') || body.classList.contains('vscode-high-contrast-light')) {
        return 'light';
      }
    }
    return null;
  }

  let hostColorMode = detectHostMode();

  function getStoredTheme() {
    try {
      const stored = localStorage.getItem(STORAGE_KEY_THEME);
      if (stored && THEMES.some(t => t.id === stored)) {
        return stored;
      }
    } catch (e) {}
    return DEFAULT_THEME;
  }

  function getStoredMode() {
    try {
      const stored = localStorage.getItem(STORAGE_KEY_MODE);
      if (stored && (stored === 'light' || stored === 'dark' || stored === 'system')) {
        return stored;
      }
    } catch (e) {}
    return DEFAULT_MODE;
  }

  function resolveMode(mode) {
    if (mode === 'system') {
      const detected = hostColorMode || detectHostMode();
      if (detected) return detected;
      const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      return prefersDark ? 'dark' : 'light';
    }
    return mode;
  }

  let currentTheme = getStoredTheme();
  let currentMode = getStoredMode();
  let currentResolvedMode = resolveMode(currentMode);

  function applyTheme(theme, mode, options = {}) {
    if (!THEMES.some(t => t.id === theme)) theme = DEFAULT_THEME;
    if (!['light', 'dark', 'system'].includes(mode)) mode = DEFAULT_MODE;

    currentTheme = theme;
    currentMode = mode;
    currentResolvedMode = resolveMode(mode);

    if (!options.silentStorage) {
      try {
        localStorage.setItem(STORAGE_KEY_THEME, currentTheme);
        localStorage.setItem(STORAGE_KEY_MODE, currentMode);
      } catch (e) {}
    }

    const root = document.documentElement;
    root.setAttribute('data-color-theme', currentTheme);
    root.setAttribute('data-theme', currentTheme);
    root.setAttribute('data-mode', currentResolvedMode);

    updateMetaThemeColor();
    updateAllDropdownUIs();

    if (!options.silentBroadcast) {
      broadcastThemeChange(currentTheme, currentMode, currentResolvedMode);
    }

    window.dispatchEvent(new CustomEvent('themechange', {
      detail: { theme: currentTheme, mode: currentMode, resolvedMode: currentResolvedMode }
    }));
    document.dispatchEvent(new CustomEvent('themechange', {
      detail: { theme: currentTheme, mode: currentMode, resolvedMode: currentResolvedMode }
    }));
  }

  function setHostMode(mode) {
    if (mode !== 'dark' && mode !== 'light') return;
    if (hostColorMode === mode && currentResolvedMode === resolveMode(currentMode)) return;
    hostColorMode = mode;
    if (currentMode === 'system') {
      applyTheme(currentTheme, 'system', { silentStorage: true, silentBroadcast: true });
    }
  }

  function updateMetaThemeColor() {
    let meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    const computedBg = getComputedStyle(document.documentElement).getPropertyValue('--bg-surface').trim() ||
      (currentResolvedMode === 'dark' ? 'rgb(33, 33, 33)' : 'rgb(255, 255, 255)');
    meta.setAttribute('content', computedBg);
  }

  function broadcastThemeChange(theme, mode, resolvedMode) {
    const msg = {
      type: 'theme_change',
      theme,
      mode,
      resolvedMode
    };

    // VS Code webviews have no workspace parent to notify; posting would only log origin errors.
    const inEditorHost = typeof dylenEditorHost !== 'undefined' || Boolean(window.dylenEditorHost);
    if (IS_IFRAME && !inEditorHost) {
      try {
        window.parent.postMessage(msg, SELF_ORIGIN);
      } catch (e) {}
    }

    const iframes = document.querySelectorAll('iframe');
    iframes.forEach(iframe => {
      try {
        if (iframe.contentWindow) {
          iframe.contentWindow.postMessage(msg, SELF_ORIGIN);
        }
      } catch (e) {}
    });
  }

  function renderDropdownMenu(menuEl) {
    if (!menuEl) return;

    let html = '';

    // 1. Mode Segmented Control
    html += '<div class="theme-mode-segmented" role="radiogroup" aria-label="Color Mode">';
    MODES.forEach(m => {
      const isActive = currentMode === m.id;
      html += `
        <button type="button" class="theme-mode-btn ${isActive ? 'active' : ''}" data-mode-choice="${m.id}" role="radio" aria-checked="${isActive}">
          <i class="ph ${m.icon}"></i>
          <span>${m.name}</span>
        </button>
      `;
    });
    html += '</div>';

    html += '<div class="theme-dropdown-divider"></div>';

    // 2. Palette List
    html += '<div class="theme-palette-grid" role="radiogroup" aria-label="Theme Palette">';
    THEMES.forEach(t => {
      const isActive = currentTheme === t.id;
      html += `
        <button type="button" class="theme-option-item ${isActive ? 'active' : ''}" data-theme-choice="${t.id}" role="radio" aria-checked="${isActive}">
          <span class="theme-swatch theme-swatch-${t.id}"></span>
          <span class="theme-option-name">${t.name}</span>
          ${isActive ? '<i class="ph ph-check theme-check-icon"></i>' : ''}
        </button>
      `;
    });
    html += '</div>';

    menuEl.innerHTML = html;

    menuEl.querySelectorAll('[data-mode-choice]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const mode = btn.getAttribute('data-mode-choice');
        applyTheme(currentTheme, mode);
      });
    });

    menuEl.querySelectorAll('[data-theme-choice]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const theme = btn.getAttribute('data-theme-choice');
        applyTheme(theme, currentMode);
      });
    });
  }

  let globalDropdownMenu = null;
  let activeTriggerBtn = null;

  function ensureDropdownMenu() {
    if (!globalDropdownMenu || !document.body.contains(globalDropdownMenu)) {
      globalDropdownMenu = document.getElementById('theme-dropdown-menu-global');
      if (!globalDropdownMenu) {
        globalDropdownMenu = document.createElement('div');
        globalDropdownMenu.id = 'theme-dropdown-menu-global';
        globalDropdownMenu.className = 'theme-dropdown-menu';
        globalDropdownMenu.setAttribute('role', 'menu');
        document.body.appendChild(globalDropdownMenu);
      }
    }
    return globalDropdownMenu;
  }

  function positionDropdown(btn, menu) {
    const rect = btn.getBoundingClientRect();
    const menuWidth = 240;
    const margin = 8;

    let left = rect.right - menuWidth;
    if (left < margin) {
      left = margin;
    }
    if (left + menuWidth > window.innerWidth - margin) {
      left = window.innerWidth - menuWidth - margin;
    }

    let top = rect.bottom + 6;
    const menuHeight = menu.offsetHeight || 310;
    if (top + menuHeight > window.innerHeight - margin && rect.top > menuHeight + margin) {
      top = rect.top - menuHeight - 6;
    }

    menu.style.top = `${Math.max(margin, Math.round(top))}px`;
    menu.style.left = `${Math.max(margin, Math.round(left))}px`;
  }

  function updateAllDropdownUIs() {
    const rendered = new Set();
    if (globalDropdownMenu && globalDropdownMenu.classList.contains('visible')) {
      renderDropdownMenu(globalDropdownMenu);
      rendered.add(globalDropdownMenu);
    }
    document.querySelectorAll('.theme-dropdown-menu').forEach(menu => {
      if (!rendered.has(menu)) renderDropdownMenu(menu);
    });
  }

  function bindDropdownTriggers() {
    document.querySelectorAll('.theme-toggle-btn').forEach(btn => {
      if (btn.dataset.themeBound) return;
      btn.dataset.themeBound = 'true';

      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();

        const menu = ensureDropdownMenu();
        const isOpenForThisBtn = menu.classList.contains('visible') && activeTriggerBtn === btn;

        closeAllThemeDropdowns();

        if (!isOpenForThisBtn) {
          activeTriggerBtn = btn;
          btn.setAttribute('aria-expanded', 'true');
          renderDropdownMenu(menu);
          menu.classList.add('visible');
          positionDropdown(btn, menu);
        }
      });
    });
  }

  function closeAllThemeDropdowns() {
    if (globalDropdownMenu) {
      globalDropdownMenu.classList.remove('visible');
    }
    document.querySelectorAll('.theme-dropdown-menu.visible').forEach(m => {
      m.classList.remove('visible');
    });
    if (activeTriggerBtn) {
      activeTriggerBtn.setAttribute('aria-expanded', 'false');
      activeTriggerBtn = null;
    }
    document.querySelectorAll('.theme-toggle-btn[aria-expanded="true"]').forEach(btn => {
      btn.setAttribute('aria-expanded', 'false');
    });
  }

  // Capture-phase outside pointerdown closes menu even if clicked elements stopPropagation()
  document.addEventListener('pointerdown', (e) => {
    if (IS_IFRAME) {
      try {
        window.parent.postMessage({ type: 't2_iframe_pointerdown' }, SELF_ORIGIN);
      } catch (err) {}
    }
    if (e.target && e.target.closest && (e.target.closest('.theme-toggle-btn') || e.target.closest('.theme-dropdown-menu'))) {
      return;
    }
    closeAllThemeDropdowns();
  }, true);

  // Close when focus moves into a child iframe or another window
  window.addEventListener('blur', () => {
    closeAllThemeDropdowns();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeAllThemeDropdowns();
    }
  });

  window.addEventListener('resize', () => {
    if (globalDropdownMenu && globalDropdownMenu.classList.contains('visible') && activeTriggerBtn) {
      positionDropdown(activeTriggerBtn, globalDropdownMenu);
    }
  });

  window.addEventListener('scroll', (e) => {
    if (globalDropdownMenu && globalDropdownMenu.classList.contains('visible')) {
      if (e.target && globalDropdownMenu.contains(e.target)) return;
      closeAllThemeDropdowns();
    }
  }, true);

  // Media query listener for OS mode changes
  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      if (currentMode === 'system') {
        applyTheme(currentTheme, 'system');
      }
    };
    if (mq.addEventListener) {
      mq.addEventListener('change', onChange);
    } else if (mq.addListener) {
      mq.addListener(onChange);
    }
  }

  // Multi-tab / iframe sync via localStorage
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY_THEME || e.key === STORAGE_KEY_MODE) {
      const theme = getStoredTheme();
      const mode = getStoredMode();
      applyTheme(theme, mode, { silentStorage: true, silentBroadcast: true });
    }
  });

  // Iframe sync + iframe click dismissal + VS Code host theme updates
  window.addEventListener('message', (e) => {
    if (!e.data || typeof e.data !== 'object') return;
    // Only same-origin senders may change theme state (sandboxed or foreign frames report another origin).
    if (e.origin !== window.origin) return;
    if (e.data.type === 'hostTheme' && (!e.isTrusted || e.source === window)) return;
    if (e.data.type === 't2_iframe_pointerdown') {
      closeAllThemeDropdowns();
      return;
    }
    if (e.data.type === 'hostTheme' && (e.data.mode === 'dark' || e.data.mode === 'light')) {
      setHostMode(e.data.mode);
      return;
    }
    if (e.data.type === 'theme_change') {
      const { theme, mode } = e.data;
      if (theme && mode) {
        applyTheme(theme, mode, { silentStorage: true, silentBroadcast: true });
      }
    }
  });

  // Watch VS Code webview body theme classes (vscode-dark / vscode-light / vscode-high-contrast)
  function watchVsCodeThemeClasses() {
    if (!document.body) return;
    const syncBodyClass = () => {
      const detected = detectHostMode();
      if (detected) setHostMode(detected);
    };
    syncBodyClass();
    if (typeof MutationObserver !== 'undefined') {
      const observer = new MutationObserver(syncBodyClass);
      observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }
  }

  // ── Universal Draggable Horizontal Sidebar Resizer ──
  function initSidebarResizers() {
    const pageKey = (window.location.pathname.split('/').pop() || 'index').replace(/[^a-z0-9_-]/gi, '');
    const storageKey = `dylen_sidebar_width_${pageKey}`;

    const sidebars = Array.from(document.querySelectorAll('.app-sidebar'));
    sidebars.forEach((sidebar, idx) => {
      if (sidebar.dataset.t2HResizable) return;
      sidebar.dataset.t2HResizable = 'true';

      const key = idx === 0 ? storageKey : `${storageKey}_${idx}`;
      const minWidth = 180;
      const getMaxWidth = () => Math.max(260, Math.min(540, Math.floor(window.innerWidth * 0.55)));

      // Restore saved desktop width
      const applySavedWidth = () => {
        if (window.innerWidth < 768) {
          sidebar.style.width = '';
          return;
        }
        try {
          const saved = parseInt(localStorage.getItem(key), 10);
          if (saved >= minWidth && saved <= getMaxWidth()) {
            sidebar.style.width = `${saved}px`;
          }
        } catch (e) {}
      };
      applySavedWidth();
      window.addEventListener('resize', applySavedWidth);

      // Reuse adjacent .sidebar-h-resizer if already present, otherwise inject one
      let handle = sidebar.nextElementSibling;
      const hasExistingHandle = handle && handle.classList && handle.classList.contains('sidebar-h-resizer');
      if (!hasExistingHandle) {
        handle = document.createElement('div');
        handle.className = 'sidebar-h-resizer';
        handle.setAttribute('role', 'separator');
        handle.setAttribute('aria-orientation', 'vertical');
        handle.setAttribute('aria-label', 'Resize sidebar');
        handle.title = 'Drag to resize sidebar (double-click to reset)';
        sidebar.insertAdjacentElement('afterend', handle);
      } else {
        handle.setAttribute('role', 'separator');
        handle.setAttribute('aria-orientation', 'vertical');
        handle.setAttribute('aria-label', 'Resize sidebar');
        if (!handle.title) handle.title = 'Drag to resize sidebar (double-click to reset)';
      }

      if (handle.dataset.t2HBound) return;
      handle.dataset.t2HBound = 'true';

      let dragging = false;
      let startX = 0;
      let startWidth = 0;

      handle.addEventListener('pointerdown', (e) => {
        if (window.innerWidth < 768) return;
        dragging = true;
        startX = e.clientX;
        startWidth = sidebar.getBoundingClientRect().width;
        handle.classList.add('is-dragging');
        document.body.classList.add('t2-sidebar-resizing');
        if (handle.setPointerCapture) {
          try { handle.setPointerCapture(e.pointerId); } catch (err) {}
        }
        e.preventDefault();
      });

      handle.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const nextWidth = Math.round(Math.max(minWidth, Math.min(getMaxWidth(), startWidth + (e.clientX - startX))));
        sidebar.style.width = `${nextWidth}px`;
      });

      const stopDrag = (e) => {
        if (!dragging) return;
        dragging = false;
        handle.classList.remove('is-dragging');
        document.body.classList.remove('t2-sidebar-resizing');
        if (handle.releasePointerCapture && e && e.pointerId !== undefined) {
          try { handle.releasePointerCapture(e.pointerId); } catch (err) {}
        }
        const finalWidth = Math.round(sidebar.getBoundingClientRect().width);
        if (finalWidth >= minWidth) {
          try { localStorage.setItem(key, String(finalWidth)); } catch (err) {}
        }
      };

      handle.addEventListener('pointerup', stopDrag);
      handle.addEventListener('pointercancel', stopDrag);

      handle.addEventListener('dblclick', () => {
        sidebar.style.width = '';
        try { localStorage.removeItem(key); } catch (err) {}
      });
    });
  }

  // Detect when loaded inside workspace.html tab iframe (?show_chrome=1)
  function detectWorkspaceFrame() {
    try {
      const inFrame = window.parent && window.parent !== window;
      const showChrome = new URLSearchParams(window.location.search).get('show_chrome') === '1';
      if (inFrame && showChrome) {
        document.documentElement.classList.add('in-workspace');
        if (document.body) document.body.classList.add('in-workspace');
      }
    } catch (e) {}
  }

  // Run immediately on script execution to avoid FOUC
  detectWorkspaceFrame();
  const initialTheme = getStoredTheme();
  const initialMode = getStoredMode();
  applyTheme(initialTheme, initialMode, { silentStorage: true, silentBroadcast: true });

  // DOM ready hook
  const onReady = () => {
    detectWorkspaceFrame();
    watchVsCodeThemeClasses();
    bindDropdownTriggers();
    updateAllDropdownUIs();
    initSidebarResizers();
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', onReady);
  } else {
    onReady();
  }

  // Export ThemeManager to window
  window.ThemeManager = {
    getTheme: () => currentTheme,
    getMode: () => currentMode,
    getResolvedMode: () => currentResolvedMode,
    setTheme: (theme) => applyTheme(theme, currentMode),
    setMode: (mode) => applyTheme(currentTheme, mode),
    setHostMode,
    toggleMode: () => {
      const nextMode = currentResolvedMode === 'dark' ? 'light' : 'dark';
      applyTheme(currentTheme, nextMode);
    },
    applyTheme,
    bindDropdownTriggers,
    renderDropdownMenu,
    closeAllThemeDropdowns,
    THEMES,
    MODES
  };
})();
