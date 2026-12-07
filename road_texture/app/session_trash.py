"""
Session trash for deleted objects (Ctrl+Z undo).

Deleted scene layers, foliage groups, library objects, and buildings are stored
in a separate session trash file under ``<work>/session-trash/deleted_objects.json``
(with any moved standalone files under ``<work>/session-trash/payloads/``).

Entries stay recoverable via Ctrl+Z or the Restore button for the current
session and are permanently removed when:
  - the session ends (server shutdown / exit, plus stale-trash sweep on startup), or
  - the user runs the manual Clean up tool.
"""
import json
import os
import re
import shutil
import threading
import time
import uuid
from pathlib import Path

_LOCK = threading.RLock()
_HEX12 = re.compile(r'^[0-9a-f]{12}$')


def trash_dir(work) -> Path:
    return Path(work) / 'session-trash'


def trash_file(work) -> Path:
    return trash_dir(work) / 'deleted_objects.json'


def payloads_dir(work) -> Path:
    return trash_dir(work) / 'payloads'


def _read_doc(work) -> dict:
    path = trash_file(work)
    if not path.is_file():
        return {'version': 1, 'entries': []}
    try:
        data = json.loads(path.read_text(encoding='utf-8'))
        if isinstance(data, dict) and isinstance(data.get('entries'), list):
            return data
    except (OSError, ValueError):
        pass
    return {'version': 1, 'entries': []}


def _write_doc(work, doc: dict) -> None:
    folder = trash_dir(work)
    entries = doc.get('entries') or []
    if not entries:
        f = trash_file(work)
        try:
            f.unlink(missing_ok=True)
        except OSError:
            pass
        pdir = payloads_dir(work)
        if not pdir.exists() or not any(pdir.iterdir()):
            try:
                shutil.rmtree(folder, ignore_errors=True)
            except OSError:
                pass
        return
    folder.mkdir(parents=True, exist_ok=True)
    target = trash_file(work)
    tmp = target.with_suffix('.tmp')
    tmp.write_text(json.dumps(doc, indent=2), encoding='utf-8')
    tmp.replace(target)


def _dir_bytes(path: Path) -> int:
    try:
        if path.is_symlink():
            return 0
        if path.is_file():
            return path.stat().st_size
        total = 0
        for root, _, files in os.walk(path, followlinks=False):
            for name in files:
                try:
                    total += os.lstat(os.path.join(root, name)).st_size
                except OSError:
                    pass
        return total
    except OSError:
        return 0


def trash_size_bytes(work) -> int:
    folder = trash_dir(work)
    return _dir_bytes(folder) if folder.exists() else 0


def list_entries(work, scene_id=None, kinds=None) -> list:
    with _LOCK:
        entries = list(_read_doc(work).get('entries') or [])
    if scene_id is not None:
        entries = [e for e in entries if e.get('scene_id') == scene_id]
    if kinds is not None:
        kind_set = set(kinds)
        entries = [e for e in entries if e.get('kind') in kind_set]
    return entries


def count_entries(work, scene_id=None, kinds=None) -> int:
    return len(list_entries(work, scene_id=scene_id, kinds=kinds))


def push_entry(work, entry: dict) -> dict:
    with _LOCK:
        doc = _read_doc(work)
        rec = dict(entry)
        rec.setdefault('id', uuid.uuid4().hex[:12])
        rec.setdefault('deleted_at', time.time())
        doc['entries'].append(rec)
        _write_doc(work, doc)
        return rec


def pop_entry(work, scene_id=None, entry_id=None, kinds=None):
    with _LOCK:
        doc = _read_doc(work)
        entries = doc.get('entries') or []
        kind_set = set(kinds) if kinds is not None else None
        idx = None
        for i in range(len(entries) - 1, -1, -1):
            e = entries[i]
            if entry_id is not None and e.get('id') != entry_id:
                continue
            if scene_id is not None and e.get('scene_id') != scene_id:
                continue
            if kind_set is not None and e.get('kind') not in kind_set:
                continue
            idx = i
            break
        if idx is None:
            return None
        popped = entries.pop(idx)
        doc['entries'] = entries
        _write_doc(work, doc)
        return popped


def stash_path(work, entry_id: str, src_path) -> str:
    """Move a standalone file or directory into session trash payloads."""
    src = Path(src_path)
    if not src.exists():
        return ''
    with _LOCK:
        dest_parent = payloads_dir(work) / entry_id
        dest_parent.mkdir(parents=True, exist_ok=True)
        dest = dest_parent / src.name
        if dest.exists():
            if dest.is_dir():
                shutil.rmtree(dest, ignore_errors=True)
            else:
                dest.unlink(missing_ok=True)
        shutil.move(str(src), str(dest))
        return str(dest.relative_to(trash_dir(work)))


def restore_path(work, rel_path: str, dst_path) -> bool:
    """Move a stashed payload file or directory back to its original location."""
    if not rel_path:
        return False
    base = trash_dir(work).resolve()
    src = (base / rel_path).resolve()
    try:
        if not src.is_relative_to(base):
            return False
    except (OSError, ValueError):
        return False
    if not src.exists():
        return False
    dst = Path(dst_path)
    with _LOCK:
        dst.parent.mkdir(parents=True, exist_ok=True)
        if dst.exists():
            if dst.is_dir():
                shutil.rmtree(dst, ignore_errors=True)
            else:
                dst.unlink(missing_ok=True)
        shutil.move(str(src), str(dst))
        # Clean empty entry payload parent directory
        try:
            if src.parent != base and src.parent.is_dir() and not any(src.parent.iterdir()):
                src.parent.rmdir()
        except OSError:
            pass
        return True


def _live_scene_object_ids(work: Path) -> set:
    referenced = set()
    scenes_root = work / 'imported-scenes'
    if not scenes_root.is_dir():
        return referenced
    for sf in scenes_root.glob('*/scene.json'):
        try:
            doc = json.loads(sf.read_text(encoding='utf-8'))
        except (OSError, ValueError):
            continue
        if doc.get('deleted'):
            continue
        for it in doc.get('items') or []:
            if it.get('object_id'):
                referenced.add(it['object_id'])
        for g in doc.get('foliage') or []:
            if g.get('object_id'):
                referenced.add(g['object_id'])
    return referenced


def purge_all(work, objects=None, clear_legacy_removed: bool = False) -> dict:
    """Permanently delete the session trash file, its payloads, and any unreferenced scene-only objects."""
    work = Path(work)
    objects_dir = Path(objects) if objects is not None else (work / 'objects')
    with _LOCK:
        doc = _read_doc(work)
        entries = list(doc.get('entries') or [])
        freed_bytes = trash_size_bytes(work)

        candidate_oids = set()
        for e in entries:
            item = e.get('item') or {}
            oid = item.get('object_id') or e.get('object_id')
            if isinstance(oid, str) and _HEX12.match(oid):
                candidate_oids.add(oid)

        # Optionally clear legacy removed_items / removed_foliage stored in scene.json (manual Clean up)
        scenes_root = work / 'imported-scenes'
        if clear_legacy_removed and scenes_root.is_dir():
            for sf in scenes_root.glob('*/scene.json'):
                try:
                    sdoc = json.loads(sf.read_text(encoding='utf-8'))
                except (OSError, ValueError):
                    continue
                if sdoc.get('deleted'):
                    continue
                changed = False
                for key in ('removed_items', 'removed_foliage'):
                    rem = sdoc.get(key)
                    if rem:
                        for it in rem:
                            oid = it.get('object_id') if isinstance(it, dict) else None
                            if isinstance(oid, str) and _HEX12.match(oid):
                                candidate_oids.add(oid)
                        sdoc[key] = []
                        changed = True
                if changed:
                    try:
                        tmp = sf.with_suffix('.tmp')
                        tmp.write_text(json.dumps(sdoc, indent=2), encoding='utf-8')
                        tmp.replace(sf)
                    except OSError:
                        pass

        # Delete the separate session trash folder
        folder = trash_dir(work)
        if folder.exists():
            shutil.rmtree(folder, ignore_errors=True)

        # Remove scene_only object folders that are no longer referenced by any live scene
        removed_oids = []
        if candidate_oids and objects_dir.is_dir():
            referenced = _live_scene_object_ids(work)
            try:
                from app import baked_ert as BE
            except Exception:
                BE = None
            for oid in candidate_oids - referenced:
                ofolder = objects_dir / oid
                if not ofolder.is_dir():
                    continue
                try:
                    meta = json.loads((ofolder / 'meta.json').read_text(encoding='utf-8'))
                except (OSError, ValueError):
                    meta = {}
                # Only purge scene-private objects; never remove shared library objects
                if meta.get('scene_only'):
                    freed_bytes += _dir_bytes(ofolder)
                    shutil.rmtree(ofolder, ignore_errors=True)
                    if BE is not None:
                        try:
                            BE.delete_building(work, oid)
                        except Exception:
                            pass
                    removed_oids.append(oid)

        return {
            'entries': len(entries),
            'bytes': freed_bytes,
            'orphan_objects': removed_oids,
        }
