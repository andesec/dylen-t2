    if (window.parent && window.parent !== window) {
      document.body.classList.add('in-iframe');
      document.querySelectorAll('.cards a.card').forEach(a => {
        try {
          const url = new URL(a.getAttribute('href'), window.location.href);
          url.searchParams.set('show_chrome', '1');
          a.setAttribute('href', url.pathname.split('/').pop() + url.search + url.hash);
        } catch(e) {}
      });
      const targetOrigin = window.location.origin && window.location.origin !== 'null'
        ? window.location.origin : '*';
      window.parent.postMessage({
        type: 'toolSelection',
        url: window.location.pathname.split('/').pop() + window.location.search
      }, targetOrigin);
    }

    const searchInput = document.getElementById('tool-search');
    const cards = Array.from(document.querySelectorAll('#tool-cards .card'));
    const emptySearch = document.getElementById('empty-search');
    searchInput.addEventListener('input', () => {
      const q = (searchInput.value || '').trim().toLowerCase();
      let visible = 0;
      cards.forEach(card => {
        const hay = (card.textContent + ' ' + (card.dataset.keywords || '')).toLowerCase();
        const match = !q || hay.includes(q);
        card.hidden = !match;
        if (match) visible++;
      });
      emptySearch.hidden = visible > 0;
    });
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const first = cards.find(c => !c.hidden);
        if (first) window.location.href = first.getAttribute('href');
      }
    });
