"""
The About window (click "Road Texture Agent" in the header): what the program is made of, and the
Update button.

  GET  /api/about/stats    languages, files and lines of the program's own code (counted from the
                           files themselves, so they are right after every update), the bundled
                           libraries, the Python packages, the git commit, and one history entry
                           per commit (or version) the program has run as.
  GET  /api/about/update   where git-update.bat is, whether this server can restart itself, the
                           last update's result and output.
  POST /api/about/update   runs the update: app/updater.py (a window of its own) waits for this
                           server to stop, runs git-update.bat in its folder, then starts
                           "python server.py" again; this server stops itself as Ctrl+C would.

Only the standard library at the top, so app/updater.py can import it too.
"""
import json
import os
import re
import subprocess
import sys
import threading
import time
from datetime import datetime, timezone
from pathlib import Path

LANGS = {
    '.py': 'Python', '.js': 'JavaScript', '.mjs': 'JavaScript', '.cjs': 'JavaScript', '.ts': 'TypeScript',
    '.html': 'HTML', '.htm': 'HTML', '.css': 'CSS', '.glsl': 'GLSL', '.vert': 'GLSL', '.frag': 'GLSL',
    '.wgsl': 'WGSL', '.bat': 'Batch', '.cmd': 'Batch', '.ps1': 'PowerShell', '.sh': 'Shell',
    '.ms': 'MAXScript', '.mcr': 'MAXScript', '.sql': 'SQL',
}
DOCS = {'.md': 'Markdown', '.txt': 'Text', '.rst': 'Text'}
DATA = {'.json': 'JSON', '.yml': 'YAML', '.yaml': 'YAML', '.toml': 'TOML', '.csv': 'CSV', '.xml': 'XML', '.cube': 'LUT'}
# (line comment starts, (block open, block close))
STYLE = {
    'Python': (('#',), (None, None)), 'Shell': (('#',), (None, None)),
    'PowerShell': (('#',), ('<#', '#>')), 'Batch': (('rem ', 'rem\t', '::', '@rem '), (None, None)),
    'JavaScript': (('//',), ('/*', '*/')), 'TypeScript': (('//',), ('/*', '*/')),
    'GLSL': (('//',), ('/*', '*/')), 'WGSL': (('//',), ('/*', '*/')), 'CSS': ((), ('/*', '*/')),
    'HTML': ((), ('<!--', '-->')), 'MAXScript': (('--',), ('/*', '*/')), 'SQL': (('--',), ('/*', '*/')),
}
SKIP_DIRS = {'.git', '__pycache__', 'node_modules', '.venv', 'venv', 'workspace', '.dev-workspace', '.impeccable'}
BIG = 8 << 20          # bigger text files: lines counted, not read as text
_NO_WINDOW = getattr(subprocess, 'CREATE_NO_WINDOW', 0)


def _git(cwd, *args):
    try:
        r = subprocess.run(['git', '-C', str(cwd), *args], capture_output=True, timeout=15,
                           creationflags=_NO_WINDOW, stdin=subprocess.DEVNULL)
    except (OSError, subprocess.SubprocessError):
        return None
    return r.stdout.decode('utf-8', 'replace') if r.returncode == 0 else None


def git_info(root):
    top = _git(root, 'rev-parse', '--show-toplevel')
    if not top:
        return None
    head = (_git(root, 'log', '-1', '--format=%H%x1f%h%x1f%cI%x1f%s') or '').strip().split('\x1f')
    info = {'top': top.strip(), 'branch': (_git(root, 'rev-parse', '--abbrev-ref', 'HEAD') or '').strip() or None}
    if len(head) == 4:
        info.update(commit=head[0], short=head[1], date=head[2], subject=head[3])
    n = (_git(root, 'rev-list', '--count', 'HEAD') or '').strip()
    info['commits'] = int(n) if n.isdigit() else None
    return info


def _files(root, work, git):
    """(path, path relative to the repository or program folder) of every file of the program."""
    if git:
        top = Path(git['top'])
        out = _git(top, 'ls-files', '-z')
        if out is not None:
            for rel in out.split('\0'):
                if rel:
                    p = top / rel
                    if p.is_file():
                        yield p, rel
            return
    root = Path(root)
    work = Path(work).resolve() if work else None
    for dirpath, dirs, names in os.walk(root):
        here = Path(dirpath)
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS and (work is None or (here / d).resolve() != work)]
        for n in names:
            p = here / n
            yield p, p.relative_to(root).as_posix()


def _count(text, lang):
    """total, blank and comment-only lines."""
    starts, (bo, bc) = STYLE.get(lang, ((), (None, None)))
    total = blank = comment = 0
    inside = False
    for raw in text.splitlines():
        total += 1
        s = raw.strip()
        if not s:
            blank += 1
        elif inside:
            comment += 1
            if bc in s:
                inside = False
        elif bo and s.startswith(bo):
            comment += 1
            inside = bc not in s[len(bo):]
        elif starts and s.lower().startswith(starts):
            comment += 1
    return total, blank, comment


def _area(rel):
    parts = rel.split('/')
    if 'vendor' in parts or '.min.' in parts[-1]:
        return 'Libraries'
    head = parts[1] if parts[0] == 'road_texture' and len(parts) > 1 else parts[0]
    if head in ('app', 'server.py'):
        return 'Server'
    if head == 'ui':
        return 'Interface'
    return {'tests': 'Tests', 'plugins': 'Plugins', 'scripts': 'Scripts', 'docs': 'Docs'}.get(head, 'Other')


def vendor_libraries(root):
    out = []
    v = Path(root) / 'ui' / 'vendor'
    if not v.is_dir():
        return out
    for d in sorted(p for p in v.iterdir() if p.is_dir()):
        line = ''
        for name in ('README.txt', 'README.md'):
            f = d / name
            if f.is_file():
                try:
                    line = f.read_text(encoding='utf-8', errors='replace').strip().splitlines()[0].lstrip('# ').strip()
                except (OSError, IndexError):
                    line = ''
                break
        out.append({'name': d.name, 'about': line[:160]})
    return out


def python_packages(root):
    req = Path(root) / 'requirements.txt'
    out = []
    try:
        lines = req.read_text(encoding='utf-8', errors='replace').splitlines()
    except OSError:
        return out
    try:
        from importlib import metadata
    except ImportError:                                   # pragma: no cover
        metadata = None
    for line in lines:
        line = line.split('#')[0].strip()
        m = re.match(r'^([A-Za-z0-9_.\-]+)\s*(.*)$', line)
        if not m:
            continue
        have = None
        if metadata:
            try:
                have = metadata.version(m.group(1))
            except Exception:
                have = None
        out.append({'name': m.group(1), 'wanted': m.group(2) or None, 'installed': have})
    return out


def count_code(root, work=None):
    """The program's files counted by language and by area. Plain dict, JSON ready."""
    t0 = time.time()
    git = git_info(root)
    langs, areas, biggest = {}, {}, []
    own = {'files': 0, 'lines': 0, 'code': 0, 'comment': 0, 'blank': 0}
    lib = {'files': 0, 'lines': 0, 'code': 0}
    docs = {'files': 0, 'lines': 0}
    data = {'files': 0, 'lines': 0, 'bytes': 0}
    assets = {'files': 0, 'bytes': 0}
    for path, rel in _files(root, work, git):
        ext = path.suffix.lower()
        try:
            size = path.stat().st_size
        except OSError:
            continue
        kind = 'code' if ext in LANGS else 'docs' if ext in DOCS else 'data' if ext in DATA else 'asset'
        if kind == 'asset':
            assets['files'] += 1
            assets['bytes'] += size
            continue
        try:
            raw = path.read_bytes()
        except OSError:
            continue
        if kind != 'code' or size > BIG:
            n = raw.count(b'\n') + (1 if raw and not raw.endswith(b'\n') else 0)
            if kind == 'docs':
                docs['files'] += 1
                docs['lines'] += n
            elif kind == 'data':
                data['files'] += 1
                data['lines'] += n
                data['bytes'] += size
            else:
                lib['files'] += 1
                lib['lines'] += n
                lib['code'] += n
            continue
        lang = LANGS[ext]
        total, blank, comment = _count(raw.decode('utf-8', 'replace'), lang)
        code = total - blank - comment
        area = _area(rel)
        if area == 'Libraries':
            lib['files'] += 1
            lib['lines'] += total
            lib['code'] += code
            continue
        row = langs.setdefault(lang, {'name': lang, 'files': 0, 'lines': 0, 'code': 0, 'comment': 0, 'blank': 0})
        for d in (row, own):
            d['files'] += 1
            d['lines'] += total
            d['code'] += code
            d['comment'] += comment
            d['blank'] += blank
        a = areas.setdefault(area, {'name': area, 'files': 0, 'code': 0})
        a['files'] += 1
        a['code'] += code
        biggest.append({'path': rel, 'lang': lang, 'code': code})
    biggest.sort(key=lambda r: -r['code'])
    return {
        'at': datetime.now(timezone.utc).isoformat(timespec='seconds'),
        'seconds': round(time.time() - t0, 2),
        'source': 'git' if git else 'folder',
        'git': git,
        'totals': own,
        'languages': sorted(langs.values(), key=lambda r: -r['code']),
        'areas': sorted(areas.values(), key=lambda r: -r['code']),
        'biggest': biggest[:10],
        'libraries': lib,
        'docs': docs,
        'data': data,
        'assets': assets,
    }


# ------------------------------------------------------------------ history (one entry per commit / version)

def _history_path(work):
    return Path(work) / 'about' / 'history.jsonl'


def read_history(work):
    try:
        lines = _history_path(work).read_text(encoding='utf-8').splitlines()
    except OSError:
        return []
    out = []
    for line in lines:
        try:
            out.append(json.loads(line))
        except ValueError:
            pass
    return out


def note_history(work, stats, version):
    """Adds an entry when the program runs as a commit (or version) other than the last entry's."""
    hist = read_history(work)
    key = (stats.get('git') or {}).get('commit') or version
    if hist and hist[-1].get('key') == key:
        return hist
    g = stats.get('git') or {}
    entry = {'key': key, 'at': stats['at'], 'version': version, 'commit': g.get('short'),
             'subject': g.get('subject'), 'files': stats['totals']['files'], 'lines': stats['totals']['lines'],
             'code': stats['totals']['code'],
             'languages': {r['name']: r['code'] for r in stats['languages']}}
    p = _history_path(work)
    try:
        p.parent.mkdir(parents=True, exist_ok=True)
        with p.open('a', encoding='utf-8') as f:
            f.write(json.dumps(entry) + '\n')
    except OSError:
        return hist
    return hist + [entry]


# ------------------------------------------------------------------ the update

SCRIPT_NAMES = ('git-update.bat', 'git-update.cmd') if os.name == 'nt' else ('git-update.sh', 'git-update.bat')


def find_script(root):
    """git-update.bat in the program folder or a folder above it (RTA_UPDATE_SCRIPT names another)."""
    own = os.environ.get('RTA_UPDATE_SCRIPT')
    if own:
        p = Path(own).expanduser()
        return (p if p.is_file() else None), [str(p)]
    looked = []
    here = Path(root).resolve()
    for d in [here, *list(here.parents)[:3]]:
        looked.append(str(d))
        for n in SCRIPT_NAMES:
            if (d / n).is_file() and (os.name == 'nt' or n.endswith('.sh')):
                return d / n, looked
    return None, looked


def _update_dir(work):
    return Path(work) / 'about'


def last_update(work):
    d = _update_dir(work)
    try:
        info = json.loads((d / 'update.json').read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return None
    try:
        log = (d / 'update.log').read_text(encoding='utf-8', errors='replace')
    except OSError:
        log = ''
    info['log'] = log[-20000:]
    return info


def _restartable():
    main = sys.modules.get('__main__')
    return Path(getattr(main, '__file__', '') or '').name == 'server.py'


def _stop_soon():
    """Stops this server the way Ctrl+C in its window does; a second Ctrl+C, then an exit, if it hangs."""
    import signal

    def run():
        time.sleep(0.8)                       # the answer reaches the page first
        for wait in (20, 10):
            try:
                signal.raise_signal(signal.SIGINT)
            except Exception:
                break
            time.sleep(wait)
        os._exit(0)
    threading.Thread(target=run, daemon=True, name='about-restart').start()


def register(app, root, work, version, port=8765):
    from fastapi import HTTPException, Request

    root = Path(root)
    started = time.time()
    cache = {'at': 0, 'stats': None}
    lock = threading.Lock()
    state = {'running': False}

    @app.get('/api/about/stats')
    def about_stats(fresh: int = 0):
        with lock:
            if fresh or not cache['stats'] or time.time() - cache['at'] > 30:
                cache['stats'] = count_code(root, work)
                cache['at'] = time.time()
            stats = dict(cache['stats'])
        stats['history'] = note_history(work, stats, version)[-30:]
        stats['version'] = version
        stats['python'] = sys.version.split()[0]
        stats['packages'] = python_packages(root)
        stats['vendor'] = vendor_libraries(root)
        return stats

    @app.get('/api/about/update')
    def about_update_info():
        script, looked = find_script(root)
        return {'script': str(script) if script else None, 'looked': looked, 'restartable': _restartable(),
                'running': state['running'], 'started': started, 'version': version,
                'last': last_update(work)}

    @app.post('/api/about/update')
    def about_update(request: Request):
        # only this page may ask (a page of another site sends its own Origin)
        host = (request.headers.get('host') or '').lower()
        origin = (request.headers.get('origin') or '').lower()
        if origin and origin.split('://', 1)[-1] != host:
            raise HTTPException(403, 'Only the program\'s own page can start an update.')
        if host.rsplit(':', 1)[0] not in ('127.0.0.1', 'localhost', '[::1]'):
            raise HTTPException(403, 'Updates can only be started on this computer.')
        script, looked = find_script(root)
        if not script:
            raise HTTPException(404, 'git-update.bat was not found in: ' + '; '.join(looked))
        if not _restartable():
            raise HTTPException(409, 'This server was not started with "python server.py", so it cannot '
                                     'start itself again. Stop it, run %s, then start it.' % script.name)
        with lock:
            if state['running']:
                raise HTTPException(409, 'An update is already running.')
            state['running'] = True
        d = _update_dir(work)
        d.mkdir(parents=True, exist_ok=True)
        g = git_info(root) or {}
        cmd = [sys.executable, str(Path(__file__).with_name('updater.py')), '--root', str(root),
               '--script', str(script), '--dir', str(d), '--port', str(port), '--version', version,
               '--commit', g.get('short') or '', '--pid', str(os.getpid())]
        try:
            if os.name == 'nt':
                # a console window of its own, where the server then runs (Ctrl+C there stops it);
                # no handles passed, so it reads and writes that window, not this one; it waits for
                # this process by its id. Out of this window's job when allowed, so it outlives it.
                flags = subprocess.CREATE_NEW_CONSOLE
                try:
                    child = subprocess.Popen(cmd, cwd=str(root), creationflags=flags | 0x01000000)  # CREATE_BREAKAWAY_FROM_JOB
                except OSError:
                    child = subprocess.Popen(cmd, cwd=str(root), creationflags=flags)
            else:
                logf = open(d / 'updater-console.log', 'ab')
                child = subprocess.Popen(cmd, cwd=str(root), stdin=subprocess.PIPE, stdout=logf,
                                         stderr=subprocess.STDOUT, start_new_session=True)
                logf.close()
        except OSError as e:
            state['running'] = False
            raise HTTPException(500, 'Could not start the updater: %s' % e)
        # elsewhere the updater waits for its stdin to close, which happens when this process ends
        app.state.about_updater = child
        _stop_soon()
        return {'ok': True, 'script': str(script), 'started': started}
