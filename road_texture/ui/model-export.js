// Export the 3D tab's scene, or the selected objects, as a GLB, FBX, OBJ or STL file into a folder
// on this computer (right-click in the view: Export scene / Export selected, then the type).
// The model is built from what the view shows (hidden objects are left out): GLB keeps the
// objects' hierarchy; FBX and OBJ get each mesh at its place (app/formats.py writes them from a
// GLB, pictures in "<name>_textures"); STL is the shape alone. app/model_export.py writes the files.
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {STLExporter} from 'three/addons/exporters/STLExporter.js';
import {STRIDE, decodeInstances, templateFrom} from './foliage-field.js';

export const EXPORT_FORMATS = [
  {id: 'glb', label: 'GLB', ext: '.glb', note: 'One file with its materials and pictures inside; the objects keep their groups.'},
  {id: 'fbx', label: 'FBX', ext: '.fbx', note: 'For 3ds Max, Maya, Blender and Unreal. Pictures go in a folder next to the file.'},
  {id: 'obj', label: 'OBJ', ext: '.obj', note: 'Meshes with a .mtl material file. Pictures go in a folder next to the file.'},
  {id: 'stl', label: 'STL', ext: '.stl', note: 'The shape alone, for 3D printing: no materials or pictures.'},
];

const CSS = `
.rta-mex{position:fixed;inset:0;z-index:10025;display:grid;place-items:center;padding:16px;background:rgba(8,12,18,.68)}
.rta-mex[hidden]{display:none}
.rta-mex-card{width:min(560px,100%);max-height:calc(100vh - 32px);overflow:auto;display:flex;flex-direction:column;background:var(--panel,#111a2e);color:var(--ink,#e2e8f0);border:1px solid var(--line,#243049);border-radius:12px;box-shadow:0 24px 60px rgba(0,0,0,.55);font-size:13px}
.rta-mex-head{display:flex;align-items:center;gap:10px;padding:14px 16px 10px}
.rta-mex-head h2{margin:0;font-size:15px;font-weight:650;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rta-mex-x{border:0;background:transparent;color:var(--muted,#94a3b8);font-size:20px;line-height:1;width:30px;height:30px;border-radius:8px;cursor:pointer}
.rta-mex-x:hover{background:rgba(148,163,184,.14);color:var(--ink,#e2e8f0)}
.rta-mex-body{display:flex;flex-direction:column;gap:12px;padding:4px 16px 14px}
.rta-mex-fmts{display:flex;gap:6px}
.rta-mex-fmts button{flex:1;padding:7px 0;border-radius:8px;border:1px solid var(--line,#243049);background:var(--field,#0c1427);color:var(--ink,#e2e8f0);font:inherit;font-weight:600;letter-spacing:.03em;cursor:pointer}
.rta-mex-fmts button[aria-checked=true]{border-color:var(--blue,#6366f1);background:rgba(99,102,241,.2);color:#fff}
.rta-mex-fmts button:disabled{opacity:.5;cursor:default}
.rta-mex-fnote{margin:-4px 0 0;color:var(--muted,#94a3b8);font-size:12px}
.rta-mex-f{display:flex;flex-direction:column;gap:5px}
.rta-mex-f>span{font-size:11.5px;font-weight:600;color:var(--muted,#94a3b8)}
.rta-mex-row{display:flex;gap:6px;align-items:stretch}
.rta-mex-in{flex:1;min-width:0;display:flex;align-items:center;border:1px solid var(--line,#243049);border-radius:8px;background:var(--field,#0c1427)}
.rta-mex-in:focus-within{border-color:var(--blue,#6366f1)}
.rta-mex-in input{flex:1;min-width:0;border:0;background:transparent;color:var(--ink,#e2e8f0);font:inherit;padding:7px 9px;outline:none}
.rta-mex-in i{font-style:normal;color:var(--muted,#94a3b8);padding-right:9px}
.rta-mex-row>button{padding:0 12px;border-radius:8px;border:1px solid var(--line,#243049);background:var(--field,#0c1427);color:var(--ink,#e2e8f0);font:inherit;cursor:pointer;white-space:nowrap}
.rta-mex-path{margin:0;font-size:12px;color:var(--muted,#94a3b8);overflow-wrap:anywhere}
.rta-mex-path b{color:var(--ink,#e2e8f0);font-weight:600}
.rta-mex-path.warn{color:#fbbf24}
.rta-mex-path.bad{color:#f87171}
.rta-mex-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:0}
.rta-mex-stats div{border:1px solid var(--line,#243049);border-radius:8px;padding:8px 10px;background:var(--field,#0c1427)}
.rta-mex-stats dt{font-size:11px;color:var(--muted,#94a3b8)}
.rta-mex-stats dd{margin:2px 0 0;font-size:16px;font-weight:650;font-variant-numeric:tabular-nums}
.rta-mex-sub{margin:-4px 0 0;font-size:12px;color:var(--muted,#94a3b8)}
.rta-mex-sub:empty{display:none}
.rta-mex-foot{display:flex;align-items:center;gap:8px;padding:12px 16px;border-top:1px solid var(--line,#243049)}
.rta-mex-status{flex:1;margin:0;font-size:12px;color:var(--muted,#94a3b8);overflow-wrap:anywhere}
.rta-mex-status.ok{color:#4ade80}
.rta-mex-status.bad{color:#f87171}
.rta-mex-foot button{padding:7px 14px;border-radius:8px;border:1px solid var(--line,#243049);background:var(--field,#0c1427);color:var(--ink,#e2e8f0);font:inherit;font-weight:600;cursor:pointer}
.rta-mex-foot button.primary{background:var(--blue,#6366f1);border-color:var(--blue,#6366f1);color:#fff}
.rta-mex button:disabled{opacity:.5;cursor:default}
.rta-mex button:focus-visible,.rta-mex input:focus-visible{outline:2px solid var(--blue,#6366f1);outline-offset:1px}
@media (max-width:480px){.rta-mex-stats{grid-template-columns:1fr 1fr}}
`;

const fmtOf = id => EXPORT_FORMATS.find(f => f.id === id) || EXPORT_FORMATS[0];
const num = n => Math.round(n).toLocaleString('en-US');
const mb = b => b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
// a file name the server accepts (letters of any language, digits, space and - _ . ( ) + , ' &)
const fileName = s => String(s || '').replace(/[^\p{L}\p{N}_ .()+,'&-]+/gu, ' ').replace(/\s+/g, ' ').replace(/^[^\p{L}\p{N}_]+/u, '').trim().slice(0, 120).replace(/[ .]+$/, '');
const KEEP = ['position', 'normal', 'uv', 'uv1'];
// texture slots a model file has no place for (the view's sky, baked light, bumps): left out unremarked
const UNWRITTEN = new Set(['envMap', 'lightMap', 'bumpMap', 'displacementMap', 'gradientMap', 'matcap', 'specularMap']);

// A picture GLTFExporter can read (an image, canvas or bitmap, or 8-bit RGBA data); others are left out.
function readable(THREE, t) {
  if (t.isCompressedTexture || t.isRenderTargetTexture || t.isDepthTexture || t.isFramebufferTexture || t.isVideoTexture
      || t.isDataArrayTexture || t.isData3DTexture || t.isCubeTexture || t.isCompressedArrayTexture) return false;
  const img = t.image;
  if (!img) return false;
  if (img.data !== undefined) return t.format === THREE.RGBAFormat && t.type === THREE.UnsignedByteType && img.width > 0 && img.height > 0 && img.data.length >= img.width * img.height * 4;
  if (typeof HTMLImageElement !== 'undefined' && img instanceof HTMLImageElement) return img.complete && img.naturalWidth > 0;
  if (typeof HTMLCanvasElement !== 'undefined' && img instanceof HTMLCanvasElement) return img.width > 0 && img.height > 0;
  if (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap) return img.width > 0 && img.height > 0;
  if (typeof OffscreenCanvas !== 'undefined' && img instanceof OffscreenCanvas) return img.width > 0 && img.height > 0;
  return false;
}

function triangles(geo, material) {
  const n = geo.index ? geo.index.count : geo.attributes.position?.count || 0;
  if (Array.isArray(material)) {
    if (!geo.groups.length) return 0;
    let t = 0;
    for (const g of geo.groups) if (material[g.materialIndex]) t += Math.max(0, Math.min(g.count, n - g.start));
    return Math.floor(t / 3);
  }
  return Math.floor(n / 3);
}

// Polygons as modelled: the file stores triangles, so neighbouring flat triangles are joined back
// the way exporters split them (a quad as two triangles, an n-gon as a fan from one corner).
async function countPolygons(geo, material, alive) {
  const pos = geo.attributes.position, idx = geo.index, plain = !pos.isInterleavedBufferAttribute && pos.itemSize === 3;
  const P = plain ? pos.array : null, I = idx ? idx.array : null;
  const ranges = Array.isArray(material) ? geo.groups.filter(g => material[g.materialIndex]).map(g => [g.start, g.count])
    : [[0, idx ? idx.count : pos.count]];
  const v = [0, 0, 0, 0, 0, 0, 0, 0, 0], w = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  const corner = (i, out, o) => {
    const k = I ? I[i] : i;
    if (P) { out[o] = P[k * 3]; out[o + 1] = P[k * 3 + 1]; out[o + 2] = P[k * 3 + 2]; }
    else { out[o] = pos.getX(k); out[o + 1] = pos.getY(k); out[o + 2] = pos.getZ(k); }
  };
  const same = (a, i, b, j) => a[i] === b[j] && a[i + 1] === b[j + 1] && a[i + 2] === b[j + 2];
  let polys = 0, step = 0;
  for (const [start, count] of ranges) {
    let prev = null, nx0 = 0, ny0 = 0, nz0 = 0, open = false;
    const end = start + count - (count % 3);
    for (let t = start; t < end; t += 3) {
      if (++step % 200000 === 0) { await new Promise(r => setTimeout(r, 0)); if (!alive()) return null; }
      const cur = prev === v ? w : v;
      corner(t, cur, 0); corner(t + 1, cur, 3); corner(t + 2, cur, 6);
      const ax = cur[3] - cur[0], ay = cur[4] - cur[1], az = cur[5] - cur[2], bx = cur[6] - cur[0], by = cur[7] - cur[1], bz = cur[8] - cur[2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      const len = Math.hypot(nx, ny, nz);
      if (!(len > 0)) continue;                              // a sliver: no face of its own
      nx /= len; ny /= len; nz /= len;
      let join = false;
      if (prev && nx * nx0 + ny * ny0 + nz * nz0 > 0.9999) {
        if (same(cur, 0, prev, 0) && same(cur, 3, prev, 6)) join = true;          // the fan of an n-gon goes on
        else if (open) {                                                           // the second half of a quad
          let shared = 0;
          for (let a = 0; a < 9; a += 3) for (let b = 0; b < 9; b += 3) if (same(cur, a, prev, b)) shared++;
          if (shared >= 2) { join = true; open = false; }
        }
      }
      if (!join) { polys++; open = true; }
      else if (same(cur, 0, prev, 0)) open = false;
      prev = cur; nx0 = nx; ny0 = ny; nz0 = nz;
    }
  }
  return polys;
}

export function createModelExport(THREE, opt) {
  const polyCache = new WeakMap();
  let sheet = null, els = null, state = null, settings = null, opener = null, token = 0;

  // ---- what is exported: copies of the visible objects (geometry and pictures shared, not copied)
  function hiddenAbove(n) { for (let p = n; p; p = p.parent) if (!p.visible) return true; return false; }
  function runtime(n) { return !!(n.userData?.rta_runtime || n.userData?.rtaOverlay || n.userData?.interiorMark); }

  function sources(what) {
    const roots = (opt.roots() || []).filter(Boolean);
    const inside = n => { for (let p = n.parent; p; p = p.parent) if (roots.includes(p)) return true; return false; };
    const top = roots.filter(r => !inside(r));
    for (const r of top) r.updateWorldMatrix(true, true);
    if (what === 'scene') return top.filter(r => !hiddenAbove(r)).flatMap(r => r.children.slice());
    const api = opt.api(), raw = api?.selectedIds?.length ? api.selectedIds : api?.selected ? [api.selected] : [];
    const ids = new Set(raw.map(String)), want = new Set([...ids].filter(id => !id.startsWith('foliage:'))), out = [];
    const walk = n => {
      const cid = n.userData?.road_object?.copy_id;
      if (cid != null && want.has(String(cid))) { if (!hiddenAbove(n)) out.push(n); return; }
      for (const c of n.children) walk(c);
    };
    if (want.size) top.forEach(walk);
    const plants = opt.plants();
    for (const id of ids) {
      if (!id.startsWith('foliage:')) continue;
      const g = (api?.foliage || []).find(f => 'foliage:' + f.id === id), e = g && plants?.fieldByObjectId?.(g.object_id);
      if (e?.template && !out.includes(e.template) && !hiddenAbove(e.template)) out.push(e.template);
    }
    const sp = opt.selectedPlant?.();
    if (sp?.template && !out.includes(sp.template) && !hiddenAbove(sp.template)) out.push(sp.template);
    return out;
  }

  function context() {
    return {geos: new Map(), mats: new Map(), uses: new Map(), grey: null, objects: 0, plantKinds: 0, plantCopies: 0,
            replaced: 0, dropped: new Set(), inObject: false};
  }

  function geoOf(src, material, ctx) {
    const colors = !!src.attributes.color && [].concat(material).some(m => m?.vertexColors);
    const key = src.uuid + (colors ? ':c' : '');
    let g = ctx.geos.get(key);
    if (g) return g;
    g = new THREE.BufferGeometry();
    g.name = src.name || '';
    for (const k of colors ? [...KEEP, 'color'] : KEEP) { const a = src.attributes[k]; if (a) g.setAttribute(k, a); }
    if (src.index) g.setIndex(src.index);
    for (const gr of src.groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
    g.userData.source = src;
    ctx.geos.set(key, g);
    return g;
  }

  function materialOf(src, ctx) {
    if (Array.isArray(src)) return src.map(m => materialOf(m, ctx));
    if (!src) return ctx.grey || (ctx.grey = new THREE.MeshStandardMaterial({name: 'Default', color: 0xb4b4b4}));
    let m = ctx.mats.get(src);
    if (m) return m;
    if (src.isMeshStandardMaterial || src.isMeshBasicMaterial) {
      const ud = src.userData;
      src.userData = {};                                    // the app's own notes stay out of the file
      try { m = src.clone(); } catch { m = null; } finally { src.userData = ud; }
    }
    if (!m) {
      m = new THREE.MeshStandardMaterial({name: src.name || ''});
      if (src.isShaderMaterial || !src.color) {
        const u = src.uniforms || {}, c = [u.diffuse, u.color, u.baseColor].map(x => x?.value).find(x => x?.isColor);
        m.color.set(c || 0xb4b4b4);
        ctx.replaced++;
      } else {
        for (const k of ['color', 'map', 'emissive', 'emissiveMap', 'emissiveIntensity', 'normalMap', 'normalScale', 'aoMap',
          'aoMapIntensity', 'alphaMap', 'opacity', 'transparent', 'alphaTest', 'side', 'vertexColors']) {
          if (src[k] === undefined || m[k] === undefined) continue;
          m[k] = src[k]?.isTexture ? src[k] : src[k]?.clone ? src[k].clone() : src[k];
        }
        m.metalness = 0;
        m.roughness = src.isMeshPhongMaterial ? Math.min(1, Math.max(0, 1 - Math.sqrt((src.shininess || 0) / 100))) : 1;
      }
    }
    for (const k of Object.keys(m)) {
      const t = m[k];
      if (t?.isTexture && !readable(THREE, t)) { m[k] = null; if (!UNWRITTEN.has(k)) ctx.dropped.add(t); }
    }
    ctx.mats.set(src, m);
    return m;
  }

  function use(ctx, geo, material, copies) {
    const u = ctx.uses.get(geo);
    if (u) u.copies += copies; else ctx.uses.set(geo, {material, copies});
  }

  function meshCopy(src, geo, material, ctx) {
    const mesh = new THREE.Mesh(geoOf(geo, material, ctx), materialOf(material, ctx));
    mesh.name = src.name || '';
    return mesh;
  }

  function copyNode(src, ctx, top = false) {
    if (!src.visible || runtime(src) || src.isBatchedMesh) return null;
    if (src.userData?.rta_foliage) return plantCopy(src, ctx, top);
    const outer = !!src.userData?.road_object && !ctx.inObject;
    let out = null;
    if (src.isMesh) {
      const geo = src.geometry;
      if (!geo?.attributes?.position || !triangles(geo, src.material)) {
        if (!src.children.length) return null;
      } else if (src.isInstancedMesh) {
        out = new THREE.Group();
        const m = new THREE.Matrix4();
        let made = 0;
        for (let i = 0; i < src.count; i++) {
          src.getMatrixAt(i, m);
          if (Math.abs(m.determinant()) < 1e-12) continue;   // a copy scaled to nothing is not shown
          const k = meshCopy(src, geo, src.material, ctx);
          k.name = (src.name || 'Copy') + ' ' + (i + 1);
          m.decompose(k.position, k.quaternion, k.scale);
          out.add(k); made++;
        }
        if (made) { use(ctx, geo, src.material, made); if (!outer && !ctx.inObject) ctx.objects += made; }
      } else {
        out = meshCopy(src, geo, src.material, ctx);
        use(ctx, geo, src.material, 1);
        if (!outer && !ctx.inObject) ctx.objects++;
      }
    }
    if (!out) out = new THREE.Group();
    out.name = src.name || '';
    (top ? src.matrixWorld : src.matrix).decompose(out.position, out.quaternion, out.scale);
    const was = ctx.inObject;
    if (outer) ctx.inObject = true;
    for (const c of src.children) { const k = copyNode(c, ctx); if (k) out.add(k); }
    ctx.inObject = was;
    if (!out.isMesh && !out.children.length) return null;
    if (outer) ctx.objects++;
    return out;
  }

  // a plant field: every copy of its first level of detail, at its place
  function plantCopy(template, ctx, top) {
    const info = template.userData.rta_foliage, parts = templateFrom(template).levels[0];
    const field = template.children.find(c => c.userData?.rta_runtime && c.isGroup);
    if (!parts?.length || (field && !field.visible)) return null;
    const values = decodeInstances(info.instances), n = Math.floor(values.length / STRIDE);
    if (!n) return null;
    const out = new THREE.Group();
    out.name = info.name || template.name || 'Plants';
    (top ? template.matrixWorld : template.matrix).decompose(out.position, out.quaternion, out.scale);
    const up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), m = new THREE.Matrix4();
    const one = parts.length === 1 && parts[0].matrix.equals(new THREE.Matrix4());
    for (let i = 0; i < n; i++) {
      const o = i * STRIDE;
      p.set(values[o], values[o + 1], values[o + 2]); q.setFromAxisAngle(up, values[o + 3]); s.setScalar(values[o + 4] || 1);
      m.compose(p, q, s);
      if (field) m.premultiply(field.matrix);
      const label = `${out.name} ${i + 1}`;
      let copy;
      if (one) copy = meshCopy({name: label}, parts[0].geometry, parts[0].material, ctx);
      else {
        copy = new THREE.Group();
        for (const part of parts) {
          const k = meshCopy({name: label}, part.geometry, part.material, ctx);
          part.matrix.decompose(k.position, k.quaternion, k.scale);
          copy.add(k);
        }
      }
      copy.name = label;
      m.decompose(copy.position, copy.quaternion, copy.scale);
      out.add(copy);
    }
    for (const part of parts) use(ctx, part.geometry, part.material, n);
    ctx.plantKinds++; ctx.plantCopies += n;
    return out;
  }

  function build(what) {
    const ctx = context(), scene = new THREE.Scene();
    for (const src of sources(what)) { const k = copyNode(src, ctx, true); if (k) scene.add(k); }
    scene.updateMatrixWorld(true);
    return {scene, ctx};
  }

  // ---- FBX, OBJ and STL: each mesh on its own at its place (32-bit values, always indexed; a
  // mirrored or sheared copy has its place written into its points, its faces turned back)
  function plainAttr(a, size) {
    const out = new Float32Array(a.count * size);
    for (let i = 0; i < a.count; i++) {
      out[i * size] = a.getX(i);
      if (size > 1) out[i * size + 1] = a.getY(i);
      if (size > 2) out[i * size + 2] = a.getZ(i);
      if (size > 3) out[i * size + 3] = a.itemSize > 3 ? a.getW(i) : 1;
    }
    return new THREE.BufferAttribute(out, size);
  }
  function uvMatrices(material) {
    // the picture placement (offset, repeat, turn) of each material's colour map, when it is not plain
    const list = [].concat(material).map(m => {
      const t = m?.map;
      if (!t) return null;
      if (t.matrixAutoUpdate) t.updateMatrix();
      return t.matrix.equals(new THREE.Matrix3()) ? null : t.matrix.clone();
    });
    return list.some(Boolean) ? list : null;
  }
  function plainGeometry(g, material, cache) {
    const uvm = g.attributes.uv ? uvMatrices(material) : null;
    const key = g.uuid + (uvm ? ':' + uvm.map(x => x ? x.elements.join(',') : '-').join('|') : '');
    let out = cache.get(key);
    if (out) return out;
    out = new THREE.BufferGeometry();
    out.setAttribute('position', plainAttr(g.attributes.position, 3));
    if (g.attributes.normal) out.setAttribute('normal', plainAttr(g.attributes.normal, 3));
    if (g.attributes.uv) out.setAttribute('uv', plainAttr(g.attributes.uv, 2));
    if (g.attributes.color) out.setAttribute('color', plainAttr(g.attributes.color, 4));
    const n = g.attributes.position.count, index = new Uint32Array(g.index ? g.index.count : n);
    if (g.index) for (let i = 0; i < index.length; i++) index[i] = g.index.getX(i);
    else for (let i = 0; i < n; i++) index[i] = i;
    out.setIndex(new THREE.BufferAttribute(index, 1));
    for (const gr of g.groups) out.addGroup(gr.start, gr.count, gr.materialIndex);
    if (uvm) {
      const uv = out.attributes.uv, v = new THREE.Vector2(), done = new Uint8Array(uv.count);
      const ranges = Array.isArray(material) ? g.groups.map(gr => [gr.start, gr.count, uvm[gr.materialIndex]]) : [[0, index.length, uvm[0]]];
      for (const [start, count, mx] of ranges) {
        if (!mx) continue;
        for (let i = start; i < Math.min(index.length, start + count); i++) {
          const k = index[i];
          if (done[k]) continue;
          done[k] = 1;
          v.fromBufferAttribute(uv, k).applyMatrix3(mx);
          uv.setXY(k, v.x, v.y);
        }
      }
    }
    cache.set(key, out);
    return out;
  }
  function plainMaterial(m, cache) {
    if (Array.isArray(m)) return m.map(x => plainMaterial(x, cache));
    if (!m?.map || !uvMatrices(m)) return m;
    let out = cache.get(m);
    if (!out) {
      out = m.clone();
      out.map = m.map.clone();                               // the same picture, its placement now in the UVs
      out.map.offset.set(0, 0); out.map.repeat.set(1, 1); out.map.rotation = 0; out.map.center.set(0, 0);
      out.map.matrixAutoUpdate = true; out.map.updateMatrix();
      cache.set(m, out);
    }
    return out;
  }
  function flatten(scene) {
    const out = new THREE.Scene(), geos = new Map(), mats = new Map(), check = new THREE.Matrix4();
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    scene.traverse(n => {
      if (!n.isMesh) return;
      let label = n.name;
      for (let a = n.parent; !label && a; a = a.parent) label = a.name;
      let geo = plainGeometry(n.geometry, n.material, geos);
      const mesh = new THREE.Mesh(geo, plainMaterial(n.material, mats));
      mesh.name = label || 'Mesh';
      n.matrixWorld.decompose(p, q, s);
      check.compose(p, q, s);
      const exact = check.elements.every((e, i) => Math.abs(e - n.matrixWorld.elements[i]) <= 1e-6 * Math.max(1, Math.abs(e)));
      if (exact && n.matrixWorld.determinant() > 0) { mesh.position.copy(p); mesh.quaternion.copy(q); mesh.scale.copy(s); }
      else {
        geo = geo.clone();
        geo.applyMatrix4(n.matrixWorld);
        if (n.matrixWorld.determinant() < 0) {
          const ix = geo.index.array;
          for (let i = 0; i + 2 < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
        }
        mesh.geometry = geo;
      }
      out.add(mesh);
    });
    out.updateMatrixWorld(true);
    return out;
  }

  // ---- the window
  function mount() {
    if (sheet) return;
    const st = document.createElement('style');
    st.textContent = CSS;
    document.head.append(st);
    sheet = document.createElement('div');
    sheet.className = 'rta-mex';
    sheet.id = 'rtaModelExport';
    sheet.hidden = true;
    sheet.setAttribute('data-no-undo', '');
    sheet.innerHTML = `
      <div class="rta-mex-card" role="dialog" aria-modal="true" aria-labelledby="rtaMexTitle">
        <div class="rta-mex-head"><h2 id="rtaMexTitle">Export</h2><button type="button" class="rta-mex-x" data-x aria-label="Close">×</button></div>
        <div class="rta-mex-body">
          <div class="rta-mex-fmts" role="radiogroup" aria-label="File type">${EXPORT_FORMATS.map(f => `<button type="button" role="radio" data-fmt="${f.id}" aria-checked="false">${f.label}</button>`).join('')}</div>
          <p class="rta-mex-fnote" data-fnote></p>
          <label class="rta-mex-f"><span>Name</span><span class="rta-mex-in"><input data-name spellcheck="false" autocomplete="off" maxlength="120"><i data-ext></i></span></label>
          <div class="rta-mex-f"><span id="rtaMexFolderLbl">Folder</span><div class="rta-mex-row"><span class="rta-mex-in"><input data-folder spellcheck="false" autocomplete="off" aria-labelledby="rtaMexFolderLbl"></span><button type="button" data-browse hidden>Browse…</button></div></div>
          <p class="rta-mex-path" data-path aria-live="polite"></p>
          <dl class="rta-mex-stats">
            <div><dt>Objects</dt><dd data-objects>…</dd></div>
            <div><dt title="Faces as modelled: flat triangles joined back into quads and n-gons">Polygons</dt><dd data-polys>…</dd></div>
            <div><dt>Triangles</dt><dd data-tris>…</dd></div>
          </dl>
          <p class="rta-mex-sub" data-sub></p>
        </div>
        <div class="rta-mex-foot"><p class="rta-mex-status" data-status role="status" aria-live="polite"></p><button type="button" data-cancel>Cancel</button><button type="button" data-reveal hidden>Show in folder</button><button type="button" class="primary" data-go disabled>Export</button></div>
      </div>`;
    document.body.append(sheet);
    const q = s => sheet.querySelector(s);
    els = {title: q('#rtaMexTitle'), fnote: q('[data-fnote]'), name: q('[data-name]'), ext: q('[data-ext]'), folder: q('[data-folder]'),
           browse: q('[data-browse]'), path: q('[data-path]'), objects: q('[data-objects]'), polys: q('[data-polys]'), tris: q('[data-tris]'),
           sub: q('[data-sub]'), status: q('[data-status]'), cancel: q('[data-cancel]'), reveal: q('[data-reveal]'), go: q('[data-go]'), fmts: [...sheet.querySelectorAll('[data-fmt]')]};
    els.fmts.forEach((b, i) => {
      b.onclick = () => setFormat(b.dataset.fmt);
      b.onkeydown = e => {
        const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
        if (!d) return;
        e.preventDefault();
        const n = els.fmts[(i + d + els.fmts.length) % els.fmts.length];
        setFormat(n.dataset.fmt); n.focus();
      };
    });
    els.name.oninput = els.folder.oninput = () => { state.done = null; recheck(); };
    els.name.onkeydown = els.folder.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); go(); } };
    els.browse.onclick = browse;
    els.reveal.onclick = reveal;
    els.cancel.onclick = () => close();
    q('[data-x]').onclick = () => close();
    els.go.onclick = () => (state?.done ? close() : go());
    // keys pressed in the window stay in it (no 3D tab shortcut runs); Esc closes it, Tab stays inside
    addEventListener('keydown', e => {
      if (e.key === 'Escape' && state && !sheet.hidden) { e.preventDefault(); e.stopPropagation(); close(); }
    }, true);
    sheet.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key !== 'Tab') return;
      const list = [...sheet.querySelectorAll('button, input')].filter(x => !x.disabled && !x.hidden && x.offsetParent !== null);
      if (!list.length) return;
      const first = list[0], last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
  }

  function status(text, kind = '') { els.status.textContent = text; els.status.className = 'rta-mex-status' + (kind ? ' ' + kind : ''); }

  function setFormat(id) {
    const f = fmtOf(id);
    state.fmt = f.id; state.done = null;
    els.fmts.forEach(b => b.setAttribute('aria-checked', String(b.dataset.fmt === f.id)));
    els.fmts.forEach(b => { b.tabIndex = b.dataset.fmt === f.id ? 0 : -1; });
    els.fnote.textContent = f.note;
    els.ext.textContent = f.ext;
    els.title.textContent = `${state.what === 'scene' ? 'Export scene' : 'Export selected'} as ${f.label}`;
    recheck();
  }

  function showStats() {
    const {ctx} = state, tris = [...ctx.uses].reduce((t, [g, u]) => t + triangles(g, u.material) * u.copies, 0);
    els.objects.textContent = num(ctx.objects + ctx.plantCopies);
    els.tris.textContent = num(tris);
    const notes = [];
    if (ctx.plantCopies) notes.push(`Objects include ${num(ctx.plantCopies)} plant ${ctx.plantCopies === 1 ? 'copy' : 'copies'} (${ctx.plantKinds} ${ctx.plantKinds === 1 ? 'kind' : 'kinds'}), each at its full detail.`);
    if (ctx.dropped.size) notes.push(`${ctx.dropped.size} ${ctx.dropped.size === 1 ? 'picture' : 'pictures'} made by the view (not from a file) cannot go in the file.`);
    if (ctx.replaced) notes.push(`${ctx.replaced} special ${ctx.replaced === 1 ? 'material is' : 'materials are'} written as a plain colour.`);
    els.sub.textContent = notes.join(' ');
    const mine = token;
    els.polys.textContent = 'Counting…';
    (async () => {
      let polys = 0;
      for (const [g, u] of ctx.uses) {
        const key = Array.isArray(u.material) ? u.material.map(m => m ? 1 : 0).join('') : '1';
        const c = polyCache.get(g);
        let n;
        if (c && c.index === g.index && c.iv === (g.index?.version ?? -1) && c.pv === g.attributes.position.version && c.key === key) n = c.n;
        else {
          n = await countPolygons(g, u.material, () => mine === token);
          if (n === null) return;
          polyCache.set(g, {index: g.index, iv: g.index?.version ?? -1, pv: g.attributes.position.version, key, n});
        }
        polys += n * u.copies;
      }
      if (mine === token) els.polys.textContent = num(polys);
    })().catch(() => { if (mine === token) els.polys.textContent = '—'; });
  }

  let checkTimer = 0, checkSeq = 0;
  function recheck() {
    clearTimeout(checkTimer);
    state.ok = false;
    syncButtons();
    checkTimer = setTimeout(check, 200);
  }
  async function check() {
    const seq = ++checkSeq, body = {format: state.fmt, name: els.name.value, folder: els.folder.value};
    try {
      const r = await fetch('/api/model-export/check', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
      const d = await r.json();
      if (seq !== checkSeq || !state) return;
      if (!r.ok || !d.ok) { pathNote(d.error || d.detail || 'This name or folder cannot be used.', 'bad'); state.ok = false; }
      else {
        state.ok = true;
        state.target = d;
        const pics = state.fmt === 'fbx' || state.fmt === 'obj' ? ` · pictures in <b>${esc(d.name)}_textures</b>` : '';
        let html = `Saves as <b>${esc(d.path)}</b>${pics}`;
        let kind = '';
        if (d.replaces?.length) { html += `<br>Replaces ${d.replaces.map(p => esc(p.split(/[\\/]/).pop())).join(', ')}, already in this folder.`; kind = 'warn'; }
        else if (!d.folder_exists) html += '<br>The folder will be made.';
        pathNote(html, kind, true);
      }
    } catch {
      if (seq === checkSeq && state) { state.ok = false; pathNote('The program does not answer: is it still running?', 'bad'); }
    }
    syncButtons();
  }
  function pathNote(text, kind, html = false) {
    els.path.className = 'rta-mex-path' + (kind ? ' ' + kind : '');
    if (html) els.path.innerHTML = text; else els.path.textContent = text;
  }
  function syncButtons() {
    if (!state) return;
    const busy = !!state.busy;
    els.go.disabled = busy || (!state.done && (!state.ok || !state.ctx.uses.size));
    els.go.textContent = state.done ? 'Close' : 'Export';
    els.cancel.hidden = !!state.done;
    els.reveal.hidden = !(state.done && settings?.browse);
    els.cancel.disabled = busy;
    els.browse.disabled = busy;
    els.name.disabled = els.folder.disabled = busy;
    els.fmts.forEach(b => { b.disabled = busy; });
  }

  async function browse() {
    if (!state || state.busy) return;
    state.busy = 'browse'; syncButtons();
    status('Choose the folder and name in the Save As window…');
    try {
      const r = await fetch('/api/model-export/browse', {method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({format: state.fmt, folder: els.folder.value, name: els.name.value})});
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.detail || 'The Save As window could not be shown.');
      if (!d.cancelled) { els.folder.value = d.folder; els.name.value = d.name; state.done = null; }
      status('');
    } catch (e) { status(e.message, 'bad'); }
    if (state) { state.busy = null; syncButtons(); recheck(); els.name.focus(); }
  }

  async function reveal() {
    if (!state?.done) return;
    try {
      const r = await fetch('/api/model-export/reveal', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({path: state.done.path})});
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.detail || 'The folder could not be opened.');
    } catch (e) { status(e.message, 'bad'); }
  }

  async function go() {
    if (!state || state.busy || state.done || !state.ok) return;
    const fmt = state.fmt, name = els.name.value, folder = els.folder.value;
    state.busy = 'export'; syncButtons();
    const yieldUI = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
    try {
      status('Building the model…');
      await yieldUI();
      const {scene, ctx} = build(state.what);
      if (!ctx.uses.size) throw new Error('Nothing visible to export.');
      let blob;
      if (fmt === 'stl') {
        blob = new Blob([new STLExporter().parse(flatten(scene), {binary: true})], {type: 'model/stl'});
      } else {
        status(fmt === 'glb' ? 'Packing the GLB…' : 'Packing the model…');
        await yieldUI();
        const data = await new GLTFExporter().parseAsync(fmt === 'glb' ? scene : flatten(scene), {binary: true, trs: true, onlyVisible: true});
        blob = new Blob([data], {type: 'model/gltf-binary'});
      }
      status(fmt === 'fbx' || fmt === 'obj' ? `Writing the ${fmt.toUpperCase()} (${mb(blob.size)} model)…` : `Saving ${mb(blob.size)}…`);
      const url = `/api/model-export?format=${fmt}&name=${encodeURIComponent(name)}&folder=${encodeURIComponent(folder)}`;
      const r = await fetch(url, {method: 'POST', headers: {'Content-Type': 'application/octet-stream'}, body: blob});
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.detail || `The file could not be saved (${r.status}).`);
      if (!state) return;
      state.done = d;
      const pics = d.pictures ? ` and ${d.pictures} ${d.pictures === 1 ? 'picture' : 'pictures'}` : '';
      status(`Saved ${d.name} (${mb(d.bytes)})${pics} in ${d.folder}`, 'ok');
      opt.note?.(`Exported ${d.path}`);
    } catch (e) {
      console.error('Model export:', e);
      if (state) status(e?.message || 'The export failed.', 'bad');
    }
    if (state) { state.busy = null; syncButtons(); if (state.done) els.go.focus(); else recheck(); }
  }

  async function open(what, fmt) {
    const why = opt.refuse?.();
    if (why) { opt.note?.(why, true); return false; }
    mount();
    if (state) close();
    opt.busy?.(true);                                         // the view rests: meshlets give back the whole meshes
    const mine = ++token;
    opener = document.activeElement;
    const {ctx} = build(what);
    const api = opt.api(), docName = fileName(opt.sceneName?.() || '') || 'scene';
    let name = docName;
    if (what === 'selected') {
      const raw = api?.selectedIds?.length ? api.selectedIds : api?.selected ? [api.selected] : [];
      const layer = raw.length === 1 ? (api?.layers || []).find(l => l.id === raw[0]) : null, src = sources(what);
      const plant = raw.length === 1 && src.length === 1 ? src[0].userData?.rta_foliage?.name : '';
      name = fileName(layer?.name || plant || '') || (raw.length === 1 ? docName : `${docName} selection`);
    }
    state = {what, fmt: fmtOf(fmt).id, ctx, ok: false, busy: null, done: null};
    els.name.value = name;
    status(ctx.uses.size ? '' : what === 'selected' ? 'The selected objects are hidden or have no faces.' : 'Nothing visible to export.', ctx.uses.size ? '' : 'bad');
    sheet.hidden = false;
    setFormat(state.fmt);
    showStats();
    els.name.focus(); els.name.select();
    try {
      if (!settings) { const r = await fetch('/api/model-export/settings'); settings = await r.json(); }
    } catch { settings = null; }
    if (mine !== token || !state) return true;
    if (!els.folder.value) els.folder.value = settings?.folder || '';
    els.browse.hidden = !settings?.browse;
    recheck();
    return true;
  }

  function close() {
    if (!state || state.busy === 'export' || state.busy === 'browse') return;
    if (state.done?.folder && settings) settings.folder = state.done.folder;
    token++; clearTimeout(checkTimer); checkSeq++;
    state = null;
    sheet.hidden = true;
    opt.busy?.(false);
    const to = opener?.isConnected ? opener : null;
    opener = null;
    try { to?.focus({preventScroll: true}); } catch { /* gone */ }
  }

  function menuItems({hasSelection = false, count = 0} = {}) {
    const list = what => EXPORT_FORMATS.map(f => ({label: f.label, meta: f.ext, action: () => open(what, f.id)}));
    return [
      {icon: '⤓', label: 'Export scene', disabled: !(opt.roots() || []).some(Boolean), submenu: list('scene')},
      {icon: '⤓', label: 'Export selected', meta: count > 1 ? String(count) : '', disabled: !hasSelection, submenu: list('selected')},
    ];
  }

  return {menuItems, open, close, get isOpen() { return !!state; }};
}
