"""The 3ds Max side of the plugin: the scene, the selection and the bake (pymxs).

Everything that touches 3ds Max is here; the window (ui.py) only calls these methods. The floors
are kept in the .max file itself (app data on the scene root), so they come back with the file.

The bake, per object of a floor:
  1. a temporary Unwrap UVW modifier lays the object's faces flat on map channel 66 (flatten
     mapping, as Render To Texture's automatic unwrap does);
  2. Render To Texture bakes the chosen maps for that object at its size (from its surface and the
     Detail), with the current renderer, lights and materials;
  3. its triangles and their channel 66 UVs are read (world space, in metres, y up), the modifier is
     taken off again and the scene is as it was;
  4. the maps and triangles go into the floor's .ert file (ert_format.py).
"""
import os
import re
import tempfile
import time

from pymxs import runtime as rt
import pymxs

from . import ert_format as ERT
from .model import ObjectRef, map_size
from .renderers import ELEMENTS, FAMILY_NAMES, available, family

APPDATA_ID = 0x52414552          # "RAER": the floors, on the scene root
BAKE_CHANNEL = 66                 # a map channel no material uses: the bake UVs only
VERSION = '1.0.0'

MXS = r'''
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

    # ------------------------------------------------------------ the bake
    def bake_floor(self, floor, maps, detail, report=lambda *a: None, stop=lambda: False):
        """Bakes one floor's objects into its .ert file. report(done, total, name) after each step;
        stop() -> True ends it (Cancelled). Returns (path, skipped names)."""
        fam, label = self.renderer()
        table = ELEMENTS.get(fam)
        allowed = self.available_maps()
        kinds = [m for m in maps if allowed.get(m) is None]
        if not table or not kinds:
            reason = next((allowed[m] for m in maps if allowed.get(m)), None)
            raise BakeError(reason or 'Choose at least one map to bake.')
        elements = []
        for kind in kinds:
            element = table[kind]
            elements.append([kind, element[0], element[1]] if isinstance(element, tuple) else [kind, element, ''])
        folder = self.output_folder(floor)
        out_dir = folder.replace('\\', '/') + '/'
        scale = self.meters_per_unit()
        writer = ERT.Writer(floor={'number': floor.number, 'name': floor.name},
                            generator={'name': 'Road Agent ERT for 3ds Max', 'version': VERSION, 'host': '3ds Max %s' % rt.maxVersion()[7] if hasattr(rt, 'maxVersion') else '3ds Max', 'renderer': label},
                            scene={'file': self.scene_name()}, maps=kinds)
        items = floor.objects()
        skipped = []
        keep_selection = list(rt.selection)
        keep_mode = rt.getCommandPanelTaskMode()
        try:
            with pymxs.undo(False):
                for i, (group, ref) in enumerate(items):
                    if stop():
                        raise Cancelled()
                    report(i, len(items), ref.name)
                    node = self.node(ref)
                    if node is None or rt.superClassOf(node) != rt.GeometryClass:
                        skipped.append(ref.name)
                        continue
                    area = float(rt.raErtArea(node)) * scale * scale
                    if area <= 0:
                        skipped.append(ref.name)
                        continue
                    size = map_size(area, detail)
                    modifier = rt.raErtUnwrap(node, BAKE_CHANNEL)
                    try:
                        result = rt.raErtBake(node, elements, size, out_dir, '%04d_%s' % (i, safe_name(ref.name)), BAKE_CHANNEL)
                        files, cancelled = [str(f) for f in result[0]], bool(result[1])
                        if cancelled:
                            raise Cancelled()
                        dump = rt.raErtMeshDump(node, BAKE_CHANNEL)
                        raw_positions, uvs = list(dump[0]), [float(v) for v in dump[1]]
                    finally:
                        try:
                            rt.deleteModifier(node, modifier)
                        except Exception:
                            pass
                    # 3ds Max world (z up, scene units) -> the file's space: metres, y up (x, z, -y)
                    positions = []
                    for k in range(0, len(raw_positions), 3):
                        x, y, z = float(raw_positions[k]), float(raw_positions[k + 1]), float(raw_positions[k + 2])
                        positions.extend((x * scale, z * scale, -y * scale))
                    images = {}
                    for kind, path in zip(kinds, files):
                        if not os.path.exists(path):
                            raise BakeError('%s: 3ds Max wrote no %s map. Check the renderer\'s Render To Texture settings.' % (ref.name, kind))
                        with open(path, 'rb') as f:
                            images[kind] = f.read()
                    writer.add_object(ref.name, group, positions, uvs, images)
                report(len(items), len(items), '')
        finally:
            rt.clearSelection()
            if keep_selection:
                rt.select([n for n in keep_selection if rt.isValidNode(n)])
            rt.setCommandPanelTaskMode(keep_mode)
        if not writer.objects:
            raise BakeError('Nothing on this floor could be baked (no geometry objects).')
        path = os.path.join(folder, '%s.ert' % safe_name(floor.name))
        writer.write(path)
        return path, skipped
