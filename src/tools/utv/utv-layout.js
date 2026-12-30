(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const sizing = byId('utv-sizing').sheet.cssRules[0].style;
  const split = byId('splitter');
  const editors = document.querySelector('.utv-editors');
  const minimum = Number(split.getAttribute('aria-valuemin'));
  const maximum = Number(split.getAttribute('aria-valuemax'));
  let share = Number(split.getAttribute('aria-valuenow'));

  function resize(percent) {
    share = Math.max(minimum, Math.min(maximum, Math.round(percent)));
    sizing.setProperty('--input-share', share + '%');
    split.setAttribute('aria-valuenow', String(share));
    split.setAttribute('aria-valuetext', share + '% input');
  }

  split.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    split.focus({ preventScroll: true });
    split.setPointerCapture(event.pointerId);
  });
  split.addEventListener('pointermove', event => {
    if (!split.hasPointerCapture(event.pointerId)) return;
    const box = editors.getBoundingClientRect();
    resize(100 * (event.clientX - box.left) / box.width);
  });
  split.addEventListener('dblclick', () => resize(50));
  split.addEventListener('keydown', event => {
    const positions = { ArrowLeft: share - 1, ArrowRight: share + 1, Home: minimum, End: maximum, Enter: 50 };
    if (!Object.hasOwn(positions, event.key)) return;
    event.preventDefault();
    resize(positions[event.key]);
  });

  for (const pane of ['input', 'output']) {
    byId('jump-' + pane).onclick = () => {
      const section = byId(pane + '-pane');
      section.focus({ preventScroll: true });
      section.scrollIntoView({ block: 'start' });
    };
  }

  const options = byId('editor-options');
  const compact = matchMedia('(max-width: 1099px)');
  const closeOptions = () => options.setAttribute('aria-expanded', 'false');
  options.onclick = () => {
    options.setAttribute('aria-expanded', String(options.getAttribute('aria-expanded') !== 'true'));
  };
  compact.addEventListener('change', closeOptions);
  function closeOutside(event) {
    if (!options.parentElement.contains(event.target)) closeOptions();
  }
  document.addEventListener('click', closeOutside);
  document.addEventListener('focusin', closeOutside);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && options.getAttribute('aria-expanded') === 'true') {
      closeOptions();
      options.focus();
    }
  });

  byId('wrap').onchange = event => {
    for (const pane of [byId('input'), byId('output')]) {
      pane.wrap = event.target.checked ? 'soft' : 'off';
    }
  };
  let zoom = 100;
  function setZoom(value) {
    zoom = Math.max(50, Math.min(250, value));
    sizing.setProperty('--text-scale', String(zoom / 100));
    byId('zoom-level').textContent = zoom + '%';
    byId('zoom-out').disabled = zoom === 50;
    byId('zoom-in').disabled = zoom === 250;
  }
  byId('zoom-in').onclick = () => setZoom(zoom + 10);
  byId('zoom-out').onclick = () => setZoom(zoom - 10);
  byId('zoom-level').onclick = () => setZoom(100);

  const numbers = new Intl.NumberFormat();
  function describe(value) {
    let bytes = 0;
    let characters = 0;
    if (value instanceof Uint8Array) {
      bytes = value.byteLength;
    } else {
      // Count Unicode code points and UTF-8 bytes without allocating a second buffer.
      for (let i = 0; i < value.length; i++) {
        const point = value.codePointAt(i);
        characters++;
        if (point <= 0x7f) bytes++;
        else if (point <= 0x7ff) bytes += 2;
        else if (point <= 0xffff) bytes += 3;
        else { bytes += 4; i++; }
      }
    }
    const size = numbers.format(bytes) + (bytes === 1 ? ' byte' : ' bytes');
    if (value instanceof Uint8Array) return size;
    return numbers.format(characters) + (characters === 1 ? ' character · ' : ' characters · ') + size;
  }

  // Collapse consecutive edits into one paint and skip unchanged panes.
  let frame, nextInput, nextOutput, previousInput, previousOutput;
  function updateCounts(input, output) {
    nextInput = input;
    nextOutput = output;
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      if (previousInput !== nextInput) byId('input-count').textContent = describe(nextInput);
      if (previousOutput !== nextOutput) byId('output-count').textContent = describe(nextOutput);
      previousInput = nextInput;
      previousOutput = nextOutput;
    });
  }
  window.utvLayout = { updateCounts };
})();
