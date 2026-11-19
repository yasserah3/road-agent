"""Linked generated HTML projects, revisioned scene/UI edits and original-file updates.

On disk, each project lives in workspace/html-projects/<id>/:

  project.json       metadata, UI edits and element inventory (small)
  state.json         the 3D scene snapshot (large; rewritten only when the scene changes)
  template.html      the export with its scene block emptied
  viewer.html        the full document served to viewers and written to the original
  drafts.json        unsaved Toolkit edits, shown live while the Toolkit is open
  project-info.json  what the project list shows, readable without opening the scene

Projects saved before state.json existed keep the scene inside project.json; they are
read as they are and split into the two files on their next save.
"""
from pathlib import Path
from html.parser import HTMLParser
import copy
import hashlib
import json
import re
import secrets
import shutil
import threading
import time
import uuid
import base64
from collections import OrderedDict
from app import ui_commands as UC
from app import button_actions as BA
from app import scene_edits as SE

ELEMENT_ID = r'[A-Za-z_][A-Za-z0-9_.:-]{0,120}'
# Drafts (unsaved Toolkit edits, including live drag mode) reach viewers only while a
# Toolkit window is polling this project. It polls every 1.5 s.
EDITOR_TIMEOUT_S = 8.0


def script_json(value):
    return json.dumps(value, separators=(',', ':')).replace('<', '\\u003c').replace('\u2028', '\\u2028').replace('\u2029', '\\u2029')


def block(html, identity, parse=True):
    match = re.search(r'<script\b[^>]*\bid=["\']' + re.escape(identity) + r'["\'][^>]*>(.*?)</script\s*>', html, re.I | re.S)
    if not match:
        raise ValueError('Choose an HTML scene exported by Road Agent (missing ' + identity + ').')
    value = json.loads(match[1]) if parse else None
    if parse and identity == 'road-scene' and isinstance(value,dict) and value.get('storage'):
        from app.web_state import unpack
        value = unpack(value,html)
    return match, value


def replace_block(html, identity, value):
    if identity == 'road-scene':
        from app.web_state import PAYLOAD_PATTERN
        html = PAYLOAD_PATTERN.sub('',html)
    match, _ = block(html, identity, parse=False)
    return html[:match.start(1)] + (value if isinstance(value, str) else script_json(value)) + html[match.end(1):]


def safe(identity):
    if not re.fullmatch('[a-f0-9]{12}', identity):
        raise ValueError('Invalid HTML project ID.')
    return identity


def committed_ui(ui):
    """The UI as saved in a file. Live drag editing belongs to an open Toolkit session only."""
    return {key: {field: v for field, v in value.items() if field != 'live'}
            for key, value in (ui or {}).items() if isinstance(value, dict)}


class Inventory(HTMLParser):
    def __init__(self, html):
        super().__init__(convert_charrefs=True)
        self.html = html
        self.offsets = [0]
        self.edits = []
        self.elements = []
        self.stack = []
        self.skip = 0
        # Identities already present (from an earlier link) must not be handed out again.
        self.used = set(re.findall(r'data-rta-ui=["\'](' + ELEMENT_ID + r')["\']', html))
        for m in re.finditer('\n', html):
            self.offsets.append(m.end())
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag in ('script', 'style'):
            self.skip += 1
        parent = next((s['section'] for s in reversed(self.stack) if s.get('section')), None)
        section = {'header': 'Header', 'footer': 'Footer', 'nav': 'Tabs', 'aside': 'Panels'}.get(tag, parent or 'Other')
        entry = {'tag': tag, 'section': section, 'text': ''}
        if tag not in ('area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr'):
            self.stack.append(entry)
        if self.skip or tag not in ('header', 'footer', 'nav', 'aside', 'section', 'button', 'label', 'h1', 'h2', 'h3', 'p', 'img', 'select', 'input', 'div', 'a'):
            return
        if attrs.get('id') in ('viewport', 'loading', 'floorHover') or attrs.get('data-road-internal') is not None:
            return
        identity = attrs.get('data-rta-ui') or attrs.get('id')
        if not identity:
            number = len(self.elements) + 1
            while 'ui_' + str(number) in self.used:
                number += 1
            identity = 'ui_' + str(number)
        if not re.fullmatch(ELEMENT_ID, identity):
            return
        self.used.add(identity)
        if 'data-rta-ui' not in attrs:
            pos = self.offsets[self.getpos()[0] - 1] + self.getpos()[1]
            raw = self.get_starttag_text()
            end = pos + len(raw) - (2 if raw.endswith('/>') else 1)
            self.edits.append((end, ' data-rta-ui="' + identity + '"'))
        kind = {'button': 'button', 'nav': 'tab', 'header': 'header', 'footer': 'footer', 'img': 'image', 'aside': 'panel', 'section': 'panel', 'div': 'panel'}.get(tag, 'label')
        entry.update(id=identity, kind=kind, label=attrs.get('aria-label') or attrs.get('alt') or attrs.get('title') or attrs.get('id') or tag)
        self.elements.append(entry)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        self.handle_endtag(tag)

    def handle_endtag(self, tag):
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i]['tag'] == tag:
                del self.stack[i:]
                break
        if tag in ('script', 'style'):
            self.skip = max(0, self.skip - 1)

    def handle_data(self, data):
        if self.skip:
            return
        for item in self.stack:
            if 'id' in item and len(item['text']) < 100:
                item['text'] += ' ' + data.strip()

    def result(self):
        # Join slices once. Inserting into the whole document per attribute copied a
        # large scene once per element, which made linking take tens of seconds.
        pieces, last = [], 0
        for offset, text in sorted(self.edits):
            pieces.append(self.html[last:offset])
            pieces.append(text)
            last = offset
        pieces.append(self.html[last:])
        html = ''.join(pieces)
        return html, [{**{k: v for k, v in e.items() if k != 'text'}, 'label': e['text'].strip()[:90] or e['label']} for e in self.elements]


STYLE_KEYS = {'width', 'height', 'left', 'top', 'right', 'bottom', 'fontSize', 'borderRadius', 'opacity', 'padding', 'gap', 'color', 'background',
              'borderColor', 'zIndex', 'minWidth', 'minHeight', 'maxWidth', 'maxHeight', 'boxSizing', 'display', 'alignItems', 'justifyContent',
              'flexWrap', 'flexDirection', 'fontWeight', 'textAlign', 'whiteSpace', 'lineHeight', 'letterSpacing', 'boxShadow', 'backdropFilter'}
KEYWORD_STYLES = {'boxSizing': ['border-box', 'content-box'], 'display': ['flex', 'grid', 'block', 'inline-flex'],
                  'alignItems': ['center', 'start', 'end', 'stretch', 'flex-start', 'flex-end'],
                  'justifyContent': ['center', 'flex-start', 'flex-end', 'space-between', 'start'],
                  'flexWrap': ['wrap', 'nowrap'], 'flexDirection': ['row', 'column'], 'textAlign': ['left', 'center', 'right'],
                  'whiteSpace': ['nowrap', 'normal'], 'boxShadow': ['none'], 'backdropFilter': ['none']}
ENTER_MOTIONS = (None, 'none', 'fade', 'down', 'up', 'left', 'right')


def clean_inventory(items):
    if not isinstance(items, list) or len(items) > 2000:
        raise ValueError('Invalid UI inventory.')
    out = {}
    for item in items:
        identity = str(item.get('id', ''))
        kind = item.get('kind')
        if not re.fullmatch(ELEMENT_ID, identity) or kind not in UC.KINDS:
            raise ValueError('Invalid UI element.')
        out[identity] = {'id': identity, 'kind': kind, 'tag': str(item.get('tag', 'div'))[:20], 'label': str(item.get('label', identity))[:160], 'section': str(item.get('section', 'Other'))[:30]}
    return list(out.values())


def clean_element(value):
    result = {}
    for key in ('id', 'kind', 'tag', 'label', 'text', 'image', 'parent', 'anchor', 'style', 'style_source', 'created', 'hidden', 'live', 'slider', 'action', 'motion', 'replace_motion', 'enter'):
        if key in value:
            result[key] = value[key]
    if result.get('style') not in (*UC.STYLES, None, 'original'):
        raise ValueError('Unknown UI style.')
    if result.get('anchor') not in (*UC.ANCHORS, None, ''):
        raise ValueError('Unknown UI anchor.')
    if 'image' in result and result['image'] and not re.match(r'^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$', result['image']):
        raise ValueError('Use an uploaded PNG, JPEG or WebP image.')
    if result.get('motion') not in (None, 'none', 'subtle', 'lift', 'glow', 'press'):
        raise ValueError('Choose a supported motion.')
    if result.get('enter') not in ENTER_MOTIONS:
        raise ValueError('Choose a supported entrance motion.')
    if 'replace_motion' in result and not isinstance(result['replace_motion'], bool):
        raise ValueError('Invalid motion replacement setting.')
    if 'slider' in result:
        result['slider'] = UC.slider_values(result['slider'])
    if 'action' in result:
        result['action'] = BA.validate(result['action'], partial=True)
    styles = {}
    for k, v in value.get('css', {}).items():
        if k not in STYLE_KEYS:
            raise ValueError('Unsupported style property: ' + k)
        v = str(v)
        if len(v) > 120 or any(c in v for c in ';{}<>') or 'url(' in v.lower():
            raise ValueError('Invalid style value.')
        if k in ('color', 'background', 'borderColor'):
            if not re.fullmatch(r'#[0-9a-fA-F]{3,8}|[a-zA-Z]+|rgba?\([\d., %]+\)', v):
                raise ValueError('Use a CSS colour, not a style declaration.')
        elif k in KEYWORD_STYLES:
            if v not in KEYWORD_STYLES[k]:
                raise ValueError('Invalid layout value.')
        elif k == 'padding' and re.fullmatch(r'\d+(\.\d+)?px( \d+(\.\d+)?px){1,3}', v):
            pass  # Two to four lengths, as CSS shorthand allows.
        else:
            if not re.fullmatch(r'-?\d+(\.\d+)?(px|%|vh|vw)?', v):
                raise ValueError('Use a numeric style value.')
            number = float(re.match(r'-?\d+(\.\d+)?', v)[0])
            if not -10000 <= number <= 10000:
                raise ValueError('Style value is out of range.')
        styles[k] = v
    result['css'] = styles
    return result


def _write_atomic(path, text):
    temp = path.with_name(path.name + '.' + uuid.uuid4().hex[:8] + '.tmp')
    temp.write_text(text, encoding='utf-8')
    temp.replace(path)


def _sha1(text):
    return hashlib.sha1(text.encode('utf-8')).hexdigest()


class ProjectStore:
    def __init__(self, root, ui):
        self.root = Path(root)
        self.root.mkdir(exist_ok=True)
        self.ui = Path(ui)
        self.lock = threading.RLock()
        self.selections = {}
        self.meta_cache = OrderedDict()     # id -> (project.json mtime, metadata without the scene)
        self.state_cache = OrderedDict()    # id -> (source key, scene)
        self.editors = {}                   # id -> when a Toolkit last polled it
        self.scene_drafts = {}
        self.scene_commits = {}

    # ---------------------------------------------------------------- reading
    def path(self, p):
        return self.root / p['id']

    def _meta(self, identity):
        path = self.root / safe(identity) / 'project.json'
        if not path.exists():
            raise ValueError('HTML project not found.')
        stamp = path.stat().st_mtime_ns
        cached = self.meta_cache.get(identity)
        if cached is None or cached[0] != stamp:
            data = json.loads(path.read_text(encoding='utf-8'))
            legacy = data.pop('state', None)
            if legacy is not None:
                # Saved before the scene had its own file; split on the next save.
                data['_legacy_state'] = True
                self._remember_state(identity, ('legacy', stamp), legacy)
            cached = (stamp, data)
            self.meta_cache[identity] = cached
        self.meta_cache.move_to_end(identity)
        while len(self.meta_cache) > 32:
            self.meta_cache.popitem(last=False)
        return cached

    def _remember_state(self, identity, key, state):
        self.state_cache[identity] = (key, state)
        self.state_cache.move_to_end(identity)
        while len(self.state_cache) > 2:
            self.state_cache.popitem(last=False)

    def _state(self, identity, stamp, meta):
        folder = self.root / identity
        if meta.get('_legacy_state'):
            key = ('legacy', stamp)
        else:
            path = folder / 'state.json'
            if not path.exists():
                raise ValueError('The scene of this HTML project is missing. Link the HTML again.')
            key = ('file', path.stat().st_mtime_ns)
        cached = self.state_cache.get(identity)
        if cached and cached[0] == key:
            self.state_cache.move_to_end(identity)
            return cached[1]
        if key[0] == 'legacy':
            state = json.loads((folder / 'project.json').read_text(encoding='utf-8'))['state']
        else:
            state = json.loads((folder / 'state.json').read_text(encoding='utf-8'))
        self._remember_state(identity, key, state)
        return state

    def load(self, identity, state=True):
        with self.lock:
            stamp, meta = self._meta(identity)
            result = {k: v for k, v in meta.items() if not k.startswith('_')}
            if state:
                result['state'] = self._state(identity, stamp, meta)
            draft = self.root / identity / 'drafts.json'
            if draft.exists():
                result['drafts'] = json.loads(draft.read_text(encoding='utf-8'))
            return result

    # ---------------------------------------------------------------- editor sessions
    def touch(self, identity):
        self.editors[identity] = time.monotonic()

    def editing(self, identity):
        return time.monotonic() - self.editors.get(identity, -1e9) < EDITOR_TIMEOUT_S

    # ---------------------------------------------------------------- writing
    def info(self, p):
        folder = self.path(p)
        viewer = folder / 'viewer.html'
        return {'id': p['id'], 'name': p['name'], 'kind': p.get('kind', 'unknown'), 'created': p.get('created'), 'updated': p.get('updated'),
                'bytes': viewer.stat().st_size if viewer.exists() else 0, 'original_linked': bool(p.get('original_path')),
                'source_sha1': p.get('source_sha1'), 'scene_sha1': p.get('scene_sha1')}

    def save(self, p, state_changed=True):
        folder = self.path(p)
        meta = {k: v for k, v in p.items() if k not in ('drafts', 'state')}
        if state_changed or not (folder / 'state.json').exists():
            _write_atomic(folder / 'state.json', json.dumps(p['state']))
        _write_atomic(folder / 'project.json', json.dumps(meta))
        _write_atomic(folder / 'project-info.json', json.dumps(self.info(p)))
        self.meta_cache[p['id']] = ((folder / 'project.json').stat().st_mtime_ns, meta)
        if 'state' in p:
            self._remember_state(p['id'], ('file', (folder / 'state.json').stat().st_mtime_ns), p['state'])

    def public(self, p, summary=False):
        out = {k: v for k, v in p.items() if k not in ('token', 'original_path') and not (summary and k == 'state')}
        if 'ui' in out:
            out['ui'] = committed_ui(out['ui'])
        out['original_linked'] = bool(p.get('original_path'))
        return out

    def document(self, p):
        html = (self.path(p) / 'template.html').read_text(encoding='utf-8')
        encoded_images = [image.get('url') for image in p['state'].get('scene', {}).get('images', [])]
        encoded_images.extend(p['state'].get('floorImages', {}).values())
        if any(isinstance(url, str) and url.startswith('data:image/ktx2;base64,') for url in encoded_images):
            libraries = block(html, 'road-libraries')[1]
            if not libraries.get('textureTranscoderJS'):
                libraries['textureCodecLicense'] = (self.ui / 'vendor/basis/LICENSE').read_text(encoding='utf-8')
                libraries['textureTranscoderJS'] = (self.ui / 'vendor/basis/basis_transcoder.js').read_text(encoding='utf-8')
                libraries['textureTranscoderWASM'] = base64.b64encode((self.ui / 'vendor/basis/basis_transcoder.wasm').read_bytes()).decode('ascii')
                html = replace_block(html, 'road-libraries', script_json(libraries))
        payload = ''
        if p.get('packed_state'):
            from app.web_state import pack
            scene,payload = pack(p['state'])
        else:scene = script_json(p['state'])
        html = replace_block(html, 'road-scene', scene)
        if payload:
            match,_ = block(html,'road-scene',parse=False)
            html = html[:match.end()] + '\n' + payload + html[match.end():]
        from app.web_state import fingerprint
        p['scene_sha1'] = fingerprint(scene,html)
        html = re.sub(r'<script\b[^>]*id=["\']road-project-(?:data|client)["\'][^>]*>.*?</script\s*>', '', html, flags=re.S | re.I)
        config = {'project': p['id'], 'base': p['base'], 'token': p['token'], 'scene_revision': p['scene_revision'], 'ui_revision': p['ui_revision'], 'ui': committed_ui(p['ui'])}
        script = ((self.ui / 'ui-design.js').read_text(encoding='utf-8').replace('export ', '') + '\n'
                  + (self.ui / 'ui-button-actions.js').read_text(encoding='utf-8').replace('export async function runButtonAction', 'async function runButtonAction') + '\n'
                  + (self.ui / 'scene-edit-state.js').read_text(encoding='utf-8').replace('export function ', 'function ') + '\n'
                  + (self.ui / 'html-live-client.js').read_text(encoding='utf-8'))
        addition = '<script id="road-project-data" type="application/json">' + script_json(config) + '</script><script id="road-project-client">' + script.replace('</script', '<\\/script') + '</script>'
        return html.replace('</body>', addition + '</body>')

    def persist(self, p, state_changed=True):
        html = self.document(p)
        (self.path(p) / 'viewer.html').write_text(html, encoding='utf-8')
        if p.get('original_path'):
            path = Path(p['original_path'])
            # The path was acquired only from the native picker, never an arbitrary API argument.
            if not path.exists():
                raise ValueError('The linked original HTML moved. Relink it before updating.')
            if p.get('package'):
                # A folder export stays a folder export: object files, manifest, viewer and
                # libraries are rewritten; the shell keeps loading them progressively.
                from app.html_package import write_package
                shell = path.read_text(encoding='utf-8-sig')
                shell = re.sub(r'<script\b[^>]*id=["\']road-project-(?:data|client)["\'][^>]*>.*?</script\s*>', '', shell, flags=re.S | re.I)
                client = ''.join(re.findall(r'<script\b[^>]*id=["\']road-project-(?:data|client)["\'][^>]*>.*?</script\s*>', html, flags=re.S | re.I))
                write_package(path, p['state'], html, shell.replace('</body>', client + '</body>'), p.get('backed_up') != str(path))
                p['backed_up'] = str(path)
            else:
                if p.get('backed_up') != str(path):
                    backup = path.with_name(path.stem + '.before-link' + path.suffix)
                    if not backup.exists():
                        backup.write_bytes(path.read_bytes())
                    p['backed_up'] = str(path)
                temp = path.with_name(path.name + '.road-update.tmp')
                temp.write_text(html, encoding='utf-8')
                temp.replace(path)
        p['updated'] = time.time()
        self.save(p, state_changed)
        return html

    # ---------------------------------------------------------------- linking
    def listing(self):
        out = []
        for path in self.root.glob('*/project.json'):
            info_path = path.with_name('project-info.json')
            info = json.loads(info_path.read_text(encoding='utf-8')) if info_path.exists() else {}
            if not info.get('id'):
                info = {'id': path.parent.name, 'name': json.loads(path.read_text(encoding='utf-8')).get('name', path.parent.name)}
            # Projects from before these fields were recorded: describe them from the files.
            viewer = path.with_name('viewer.html')
            info.setdefault('kind', 'unknown')
            info.setdefault('original_linked', False)
            info['created'] = info.get('created') or path.parent.stat().st_ctime
            info['updated'] = info.get('updated') or path.stat().st_mtime
            info['bytes'] = info.get('bytes') or (viewer.stat().st_size if viewer.exists() else 0)
            out.append(info)
        out.sort(key=lambda i: i['updated'], reverse=True)
        seen = {}
        for info in out:
            key = (info['name'].lower(), info.get('scene_sha1') or info.get('source_sha1') or info['name'].lower())
            info['older_duplicate'] = key in seen
            seen.setdefault(key, info['id'])
        return out

    def _find_reusable(self, kind, embedded, source_sha1, name, selection_path):
        """An existing project for the same file, so linking it again does not add another copy."""
        if kind == 'original' and embedded and (self.root / embedded / 'project.json').exists():
            meta = self._meta(embedded)[1]
            if meta.get('kind', 'unknown') in ('original', 'unknown'):
                return embedded
        for info in self.listing():
            if info.get('kind') != kind:
                continue
            if kind == 'original' and selection_path:
                # A desktop link names one file exactly: only that file's project matches.
                if info.get('original_linked') and self._meta(info['id'])[1].get('original_path') == str(selection_path):
                    return info['id']
                continue
            if kind == 'original' and info.get('original_linked'):
                continue
            if info.get('source_sha1') == source_sha1 and info['name'] == name:
                return info['id']
        return None

    def create(self, html, name, base, selection=None, kind='original', package=False):
        if selection and selection not in self.selections:
            raise ValueError('The original-file selection expired. Select the file again.')
        match, state = block(html, 'road-scene')
        if state.get('format') != 'road-agent-web':
            raise ValueError('Unsupported HTML scene format.')
        if not re.search(r'<script\b[^>]*\bid=["\']road-libraries["\']', html, re.I):
            raise ValueError('Choose an HTML scene exported by Road Agent (missing road-libraries).')
        from app.web_state import fingerprint
        source_sha1 = fingerprint(match[1],html)
        packed_state = bool(json.loads(match[1]).get('storage'))
        embedded = {}
        if re.search(r'<script\b[^>]*\bid=["\']road-project-data["\']', html, re.I):
            try:
                embedded = block(html, 'road-project-data')[1] or {}
            except ValueError:
                embedded = {}
        html, inventory = Inventory(html).result()
        template = replace_block(html, 'road-scene', '{}')
        del html
        original = self.selections.pop(selection, None) if selection else None
        name = name[:160]
        reuse = self._find_reusable(kind, str(embedded.get('project', '')), source_sha1, name, original)
        now = time.time()
        state_changed = True
        if reuse:
            p = self.load(reuse)
            p.pop('drafts', None)
            file_ui = committed_ui(embedded.get('ui')) if embedded.get('project') == reuse else None
            # The file wins unless it is older than the project (a save that never reached it).
            state_changed = source_sha1 not in (p.get('source_sha1'), p.get('scene_sha1'))
            if state_changed and int(embedded.get('scene_revision', p['scene_revision'])) >= p['scene_revision']:
                p['state'] = state
                p['scene_revision'] += 1
            else:
                state_changed = False
            if file_ui is not None and int(embedded.get('ui_revision', 0)) >= p['ui_revision'] and file_ui != p['ui']:
                p['ui'] = file_ui
                p['ui_revision'] += 1
            p.update(name=name, kind=kind, base=base.rstrip('/'), revision=p['revision'] + 1, source_sha1=source_sha1,
                     inventory=inventory, created=p.get('created') or now)
            if original:
                p['original_path'] = str(original)
            p['reused'] = True
        else:
            identity = uuid.uuid4().hex[:12]
            (self.root / identity).mkdir()
            p = {'id': identity, 'name': name, 'kind': kind, 'created': now, 'revision': 1, 'scene_revision': 1, 'ui_revision': 1,
                 'token': secrets.token_urlsafe(32), 'base': base.rstrip('/'), 'original_path': str(original) if original else None,
                 'source_sha1': source_sha1, 'state': state, 'ui': committed_ui(embedded.get('ui')), 'inventory': inventory}
        p['packed_state'] = packed_state
        p['package'] = bool(package and p.get('original_path'))
        (self.path(p) / 'template.html').write_text(template, encoding='utf-8')
        reused = p.pop('reused', False)
        self.persist(p, state_changed)
        p['reused'] = reused
        return p

    def update(self, identity, payload):
        p = self.load(identity)
        if payload.get('revision') != p['revision']:
            raise ValueError('HTML project changed. Reopen it before saving to avoid overwriting other edits.')
        state_changed = False
        scene_commit = None
        if 'scene_edits' in payload:
            if payload.get('base_scene_revision') != p['scene_revision']:
                raise ValueError('The scene changed in another editor. Reopen it before committing.')
            edits = SE.clean(payload['scene_edits'])
            base = p['scene_revision']
            p['state'] = SE.apply(p['state'], edits)
            p['scene_revision'] += 1
            state_changed = True
            scene_commit = {'base': base, 'revision': p['scene_revision'], 'edits': edits}
        if 'inventory' in payload:
            merged = {e['id']: e for e in p['inventory']}
            merged.update({e['id']: e for e in clean_inventory(payload['inventory'])})
            p['inventory'] = list(merged.values())
        if 'state' in payload:
            if payload['state'].get('format') != 'road-agent-web':
                raise ValueError('Invalid scene snapshot.')
            p['state'] = payload['state']
            p['scene_revision'] += 1
            state_changed = True
        if 'ui' in payload:
            # replace_ui: the Toolkit sends its whole UI, so removed entries (resets, deleted
            # controls) are removed from the file too; otherwise entries are merged.
            saved_ids = set(p['ui'])
            p['ui'] = {} if payload.get('replace_ui') else copy.deepcopy(p['ui'])
            known = {e['id'] for e in p['inventory']} | saved_ids
            for element, value in payload['ui'].items():
                if element not in known and not value.get('created'):
                    raise ValueError('Unknown UI element.')
                if not re.fullmatch(ELEMENT_ID, element):
                    raise ValueError('Invalid element identity.')
                p['ui'][element] = clean_element(value)
                if 'action' in p['ui'][element]:
                    p['ui'][element]['action'] = BA.validate(p['ui'][element]['action'])
            # Saving ends live drag editing: the file must behave as a normal page.
            p['ui'] = committed_ui(p['ui'])
            p['ui_revision'] += 1
            p.pop('drafts', None)
        p['revision'] += 1
        p.pop('drafts', None)
        self.persist(p, state_changed)
        if state_changed:
            self.scene_drafts.pop(identity, None)
            if scene_commit:
                self.scene_commits[identity] = scene_commit
            else:
                self.scene_commits.pop(identity, None)
        if 'ui' in payload:
            (self.path(p) / 'drafts.json').unlink(missing_ok=True)
        return p

    def delete(self, identity):
        with self.lock:
            folder = self.root / safe(identity)
            if not (folder / 'project.json').exists():
                raise ValueError('HTML project not found.')
            shutil.rmtree(folder)
            self.meta_cache.pop(identity, None)
            self.state_cache.pop(identity, None)
            self.editors.pop(identity, None)
            self.scene_drafts.pop(identity, None)
            self.scene_commits.pop(identity, None)

    def scene_fingerprint(self, identity):
        """The saved scene's hash, computed once for projects saved before it was recorded."""
        p = self.load(identity, state=False)
        if p.get('scene_sha1'):
            return p['scene_sha1']
        p['state'] = self.load(identity)['state']
        p['scene_sha1'] = _sha1(script_json(p['state']))
        info_path = self.path(p) / 'project-info.json'
        _write_atomic(info_path, json.dumps({**self.info(p), 'created': p.get('created'), 'updated': p.get('updated')}))
        return p['scene_sha1']

    def duplicates(self):
        """Older projects holding the same file name and the same scene as a newer one."""
        keep, remove = {}, []
        for info in self.listing():
            key = (info['name'].lower(), self.scene_fingerprint(info['id']))
            if key in keep:
                remove.append(info)
            else:
                keep[key] = info['id']
        return remove


def register(app, work, ui):
    from fastapi import HTTPException, Request
    from fastapi.responses import Response, FileResponse
    store = ProjectStore(Path(work) / 'html-projects', ui)
    app.state.html_projects = store

    def fail(e):
        raise HTTPException(409 if 'changed.' in str(e) else 400, str(e))

    @app.get('/api/html-projects')
    def listing():
        return {'projects': store.listing()}

    @app.get('/api/html-projects/native-picker')
    def native_picker(request: Request):
        # The desktop window opens on the computer running Road Agent: offered only to a
        # browser on that same computer, where it can see and answer it.
        from app.native_dialogs import available
        local = (request.client.host if request.client else '') in ('127.0.0.1', '::1', 'localhost')
        return {'available': bool(local and available())}

    @app.post('/api/html-projects/pick-original')
    def pick_original():
        try:
            from app.native_dialogs import choose_html_file
            path = choose_html_file()
            if not path:
                return {'cancelled': True}
            path = Path(path).resolve()
            if path.suffix.lower() != '.html':
                raise ValueError('Select an HTML file.')
            selection = secrets.token_urlsafe(24)
            store.selections[selection] = path
            return {'selection': selection, 'name': path.name, 'bytes': path.stat().st_size}
        except (ValueError, OSError, ImportError) as e:
            fail(e)

    @app.post('/api/html-projects/cleanup')
    def cleanup(payload: dict):
        try:
            # Fingerprints are computed without the store lock, so viewers and the
            # Toolkit keep working while large old projects are read.
            remove = store.duplicates()
            if not payload.get('dry_run'):
                for info in remove:
                    store.delete(info['id'])
            return {'removed' if not payload.get('dry_run') else 'would_remove': [{k: info[k] for k in ('id', 'name', 'bytes', 'updated')} for info in remove],
                    'bytes': sum(info['bytes'] for info in remove)}
        except (ValueError, OSError) as e:
            fail(e)

    @app.post('/api/html-projects')
    def create(payload: dict, request: Request):
        try:
            with store.lock:
                html = payload.get('html')
                if html is None:
                    selected = store.selections.get(payload.get('selection'))
                    if not selected:
                        raise ValueError('Choose the original HTML file again.')
                    html = selected.read_text(encoding='utf-8-sig')
                    # A folder export (road-scene.html with ui/ and objects/): read the whole
                    # scene from its files; commits write a folder package back.
                    from app.html_package import is_package, read_package
                    package = is_package(html)
                    if package:
                        html, _ = read_package(selected)
                else:
                    package = False
                upgrade = payload.get('upgrade')
                if upgrade:
                    runtime = r'<script\b[^>]*>\s*\(async function viewerRuntime\(\)[\s\S]*?</script>'
                    libraries = r'<script\b(?=[^>]*\bid=["\']road-libraries["\'])[^>]*>[\s\S]*?</script>'
                    if not re.search(runtime, html, re.I) or not re.search(libraries, html, re.I):
                        raise ValueError('Export this HTML once with the updated app before linking.')
                    html = re.sub(runtime, lambda m: upgrade['runtime'], html, flags=re.I)
                    old_libraries = block(html, 'road-libraries')[1]
                    new_libraries = block(upgrade['libraries'], 'road-libraries')[1]
                    for key in ('textureTranscoderJS', 'textureTranscoderWASM', 'textureCodecLicense'):
                        if key in old_libraries:
                            new_libraries[key] = old_libraries[key]
                    html = replace_block(html, 'road-libraries', script_json(new_libraries))
                kind = payload.get('kind') or ('original' if payload.get('selection') else 'copy')
                if kind not in ('original', 'copy'):
                    raise ValueError('Unknown HTML project kind.')
                p = store.create(html, str(payload.get('name', 'Linked scene')), str(request.base_url), payload.get('selection'), kind, package=package)
            if payload.get('summary'):
                return {k: p[k] for k in ('id', 'name', 'revision', 'reused')}
            return store.public(p)
        except (ValueError, KeyError, OSError) as e:
            fail(e)

    @app.get('/api/html-projects/{identity}')
    def get(identity: str, summary: bool = False):
        try:
            return store.public(store.load(identity, state=not summary), summary)
        except ValueError as e:
            fail(e)

    @app.delete('/api/html-projects/{identity}')
    def remove(identity: str):
        try:
            store.delete(identity)
            return {'ok': True}
        except (ValueError, OSError) as e:
            fail(e)

    @app.get('/api/html-projects/{identity}/drafts')
    def drafts(identity: str):
        try:
            p = store.load(identity, state=False)
            store.touch(identity)   # A Toolkit window is open on this project.
            return {'drafts': p.get('drafts', {}), 'revision': p['revision']}
        except ValueError as e:
            fail(e)

    @app.post('/api/html-projects/{identity}')
    def update(identity: str, payload: dict):
        try:
            with store.lock:
                return store.public(store.update(identity, payload), bool(payload.get('summary')))
        except (ValueError, OSError, KeyError, TypeError) as e:
            fail(e)

    @app.get('/api/html-projects/{identity}/document')
    def document(identity: str):
        try:
            p = store.load(identity, state=False)
            path = store.path(p) / 'viewer.html'
            if not path.exists():
                path.write_text(store.document(store.load(identity)), encoding='utf-8')
            return FileResponse(path, media_type='text/html', headers={'Cache-Control': 'no-store'})
        except ValueError as e:
            fail(e)

    @app.post('/api/html-projects/{identity}/scene-preview')
    def scene_preview(identity: str, payload: dict):
        try:
            with store.lock:
                p = store.load(identity, state=False)
                if payload.get('base_scene_revision') != p['scene_revision']:
                    raise ValueError('The scene changed in another editor. Reopen before editing.')
                edits = SE.clean(payload.get('edits', {}))
                version = uuid.uuid4().hex
                store.scene_drafts[identity] = {'version': version, 'base': p['scene_revision'], 'edits': edits, 'touched': time.monotonic()}
            return {'ok': True, 'version': version}
        except (ValueError, KeyError, TypeError) as e:
            fail(e)

    @app.post('/api/html-projects/{identity}/scene-heartbeat')
    def scene_heartbeat(identity: str):
        try:
            p = store.load(identity, state=False)
            if identity in store.scene_drafts:
                store.scene_drafts[identity]['touched'] = time.monotonic()
            return {'scene_revision': p['scene_revision']}
        except ValueError as e:
            fail(e)

    @app.delete('/api/html-projects/{identity}/scene-preview')
    def discard_scene_preview(identity: str):
        store.scene_drafts.pop(identity, None)
        return {'ok': True}

    @app.get('/api/html-projects/{identity}/live')
    def live(identity: str, token: str, scene_since: int = 0, ui_since: int = 0, edit_since: str = ''):
        try:
            p = store.load(identity, state=False)
            if not secrets.compare_digest(token, p['token']):
                raise HTTPException(403, 'Invalid project link.')
            result = {k: p[k] for k in ('revision', 'scene_revision', 'ui_revision')}
            # Unsaved edits are shown only while their Toolkit is open; a closed session
            # must not leave a saved page in drag-editing mode.
            result['drafts'] = p.get('drafts', {}) if store.editing(identity) else {}
            if scene_since != p['scene_revision']:
                commit = store.scene_commits.get(identity)
                if commit and commit['base'] == scene_since and commit['revision'] == p['scene_revision']:
                    result['scene_commit'] = commit
                else:
                    result['state'] = store.load(identity)['state']
                    state_images = [image.get('url') for image in result['state'].get('scene', {}).get('images', [])]
                    state_images.extend(result['state'].get('floorImages', {}).values())
                    if any(isinstance(url, str) and url.startswith('data:image/ktx2;base64,') for url in state_images):
                        result['textureLibraries'] = {'textureCodecLicense': (store.ui / 'vendor/basis/LICENSE').read_text(encoding='utf-8'), 'textureTranscoderJS': (store.ui / 'vendor/basis/basis_transcoder.js').read_text(encoding='utf-8'), 'textureTranscoderWASM': base64.b64encode((store.ui / 'vendor/basis/basis_transcoder.wasm').read_bytes()).decode('ascii')}
            draft = store.scene_drafts.get(identity)
            active = draft and draft['base'] == p['scene_revision'] and time.monotonic() - draft['touched'] < EDITOR_TIMEOUT_S
            version = draft['version'] if active else ''
            if version != edit_since:
                result['scene_preview'] = {'version': version, 'edits': draft['edits'] if active else {'objects': {}, 'materials': {}}}
            if ui_since != p['ui_revision']:
                result['ui'] = committed_ui(p['ui'])
            return Response(script_json(result), media_type='application/json', headers={'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store'})
        except ValueError as e:
            fail(e)

    @app.post('/api/html-projects/{identity}/command')
    def command(identity: str, payload: dict):
        try:
            p = store.load(identity, state=False)
            elements = [*p['inventory'], *[v for v in p['ui'].values() if v.get('created')]]
            if 'elements' in payload:
                elements = clean_inventory(payload['elements'])
            selected = payload.get('selected')
            elements.sort(key=lambda e: e['id'] != selected)
            text = payload.get('command', '')
            if selected and any(e['id'] == selected for e in elements) and re.search(r'\b(it|this|selected)\b', text, re.I) and not re.search(r'["\']', text):
                text += ' "' + selected + '"'
            plan = UC.plan(text, elements)
            if payload.get('target'):
                command = payload.get('command', '') + ' "' + str(payload['target']).replace('"', '') + '"'
                plan = UC.plan(command, elements)
            if payload.get('answers'):
                plan = UC.supply(plan, payload['answers'])
            return plan
        except (ValueError, KeyError, TypeError) as e:
            fail(e)

    @app.post('/api/html-projects/{identity}/preview')
    def preview(identity: str, payload: dict):
        try:
            values = payload.get('ui', {})
            if not isinstance(values, dict) or len(values) > 2000:
                raise ValueError('Invalid UI preview.')
            with store.lock:
                p = store.load(identity, state=False)
                store.touch(identity)
                drafts = {} if payload.get('replace') else dict(p.get('drafts', {}))
                for key, value in values.items():
                    if not re.fullmatch(ELEMENT_ID, key):
                        raise ValueError('Invalid UI element.')
                    drafts[key] = {**clean_element({**value, 'id': key}), '_draft_time': time.time()}
                _write_atomic(store.path(p) / 'drafts.json', json.dumps(drafts))
            return {'ok': True}
        except (ValueError, KeyError, TypeError) as e:
            fail(e)

    @app.post('/api/html-projects/{identity}/draft')
    async def draft(identity: str, token: str, request: Request):
        try:
            value = await request.json()
            with store.lock:
                p = store.load(identity, state=False)
                if not secrets.compare_digest(token, p['token']):
                    raise HTTPException(403, 'Invalid project link.')
                known = {e['id'] for e in p['inventory']} | set(p['ui'])
                if value.get('id') not in known:
                    raise ValueError('Unknown UI element.')
                drafts = {**p.get('drafts', {}), value['id']: {**clean_element(value), '_draft_time': time.time()}}
                _write_atomic(store.path(p) / 'drafts.json', json.dumps(drafts))
            return Response('{"ok":true}', media_type='application/json', headers={'Access-Control-Allow-Origin': '*'})
        except (ValueError, KeyError, TypeError) as e:
            fail(e)

    return store
