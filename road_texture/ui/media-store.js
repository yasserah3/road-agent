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

export async function saveMediaItem({ id = null, bucket = 'system_clips', name = 'Untitled', mime = 'video/webm', width = 1920, height = 1080, fps = 30, duration = 0, blob }) {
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
