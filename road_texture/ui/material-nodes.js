// A Blender/Unreal-style node view of a library material: one Image Texture node per map,
// wired through converters into a Principled BSDF and the Material Output. This first
// version shows how the material is built; nodes can be moved, the view panned and zoomed.

const SOCKET = {color: '#c7c729', float: '#a1a1a1', vector: '#6363c7', shader: '#63c763'};
const HEADER = {texture: '#7a4a1f', converter: '#245f7a', vector: '#4a3f8a', shader: '#2d6b3a', output: '#7a2d2d'};

// The graph for a material record from /api/object-materials.
export function materialGraph(meta) {
  const has = c => (meta.channels || []).includes(c), input = c => (meta.input_channels || []).includes(c);
  const map = c => `/api/object-materials/${meta.id}/${c}`;
  const udim = meta.kind === 'udim' ? `UDIM atlas · ${(meta.tiles || []).length} tile${(meta.tiles || []).length === 1 ? '' : 's'}` : 'Single image';
  const nodes = [], links = [];
  const image = (id, title, channel, notes, outputs = [['Color', 'color']]) =>
    nodes.push({id, kind: 'texture', title: 'Image Texture', subtitle: title, image: map(channel), notes: [udim, ...notes], outputs, inputs: []});
  image('base', 'Base colour', 'base_color', ['sRGB colour', ...(meta.has_alpha ? ['Alpha: opacity'] : [])], [['Color', 'color'], ['Alpha', 'float']]);
  image('mr', 'Roughness · metallic (packed)', 'metallic_roughness',
        ['Non-colour data', input('glossiness') ? 'Green: roughness, inverted from glossiness' : 'Green: roughness', meta.metallic ? 'Blue: metallic' : 'Blue: metallic 0']);
  nodes.push({id: 'sep', kind: 'converter', title: 'Separate Color', inputs: [['Color', 'color']], outputs: [['Red', 'float'], ['Green', 'float'], ['Blue', 'float']]});
  links.push(['mr', 'Color', 'sep', 'Color']);
  if (has('normal')) {
    image('normal', 'Normal', 'normal', ['Non-colour data', 'OpenGL (+Y), DirectX converted on import']);
    nodes.push({id: 'nmap', kind: 'vector', title: 'Normal Map', notes: ['Tangent space'], inputs: [['Color', 'color']], outputs: [['Normal', 'vector']]});
    links.push(['normal', 'Color', 'nmap', 'Color']);
  }
  if (has('height')) {
    image('height', 'Height', 'height', ['Non-colour data']);
    nodes.push({id: 'bump', kind: 'vector', title: 'Bump', notes: ['Surface detail, no displacement'], inputs: [['Height', 'float'], ['Normal', 'vector']], outputs: [['Normal', 'vector']]});
    links.push(['height', 'Color', 'bump', 'Height']);
    if (has('normal')) links.push(['nmap', 'Normal', 'bump', 'Normal']);
  }
  if (has('specular')) image('spec', 'Specular colour', 'specular', ['sRGB colour']);
  if (has('ambient_occlusion')) image('ao', 'Ambient occlusion', 'ambient_occlusion', ['Non-colour data']);
  nodes.push({id: 'bsdf', kind: 'shader', title: 'Principled BSDF', subtitle: meta.name,
    inputs: [['Base Color', 'color'], ['Metallic', 'float', meta.metallic ? null : '0.000'], ['Roughness', 'float'], ['Specular Tint', 'color', has('specular') ? null : 'white'],
             ['Alpha', 'float', meta.has_alpha ? null : '1.000'], ['Normal', 'vector'], ['Ambient Occlusion', 'float', has('ambient_occlusion') ? null : '1.000']],
    outputs: [['BSDF', 'shader']]});
  nodes.push({id: 'out', kind: 'output', title: 'Material Output', inputs: [['Surface', 'shader']], outputs: []});
  links.push(['base', 'Color', 'bsdf', 'Base Color'], ['sep', 'Green', 'bsdf', 'Roughness'], ['bsdf', 'BSDF', 'out', 'Surface']);
  if (meta.has_alpha) links.push(['base', 'Alpha', 'bsdf', 'Alpha']);
  if (meta.metallic) links.push(['sep', 'Blue', 'bsdf', 'Metallic']);
  if (has('height')) links.push(['bump', 'Normal', 'bsdf', 'Normal']);
  else if (has('normal')) links.push(['nmap', 'Normal', 'bsdf', 'Normal']);
  if (has('specular')) links.push(['spec', 'Color', 'bsdf', 'Specular Tint']);
  if (has('ambient_occlusion')) links.push(['ao', 'Color', 'bsdf', 'Ambient Occlusion']);
  // Columns: images, converters, vector nodes, shader, output.
  const column = {texture: 0, converter: 1, vector: 1, shader: 2, output: 3}, rows = [0, 0, 0, 0];
  for (const n of nodes) {
    const c = n.id === 'bump' && has('normal') ? 1.6 : column[n.kind];
    const slot = Math.floor(c), y = rows[slot];
    n.x = 40 + c * 300; n.y = 40 + y;
    rows[slot] += n.kind === 'texture' ? 300 + 16 * Math.max(0, (n.notes?.length || 0) - 2) : 40 + 30 * (n.inputs.length + n.outputs.length) + (n.notes?.length || 0) * 18 + 40;
  }
  return {nodes, links};
}

export function openMaterialNodes(meta) {
  const graph = materialGraph(meta);
  const dialog = document.createElement('dialog');
  dialog.className = 'material-nodes';
  dialog.setAttribute('aria-label', 'Material nodes · ' + meta.name);
  dialog.innerHTML = `<style>
   .material-nodes{width:min(1400px,96vw);height:min(860px,92vh);padding:0;border:1px solid #4b5d6b;border-radius:12px;background:#1d1d1d;color:#e6e6e6;font:12px system-ui;overflow:hidden}
   .material-nodes header{display:flex;align-items:center;gap:12px;padding:8px 12px;background:#2b2b2b;border-bottom:1px solid #111}
   .material-nodes header h2{font-size:14px;margin:0;flex:1}.material-nodes header button{background:#3d3d3d;color:#eee;border:1px solid #555;border-radius:5px;padding:5px 10px;cursor:pointer}
   .mn-stage{position:absolute;inset:41px 0 0 0;overflow:hidden;cursor:grab;background-color:#1d1d1d;background-image:linear-gradient(#262626 1px,transparent 1px),linear-gradient(90deg,#262626 1px,transparent 1px);background-size:24px 24px}
   .mn-world{position:absolute;left:0;top:0;transform-origin:0 0}.mn-wires{position:absolute;left:0;top:0;overflow:visible;pointer-events:none}
   .mn-node{position:absolute;width:220px;background:#303030;border:1px solid #111;border-radius:7px;box-shadow:0 6px 18px #0008}
   .mn-node.selected{outline:2px solid #e8a33d}.mn-head{padding:5px 9px;border-radius:6px 6px 0 0;font-weight:600;cursor:move;user-select:none}
   .mn-head small{display:block;font-weight:400;opacity:.8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
   .mn-row{position:relative;height:24px;line-height:24px;padding:0 14px}.mn-row.out{text-align:right}.mn-row em{float:right;font-style:normal;color:#9a9a9a}
   .mn-dot{position:absolute;top:7px;width:10px;height:10px;border-radius:50%;border:1px solid #111}.mn-row.in .mn-dot{left:-6px}.mn-row.out .mn-dot{right:-6px}
   .mn-node img{display:block;width:198px;height:120px;object-fit:cover;margin:6px auto;border-radius:4px;background:#222}
   .mn-note{padding:0 10px 2px;color:#a8a8a8;font-size:11px}.mn-hint{position:absolute;right:12px;bottom:10px;color:#9a9a9a;pointer-events:none}
  </style>
  <header><h2>Material nodes · ${escapeHTML(meta.name)}</h2><span style="color:#aaa">${escapeHTML(meta.kind === 'udim' ? 'UDIM material' : 'Standard material')}</span>
   <button data-fit>Frame all</button><button data-close aria-label="Close node view">Close</button></header>
  <div class="mn-stage"><div class="mn-world"><svg class="mn-wires" width="1" height="1"></svg></div>
   <div class="mn-hint">Viewing the material's build · drag nodes by their title · drag the background to pan · wheel to zoom · F frames all</div></div>`;
  document.body.append(dialog);
  const stage = dialog.querySelector('.mn-stage'), world = dialog.querySelector('.mn-world'), wires = dialog.querySelector('.mn-wires');
  const view = {x: 0, y: 0, k: 1}, elements = new Map();
  const apply = () => { world.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.k})`; };
  for (const n of graph.nodes) {
    const el = document.createElement('div');
    el.className = 'mn-node'; el.dataset.node = n.id;
    const head = document.createElement('div'); head.className = 'mn-head'; head.style.background = HEADER[n.kind];
    head.textContent = n.title;
    if (n.subtitle) { const s = document.createElement('small'); s.textContent = n.subtitle; head.append(s); }
    el.append(head);
    for (const [name, type] of n.outputs) el.append(row('out', name, type));
    if (n.image) { const img = document.createElement('img'); img.src = n.image; img.alt = n.subtitle + ' map'; img.loading = 'lazy'; el.append(img); }
    for (const [name, type, value] of n.inputs) el.append(row('in', name, type, value));
    for (const note of n.notes || []) { const p = document.createElement('div'); p.className = 'mn-note'; p.textContent = note; el.append(p); }
    el.style.left = n.x + 'px'; el.style.top = n.y + 'px';
    world.append(el); elements.set(n.id, el);
    // Drag a node by its title.
    head.addEventListener('pointerdown', e => {
      e.stopPropagation(); head.setPointerCapture(e.pointerId);
      for (const other of elements.values()) other.classList.toggle('selected', other === el);
      const start = {x: e.clientX, y: e.clientY, left: n.x, top: n.y};
      const move = ev => { n.x = start.left + (ev.clientX - start.x) / view.k; n.y = start.top + (ev.clientY - start.y) / view.k; el.style.left = n.x + 'px'; el.style.top = n.y + 'px'; draw(); };
      const up = () => { head.removeEventListener('pointermove', move); head.removeEventListener('pointerup', up); };
      head.addEventListener('pointermove', move); head.addEventListener('pointerup', up);
    });
  }
  function row(side, name, type, value) {
    const r = document.createElement('div'); r.className = 'mn-row ' + side; r.dataset.socket = side + ':' + name;
    const dot = document.createElement('span'); dot.className = 'mn-dot'; dot.style.background = SOCKET[type];
    r.append(dot, document.createTextNode(name));
    if (value) { const v = document.createElement('em'); v.textContent = value; r.append(v); }
    return r;
  }
  // A socket's position in world coordinates.
  function socket(node, side, name) {
    const el = elements.get(node)?.querySelector(`[data-socket="${side}:${CSS.escape(name)}"] .mn-dot`);
    if (!el) return null;
    const box = el.getBoundingClientRect(), base = world.getBoundingClientRect();
    return {x: (box.left + box.width / 2 - base.left) / view.k, y: (box.top + box.height / 2 - base.top) / view.k, colour: el.style.background};
  }
  function draw() {
    wires.replaceChildren();
    for (const [from, out, to, input] of graph.links) {
      const a = socket(from, 'out', out), b = socket(to, 'in', input);
      if (!a || !b) continue;
      const bend = Math.max(60, Math.abs(b.x - a.x) / 2), path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', `M${a.x},${a.y} C${a.x + bend},${a.y} ${b.x - bend},${b.y} ${b.x},${b.y}`);
      path.setAttribute('fill', 'none'); path.setAttribute('stroke', a.colour || '#aaa'); path.setAttribute('stroke-width', '2.5'); path.setAttribute('stroke-opacity', '.9');
      wires.append(path);
    }
  }
  function fit() {
    const r = stage.getBoundingClientRect(), xs = graph.nodes.map(n => n.x), ys = graph.nodes.map(n => n.y);
    const w = Math.max(...xs) + 260 - Math.min(...xs), h = Math.max(...ys) + 360 - Math.min(...ys);
    view.k = Math.min(1.2, Math.max(.3, Math.min(r.width / w, r.height / h) * .95));
    view.x = (r.width - w * view.k) / 2 - Math.min(...xs) * view.k; view.y = 20 - Math.min(...ys) * view.k;
    apply(); draw();
  }
  // Pan with the background, zoom around the cursor.
  stage.addEventListener('pointerdown', e => {
    if (e.target.closest('.mn-node')) return;
    stage.setPointerCapture(e.pointerId); stage.style.cursor = 'grabbing';
    const start = {x: e.clientX, y: e.clientY, vx: view.x, vy: view.y};
    const move = ev => { view.x = start.vx + ev.clientX - start.x; view.y = start.vy + ev.clientY - start.y; apply(); };
    const up = () => { stage.style.cursor = ''; stage.removeEventListener('pointermove', move); stage.removeEventListener('pointerup', up); };
    stage.addEventListener('pointermove', move); stage.addEventListener('pointerup', up);
  });
  stage.addEventListener('wheel', e => {
    e.preventDefault();
    const r = stage.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top, k = Math.min(2.5, Math.max(.2, view.k * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
    view.x = mx - (mx - view.x) * k / view.k; view.y = my - (my - view.y) * k / view.k; view.k = k; apply();
  }, {passive: false});
  const close = () => { dialog.close(); dialog.remove(); };
  dialog.querySelector('[data-close]').onclick = close;
  dialog.querySelector('[data-fit]').onclick = fit;
  dialog.addEventListener('keydown', e => { if (e.key === 'f' || e.key === 'F') fit(); });
  dialog.addEventListener('close', () => dialog.remove());
  dialog.showModal();
  requestAnimationFrame(fit);
  for (const img of dialog.querySelectorAll('img')) img.addEventListener('load', draw);
  return {dialog, graph, close};
}

function escapeHTML(text) {
  return String(text).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
}
