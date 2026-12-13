"""The 3ds Max side of the plugin: the scene, the selection and the bake (pymxs).

Everything that touches 3ds Max is here; the window (ui.py) only calls these methods. The floors
are kept in the .max file itself (app data on the scene root), so they come back with the file.

The bake of a floor (bake_floor), in layers:
  1. scan: the floor's objects, its units (the groups inside the floor group) and its lamps (the
     lights that belong to one of its objects: a child of it, in a small group with it, or named
     after it); lights that belong to no lamp go into the base light, with a warning;
  2. each object gets a temporary Unwrap UVW on map channel 66 (flatten mapping) for the whole
     bake, so all its maps and light layers share one layout; its triangles and UVs are read once;
  3. the renders (model.plan), each for a chunk of objects of the same map size, so the renderer
     reads the scene once for many objects: per unit the room with the movable objects hidden (no
     shadow of them stays behind when they are moved) and then the movables; every chosen map,
     the lamps' lights off (the base light); then per lamp its light alone, at half the size, for
     the objects of its unit; then each movable's soft contact shadow on a card under it;
  4. each finished render is kept on disk (the store): a stopped or crashed bake goes on from the
     last finished render; maps are read from disk only when the .ert file is written;
  5. the scene is put back as it was (lights, environment, hidden objects, modifiers, selection).

The renderer's passes and time are limited (Quality) for every render, and 3ds Max's bitmaps are
freed after each one: the first plugin let Corona refine one object for ever and filled the memory.
"""
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import time

from pymxs import runtime as rt
import pymxs

from . import ert_format as ERT
from .model import FILE_GROUP, QUALITY, ObjectRef, Floor, find_units, layer_size, link_lights, map_size, plan
from .renderers import ELEMENTS, FAMILY_NAMES, HDR, available, element_for, family

APPDATA_ID = 0x52414552          # "RAER": the floors, on the scene root
BAKE_CHANNEL = 66                 # a map channel no material uses: the bake UVs only
VERSION = '2.0.0'

MXS = r'''
global raErtMetre = 1.0
global raErtHasClass
fn raErtHasClass n = (
  local c = try (execute n) catch undefined
  if c != undefined and classOf c == MAXClass then true
  else (
    local want = toLower n, hit = false
    for cls in BakeElement.classes while not hit do (if toLower (cls as string) == want do hit = true)
    if not hit do for cls in textureMap.classes while not hit do (if toLower (cls as string) == want do hit = true)
    hit
  )
)

global raErtArea
fn raErtArea node = (
  local m = snapshotAsMesh node, a = 0.0
  for f = 1 to m.numFaces do a += meshop.getFaceArea m f
  delete m
  a
)

global raErtUnwrap
fn raErtUnwrap node ch = (
  max modify mode
  select node
  local m = Unwrap_UVW()
  m.name = "RoadAgentERT unwrap"
  addModifier node m
  modPanel.setCurrentObject m
  m.setMapChannel ch
  m.flattenMap 66.0 #() 0.02 true 0 true true
  m
)

global raErtBake
fn raErtBake node elems size outDir base ch = (
  local bp = node.INodeBakeProperties, files = #(), wasCancelled = false
  bp.removeAllBakeElements()
  for e in elems do (
    local el = (execute e[2])()
    if e[3] != "" do (
      local t = (execute e[3])()
      try (el.texmap = t) catch (try (el.texture = t) catch ())
    )
    local f = outDir + base + "_" + e[1] + ".png"
    el.outputSzX = size
    el.outputSzY = size
    el.fileType = f
    el.fileName = filenameFromPath f
    try (el.filterOn = true) catch ()
    try (el.shadowsOn = true) catch ()
    el.enabled = true
    bp.addBakeElement el
    append files f
  )
  bp.bakeEnabled = true
  bp.bakeChannel = ch
  bp.nDilations = 4
  try (node.INodeBakeProjProperties.enabled = false) catch ()
  select node
  render rendertype:#bakeSelected vfb:off progressBar:true outputSize:[size, size] cancelled:&wasCancelled
  bp.removeAllBakeElements()
  bp.bakeEnabled = false
  #(files, wasCancelled)
)

global raErtMeshDump
fn raErtMeshDump node ch = (
  local m = snapshotAsMesh node
  local nf = m.numFaces, pos = #(), uv = #()
  if nf > 0 do (pos[nf * 9] = 0.0; uv[nf * 6] = 0.0)
  local hasMap = meshop.getMapSupport m ch
  for f = 1 to nf do (
    local fv = getFace m f
    local tf = if hasMap then meshop.getMapFace m ch f else [1, 1, 1]
    for k = 1 to 3 do (
      local p = getVert m fv[k]
      local i = (f - 1) * 9 + (k - 1) * 3
      pos[i + 1] = p.x; pos[i + 2] = p.y; pos[i + 3] = p.z
      local t = if hasMap then meshop.getMapVert m ch tf[k] else [0, 0, 0]
      local j = (f - 1) * 6 + (k - 1) * 2
      uv[j + 1] = t.x; uv[j + 2] = t.y
    )
  )
  delete m
  #(pos, uv)
)
global raErtGroups
fn raErtGroups node = (
  local out = #(), p = node.parent
  while p != undefined do (if isGroupHead p do insertItem #(p.handle, p.name) out 1; p = p.parent)
  out
)

global raErtWalk
fn raErtWalk n out = (for c in n.children do (if superClassOf c == GeometryClass do append out c.handle; raErtWalk c out); out)

global raErtMembers
fn raErtMembers h = (local g = maxOps.getNodeByHandle h; if g == undefined then #() else raErtWalk g #())

global raErtLights
fn raErtLights = (
  local out = #()
  for l in lights where superClassOf l == light do (
    local on = try (l.on) catch (try (l.enabled) catch true)
    local parents = #(), p = l.parent
    while p != undefined do (append parents p.handle; p = p.parent)
    append out #(l.handle, l.name, on == true, parents, raErtGroups l)
  )
  out
)

global raErtLightOn
fn raErtLightOn h v = (local l = maxOps.getNodeByHandle h; if l != undefined do (try (l.on = v) catch (try (l.enabled = v) catch ())); ok)

global raErtHide
fn raErtHide handles = (
  local out = #()
  for h in handles do (local n = maxOps.getNodeByHandle h; if n != undefined and not n.isHidden do (n.isHidden = true; append out h))
  out
)

global raErtHideAllBut
fn raErtHideAllBut keep = (
  local out = #()
  for n in geometry where not n.isHidden and findItem keep n.handle == 0 do (n.isHidden = true; append out n.handle)
  out
)

global raErtShow
fn raErtShow handles = (for h in handles do (local n = maxOps.getNodeByHandle h; if n != undefined do n.isHidden = false); ok)

global raErtBox
fn raErtBox node = (local b = nodeGetBoundingBox node (matrix3 1); #(b[1].x, b[1].y, b[1].z, b[2].x, b[2].y, b[2].z))

global raErtElement
fn raErtElement e size f radius = (
  local el = (execute e[2])()
  if e[3] != "" do (
    local t = (execute e[3])()
    if radius > 0 do (try (t.radius = radius) catch (); try (t.distance = radius) catch ())
    try (el.texmap = t) catch (try (el.texture = t) catch ())
  )
  if radius > 0 do (try (el.maxDistance = radius) catch (); try (el.distance = radius) catch (); try (el.radius = radius) catch ())
  el.outputSzX = size
  el.outputSzY = size
  el.fileType = f
  el.fileName = filenameFromPath f
  try (el.filterOn = true) catch ()
  try (el.shadowsOn = true) catch ()
  el.enabled = true
  el
)

global raErtBakeMany
fn raErtBakeMany handles elems size outDir bases ch = (
  local files = #(), nodes = #(), wasCancelled = false
  for i = 1 to handles.count do (
    local node = maxOps.getNodeByHandle handles[i]
    local bp = node.INodeBakeProperties, own = #()
    bp.removeAllBakeElements()
    for e in elems do (
      local f = outDir + bases[i] + "_" + e[1] + e[4]
      bp.addBakeElement (raErtElement e size f 0.0)
      append own f
    )
    bp.bakeEnabled = true
    bp.bakeChannel = ch
    bp.nDilations = 4
    try (node.INodeBakeProjProperties.enabled = false) catch ()
    append files own
    append nodes node
  )
  select nodes
  render rendertype:#bakeSelected vfb:off progressBar:true outputSize:[size, size] cancelled:&wasCancelled
  for node in nodes do (node.INodeBakeProperties.removeAllBakeElements(); node.INodeBakeProperties.bakeEnabled = false)
  freeSceneBitmaps()
  gc light:true
  #(files, wasCancelled)
)

global raErtCard
fn raErtCard h e size f = (
  local node = maxOps.getNodeByHandle h, b = nodeGetBoundingBox node (matrix3 1), lo = b[1], hi = b[2]
  local r = amin #(amax #((hi.z - lo.z) * 0.35, 0.05 / raErtMetre), 0.6 / raErtMetre)
  local w = (hi.x - lo.x) + 3 * r, l = (hi.y - lo.y) + 3 * r, cx = (lo.x + hi.x) / 2, cy = (lo.y + hi.y) / 2
  local pl = Plane length:l width:w lengthsegs:1 widthsegs:1 pos:[cx, cy, lo.z] mapcoords:true
  pl.name = "RoadAgentERT card"
  pl.material = StandardMaterial diffuse:white
  local hidden = raErtHideAllBut #(h, pl.handle), wasCancelled = false
  local bp = pl.INodeBakeProperties
  bp.removeAllBakeElements()
  bp.addBakeElement (raErtElement e size f r)
  bp.bakeEnabled = true
  bp.bakeChannel = 1
  bp.nDilations = 2
  select pl
  try (render rendertype:#bakeSelected vfb:off progressBar:true outputSize:[size, size] cancelled:&wasCancelled) catch ()
  raErtShow hidden
  delete pl
  freeSceneBitmaps()
  gc light:true
  #(f, wasCancelled, #(cx - w / 2, cy - l / 2, cx + w / 2, cy + l / 2, lo.z))
)
'''

UNITS = {'inches': .0254, 'feet': .3048, 'miles': 1609.344, 'millimeters': .001, 'centimeters': .01, 'meters': 1.0, 'kilometers': 1000.0}


class BakeError(Exception):
    pass


class Cancelled(Exception):
    pass


def safe_name(name):
    return re.sub(r'[^A-Za-z0-9_.-]+', '_', name)[:80] or 'object'


class MaxHost(object):
    def __init__(self):
        rt.execute(MXS)

    # ------------------------------------------------------------ the scene
    def renderer(self):
        cls = str(rt.classOf(rt.renderers.current))
        fam = family(cls)
        label = FAMILY_NAMES.get(fam) or cls.replace('_', ' ')
        version = re.search(r'(\d+(?:[._]\d+)?)', cls) if fam in ('vray', 'corona') else None
        return fam, (label + (' ' + version.group(1).replace('_', '.') if version else ''))

    def available_maps(self):
        fam, _ = self.renderer()
        return available(fam, lambda name: bool(rt.raErtHasClass(name)))

    def scene_name(self):
        return str(rt.maxFileName) or 'Untitled'

    def meters_per_unit(self):
        kind = str(rt.units.SystemType).lower().strip('#')
        return UNITS.get(kind, 1.0) * float(rt.units.SystemScale)

    def selection(self):
        out = []
        for n in rt.selection:
            if rt.superClassOf(n) == rt.GeometryClass and not rt.isKindOf(n, rt.TargetObject):
                out.append(ObjectRef(n.handle, n.name))
        return out

    def node(self, ref):
        n = rt.maxOps.getNodeByHandle(ref.handle)
        if n is not None and rt.isValidNode(n):
            return n
        n = rt.getNodeByName(ref.name)
        return n if n is not None and rt.isValidNode(n) else None

    def alive(self, ref):
        n = self.node(ref)
        if n is None:
            return None
        ref.handle = int(n.handle)
        return str(n.name)

    def select(self, refs):
        nodes = [n for n in (self.node(r) for r in refs) if n is not None]
        rt.clearSelection()
        if nodes:
            rt.select(nodes)
        rt.redrawViews()

    def load_state(self):
        text = rt.getAppData(rt.rootNode, APPDATA_ID)
        return str(text) if text else ''

    def save_state(self, text):
        rt.setAppData(rt.rootNode, APPDATA_ID, text)

    def on_scene_change(self, callback, renderer_changed=None):
        """callback() when another file is opened, a new scene started or the scene reset;
        renderer_changed() when the renderer is changed (the window shows what it can bake)."""
        ids = []
        events = [(e, callback) for e in ('filePostOpen', 'systemPostNew', 'systemPostReset')]
        if renderer_changed:
            events.append(('postRendererChange', renderer_changed))
        for event, handler in events:
            ident = rt.Name('RoadAgentERT_' + event)
            rt.callbacks.removeScripts(id=ident)
            rt.callbacks.addScript(rt.Name(event), handler, id=ident)
            ids.append(ident)
        return lambda: [rt.callbacks.removeScripts(id=i) for i in ids]

    def output_folder(self, floor):
        base = os.path.join(tempfile.gettempdir(), 'RoadAgentERT', safe_name(os.path.splitext(self.scene_name())[0]), 'floor-%02d' % floor.number)
        os.makedirs(base, exist_ok=True)
        return base

    # ------------------------------------------------------------ units and lamps
    def scan_floor(self, floor):
        """The floor's objects, units and lamps as the bake will see them (no render).
        -> {'items': [{'handle', 'name', 'group', 'movable', 'unit'}], 'floor_group', 'units', 'lamps',
            'loose': [light names], 'skipped': [object names], 'warnings': [text]}"""
        items, skipped, records = [], [], []
        for group, ref in floor.objects():
            node = self.node(ref)
            if node is None or rt.superClassOf(node) != rt.GeometryClass:
                skipped.append(ref.name)
                continue
            chain = [(int(g[0]), str(g[1])) for g in rt.raErtGroups(node)]
            records.append({'handle': int(node.handle), 'name': str(node.name), 'groups': chain})
            items.append({'handle': int(node.handle), 'name': str(node.name), 'group': group, 'movable': group == 'movables'})
        floor_group, units, unit_of = find_units(records)
        for item in items:
            item['unit'] = unit_of.get(item['handle'])
        lights = []
        for l in rt.raErtLights():
            lights.append({'handle': int(l[0]), 'name': str(l[1]), 'on': bool(l[2]), 'parents': [int(p) for p in l[3]],
                           'groups': [(int(g[0]), str(g[1])) for g in l[4]]})
        heads = {g[0] for l in lights for g in l['groups']}
        members = {h: [int(m) for m in rt.raErtMembers(h)] for h in heads}
        names = {i['handle']: i['name'] for i in items}
        lamps, loose = link_lights(lights, names, unit_of, floor_group, [u['handle'] for u in units], members)
        light_names = {l['handle']: l['name'] for l in lights}
        unit_names = {u['id']: u['name'] for u in units}
        for lamp in lamps:
            lamp['object_names'] = [names[h] for h in lamp['objects']]
            lamp['light_names'] = [light_names[h] for h in lamp['lights']]
        in_floor = [l for l in loose if floor_group and any(g[0] == floor_group[0] for g in l['groups'])]
        outside = [l for l in loose if l not in in_floor]
        warnings = ['%s belongs to no lamp: it is baked into the base light (it can\'t be switched in Road Agent). Make it a child of its lamp, group it with the lamp or name it after the lamp.' % l['name'] for l in in_floor]
        if outside:
            warnings.append('%d light%s outside the floor\'s groups (%s) light%s the base layer: always on in Road Agent.' % (len(outside), '' if len(outside) == 1 else 's', ', '.join(l['name'] for l in outside[:4]) + (' …' if len(outside) > 4 else ''), 's' if len(outside) == 1 else ''))
        if not units:
            warnings.append('No units were found: the floor\'s objects are not in groups inside one floor group. The floor is baked as one.')
        return {'items': items, 'floor_group': floor_group, 'units': units, 'unit_names': unit_names, 'lamps': lamps,
                'loose': [l['name'] for l in in_floor], 'skipped': skipped, 'warnings': warnings}

    # ------------------------------------------------------------ the renderer's limits
    LIMITS = {
        'vray': lambda q: [('progressive_max_render_time', q['minutes']), ('progressive_noise_threshold', q['noise'] / 4.0)],
        'corona': lambda q: [('progressive_passLimit', q['passes']), ('progressive_timeLimit', int(q['minutes'] * 60000)),
                             ('adaptivity_targetError', q['noise'] * 100.0), ('progressive_noiseLevelLimit', q['noise'] * 100.0)],
    }

    def _limit(self, quality):
        """Sets the renderer's pass and time limits for the bake -> what to put back."""
        fam, _ = self.renderer()
        saved = []
        for prop, value in self.LIMITS.get(fam, lambda q: [])(QUALITY.get(quality, QUALITY['good'])):
            try:
                old = rt.getProperty(rt.renderers.current, rt.Name(prop))
                rt.setProperty(rt.renderers.current, rt.Name(prop), value)
                saved.append((prop, old))
            except Exception:
                pass
        return saved

    def _unlimit(self, saved):
        for prop, old in saved:
            try:
                rt.setProperty(rt.renderers.current, rt.Name(prop), old)
            except Exception:
                pass

    def _environment(self, on, saved=None):
        """The sky and environment off (a lamp's light alone) -> what to put back."""
        if on:
            for key, value in (saved or {}).items():
                try:
                    if key == 'env':
                        rt.useEnvironmentMap = value
                    elif key == 'bg':
                        rt.backgroundColor = value
                    else:
                        rt.setProperty(rt.renderers.current, rt.Name(key), value)
                except Exception:
                    pass
            return None
        saved = {'env': rt.useEnvironmentMap, 'bg': rt.backgroundColor}
        rt.useEnvironmentMap = False
        rt.backgroundColor = rt.color(0, 0, 0)
        for prop in ('environment_gi_on', 'environment_rr_on', 'environment_refract_on', 'environment_secondaryMatte_on'):
            try:
                saved[prop] = rt.getProperty(rt.renderers.current, rt.Name(prop))
                rt.setProperty(rt.renderers.current, rt.Name(prop), False)
            except Exception:
                pass
        return saved

    # ------------------------------------------------------------ the bake
    def bake_floor(self, floor, maps, detail, report=lambda *a: None, stop=lambda: False, quality='good', store=None):
        """Bakes one floor's objects into its .ert file. report(done, total, text) after each step;
        stop() -> True ends it (Cancelled). store: a folder that keeps finished renders (a stopped or
        crashed bake goes on from there; default: the floor's output folder). Returns (path, skipped)."""
        fam, label = self.renderer()
        allowed = self.available_maps()
        kinds = [m for m in maps if allowed.get(m) is None]
        if not ELEMENTS.get(fam) or not kinds:
            reason = next((allowed[m] for m in maps if allowed.get(m)), None)
            raise BakeError(reason or 'Choose at least one map to bake.')
        has = lambda name: bool(rt.raErtHasClass(name))
        elements = []
        for kind in kinds:
            cls, tex = element_for(fam, kind, has)
            elements.append([kind, cls, tex, '.hdr' if kind in HDR else '.png'])
        light_element = next((e for e in elements if e[0] == 'light'), None)
        ao = element_for(fam, 'ambient_occlusion', has)
        card_element = ['shadow', ao[0], ao[1], '.png'] if ao else None
        folder = self.output_folder(floor)
        store = store or os.path.join(folder, 'store')
        os.makedirs(store, exist_ok=True)
        out_dir = store.replace('\\', '/') + '/'
        scale = self.meters_per_unit()
        rt.raErtMetre = scale
        scan = self.scan_floor(floor)
        items = scan['items']
        if not items:
            raise BakeError('Nothing on this floor could be baked (no geometry objects).')
        lamps = scan['lamps'] if light_element else []
        warnings = list(scan['warnings'])
        if scan['lamps'] and not light_element:
            warnings.append('%d lamp%s found, but "Light in layers" is not baked: the lamps can\'t be switched.' % (len(scan['lamps']), '' if len(scan['lamps']) == 1 else 's'))
        if any(i['movable'] for i in items) and not card_element:
            warnings.append('This renderer can\'t bake ambient occlusion: the movable objects get no shadow of their own.')
        settings = json.dumps([VERSION, kinds, detail, quality, fam, [(i['handle'], i['name'], i['unit'], i['movable']) for i in items],
                               [(l['id'], l['lights'], l['objects']) for l in lamps]], sort_keys=True)
        done = self._open_store(store, settings)
        keep_selection = list(rt.selection)
        keep_mode = rt.getCommandPanelTaskMode()
        modifiers, hidden, saved_lights, limits = [], [], [], []
        by_handle = {i['handle']: i for i in items}
        try:
            with pymxs.undo(False):
                limits = self._limit(quality)
                # one layout per object for the whole bake: its triangles and UVs, read once
                report(0, 1, 'Preparing %d objects' % len(items))
                for k, item in enumerate(items):
                    if stop():
                        raise Cancelled()
                    node = rt.maxOps.getNodeByHandle(item['handle'])
                    area = float(rt.raErtArea(node)) * scale * scale
                    if area <= 0:
                        scan['skipped'].append(item['name'])
                        item['skip'] = True
                        continue
                    item['size'] = map_size(area, detail)
                    modifiers.append((node, rt.raErtUnwrap(node, BAKE_CHANNEL)))
                    dump = rt.raErtMeshDump(node, BAKE_CHANNEL)
                    raw, uvs = list(dump[0]), [float(v) for v in dump[1]]
                    positions = []
                    for j in range(0, len(raw), 3):
                        x, y, z = float(raw[j]), float(raw[j + 1]), float(raw[j + 2])
                        positions.extend((x * scale, z * scale, -y * scale))
                    item['geometry'] = os.path.join(store, 'geometry-%d.bin' % item['handle'])
                    packed = ERT.pack_geometry(positions, uvs)
                    digest = hashlib.sha256(packed).hexdigest()
                    if done.get('geometry-%d' % item['handle']) != digest:
                        done = self._reset_store(store, settings, done) if any(k.startswith('geometry-') for k in done) and done.get('geometry-%d' % item['handle']) else done
                        with open(item['geometry'], 'wb') as f:
                            f.write(packed)
                        done['geometry-%d' % item['handle']] = digest
                        self._save_store(store, done)
                    item['triangles'] = len(positions) // 9
                    item['bounds'] = [[min(positions[0::3]), min(positions[1::3]), min(positions[2::3])], [max(positions[0::3]), max(positions[1::3]), max(positions[2::3])]]
                items = [i for i in items if not i.get('skip')]
                unit_boxes = {}
                for i in items:
                    if i['unit'] is not None:
                        b = unit_boxes.setdefault(i['unit'], [list(i['bounds'][0]), list(i['bounds'][1])])
                        for a in range(3):
                            b[0][a] = min(b[0][a], i['bounds'][0][a])
                            b[1][a] = max(b[1][a], i['bounds'][1][a])
                steps = [s for s in plan(items, lamps, unit_boxes) if s['kind'] != 'card' or card_element]
                lamp_by_id = {l['id']: l for l in lamps}
                lamp_lights = {h for l in lamps for h in l['lights']}
                saved_lights = [(int(l[0]), bool(l[2])) for l in rt.raErtLights()]
                movables = [i['handle'] for i in items if i['movable']]
                for n, step in enumerate(steps):
                    if stop():
                        raise Cancelled()
                    label_text = self._step_text(step, scan, lamp_by_id, by_handle)
                    report(n, len(steps), label_text)
                    if step['key'] in done:
                        continue
                    # the light setup of this step
                    if step['kind'] == 'lamp':
                        lamp = lamp_by_id[step['id']]
                        for h, _ in saved_lights:
                            rt.raErtLightOn(h, h in lamp['lights'])
                        env = self._environment(False)
                    else:
                        for h, on in saved_lights:
                            rt.raErtLightOn(h, on and h not in lamp_lights)
                        env = None
                    shown = rt.raErtHide(movables) if not step['movables'] else []
                    hidden = list(shown)
                    try:
                        files = self._render_step(step, by_handle, elements, light_element, card_element, out_dir, scale)
                    finally:
                        rt.raErtShow(hidden)
                        hidden = []
                        if env is not None:
                            self._environment(True, env)
                    done[step['key']] = files
                    self._save_store(store, done)
                report(len(steps), len(steps), '')
        finally:
            for h, on in saved_lights:
                try:
                    rt.raErtLightOn(h, on)
                except Exception:
                    pass
            if hidden:
                rt.raErtShow(hidden)
            for node, modifier in modifiers:
                try:
                    rt.deleteModifier(node, modifier)
                except Exception:
                    pass
            self._unlimit(limits)
            rt.clearSelection()
            if keep_selection:
                rt.select([n for n in keep_selection if rt.isValidNode(n)])
            rt.setCommandPanelTaskMode(keep_mode)
        return self._write(floor, scan, items, lamps, warnings, kinds, done, folder, label)

    def _step_text(self, step, scan, lamps, by_handle):
        where = scan['unit_names'].get(step['id']) if step['kind'] == 'base' else None
        first = by_handle[step['objects'][0]]['name'] if step['objects'] else ''
        if step['kind'] == 'lamp':
            return 'Light of %s · %s' % (lamps[step['id']]['name'], first)
        if step['kind'] == 'card':
            return 'Shadow of %s' % first
        return '%s%s' % ((where + ' · ') if where else '', first)

    def _render_step(self, step, by_handle, elements, light_element, card_element, out_dir, scale):
        """Renders one step (chunks of the same map size) -> {handle: {map: file}} (or the card)."""
        out = {}
        if step['kind'] == 'card':
            h = step['objects'][0]
            f = out_dir + 'card_%d.png' % h
            result = rt.raErtCard(h, card_element, min(512, max(128, by_handle[h]['size'])), f)
            if bool(result[1]):
                raise Cancelled()
            c = [float(v) for v in result[2]]
            if not os.path.exists(f):
                return {str(h): None}
            corners = [(c[0], c[1]), (c[2], c[1]), (c[2], c[3]), (c[0], c[3])]
            return {str(h): {'shadow': f, 'corners': [[x * scale, c[4] * scale, -y * scale] for x, y in corners]}}
        chosen = [light_element] if step['kind'] == 'lamp' else elements
        sizes = {}
        for h in step['objects']:
            size = by_handle[h]['size']
            sizes.setdefault(layer_size(size) if step['kind'] == 'lamp' else size, []).append(h)
        tag = step['key']
        for size, handles in sorted(sizes.items()):
            bases = ['%s_%d' % (tag, h) for h in handles]
            result = rt.raErtBakeMany(handles, chosen, size, out_dir, bases, BAKE_CHANNEL)
            if bool(result[1]):
                raise Cancelled()
            for h, files in zip(handles, result[0]):
                files = [str(f) for f in files]
                for e, f in zip(chosen, files):
                    if not os.path.exists(f):
                        raise BakeError('%s: 3ds Max wrote no %s map. Check the renderer\'s Render To Texture settings.' % (by_handle[h]['name'], e[0]))
                out[str(h)] = {e[0]: f for e, f in zip(chosen, files)}
        return out

    # the store: what is finished, kept beside the maps (store.json)
    def _open_store(self, store, settings):
        path = os.path.join(store, 'store.json')
        try:
            with open(path) as f:
                doc = json.load(f)
        except (OSError, ValueError):
            doc = {}
        if doc.get('settings') != settings:
            doc = {'settings': settings, 'done': {}}
            self._write_json(path, doc)
        return doc['done']

    def _reset_store(self, store, settings, done):
        """An object's layout changed since the stopped bake: start again."""
        fresh = {k: v for k, v in done.items() if k.startswith('geometry-')}
        self._write_json(os.path.join(store, 'store.json'), {'settings': settings, 'done': fresh})
        done.clear()
        done.update(fresh)
        return done

    def _save_store(self, store, done):
        path = os.path.join(store, 'store.json')
        try:
            with open(path) as f:
                settings = json.load(f).get('settings')
        except (OSError, ValueError):
            settings = None
        self._write_json(path, {'settings': settings, 'done': done})

    @staticmethod
    def _write_json(path, doc):
        with open(path + '.part', 'w') as f:
            json.dump(doc, f)
        os.replace(path + '.part', path)

    def _write(self, floor, scan, items, lamps, warnings, kinds, done, folder, label):
        writer = ERT.Writer(floor={'number': floor.number, 'name': floor.name},
                            generator={'name': 'Road Agent ERT for 3ds Max', 'version': VERSION, 'host': '3ds Max %s' % rt.maxVersion()[7] if hasattr(rt, 'maxVersion') else '3ds Max', 'renderer': label},
                            scene={'file': self.scene_name()}, maps=[k for k in kinds])
        for text in warnings:
            writer.warn(text)
        boxes = {}
        for i in items:
            if i['unit'] is not None:
                b = boxes.setdefault(i['unit'], [list(i['bounds'][0]), list(i['bounds'][1])])
                for a in range(3):
                    b[0][a] = min(b[0][a], i['bounds'][0][a])
                    b[1][a] = max(b[1][a], i['bounds'][1][a])
        for u in scan['units']:
            if u['id'] in boxes:
                writer.add_unit(u['id'], u['name'], boxes[u['id']])
        for l in lamps:
            writer.add_lamp(l['id'], l['name'], l['unit'] if l['unit'] in boxes else None, l['object_names'], l['light_names'], l['on'], l['how'])
        def read(path):
            with open(path, 'rb') as f:
                return f.read()
        for i in items:
            key = str(i['handle'])
            images, layers, shadow = {}, {}, None
            for step_key, files in done.items():
                if step_key.startswith('geometry-') or not isinstance(files, dict) or files.get(key) is None:
                    continue
                if step_key.startswith('base-'):
                    images.update({k: read(f) for k, f in files[key].items()})
                elif step_key.startswith('lamp-'):
                    lamp = step_key.split('-')[1]
                    layers[lamp] = read(files[key]['light'])
                elif step_key.startswith('card-'):
                    shadow = (read(files[key]['shadow']), files[key]['corners'])
            with open(i['geometry'], 'rb') as f:
                positions, uvs = ERT.unpack_geometry(f.read(), i['triangles'])
            try:
                writer.add_object(i['name'], FILE_GROUP[i['group']], list(positions), list(uvs), images, unit=i['unit'] if i['unit'] in boxes else None,
                                  layers=layers, movable=i['movable'], shadow=shadow)
            except ERT.ERTError as error:
                writer.warn('%s: %s' % (i['name'], error))
        if not writer.objects:
            raise BakeError('Nothing on this floor could be baked (no geometry objects).')
        path = os.path.join(folder, '%s.ert' % safe_name(floor.name))
        writer.write(path)
        return path, scan['skipped']

    # ------------------------------------------------------------ in the background
    def batch_program(self):
        """3ds Max's batch program (3dsmaxbatch.exe), or '' when this 3ds Max has none."""
        try:
            path = os.path.join(str(rt.getDir(rt.Name('maxroot'))), '3dsmaxbatch.exe')
        except Exception:
            return ''
        return path if os.path.exists(path) else ''

    def start_background(self, floors, maps, detail, quality):
        """Saves a copy of the scene and bakes it in 3ds Max's batch program, without a window: this
        3ds Max stays free and a crash there can't lose this scene. -> the job folder."""
        program = self.batch_program()
        if not program:
            raise BakeError('This 3ds Max has no batch program (3dsmaxbatch.exe): bake here instead.')
        job = os.path.join(tempfile.gettempdir(), 'RoadAgentERT', safe_name(os.path.splitext(self.scene_name())[0]), 'job')
        os.makedirs(job, exist_ok=True)
        for name in ('stop', 'progress.json'):
            try:
                os.remove(os.path.join(job, name))
            except OSError:
                pass
        scene = os.path.join(job, 'scene.max')
        rt.saveMaxFile(scene, clearNeedSaveFlag=False, useNewFile=False, quiet=True)
        here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        doc = {'floors': [dict(f.to_json(), output=self.output_folder(f)) for f in floors], 'maps': list(maps), 'detail': detail,
               'quality': quality, 'scene': self.scene_name(), 'started': time.time()}
        self._write_json(os.path.join(job, 'job.json'), doc)
        with open(os.path.join(job, 'run.py'), 'w') as f:
            f.write('import sys\nsys.path.insert(0, %r)\nfrom RoadAgentERT import batch\nbatch.run(%r)\n' % (here, job))
        with open(os.path.join(job, 'run.ms'), 'w') as f:
            f.write('python.ExecuteFile @"%s"\n' % os.path.join(job, 'run.py'))
        flags = getattr(subprocess, 'CREATE_NO_WINDOW', 0)
        process = subprocess.Popen([program, os.path.join(job, 'run.ms'), '-sceneFile', scene, '-listenerLog', os.path.join(job, 'listener.log')],
                                   cwd=job, creationflags=flags)
        self._write_json(os.path.join(job, 'pid.json'), {'pid': process.pid, 'started': time.time()})
        return job

    @staticmethod
    def job_state(job):
        """The background bake's progress.json (or {} before it starts) and whether it still runs."""
        try:
            with open(os.path.join(job, 'progress.json')) as f:
                state = json.load(f)
        except (OSError, ValueError):
            state = {}
        try:
            with open(os.path.join(job, 'pid.json')) as f:
                pid = json.load(f)['pid']
        except (OSError, ValueError, KeyError):
            pid = None
        state['alive'] = bool(pid) and pid_alive(pid)
        return state

    @staticmethod
    def stop_background(job, now=False):
        open(os.path.join(job, 'stop'), 'w').close()
        if now:
            try:
                with open(os.path.join(job, 'pid.json')) as f:
                    pid = json.load(f)['pid']
                if sys.platform == 'win32':
                    subprocess.call(['taskkill', '/PID', str(pid), '/T', '/F'], creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
                else:
                    os.kill(pid, 9)
            except Exception:
                pass


def pid_alive(pid):
    if sys.platform == 'win32':
        import ctypes
        handle = ctypes.windll.kernel32.OpenProcess(0x1000, False, int(pid))      # PROCESS_QUERY_LIMITED_INFORMATION
        if not handle:
            return False
        code = ctypes.c_ulong()
        ctypes.windll.kernel32.GetExitCodeProcess(handle, ctypes.byref(code))
        ctypes.windll.kernel32.CloseHandle(handle)
        return code.value == 259                                                   # STILL_ACTIVE
    try:
        os.kill(int(pid), 0)
        return True
    except OSError:
        return False
