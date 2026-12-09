"""Mesh edits made in the 3D tab's Object editor (Edit mode / UV), kept per object.

The editor sends the edited meshes as one packed file (a JSON header and the typed
arrays, written and read by the browser); the server only stores it and notes its
revision in the object's meta (`geometry_edits`), so every scene that shows the object
puts the edited meshes back after loading it. The object's own model files are unchanged.
"""
import json
import re
import uuid
from pathlib import Path

FILE = 'geometry-edits.bin'
MAX_BYTES = 512 * 1024 * 1024


def register(app, work, objects, lock, meta_for):
    from fastapi import HTTPException, Request
    from fastapi.responses import FileResponse

    def folder(oid):
        if not re.fullmatch(r'[A-Za-z0-9_-]{1,80}', oid or '') or not meta_for(oid):
            raise HTTPException(404, 'Object not found.')
        return Path(objects) / oid

    def set_revision(path, revision):
        meta_path = path / 'meta.json'
        meta = json.loads(meta_path.read_text())
        if revision:
            meta['geometry_edits'] = revision
        else:
            meta.pop('geometry_edits', None)
        tmp = meta_path.with_suffix('.json.tmp')
        tmp.write_text(json.dumps(meta))
        tmp.replace(meta_path)

    @app.get('/api/objects/{oid}/geometry-edits')
    def get_edits(oid: str):
        path = folder(oid) / FILE
        if not path.exists():
            raise HTTPException(404, 'This object has no mesh edits.')
        return FileResponse(path, media_type='application/octet-stream', headers={'Cache-Control': 'no-store'})

    @app.put('/api/objects/{oid}/geometry-edits')
    async def put_edits(oid: str, request: Request):
        path = folder(oid)
        data = bytearray()
        async for part in request.stream():
            data.extend(part)
            if len(data) > MAX_BYTES:
                raise HTTPException(413, 'The edited meshes are larger than 512 MB.')
        if len(data) < 8:
            raise HTTPException(400, 'No edited meshes were sent.')
        revision = uuid.uuid4().hex[:12]
        with lock:
            tmp = path / (FILE + '.tmp')
            tmp.write_bytes(bytes(data))
            tmp.replace(path / FILE)
            set_revision(path, revision)
        return {'geometry_edits': revision}

    @app.delete('/api/objects/{oid}/geometry-edits')
    def delete_edits(oid: str):
        path = folder(oid)
        with lock:
            (path / FILE).unlink(missing_ok=True)
            set_revision(path, None)
        return {'geometry_edits': None}
