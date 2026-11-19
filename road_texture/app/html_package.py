"""Folder HTML exports (road-scene.html + ui/ + objects/) for linked Editor Toolkit projects.

Linking reads the whole folder into one scene state and one single-file viewer template, so the
toolkit works exactly as for single-file exports. Committing writes the edited scene back as a
folder package (new object files, a new manifest, the current viewer and libraries), so the
export keeps loading progressively. Mirrors planWebPackage/buildWebPackage in ui/web-package.js.
"""
import json
import re
import uuid
from pathlib import Path

from app.web_state import pack, unpack

LOADER = re.compile(r'<script\s+src=["\']ui/libraries\.js["\']\s*>\s*</script>\s*<script\s+src=["\']ui/package\.js["\']\s*>\s*</script>', re.I)
STYLESHEET = re.compile(r'<link\s+rel=["\']stylesheet["\']\s+href=["\']ui/styles\.css["\']\s*/?>', re.I)
VIEWER_PREFIX = "document.getElementById('road-libraries').textContent=JSON.stringify(window.__roadLibraries);\n"
PATCH_TRIANGLES, PATCH_OBJECTS = 120000, 16


def is_package(html):
    return bool(LOADER.search(html))


def _assignment(text, name):
    """The JSON value of `window.<name>=<json>` at the start of a package script, and where it ends."""
    prefix = 'window.' + name + '='
    start = text.find(prefix)
    if start < 0:
        raise ValueError('This folder export is incomplete: ' + name + ' is missing.')
    value, end = json.JSONDecoder().raw_decode(text, start + len(prefix))
    return value, end


def _read_resource(path):
    text = path.read_text(encoding='utf-8')
    head = 'window.__roadResource={header:'
    if not text.startswith(head):
        raise ValueError('Not a scene resource file: ' + path.name)
    decoder = json.JSONDecoder()
    header, at = decoder.raw_decode(text, len(head))
    if not text.startswith(',parts:', at):
        raise ValueError('Invalid scene resource file: ' + path.name)
    parts, _ = decoder.raw_decode(text, at + len(',parts:'))
    html = ''.join(f'<script id="road-payload-{i}" type="application/octet-stream">{part}</script>' for i, part in enumerate(parts))
    root = unpack(header, html)
    if root.get('format') != 'road-resource':
        raise ValueError('Invalid scene resource file: ' + path.name)
    return root.get('value')


def _write_resource(path, value):
    header, blocks = pack({'format': 'road-resource', 'value': value})
    parts = [m.group(1) for m in re.finditer(r'>([^<]*)</script>', blocks)]
    path.write_text('window.__roadResource={header:' + header + ',parts:[' + ','.join(json.dumps(p) for p in parts) + ']};', encoding='utf-8')
    return path.stat().st_size


def _inside(folder, relative):
    path = (folder / relative).resolve()
    if folder.resolve() not in path.parents:
        raise ValueError('A package file points outside its folder.')
    return path


def read_package(html_path):
    """(single-file viewer HTML with the full scene, package information) for a folder export."""
    html_path = Path(html_path)
    folder = html_path.parent
    html = html_path.read_text(encoding='utf-8-sig')
    if not is_package(html):
        raise ValueError('Not a folder HTML export.')
    for needed in ('ui/package.js', 'ui/libraries.js', 'ui/viewer.js', 'ui/styles.css'):
        if not (folder / needed).exists():
            raise ValueError('Keep the ui and objects folders beside road-scene.html (missing ' + needed + ').')
    package_text = (folder / 'ui/package.js').read_text(encoding='utf-8')
    manifest, _ = _assignment(package_text, '__roadPackage')
    libraries, _ = _assignment((folder / 'ui/libraries.js').read_text(encoding='utf-8'), '__roadLibraries')
    read = lambda relative: _read_resource(_inside(folder, relative))
    state = read(manifest['initial'])
    scene = state['scene']
    for record_id, record in manifest.get('resources', {}).items():
        kind = record['kind']
        value = read(record['path'])
        scene.setdefault(kind, []).append(value)
        if kind == 'geometries' and record.get('packed'):
            scene.setdefault('rtaMeshes', {})[value['userData']['rtaMesh']] = read(record['packed'])
    nodes = {}
    def index(node):
        nodes[node.get('uuid')] = node
        for child in node.get('children', []):
            index(child)
    index(scene['object'])
    for path in manifest.get('patches', []):
        for item in read(path):
            parent = nodes.get(item['parent'])
            if parent is None:
                raise ValueError('This folder export is incomplete: a patch has no parent.')
            parent.setdefault('children', []).append(item['object'])
            index(item['object'])
    for detail in manifest.get('details', []):
        state.setdefault(detail['kind'], {}).update(read(detail['path']))
    state.pop('progressivePackage', None)
    # One self-contained viewer document, as a single-file export.
    runtime = (folder / 'ui/viewer.js').read_text(encoding='utf-8')
    if runtime.startswith(VIEWER_PREFIX):
        runtime = runtime[len(VIEWER_PREFIX):]
    styles = (folder / 'ui/styles.css').read_text(encoding='utf-8')
    from app.html_projects import replace_block, script_json
    single = STYLESHEET.sub(lambda m: '<style>' + styles + '</style>', html, count=1)
    single = LOADER.sub(lambda m: '<script>' + runtime.replace('</script', '<\\/script') + '</script>', single, count=1)
    single = replace_block(single, 'road-libraries', script_json(libraries))
    header, payload = pack(state)
    match = re.search(r'<script\b[^>]*\bid=["\']road-scene["\'][^>]*>(.*?)</script\s*>', single, re.I | re.S)
    single = single[:match.start(1)] + header + single[match.end(1):]
    match = re.search(r'<script\b[^>]*\bid=["\']road-scene["\'][^>]*>.*?</script\s*>', single, re.I | re.S)
    single = single[:match.end()] + '\n' + payload + single[match.end():]
    info = {'files': sorted({record['path'] for record in manifest.get('resources', {}).values()} | {record['packed'] for record in manifest.get('resources', {}).values() if record.get('packed')}
                            | set(manifest.get('patches', [])) | {d['path'] for d in manifest.get('details', [])} | {manifest['initial']}),
            'selectableObjects': manifest.get('selectableObjects'), 'expectedBuildingCopies': manifest.get('expectedBuildingCopies', [])}
    return single, info


def _triangles(scene, geometry_id):
    geometry = next((g for g in scene.get('geometries', []) if g.get('uuid') == geometry_id), None) or {}
    packed = scene.get('rtaMeshes', {}).get((geometry.get('userData') or {}).get('rtaMesh'))
    data = geometry.get('data') or {}
    count = (packed or {}).get('indices') if isinstance((packed or {}).get('indices'), (int, float)) else None
    if count is None:
        count = len(((data.get('index') or {}).get('array')) or []) or len((((data.get('attributes') or {}).get('position') or {}).get('array')) or []) / 3
    return (count or 0) / 3


def plan(state):
    """Resources, patches and the initial state, as planWebPackage in ui/web-package.js."""
    scene = state['scene']
    resources = [(kind, value) for kind in ('images', 'textures', 'materials', 'geometries') for value in scene.get(kind, [])]
    patches, batch, triangles = [], [], 0
    def flush():
        nonlocal batch, triangles
        if batch:
            patches.append(batch)
        batch, triangles = [], 0
    def skeleton(node):
        nonlocal triangles
        if node.get('type') == 'SkinnedMesh':
            raise ValueError('Scenes with skinned animation are single-file exports.')
        copy = {**node, 'children': []}
        for child in node.get('children', []):
            if child.get('geometry'):
                n = _triangles(scene, child['geometry'])
                if triangles + n > PATCH_TRIANGLES:
                    flush()
                triangles += n
                batch.append({'parent': node.get('uuid'), 'object': child})
                if len(batch) >= PATCH_OBJECTS:
                    flush()
            else:
                copy['children'].append(skeleton(child))
        return copy
    root = skeleton(scene['object'])
    flush()
    initial = {**state, 'progressivePackage': True,
               'scene': {**scene, 'object': root, 'geometries': [], 'materials': [], 'textures': [], 'images': [], 'rtaMeshes': {}}}
    return resources, patches, initial


def write_package(html_path, state, template_html, client_html, backup):
    """Write the edited scene back as a folder package beside road-scene.html."""
    html_path = Path(html_path)
    folder = html_path.parent
    package_path = folder / 'ui/package.js'
    package_text = package_path.read_text(encoding='utf-8')
    old_manifest, end = _assignment(package_text, '__roadPackage')
    loader = package_text[end:]
    if backup and not (folder / 'ui/package.before-link.js').exists():
        # The original package stays usable: its manifest and object files are kept.
        (folder / 'ui/package.before-link.js').write_text(package_text, encoding='utf-8')
        html_path.with_name(html_path.stem + '.before-link' + html_path.suffix).write_bytes(html_path.read_bytes())
    resources, patches, initial = plan(state)
    revision = uuid.uuid4().hex[:8]
    (folder / 'objects').mkdir(exist_ok=True)
    serial, sizes = 0, {}
    def resource(value):
        nonlocal serial
        relative = f'objects/r{revision}-{serial}.js'
        serial += 1
        sizes[relative] = _write_resource(folder / relative, value)
        return relative
    manifest = {'cacheKey': str(uuid.uuid4()), 'sizes': sizes, 'resources': {}, 'patches': [], 'details': [],
                'selectableObjects': old_manifest.get('selectableObjects'), 'expectedBuildingCopies': old_manifest.get('expectedBuildingCopies', [])}
    rta = state['scene'].get('rtaMeshes', {})
    for kind, value in resources:
        record = {'kind': kind, 'path': resource(value)}
        if kind == 'geometries' and rta.get((value.get('userData') or {}).get('rtaMesh')):
            record['packed'] = resource(rta[value['userData']['rtaMesh']])
        manifest['resources'][kind + '/' + value['uuid']] = record
    for batch in patches:
        manifest['patches'].append(resource(batch))
    for kind in ('floorCatalog', 'floorImages', 'propertyImages'):
        values = initial.get(kind) or {}
        initial[kind] = {}
        for key, value in values.items():
            manifest['details'].append({'kind': kind, 'path': resource({key: value})})
    manifest['initial'] = resource(initial)
    # The viewer and libraries of the linked template (current live bridge, current runtime).
    from app.html_projects import block, script_json
    libraries = block(template_html, 'road-libraries')[1]
    runtime = re.search(r'<script>\s*(\(async function viewerRuntime\(\)[\s\S]*?)</script>', template_html)
    if not runtime:
        raise ValueError('The linked viewer has no runtime to write.')
    def atomic(path, text):
        temp = path.with_name(path.name + '.road-update.tmp')
        temp.write_text(text, encoding='utf-8')
        temp.replace(path)
    atomic(folder / 'ui/libraries.js', 'window.__roadLibraries=' + json.dumps(libraries, separators=(',', ':')) + ';')
    atomic(folder / 'ui/viewer.js', VIEWER_PREFIX + runtime.group(1).replace('<\\/script', '</script'))
    atomic(package_path, 'window.__roadPackage=' + json.dumps(manifest, separators=(',', ':')) + loader)
    atomic(html_path, client_html)
    # Remove object files that neither the new package nor the pre-link backup uses.
    keep = set(sizes)
    original = folder / 'ui/package.before-link.js'
    if original.exists():
        before, _ = _assignment(original.read_text(encoding='utf-8'), '__roadPackage')
        keep |= {r['path'] for r in before.get('resources', {}).values()} | {r['packed'] for r in before.get('resources', {}).values() if r.get('packed')}
        keep |= set(before.get('patches', [])) | {d['path'] for d in before.get('details', [])} | {before.get('initial')}
    for old in (folder / 'objects').glob('*.js'):
        if 'objects/' + old.name not in keep:
            old.unlink(missing_ok=True)
    return manifest
