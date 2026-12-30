(() => {
  'use strict';
  const el = id => document.getElementById(id);
  const formats = el('format');
  const names = new Map(Array.from(formats.options, option => [option.value, option.text]));
  const prefix = 'utv_recipe:';
  let app;
  let steps = [create('base64')];
  let selected = 0;
  let showSteps = false;
  const active = () => steps[selected];

  function create(format, direction = 'encode') {
    const step = { format, direction, enabled: true };
    if (format === 'base64' || format === 'base64url') step.padding = format === 'base64';
    if (format === 'query') step.mode = 'form';
    return step;
  }

  function actions(format) {
    switch (format) {
      case 'query': return ['Inspect query'];
      case 'escapes': return ['Resolve escapes'];
      case 'json': return ['Pretty print', 'Minify'];
      case 'string': return ['Quote', 'Unquote'];
      case 'html': return ['Escape', 'Unescape'];
      default: return ['Encode', 'Decode'];
    }
  }

  function describe(step) {
    if (step.format === 'query' && step.occurrence) {
      return 'Pick “' + step.field + '” #' + step.occurrence + (step.mode === 'form' ? ' · form' : ' · URL');
    }
    const labels = actions(step.format);
    if (labels.length === 1) return labels[0];
    const padding = step.direction === 'encode' && 'padding' in step ? (step.padding ? ' · padded' : ' · unpadded') : '';
    return names.get(step.format) + ' · ' + labels[step.direction === 'encode' ? 0 : 1] + padding;
  }

  function button(text, handler) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn btn-sm';
    b.textContent = text;
    b.onclick = handler;
    return b;
  }

  function draw() {
    const step = active();
    formats.value = step.format;
    const labels = actions(step.format);
    el('encode').hidden = el('decode').hidden = labels.length === 1;
    el('resolve').hidden = labels.length !== 1;
    el('resolve').textContent = labels[0];
    for (const [i, id] of ['encode', 'decode'].entries()) {
      el(id).textContent = labels[i] || '';
      el(id).setAttribute('aria-pressed', String(step.direction === id));
    }
    el('padding-control').hidden = !('padding' in step);
    el('padding').checked = !!step.padding;
    el('padding').disabled = step.direction === 'decode';
    el('sequence').hidden = !showSteps && steps.length === 1 && step.format !== 'query' && step.enabled;
    el('step-enabled').checked = step.enabled;
    el('step-up').disabled = selected === 0;
    el('step-down').disabled = selected === steps.length - 1;
    el('step-remove').title = steps.length === 1 ? 'Reset to Base64' : 'Remove step';
    el('step-remove').setAttribute('aria-label', el('step-remove').title);
    const list = el('steps');
    list.replaceChildren();
    steps.forEach((item, i) => {
      const name = (i + 1) + '. ' + describe(item) + (item.enabled ? '' : ' · off');
      const chip = button(name, () => {
        selected = i;
        draw();
        list.children[i].focus();
        app.render();
      });
      chip.title = name;
      chip.setAttribute('aria-pressed', String(i === selected));
      list.append(chip);
    });
    revealSelection();
  }

  function revealSelection() {
    const list = el('steps');
    const chip = list.children[selected];
    if (!chip || !list.clientWidth) return;
    const bounds = list.getBoundingClientRect();
    const rect = chip.getBoundingClientRect();
    if (rect.left < bounds.left) list.scrollLeft += rect.left - bounds.left;
    else if (rect.right > bounds.right) list.scrollLeft += rect.right - bounds.right;
  }

  function changed(mode = 'schedule') {
    draw();
    app.change(mode);
  }

  function inspect() {
    const dialog = el('inspect-dialog');
    el('query-mode').value = active().mode;
    dialog.showModal();
    inspectRows();
  }

  function inspectRows() {
    const mode = el('query-mode').value;
    const rows = el('query-rows');
    const status = el('query-status');
    rows.replaceChildren();
    status.textContent = 'Reading query…';
    app.inspect(steps.slice(0, selected), mode, data => {
      if (data.error) {
        status.textContent = data.error;
        return;
      }
      status.textContent = 'Choose a value to use in step ' + (selected + 1) + '.';
      for (const row of data.rows) {
        const tr = rows.insertRow();
        tr.insertCell().textContent = row.raw;
        tr.insertCell().textContent = row.name !== undefined ? (row.name || '(unnamed)') + ' #' + row.occurrence : '—';
        tr.insertCell().textContent = row.error || row.value || (row.hasEquals ? '(empty)' : '(no value)');
        const action = tr.insertCell();
        if (!row.error) action.append(button('Use', () => {
          Object.assign(active(), { field: row.name, occurrence: row.occurrence, mode, enabled: true });
          el('inspect-dialog').close();
          changed('run');
        }));
      }
    });
  }

  function move(delta) {
    const other = selected + delta;
    [steps[selected], steps[other]] = [steps[other], steps[selected]];
    selected = other;
    changed();
  }

  function addOptions() {
    for (const [format, name] of names) {
      const row = document.createElement('div');
      const label = document.createElement('strong');
      label.textContent = name;
      row.append(label);
      actions(format).forEach((text, i) => row.append(button(text, () => {
        steps.push(create(format, i ? 'decode' : 'encode'));
        selected = steps.length - 1;
        showSteps = true;
        el('add-dialog').close();
        changed(format === 'query' ? 'hold' : 'schedule');
        if (format === 'query' && app.hasInput()) inspect();
      })));
      el('operation-list').append(row);
    }
  }

  function validStep(step) {
    if (!step || !names.has(step.format) || typeof step.enabled !== 'boolean' ||
        !['encode', 'decode'].includes(step.direction)) return false;
    const keys = Object.keys(create(step.format));
    if (keys.includes('padding') && typeof step.padding !== 'boolean') return false;
    if (step.format === 'query') {
      if (!['form', 'component'].includes(step.mode) || typeof step.field !== 'string' ||
          !Number.isSafeInteger(step.occurrence) || step.occurrence < 1) return false;
      keys.push('field', 'occurrence');
    }
    return Object.keys(step).every(key => keys.includes(key));
  }

  function recipeError(message) {
    el('recipe-error').textContent = message;
  }

  function storage(action) {
    recipeError('');
    try {
      action(localStorage);
    } catch (err) {
      console.error('[utv] Recipe operation failed', err);
      recipeError('Could not access recipes. Check site storage permissions and available space.');
    }
  }

  function listRecipes() {
    const list = el('recipe-list');
    list.replaceChildren();
    storage(store => {
      const keys = Object.keys(store).filter(k => k.startsWith(prefix) && k.endsWith(':')).sort();
      if (!keys.length) list.textContent = 'No saved recipes yet.';
      for (const key of keys) {
        const row = document.createElement('div');
        const label = document.createElement('strong');
        const name = key.slice(prefix.length, -1);
        label.textContent = name;
        row.append(label, button('Load', () => storage(db => {
          let saved;
          try {
            saved = JSON.parse(db.getItem(key));
          } catch (err) {
            console.error('[utv] Could not read recipe', err);
          }
          if (!Array.isArray(saved) || !saved.length || !saved.every(validStep)) {
            return recipeError('This recipe is missing or unreadable. Your current steps have been kept.');
          }
          if (showSteps && !confirm('Replace the current steps with “' + name + '”? Input and output stay in place.')) return;
          steps = saved;
          selected = 0;
          showSteps = true;
          el('recipe-dialog').close();
          el('live').checked = false;
          changed('hold');
          app.notify('Recipe loaded. Review the steps and choose Run.');
        })), button('Delete', () => storage(db => {
          if (!confirm('Delete the saved recipe “' + name + '”?')) return;
          db.removeItem(key);
          listRecipes();
        })));
        list.append(row);
      }
    });
  }

  function init(callbacks) {
    app = callbacks;
    // Keep the active step visible when the toolbar reflows or the device rotates.
    new ResizeObserver(revealSelection).observe(el('steps'));
    formats.onchange = () => {
      const format = formats.value;
      steps[selected] = create(format);
      changed(format === 'query' ? 'hold' : 'schedule');
      if (format === 'query' && app.hasInput()) inspect();
    };
    for (const id of ['encode', 'decode']) el(id).onclick = () => {
      Object.assign(active(), { direction: id, enabled: true });
      changed('run');
    };
    el('resolve').onclick = () => {
      if (active().format === 'query') return inspect();
      active().enabled = true;
      changed('run');
    };
    el('padding').onchange = () => { active().padding = el('padding').checked; changed(); };
    el('step-enabled').onchange = () => { active().enabled = el('step-enabled').checked; changed(); };
    el('step-up').onclick = () => move(-1);
    el('step-down').onclick = () => move(1);
    el('step-remove').onclick = () => {
      steps.splice(selected, 1);
      if (!steps.length) steps.push(create('base64'));
      selected = Math.min(selected, steps.length - 1);
      showSteps = steps.length > 1;
      changed();
    };
    el('step-preview').onclick = () => app.preview(steps.slice(0, selected + 1));
    el('query-mode').onchange = inspectRows;
    el('add-step').onclick = () => el('add-dialog').showModal();
    addOptions();
    el('recipes').onclick = () => {
      el('recipe-summary').replaceChildren(...steps.map(step => {
        const item = document.createElement('li');
        item.textContent = describe(step) + (step.enabled ? '' : ' · off');
        return item;
      }));
      el('recipe-name').value = '';
      listRecipes();
      el('recipe-dialog').showModal();
    };
    el('recipe-form').onsubmit = event => {
      event.preventDefault();
      const name = el('recipe-name').value.trim();
      if (!name) return recipeError('Enter a recipe name.');
      if (!steps.every(validStep)) return recipeError('Choose a field for every query step first.');
      storage(store => {
        const key = prefix + name + ':';
        if (store.getItem(key) !== null) return recipeError('That name is already used. Choose another name.');
        store.setItem(key, JSON.stringify(steps));
        el('recipe-dialog').close();
        app.notify('Recipe saved in this browser.');
      });
    };
    draw();
  }

  window.utvSteps = { init, active, all: () => steps, describe };
})();
