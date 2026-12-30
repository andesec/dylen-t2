(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const input = byId('input');
  const output = byId('output');
  const live = byId('live');
  const run = byId('run');
  const error = byId('input-error');
  const status = byId('output-state');
  const toast = byId('toast');
  const steps = window.utvSteps;
  const files = window.utvFiles;

  // Textareas change CRLF to LF. Keep the original string or bytes until edited.
  let source = '';
  let result = '';
  let fileName = '';
  let current = false;
  let edited = false;
  let worker = null;
  let liveTimer;
  let toastTimer;
  let pasteRequest = 0;
  const hasInput = () => !!source || !!fileName;
  const isText = value => typeof value === 'string';

  function notify(message, isError = false) {
    clearTimeout(toastTimer);
    toast.textContent = message;
    toast.classList.toggle('toast-error', isError);
    toast.classList.add('visible');
    toastTimer = setTimeout(() => toast.classList.remove('visible'), isError ? 4000 : 2000);
  }

  function render() {
    const busy = !!worker;
    const usable = current && !busy && !!result;
    const active = steps.active();
    const enabled = steps.all().some(step => step.enabled);
    for (const name of ['encode', 'decode', 'resolve']) byId(name).disabled = busy;
    byId('resolve').disabled = busy || !hasInput();
    byId('step-preview').disabled = busy || !hasInput() || !active.enabled;
    byId('copy').disabled = byId('send').disabled = !usable || !isText(result);
    byId('download').disabled = !current || busy;
    byId('swap').disabled = !usable;
    byId('clear-input').disabled = !hasInput() && !busy;
    byId('clear-output').disabled = !result && !current && !busy;
    byId('save-draft').disabled = busy || !!fileName || !isText(source) || !isText(result) || !(source || result);
    byId('file-info').hidden = !fileName;
    byId('file-info').textContent = fileName;
    byId('file-info').title = fileName;
    byId('save-draft').title = fileName || !isText(source) || !isText(result)
      ? 'Drafts are for text only. Download file results instead.' : 'Save draft on this device';
    live.disabled = !!fileName || !isText(source);
    byId('storage-note').textContent = live.disabled ? 'File input · Run manually' : 'Unsaved text clears on reload';
    run.disabled = !busy && (!hasInput() || !enabled);
    run.setAttribute('aria-busy', String(busy));
    run.title = busy ? 'Cancel conversion' : enabled ? 'Run enabled steps (Ctrl or ⌘ + Enter)' : 'Enable a step to run';
    byId('run-label').textContent = busy ? 'Cancel' : 'Run';
    input.placeholder = {
      base64: 'Paste text or drop a file here…',
      base64url: 'Use Base64url for values with - and _ in place of + and /.',
      component: 'Enter a single URL value. A plus sign stays a plus when decoded.',
      full: 'Enter a complete URL. Delimiters like /, ? and & stay in place.',
      form: 'Enter one form value. A plus sign decodes to a space and %2B to a plus.',
      query: 'Paste a link or a query such as ?tag=a&tag=b, then choose Inspect query.',
      escapes: 'Resolve one layer of escapes such as \\n, \\t and \\u0041.',
      hex: 'Enter UTF-8 text, drop a file or decode hex such as 48 69.',
      json: 'Paste JSON to format or minify…',
      string: 'Quote text or unquote a JSON string…',
      html: 'Escape markup or unescape HTML entities…'
    }[steps.all().find(step => step.enabled)?.format || active.format];

    const state = busy ? 'busy' : current ? (edited ? 'edited' : 'current') :
      result ? 'previous' : error.hidden ? 'empty' : 'error';
    status.dataset.state = state;
    status.textContent = {
      empty: '', busy: 'Working…', edited: 'Edited', previous: 'Previous result',
      current: !isText(result) ? 'Binary' : result ? 'Current' : 'Empty result', error: 'Failed'
    }[state];
    window.utvLayout.updateCounts(source, result);
  }

  function cancelWork() {
    clearTimeout(liveTimer);
    worker?.terminate();
    worker = null;
    pasteRequest++;
  }

  function invalidate() {
    cancelWork();
    current = false;
    error.hidden = true;
    error.textContent = '';
    input.removeAttribute('aria-invalid');
  }

  function change(mode = 'schedule') {
    invalidate();
    render();
    if (!hasInput()) {
      if (mode === 'run') input.focus();
      return;
    }
    if (mode === 'run') convert();
    else if (mode === 'schedule' && live.checked && !live.disabled) liveTimer = setTimeout(() => convert(true), 250);
  }

  // Workers cannot resolve HTML names. Give a detached textarea one validated
  // character reference at a time. Raw HTML never enters the parser.
  const decoder = document.createElement('textarea');
  function character(token) {
    if (!/^&(?:#[0-9]+|#[xX][\da-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);$/.test(token)) return token;
    decoder.innerHTML = token;
    return decoder.textContent;
  }

  function start(request, receive) {
    cancelWork();
    const jobError = exception => {
      console.error('[utv] Worker failed', exception);
      cancelWork();
      receive({ error: 'Could not finish. Try again with a smaller input or reload this tool.' });
      render();
    };
    try {
      const job = new Worker('src/tools/utv/utv-worker.js');
      worker = job;
      job.owner = document.querySelector('#preview-dialog[open], #inspect-dialog[open]');
      job.onerror = job.onmessageerror = event => {
        if (worker === job) jobError(event);
      };
      job.onmessage = ({ data }) => {
        if (worker !== job) return;
        if (data.tokens) {
          try {
            job.postMessage({ characters: data.tokens.map(character) });
          } catch (err) { jobError(err); }
          return;
        }
        job.terminate();
        worker = null;
        if (data.error && request.steps?.length > 1) {
          data.error = 'Step ' + (data.index + 1) + ' · ' + data.error;
        }
        receive(data);
        render();
      };
      job.postMessage(request);
      render();
    } catch (exception) { jobError(exception); }
  }

  function showError(message) {
    error.textContent = message;
    error.hidden = false;
  }

  function convert(automatic = false) {
    if (!hasInput() || worker) return;
    const list = steps.all();
    const first = list.findIndex(step => step.enabled);
    if (first === -1) return showError('Enable a step before running.');
    if (edited && (automatic || !window.confirm('Replace your edited output with a new result?'))) return;
    invalidate();
    start({ input: source, steps: list }, data => {
      if (data.error) {
        showError(data.error);
        const offset = data.offset;
        if (data.index === first && Number.isInteger(offset) && offset >= 0 && offset < source.length) {
          input.setAttribute('aria-invalid', 'true');
          if (!automatic) {
            const from = source.slice(0, offset).replace(/\r\n/g, '\n').length;
            input.focus();
            input.setSelectionRange(from, from + (source.codePointAt(offset) > 0xffff ? 2 : 1));
          }
        }
        return;
      }
      result = data.result;
      files.show('output', result);
      current = true;
      edited = false;
    });
  }

  function preview(list) {
    const dialog = byId('preview-dialog');
    const label = byId('preview-status');
    const pre = byId('preview-content');
    const pages = byId('preview-pages');
    byId('preview-title').textContent = 'Step ' + list.length + ' · ' + steps.describe(list.at(-1));
    label.textContent = 'Running…';
    pre.textContent = '';
    pages.replaceChildren();
    dialog.showModal();
    start({ input: source, steps: list }, data => {
      label.textContent = data.error || (data.result === '' ? 'Empty result' : '');
      if (data.error) return;
      if (isText(data.result)) pre.textContent = data.result;
      else files.hexView(pre, pages, data.result);
    });
  }
  for (const id of ['preview-dialog', 'inspect-dialog']) {
    const dialog = byId(id);
    dialog.onclose = () => {
      if (dialog.open) return;
      if (id === 'preview-dialog') {
        files.clearHex(byId('preview-content'), byId('preview-pages'));
      } else byId('query-rows').replaceChildren();
      // A field selection can start the next conversion before close fires.
      if (worker?.owner === dialog) {
        cancelWork();
        render();
      }
    };
  }

  steps.init({
    change, hasInput, render, notify, preview,
    inspect: (list, mode, receive) => start({ input: source, steps: list, inspect: true, mode }, receive)
  });
  files.init(file => {
    if (document.querySelector('dialog[open]')) return;
    if (hasInput() && !confirm('Replace the current input with “' + file.name + '”?')) return;
    live.checked = false;
    start({ input: file }, data => {
      if (data.error) return showError(data.error);
      source = data.result;
      fileName = file.name;
      files.show('input', source);
      change('hold');
    });
  }, notify);
  byId('download').onclick = () => {
    if (!current || worker) return;
    try { files.download(result); }
    catch (err) {
      console.error('[utv] Download failed', err);
      notify('Could not prepare the download. Try a smaller result.', true);
    }
  };
  byId('send').onclick = () => {
    if (current && !worker && isText(result)) window.utvSend.open(source, result);
  };

  input.addEventListener('input', () => {
    source = input.value;
    fileName = '';
    change();
  });
  output.addEventListener('input', () => {
    invalidate();
    if (live.checked) notify('Live paused while you edit the output.');
    live.checked = false;
    result = output.value;
    current = edited = !!result;
    render();
  });

  live.addEventListener('change', () => {
    clearTimeout(liveTimer);
    if (!live.checked) return;
    if (edited) {
      live.checked = false;
      notify('Run once or clear the edited output before enabling Live.');
      return;
    }
    if (hasInput() && !worker) convert();
  });
  run.addEventListener('click', () => {
    if (worker) {
      cancelWork();
      render();
      notify('Cancelled.');
    } else convert();
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey) ||
        event.isComposing || document.querySelector('dialog[open]')) return;
    event.preventDefault();
    if (!event.repeat && !worker) convert();
  });

  byId('swap').onclick = () => replaceDocument({ input: result, output: source });
  byId('clear-input').onclick = () => {
    fileName = '';
    source = '';
    files.show('input', source);
    change();
    input.focus();
  };
  byId('clear-output').onclick = () => {
    invalidate();
    result = '';
    files.show('output', result);
    edited = false;
    render();
  };
  byId('paste').addEventListener('click', async () => {
    const request = ++pasteRequest;
    try {
      if (!navigator.clipboard?.readText) throw new Error('Clipboard read unavailable');
      const text = await navigator.clipboard.readText();
      if (request !== pasteRequest) return;
      if (!text) return notify('The clipboard contains no text.');
      source = text;
      fileName = '';
      files.show('input', source);
      change();
    } catch (exception) {
      if (request !== pasteRequest) return;
      console.error('[utv] Paste failed', exception);
      input.focus();
      notify('Paste directly into Input with Ctrl+V or ⌘V.', true);
    }
  });

  byId('copy').addEventListener('click', async () => {
    if (!current || !result || worker) return;
    const text = result;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard write unavailable');
      await navigator.clipboard.writeText(text);
      if (text === result && current) notify('Output copied.');
    } catch (exception) {
      console.error('[utv] Copy failed', exception);
      if (text !== result || !current) return;
      output.focus();
      output.select();
      notify('Copy the selected output with Ctrl+C or ⌘C.', true);
    }
  });

  function replaceDocument(text) {
    invalidate();
    source = text.input;
    result = text.output;
    edited = false;
    live.checked = false;
    fileName = '';
    files.show('input', source);
    files.show('output', result);
    render();
  }
  window.utvDrafts.init({
    read: () => ({ input: source, output: result }),
    restore: replaceDocument,
    notify
  });
  byId('save-draft').addEventListener('click', () => {
    pasteRequest++;
    window.utvDrafts.save();
  });
  byId('drafts').addEventListener('click', () => {
    pasteRequest++;
    window.utvDrafts.open();
  });
  byId('clear-all').addEventListener('click', () => {
    if (!window.utvDrafts.clear()) return;
    replaceDocument({ input: '', output: '' });
    input.focus();
  });

  replaceDocument({ input: '', output: '' });
  if (window.parent !== window) {
    const origin = window.location.origin;
    window.parent.postMessage({
      type: 'toolSelection',
      url: window.location.pathname.split('/').pop() + window.location.search
    }, origin && origin !== 'null' ? origin : '*');
  }
})();
