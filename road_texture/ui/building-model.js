import {validateStairs} from './stair-model.js';
import {validateRoof,roofHeight} from './roof-model.js';
// Canonical design data. Three.js objects, selection, and network state are not saved.
export const SCHEMA_VERSION = 2;
const clone = value => JSON.parse(JSON.stringify(value));
export const entityId = prefix => `${prefix}_${crypto.randomUUID().replaceAll('-', '')}`;

export function createBuilding(name = 'Building', preset = 'block') {
  return {
    schema_version: SCHEMA_VERSION, id: crypto.randomUUID().replaceAll('-', '').slice(0, 12),
    revision: 0, name, preset, units: 'm', axes: { up: 'Y', front: '-Z' },
    defaults: { wall_thickness_m: 0.2, slab_thickness_m: 0.2 }, storeys: [], object: null, site:null,
  };
}

export function createStorey(kind = 'floor', height = 3) {
  return { id: entityId('sty'), kind, height_m: height, footprint: null, walls: [], rooms: [], openings: [] };
}

export const rectOf = storey => storey?.footprint?.rect || null;
export const elevation = (storeys, index) => storeys.slice(0, index).reduce((sum, s) => sum + s.height_m, 0);
export const hasStructure = model => !!model?.storeys.some(s => s.walls.length || s.rooms.length || s.openings.length);

export function setFootprint(storey, rect) {
  if (rect === null) { storey.footprint = null; return; }
  const footprint={ id: storey.footprint?.id || entityId('fp'), kind: 'rectangle', rect: { ...rect } };
  const next={...storey,footprint};
  if(storey.roof){next.height_m=roofHeight(rect,storey.roof);validateRoof(next);}
  Object.assign(storey,next);
}

export function serializeBuilding(model) {
  const result = clone(model);
  delete result.migration_required;
  delete result.export_revision;
  for(const s of result.storeys||[]){if(s.roof==null)delete s.roof;if(s.stairs==null)delete s.stairs;}
  if(result.site==null)delete result.site;
  return result;
}

export function readBuilding(raw) {
  if (raw.schema_version !== SCHEMA_VERSION) throw new Error(`Unsupported building model version ${raw.schema_version}. Reload the application.`);
  if (!/^[0-9a-f]{12}$/.test(raw.id) || !Number.isInteger(raw.revision) || raw.revision < 0) throw new Error('Invalid building identity or revision.');
  if (raw.units !== 'm' || raw.axes?.up !== 'Y' || raw.axes?.front !== '-Z') throw new Error('Unsupported building coordinate system.');
  if (!Array.isArray(raw.storeys)) throw new Error('Building storeys must be a list.');
  const model = serializeBuilding(raw), seen = new Set([model.id]);
  const claim = record => {
    if (!record || typeof record.id !== 'string' || !record.id || seen.has(record.id)) throw new Error('Invalid or duplicate building entity identity.');
    seen.add(record.id);
  };
  if(model.site){for(const record of [...(model.site.decks||[]),...(model.site.fences||[])])claim(record);}
  model.storeys.forEach((storey, index) => {
    claim(storey);
    (storey.features||[]).forEach(claim);
    (storey.workshop||[]).forEach(claim);
    (storey.stairs||[]).forEach(claim);
    if (!['floor', 'roof'].includes(storey.kind) || !Number.isFinite(storey.height_m) || storey.height_m <= 0) throw new Error('Invalid storey.');
    if (storey.kind === 'roof' && index !== model.storeys.length - 1) throw new Error('Roof must be the final storey.');
    if (storey.footprint) {
      claim(storey.footprint);
      if (storey.footprint.kind !== 'rectangle') throw new Error('Unsupported footprint type.');
    }
    validateRoof(storey);
    for (const key of ['walls', 'rooms', 'openings']) {
      if (!Array.isArray(storey[key])) throw new Error(`Missing ${key} design records.`);
      storey[key].forEach(claim);
    }
  });
  validateStairs(model);
  return model;
}

export function snapshot(model, selectedIndex) {
  return { design: serializeBuilding(model), selected_storey_id: model.storeys[selectedIndex]?.id || null };
}

export function takeHistory(stack, model) {
  const key = design => {
    const { revision, object, ...editable } = serializeBuilding(design);
    return JSON.stringify(editable);
  };
  const current = key(model);
  while (stack.length) {
    const entry = stack.pop();
    if (key(entry.design) !== current) return entry;
  }
  return null;
}

export function restore(model, saved) {
  const design = readBuilding(saved.design);
  if (design.id !== model.id) throw new Error('Cannot restore history from another building.');
  // Revision and linked-object identity belong to persistence, not undo history.
  const revision = model.revision, object = model.object;
  Object.assign(model, design, { revision, object,site:design.site??null });
  return model.storeys.findIndex(s => s.id === saved.selected_storey_id);
}

export function createSaveQueue(send) {
  let tail = Promise.resolve();
  const blocked = new WeakSet();
  return {
    save(model) {
      const payload = serializeBuilding(model); // Freeze design intent at invocation.
      const job = tail.catch(() => {}).then(async () => {
        if (blocked.has(model)) throw new Error('Reload this building before saving more changes.');
        payload.revision = model.revision; // A queued save uses the previous save's lease.
        payload.object = model.object;
        try {
          const saved = readBuilding(await send(payload));
          model.revision = saved.revision;
          model.object = saved.object;
          return saved;
        } catch (error) {
          if (error.status === 409 || error.status === 404) blocked.add(model);
          throw error;
        }
      });
      tail = job;
      return job;
    },
    drain() { return tail; },
  };
}
