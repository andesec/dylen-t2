(() => {
  'use strict';
  const el = id => document.getElementById(id);

  const observers = new WeakMap();

  function clearHex(pre, pages) {
    observers.get(pre)?.disconnect();
    observers.delete(pre);
    pre.replaceChildren();
    pages.replaceChildren();
  }

  function hexView(pre, pages, bytes) {
    clearHex(pre, pages);
    let start = 0;
    let columns = 16;
    // Measure the active monospace font. Both zoom and the split position
    // can change how many complete bytes and ASCII characters fit per row.
    const measure = document.createElement('span');
    measure.className = 'hex-character';
    const content = document.createTextNode('');
    pre.append(measure, content);
    const observer = new ResizeObserver(() => {
      const cell = measure.getBoundingClientRect().width;
      if (!cell) return;
      const style = getComputedStyle(pre);
      const width = pre.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const fit = Math.floor((width / cell - 11) / 4);
      const count = [16, 8, 4, 2, 1].find(n => n <= fit) || 1;
      if (count !== columns) {
        columns = count;
        paint();
      }
    });
    observer.observe(pre);
    observer.observe(measure);
    observers.set(pre, observer);
    const prev = document.createElement('button');
    const next = document.createElement('button');
    const label = document.createElement('span');
    prev.className = next.className = 'btn btn-sm';
    prev.textContent = 'Previous';
    next.textContent = 'Next';
    prev.onclick = () => { start -= 256; paint(); };
    next.onclick = () => { start += 256; paint(); };
    pages.replaceChildren(prev, label, next);
    function paint() {
      const end = Math.min(start + 256, bytes.length);
      const lines = [];
      for (let i = start; i < end; i += columns) {
        const row = bytes.subarray(i, i + columns);
        const hex = Array.from(row, b => b.toString(16).padStart(2, '0')).join(' ');
        const ascii = Array.from(row, b => b >= 32 && b < 127 ? String.fromCharCode(b) : '.').join('');
        lines.push(i.toString(16).padStart(8, '0') + '  ' + hex.padEnd(columns * 3 - 1) + '  ' + ascii);
      }
      content.data = lines.join('\n');
      pre.scrollTop = 0;
      prev.disabled = !start;
      next.disabled = end === bytes.length;
      label.textContent = (start + 1) + '–' + end + ' of ' + bytes.length + ' bytes';
    }
    paint();
  }

  function show(pane, value) {
    const binary = value instanceof Uint8Array;
    const pre = el(pane + '-hex');
    const pages = el(pane + '-pages');
    el(pane).hidden = binary;
    el(pane).value = binary ? '' : value;
    el(pane + '-binary').hidden = !binary;
    if (binary) hexView(pre, pages, value);
    else clearHex(pre, pages);
  }

  function download(value) {
    const binary = value instanceof Uint8Array;
    const link = document.createElement('a');
    const blob = new Blob([value], { type: binary ? 'application/octet-stream' : 'text/plain;charset=utf-8' });
    link.href = URL.createObjectURL(blob);
    link.download = binary ? 'output.bin' : 'output.txt';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 0);
  }

  function init(open, notify) {
    const picker = el('source-file');
    const area = document.querySelector('.utv-editors');
    function choose(files) {
      if (files.length !== 1) return notify('Open one file at a time.', true);
      open(files[0]);
    }
    el('open-file').onclick = () => picker.click();
    picker.onchange = () => {
      if (picker.files.length) choose(picker.files);
      picker.value = '';
    };
    document.addEventListener('dragover', event => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      area.classList.add('dragging');
    });
    document.addEventListener('dragleave', event => {
      if (!event.relatedTarget) area.classList.remove('dragging');
    });
    document.addEventListener('drop', event => {
      area.classList.remove('dragging');
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      choose(event.dataTransfer.files);
    });
  }

  window.utvFiles = { init, show, download, hexView, clearHex };
})();
