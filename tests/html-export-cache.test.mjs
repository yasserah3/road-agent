import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { webcrypto } from 'node:crypto';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import { captureWebScene } from '../road_texture/ui/web-export.js';
import { buildWebPackage } from '../road_texture/ui/web-package.js';
import { createHTMLFileCache, readCachedWebState } from '../road_texture/ui/html-file-cache.js';
import { packageResourceCache } from '../road_texture/ui/package-resource-cache.js';

function unzipStore(buf) {
  const bytes = new Uint8Array(buf), view = new DataView(bytes.buffer), out = new Map();
  let at = 0;
  while (at + 30 <= bytes.length && view.getUint32(at, true) === 0x04034b50) {
    const size = view.getUint32(at + 18, true);
    const n = view.getUint16(at + 26, true);
    const extra = view.getUint16(at + 28, true);
    const path = new TextDecoder().decode(bytes.subarray(at + 30, at + 30 + n));
    out.set(path, bytes.slice(at + 30 + n + extra, at + 30 + n + extra + size));
    at += 30 + n + extra + size;
  }
  return out;
}

function createFakeIndexedDB() {
  const stores = new Map();
  return {
    open(name) {
      const req = { result: null, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null };
      queueMicrotask(() => {
        let map = stores.get(name);
        const needUpgrade = !map;
        if (!map) { map = new Map(); stores.set(name, map); }
        const db = {
          objectStoreNames: { contains: s => s === 'packages' || s === 'scenes' },
          createObjectStore: () => ({}),
          transaction: () => {
            const tx = {
              oncomplete: null, onabort: null, onerror: null,
              objectStore: () => ({
                get: k => {
                  const r = { result: undefined, onsuccess: null, onerror: null };
                  queueMicrotask(() => { r.result = map.get(k); r.onsuccess?.(); tx.oncomplete?.(); });
                  return r;
                },
                put: (v, k) => {
                  map.set(k, v);
                  queueMicrotask(() => { tx.oncomplete?.(); });
                },
              }),
            };
            return tx;
          },
          close: () => {},
        };
        req.result = db;
        if (needUpgrade) req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
  };
}

test('Export UI panel, Export modal, and view3d wire Enable HTML cache option', async () => {
  const indexHtml = await readFile(new URL('../road_texture/ui/index.html', import.meta.url), 'utf8');
  const modalJs = await readFile(new URL('../road_texture/ui/html-export-modal.js', import.meta.url), 'utf8');
  const viewJs = await readFile(new URL('../road_texture/ui/view3d.js', import.meta.url), 'utf8');

  assert.match(indexHtml, /id="webExportCache" checked/);
  assert.match(modalJs, /data-cache-on/);
  assert.match(modalJs, /cacheEnabled:\s*cacheChk/);
  assert.match(viewJs, /defaultCacheEnabled:\s*cacheEl\s*\?\s*!!cacheEl\.checked\s*:\s*true/);
  assert.match(viewJs, /state\.htmlCache\s*=\s*cacheEnabled/);
  assert.match(viewJs, /buildWebPackage\([^)]*cache:\s*cacheEnabled/);
});

test('buildWebPackage includes pre-built scene-cache.bin (root, non-dotfile, gzipped) in ZIP even without crypto.subtle', async () => {
  const world = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshStandardMaterial({ color: 0x336699 }));
  mesh.userData.road_object = { id: 'b1', copy_id: 'b1_copy', name: 'Test Tower', kind: 'building', scene_role: 'building' };
  world.add(mesh);
  const state = captureWebScene(THREE, {
    world,
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(),
    controls: { target: new THREE.Vector3() },
    renderer: { toneMappingExposure: 1 },
  });

  // 1. Enabled (default / explicit)
  const zipOn = await buildWebPackage(structuredClone(state), {}, () => {}, { cache: true, name: 'city' });
  const filesOn = unzipStore(await zipOn.arrayBuffer());
  assert.equal(zipOn.exportReport.cacheEnabled, true);
  assert.ok(zipOn.exportReport.preCacheRecords > 0);
  assert.ok(filesOn.has('scene-cache.bin'), 'ZIP includes pre-built non-dotfile scene-cache.bin at root');
  assert.ok(filesOn.has('scene-cache.js'), 'ZIP includes scene-cache.js for local file:// first-open loading');
  assert.equal(filesOn.has('.road-agent-cache-0.bin'), false, 'no hidden dotfile cache in ZIP');

  const bootOn = new TextDecoder().decode(filesOn.get('ui/package.js'));
  const manifestOn = JSON.parse(bootOn.slice('window.__roadPackage='.length, bootOn.indexOf(';')));
  assert.equal(manifestOn.cacheEnabled, true);
  assert.equal(manifestOn.preCache, 'scene-cache.bin');
  assert.equal(manifestOn.preCacheScript, 'scene-cache.js');

  // Verify unpacking works with crypto.subtle AND with pure-JS SHA-256 fallback (env.crypto absent)
  const unpacked = await createHTMLFileCache({ env: {} }).unpack(
    new Blob([filesOn.get('scene-cache.bin')]),
    'folder-records-v1:' + manifestOn.cacheKey
  );
  let recordsMap = unpacked.records;
  if (!recordsMap && unpacked.recordsGzip) {
    const jsonText = await new Response(new Blob([unpacked.recordsGzip]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
    recordsMap = JSON.parse(jsonText);
  }
  assert.ok(recordsMap && Object.keys(recordsMap).length >= 1);
  assert.ok(Object.hasOwn(recordsMap, manifestOn.initial), 'initial scene is included in scene-cache.bin');

  // 2. Disabled
  const zipOff = await buildWebPackage(structuredClone(state), {}, () => {}, { cache: false, name: 'city' });
  const filesOff = unzipStore(await zipOff.arrayBuffer());
  assert.equal(zipOff.exportReport.cacheEnabled, false);
  assert.equal(filesOff.has('scene-cache.bin'), false, 'ZIP excludes cache file when disabled');
  assert.equal(filesOff.has('scene-cache.js'), false, 'ZIP excludes scene-cache.js when disabled');

  const bootOff = new TextDecoder().decode(filesOff.get('ui/package.js'));
  const manifestOff = JSON.parse(bootOff.slice('window.__roadPackage='.length, bootOff.indexOf(';')));
  assert.equal(manifestOff.cacheEnabled, false);
  assert.equal(manifestOff.preCache, undefined);
  assert.equal(manifestOff.preCacheScript, undefined);
});

test('packageResourceCache loads gzipped scene-cache.bin over HTTP on first open and reuses IndexedDB on reload', async () => {
  const htmlCache = createHTMLFileCache({ env: { crypto: webcrypto } });
  const preRecords = { 'objects/resource-1.js': JSON.stringify({ format: 'road-resource', value: { mesh: 'cached-tower' } }) };
  const gzBuf = await new Response(new Blob([JSON.stringify(preRecords)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
  const preBlob = await htmlCache.pack({ recordsGzip: new Uint8Array(gzBuf), bytes: 120 }, 'folder-records-v1:zip-key-1');

  const manifest = {
    cacheKey: 'zip-key-1',
    cacheEnabled: true,
    preCache: 'scene-cache.bin',
    cacheMaxRecordBytes: 32 * 1048576,
    cacheMaxTotalBytes: 256 * 1048576,
    initial: 'objects/resource-init.js',
    resources: { geom: { kind: 'geometries', path: 'objects/resource-1.js' } },
    sizes: { 'objects/resource-1.js': 120 },
  };
  const fakeIDB = createFakeIndexedDB();
  let fetchCalls = 0, scriptLoads = 0;
  const doc = { createElement: () => ({ dataset: {} }), querySelector: () => ({ append: () => {} }) };

  // First visit over HTTP: fetches scene-cache.bin once, decompresses, avoids loading resource-1.js, saves to IndexedDB
  const env1 = {
    crypto: webcrypto,
    indexedDB: fakeIDB,
    DecompressionStream,
    Response,
    Blob,
    location: { origin: 'https://example.com', pathname: '/tour/city.html', protocol: 'https:' },
    fetch: async url => { fetchCalls++; assert.equal(url, 'scene-cache.bin'); return { ok: true, blob: async () => preBlob }; },
  };
  const c1 = await packageResourceCache(doc, manifest, options => createHTMLFileCache(options), env1);
  const val1 = await c1.read('objects/resource-1.js', async () => { scriptLoads++; return {}; });
  await c1.finish();
  assert.equal(fetchCalls, 1);
  assert.equal(scriptLoads, 0);
  assert.equal(val1.value.mesh, 'cached-tower');

  // Second visit: reads directly from IndexedDB without fetching scene-cache.bin or loading scripts
  const env2 = {
    crypto: webcrypto,
    indexedDB: fakeIDB,
    DecompressionStream,
    Response,
    Blob,
    location: { origin: 'https://example.com', pathname: '/tour/city.html', protocol: 'https:' },
    fetch: async () => { throw new Error('Should not refetch preCache when IndexedDB hit'); },
  };
  const c2 = await packageResourceCache(doc, manifest, options => createHTMLFileCache(options), env2);
  const val2 = await c2.read('objects/resource-1.js', async () => { scriptLoads++; return {}; });
  await c2.finish();
  assert.equal(scriptLoads, 0);
  assert.equal(val2.value.mesh, 'cached-tower');
  assert.equal(c2.stats().hits, 1);
});

test('Single HTML readCachedWebState respects htmlCache: false and auto-caches in IndexedDB when enabled', async () => {
  const nodesOff = new Map([
    ['road-scene', { textContent: JSON.stringify({ format: 'road-agent-web', htmlCache: false }) }],
    ['road-libraries', { textContent: '{}' }],
  ]);
  const buttonsOff = [];
  const docOff = { getElementById: id => nodesOff.get(id), createElement: () => ({ dataset: {} }), querySelector: () => ({ append: b => buttonsOff.push(b) }) };
  let decOff = 0;
  const envOff = { crypto: webcrypto, indexedDB: createFakeIndexedDB(), showDirectoryPicker: () => {} };
  await readCachedWebState(docOff, async () => { decOff++; return { ok: true }; }, { env: envOff, cache: createHTMLFileCache({ env: envOff }) });
  assert.equal(decOff, 1);
  assert.equal(buttonsOff.length, 0, 'no cache button added when htmlCache === false');

  const fakeIDB = createFakeIndexedDB();
  const nodesOn = new Map([
    ['road-scene', { textContent: JSON.stringify({ format: 'road-agent-web', htmlCache: true }) }],
    ['road-libraries', { textContent: '{}' }],
  ]);
  const docOn = { getElementById: id => nodesOn.get(id), createElement: () => ({ dataset: {} }), querySelector: () => ({ append: () => {} }) };
  const envOn = { crypto: webcrypto, indexedDB: fakeIDB, location: { origin: 'https://example.com', pathname: '/scene.html' } };
  const htmlCache = createHTMLFileCache({ env: envOn });
  let decOn = 0;
  const r1 = await readCachedWebState(docOn, async () => { decOn++; return { scene: { name: 'Cached Tower' } }; }, { env: envOn, cache: htmlCache });
  const r2 = await readCachedWebState(docOn, async () => { decOn++; return { scene: { name: 'Decoded Again' } }; }, { env: envOn, cache: htmlCache });
  assert.equal(decOn, 1, 'second load reuses IndexedDB cache automatically');
  assert.equal(r1.scene.name, 'Cached Tower');
  assert.equal(r2.scene.name, 'Cached Tower');
});

test('packageResourceCache exposes has() and web-package fast-batches cached patches into a single refreshObjects', async () => {
  const manifest = {
    cacheKey: 'batch-1',
    cacheEnabled: true,
    initial: 'objects/init.js',
    resources: { g1: { kind: 'geometries', path: 'objects/g1.js' } },
    sizes: { 'objects/p1.js': 40, 'objects/p2.js': 40 },
  };
  const fakeIDB = createFakeIndexedDB();
  const env = { crypto: webcrypto, indexedDB: fakeIDB, location: { origin: 'https://example.com', pathname: '/b.html', protocol: 'https:' } };
  const doc = { createElement: () => ({ dataset: {} }), querySelector: () => ({ append: () => {} }) };

  const c1 = await packageResourceCache(doc, manifest, options => createHTMLFileCache(options), env);
  assert.equal(c1.has('objects/p1.js'), false);
  await c1.read('objects/p1.js', async () => ({ value: [] }));
  await c1.read('objects/p2.js', async () => ({ value: [] }));
  await c1.finish();

  const c2 = await packageResourceCache(doc, manifest, options => createHTMLFileCache(options), env);
  assert.equal(c2.has('objects/p1.js'), true);
  assert.equal(c2.has('objects/p2.js'), true);

  const webPkg = await readFile(new URL('../road_texture/ui/web-package.js', import.meta.url), 'utf8');
  assert.match(webPkg, /allCached\s*=\s*hasCached\s*&&\s*manifest\.patches\.length\s*>\s*0\s*&&\s*manifest\.patches\.every/);
  assert.match(webPkg, /if\(!isCached&&!hasVidLoader&&\(loaded%24===0\|\|loaded===manifest\.patches\.length\)\)/);
  assert.match(webPkg, /if\(allCached\)\{\s*\n?\s*loading\.textContent=`Restoring cached scene/);
});

test('packageResourceCache loads scene-cache.js via <script> on first file:// open without fetch()', async () => {
  const vm = await import('node:vm');
  const world = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  world.add(mesh);
  const state = captureWebScene(THREE, { world, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), controls: { target: new THREE.Vector3() }, renderer: { toneMappingExposure: 1 } });
  const zip = await buildWebPackage(state, {}, () => {}, { cache: true, name: 'localtest' });
  const files = unzipStore(await zip.arrayBuffer());
  const boot = new TextDecoder().decode(files.get('ui/package.js'));
  const manifest = JSON.parse(boot.slice('window.__roadPackage='.length, boot.indexOf(';')));
  const scriptSrc = new TextDecoder().decode(files.get('scene-cache.js'));

  const fakeIDB = createFakeIndexedDB();
  const env = { crypto: webcrypto, indexedDB: fakeIDB, DecompressionStream, Response, Blob, atob, location: { origin: 'null', pathname: '/C:/Downloads/localtest.html', protocol: 'file:' } };
  const doc = {
    createElement: () => ({ dataset: {}, remove: () => {} }),
    querySelector: () => ({ append: () => {} }),
    head: {
      append(s) {
        assert.equal(s.src, 'scene-cache.js');
        const ctx = { window: env };
        vm.runInNewContext(scriptSrc, ctx);
        s.onload();
      },
    },
  };

  let scriptFallbacks = 0;
  const cache = await packageResourceCache(doc, manifest, options => createHTMLFileCache(options), env);
  assert.equal(cache.has(manifest.patches[0]), true, 'patch pre-loaded from scene-cache.js on first file:// open');
  const patchData = await cache.read(manifest.patches[0], async () => { scriptFallbacks++; return {}; });
  assert.equal(scriptFallbacks, 0);
  assert.ok(Array.isArray(patchData.value));
  assert.equal(env.__roadSceneCache, undefined, 'temporary global cleaned up');
});
