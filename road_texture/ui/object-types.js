// Shared object type registry for Road Texture Agent.
// Splits object types into two top-level categories:
//   - System types (built-in): Buildings, Layout, Foliage, Assets, Interior, Character
//   - Client types (customizable): starter defaults (Landmarks, Restaurants, Hospital)
//     plus user-defined types saved either to the current project (scene) or to the system.
// Uses /api/client-object-types so it never collides with PR #421's /api/object-types
// (building properties classification library).

export const SYSTEM_CATEGORY_LABEL = 'System types';
export const CLIENT_CATEGORY_LABEL = 'Client types';

export const SYSTEM_TYPES = [
  {
    id: 'building',
    label: 'Buildings',
    shortLabel: 'Building',
    category: 'system',
    scope: 'system',
    builtin: true,
    groups: [
      ['main_building', 'Main Building'],
      ['surrounding', 'Surrounding'],
    ],
  },
  {
    id: 'layout',
    label: 'Layout',
    shortLabel: 'Layout',
    category: 'system',
    scope: 'system',
    builtin: true,
    groups: [
      ['street', 'Street'],
      ['paving', 'Paving'],
    ],
  },
  {
    id: 'foliage',
    label: 'Foliage',
    shortLabel: 'Foliage',
    category: 'system',
    scope: 'system',
    builtin: true,
    groups: [
      ['palm', 'Palm'],
      ['trees', 'Trees'],
      ['bushes', 'Bushes'],
    ],
  },
  {
    id: 'asset',
    label: 'Assets',
    shortLabel: 'Assets',
    category: 'system',
    scope: 'system',
    builtin: true,
    groups: [
      ['street_lamps', 'Street Lamps'],
      ['streets_assets', 'Streets Assets'],
      ['traffic_signs', 'Traffic Signs'],
      ['environment', 'Environment'],
      ['cars', 'Cars'],
    ],
  },
  {
    id: 'interior',
    label: 'Interior',
    shortLabel: 'Interior',
    category: 'system',
    scope: 'system',
    builtin: true,
    groups: [
      ['interior', 'Interior'],
    ],
  },
  {
    id: 'character',
    label: 'Character',
    shortLabel: 'Character',
    category: 'system',
    scope: 'system',
    builtin: true,
    groups: [
      ['character', 'Character'],
    ],
  },
  {
    id: 'terrain',
    label: 'Terrains',
    shortLabel: 'Terrain',
    category: 'system',
    scope: 'system',
    builtin: true,
    groups: [
      ['generated_terrain', 'Generated Terrain'],
      ['mountains', 'Mountains & Cliffs'],
    ],
  },
];

export const DEFAULT_CLIENT_TYPES = [
  {
    id: 'landmarks',
    label: 'Landmarks',
    shortLabel: 'Landmarks',
    category: 'client',
    scope: 'default',
    builtin: true,
    groups: [
      ['monument', 'Monument'],
      ['tower', 'Tower'],
      ['plaza', 'Plaza'],
      ['cultural', 'Cultural'],
      ['general', 'General'],
    ],
  },
  {
    id: 'restaurants',
    label: 'Restaurants',
    shortLabel: 'Restaurants',
    category: 'client',
    scope: 'default',
    builtin: true,
    groups: [
      ['dining', 'Dining'],
      ['cafe', 'Cafe'],
      ['fast_food', 'Fast Food'],
      ['outdoor_seating', 'Outdoor Seating'],
      ['general', 'General'],
    ],
  },
  {
    id: 'hospital',
    label: 'Hospital',
    shortLabel: 'Hospital',
    category: 'client',
    scope: 'default',
    builtin: true,
    groups: [
      ['main_building', 'Main Building'],
      ['emergency', 'Emergency'],
      ['clinic', 'Clinic'],
      ['parking', 'Parking'],
      ['general', 'General'],
    ],
  },
];

export const SYSTEM_TYPE_IDS = SYSTEM_TYPES.map(t => t.id);
const RESERVED_SYSTEM_ALIASES = new Set([
  ...SYSTEM_TYPE_IDS,
  'buildings',
  'layouts',
  'street',
  'streets',
  'plant',
  'plants',
  'assets',
  'interiors',
  'furniture',
  'characters',
]);

const SYSTEM_STORAGE_KEY = 'rta_system_client_types_v1';
const PROJECT_STORAGE_PREFIX = 'rta_project_client_types_v1:';
const CHANGE_EVENT = 'rta:object-types-changed';
const SYSTEM_ENDPOINT = '/api/client-object-types';

export function slugifyTypeId(name, fallback = 'custom_type') {
  const s = String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return s || fallback;
}

export function normalizeGroups(rawGroups, fallbackLabel = 'General') {
  const out = [];
  const seen = new Set();
  const list = Array.isArray(rawGroups) ? rawGroups : [];
  for (const item of list) {
    let gid = '';
    let label = '';
    if (Array.isArray(item)) {
      gid = slugifyTypeId(item[0] || item[1], '');
      label = String(item[1] || item[0] || '').trim();
    } else if (item && typeof item === 'object') {
      gid = slugifyTypeId(item.id || item.label || item.name, '');
      label = String(item.label || item.name || item.id || '').trim();
    } else if (typeof item === 'string') {
      label = item.trim();
      gid = slugifyTypeId(label, '');
    }
    if (!label || !gid || seen.has(gid)) continue;
    seen.add(gid);
    out.push([gid, label.slice(0, 80)]);
  }
  if (!out.length) {
    const fb = String(fallbackLabel || 'General').trim() || 'General';
    out.push([slugifyTypeId(fb, 'general'), fb]);
  }
  return out;
}

export function normalizeClientType(raw, fallbackScope = 'system') {
  if (!raw || typeof raw !== 'object') return null;
  const label = String(raw.label || raw.name || raw.id || '').trim().slice(0, 80);
  if (!label) return null;
  const id = slugifyTypeId(raw.id || label, '');
  if (!id || RESERVED_SYSTEM_ALIASES.has(id)) return null;
  const scope = raw.scope === 'project' ? 'project' : raw.scope === 'default' ? 'default' : fallbackScope;
  return {
    id,
    label,
    shortLabel: label,
    category: 'client',
    scope,
    builtin: !!raw.builtin && scope === 'default',
    groups: normalizeGroups(raw.groups, 'General'),
  };
}

function readStorageList(key) {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeStorageList(key, list) {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(list));
  } catch {
    // ignore quota / privacy errors
  }
}

let systemClientTypes = readStorageList(SYSTEM_STORAGE_KEY)
  .map(item => normalizeClientType(item, 'system'))
  .filter(Boolean);

let activeProjectId = null;
let projectClientTypes = [];
let systemLoaded = false;

function emitChange() {
  try {
    globalThis.dispatchEvent?.(new CustomEvent(CHANGE_EVENT, {
      detail: {
        system: SYSTEM_TYPES,
        client: getClientTypes(),
        projectId: activeProjectId,
      },
    }));
  } catch {
    // ignore non-DOM environments
  }
}

export function onObjectTypesChange(listener) {
  if (typeof globalThis.addEventListener !== 'function') return () => {};
  globalThis.addEventListener(CHANGE_EVENT, listener);
  return () => globalThis.removeEventListener?.(CHANGE_EVENT, listener);
}

function mergeClientTypeLists(base, extra, scopeOverride = null) {
  const map = new Map();
  for (const item of base) {
    const norm = normalizeClientType(item, item.scope || 'default');
    if (norm) map.set(norm.id, norm);
  }
  for (const item of extra) {
    const norm = normalizeClientType(item, scopeOverride || item.scope || 'system');
    if (!norm) continue;
    const prev = map.get(norm.id);
    if (prev) {
      const mergedGroups = normalizeGroups([...prev.groups, ...norm.groups]);
      map.set(norm.id, {
        ...prev,
        label: norm.label || prev.label,
        shortLabel: norm.label || prev.shortLabel,
        scope: scopeOverride || norm.scope || prev.scope,
        builtin: prev.builtin && norm.builtin,
        groups: mergedGroups,
      });
    } else {
      map.set(norm.id, norm);
    }
  }
  return [...map.values()];
}

export function getClientTypes() {
  const withSystem = mergeClientTypeLists(DEFAULT_CLIENT_TYPES, systemClientTypes);
  return mergeClientTypeLists(withSystem, projectClientTypes);
}

export function getAllObjectTypes() {
  return [...SYSTEM_TYPES, ...getClientTypes()];
}

export function getSystemTypes() {
  return SYSTEM_TYPES.slice();
}

export function getObjectTypeOrder() {
  return getAllObjectTypes().map(t => t.id);
}

export function getObjectType(id) {
  const norm = normObjectRole(id);
  return getAllObjectTypes().find(t => t.id === norm) || null;
}

export function getObjectTypeCategory(id) {
  const norm = normObjectRole(id);
  return SYSTEM_TYPE_IDS.includes(norm) ? 'system' : 'client';
}

export function getRoleNamesMap() {
  const map = { street: 'Layout' };
  for (const t of getAllObjectTypes()) {
    map[t.id] = t.shortLabel || t.label;
  }
  return map;
}

export function getObjectGroupsMap() {
  const map = {};
  for (const t of getAllObjectTypes()) {
    map[t.id] = t.groups;
  }
  map.street = map.layout;
  return map;
}

export function normObjectRole(role) {
  const s = String(role || '').toLowerCase().trim();
  if (s === 'street' || s === 'streets' || s === 'layout' || s === 'layouts') return 'layout';
  if (s === 'building' || s === 'buildings') return 'building';
  if (s === 'asset' || s === 'assets') return 'asset';
  if (s === 'foliage' || s === 'plant' || s === 'plants') return 'foliage';
  if (s === 'interior' || s === 'interiors' || s === 'furniture') return 'interior';
  if (s === 'character' || s === 'characters') return 'character';
  const slug = slugifyTypeId(s, '');
  if (!slug) return 'asset';
  const client = getClientTypes();
  const match = client.find(t => t.id === slug || slugifyTypeId(t.label, '') === slug);
  if (match) return match.id;
  return slug;
}

export function getTypeLabel(role) {
  const id = normObjectRole(role);
  const found = getAllObjectTypes().find(t => t.id === id);
  if (found) return found.label;
  return id.replace(/_/g, ' ').replace(/\b\w/g, ch => ch.toUpperCase());
}

export function getTypeGroups(role) {
  const id = normObjectRole(role);
  const found = getAllObjectTypes().find(t => t.id === id);
  if (found?.groups?.length) return found.groups;
  return [['general', 'General']];
}

export function getDefaultGroup(role) {
  return getTypeGroups(role)[0]?.[0] || 'general';
}

export function getGroupLabel(role, gid) {
  const norm = slugifyTypeId(gid, '');
  const found = getTypeGroups(role).find(([id]) => id === gid || slugifyTypeId(id, '') === norm);
  if (found) return found[1];
  if (!gid) return '';
  return String(gid).replace(/_/g, ' ').replace(/\b\w/g, ch => ch.toUpperCase());
}

export function normalizeGroupForRole(role, gid) {
  const groups = getTypeGroups(role);
  if (!gid) return groups[0]?.[0] || 'general';
  if (groups.some(([id]) => id === gid)) return gid;
  const slug = slugifyTypeId(gid, '');
  const match = groups.find(([id]) => slugifyTypeId(id, '') === slug);
  if (match) return match[0];
  return slug || groups[0]?.[0] || 'general';
}

export function setActiveProjectClientTypes(projectId, list = null) {
  activeProjectId = projectId || null;
  const fromStorage = activeProjectId ? readStorageList(PROJECT_STORAGE_PREFIX + activeProjectId) : [];
  const fromDoc = Array.isArray(list) ? list : [];
  projectClientTypes = mergeClientTypeLists(fromStorage, fromDoc, 'project');
  if (activeProjectId && projectClientTypes.length) {
    writeStorageList(PROJECT_STORAGE_PREFIX + activeProjectId, projectClientTypes);
  }
  emitChange();
}

export function getProjectClientTypes() {
  return projectClientTypes.map(t => ({ ...t, groups: t.groups.map(g => [...g]) }));
}

export function getSystemCustomClientTypes() {
  return systemClientTypes.map(t => ({ ...t, groups: t.groups.map(g => [...g]) }));
}

export async function loadSystemClientTypes({ force = false } = {}) {
  if (systemLoaded && !force) return getClientTypes();
  systemLoaded = true;
  try {
    const res = await fetch(SYSTEM_ENDPOINT);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.client_types)) {
        const remote = data.client_types.map(t => normalizeClientType(t, 'system')).filter(Boolean);
        systemClientTypes = mergeClientTypeLists(systemClientTypes, remote, 'system');
        writeStorageList(SYSTEM_STORAGE_KEY, systemClientTypes);
        emitChange();
      }
    }
  } catch {
    // keep localStorage copy
  }
  return getClientTypes();
}

export function buildCustomTypeDefinition({ name, groups }) {
  const label = String(name || '').trim().slice(0, 80);
  if (!label) throw new Error('Enter a type name.');
  const id = slugifyTypeId(label, '');
  if (!id) throw new Error('Enter a valid type name.');
  if (RESERVED_SYSTEM_ALIASES.has(id)) {
    throw new Error(`“${label}” is already a System type. Choose a different name.`);
  }
  const cleanGroups = normalizeGroups(groups, 'General');
  return {
    id,
    label,
    shortLabel: label,
    category: 'client',
    builtin: false,
    groups: cleanGroups,
  };
}

export async function saveClientTypeToSystem(def) {
  const clean = normalizeClientType({ ...def, scope: 'system', builtin: false }, 'system');
  if (!clean) throw new Error('Invalid client type definition.');
  systemClientTypes = mergeClientTypeLists(systemClientTypes, [clean], 'system');
  writeStorageList(SYSTEM_STORAGE_KEY, systemClientTypes);
  emitChange();
  try {
    const res = await fetch(SYSTEM_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(clean),
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.client_types)) {
        systemClientTypes = data.client_types.map(t => normalizeClientType(t, 'system')).filter(Boolean);
        writeStorageList(SYSTEM_STORAGE_KEY, systemClientTypes);
        emitChange();
      }
    }
  } catch {
    // localStorage keeps the saved type available offline/before server restart
  }
  return getObjectType(clean.id) || clean;
}

export async function saveClientTypeToProject(sceneId, def) {
  const clean = normalizeClientType({ ...def, scope: 'project', builtin: false }, 'project');
  if (!clean) throw new Error('Invalid client type definition.');
  const targetId = sceneId || activeProjectId;
  if (targetId && targetId === activeProjectId) {
    projectClientTypes = mergeClientTypeLists(projectClientTypes, [clean], 'project');
    writeStorageList(PROJECT_STORAGE_PREFIX + targetId, projectClientTypes);
  } else if (targetId) {
    const existing = readStorageList(PROJECT_STORAGE_PREFIX + targetId);
    const merged = mergeClientTypeLists(existing, [clean], 'project');
    writeStorageList(PROJECT_STORAGE_PREFIX + targetId, merged);
  } else {
    projectClientTypes = mergeClientTypeLists(projectClientTypes, [clean], 'project');
  }
  emitChange();
  if (targetId) {
    try {
      const res = await fetch(`/api/imported-scenes/${encodeURIComponent(targetId)}/client-types`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(clean),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.client_types) && targetId === activeProjectId) {
          projectClientTypes = data.client_types.map(t => normalizeClientType(t, 'project')).filter(Boolean);
          writeStorageList(PROJECT_STORAGE_PREFIX + targetId, projectClientTypes);
          emitChange();
        }
      }
    } catch {
      // localStorage fallback already updated
    }
  }
  return getObjectType(clean.id) || clean;
}

export async function deleteCustomClientType(typeId, { scope = 'system', sceneId = null } = {}) {
  const id = slugifyTypeId(typeId, '');
  if (!id) return false;
  if (scope === 'project') {
    const targetId = sceneId || activeProjectId;
    projectClientTypes = projectClientTypes.filter(t => t.id !== id);
    if (targetId) {
      writeStorageList(PROJECT_STORAGE_PREFIX + targetId, projectClientTypes);
      try {
        await fetch(`/api/imported-scenes/${encodeURIComponent(targetId)}/client-types/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        });
      } catch {
        // ignore
      }
    }
    emitChange();
    return true;
  }
  systemClientTypes = systemClientTypes.filter(t => t.id !== id);
  writeStorageList(SYSTEM_STORAGE_KEY, systemClientTypes);
  emitChange();
  try {
    await fetch(`${SYSTEM_ENDPOINT}/${encodeURIComponent(id)}`, { method: 'DELETE' });
  } catch {
    // ignore
  }
  return true;
}

export function buildTypeSelectOptions(selectEl, { includeAll = false, allLabel = 'All types', selected = '' } = {}) {
  if (!selectEl) return;
  const frag = document.createDocumentFragment();
  if (includeAll) {
    frag.append(new Option(allLabel, ''));
  }
  const sysGroup = document.createElement('optgroup');
  sysGroup.label = SYSTEM_CATEGORY_LABEL;
  for (const t of SYSTEM_TYPES) {
    sysGroup.append(new Option(t.label, t.id));
  }
  frag.append(sysGroup);

  const clientGroup = document.createElement('optgroup');
  clientGroup.label = CLIENT_CATEGORY_LABEL;
  for (const t of getClientTypes()) {
    const suffix = t.scope === 'project' ? ' (project)' : t.scope === 'system' ? ' (custom)' : '';
    clientGroup.append(new Option(t.label + suffix, t.id));
  }
  frag.append(clientGroup);

  selectEl.replaceChildren(frag);
  if (selected && [...selectEl.options].some(o => o.value === selected)) {
    selectEl.value = selected;
  }
}

export function buildGroupOptions(role) {
  return getTypeGroups(role).map(([id, name]) => new Option(name, id));
}
