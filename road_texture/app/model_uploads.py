"""Bounded uploads into the workspace, avoiding OS multipart temporary files."""
import json
import os
import re
import shutil
import threading
import time
import uuid
from pathlib import Path

CHUNK_BYTES = 8 * 1048576
_lock = threading.RLock()


def limit_bytes():
    return max(1, int(os.environ.get('RTA_MAX_IMPORT_MB', '32768'))) * 1048576


def folder_for(work, identity):
    if not isinstance(identity, str) or not re.fullmatch('[a-f0-9]{24}', identity):
        raise ValueError('Invalid upload ID.')
    return Path(work) / 'model-uploads' / identity


def info(work, identity):
    folder = folder_for(work, identity)
    try:
        meta = json.loads((folder / 'upload.json').read_text())
        meta['offset'] = (folder / 'data').stat().st_size
        return meta
    except FileNotFoundError as error:
        raise ValueError('Upload expired. Choose the file again.') from error


def consume(work, identity, target):
    """Move a verified, complete upload; never let a partial file reach a loader."""
    with _lock:
        meta = info(work, identity)
        if meta['offset'] != meta['size']:
            raise ValueError(f"Upload incomplete: received {meta['offset']:,} of {meta['size']:,} bytes.")
        folder = folder_for(work, identity)
        Path(target).parent.mkdir(parents=True, exist_ok=True)
        (folder / 'data').replace(target)
        shutil.rmtree(folder)
        return meta['name']


async def save_file(file, target):
    """Compatibility for multipart API clients; stream rather than read all at once."""
    from fastapi import HTTPException
    total = 0
    try:
        with Path(target).open('wb') as stream:
            while chunk := await file.read(CHUNK_BYTES):
                total += len(chunk)
                if total > limit_bytes():
                    raise HTTPException(413, f'Import limit is {limit_bytes() // 1048576:,} MB (RTA_MAX_IMPORT_MB).')
                stream.write(chunk)
    except BaseException:
        Path(target).unlink(missing_ok=True)
        raise


def register(app, work):
    from fastapi import Request, HTTPException
    from starlette.concurrency import run_in_threadpool
    root = Path(work) / 'model-uploads'
    root.mkdir(exist_ok=True)
    # Abandoned browser uploads are disposable, never source or imported assets.
    for folder in root.iterdir():
        if folder.is_dir() and time.time() - folder.stat().st_mtime > 7 * 86400:
            shutil.rmtree(folder, ignore_errors=True)

    @app.get('/api/model-uploads/settings')
    def settings():
        from app.storage import usage
        return {'max_bytes': limit_bytes(), 'chunk_bytes': CHUNK_BYTES,
                'free_bytes':usage(root).free,
                'max_triangles': max(1,int(os.environ.get('RTA_MAX_IMPORT_TRIANGLES','10000000')))}

    @app.post('/api/model-uploads')
    def create(payload: dict):
        size = payload.get('size')
        if type(size) is not int or size <= 0:
            raise HTTPException(400, 'Choose a nonempty file.')
        if size > limit_bytes():
            raise HTTPException(413, f'Import limit is {limit_bytes() // 1048576:,} MB. Increase RTA_MAX_IMPORT_MB on the server for larger files.')
        from app.storage import require_space,StorageFullError
        try:require_space(root/'data',size)
        except StorageFullError as error:raise HTTPException(507,error.strerror) from error
        name = str(payload.get('name', 'upload')).replace('\\', '/').split('/')[-1][:240]
        identity = uuid.uuid4().hex[:24]
        folder = folder_for(work, identity)
        folder.mkdir()
        meta = {'id': identity, 'name': name, 'size': size}
        (folder / 'upload.json').write_text(json.dumps(meta), encoding='utf-8')
        (folder / 'data').touch()
        return {**meta, 'offset': 0, 'chunk_bytes': CHUNK_BYTES}

    @app.put('/api/model-uploads/{identity}')
    async def append(identity: str, request: Request, offset: int):
        try:
            # Buffer only one bounded chunk. A disconnect cannot leave a half-chunk.
            chunks = bytearray()
            async for chunk in request.stream():
                if len(chunks) + len(chunk) > CHUNK_BYTES:
                    raise HTTPException(413, 'Send upload chunks of at most 8 MB.')
                chunks.extend(chunk)
            def commit():
                with _lock:
                    meta = info(work, identity)
                    if offset != meta['offset']:
                        raise HTTPException(409, {'message': 'Resume at the received byte offset.', 'offset': meta['offset']})
                    if not chunks or offset + len(chunks) > meta['size']:
                        raise ValueError('Upload chunk exceeds the declared file size or is empty.')
                    path = folder_for(work, identity) / 'data'
                    try:
                        with path.open('ab') as stream:
                            stream.write(chunks)
                    except OSError:
                        with path.open('r+b') as stream:
                            stream.truncate(offset)
                        raise
                    return {'id': identity, 'offset': offset + len(chunks), 'size': meta['size']}
            return await run_in_threadpool(commit)
        except ValueError as error:
            raise HTTPException(400, str(error)) from error
        except OSError as error:
            raise HTTPException(507, f'Cannot write the upload in the workspace. Check free disk space and write permissions. {error}') from error

    @app.get('/api/model-uploads/{identity}')
    def status(identity: str):
        try:
            return info(work, identity)
        except ValueError as error:
            raise HTTPException(404, str(error)) from error

    @app.delete('/api/model-uploads/{identity}')
    def discard(identity: str):
        try:
            with _lock:
                shutil.rmtree(folder_for(work, identity), ignore_errors=True)
            return {'ok': True}
        except ValueError as error:
            raise HTTPException(400, str(error)) from error
