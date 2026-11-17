// A Blender/Unreal-style node editor for a library material: one Image Texture node per map,
// wired through Normal Map / Bump into a Principled BSDF and the Material Output.
// Edits: delete a node (its map), click an image to replace it, delete a wire to disconnect
// a map (the node stays and can be wired again by dragging its output onto the shader).
// Save writes the edits to the library material, so every object using it changes.

const SOCKET = {color: '#c7c729', float: '#a1a1a1', vector: '#6363c7', shader: '#63c763'};
const HEADER = {texture: '#7a4a1f', vector: '#4a3f8a', shader: '#2d6b3a', output: '#7a2d2d'};
export const MAPS = ['base_color', 'roughness', 'metallic', 'normal', 'height', 'specular', 'ambient_occlusion'];
const TITLES = {alpha: 'Alpha (transparency)', base_color: 'Base colour', roughness: 'Roughness', metallic: 'Metallic', normal: 'Normal', height: 'Height', specular: 'Specular colour', ambient_occlusion: 'Ambient occlusion'};
const NOTES = {base_color: 'sRGB colour', roughness: 'Non-colour data', metallic: 'Non-colour data', normal: 'Non-colour data · OpenGL (+Y)', height: 'Non-colour data', specular: 'sRGB colour', ambient_occlusion: 'Non-colour data'};
// Where each map's own output goes when it is connected.
const TARGET = {base_color: ['bsdf', 'Base Color'], roughness: ['bsdf', 'Roughness'], metallic: ['bsdf', 'Metallic'], normal: ['nmap', 'Color'], height: ['bump', 'Height'], specular: ['bsdf', 'Specular Tint'], ambient_occlusion: ['bsdf', 'Ambient Occlusion']};

// The maps a material has (older materials list only their render maps).
export function materialSources(meta) {
  if (Array.isArray(meta.sources)) return MAPS.filter(c => meta.sources.includes(c));
  const channels = meta.channels || [];
  return MAPS.filter(c => c === 'base_color' || c === 'roughness' || (c === 'metallic' && meta.metallic) || channels.includes(c));
}

// state: {sources, unlinked, images: {channel: url}} — defaults to the saved material.
export function materialGraph(meta, state = null) {
  const sources = state?.sources || materialSources(meta), unlinked = state?.unlinked || meta.unlinked || [];
  const has = c => sources.includes(c), on = c => has(c) && !unlinked.includes(c);
  // The Alpha wire is its own connection: off, the material is opaque and Base Color stays.
  const alpha = on('base_color') && (meta.source_alpha ?? meta.has_alpha) && !unlinked.includes('alpha');
  const udim = meta.kind === 'udim' ? `UDIM atlas · ${(meta.tiles || []).length} tile${(meta.tiles || []).length === 1 ? '' : 's'}` : 'Single image';
  const url = c => state?.images?.[c] || `/api/object-materials/${meta.id}/source/${c}${meta.revision ? '?v=' + meta.revision : ''}`;
  const nodes = [], links = [];
  for (const c of sources) {
    const outputs = c === 'base_color' ? [['Color', 'color'], ['Alpha', 'float']] : [['Color', c === 'specular' ? 'color' : c === 'normal' ? 'color' : 'float']];
    nodes.push({id: c, channel: c, kind: 'texture', title: 'Image Texture', subtitle: TITLES[c], image: url(c), linked: on(c),
      notes: [udim, NOTES[c], ...(on(c) ? [] : ['Not connected'])], outputs, inputs: []});
  }
  if (on('normal')) nodes.push({id: 'nmap', kind: 'vector', channel: 'normal', title: 'Normal Map', notes: ['Tangent space'], inputs: [['Color', 'color']], outputs: [['Normal', 'vector']]});
  if (on('height')) nodes.push({id: 'bump', kind: 'vector', channel: 'height', title: 'Bump', notes: ['Surface detail, no displacement'], inputs: [['Height', 'float'], ['Normal', 'vector']], outputs: [['Normal', 'vector']]});
  nodes.push({id: 'bsdf', kind: 'shader', title: 'Principled BSDF', subtitle: meta.name,
    inputs: [['Base Color', 'color', on('base_color') ? null : 'white'], ['Metallic', 'float', on('metallic') ? null : '0.000'], ['Roughness', 'float', on('roughness') ? null : '0.500'],
             ['Specular Tint', 'color', on('specular') ? null : 'white'], ['Alpha', 'float', alpha ? null : '1.000'], ['Normal', 'vector'],
             ['Ambient Occlusion', 'float', on('ambient_occlusion') ? null : '1.000']],
    outputs: [['BSDF', 'shader']]});
  nodes.push({id: 'out', kind: 'output', title: 'Material Output', inputs: [['Surface', 'shader']], outputs: []});
  // [from, output, to, input, channel]: deleting a wire disconnects that channel.
  for (const c of sources) if (on(c)) links.push([c, 'Color', ...TARGET[c], c]);
  if (alpha) links.push(['base_color', 'Alpha', 'bsdf', 'Alpha', 'alpha']);
  if (on('normal')) links.push(on('height') ? ['nmap', 'Normal', 'bump', 'Normal', 'normal'] : ['nmap', 'Normal', 'bsdf', 'Normal', 'normal']);
  if (on('height')) links.push(['bump', 'Normal', 'bsdf', 'Normal', 'height']);
  links.push(['bsdf', 'BSDF', 'out', 'Surface', null]);
  // Columns: images, converters, shader, output.
  let y = 40;
  for (const n of nodes) {
    if (n.kind === 'texture') { n.x = 40; n.y = y; y += 330; }
    else if (n.id === 'nmap') { n.x = 340; n.y = 40 + 330 * sources.indexOf('normal'); }
    else if (n.id === 'bump') { n.x = on('normal') ? 520 : 340; n.y = 40 + 330 * sources.indexOf('height'); }
    else if (n.id === 'bsdf') { n.x = 760; n.y = 40; }
    else { n.x = 1060; n.y = 40; }
  }
  return {nodes, links};
}

// Replays the unsaved edits over the saved material (also what Undo uses).
export function editState(meta, ops) {
  const state = {sources: materialSources(meta), unlinked: [...(meta.unlinked || [])], images: {}};
  for (const op of ops) {
    const c = op.channel;
    if (op.op === 'replace') { if (!state.sources.includes(c)) state.sources = MAPS.filter(m => m === c || state.sources.includes(m)); state.unlinked = state.unlinked.filter(u => u !== c); state.images[c] = op.preview; }
    else if (op.op === 'remove') { state.sources = state.sources.filter(m => m !== c); state.unlinked = state.unlinked.filter(u => u !== c); delete state.images[c]; }
    else if (op.op === 'unlink') { if ((state.sources.includes(c) || c === 'alpha') && !state.unlinked.includes(c)) state.unlinked.push(c); }
    else if (op.op === 'link') state.unlinked = state.unlinked.filter(u => u !== c);
  }
  return state;
}

// What deleting a node or a wire does: an edit, or a reason it cannot be deleted.
export function deletion(target) {
  if (target.wire) return target.wire[4] ? {op: 'unlink', channel: target.wire[4]} : {error: 'The shader always connects to the Material Output.'};
  const node = target.node;
  if (node.kind === 'texture') return {op: 'remove', channel: node.channel};
  if (node.id === 'nmap' || node.id === 'bump') return {op: 'unlink', channel: node.channel};
  return {error: 'A material needs its Principled BSDF and Material Output.'};
}

export function openMaterialNodes(meta, {onSaved = () => {}, fetcher = fetch} = {}) {
  let saved = meta, ops = [], files = [], selection = null, busy = false;
  const positions = new Map();
  const dialog = document.createElement('dialog');
  dialog.className = 'material-nodes';
  dialog.setAttribute('aria-label', 'Material nodes · ' + meta.name);
  dialog.innerHTML = `<style>
   .material-nodes{width:min(1400px,96vw);height:min(860px,92vh);padding:0;border:1px solid #4b5d6b;border-radius:12px;background:#1d1d1d;color:#e6e6e6;font:12px system-ui;overflow:hidden}
   .material-nodes header{display:flex;align-items:center;gap:8px;padding:8px 12px;background:#2b2b2b;border-bottom:1px solid #111;flex-wrap:wrap}
   .material-nodes header h2{font-size:14px;margin:0;flex:1;min-width:160px}.material-nodes header button,.material-nodes header select{background:#3d3d3d;color:#eee;border:1px solid #555;border-radius:5px;padding:5px 10px;cursor:pointer}
   .material-nodes header button.primary{background:#2f6fb3;border-color:#4a8bd0}.material-nodes header button:disabled{opacity:.45;cursor:default}
   .mn-stage{position:absolute;inset:44px 0 26px 0;overflow:hidden;cursor:grab;background-color:#1d1d1d;background-image:linear-gradient(#262626 1px,transparent 1px),linear-gradient(90deg,#262626 1px,transparent 1px);background-size:24px 24px}
   .mn-world{position:absolute;left:0;top:0;transform-origin:0 0}.mn-wires{position:absolute;left:0;top:0;overflow:visible}
   .mn-wires path{pointer-events:stroke;cursor:pointer}.mn-wires path.hit{stroke:transparent;stroke-width:14}
   .mn-node{position:absolute;width:220px;background:#303030;border:1px solid #111;border-radius:7px;box-shadow:0 6px 18px #0008}
   .mn-node.selected{outline:2px solid #e8a33d}.mn-node.unlinked{opacity:.8;border-style:dashed}.mn-head{padding:5px 9px;border-radius:6px 6px 0 0;font-weight:600;cursor:move;user-select:none}
   .mn-head small{display:block;font-weight:400;opacity:.8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
   .mn-row{position:relative;height:24px;line-height:24px;padding:0 14px}.mn-row.out{text-align:right}.mn-row em{float:right;font-style:normal;color:#9a9a9a}
   .mn-dot{position:absolute;top:7px;width:10px;height:10px;border-radius:50%;border:1px solid #111}.mn-row.in .mn-dot{left:-6px}.mn-row.out .mn-dot{right:-6px;cursor:crosshair}
   .mn-node img{display:block;width:198px;height:120px;object-fit:cover;margin:6px auto;border-radius:4px;background:#222;cursor:pointer}
   .mn-node img:hover{outline:2px solid #6aa7e8}
   .mn-note{padding:0 10px 2px;color:#a8a8a8;font-size:11px}.mn-foot{position:absolute;left:0;right:0;bottom:0;height:26px;line-height:26px;padding:0 12px;background:#262626;border-top:1px solid #111;color:#bbb;display:flex;gap:12px}
   .mn-foot span:first-child{flex:1}
  </style>
  <header><h2>Material nodes · <span data-name></span></h2>
   <select data-add aria-label="Add a map"><option value="">Add map…</option></select>
   <button data-delete disabled title="Delete the selected node or wire (Delete key)">Delete</button>
   <button data-undo disabled title="Undo (Ctrl+Z)">Undo</button>
   <button data-save class="primary" disabled title="Save to the library material: every object using it changes">Save</button>
   <button data-fit>Frame all</button><button data-close aria-label="Close node view">Close</button></header>
  <div class="mn-stage" tabindex="-1" autofocus><div class="mn-world"><svg class="mn-wires" width="1" height="1"></svg></div></div>
  <div class="mn-foot"><span data-status role="status"></span><span>Click an image to replace it · Delete removes the selected node or wire · drag an output onto the shader to connect · F frames all</span></div>
  <input type="file" data-file accept=".png,.jpg,.jpeg,.tif,.tiff,.bmp,.webp" hidden>`;
  document.body.append(dialog);
  const $ = s => dialog.querySelector(s), stage = $('.mn-stage'), world = $('.mn-world'), wires = $('.mn-wires');
  const view = {x: 0, y: 0, k: 1}, elements = new Map();
  let graph = null;
  const status = text => { $('[data-status]').textContent = text; };
  const apply = () => { world.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.k})`; };
  $('[data-name]').textContent = meta.name;

  function render() {
    const state = editState(saved, ops);
    graph = materialGraph(saved, state);
    for (const n of graph.nodes) { const p = positions.get(n.id); if (p) Object.assign(n, p); else positions.set(n.id, {x: n.x, y: n.y}); }
    for (const el of elements.values()) el.remove();
    elements.clear();
    for (const n of graph.nodes) world.append(nodeElement(n));
    $('[data-add]').replaceChildren(new Option('Add map…', ''), ...MAPS.filter(c => !state.sources.includes(c)).map(c => new Option(TITLES[c], c)));
    $('[data-undo]').disabled = !ops.length || busy; $('[data-save]').disabled = !ops.length || busy;
    if (selection?.node && !graph.nodes.some(n => n.id === selection.node.id)) selection = null;
    if (selection?.wire && !graph.links.some(l => l.join() === selection.wire.join())) selection = null;
    $('[data-delete]').disabled = !selection || busy;
    requestAnimationFrame(draw);
  }
  function nodeElement(n) {
    const el = document.createElement('div');
    el.className = 'mn-node' + (n.kind === 'texture' && !n.linked ? ' unlinked' : '') + (selection?.node?.id === n.id ? ' selected' : '');
    el.dataset.node = n.id;
    const head = document.createElement('div'); head.className = 'mn-head'; head.style.background = HEADER[n.kind]; head.textContent = n.title;
    if (n.subtitle) { const s = document.createElement('small'); s.textContent = n.subtitle; head.append(s); }
    el.append(head);
    for (const [name, type] of n.outputs) el.append(row(n, 'out', name, type));
    if (n.image) {
      const img = document.createElement('img'); img.src = n.image; img.alt = n.subtitle + ' map'; img.title = 'Click to replace this image';
      img.addEventListener('load', draw); img.onclick = () => replace(n.channel); el.append(img);
    }
    for (const [name, type, value] of n.inputs) el.append(row(n, 'in', name, type, value));
    for (const note of n.notes || []) { const p = document.createElement('div'); p.className = 'mn-note'; p.textContent = note; el.append(p); }
    el.style.left = n.x + 'px'; el.style.top = n.y + 'px';
    elements.set(n.id, el);
    head.addEventListener('pointerdown', e => {
      e.stopPropagation(); head.setPointerCapture(e.pointerId); select({node: n});
      const start = {x: e.clientX, y: e.clientY, left: n.x, top: n.y};
      const move = ev => { n.x = start.left + (ev.clientX - start.x) / view.k; n.y = start.top + (ev.clientY - start.y) / view.k; positions.set(n.id, {x: n.x, y: n.y}); el.style.left = n.x + 'px'; el.style.top = n.y + 'px'; draw(); };
      const up = () => { head.removeEventListener('pointermove', move); head.removeEventListener('pointerup', up); };
      head.addEventListener('pointermove', move); head.addEventListener('pointerup', up);
    });
    return el;
  }
  function row(n, side, name, type, value) {
    const r = document.createElement('div'); r.className = 'mn-row ' + side; r.dataset.socket = side + ':' + name;
    const dot = document.createElement('span'); dot.className = 'mn-dot'; dot.style.background = SOCKET[type];
    r.append(dot, document.createTextNode(name));
    if (value) { const v = document.createElement('em'); v.textContent = value; r.append(v); }
    // Drag a map's output onto the node it feeds to connect it again.
    if (side === 'out' && n.kind === 'texture') { r.style.cursor = 'crosshair'; r.title = 'Drag onto the shader to connect'; r.addEventListener('pointerdown', e => connectDrag(e, n, r, name)); }
    return r;
  }
  function socket(node, side, name) {
    const el = elements.get(node)?.querySelector(`[data-socket="${side}:${CSS.escape(name)}"] .mn-dot`);
    if (!el) return null;
    const box = el.getBoundingClientRect(), base = world.getBoundingClientRect();
    return {x: (box.left + box.width / 2 - base.left) / view.k, y: (box.top + box.height / 2 - base.top) / view.k, colour: el.style.background};
  }
  const curve = (a, b) => { const bend = Math.max(60, Math.abs(b.x - a.x) / 2); return `M${a.x},${a.y} C${a.x + bend},${a.y} ${b.x - bend},${b.y} ${b.x},${b.y}`; };
  function draw() {
    if (!graph) return;
    wires.querySelectorAll('[data-wire]').forEach(p => p.remove());
    for (const link of graph.links) {
      const [from, out, to, input] = link, a = socket(from, 'out', out), b = socket(to, 'in', input);
      if (!a || !b) continue;
      const chosen = selection?.wire?.join() === link.join();
      for (const hit of [true, false]) {
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', curve(a, b)); path.setAttribute('fill', 'none'); path.dataset.wire = link.join();
        if (hit) path.classList.add('hit');
        else { path.setAttribute('stroke', chosen ? '#e8a33d' : a.colour || '#aaa'); path.setAttribute('stroke-width', chosen ? '4' : '2.5'); path.setAttribute('stroke-opacity', '.9'); path.style.pointerEvents = 'none'; }
        if (hit) path.addEventListener('pointerdown', e => { e.stopPropagation(); select({wire: link}); });
        wires.append(path);
      }
    }
  }
  function select(target) {
    selection = target; stage.focus({preventScroll: true});
    for (const [id, el] of elements) el.classList.toggle('selected', target?.node?.id === id);
    $('[data-delete]').disabled = !target || busy; draw();
    if (target?.wire) status(target.wire[4] ? 'Wire selected: Delete disconnects the ' + TITLES[target.wire[4]].toLowerCase() + ' map.' : 'This wire is always connected.');
    else if (target?.node) status(target.node.kind === 'texture' ? TITLES[target.node.channel] + ' selected: Delete removes this map.' : target.node.title + ' selected.');
  }
  function edit(op) {
    if (busy) return;
    if (op.error) { status(op.error); return; }
    ops.push(op); selection = null; render();
    status({remove: 'Map deleted', unlink: 'Disconnected', link: 'Connected', replace: 'Image replaced'}[op.op] + '. Save to update every object using “' + saved.name + '”.');
  }
  function removeSelected() { if (selection) edit(deletion(selection)); }
  function connectDrag(e, n, dot, output = 'Color') {
    e.stopPropagation(); e.preventDefault(); dot.setPointerCapture(e.pointerId);
    const a = socket(n.id, 'out', output), temp = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    temp.setAttribute('fill', 'none'); temp.setAttribute('stroke', '#e8a33d'); temp.setAttribute('stroke-width', '2.5'); temp.setAttribute('stroke-dasharray', '6 4'); wires.append(temp);
    const at = ev => { const base = world.getBoundingClientRect(); return {x: (ev.clientX - base.left) / view.k, y: (ev.clientY - base.top) / view.k}; };
    const move = ev => temp.setAttribute('d', curve(a, at(ev)));
    const up = ev => {
      dot.removeEventListener('pointermove', move); dot.removeEventListener('pointerup', up); temp.remove();
      const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.mn-node')?.dataset.node, target = TARGET[n.channel][0];
      if (!over || over === n.id) return;
      if (output === 'Alpha') {
        if (over !== 'bsdf') status('Alpha connects to the Principled BSDF.');
        else if (graph.links.some(l => l[4] === 'alpha')) status('Alpha is already connected.');
        else if (!n.linked) status('Connect the base colour first; its alpha comes with it.');
        else if (!(saved.source_alpha ?? saved.has_alpha)) status('This image has no transparency to connect.');
        else edit({op: 'link', channel: 'alpha'});
        return;
      }
      if (n.linked) { status(TITLES[n.channel] + ' is already connected.'); return; }
      // A disconnected normal or height map connects through its converter, which is added back.
      if (over === target || over === 'bsdf') edit({op: 'link', channel: n.channel});
      else status(TITLES[n.channel] + ' connects to the Principled BSDF.');
    };
    dot.addEventListener('pointermove', move); dot.addEventListener('pointerup', up);
  }
  let pending = null;
  function replace(channel) { if (busy) return; pending = channel; $('[data-file]').value = ''; $('[data-file]').click(); }
  $('[data-file]').onchange = () => {
    const file = $('[data-file]').files[0], channel = pending; pending = null;
    if (!file || !channel) return;
    const op = {op: 'replace', channel, file: files.length, preview: URL.createObjectURL(file)};
    if (channel === 'normal') op.normal_convention = confirm('Is this an OpenGL normal map (green up)?\nOK = OpenGL · Cancel = DirectX (converted on save)') ? 'opengl' : 'directx';
    if (saved.kind === 'udim') {
      const tiles = saved.tiles || [1001], tile = Number(prompt('Which UDIM tile does this image replace? (' + tiles.join(', ') + ')', String(tiles[0])));
      if (!Number.isInteger(tile)) { URL.revokeObjectURL(op.preview); status('Replacement cancelled.'); return; }
      op.tile = tile;
    }
    files.push(file); edit(op);
  };
  $('[data-add]').onchange = () => { const c = $('[data-add]').value; $('[data-add]').value = ''; if (c) replace(c); };
  $('[data-delete]').onclick = removeSelected;
  $('[data-undo]').onclick = () => { if (!ops.length || busy) return; const op = ops.pop(); if (op.preview) URL.revokeObjectURL(op.preview); render(); status('Undone.'); };
  $('[data-save]').onclick = async () => {
    if (!ops.length || busy) return;
    busy = true; render(); status('Saving and updating every object using this material…');
    try {
      const body = new FormData(), used = [];
      const sent = ops.map(({preview, ...op}) => { if (op.op !== 'replace') return op; used.push(files[op.file]); return {...op, file: used.length - 1}; });
      body.append('ops', JSON.stringify(sent)); for (const f of used) body.append('files', f);
      const response = await fetcher('/api/object-materials/' + saved.id + '/edit', {method: 'POST', body}), result = await response.json();
      if (!response.ok) throw new Error(typeof result.detail === 'string' ? result.detail : 'Could not save the material.');
      for (const op of ops) if (op.preview) URL.revokeObjectURL(op.preview);
      saved = result.material; ops = []; files = []; busy = false; render();
      status('Saved. ' + (result.objects.length ? result.objects.length + ' object' + (result.objects.length === 1 ? '' : 's') + ' updated.' : 'No objects use it yet.'));
      await onSaved(result);
    } catch (error) { busy = false; render(); status(error.message); }
  };
  function fit() {
    const r = stage.getBoundingClientRect(), xs = graph.nodes.map(n => n.x), ys = graph.nodes.map(n => n.y);
    const w = Math.max(...xs) + 260 - Math.min(...xs), h = Math.max(...ys) + 360 - Math.min(...ys);
    view.k = Math.min(1.2, Math.max(.3, Math.min(r.width / w, r.height / h) * .95));
    view.x = (r.width - w * view.k) / 2 - Math.min(...xs) * view.k; view.y = 20 - Math.min(...ys) * view.k;
    apply(); draw();
  }
  stage.addEventListener('pointerdown', e => {
    if (e.target.closest('.mn-node') || e.target.closest('[data-wire]')) return;
    select(null); status('');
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
  const close = () => {
    if (busy) return;
    if (ops.length && !confirm('Discard the unsaved material edits?')) return;
    for (const op of ops) if (op.preview) URL.revokeObjectURL(op.preview);
    dialog.close(); dialog.remove();
  };
  $('[data-close]').onclick = close;
  $('[data-fit]').onclick = fit;
  dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
  dialog.addEventListener('keydown', e => {
    if (e.target.closest('select,input')) return;
    if (e.key === 'f' || e.key === 'F') fit();
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSelected(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); $('[data-undo]').click(); }
  });
  dialog.showModal();
  render();
  requestAnimationFrame(fit);
  return {dialog, get graph() { return graph; }, close};
}
