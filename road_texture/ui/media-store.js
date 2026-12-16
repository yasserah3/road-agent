// Shared IndexedDB Media & Workspace Store for Road Texture Agent
// Stores recorded 3D clips, imported video/audio/image assets, rendered Loading Screen videos,
// rendered Content videos (for HTML Export), and Video Editor workspace layouts.

const DB_NAME = 'rta_media_studio_v1';
const DB_VER = 1;
const STORE_MEDIA = 'media';       // { id, bucket, name, mime, width, height, fps, duration, createdAt, blob }
const STORE_WORKSPACES = 'workspaces'; // { name, layout, updatedAt }

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_MEDIA)) {
        const s = db.createObjectStore(STORE_MEDIA, { keyPath: 'id' });
        s.createIndex('bucket', 'bucket', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_WORKSPACES)) {
        db.createObjectStore(STORE_WORKSPACES, { keyPath: 'name' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function notifyMedia(bucket) {
  window.dispatchEvent(new CustomEvent('rta-media-changed', { detail: { bucket } }));
}

export async function saveMediaItem({ id = null, bucket = 'system_clips', name = 'Untitled', mime = 'video/webm', width = 1920, height = 1080, fps = 30, duration = 0, heroTargetIds = null, heroLabel = '', blob }) {
  const db = await openDb();
  const item = {
    id: id || ('med_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7)),
    bucket, // 'system_clips' | 'loading_videos' | 'content_videos' | 'system_images'
    name,
    mime: mime || blob?.type || 'video/webm',
    width,
    height,
    fps,
    duration,
    size: blob?.size || 0,
    ...(Array.isArray(heroTargetIds) && heroTargetIds.length ? { heroTargetIds: [...heroTargetIds] } : {}),
    ...(heroLabel ? { heroLabel: String(heroLabel) } : {}),
    createdAt: Date.now(),
    blob,
  };
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_MEDIA, 'readwrite');
    tx.objectStore(STORE_MEDIA).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  notifyMedia(bucket);
  return item;
}

export async function listMediaItems(bucket = null) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_MEDIA, 'readonly');
    const store = tx.objectStore(STORE_MEDIA);
    const req = bucket ? store.index('bucket').getAll(bucket) : store.getAll();
    req.onsuccess = () => {
      const rows = (req.result || []).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      resolve(rows);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getMediaItem(id) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_MEDIA, 'readonly');
    const req = tx.objectStore(STORE_MEDIA).get(id);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteMediaItem(id, bucket = null) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_MEDIA, 'readwrite');
    tx.objectStore(STORE_MEDIA).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  notifyMedia(bucket);
}

export async function updateMediaMetadata(id, patch = {}) {
  const existing = await getMediaItem(id);
  if (!existing) return null;
  const updated = { ...existing, ...patch };
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_MEDIA, 'readwrite');
    tx.objectStore(STORE_MEDIA).put(updated);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  notifyMedia(updated.bucket);
  return updated;
}

const BUCKET_LABELS = {
  loading_videos: 'Loading Screen Videos',
  content_videos: 'Content Videos',
  system_clips: 'System 3D Clips',
  system_images: 'System Images',
};

function promptOverwriteDialog(name, bucketLabel, count) {
  return new Promise(resolve => {
    const back = document.createElement('div');
    back.className = 'rs-backdrop';
    back.style.zIndex = '13200';
    back.innerHTML = `
      <div class="rs-modal compact" role="dialog" aria-modal="true" aria-label="Overwrite Existing Video">
        <div class="rs-m-hdr">
          <div class="rs-m-title"><span class="rs-dot" style="background:#f59e0b"></span><span>Overwrite Existing Video?</span></div>
          <button type="button" class="rs-icon-btn" data-ow="cancel">×</button>
        </div>
        <div class="rs-m-body" style="padding:14px;gap:12px">
          <div style="font-size:12.5px;line-height:1.5;color:var(--ink,#e2e8f0)">
            A video named <b>"${String(name).replace(/</g, '&lt;')}"</b> already exists in <b>${bucketLabel}</b>${count > 1 ? ` (${count} copies)` : ''}.
            <br><span style="color:var(--muted,#94a3b8)">Do you want to overwrite and replace it?</span>
          </div>
          <div style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap">
            <button type="button" class="rs-btn" data-ow="cancel">Cancel</button>
            <button type="button" class="rs-btn" data-ow="copy">Save as New Copy</button>
            <button type="button" class="rs-btn primary" data-ow="overwrite" style="background:linear-gradient(135deg,#dc2626,#b91c1c);border-color:#f87171">Overwrite &amp; Replace</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(back);
    const done = choice => { back.remove(); resolve(choice); };
    back.querySelectorAll('[data-ow]').forEach(b => { b.onclick = () => done(b.dataset.ow); });
  });
}

// Saves a media item; if another item with the same name exists in the same bucket, prompts to overwrite & replace it.
export async function saveMediaItemWithOverwritePrompt(opts) {
  const bucket = opts.bucket || 'system_clips';
  const cleanName = String(opts.name || 'Untitled').trim() || 'Untitled';
  const existing = await listMediaItems(bucket).catch(() => []);
  const norm = cleanName.toLowerCase();
  const matches = existing.filter(it => String(it.name || '').trim().toLowerCase() === norm);

  if (matches.length > 0) {
    const choice = await promptOverwriteDialog(cleanName, BUCKET_LABELS[bucket] || bucket, matches.length);
    if (choice === 'cancel') return { cancelled: true, item: null };
    if (choice === 'overwrite') {
      for (const m of matches) {
        await deleteMediaItem(m.id, bucket);
      }
      const saved = await saveMediaItem({ ...opts, name: cleanName });
      return { cancelled: false, overwritten: true, item: saved };
    }
    if (choice === 'copy') {
      let n = 2;
      const used = new Set(existing.map(it => String(it.name || '').trim().toLowerCase()));
      let nextName = `${cleanName} (${n})`;
      while (used.has(nextName.toLowerCase())) { n++; nextName = `${cleanName} (${n})`; }
      const saved = await saveMediaItem({ ...opts, name: nextName });
      return { cancelled: false, overwritten: false, item: saved };
    }
  }
  const saved = await saveMediaItem({ ...opts, name: cleanName });
  return { cancelled: false, overwritten: false, item: saved };
}

export async function saveWorkspaceLayout(name, layout) {
  const db = await openDb();
  const entry = { name: String(name || 'Default').trim() || 'Default', layout, updatedAt: Date.now() };
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_WORKSPACES, 'readwrite');
    tx.objectStore(STORE_WORKSPACES).put(entry);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  return entry;
}

export async function listWorkspaceLayouts() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_WORKSPACES, 'readonly');
    const req = tx.objectStore(STORE_WORKSPACES).getAll();
    req.onsuccess = () => resolve((req.result || []).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)));
    req.onerror = () => reject(req.error);
  });
}

export async function deleteWorkspaceLayout(name) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_WORKSPACES, 'readwrite');
    tx.objectStore(STORE_WORKSPACES).delete(name);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// Helper: Save any Blob to PC using OS Save Explorer (showSaveFilePicker) with download fallback
export async function saveBlobToPc(blob, suggestedName, acceptMap = { 'video/webm': ['.webm'], 'video/mp4': ['.mp4'] }) {
  if (typeof window.showSaveFilePicker === 'function') {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName,
        types: [{ description: 'Media File', accept: acceptMap }],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return handle.name || suggestedName;
    } catch (err) {
      if (err && err.name === 'AbortError') return null;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = suggestedName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 6000);
  return suggestedName;
}

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}
