// Save only on request. The final colon keeps names such as "demo_tab_1"
// outside Workspace's per-tab cleanup, even after the originating tab closes.
(() => {
  'use strict';

  const prefix = 'utv_draft:';
  const legacy = /^utv_state_(default|tab_\d+)$/;
  let app, active, dialog, form, nameField, list, message, snapshot;

  function init(callbacks) {
    app = callbacks;
    dialog = document.createElement('dialog');
    dialog.className = 'utv-drafts';
    dialog.setAttribute('aria-labelledby', 'draft-title');
    dialog.setAttribute('aria-describedby', 'draft-description');
    dialog.innerHTML = `
      <div class="draft-heading">
        <h2 id="draft-title"></h2>
        <button type="button" class="btn-icon" aria-label="Close" data-close><i class="ph ph-x" aria-hidden="true"></i></button>
      </div>
      <p id="draft-description"></p>
      <form>
        <label for="draft-name">Draft name</label>
        <input id="draft-name" type="text" autocomplete="off" required>
        <div class="draft-actions">
          <button type="button" class="btn" data-close>Cancel</button>
          <button type="submit" class="btn btn-primary"><i class="ph ph-floppy-disk" aria-hidden="true"></i>Save draft</button>
        </div>
      </form>
      <ul aria-label="Saved drafts"></ul>
      <p role="alert"></p>`;
    document.body.append(dialog);
    form = dialog.querySelector('form');
    nameField = dialog.querySelector('input');
    list = dialog.querySelector('ul');
    message = dialog.querySelector('[role="alert"]');
    dialog.querySelectorAll('[data-close]').forEach(button => {
      button.onclick = () => dialog.close();
    });
    form.onsubmit = submit;
    dialog.onclose = () => {
      if (dialog.open) return;
      snapshot = null;
      list.replaceChildren();
      nameField.value = '';
    };
  }

  function report(text) {
    if (dialog.open) message.textContent = text;
    else app.notify(text, true);
    return false;
  }

  function withStorage(action) {
    try {
      return action(window.localStorage);
    } catch (error) {
      console.error('[utv] Draft operation failed', error);
      return report(error.name === 'QuotaExceededError'
        ? 'Draft storage is full. Delete a saved draft or shorten the text and try again.'
        : 'Could not access drafts. Check that this browser allows site storage.');
    }
  }

  function show(saving) {
    dialog.querySelector('h2').textContent = saving ? 'Save draft' : 'Saved drafts';
    dialog.querySelector('#draft-description').textContent = saving
      ? 'Save a copy of Input and Output in this browser. Later edits stay unsaved until you save again.'
      : 'Drafts are stored in this browser. Restoring replaces both panes. Run again to refresh the result.';
    form.hidden = !saving;
    list.hidden = saving;
    message.textContent = '';
    dialog.showModal();
  }

  function save() {
    const { input, output } = app.read();
    if (!input && !output) return app.notify('Add text to Input or Output before saving.', true);
    snapshot = { input, output };
    show(true);
    nameField.value = active?.key.startsWith(prefix) ? active.name : '';
    nameField.focus();
    nameField.select();
  }

  function submit(event) {
    event.preventDefault();
    const name = nameField.value.trim();
    if (!name) {
      nameField.focus();
      return report('Enter a name for this draft.');
    }
    withStorage(storage => {
      const key = prefix + name + ':';
      const previous = storage.getItem(key);
      if (previous !== null) {
        if (active?.key !== key || active.raw !== previous) {
          return report('That name is already in use. Choose another name or restore the saved draft first.');
        }
        if (!window.confirm(`Replace the saved copy of “${name}” with the current text?`)) return;
        if (storage.getItem(key) !== previous) return report('This draft changed in another tab. Choose another name.');
      }
      const raw = JSON.stringify({ ...snapshot, savedAt: Date.now() });
      storage.setItem(key, raw);
      active = { key, name, raw };
      dialog.close();
      app.notify('Draft saved in this browser.');
    });
  }

  function parseDraft(raw) {
    try {
      const data = JSON.parse(raw);
      if (typeof data?.input !== 'string' || typeof data.output !== 'string') {
        throw new Error('Draft text is missing.');
      }
      return data;
    } catch (error) {
      console.error('[utv] Could not read saved draft', error);
      return null;
    }
  }

  function open() {
    show(false);
    renderList();
  }

  function renderList() {
    message.textContent = '';
    list.replaceChildren();
    withStorage(storage => {
      const records = [];
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (!key) continue;
        const old = legacy.exec(key);
        if (!old && !(key.startsWith(prefix) && key.endsWith(':'))) continue;
        const raw = storage.getItem(key);
        if (raw === null) continue;
        const data = parseDraft(raw);
        const name = old
          ? (old[1] === 'default' ? 'Previous session' : 'Workspace tab ' + old[1].slice(4))
          : key.slice(prefix.length, -1);
        const savedAt = Number.isFinite(data?.savedAt) && Number.isFinite(new Date(data.savedAt).getTime())
          ? data.savedAt : null;
        records.push({ key, name, raw, savedAt, readable: !!data, legacy: !!old });
      }
      records.sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0) || a.name.localeCompare(b.name));
      if (!records.length) {
        const empty = document.createElement('li');
        empty.textContent = 'No drafts yet. Choose Save draft to keep a copy here.';
        list.append(empty);
      }
      records.forEach(addRow);
    });
  }

  function addRow(record) {
    const row = document.createElement('li');
    row.innerHTML = `
      <div><strong dir="auto"></strong><small></small></div>
      <button class="btn btn-sm">Restore</button>
      <button class="btn-icon draft-delete"><i class="ph ph-trash" aria-hidden="true"></i></button>`;
    row.querySelector('strong').textContent = record.name;
    const description = row.querySelector('small');
    if (!record.readable) description.textContent = 'Unreadable draft';
    else if (record.legacy) description.textContent = 'Earlier automatic save';
    else if (record.savedAt !== null) description.textContent = new Date(record.savedAt).toLocaleString();
    const [restoreButton, deleteButton] = row.querySelectorAll('button');
    restoreButton.hidden = !record.readable;
    restoreButton.setAttribute('aria-label', 'Restore ' + record.name);
    restoreButton.onclick = () => restore(record);
    deleteButton.setAttribute('aria-label', 'Delete ' + record.name);
    deleteButton.title = 'Delete draft';
    deleteButton.onclick = () => {
      if (remove(record, false)) renderList();
    };
    list.append(row);
  }

  function restore(record) {
    const { input, output } = app.read();
    if ((input || output) && !window.confirm(`Replace both panes with “${record.name}”? Unsaved edits will be lost.`)) return;
    withStorage(storage => {
      if (storage.getItem(record.key) !== record.raw) {
        renderList();
        return report('The saved drafts changed. Check the updated list and try again.');
      }
      const data = parseDraft(record.raw);
      if (!data) return report('This draft cannot be read.');
      app.restore({ input: data.input, output: data.output });
      active = record;
      dialog.close();
    });
  }

  function remove(record, clearing) {
    const question = clearing
      ? `Clear both panes and delete the saved draft “${record.name}”?`
      : `Delete the saved draft “${record.name}”? Text in the editor will stay as it is.`;
    if (!window.confirm(question)) return false;
    return withStorage(storage => {
      if (storage.getItem(record.key) !== record.raw) {
        if (clearing) {
          active = null;
          return report('The saved draft changed elsewhere. Choose Clear All again to clear only these panes.');
        }
        renderList();
        return report('The saved drafts changed. Check the updated list before deleting.');
      }
      storage.removeItem(record.key);
      if (active?.key === record.key) active = null;
      return true;
    });
  }

  window.utvDrafts = {
    init, save, open,
    clear: () => !active || remove(active, true)
  };
})();
