"""
Smart cleanup: files the workspace no longer needs, found and removed safely.

It removes only what is provably unused or rebuilt on demand:
  - old versions of an imported scene's model (every edit renders a new one; the newest is
    kept, and any written in the last few minutes);
  - the leftovers of finished or abandoned imports (source copies, previews, unpacked Datasmith
    packages, temporary exports). A file that a scene object still links to (a native import's
    source.glb) is kept;
  - uploads that never finished (a day old);
  - objects that belonged to a scene that no longer exists;
  - scenes deleted with "keep files for recovery": by the header button at once; automatically
    once deleted more than a week ago;
  - baked light files (baked-ert/<object>) of buildings that no longer exist;
  - generated 3D road models (artifacts/gen_*.glb) of older textures: the three newest are kept,
    the rest go after a week. Building the 3D scene of that texture again makes it again.

It never touches saved scenes, library objects, buildings, HTML projects, the Memory and
training artifacts, or anything written in the last few minutes.

mode 'auto' (on start, reload and close) and 'manual' (the header button) differ only in when a
deleted scene goes: after a week, or at once.
"""
import json
import os
import re
import shutil
import time
from pathlib import Path

DAY = 86400.0
FRESH_S = 600.0                 # written in the last ten minutes: never touched (work in progress)
ABANDONED_S = DAY               # an unfinished import or upload untouched this long is abandoned
DELETED_KEEP_S = 7 * DAY        # 'auto' keeps deleted scenes this long, so they can be restored
ROAD_MODELS_KEEP = 3
ROAD_MODELS_AGE_S = 7 * DAY
ID = re.compile(r'^[0-9a-f]{12}$')

CATEGORIES = {
    'scene_versions': 'Old versions of imported scenes',
    'imports': 'Leftovers of finished imports',
    'uploads': 'Unfinished uploads',
    'orphans': 'Objects of scenes that no longer exist',
    'deleted_scenes': 'Deleted scenes',
    'session_trash': 'Deleted objects (session trash)',
    'road_models': 'Old generated 3D road models',
    'baked_light': 'Baked light of buildings that no longer exist',
}


def _size(path):
    try:
        if path.is_symlink():
            return 0
        if path.is_file():
            return path.stat().st_size
        total = 0
        for root, dirs, files in os.walk(path, followlinks=False):
            for name in files:
                try:
                    total += os.lstat(os.path.join(root, name)).st_size
                except OSError:
                    pass
        return total
    except OSError:
        return 0


def _newest(path):
    """The last time anything under path was written."""
    try:
        if path.is_file():
            return path.stat().st_mtime
        newest = path.stat().st_mtime
        for root, dirs, files in os.walk(path, followlinks=False):
            for name in files + dirs:
                try:
                    newest = max(newest, os.lstat(os.path.join(root, name)).st_mtime)
                except OSError:
                    pass
        return newest
    except OSError:
        return time.time()


def _json(path):
    try:
        return json.loads(Path(path).read_text())
    except (OSError, ValueError):
        return None


def _inside(path, root):
    try:
        return Path(path).resolve().is_relative_to(Path(root).resolve())
    except (OSError, ValueError):
        return False


def linked_import_files(objects):
    """Files under imported-scenes/*/imports that a scene object links to (native-ref.json)."""
    linked = set()
    try:
        folders = list(os.scandir(objects))
    except OSError:
        return linked
    for entry in folders:
        ref = _json(Path(entry.path) / 'native-ref.json') if entry.is_dir() else None
        if ref and isinstance(ref.get('source'), str):
            try:
                linked.add((Path(entry.path) / ref['source']).resolve())
            except (OSError, ValueError):
                pass
    return linked


def plan(work, objects, mode='auto', now=None):
    """What a cleanup would remove: [{category, path, bytes, note}], nothing removed."""
    work, objects = Path(work), Path(objects)
    now = time.time() if now is None else now
    out = []
    add = lambda category, path, note='': out.append({'category': category, 'path': Path(path), 'bytes': _size(Path(path)), 'note': note})
    fresh = lambda path: now - _newest(Path(path)) < FRESH_S
    scenes_root = work / 'imported-scenes'
    scenes = {}
    for entry in (list(os.scandir(scenes_root)) if scenes_root.is_dir() else []):
        if entry.is_dir() and ID.match(entry.name):
            scenes[entry.name] = _json(Path(entry.path) / 'scene.json')
    linked = linked_import_files(objects)

    for sid, doc in scenes.items():
        folder = scenes_root / sid
        if doc is None:
            continue                                            # unreadable: left alone
        # deleted scenes (recoverable): at once by hand, after a week automatically
        if doc.get('deleted'):
            deleted_at = float(doc.get('deleted_at') or (folder / 'scene.json').stat().st_mtime)
            if mode == 'manual' or now - deleted_at > DELETED_KEEP_S:
                out.append({'category': 'deleted_scenes', 'path': folder, 'bytes': _size(folder), 'note': str(doc.get('name') or sid), 'scene': sid})
                continue
        # old versions of the scene's model: the newest kept, and any written lately
        models = sorted(folder.glob('scene_*.glb'), key=lambda p: p.stat().st_mtime, reverse=True)
        for old in models[1:]:
            if now - old.stat().st_mtime > FRESH_S:
                add('scene_versions', old, str(doc.get('name') or sid))
                if old.with_suffix('.json').exists():
                    add('scene_versions', old.with_suffix('.json'))
        # imports: finished (applied) or abandoned; files a scene object links to stay
        for imp in (folder / 'imports').glob('*') if (folder / 'imports').is_dir() else []:
            if not imp.is_dir() or not ID.match(imp.name) or fresh(imp):
                continue
            review = _json(imp / 'review.json') or {}
            finished = bool(review.get('applied')) or now - _newest(imp) > ABANDONED_S
            if not finished:
                continue
            keep = {p for p in linked if _inside(p, imp)}
            if not keep:
                add('imports', imp, str(doc.get('name') or sid))
                continue
            keep_names = {'review.json'} | {p.relative_to(imp.resolve()).parts[0] for p in keep}
            for child in imp.iterdir():
                if child.name not in keep_names:
                    add('imports', child, str(doc.get('name') or sid))

    # uploads that never finished
    uploads = work / 'model-uploads'
    for up in (uploads.iterdir() if uploads.is_dir() else []):
        if up.is_dir() and now - _newest(up) > ABANDONED_S:
            add('uploads', up)

    # objects of a scene that no longer exists: only objects marked scene_only (an imported scene's
    # own pieces). Plants imported with a scene (from_scene) are library plants and stay.
    for entry in (list(os.scandir(objects)) if objects.is_dir() else []):
        if not entry.is_dir() or not ID.match(entry.name):
            continue
        meta = _json(Path(entry.path) / 'meta.json') or {}
        owner = meta.get('scene_only')
        if isinstance(owner, str) and ID.match(owner) and owner not in scenes and not fresh(entry.path):
            add('orphans', entry.path, str(meta.get('name') or entry.name))

    # baked light files (Baked ERT) of buildings that no longer exist
    from app import baked_ert as BE
    for folder in BE.orphans(work, objects):
        if not fresh(folder):
            add('baked_light', folder)

    # generated 3D road models of older textures (rebuilt when that texture's 3D scene is built)
    artifacts = work / 'artifacts'
    models = sorted((p for p in artifacts.glob('gen_*.glb') if re.match(r'^gen_[0-9a-f]{12}\.glb$', p.name)) if artifacts.is_dir() else [],
                    key=lambda p: p.stat().st_mtime, reverse=True)
    for old in models[ROAD_MODELS_KEEP:]:
        if now - old.stat().st_mtime > ROAD_MODELS_AGE_S:
            add('road_models', old)

    # session trash (deleted objects kept for Ctrl+Z undo): cleared immediately by manual Clean up
    if mode == 'manual':
        from app import session_trash as ST
        tdir = ST.trash_dir(work)
        has_legacy_removed = any(
            doc and not doc.get('deleted') and (doc.get('removed_items') or doc.get('removed_foliage'))
            for doc in scenes.values()
        )
        if tdir.exists() or has_legacy_removed:
            tbytes = ST.trash_size_bytes(work)
            out.append({'category': 'session_trash', 'path': tdir, 'bytes': tbytes, 'note': 'Session deleted objects'})
    return out


def _remove(path):
    path = Path(path)
    if path.is_symlink() or path.is_file():
        path.unlink(missing_ok=True)
    elif path.is_dir():
        shutil.rmtree(path)


def run(work, objects, mode='auto', purge_scene=None, dry_run=False, now=None, removed=None):
    """Removes what plan() finds; returns a report by category. purge_scene(sid) removes a
    deleted scene with its own objects and plan (the scene module's delete-forever);
    removed(item) is told of each removal (the server forgets a removed road model's record)."""
    work = Path(work)
    items = plan(work, objects, mode, now)
    report = {key: {'label': label, 'count': 0, 'bytes': 0} for key, label in CATEGORIES.items()}
    errors = []
    for item in items:
        path = item['path']
        if not _inside(path, work):                           # never outside the workspace
            continue
        freed_bytes = item['bytes']
        try:
            if not dry_run:
                if item['category'] == 'deleted_scenes' and purge_scene:
                    purge_scene(item['scene'])
                elif item['category'] == 'session_trash':
                    from app import session_trash as ST
                    res = ST.purge_all(work, objects, clear_legacy_removed=True)
                    freed_bytes = max(freed_bytes, int(res.get('bytes') or 0))
                else:
                    _remove(path)
                if removed:
                    removed(item)
            report[item['category']]['count'] += 1
            report[item['category']]['bytes'] += freed_bytes
        except OSError as error:
            errors.append(f"{path.name}: {error}")
    total = sum(r['bytes'] for r in report.values())
    return {'mode': mode, 'dry_run': dry_run, 'bytes': total, 'categories': {k: v for k, v in report.items() if v['count']}, 'errors': errors[:20]}
