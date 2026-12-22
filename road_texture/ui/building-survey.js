// Building info survey, opened from the import window (Building info) for a building being imported
// or reopened. Two sections:
//   Building info: name, location (address and map link), number of floors, area in m², currency,
//                  number of units (always available)
//   Units info:    every unit of the building, by floor: availability, price, area in m² and floor
//                  (filled in), rooms, gallery. Greyed out with "No units are available" when the
//                  building has none.
// openBuildingSurvey({title, info, units}) -> {info, units} (Save and exit) or null (Cancel).
// units: [{key, floor, floor_name, name, color, status, price, area_m2, room_count, gallery}]
export const CURRENCIES = ['USD', 'EUR', 'GBP', 'EGP', 'SAR', 'AED', 'QAR', 'KWD', 'BHD', 'OMR', 'JOD', 'TRY', 'MAD', 'INR', 'CNY', 'JPY', 'CAD', 'AUD', 'CHF'];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const icon = d => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

async function upload(file) {
  if (file.size > 5 * 1048576) throw new Error('Images must be smaller than 5 MB.');
  const body = new FormData(); body.append('file', file);
  const r = await fetch('/api/property-images', {method: 'POST', body}), d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.detail || 'The image could not be uploaded.');
  return d.id;
}

const CSS = `
#buildingSurvey{box-sizing:border-box;width:100vw;height:100vh;max-width:100vw;max-height:100vh;margin:0;padding:0;border:0;display:flex;flex-direction:column;overflow:hidden;
  background:var(--app);color:var(--ink);font:13.5px/1.45 "IBM Plex Sans",Inter,system-ui,sans-serif}
#buildingSurvey[open]{display:flex}#buildingSurvey::backdrop{background:var(--app)}
#buildingSurvey :focus-visible{outline:2px solid #818cf8;outline-offset:2px}
#buildingSurvey .bs-head{padding:16px 24px;border-bottom:1px solid var(--line);background:linear-gradient(180deg,var(--panel-2),var(--panel))}
#buildingSurvey .bs-head h2{margin:0;font-size:17px;font-weight:600}
#buildingSurvey .bs-body{flex:1;min-height:0;display:grid;grid-template-columns:minmax(340px,440px) minmax(0,1fr)}
#buildingSurvey section{min-height:0;overflow:auto;padding:22px 24px;scrollbar-width:thin;scrollbar-color:var(--line) transparent}
#buildingSurvey section+section{border-left:1px solid var(--line)}
#buildingSurvey h3{margin:0 0 4px;font-size:15px;font-weight:600}
#buildingSurvey .bs-sub{margin:0 0 18px;font-size:12.5px;color:var(--muted)}
#buildingSurvey label{display:block;margin:0 0 14px}
#buildingSurvey label>span{display:block;margin-bottom:6px;font-size:12.5px;font-weight:500;color:var(--muted)}
#buildingSurvey label>span small{font-weight:400;color:var(--faint)}
#buildingSurvey input,#buildingSurvey select,#buildingSurvey textarea{box-sizing:border-box;width:100%;height:38px;padding:0 11px;border-radius:var(--r-sm);border:1px solid var(--line);background:var(--field);color:var(--ink);font:13.5px inherit;font-family:inherit;color-scheme:dark}
#buildingSurvey textarea{height:66px;padding:9px 11px;resize:vertical}
#buildingSurvey input:focus,#buildingSurvey select:focus,#buildingSurvey textarea:focus{outline:none;border-color:#818cf8;box-shadow:0 0 0 3px rgba(129,140,248,.25)}
#buildingSurvey input[readonly]{color:var(--muted);background:transparent;border-style:dashed}
#buildingSurvey .bs-pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}
#buildingSurvey .bs-map{display:inline-flex;align-items:center;gap:6px;margin-top:6px;font-size:12.5px;color:var(--blue-ink);text-decoration:none}
#buildingSurvey .bs-map:hover{text-decoration:underline}
#buildingSurvey .bs-units{position:relative}
#buildingSurvey .bs-units.off .bs-list{opacity:.28;pointer-events:none;filter:grayscale(1)}
#buildingSurvey .bs-none{position:absolute;inset:80px 24px auto;display:grid;place-items:center;min-height:220px;border:1px dashed #33415f;border-radius:var(--r-md);background:rgba(11,17,32,.7);font-size:15px;font-weight:600;color:var(--ink)}
#buildingSurvey .bs-floor{margin:0 0 10px;font:600 11px "IBM Plex Sans",sans-serif;letter-spacing:.1em;text-transform:uppercase;color:var(--faint)}
#buildingSurvey .bs-list{display:grid;gap:22px}
#buildingSurvey .bs-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px}
#buildingSurvey .bs-card{border:1px solid var(--line);border-radius:var(--r-md);background:var(--field);padding:14px}
#buildingSurvey .bs-card-top{display:flex;align-items:center;gap:10px;margin-bottom:12px}
#buildingSurvey .bs-card-top i{width:12px;height:12px;border-radius:4px;flex:none}
#buildingSurvey .bs-card-top input{height:34px;font-weight:600}
#buildingSurvey .bs-card label{margin-bottom:10px}
#buildingSurvey .bs-seg{display:grid;grid-template-columns:1fr 1fr;gap:2px;padding:3px;border-radius:10px;background:var(--app);border:1px solid var(--line);margin-bottom:10px}
#buildingSurvey .bs-seg button{height:30px;border-radius:7px;border:1px solid transparent;background:none;color:var(--muted);font:550 12.5px inherit;font-family:inherit;cursor:pointer}
#buildingSurvey .bs-seg button[aria-pressed=true][data-s=available]{background:rgba(52,211,153,.16);border-color:#34d399;color:#d1fae5}
#buildingSurvey .bs-seg button[aria-pressed=true][data-s=unavailable]{background:rgba(248,113,113,.14);border-color:#f87171;color:#fee2e2}
#buildingSurvey .bs-three{display:grid;grid-template-columns:1.3fr 1fr 1fr;gap:8px}
#buildingSurvey .bs-gallery{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
#buildingSurvey .bs-gallery figure{position:relative;margin:0;width:56px;height:42px;border-radius:6px;overflow:hidden;border:1px solid var(--line)}
#buildingSurvey .bs-gallery img{width:100%;height:100%;object-fit:cover;display:block}
#buildingSurvey .bs-gallery figure button{position:absolute;top:2px;right:2px;width:18px;height:18px;border-radius:5px;border:0;padding:0;display:grid;place-items:center;background:rgba(2,6,23,.75);color:#fff;cursor:pointer;opacity:0}
#buildingSurvey .bs-gallery figure:hover button,#buildingSurvey .bs-gallery figure button:focus-visible{opacity:1}
#buildingSurvey .bs-add{height:42px;padding:0 12px;display:inline-flex;align-items:center;gap:6px;border-radius:6px;border:1px dashed #3b4a6b;background:none;color:var(--muted);font:500 12.5px inherit;font-family:inherit;cursor:pointer}
#buildingSurvey .bs-add:hover{border-color:var(--blue);color:var(--ink)}
#buildingSurvey .bs-foot{display:flex;align-items:center;gap:10px;padding:14px 24px;border-top:1px solid var(--line);background:var(--panel)}
#buildingSurvey .bs-foot p{margin:0;flex:1;min-width:0;font-size:12.5px;color:var(--muted)}
#buildingSurvey .bs-foot p.bad{color:#fca5a5}
#buildingSurvey .bs-btn{height:38px;padding:0 18px;border-radius:var(--r-sm);border:1px solid var(--line);background:var(--panel-2);color:var(--ink);font:550 13.5px inherit;font-family:inherit;cursor:pointer}
#buildingSurvey .bs-btn:hover{border-color:var(--blue)}
#buildingSurvey .bs-btn.main{border-color:transparent;background:var(--grad-btn);color:#fff;box-shadow:var(--glow)}
@media (max-width:900px){#buildingSurvey .bs-body{grid-template-columns:1fr;overflow:auto}#buildingSurvey section{overflow:visible}#buildingSurvey section+section{border-left:0;border-top:1px solid var(--line)}}
`;

export function openBuildingSurvey({title = 'Building info', info = {}, units = []}) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  const data = structuredClone(info), list = structuredClone(units);
  let busy = 0, closed = false;
  const dialog = document.createElement('dialog'); dialog.id = 'buildingSurvey'; dialog.setAttribute('aria-labelledby', 'buildingSurveyTitle');
  dialog.innerHTML = `<header class="bs-head"><h2 id="buildingSurveyTitle"></h2></header>
    <div class="bs-body">
      <section aria-labelledby="bsBuilding"><h3 id="bsBuilding">Building info</h3><p class="bs-sub">Shown when the building is clicked, in the 3D view and the HTML.</p>
        <label><span>Name</span><input data-f="name" maxlength="160" autocomplete="off"></label>
        <label><span>Location</span><textarea data-f="location" maxlength="300" placeholder="Street, district, city, country"></textarea></label>
        <label><span>Map link <small>· optional</small></span><input data-f="location_url" type="url" maxlength="1000" placeholder="https://maps.google.com/…"><a class="bs-map" data-map target="_blank" rel="noopener noreferrer" hidden>${icon('<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>')}Open the map</a></label>
        <div class="bs-pair"><label><span>Number of floors</span><input data-f="floors_count" type="number" min="0" max="500" step="1"></label>
          <label><span>Building area <small>m²</small></span><input data-f="area_m2" type="number" min="0" step="0.01" placeholder="0"></label></div>
        <div class="bs-pair"><label><span>Currency <small>· unit prices</small></span><select data-f="currency">${CURRENCIES.map(c => `<option>${c}</option>`).join('')}</select></label>
          <label><span>Number of units</span><input data-f="units_count" type="number" min="0" max="10000" step="1"></label></div>
      </section>
      <section class="bs-units" aria-labelledby="bsUnits"><h3 id="bsUnits">Units info</h3><p class="bs-sub">Each unit's details, shown when it is clicked on its floor. Floor and area are filled in from the import.</p>
        <div class="bs-list" data-list></div></section>
    </div>
    <footer class="bs-foot"><p data-note role="status"></p><button type="button" class="bs-btn" data-cancel>Cancel</button><button type="button" class="bs-btn main" data-save>Save and exit</button></footer>`;
  document.body.append(dialog); dialog.showModal();
  const $ = q => dialog.querySelector(q), note = (t, bad = false) => { $('[data-note]').textContent = t; $('[data-note]').classList.toggle('bad', bad); };
  $('#buildingSurveyTitle').textContent = title;

  // ---------------------------------------------------------------- building info
  data.currency ||= 'USD';
  for (const input of dialog.querySelectorAll('[data-f]')) {
    const key = input.dataset.f; input.value = data[key] ?? '';
    input.oninput = () => { data[key] = input.type === 'number' ? (input.value === '' ? null : Number(input.value)) : input.value; if (key === 'location_url') mapLink(); if (key === 'currency') paintUnits(); };
  }
  const mapLink = () => { const a = $('[data-map]'), ok = /^https?:\/\/\S+$/.test(data.location_url || ''); a.hidden = !ok; if (ok) a.href = data.location_url; };
  mapLink();

  // ---------------------------------------------------------------- units info
  function paintUnits() {
    const host = $('[data-list]'), section = $('.bs-units'); host.replaceChildren(); section.querySelector('.bs-none')?.remove();
    section.classList.toggle('off', !list.length);
    if (!list.length) {
      // greyed out: the section is there, with sample fields under the message
      host.innerHTML = `<div><p class="bs-floor">Floor</p><div class="bs-cards"><div class="bs-card"><div class="bs-card-top"><i style="background:#64748b"></i><input value="Unit" disabled></div><div class="bs-three"><label><span>Price</span><input disabled></label><label><span>Area m²</span><input disabled></label><label><span>Rooms</span><input disabled></label></div></div></div></div>`;
      section.insertAdjacentHTML('beforeend', '<div class="bs-none" role="note">No units are available</div>');
      return;
    }
    const floors = [...new Map(list.map(u => [u.floor, u.floor_name || 'Floor ' + u.floor])).entries()].sort((a, b) => a[0] - b[0]);
    for (const [floor, floorName] of floors) {
      const group = document.createElement('div'); group.innerHTML = `<p class="bs-floor">${esc(floorName)}</p><div class="bs-cards"></div>`;
      for (const u of list.filter(u => u.floor === floor)) group.querySelector('.bs-cards').append(card(u));
      host.append(group);
    }
  }
  function card(u) {
    const el = document.createElement('article'); el.className = 'bs-card'; el.setAttribute('aria-label', u.name);
    el.innerHTML = `<div class="bs-card-top"><i style="background:${esc(u.color || '#60a5fa')}"></i><input data-k="name" maxlength="100" aria-label="Unit name"></div>
      <div class="bs-seg" role="group" aria-label="Availability"><button type="button" data-s="available">Available</button><button type="button" data-s="unavailable">Not available</button></div>
      <div class="bs-three"><label><span>Price <small>${esc(data.currency || '')}</small></span><input data-k="price" type="number" min="0" step="any" placeholder="0"></label>
        <label><span>Area <small>m²</small></span><input data-k="area_m2" type="number" min="0" step="0.01"></label>
        <label><span>Rooms</span><input data-k="room_count" type="number" min="0" max="500" step="1"></label></div>
      <label><span>Floor</span><input value="${esc(u.floor_name || 'Floor ' + u.floor)}" readonly aria-label="Floor of ${esc(u.name)}"></label>
      <div><span style="display:block;margin-bottom:6px;font-size:12.5px;font-weight:500;color:var(--muted)">Gallery <small style="font-weight:400;color:var(--faint)">· up to 20</small></span><div class="bs-gallery"></div></div>
      <div class="bs-pano" style="margin-top:8px;padding-top:8px;border-top:1px solid var(--line,#334155)"></div>`;
    for (const input of el.querySelectorAll('[data-k]')) {
      const key = input.dataset.k; input.value = u[key] ?? '';
      input.oninput = () => { u[key] = input.type === 'number' ? (input.value === '' ? null : Number(input.value)) : input.value; };
    }
    const seg = () => el.querySelectorAll('[data-s]').forEach(b => b.setAttribute('aria-pressed', String((u.status || 'available') === b.dataset.s)));
    el.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { u.status = b.dataset.s; seg(); }); seg();
    const gallery = () => {
      const host = el.querySelector('.bs-gallery'); host.replaceChildren();
      (u.gallery ||= []).forEach((id, i) => {
        const f = document.createElement('figure'); f.innerHTML = `<img alt="${esc(u.name)} · image ${i + 1}" src="/api/property-images/${esc(id)}"><button type="button" aria-label="Remove image ${i + 1}">${icon('<path d="M6 6l12 12M18 6 6 18"/>')}</button>`;
        f.querySelector('button').onclick = () => { u.gallery.splice(i, 1); gallery(); }; host.append(f);
      });
      if (u.gallery.length < 20) {
        const add = document.createElement('button'); add.type = 'button'; add.className = 'bs-add'; add.innerHTML = icon('<path d="M12 5v14M5 12h14"/>') + 'Add images';
        const file = document.createElement('input'); file.type = 'file'; file.accept = 'image/png,image/jpeg,image/webp'; file.multiple = true; file.hidden = true;
        add.onclick = () => file.click();
        file.onchange = async () => {
          const chosen = [...file.files].slice(0, 20 - u.gallery.length); busy++; note(`Uploading ${chosen.length} image${chosen.length === 1 ? '' : 's'}…`);
          try { for (const f of chosen) u.gallery.push(await upload(f)); note(`${u.name}: ${u.gallery.length} image${u.gallery.length === 1 ? '' : 's'}.`); }
          catch (e) { note(e.message, true); } finally { busy--; gallery(); }
        };
        host.append(add, file);
      }
    };
    gallery();
    const pano = () => {
      const host = el.querySelector('.bs-pano'); host.replaceChildren();
      const chkLabel = document.createElement('label');
      chkLabel.style.cssText = 'display:flex;align-items:center;gap:8px;cursor:pointer;font-size:12.5px;font-weight:500;color:var(--muted)';
      const chk = document.createElement('input');
      chk.type = 'checkbox'; chk.checked = !!u.pano_enabled; chk.style.width = 'auto';
      chk.setAttribute('aria-label', `Enable 360° experience for ${u.name}`);
      chk.onchange = () => { u.pano_enabled = chk.checked; pano(); };
      chkLabel.append(chk, document.createTextNode('360° experience (upload panorama)'));
      host.append(chkLabel);
      if (!u.pano_enabled) return;
      const box = document.createElement('div'); box.className = 'bs-gallery'; box.style.marginTop = '6px';
      if (u.pano_image) {
        const f = document.createElement('figure'); f.style.width = '112px'; f.style.height = '56px';
        f.innerHTML = `<img alt="${esc(u.name)} · 360° panorama" src="/api/property-images/${esc(u.pano_image)}"><button type="button" aria-label="Remove 360° image">${icon('<path d="M6 6l12 12M18 6 6 18"/>')}</button>`;
        f.querySelector('button').onclick = () => { u.pano_image = ''; u.pano_depth = ''; u.pano_seg = ''; u.pano_elements = []; pano(); };
        box.append(f);
        if (u.pano_depth) {
          const df = document.createElement('figure'); df.style.width = '112px'; df.style.height = '56px';
          df.innerHTML = `<img alt="${esc(u.name)} · 360° depth map" src="/api/property-images/${esc(u.pano_depth)}">`;
          box.append(df);
        }
      }
      const add = document.createElement('button'); add.type = 'button'; add.className = 'bs-add';
      add.innerHTML = icon('<path d="M12 5v14M5 12h14"/>') + (u.pano_image ? 'Replace 360°' : 'Upload 360°');
      const file = document.createElement('input'); file.type = 'file'; file.accept = 'image/png,image/jpeg,image/webp'; file.hidden = true;
      add.onclick = () => file.click();
      file.onchange = async () => {
        if (!file.files[0]) return;
        busy++; note(`Uploading 360° image for ${u.name}…`);
        try { u.pano_image = await upload(file.files[0]); u.pano_depth = ''; u.pano_seg = ''; u.pano_elements = []; u.pano_enabled = true; note(`${u.name}: 360° panorama ready.`); }
        catch (e) { note(e.message, true); } finally { busy--; pano(); }
      };
      box.append(add, file);
      if (u.pano_image) {
        const gen = document.createElement('button'); gen.type = 'button'; gen.className = 'bs-add';
        gen.textContent = u.pano_depth ? 'Regen depth' : 'Generate depth map';
        gen.onclick = async () => {
          busy++; note(`Generating 360° depth map for ${u.name}…`);
          try {
            const r = await fetch(`/api/property-images/${encodeURIComponent(u.pano_image)}/depth360`, {method: 'POST'});
            const d = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(d.detail || 'Depth map generation failed.');
            u.pano_depth = d.depth_image || ''; u.pano_seg = d.seg_image || ''; u.pano_elements = Array.isArray(d.elements) ? d.elements : [];
            note(`${u.name}: depth map ready (${u.pano_elements.length} selectable elements).`);
          } catch (e) { note(e.message, true); } finally { busy--; pano(); }
        };
        box.append(gen);
      }
      host.append(box);
      if (u.pano_depth) {
        const badge = document.createElement('div');
        badge.style.cssText = 'margin-top:5px;font-size:11.5px;color:#7dd3fc';
        badge.textContent = `Depth map ready · ${(u.pano_elements || []).length} selectable elements (Tab → Materials in HTML)`;
        host.append(badge);
      }
    };
    pano();
    return el;
  }
  paintUnits();

  // ---------------------------------------------------------------- the end
  let finish; const done = new Promise(r => finish = r);
  const cleanup = value => { if (closed) return; closed = true; dialog.close(); dialog.remove(); style.remove(); finish(value); };
  $('[data-cancel]').onclick = () => cleanup(null);
  dialog.addEventListener('cancel', e => { e.preventDefault(); cleanup(null); });
  $('[data-save]').onclick = () => {
    if (busy) { note('Wait for the images to finish uploading.', true); return; }
    if (data.location_url && !/^https?:\/\/\S+$/.test(data.location_url)) { note('The map link must start with https://', true); $('[data-f="location_url"]').focus(); return; }
    list.forEach(u => { if (!String(u.name || '').trim()) u.name = 'Unit'; });
    cleanup({info: data, units: list});
  };
  note(list.length ? `${list.length} unit${list.length === 1 ? '' : 's'} in this building.` : 'This building has no units: only the building info is filled in.');
  return done;
}
