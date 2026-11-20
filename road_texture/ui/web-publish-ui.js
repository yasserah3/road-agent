// The 3D tab's web export: the project name that names the files, and the Mobile version
// section's network folder (app/web_publish.py), with the URL and path of a published page.

const KEY = 'roadAgentWebProjectName';

// The project name as a file name, or an Error explaining what to change (the server checks it again).
export function projectFileName(raw) {
  let name = String(raw ?? '').replace(/\s+/g, ' ').trim().replace(/\.+$/, '');
  if (/\.html$/i.test(name)) name = name.slice(0, -5).replace(/[ .]+$/, '');
  if (!name) throw new Error('Enter a project name first: it names the HTML file.');
  if (name.length > 80) throw new Error('The project name is too long (80 characters at most).');
  if (!/^[\p{L}\p{N}_][\p{L}\p{N}_ .()+-]*$/u.test(name)) throw new Error('Use letters, digits, spaces and - _ . ( ) + in the project name.');
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name.split('.')[0].trim())) throw new Error(`"${name}" cannot be used as a file name on Windows.`);
  return name;
}

export function setupWebPublishPanel({doc = document, fetcher = globalThis.fetch, storage = globalThis.localStorage} = {}) {
  const $ = id => doc.getElementById(id);
  const nameInput = $('webProjectName'), urlChoice = $('mobileExportUrl'), settings = $('mobileNetworkSettings');
  const folder = $('mobileNetFolder'), base = $('mobileNetUrlBase'), note = $('mobileNetNote'), result = $('mobileExportResult');
  try { const saved = storage?.getItem(KEY); if (saved && nameInput && !nameInput.value) nameInput.value = saved; } catch (_) {}
  nameInput?.addEventListener('change', () => { try { storage?.setItem(KEY, nameInput.value.trim()); } catch (_) {} });
  const describe = s => !s.folder ? 'No network folder set yet.' : s.exists ? `Saving to ${s.folder}${s.url_base ? ' · links start with ' + s.url_base : ' · links are file:// links every computer on the network can open'}.` : `${s.folder} cannot be reached from this computer right now (is the drive connected?).`;
  const load = async () => {
    try {
      const r = await fetcher('/api/web-publish/settings'); if (!r.ok) return null;
      const s = await r.json(); if (folder && doc.activeElement !== folder) folder.value = s.folder || ''; if (base && doc.activeElement !== base) base.value = s.url_base || '';
      if (note) note.textContent = describe(s); return s;
    } catch (_) { return null; }
  };
  const sync = () => { if (settings) settings.hidden = urlChoice?.value !== 'yes'; if (settings && urlChoice?.value === 'yes' && !folder?.value) settings.open = true; };
  urlChoice?.addEventListener('change', sync); sync(); load();
  $('mobileNetSave')?.addEventListener('click', async () => {
    note.textContent = 'Saving…';
    try {
      const r = await fetcher('/api/web-publish/settings', {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({folder: folder.value, url_base: base.value})});
      const s = await r.json(); if (!r.ok) throw new Error(s.detail || 'Could not save the network folder.');
      note.textContent = describe(s);
    } catch (e) { note.textContent = e.message; }
  });
  for (const id of ['mobileCopyUrl', 'mobileCopyPath']) $(id)?.addEventListener('click', async () => {
    const text = $(id === 'mobileCopyUrl' ? 'mobileUrl' : 'mobilePath').textContent, button = $(id);
    try { await navigator.clipboard.writeText(text); button.textContent = 'Copied'; } catch (_) { button.textContent = 'Select and copy'; }
    setTimeout(() => { button.textContent = 'Copy'; }, 1500);
  });
  return {
    name() { const name = projectFileName(nameInput?.value); try { storage?.setItem(KEY, name); } catch (_) {} return name; },
    wantsURL: () => urlChoice?.value === 'yes',
    clear() { if (result) result.hidden = true; },
    // before a URL export: a folder set and reachable, else the reason
    async ready() {
      const s = await load();
      if (!s) return 'The network folder settings could not be read.';
      if (!s.folder) { if (settings) settings.open = true; return 'Set the network folder first (under Network folder), then export again.'; }
      if (!s.exists) { if (settings) settings.open = true; return `${s.folder} cannot be reached from this computer. Check that the network drive is connected.`; }
      return '';
    },
    async publish(blob, name) {
      const r = await fetcher('/api/web-publish?name=' + encodeURIComponent(name), {method: 'POST', headers: {'Content-Type': 'text/html'}, body: blob});
      const info = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(info.detail || 'Could not save to the network folder.');
      $('mobileUrl').textContent = info.url; $('mobilePath').textContent = info.path; result.hidden = false;
      return info;
    },
  };
}
