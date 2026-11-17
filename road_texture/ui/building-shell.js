// Presentation adapter for Dynamic creation. Geometry and persistence stay in building.js.
export function createBuildingShell({ state, cancelDrawing, selectLevel, levelName, toggleGrid }) {
  const root = document.querySelector('#pane-create');
  const workspace = document.querySelector('.workspace');
  const find = selector => root.querySelector(selector);
  const all = selector => [...root.querySelectorAll(selector)];
  let catalog = 'presets', lastDrawing = false, lastSelection = null;
  let preferences = {};
  try { preferences = JSON.parse(localStorage.getItem('rta.building.panels') || '{}'); } catch (_) {}
  for (const key of ['library', 'inspector', 'catalog']) {
    const fallback = key === 'inspector' ? window.innerWidth <= 900 : key === 'library' && window.innerWidth <= 650;
    root.dataset[key + 'Collapsed'] = String(typeof preferences[key] === 'boolean' ? preferences[key] : fallback);
  }
  function persist() {
    try { localStorage.setItem('rta.building.panels', JSON.stringify(preferences)); } catch (_) {}
  }
  function panels() {
    for (const key of ['library', 'inspector']) {
      const expanded = root.dataset[key + 'Collapsed'] !== 'true';
      all(`[data-dc-panel="${key}"]`).forEach(button => button.setAttribute('aria-expanded', String(expanded)));
    }
    const expanded = root.dataset.catalogCollapsed !== 'true';
    const button = find('#dcCatalogToggle');
    button.setAttribute('aria-expanded', String(expanded));
    button.setAttribute('aria-label', `${expanded ? 'Collapse' : 'Expand'} asset catalog`);
    button.title = button.getAttribute('aria-label');
    button.textContent = expanded ? '⌄' : '⌃';
  }
  for(const [key,query] of [['library','(max-width: 650px)'],['inspector','(max-width: 900px)']]){
    const media=window.matchMedia(query);
    media.addEventListener('change',event=>{root.dataset[key+'Collapsed']=String(event.matches?true:preferences[key]??false);panels();});
  }
  function showCatalog(name) {
    catalog = name;
    for(const id of ['dcToolCatalog','dcKitCatalog']){const panel=find('#'+id);if(panel)panel.hidden=true;}
    for(const tab of all('#dcToolCatalogTab,#modTabBuilding')){tab.setAttribute('aria-selected','false');tab.tabIndex=-1;}
    const names = { presets: 'Building presets', levels: 'Build · floors and outlines', plans: 'Building / floor plans', styles:'Modular styles and finishes' };
    all('[data-dc-catalog]').forEach(button => {
      const selected = button.dataset.dcCatalog === name;
      button.setAttribute('aria-selected', String(selected)); button.tabIndex = selected ? 0 : -1;
    });
    for (const [key, id] of Object.entries({ presets: 'dcCatalogPresets', levels: 'dcCatalogLevels', plans: 'dcCatalogPlans',styles:'dcCatalogStyles' })) find('#' + id).hidden = key !== name;
    find('#dcCatalogCaption').textContent = names[name];
  }
  root.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || button.disabled) return;
    if (button.dataset.dcPanel) {
      const key = button.dataset.dcPanel;
      const collapse = root.dataset[key + 'Collapsed'] !== 'true';
      root.dataset[key + 'Collapsed'] = String(collapse); preferences[key] = collapse;
      persist(); panels();
    } else if (button.dataset.dcCatalog) {
      showCatalog(button.dataset.dcCatalog);
    } else if (button.dataset.dcCommand) {
      find('#' + button.dataset.dcCommand).click();
    } else if (['btnWalls','btnRoom'].includes(button.id)) {
      showCatalog('styles');
    } else if (button.id === 'btnLvAdd') {
      showCatalog('levels');
    } else if (button.id === 'btnStyles') {
      showCatalog('styles'); root.dataset.catalogCollapsed = 'false'; panels();
    } else if (button.dataset.dcTool === 'select') {
      cancelDrawing(); showCatalog('presets'); render();
    } else if (button.dataset.dcTool === 'footprint') {
      find('#btnLvDraw').click(); showCatalog('levels');
    }
  });
  root.addEventListener('keydown', event => {
    if (!event.target.matches('.dc-catalog-tab')) return;
    const tabs = all('.dc-catalog-tabs [role=tab]').filter(tab=>!tab.hidden), current = tabs.indexOf(event.target);
    const next = event.key === 'ArrowRight' ? (current + 1) % tabs.length : event.key === 'ArrowLeft' ? (current + tabs.length - 1) % tabs.length : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : null;
    if (next === null) return;
    event.preventDefault(); tabs[next].focus(); tabs[next].click();
  });
  find('#dcCatalogToggle').addEventListener('click', () => {
    const collapse = root.dataset.catalogCollapsed !== 'true';
    root.dataset.catalogCollapsed = String(collapse); preferences.catalog = collapse;
    persist(); panels();
  });
  find('#dcConsoleToggle').addEventListener('click', () => {
    const expanded = workspace.classList.toggle('dc-console-open');
    find('#dcConsoleToggle').setAttribute('aria-expanded', String(expanded));
  });
  find('#dcFloorSelect').addEventListener('change', event => selectLevel(state().cur.storeys.findIndex(s => s.id === event.target.value)));
  find('#dcFloorDown').addEventListener('click', () => selectLevel(state().sel - 1));
  find('#dcFloorUp').addEventListener('click', () => selectLevel(state().sel + 1));
  find('#btnBdGrid').addEventListener('click', () => {
    const button = find('#btnBdGrid'), visible = button.getAttribute('aria-pressed') !== 'true';
    button.setAttribute('aria-pressed', String(visible)); toggleGrid(visible);
  });
  function render() {
    const model = state(), building = model.cur, levels = building ? building.storeys : [];
    const level = levels[model.sel], drawing = !!model.draw;
    const label = index => levelName(levels, index);
    const select = find('#dcFloorSelect');
    const signature = levels.map(level => `${level.id}:${level.kind}`).join('|');
    if (select.dataset.signature !== signature) {
      select.replaceChildren();
      if (!levels.length) select.add(new Option('No levels', ''));
      else levels.forEach((storey, index) => select.add(new Option(label(index), storey.id)));
      select.dataset.signature = signature;
    }
    select.disabled = !levels.length; select.value = level ? level.id : '';
    find('#dcAddGround').hidden = levels.length > 0;
    find('#dcAddFloor').hidden = !levels.length;
    find('#dcLevelHelp').textContent = !building ? 'Create a building to begin.' : !levels.length ? 'Add a ground floor, then draw its outline.' : !level?.footprint ? 'Draw the selected floor in the viewport.' : 'Select a level to edit it. Add another floor or a roof when ready.';
    find('#dcFloorDown').disabled = !level || model.sel <= 0;
    find('#dcFloorUp').disabled = !level || model.sel >= levels.length - 1;
    find('[data-dc-tool="footprint"]').disabled = find('#btnLvDraw').disabled;
    find('[data-dc-tool="footprint"]').setAttribute('aria-pressed', String(drawing && model.draw.mode !== 'room'));
    find('[data-dc-tool="select"]').setAttribute('aria-pressed', String(!drawing && !model.openingTool && !model.wallTool && !model.featureTool && !model.stairPanelOpen));
    find('#dcSelectionWidget').hidden = !level || drawing || !!model.featureTool || !!model.openingTool || find('#btnLvDraw').disabled;
    find('#dcLibraryEmpty').hidden = !!model.list.length;
    find('#dcViewTitle').textContent = building ? building.name : model.studioCategory==='foliage'?'New foliage document':model.studioCategory==='assets'?'New asset document':'New building';
    find('#dcToolStatus').textContent = model.modularTool?'Free build · '+model.modularTool:model.stairPanelOpen&&!model.stairTool?'Stairs · properties':model.stairTool?'Stairs · click to place or drag to size':model.featureTool?'Architecture · drag to draw or move':model.wallTool?'Walls · drag from corner or wall':model.openingTool ? `${model.openingTool === 'door' ? 'Door' : 'Window'} tool · click a room wall` : drawing ? (model.draw.mode === 'room' ? 'Room tool · drag outside corners' : 'Footprint tool · drag to draw') : 'Select tool';
    find('#dcSummary').textContent = building ? `${levels.length} level${levels.length === 1 ? '' : 's'} · ${levels.filter(l => l.footprint).length} drawn` : 'No building selected';
    find('#dcCatalogLevel').textContent = level ? label(model.sel) : 'Select a level';
    find('#dcCatalogHelp').textContent = !level ? 'Choose Room to draw four walls and a floor slab.' : drawing ? 'Drag two outside corners in the viewport. Snapped edges light up green.' : 'Redraw the outline or match the level below. Adjust exact dimensions in Properties.';
    all('[data-dc-command]').forEach(button => { button.disabled = find('#' + button.dataset.dcCommand).disabled; });
    if (drawing && !lastDrawing) { showCatalog('levels'); root.dataset.catalogCollapsed = 'false'; panels(); }
    if (lastSelection !== building) { if (!drawing && !building?.storeys.length) showCatalog('presets'); lastSelection = building; }
    lastDrawing = drawing;
  }
  panels(); showCatalog(catalog);
  return { render,showCatalog,showStyles:()=>{showCatalog('styles');root.dataset.catalogCollapsed='false';panels();} };
}
