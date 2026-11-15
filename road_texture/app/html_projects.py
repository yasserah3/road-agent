"""Linked generated HTML projects, revisioned scene/UI edits and original-file updates."""
from pathlib import Path
from html.parser import HTMLParser
import copy
import json
import re
import secrets
import threading
import time
import uuid
from collections import OrderedDict
from app import ui_commands as UC
from app import button_actions as BA

def script_json(value):return json.dumps(value,separators=(',',':')).replace('<','\\u003c').replace('\u2028','\\u2028').replace('\u2029','\\u2029')
def block(html,identity):
    match=re.search(r'<script\b[^>]*\bid=["\']'+re.escape(identity)+r'["\'][^>]*>(.*?)</script\s*>',html,re.I|re.S)
    if not match:raise ValueError('Choose an HTML scene exported by Road Agent (missing '+identity+').')
    return match,json.loads(match[1])
def replace_block(html,identity,value):
    match,_=block(html,identity);return html[:match.start(1)]+script_json(value)+html[match.end(1):]
def safe(identity):
    if not re.fullmatch('[a-f0-9]{12}',identity):raise ValueError('Invalid HTML project ID.')
    return identity

class Inventory(HTMLParser):
    def __init__(self,html):
        super().__init__(convert_charrefs=True);self.html=html;self.offsets=[0];self.edits=[];self.elements=[];self.stack=[];self.skip=0
        for m in re.finditer('\n',html):self.offsets.append(m.end())
        self.feed(html)
    def handle_starttag(self,tag,attrs):
        attrs=dict(attrs)
        if tag in ('script','style'):self.skip+=1
        parent=next((s['section'] for s in reversed(self.stack) if s.get('section')),None)
        section={'header':'Header','footer':'Footer','nav':'Tabs','aside':'Panels'}.get(tag,parent or 'Other')
        entry={'tag':tag,'section':section,'text':''}
        if tag not in ('area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr'):self.stack.append(entry)
        if self.skip or tag not in ('header','footer','nav','aside','section','button','label','h1','h2','h3','p','img','select','input','div','a'):return
        if attrs.get('id') in ('viewport','loading','floorHover') or attrs.get('data-road-internal') is not None:return
        identity=attrs.get('data-rta-ui') or attrs.get('id') or 'ui_'+str(len(self.elements)+1)
        if not re.fullmatch(r'[A-Za-z_][A-Za-z0-9_.:-]{0,120}',identity):return
        if 'data-rta-ui' not in attrs:
            pos=self.offsets[self.getpos()[0]-1]+self.getpos()[1];raw=self.get_starttag_text();end=pos+len(raw)- (2 if raw.endswith('/>') else 1)
            self.edits.append((end,' data-rta-ui="'+identity+'"'))
        kind={'button':'button','nav':'tab','header':'header','footer':'footer','img':'image','aside':'panel','section':'panel','div':'panel'}.get(tag,'label')
        entry.update(id=identity,kind=kind,label=attrs.get('aria-label') or attrs.get('alt') or attrs.get('title') or attrs.get('id') or tag)
        self.elements.append(entry)
    def handle_startendtag(self,tag,attrs):self.handle_starttag(tag,attrs);self.handle_endtag(tag)
    def handle_endtag(self,tag):
        for i in range(len(self.stack)-1,-1,-1):
            if self.stack[i]['tag']==tag:
                del self.stack[i:];break
        if tag in ('script','style'):self.skip=max(0,self.skip-1)
    def handle_data(self,data):
        if self.skip:return
        for item in self.stack:
            if 'id' in item and len(item['text'])<100:item['text']+=' '+data.strip()
    def result(self):
        html=self.html
        for offset,text in reversed(self.edits):html=html[:offset]+text+html[offset:]
        return html,[{**{k:v for k,v in e.items() if k!='text'},'label':e['text'].strip()[:90] or e['label']} for e in self.elements]

STYLE_KEYS={'width','height','left','top','right','bottom','fontSize','borderRadius','opacity','padding','gap','color','background','borderColor','zIndex','minWidth','minHeight','maxWidth','maxHeight','boxSizing','display','alignItems','justifyContent','flexWrap','flexDirection','fontWeight','textAlign'}
def clean_inventory(items):
    if not isinstance(items,list) or len(items)>2000:raise ValueError('Invalid UI inventory.')
    out={}
    for item in items:
        identity=str(item.get('id',''));kind=item.get('kind')
        if not re.fullmatch(r'[A-Za-z_][A-Za-z0-9_.:-]{0,120}',identity) or kind not in UC.KINDS:raise ValueError('Invalid UI element.')
        out[identity]={'id':identity,'kind':kind,'tag':str(item.get('tag','div'))[:20],'label':str(item.get('label',identity))[:160],'section':str(item.get('section','Other'))[:30]}
    return list(out.values())

def clean_element(value):
    result={}
    for key in ('id','kind','tag','label','text','image','parent','anchor','style','style_source','created','hidden','live','slider','action','motion','replace_motion'):
        if key in value:result[key]=value[key]
    if result.get('style') not in (*UC.STYLES,None,'original'):raise ValueError('Unknown UI style.')
    if result.get('anchor') not in (*UC.ANCHORS,None,''):raise ValueError('Unknown UI anchor.')
    if 'image' in result and result['image'] and not re.match(r'^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$',result['image']):raise ValueError('Use an uploaded PNG, JPEG or WebP image.')
    if result.get('motion') not in (None,'none','subtle','lift','glow','press'):raise ValueError('Choose a supported motion.')
    if 'replace_motion' in result and not isinstance(result['replace_motion'],bool):raise ValueError('Invalid motion replacement setting.')
    if 'slider' in result:result['slider']=UC.slider_values(result['slider'])
    if 'action' in result:result['action']=BA.validate(result['action'],partial=True)
    styles={}
    for k,v in value.get('css',{}).items():
        if k not in STYLE_KEYS:raise ValueError('Unsupported style property: '+k)
        v=str(v)
        if len(v)>120 or any(c in v for c in ';{}<>') or 'url(' in v.lower():raise ValueError('Invalid style value.')
        if k in ('color','background','borderColor'):
            if not re.fullmatch(r'#[0-9a-fA-F]{3,8}|[a-zA-Z]+|rgba?\([\d., %]+\)',v):raise ValueError('Use a CSS colour, not a style declaration.')
        elif k in {'boxSizing','display','alignItems','justifyContent','flexWrap','flexDirection','textAlign'}:
            allowed={'boxSizing':['border-box','content-box'],'display':['flex','grid','block','inline-flex'],'alignItems':['center','start','end','stretch'],'justifyContent':['center','flex-start','flex-end','space-between'],'flexWrap':['wrap','nowrap'],'flexDirection':['row','column'],'textAlign':['left','center','right']}
            if v not in allowed[k]:raise ValueError('Invalid layout value.')
        else:
            if not re.fullmatch(r'-?\d+(\.\d+)?(px|%|vh|vw)?',v):raise ValueError('Use a numeric style value.')
            number=float(re.match(r'-?\d+(\.\d+)?',v)[0])
            if not -10000<=number<=10000:raise ValueError('Style value is out of range.')
        styles[k]=v
    result['css']=styles;return result

class ProjectStore:
    def __init__(self,root,ui):
        self.root=Path(root);self.root.mkdir(exist_ok=True);self.ui=Path(ui);self.lock=threading.RLock();self.selections={};self.cache=OrderedDict()
    def load(self,identity):
        path=self.root/safe(identity)/'project.json'
        if not path.exists():raise ValueError('HTML project not found.')
        stamp=path.stat().st_mtime_ns
        with self.lock:
            cached=self.cache.get(identity)
            if cached is None or cached[0]!=stamp:
                cached=(stamp,json.loads(path.read_text(encoding='utf-8')));self.cache[identity]=cached
            self.cache.move_to_end(identity)
            while len(self.cache)>3:self.cache.popitem(last=False)
            result=dict(cached[1]);draft=self.path(result)/'drafts.json'
            if draft.exists():result['drafts']=json.loads(draft.read_text(encoding='utf-8'))
            return result
    def path(self,p):return self.root/p['id']
    def save(self,p):
        p={k:v for k,v in p.items() if k!='drafts'}
        path=self.path(p)/'project.json';temp=path.with_suffix('.tmp');temp.write_text(json.dumps(p),encoding='utf-8');temp.replace(path)
        (self.path(p)/'project-info.json').write_text(json.dumps({'id':p['id'],'name':p['name']}),encoding='utf-8')
        self.cache[p['id']]=(path.stat().st_mtime_ns,p)
    def public(self,p,summary=False):return {**{k:v for k,v in p.items() if k not in ('token','original_path') and not (summary and k=='state')},'original_linked':bool(p.get('original_path'))}
    def document(self,p):
        html=(self.path(p)/'template.html').read_text(encoding='utf-8');html=replace_block(html,'road-scene',p['state'])
        html=re.sub(r'<script\b[^>]*id=["\']road-project-(?:data|client)["\'][^>]*>.*?</script\s*>','',html,flags=re.S|re.I)
        config={'project':p['id'],'base':p['base'],'token':p['token'],'scene_revision':p['scene_revision'],'ui_revision':p['ui_revision'],'ui':p['ui']}
        script=(self.ui/'ui-design.js').read_text(encoding='utf-8').replace('export ','')+'\n'+(self.ui/'ui-button-actions.js').read_text(encoding='utf-8').replace('export async function runButtonAction','async function runButtonAction')+'\n'+(self.ui/'html-live-client.js').read_text(encoding='utf-8')
        addition='<script id="road-project-data" type="application/json">'+script_json(config)+'</script><script id="road-project-client">'+script.replace('</script','<\\/script')+'</script>'
        return html.replace('</body>',addition+'</body>')
    def persist(self,p):
        html=self.document(p);(self.path(p)/'viewer.html').write_text(html,encoding='utf-8')
        if p.get('original_path'):
            path=Path(p['original_path'])
            # The path was acquired only from the native picker, never an arbitrary API argument.
            if not path.exists():raise ValueError('The linked original HTML moved. Relink it before updating.')
            if not p.get('backed_up'):
                backup=path.with_name(path.stem+'.before-link'+path.suffix)
                if not backup.exists():backup.write_bytes(path.read_bytes())
                p['backed_up']=True
            temp=path.with_name(path.name+'.road-update.tmp');temp.write_text(html,encoding='utf-8');temp.replace(path)
        self.save(p);return html
    def create(self,html,name,base,selection=None):
        if selection and selection not in self.selections:raise ValueError('The original-file selection expired. Select the file again.')
        _,state=block(html,'road-scene');block(html,'road-libraries')
        if state.get('format')!='road-agent-web':raise ValueError('Unsupported HTML scene format.')
        html,inventory=Inventory(html).result();ui={}
        try:_,old=block(html,'road-project-data');ui=old.get('ui',{})
        except ValueError:pass
        identity=uuid.uuid4().hex[:12];folder=self.root/identity;folder.mkdir()
        original=self.selections.pop(selection,None) if selection else None
        p={'id':identity,'name':name[:160],'revision':1,'scene_revision':1,'ui_revision':1,'token':secrets.token_urlsafe(32),'base':base.rstrip('/'),
           'original_path':str(original) if original else None,'state':state,'ui':ui,'inventory':inventory}
        (folder/'template.html').write_text(replace_block(html,'road-scene',{}),encoding='utf-8');self.persist(p);return p
    def update(self,identity,payload):
        p=self.load(identity)
        if payload.get('revision')!=p['revision']:raise ValueError('HTML project changed. Reopen it before saving to avoid overwriting other edits.')
        if 'inventory' in payload:
            merged={e['id']:e for e in p['inventory']};merged.update({e['id']:e for e in clean_inventory(payload['inventory'])});p['inventory']=list(merged.values())
        if 'state' in payload:
            if payload['state'].get('format')!='road-agent-web':raise ValueError('Invalid scene snapshot.')
            p['state']=payload['state'];p['scene_revision']+=1
        if 'ui' in payload:
            p['ui']=copy.deepcopy(p['ui'])
            known={e['id'] for e in p['inventory']}|set(p['ui']);updates=payload['ui']
            for identity,value in updates.items():
                if identity not in known and not value.get('created'):raise ValueError('Unknown UI element.')
                if not re.fullmatch(r'[A-Za-z_][A-Za-z0-9_.:-]{0,120}',identity):raise ValueError('Invalid element identity.')
                p['ui'][identity]=clean_element(value)
                if 'action' in p['ui'][identity]:p['ui'][identity]['action']=BA.validate(p['ui'][identity]['action'])
            p['ui_revision']+=1
            p.pop('drafts',None)
        p['revision']+=1;self.persist(p)
        if 'ui' in payload:(self.path(p)/'drafts.json').unlink(missing_ok=True)
        return p

def register(app,work,ui):
    from fastapi import HTTPException, Request
    from fastapi.responses import HTMLResponse,Response,FileResponse
    store=ProjectStore(Path(work)/'html-projects',ui);app.state.html_projects=store
    def fail(e):raise HTTPException(409 if 'changed.' in str(e) else 400,str(e))
    @app.get('/api/html-projects')
    def listing():
        out=[]
        for path in store.root.glob('*/project.json'):
            info=path.with_name('project-info.json')
            if not info.exists():
                p=store.load(path.parent.name);info.write_text(json.dumps({'id':p['id'],'name':p['name']}),encoding='utf-8')
            out.append(json.loads(info.read_text(encoding='utf-8')))
        return {'projects':out}
    @app.post('/api/html-projects/pick-original')
    def pick_original():
        try:
            from app.native_dialogs import choose_html_file
            path=choose_html_file()
            if not path:return {'cancelled':True}
            path=Path(path).resolve()
            if path.suffix.lower()!='.html':raise ValueError('Select an HTML file.')
            selection=secrets.token_urlsafe(24);store.selections[selection]=path
            return {'selection':selection,'name':path.name,'bytes':path.stat().st_size}
        except (ValueError,OSError,ImportError) as e:fail(e)
    @app.post('/api/html-projects')
    def create(payload:dict,request:Request):
        try:
            with store.lock:
                html=payload.get('html')
                if html is None:
                    selected=store.selections.get(payload.get('selection'))
                    if not selected:raise ValueError('Choose the original HTML file again.')
                    html=selected.read_text(encoding='utf-8-sig')
                upgrade=payload.get('upgrade')
                if upgrade:
                    runtime=r'<script\b[^>]*>\s*\(async function viewerRuntime\(\)[\s\S]*?</script>'
                    libraries=r'<script\b(?=[^>]*\bid=["\']road-libraries["\'])[^>]*>[\s\S]*?</script>'
                    if not re.search(runtime,html,re.I) or not re.search(libraries,html,re.I):raise ValueError('Export this HTML once with the updated app before linking.')
                    html=re.sub(runtime,lambda m:upgrade['runtime'],html,flags=re.I);html=re.sub(libraries,lambda m:upgrade['libraries'],html,flags=re.I)
                p=store.create(html,str(payload.get('name','Linked scene')),str(request.base_url),payload.get('selection'))
            return {k:p[k] for k in ('id','name','revision')} if payload.get('summary') else store.public(p)
        except (ValueError,KeyError,OSError) as e:fail(e)
    @app.get('/api/html-projects/{identity}')
    def get(identity:str,summary:bool=False):
        try:return store.public(store.load(identity),summary)
        except ValueError as e:fail(e)
    @app.get('/api/html-projects/{identity}/drafts')
    def drafts(identity:str):
        try:
            p=store.load(identity);return {'drafts':p.get('drafts',{}),'revision':p['revision']}
        except ValueError as e:fail(e)
    @app.post('/api/html-projects/{identity}')
    def update(identity:str,payload:dict):
        try:
            with store.lock:return store.public(store.update(identity,payload),bool(payload.get('summary')))
        except (ValueError,OSError,KeyError,TypeError) as e:fail(e)
    @app.get('/api/html-projects/{identity}/document')
    def document(identity:str):
        try:
            p=store.load(identity);path=store.path(p)/'viewer.html'
            if not path.exists():path.write_text(store.document(p),encoding='utf-8')
            return FileResponse(path,media_type='text/html',headers={'Cache-Control':'no-store'})
        except ValueError as e:fail(e)
    @app.get('/api/html-projects/{identity}/live')
    def live(identity:str,token:str,scene_since:int=0,ui_since:int=0):
        try:
            p=store.load(identity)
            if not secrets.compare_digest(token,p['token']):raise HTTPException(403,'Invalid project link.')
            result={k:p[k] for k in ('revision','scene_revision','ui_revision')};result['drafts']=p.get('drafts',{})
            if scene_since!=p['scene_revision']:result['state']=p['state']
            if ui_since!=p['ui_revision']:result['ui']=p['ui']
            return Response(script_json(result),media_type='application/json',headers={'Access-Control-Allow-Origin':'*','Cache-Control':'no-store'})
        except ValueError as e:fail(e)
    @app.post('/api/html-projects/{identity}/command')
    def command(identity:str,payload:dict):
        try:
            p=store.load(identity);elements=[*p['inventory'],*[v for v in p['ui'].values() if v.get('created')]]
            if 'elements' in payload:
                elements=clean_inventory(payload['elements'])
            selected=payload.get('selected');elements.sort(key=lambda e:e['id']!=selected)
            text=payload.get('command','')
            if selected and any(e['id']==selected for e in elements) and re.search(r'\b(it|this|selected)\b',text,re.I) and not re.search(r'["\']',text):text+=' "'+selected+'"'
            plan=UC.plan(text,elements)
            if payload.get('target'):
                command=payload.get('command','')+' "'+str(payload['target']).replace('"','')+'"';plan=UC.plan(command,elements)
            if payload.get('answers'):plan=UC.supply(plan,payload['answers'])
            return plan
        except (ValueError,KeyError,TypeError) as e:fail(e)
    @app.post('/api/html-projects/{identity}/preview')
    def preview(identity:str,payload:dict):
        try:
            values=payload.get('ui',{})
            if not isinstance(values,dict) or len(values)>2000:raise ValueError('Invalid UI preview.')
            with store.lock:
                p=store.load(identity);drafts={} if payload.get('replace') else dict(p.get('drafts',{}))
                for key,value in values.items():
                    if not re.fullmatch(r'[A-Za-z_][A-Za-z0-9_.:-]{0,120}',key):raise ValueError('Invalid UI element.')
                    drafts[key]={**clean_element({**value,'id':key}),'_draft_time':time.time()}
                path=store.path(p)/'drafts.json';temp=path.with_suffix('.tmp');temp.write_text(json.dumps(drafts),encoding='utf-8');temp.replace(path)
            return {'ok':True}
        except (ValueError,KeyError,TypeError) as e:fail(e)
    @app.post('/api/html-projects/{identity}/draft')
    async def draft(identity:str,token:str,request:Request):
        try:
            value=await request.json()
            with store.lock:
                p=store.load(identity)
                if not secrets.compare_digest(token,p['token']):raise HTTPException(403,'Invalid project link.')
                known={e['id'] for e in p['inventory']}|set(p['ui'])
                if value.get('id') not in known:raise ValueError('Unknown UI element.')
                drafts={**p.get('drafts',{}),value['id']:{**clean_element(value),'_draft_time':time.time()}};path=store.path(p)/'drafts.json';temp=path.with_suffix('.tmp');temp.write_text(json.dumps(drafts),encoding='utf-8');temp.replace(path)
            return Response('{"ok":true}',media_type='application/json',headers={'Access-Control-Allow-Origin':'*'})
        except (ValueError,KeyError,TypeError) as e:fail(e)
    return store
