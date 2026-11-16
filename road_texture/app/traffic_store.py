"""Traffic settings kept between sessions: the fleet (which car and people models are used,
chosen in Dynamic creation > Assets) and, per scene, the traffic options, the lanes drawn by
hand and the cars and people placed by hand. Plain JSON in workspace/traffic."""
from pathlib import Path
import json
import re

MAX_BYTES = 2 * 1048576


def register(app, work):
    from fastapi import HTTPException
    root = Path(work) / 'traffic'
    root.mkdir(exist_ok=True)

    def path(key):
        if not re.fullmatch(r'[A-Za-z0-9_-]{1,80}', key or ''):
            raise HTTPException(400, 'Invalid traffic key.')
        return root / (key + '.json')

    @app.get('/api/traffic/{key}')
    def read(key: str):
        p = path(key)
        return json.loads(p.read_text(encoding='utf-8')) if p.exists() else {}

    @app.post('/api/traffic/{key}')
    def write(key: str, payload: dict):
        p = path(key)
        text = json.dumps(payload, separators=(',', ':'))
        if len(text) > MAX_BYTES:
            raise HTTPException(400, 'Traffic data is too large.')
        allowed = {'settings', 'drawn', 'placed', 'cars', 'people'}
        if set(payload) - allowed:
            raise HTTPException(400, 'Unknown traffic fields.')
        for name in ('drawn', 'placed', 'cars', 'people'):
            if name in payload and not isinstance(payload[name], list):
                raise HTTPException(400, f'{name} must be a list.')
        if 'settings' in payload and not isinstance(payload['settings'], dict):
            raise HTTPException(400, 'settings must be an object.')
        tmp = p.with_suffix('.tmp'); tmp.write_text(text, encoding='utf-8'); tmp.replace(p)
        return {'ok': True}
