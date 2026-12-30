(() => {
  'use strict';

  const dialog = document.getElementById('send-dialog');
  const status = document.getElementById('send-status');
  const targets = dialog.querySelectorAll('[data-tool]');
  const cancel = document.getElementById('cancel-send');
  const origin = location.origin;
  const workspace = document.documentElement.classList.contains('in-workspace');
  let pending;
  let source, result;

  function finish(message) {
    if (pending) {
      clearTimeout(pending.timeout);
      clearInterval(pending.check);
      if (workspace) parent.postMessage({ type: 'cancelConversion', id: pending.id }, origin);
      pending = null;
    }
    targets.forEach(button => { button.disabled = false; });
    cancel.hidden = true;
    status.textContent = message;
  }

  function open(input, output) {
    source = input;
    result = output;
    let json = true;
    try { JSON.parse(output); } catch { json = false; }
    dialog.querySelector('[data-tool="jsv.html"]').hidden = !json;
    dialog.querySelector('[data-tool="diff.html"]').hidden = typeof input !== 'string';
    status.textContent = '';
    dialog.showModal();
  }

  function send(tool) {
    if (pending) return;
    if (origin === 'null') return finish('Open this tool on a web server or copy the text manually.');
    const id = crypto.getRandomValues(new Uint32Array(4)).join('-');
    const payload = tool === 'diff.html'
      ? { type: 'loadComparison', left: source, right: result }
      : { type: 'loadContent', filename: tool === 'jsv.html' ? 'result.json' : 'result.md',
          text: result, options: { targetOrigin: origin, preserveText: true } };
    let target;
    try {
      target = workspace ? parent : window.open(tool, 'tab_utv_' + id);
    } catch (err) {
      console.error('[utv] Could not open tab', err);
      return finish('Could not open a new tab. Allow pop-ups or copy the output.');
    }
    if (!target) return finish('Allow pop-ups and retry, or copy the output manually.');
    pending = { id, tool, target, payload };
    targets.forEach(button => { button.disabled = true; });
    cancel.hidden = false;
    status.textContent = 'Waiting for the new tab…';
    pending.timeout = setTimeout(() => finish('No confirmation received. Check the new tab before retrying or copying manually.'), 10000);
    if (workspace) {
      try {
        parent.postMessage({ type: 'openConversion', tool, id, payload }, origin);
      } catch (err) {
        console.error('[utv] Could not send the result', err);
        finish('Workspace could not receive the result. Try again or copy the output.');
      }
    } else {
      pending.check = setInterval(() => {
        if (target.closed) finish('The tab closed. Try again or copy the output.');
      }, 300);
    }
  }

  window.addEventListener('message', event => {
    if (!pending || event.source !== pending.target || event.origin !== origin || !event.data) return;
    const data = event.data;
    if (workspace) {
      if (data.type !== 'conversionStatus' || data.id !== pending.id) return;
      if (data.error) return finish(data.error);
    } else {
      try {
        if (pending.target.location.pathname !== new URL(pending.tool, location.href).pathname) {
          return finish('The destination changed. Retry or copy the output.');
        }
        if (data.type === 'ready' && pending.payload) {
          pending.target.postMessage(pending.payload, origin);
          pending.payload = null;
          return;
        }
      } catch (err) {
        console.error('[utv] Destination unavailable', err);
        return finish('Could not reach that tab. Try again or copy the output.');
      }
      if (data.type === 'error') return finish('The destination could not load the result. Retry or copy the output.');
      if (data.type !== 'loadContentAck' || pending.payload) return;
    }
    finish('');
    dialog.close();
  });

  targets.forEach(button => { button.onclick = () => send(button.dataset.tool); });
  cancel.onclick = () => finish('Stopped waiting. Check the destination before trying again.');
  dialog.onclose = () => {
    finish('');
    source = result = null;
  };
  window.addEventListener('pagehide', () => { if (pending) finish('Transfer interrupted. Try again.'); });
  window.utvSend = { open };
})();
