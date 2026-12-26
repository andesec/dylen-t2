    const WORKSPACE_REDIRECT_KEY = 'dylen_text_tools_always_open_workspace';
    const LEGACY_WORKSPACE_REDIRECT_KEY = 'text_tools_always_open_workspace';
    const workspaceRedirectToggle = document.getElementById('workspaceRedirectToggle');

    const isInsideWorkspaceFrame = window.parent && window.parent !== window;

    let shouldRedirect = false;
    try {
      shouldRedirect = localStorage.getItem(WORKSPACE_REDIRECT_KEY) === 'true' ||
        localStorage.getItem(LEGACY_WORKSPACE_REDIRECT_KEY) === 'true';
    } catch (e) { /* storage unavailable */ }

    if (!isInsideWorkspaceFrame && shouldRedirect) {
      window.location.href = 'workspace.html';
    }

    if (workspaceRedirectToggle) {
      workspaceRedirectToggle.checked = shouldRedirect;
      workspaceRedirectToggle.addEventListener('change', () => {
        const val = workspaceRedirectToggle.checked ? 'true' : 'false';
        try {
          localStorage.setItem(WORKSPACE_REDIRECT_KEY, val);
          localStorage.removeItem(LEGACY_WORKSPACE_REDIRECT_KEY);
        } catch (e) { /* storage unavailable */ }
        if (workspaceRedirectToggle.checked) {
          window.location.href = 'workspace.html';
        }
      });
    }

    const searchInput = document.getElementById('tool-search');
    const cards = Array.from(document.querySelectorAll('#tool-cards .card'));
    const emptySearch = document.getElementById('empty-search');

    function filterCards() {
      const q = (searchInput.value || '').trim().toLowerCase();
      let visible = 0;
      cards.forEach(card => {
        const hay = (card.textContent + ' ' + (card.dataset.keywords || '')).toLowerCase();
        const match = !q || hay.includes(q);
        card.hidden = !match;
        if (match) visible++;
      });
      emptySearch.hidden = visible > 0;
    }

    searchInput.addEventListener('input', filterCards);
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const first = cards.find(c => !c.hidden);
        if (first) window.location.href = first.getAttribute('href');
      } else if (e.key === 'Escape') {
        searchInput.value = '';
        filterCards();
        searchInput.blur();
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === '/' && document.activeElement !== searchInput && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        searchInput.focus();
      }
    });
