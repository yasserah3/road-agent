"""Placement spacing snapshots and live object dependencies for road model caches."""
import hashlib
import json
import math
import re


def spacing_list(raw):
    out={}
    for oid,value in (raw.items() if isinstance(raw,dict) else []):
        if not re.fullmatch('[0-9a-f]{12}',str(oid)) or not isinstance(value,dict):continue
        try:
            w,d=float(value['width_m']),float(value['depth_m'])
            if all(math.isfinite(v) and 0<v<=1e6 for v in (w,d)):out[oid]={'width_m':w,'depth_m':d}
        except (KeyError,TypeError,ValueError):continue
    return out


def used_ids(placement,packages):
    if placement.get('layout'):return {it['object'] for it in placement.get('items',[])}
    if placement.get('package'):return {s['object'] for s in (packages.get(placement['package']) or {}).get('slots',[])}
    return {placement['object']} if placement.get('object') else set()


def capture_spacing(placement,objects,packages):
    if placement.get('auto') is not None or placement.get('layout') is not None:return placement
    spacing=spacing_list(placement.get('spacing'))
    for oid in used_ids(placement,packages):
        meta=objects.get(oid)
        if oid not in spacing and meta:spacing[oid]={'width_m':meta['width_m'],'depth_m':meta['depth_m']}
    if spacing:placement['spacing']=spacing
    return placement


def spacing_meta(placement,oid,meta):
    return {**meta,**spacing_list(placement.get('spacing')).get(oid,{})}


def dependency_signature(objects,folder):
    """Authoritative cache input; never trust client supplied version stamps."""
    out={}
    for oid in sorted(objects):
        meta=objects[oid]['meta'];stats=[]
        for name in ('geometry.npz','parts.json'):
            path=folder/oid/name
            if path.exists():
                s=path.stat();stats.append([name,s.st_size,s.st_mtime_ns])
        payload=json.dumps([meta,stats],sort_keys=True,separators=(',',':'))
        out[oid]=hashlib.sha256(payload.encode()).hexdigest()
    return out
