"""Bounded road-area projects: row-major downloads, exact Active Areas and progressive models."""
import copy
import hashlib
import io
import json
import math
import os
import struct
import threading
import time
import uuid
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image
from app import coords as CO

MAX_PATCHES = 4096
MAX_ACTIVE = 32
PROCESS_SIDE = 2048
COLORS = ['#4fa3ff','#ef7d57','#66c7a5','#bc8ce8','#efc65b','#ed85b5','#7bcbd6','#a7c66c']


def pixel_grid(width, height, side=None):
    side = side or min(int(math.sqrt(CO.MAX_PIXELS))-2, (int(math.sqrt(CO.MAX_TILES))-1)*256)
    if width < 1 or height < 1 or side < 1: raise ValueError('Map dimensions must be positive')
    cols, rows = math.ceil(width/side), math.ceil(height/side)
    if cols*rows > MAX_PATCHES: raise ValueError(f'This would create {cols*rows:,} patches. Lower the zoom; at most {MAX_PATCHES:,} patches per project.')
    return [{'id':f'P{r+1:03d}-{c+1:03d}', 'row':r, 'col':c, 'rect':[round(c*width/cols),round(r*height/rows),round((c+1)*width/cols),round((r+1)*height/rows)],
             'color':COLORS[(r*cols+c)%len(COLORS)], 'state':'pending', 'model_state':'pending'} for r in range(rows) for c in range(cols)]


def plan_coords(bounds, zoom):
    e=CO.estimate(bounds,zoom)
    if e['width_px']<64 or e['height_px']<64: raise ValueError('Choose an area at least 64 pixels on each side')
    patches=pixel_grid(e['width_px'],e['height_px'],max(e['width_px'],e['height_px']) if e['ok'] else None)
    l,r,t,b=e['bounds'];x0,yt=CO.project(l,t);x1,yb=CO.project(r,b)
    cos=math.cos(math.radians((t+b)/2));width=(x1-x0)*cos;height=(yt-yb)*cos
    for p in patches:
        a,c,d,f=p['rect'];west,north=CO.unproject(x0+(x1-x0)*a/e['width_px'],yt-(yt-yb)*c/e['height_px']);east,south=CO.unproject(x0+(x1-x0)*d/e['width_px'],yt-(yt-yb)*f/e['height_px'])
        p['bounds']=[west,east,north,south];q=CO.estimate(p['bounds'],zoom)
        if not q['ok']: raise ValueError('A planned patch exceeds the downloader limits; reduce zoom')
        p['width_px']=q['width_px'];p['height_px']=q['height_px'];p['tiles']=q['tiles']
        p['m']=[a/e['width_px']*width,c/e['height_px']*height,d/e['width_px']*width,f/e['height_px']*height]
        p['size_m']=[p['m'][2]-p['m'][0],p['m'][3]-p['m'][1]]
    return {'kind':'coords','bounds':e['bounds'],'zoom':int(zoom),'width_px':e['width_px'],'height_px':e['height_px'],
            'width_m':width,'height_m':height,'mpp':e['mpp'],'forced':not e['ok'],'active_enabled':not e['ok'],'active_areas':[], 'patches':patches}


def plan_alpha(mask,mpp):
    if not math.isfinite(mpp) or not .0001<=mpp<=10000: raise ValueError('Metres per pixel must be positive and finite')
    w,h=mask['width'],mask['height'];forced=w*h>CO.MAX_PIXELS;ps=pixel_grid(w,h,None if forced else max(w,h))
    for p in ps:
        x0,y0,x1,y1=p['rect'];p.update(width_px=x1-x0,height_px=y1-y0,tiles=0,m=[x0*mpp,y0*mpp,x1*mpp,y1*mpp],size_m=[(x1-x0)*mpp,(y1-y0)*mpp])
    return {'kind':'alpha','source_mask':mask['id'],'width_px':w,'height_px':h,'width_m':w*mpp,'height_m':h*mpp,'mpp':mpp,
            'forced':forced,'active_enabled':forced,'active_areas':[],'patches':ps}


def clean_active(rows,width,height):
    if not isinstance(rows,list) or len(rows)>MAX_ACTIVE: raise ValueError(f'At most {MAX_ACTIVE} Active Areas')
    out=[];seen=set()
    for i,r in enumerate(rows):
        try: x,y,w,h=(float(r[k]) for k in ('x','y','width','height'))
        except (KeyError,TypeError,ValueError): raise ValueError('Active Area X, Y, width and height must be numbers')
        if not all(math.isfinite(v) for v in (x,y,w,h)) or w<=0 or h<=0: raise ValueError('Active Areas need finite positions and positive dimensions')
        if not 0<=x<=width or not 0<=y<=height: raise ValueError('Active Area centers must be inside the map')
        identity=str(r.get('id') or f'A{i+1:03d}')[:64]
        if identity in seen: raise ValueError('Active Area IDs must be unique')
        seen.add(identity);color=str(r.get('color') or COLORS[i%len(COLORS)])
        if len(color)!=7 or color[0]!='#' or any(c not in '0123456789abcdefABCDEF' for c in color[1:]): raise ValueError('Active Area color must be #RRGGBB')
        out.append({'id':identity,'name':str(r.get('name') or f'Active Area {i+1}')[:100],'color':color,'x':x,'y':y,'width':min(w,width*2),'height':min(h,height*2),'enabled':bool(r.get('enabled',True))})
    return out


def sections(rect,areas,enabled):
    """Disjoint rectangles: exact union of active rectangles, never double-building overlaps."""
    x0,y0,x1,y1=rect
    if not enabled: return [{'rect':rect,'detail':'full'}]
    cuts=[]
    for a in areas:
        if not a.get('enabled',True):continue
        q=[max(x0,a['x']-a['width']/2),max(y0,a['y']-a['height']/2),min(x1,a['x']+a['width']/2),min(y1,a['y']+a['height']/2)]
        if q[0]<q[2] and q[1]<q[3]:cuts.append(q)
    xs=sorted({x0,x1,*[v for q in cuts for v in (q[0],q[2])]});ys=sorted({y0,y1,*[v for q in cuts for v in (q[1],q[3])]})
    return [{'rect':[a,b,c,d],'detail':'full' if any(q[0]<=(a+c)/2<=q[2] and q[1]<=(b+d)/2<=q[3] for q in cuts) else 'context'} for b,d in zip(ys,ys[1:]) for a,c in zip(xs,xs[1:])]


def selected(doc,ids):
    if not isinstance(ids,list) or not ids:raise ValueError('Select at least one patch')
    known={p['id'] for p in doc['patches']}
    if len(ids)!=len(set(ids)) or set(ids)-known:raise ValueError('Unknown or duplicate patch IDs')
    wanted=set(ids)
    return [p for p in doc['patches'] if p['id'] in wanted]


def place_glb(source,target,position,scale=1):
    """Place flat road nodes in project coordinates, preserving their shared meshes."""
    scale=[scale]*3 if isinstance(scale,(int,float)) else scale
    blob=Path(source).read_bytes();n=struct.unpack_from('<I',blob,12)[0];doc=json.loads(blob[20:20+n]);tail=blob[20+n:]
    for node in doc.get('nodes',[]):
        info=node.get('extras',{}).get('road_object')
        if info and info.get('floor_pose'):
            info['floor_pose']['position']=[v*scale[i]+position[i] for i,v in enumerate(info['floor_pose']['position'])]
            info['floor_scale']=[v*scale[i] for i,v in enumerate(info.get('floor_scale',[1,1,1]))]
    if any(n.get('children') for n in doc['nodes']):raise ValueError('Expected a flat road-model node hierarchy')
    for node in doc['nodes']:
        if 'mesh' not in node:continue
        if 'matrix' in node:
            transform=np.eye(4);transform[:3,:3]=np.diag(scale);transform[:3,3]=position
            node['matrix']=(transform@np.array(node['matrix']).reshape(4,4,order='F')).reshape(-1,order='F').tolist()
        else:
            node['translation']=[v*scale[i]+position[i] for i,v in enumerate(node.get('translation',[0,0,0]))]
            node['scale']=[v*scale[i] for i,v in enumerate(node.get('scale',[1,1,1]))]
    raw=json.dumps(doc,separators=(',',':')).encode();raw+=b' '*((-len(raw))%4)
    Path(target).write_bytes(struct.pack('<III',0x46546c67,2,20+len(raw)+len(tail))+struct.pack('<II',len(raw),0x4e4f534a)+raw+tail)


def chunk_settings(payload,patch,origin,mpp):
    """Translate authoring pixels into a chunk; metres and material settings stay unchanged."""
    texture=copy.deepcopy(payload.get('texture') or {});model=copy.deepcopy(payload.get('model') or {})
    scope=payload.get('scope') or {};enabled=bool(scope) and (not scope.get('patch') or scope['patch']==patch['id'])
    factor=float(scope.get('mpp',mpp))/mpp;offset=scope.get('origin_m',[0,0])
    def point(p):return [(float(p[i])*float(scope.get('mpp',mpp))+offset[i]-origin[i])/mpp for i in range(2)]
    picks=[]
    if enabled:
        for raw in texture.get('lane_picks') or model.get('lane_picks') or []:
            q=copy.deepcopy(raw);q['pt']=point(q['pt'])
            for trace in q.get('trace',[]):trace['pts']=[point(p) for p in trace['pts']]
            picks.append(q)
    area=copy.deepcopy(texture.get('mark_area') or model.get('mark_area')) if enabled else None
    if area:
        area['cx'],area['cy']=point([area['cx'],area['cy']]);area['w']*=factor;area['h']*=factor
    placements=[]
    if enabled:
        for raw in model.get('scatter') or []:
            q=copy.deepcopy(raw);q['cx'],q['cy']=point([q['cx'],q['cy']])
            if q.get('package'):q['length']=q.get('length',0)*factor
            if q.get('path'):q['path']=[point(p) for p in q['path']]
            if q.get('lines'):q['lines']=[[point(p) for p in line] for line in q['lines']]
            for item in q.get('items',[]):item['x'],item['y']=point([item['x'],item['y']])
            placements.append(q)
    texture.update(lane_picks=picks,mark_area=area)
    # Island numbers belong to an individual segmentation, never reuse them on a new crop.
    model.update(scatter=placements,lane_picks=picks,mark_area=area,island_slots=[])
    bridges=copy.deepcopy(model.get('bridges') or []) if enabled else []
    for bridge in bridges:
        if 'cx' in bridge and 'cy' in bridge:
            bridge['cx'],bridge['cy']=point([bridge['cx'],bridge['cy']])
            for key in ('w','h','length','width'):
                if key in bridge:bridge[key]*=factor
        for key in ('path','points'):
            if bridge.get(key):bridge[key]=[point(p) for p in bridge[key]]
    model['bridges']=bridges
    return texture,model


def clip_model(source,target,rect):
    """Cut ground at chunk edges and assign each placed copy to one chunk only."""
    from app import formats as FM, patches as PT, model3d as M3
    model=FM.read_glb(source);blob=Path(source).read_bytes();length=struct.unpack_from('<I',blob,12)[0];g=json.loads(blob[20:20+length]);meshes=[]
    for index,obj in enumerate(model['objects']):
        nodes=[n for n in g.get('nodes',[]) if n.get('mesh')==index]
        base=[n for n in nodes if not any(k in n for k in ('translation','rotation','scale','matrix'))]
        if base:
            prims=[q for q in (PT.clip_prim(p,rect) for p in obj['prims']) if q is not None]
            if prims:meshes.append({'name':obj['name'],'primitives':prims})
        instances=[];info=[]
        for n in nodes:
            if n in base:continue
            if 'matrix' in n:raise ValueError('Unexpected matrix in road export')
            tr=n.get('translation',[0,0,0])
            if rect[0]<=tr[0]<rect[2] and rect[1]<=tr[2]<rect[3]:
                instances.append((tr,n.get('rotation',[0,0,0,1]),n.get('scale',[1,1,1])))
                info.append(n.get('extras',{}).get('road_object',{}))
        if instances:meshes.append({'name':obj['name'],'primitives':obj['prims'],'instances':instances,'instance_info':info})
    M3.write_glb_scene(target,meshes,model['materials'],model['images'])


def write_context(path,image,rect,map_size):
    """A textured two-triangle context tile; no kerb, relief, lamps or dense imported meshes."""
    from app import model3d as M3
    x0,y0,x1,y1=rect;w,h=map_size;image=image.copy();image.thumbnail((512,512));data=io.BytesIO();image.convert('RGB').save(data,format='JPEG',quality=85)
    positions=np.array([[x0-w/2,0,y0-h/2],[x1-w/2,0,y0-h/2],[x1-w/2,0,y1-h/2],[x0-w/2,0,y1-h/2]],np.float32)
    primitive={'positions':positions,'normals':np.tile([0,1,0],(4,1)).astype(np.float32),'uv0':np.array([[0,1],[1,1],[1,0],[0,0]],np.float32),'indices':np.array([[0,2,1],[0,3,2]],np.uint32),'material':0}
    M3.write_glb_scene(path,[{'name':'Low-detail context','primitives':[primitive]}],[{'name':'Context','pbrMetallicRoughness':{'baseColorTexture':{'index':0},'metallicFactor':0,'roughnessFactor':1},'doubleSided':True}],[(data.getvalue(),'image/jpeg')])


class Service:
    def __init__(self,root,mask_get,register,coords_root,coord_register,generate,model,artifact):
        self.root=Path(root);self.mask_get=mask_get;self.register=register;self.coords_root=Path(coords_root);self.coord_register=coord_register;self.generate=generate;self.model=model;self.artifact=artifact
        self.lock=threading.RLock();self.jobs={};self.model_lock=threading.Lock();self.stats={}
        self.reconcile_all()

    @staticmethod
    def _fmt_secs(secs):
        s=max(0,round(float(secs)))
        if s<60:return f'{s} s'
        m,sec=divmod(s,60)
        if m<60:return f'{m} min {sec:02d} s'
        h,m=divmod(m,60)
        return f'{h} h {m:02d} min'

    def _progress(self,pid,**fields):
        with self.lock:
            doc=self.get(pid)
            for k,v in fields.items():
                if v is not None:doc[k]=v
            self.save(doc)

    def path(self,pid):
        if len(pid)!=12 or any(c not in '0123456789abcdef' for c in pid):raise ValueError('Unknown area project')
        return self.root/pid

    def save(self,doc):
        folder=self.path(doc['id']);folder.mkdir(parents=True,exist_ok=True);tmp=folder/('project.'+uuid.uuid4().hex+'.tmp');tmp.write_text(json.dumps(doc),encoding='utf-8');os.replace(tmp,folder/'project.json')

    @staticmethod
    def _reconcile_interrupted(doc):
        dirty=False
        for p in doc.get('patches') or []:
            if p.get('state')=='downloading':
                p['state']='ready' if p.get('mask') else 'pending';dirty=True
            if p.get('model_state')=='building':
                p['model_state']='ready' if p.get('model') else 'pending';dirty=True
        was_running=bool(doc.get('running') or doc.get('download_running') or doc.get('model_running'))
        if was_running or dirty:
            doc.update(running=False,download_running=False,model_running=False,eta_s=None)
            if was_running:doc['stage']='Interrupted. Resume selected patches.'
            return True
        return False

    def reconcile_all(self):
        if not self.root.is_dir():return 0
        count=0
        with self.lock:
            for pfile in self.root.glob('*/project.json'):
                pid=pfile.parent.name
                if any(k.startswith(pid+':') for k in self.jobs):continue
                try:
                    doc=json.loads(pfile.read_text(encoding='utf-8'))
                    if self._reconcile_interrupted(doc):self.save(doc);count+=1
                except (OSError,ValueError):pass
        return count

    def get(self,pid):
        with self.lock:
            path=self.path(pid)/'project.json'
            if not path.exists():raise ValueError('Unknown area project')
            doc=json.loads(path.read_text(encoding='utf-8'))
            job=any(k.startswith(pid+':') for k in self.jobs)
            if not job and self._reconcile_interrupted(doc):self.save(doc)
            return doc

    def create(self,payload):
        if payload.get('kind')=='coords':doc=plan_coords(payload.get('bounds'),int(payload.get('zoom',20)))
        else:
            mask=self.mask_get(payload.get('mask'))
            if not mask:raise ValueError('Load a street mask first')
            doc=plan_alpha(mask,float(payload.get('mpp',.25)))
        doc['active_enabled']=doc['forced'] or bool(payload.get('active_enabled',doc['active_enabled']))
        doc.update(id=uuid.uuid4().hex[:12],name=str(payload.get('name') or 'Road area')[:100],method='fast' if payload.get('method')=='fast' else 'original',running=False,stage='Choose patches',created=time.time(),revision=1)
        self.save(doc);return doc

    def update(self,pid,payload):
        with self.lock:
            doc=self.get(pid)
            if doc.get('running'):raise ValueError('Stop generation before editing Active Areas')
            if 'active_areas' in payload:doc['active_areas']=clean_active(payload['active_areas'],doc['width_m'],doc['height_m'])
            if 'active_enabled' in payload:doc['active_enabled']=bool(payload['active_enabled']) or doc['forced']
            if payload.get('method') in ('original','fast'):doc['method']=payload['method']
            doc['revision']+=1;self.save(doc);return doc

    def start(self,pid,payload):
        with self.lock:
            doc=self.get(pid)
            ids=[p['id'] for p in selected(doc,payload.get('patches'))];mode=payload.get('action','download')
            if mode not in ('download','model'):raise ValueError('Action must be download or model')
            key=pid+':work'
            task={'ids':ids,'mode':mode,'payload':copy.deepcopy(payload)}
            job=self.jobs.get(key)
            if doc.get(mode+'_running'):raise ValueError('This operation is already queued or running')
            if payload.get('method') in ('original','fast'):doc['method']=payload['method']
            doc.update(running=True,stage='Queued',error=None,selected=ids,log=[],done_count=0,total_count=len(ids),done_frac=0.0,avg_s=None,eta_s=None,last_tile_s=None);doc[mode+'_running']=True
            self.stats[pid]={'total':len(ids),'done':0,'durations':[]}
            if job:
                # One worker only: a model request runs between map downloads, never alongside one.
                job['queue'].insert(0,task);self.save(doc);return doc
            stop=threading.Event();self.jobs[key]={'stop':stop,'child':None,'queue':[task]};self.save(doc)
            threading.Thread(target=self.run,args=(pid,stop),daemon=True).start();return doc

    def stop(self,pid):
        with self.lock:
            stopped_any=False
            for key,job in list(self.jobs.items()):
                if not key.startswith(pid+':'):continue
                stopped_any=True
                job['queue'].clear()
                job['stop'].set()
                if job.get('child'):CO.cancel(job['child'])
            if stopped_any:
                doc=self.get(pid)
                doc.update(stage='Stopping…',eta_s=None)
                self.save(doc)
                return doc
        return self.get(pid)

    def stop_all(self):
        with self.lock:
            pids={k.split(':',1)[0] for k in self.jobs}
            for job in self.jobs.values():
                job['queue'].clear()
                job['stop'].set()
                if job.get('child'):CO.cancel(job['child'])
            CO.cancel_all()
            for pid in pids:
                try:
                    doc=self.get(pid)
                    if doc.get('running'):
                        doc.update(stage='Stopping…',eta_s=None);self.save(doc)
                except ValueError:pass
            return len(pids)

    def _log(self,pid,message,stage=None,**extra):
        line=str(message or '').strip()
        if line:print(f'[large-area {pid}] {line}',flush=True)
        with self.lock:
            doc=self.get(pid)
            if stage:doc['stage']=stage
            for k,v in extra.items():doc[k]=v
            if line:
                log=doc.setdefault('log',[])
                if not log or log[-1]!=line:
                    log.append(line)
                    if len(log)>250:del log[:-250]
            self.save(doc)

    def patch_update(self,pid,patch_id,**values):
        with self.lock:
            doc=self.get(pid);patch=next(p for p in doc['patches'] if p['id']==patch_id);patch.update(values);self.save(doc)

    def download(self,pid,patch,doc,stop):
        if patch.get('mask') and self.mask_get(patch['mask']['id']):return patch
        if stop.is_set():raise InterruptedError('Stopped')
        t_patch=time.perf_counter()
        if doc['kind']=='coords':
            # Cache one DEM for the complete Large Area. Per-patch coordinate downloads
            # must not replace WORK/terrain/active with the last 1 km tile.
            if not doc.get('terrain_ready') and isinstance(doc.get('bounds'), (list, tuple)) and len(doc['bounds']) == 4:
                try:
                    from app import terrain as TR
                    terrain_root = self.coords_root.parent / 'terrain'
                    h_m, t_meta = TR.fetch_terrarium_dem(tuple(doc['bounds']), zoom=13, cache_dir=terrain_root / 'tile_cache')
                    t_meta['widthM'] = round(float(doc.get('width_m') or t_meta.get('widthM') or 1000.0), 2)
                    t_meta['depthM'] = round(float(doc.get('height_m') or t_meta.get('depthM') or 1000.0), 2)
                    TR.process_and_save_terrain(h_m, t_meta, terrain_root / 'active', grid_res=160, smooth_sigma=1.4, exaggerate=1.0, carve_roads=False)
                    with self.lock:
                        cur = self.get(pid)
                        cur['terrain_ready'] = True
                        self.save(cur)
                    doc['terrain_ready'] = True
                except Exception as exc:
                    self._log(pid, f'full-area terrain fetch skipped ({exc})')
            settings={**CO.load_settings(self.coords_root),'allow_empty':True,'defer_analysis':True,'defer_buildings':True,'skip_active_terrain':True,'method':doc.get('method','original')};jid=CO.start(patch['bounds'],doc['zoom'],settings,self.coords_root,self.coord_register,cancel_event=stop)
            next(j for k,j in self.jobs.items() if k.startswith(pid+':') and j['stop'] is stop)['child']=jid
            seen_log=0;last_stage=None;last_eta_push=0.0
            while not stop.wait(.25):
                state=CO.job_state(jid)
                logs=state.get('log') or []
                if len(logs)>seen_log:
                    for entry in logs[seen_log:]:self._log(pid,f"{patch['id']}: {entry}")
                    seen_log=len(logs)
                st_stage=state.get('stage')
                st_done=float(state.get('done') or 0.0)
                st_left=state.get('left')
                now=time.perf_counter()
                if (st_stage and st_stage!=last_stage) or (now-last_eta_push>=1.5):
                    st_stats=self.stats.get(pid) or {}
                    total=max(1,st_stats.get('total',1));done_c=st_stats.get('done',0);durs=st_stats.get('durations') or []
                    avg_s=sum(durs)/len(durs) if durs else None
                    rem_after=max(0,total-done_c-1)
                    if avg_s is not None:
                        cur_left=max(0.0,avg_s-(now-t_patch))
                        eta_s=cur_left+avg_s*rem_after
                    elif st_left is not None:
                        eta_s=(st_left or 0.0)+(st_left or 0.0)/max(0.05,1.0-st_done)*rem_after
                    else:
                        eta_s=None
                    done_frac=round(min(0.999,(done_c+st_done)/total),4)
                    if st_stage and st_stage!=last_stage:
                        last_stage=st_stage
                        eta_txt=f" (~{self._fmt_secs(eta_s)} left)" if eta_s is not None else ""
                        self._log(pid,f"{patch['id']}: {st_stage}{eta_txt}",stage=f"{patch['id']}: {st_stage}",done_frac=done_frac,eta_s=round(eta_s,1) if eta_s is not None else None)
                    else:
                        self._progress(pid,done_frac=done_frac,eta_s=round(eta_s,1) if eta_s is not None else None)
                    last_eta_push=now
                if state['state'] in ('queued','running'):continue
                if state['state']!='done':raise ValueError(state.get('error') or state['state'])
                result=state['result'];patch.update(mask=result['mask'],area=result['area'],state='ready',preview=f"/api/coords/area/{result['area']['key']}/street")
                break
            else:CO.cancel(jid);raise InterruptedError('Stopped')
        else:
            source=self.mask_get(doc['source_mask']);folder=self.path(pid);out=folder/(patch['id']+'_mask.png')
            with Image.open(source['path']) as source_image:source_image.crop(tuple(patch['rect'])).convert('L').save(out)
            patch.update(mask=self.register(out,doc['mpp'],pid,patch['id']),state='ready');patch['preview']=patch['mask']['url']
        # Keep the overview bounded too: never decode every full-size patch in the browser.
        source=self.coords_root/patch['area']['key']/'street_preview.png' if patch.get('area') else Path(self.mask_get(patch['mask']['id'])['path'])
        thumb=self.path(pid)/(patch['id']+'_preview.jpg');side=max(64,min(512,round(1024/math.sqrt(len(doc['patches'])))))
        with Image.open(source) as im:
            im.thumbnail((side,side));im.convert('RGB').save(thumb,quality=80)
        patch['preview']=f'/api/large-areas/{pid}/preview/{patch["id"]}'
        self.patch_update(pid,patch['id'],**{k:patch[k] for k in ('mask','area','state','preview') if k in patch})
        dt=time.perf_counter()-t_patch
        self._log(pid,f"{patch['id']}: map ready ({dt:.1f} s)")
        return patch

    def run(self,pid,stop):
        key=pid+':work';worker=self.jobs[key]
        try:
            while True:
                with self.lock:
                    job=self.jobs[key]
                    if not job['queue']:
                        result=self.get(pid);failed=[p['id'] for p in result['patches'] if p.get('error')];result.update(running=False,download_running=False,model_running=False,done_frac=1.0,eta_s=0.0,stage='Finished with failed patches' if failed else 'Finished',error=', '.join(failed) or None);self.save(result)
                        self._log(pid,result['stage'])
                        self.jobs.pop(key,None);return
                    task=job['queue'].pop(0);identity=task['ids'].pop(0)
                if stop.is_set():raise InterruptedError('Stopped')
                doc=self.get(pid);patch=next(p for p in doc['patches'] if p['id']==identity);mode=task['mode']
                t_item=time.perf_counter()
                self._log(pid,f"{identity}: {'building model' if mode=='model' else 'downloading map'}",stage=f"{identity}: {'building model' if mode=='model' else 'downloading map'}")
                self.patch_update(pid,identity,state='downloading' if not patch.get('mask') else patch.get('state','ready'),error=None)
                try:
                    patch=self.download(pid,patch,doc,stop)
                    if mode=='model':
                        with self.model_lock:
                            if stop.is_set():raise InterruptedError('Stopped')
                            self.build(pid,patch,doc,task['payload'],stop)
                    dt=time.perf_counter()-t_item
                    st_stats=self.stats.setdefault(pid,{'total':len(doc.get('selected') or [identity]),'done':0,'durations':[]})
                    st_stats['done']+=1;st_stats['durations'].append(dt)
                    done_c=st_stats['done'];total_c=max(done_c,st_stats['total']);rem=total_c-done_c
                    avg_s=sum(st_stats['durations'])/len(st_stats['durations']);eta_s=round(avg_s*rem,1)
                    done_frac=round(done_c/total_c,4)
                    rem_txt=f"about {self._fmt_secs(eta_s)} left" if rem else "all selected tiles done"
                    self._log(pid,f"{identity}: tile {done_c}/{total_c} finished in {dt:.1f} s · avg {avg_s:.1f} s/tile · {rem_txt}",done_count=done_c,total_count=total_c,done_frac=done_frac,avg_s=round(avg_s,2),eta_s=eta_s,last_tile_s=round(dt,2))
                except InterruptedError:raise
                except Exception as error:
                    self._log(pid,f"{identity}: failed — {getattr(error,'detail',error)}")
                    self.patch_update(pid,identity,state='failed' if not patch.get('mask') else 'ready',model_state='failed' if mode=='model' else patch.get('model_state','pending'),error=str(getattr(error,'detail',error)))
                with self.lock:
                    if task['ids']:
                        # Finish the selected row-major task; queued models preempt remaining downloads.
                        job['queue'].insert(0 if mode=='model' else len(job['queue']),task)
                    else:
                        latest=self.get(pid);latest[mode+'_running']=False;self.save(latest)
        except Exception as error:
            with self.lock:
                result=self.get(pid);result.update(running=False,download_running=False,model_running=False,stage='Stopped' if isinstance(error,InterruptedError) else 'Failed',error=str(error));self.save(result)
                self._log(pid,f"{result['stage']}: {result['error']}")
        finally:
            with self.lock:
                if self.jobs.get(key) is worker:self.jobs.pop(key,None)

    def build(self,pid,patch,doc,payload,stop):
        from app import formats as FM
        t_build=time.perf_counter()
        self.patch_update(pid,patch['id'],model_state='building',error=None)
        folder=self.path(pid)/patch['id'];folder.mkdir(exist_ok=True);token=uuid.uuid4().hex[:8];paths=[];lamps=[]
        mask=self.mask_get(patch['mask']['id']);image=Image.open(mask['path']).convert('L');w,h=image.size;m=patch['m'];sx=(m[2]-m[0])/w;sy=(m[3]-m[1])/h
        # Resolution is square in projected space, so metre scaling is uniform within each tile.
        scale=(sx+sy)/2;map_size=(doc['width_m'],doc['height_m'])
        method=payload.get('method') or doc.get('method') or 'original'
        picture=None
        if patch.get('area'):
            area_dir=self.coords_root/patch['area']['key']
            candidate=area_dir/('street_preview.png' if (method=='fast' and (area_dir/'street_preview.png').exists()) else 'street.png')
            if candidate.exists():
                picture=Image.open(candidate).convert('RGB')
                if method!='fast':picture=picture.resize(image.size)
        if picture is None:
            a=np.asarray(image);rgb=np.empty((h,w,3),np.uint8);rgb[:]=[131,128,108];rgb[a>127]=[64,68,72];picture=Image.fromarray(rgb)
        if method=='fast':
            from app import vector_roads as VR
            out=folder/f'model_{token}.glb'
            self._log(pid,f"{patch['id']}: building fast vector 3D model",stage=f"{patch['id']}: fast vector 3D")
            area_info=patch.get('area') or {}
            geojson=(self.coords_root/area_info['key']/'roads.geojson') if area_info.get('key') else None
            VR.build_vector_glb(out,doc['width_m'],doc['height_m'],extent=area_info.get('extent'),roads_geojson=geojson,mask_path=mask['path'],ground_image=picture,patch_rect_m=m)
            report={'lamps':[],'method':'fast','active_revision':doc['revision'],'context':'fast vector roads (Blosm-style)','bytes':out.stat().st_size}
            out.with_suffix('.json').write_text(json.dumps(report),encoding='utf-8')
            self.patch_update(pid,patch['id'],model_state='ready',model=f'/api/large-areas/{pid}/model/{patch["id"]}/{out.name}',model_revision=doc['revision'],model_bytes=out.stat().st_size)
            self._log(pid,f"{patch['id']}: fast vector 3D ready ({time.perf_counter()-t_build:.2f} s, {out.stat().st_size/1024:.0f} KB)")
            return
        number=0;detail_idx=0
        for section in sections(m,doc['active_areas'],doc['active_enabled']):
            x0,y0,x1,y1=section['rect'];px=[max(0,round((x0-m[0])/sx)),max(0,round((y0-m[1])/sy)),min(w,round((x1-m[0])/sx)),min(h,round((y1-m[1])/sy))]
            if px[2]<=px[0] or px[3]<=px[1]:continue
            if stop.is_set():raise InterruptedError('Stopped')
            if section['detail']=='context':
                out=folder/f'{token}_{number}.glb';number+=1;write_context(out,picture.crop(px),[m[0]+px[0]*sx,m[1]+px[1]*sy,m[0]+px[2]*sx,m[1]+px[3]*sy],map_size);paths.append(out);continue
            for yy in range(px[1],px[3],PROCESS_SIDE):
                for xx in range(px[0],px[2],PROCESS_SIDE):
                    if stop.is_set():raise InterruptedError('Stopped after completing the current chunk')
                    crop=[xx,yy,min(px[2],xx+PROCESS_SIDE),min(px[3],yy+PROCESS_SIDE)]
                    if not np.any(np.asarray(image.crop(crop))>127):
                        out=folder/f'{token}_{number}.glb';number+=1;write_context(out,picture.crop(crop),[m[0]+crop[0]*sx,m[1]+crop[1]*sy,m[0]+crop[2]*sx,m[1]+crop[3]*sy],map_size);paths.append(out);continue
                    detail_idx+=1;t_chunk=time.perf_counter()
                    sample=[max(0,crop[0]-64),max(0,crop[1]-64),min(w,crop[2]+64),min(h,crop[3]+64)]
                    file=folder/f'chunk_{token}_{number}.png';image.crop(sample).save(file)
                    record=self.register(file,scale,pid,patch['id']);texture,model=chunk_settings(payload,patch,[m[0]+sample[0]*sx,m[1]+sample[1]*sy],scale)
                    texture.update(mask=record['id'],scale=scale,output_scale=min(2,float(texture.get('output_scale',1))))
                    self._log(pid,f"{patch['id']}: chunk {detail_idx} ({sample[2]-sample[0]}×{sample[3]-sample[1]} px) — generating texture",stage=f"{patch['id']}: chunk {detail_idx} texture")
                    generation=self.generate(dict(texture,_area_layers=payload.get('layers'),_area_decal_mode=model.get('decals','separate'),_skip_surface_cache=True,_fast_png=True));model.update(generation=generation['id'],mesh='tiled')
                    self._log(pid,f"{patch['id']}: chunk {detail_idx} — building 3D model",stage=f"{patch['id']}: chunk {detail_idx} 3D")
                    result=self.model(model);source=self.artifact(result['url']);out=folder/f'{token}_{number}.glb';number+=1
                    position=[m[0]+(sample[0]+sample[2])/2*sx-map_size[0]/2,0,m[1]+(sample[1]+sample[3])/2*sy-map_size[1]/2]
                    clipped=folder/f'clip_{token}_{number}.glb';cx=(sample[0]+sample[2])/2;cy=(sample[1]+sample[3])/2
                    keep=[(crop[0]-cx)*scale,(crop[1]-cy)*scale,(crop[2]-cx)*scale,(crop[3]-cy)*scale]
                    clip_model(source,clipped,keep);place_glb(clipped,out,position,[sx/scale,1,sy/scale]);clipped.unlink();paths.append(out)
                    self._log(pid,f"{patch['id']}: chunk {detail_idx} ready ({time.perf_counter()-t_chunk:.1f} s)")
                    for lamp in result.get('lamps',[]):
                        q=copy.deepcopy(lamp)
                        if isinstance(q,list) and not (keep[0]<=q[0]<keep[2] and keep[1]<=q[2]<keep[3]):continue
                        if isinstance(q,list):q[0]=q[0]*sx/scale+position[0];q[2]=q[2]*sy/scale+position[2]
                        elif isinstance(q,dict):
                            if 'x' in q:q['x']+=position[0]
                            if 'z' in q:q['z']+=position[2]
                        lamps.append(q)
        if not paths:raise ValueError('Patch has no modelable pixels')
        out=folder/f'model_{token}.glb'
        if len(paths)==1:os.replace(paths[0],out)
        else:
            self._log(pid,f"{patch['id']}: merging {len(paths)} GLB parts",stage=f"{patch['id']}: merging 3D model")
            FM.merge_glbs(paths,out)
        for part in paths:
            if part.exists():part.unlink()
        report={'lamps':lamps,'active_revision':doc['revision'],'context':'textured ground, two triangles per inactive section','bytes':out.stat().st_size}
        out.with_suffix('.json').write_text(json.dumps(report),encoding='utf-8')
        self.patch_update(pid,patch['id'],model_state='ready',model=f'/api/large-areas/{pid}/model/{patch["id"]}/{out.name}',model_revision=doc['revision'],model_bytes=out.stat().st_size)
        self._log(pid,f"{patch['id']}: 3D model ready ({time.perf_counter()-t_build:.1f} s, {out.stat().st_size/1024:.0f} KB)")

    def export(self,pid,ids):
        doc=self.get(pid);patches=selected(doc,ids)
        if any(p.get('model_state')!='ready' or p.get('model_revision')!=doc['revision'] for p in patches):raise ValueError('Generate the selected patches with the current Active Areas before downloading')
        target=self.path(pid)/('selected_'+uuid.uuid4().hex[:8]+'.zip')
        with zipfile.ZipFile(target,'w',zipfile.ZIP_STORED) as archive:
            for p in patches:archive.write(self.path(pid)/p['id']/Path(p['model']).name,p['id']+'.glb')
            archive.writestr('patches.json',json.dumps({'project':pid,'size_m':[doc['width_m'],doc['height_m']],'patches':[{'id':p['id'],'row':p['row'],'col':p['col'],'file':p['id']+'.glb','m':p['m']} for p in patches],'coordinates':'metres, Y up, entire project centered at origin; import without moving'},indent=2))
        return target


def mount(app,service):
    from fastapi import HTTPException
    from fastapi.responses import FileResponse
    def call(fn,*args):
        try:return fn(*args)
        except (ValueError,TypeError,KeyError,OverflowError) as error:raise HTTPException(400,str(error))

    @app.post('/api/large-areas/plan')
    def create(payload:dict):return call(service.create,payload)

    @app.post('/api/large-areas/stop-active')
    def stop_active():return {'stopped':call(service.stop_all)}

    @app.get('/api/large-areas/{pid}')
    def state(pid:str):return call(service.get,pid)

    @app.post('/api/large-areas/{pid}/settings')
    def settings(pid:str,payload:dict):return call(service.update,pid,payload)

    @app.post('/api/large-areas/{pid}/start')
    def start(pid:str,payload:dict):return call(service.start,pid,payload)

    @app.post('/api/large-areas/{pid}/stop')
    def stop(pid:str):return call(service.stop,pid)

    @app.post('/api/large-areas/{pid}/export')
    def export(pid:str,payload:dict):
        file=call(service.export,pid,payload.get('patches'));return {'url':f'/api/large-areas/{pid}/download/{file.name}'}

    @app.get('/api/large-areas/{pid}/download/{name}')
    def download(pid:str,name:str):
        import re
        root=call(service.path,pid)
        if not re.fullmatch(r'selected_[0-9a-f]{8}\.zip',name) or not (root/name).is_file():raise HTTPException(404,'Unknown download')
        return FileResponse(root/name,media_type='application/zip',filename='road-patches.zip')

    @app.get('/api/large-areas/{pid}/preview/{patch}')
    def preview(pid:str,patch:str):
        doc=call(service.get,pid)
        if patch not in {p['id'] for p in doc['patches']}:raise HTTPException(404,'Unknown patch')
        file=service.path(pid)/(patch+'_preview.jpg')
        if not file.is_file():raise HTTPException(404,'Map is not ready')
        return FileResponse(file,media_type='image/jpeg')

    @app.get('/api/large-areas/{pid}/model/{patch}/{name}')
    def model(pid:str,patch:str,name:str):
        import re
        doc=call(service.get,pid)
        if patch not in {p['id'] for p in doc['patches']} or not re.fullmatch(r'model_[0-9a-f]{8}\.(glb|json)',name):raise HTTPException(404,'Unknown model')
        file=service.path(pid)/patch/name
        if not file.is_file():raise HTTPException(404,'Model is not ready')
        return FileResponse(file,media_type='model/gltf-binary' if name.endswith('.glb') else 'application/json')
