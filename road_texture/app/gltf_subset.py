"""Remove resources outside an extracted object's dependency graph."""
import copy


def compact(document,binary):
    supported={'KHR_mesh_quantization','KHR_texture_transform','KHR_texture_basisu','EXT_texture_webp','EXT_texture_avif','KHR_lights_punctual','EXT_mesh_gpu_instancing','KHR_draco_mesh_compression'}
    extensions=set(document.get('extensionsUsed',[]))|set(document.get('extensionsRequired',[]))
    if any(e not in supported and (not e.startswith('KHR_materials_') or e=='KHR_materials_variants') for e in extensions):
        return document,binary  # Unknown extension indices must not be guessed/remapped.
    if any('skin' in n for n in document['nodes']):return document,binary
    d=copy.deepcopy(document)
    used={key:set() for key in ('meshes','accessors','materials','textures','images','samplers','bufferViews')}
    for node in d['nodes']:
        if 'mesh' in node:used['meshes'].add(node['mesh'])
        used['accessors'].update(node.get('extensions',{}).get('EXT_mesh_gpu_instancing',{}).get('attributes',{}).values())
    for index in used['meshes']:
        for p in d['meshes'][index]['primitives']:
            used['accessors'].update(p['attributes'].values())
            if 'indices' in p:used['accessors'].add(p['indices'])
            if 'material' in p:used['materials'].add(p['material'])
            for target in p.get('targets',[]):used['accessors'].update(target.values())
            draco=p.get('extensions',{}).get('KHR_draco_mesh_compression')
            if draco:used['bufferViews'].add(draco['bufferView'])
    def textures(value,remap=None):
        if isinstance(value,dict):
            for key,item in value.items():
                if (key.endswith('Texture') or key=='texture') and isinstance(item,dict) and 'index' in item:
                    if remap is None:used['textures'].add(item['index'])
                    else:item['index']=remap[item['index']]
                else:textures(item,remap)
        elif isinstance(value,list):
            for item in value:textures(item,remap)
    for index in used['materials']:
        material=d['materials'][index];textures(material)
        relief=material.get('extras',{}).get('relief')
        if relief and 'index' in relief:used['textures'].add(relief['index'])
    for index in used['textures']:
        texture=d['textures'][index]
        if 'source' in texture:used['images'].add(texture['source'])
        if 'sampler' in texture:used['samplers'].add(texture['sampler'])
        for ext in texture.get('extensions',{}).values():
            if isinstance(ext,dict) and 'source' in ext:used['images'].add(ext['source'])
    for index in used['images']:
        if 'bufferView' in d['images'][index]:used['bufferViews'].add(d['images'][index]['bufferView'])
    for index in used['accessors']:
        a=d['accessors'][index]
        if 'bufferView' in a:used['bufferViews'].add(a['bufferView'])
        if a.get('sparse'):
            for key in ('indices','values'):used['bufferViews'].add(a['sparse'][key]['bufferView'])
    if all(len(indices)==len(d.get(key,[])) for key,indices in used.items()) and sum(v['byteLength']+3 for v in d.get('bufferViews',[]))>=len(binary):
        return document,binary  # Whole scenes normally already share their resources.
    maps={key:{old:new for new,old in enumerate(sorted(indices))} for key,indices in used.items()}
    for key,indices in used.items():
        if key in d:d[key]=[d[key][old] for old in sorted(indices)]
    blob=bytearray()
    for view in d.get('bufferViews',[]):
        start=view.get('byteOffset',0);size=view['byteLength']
        blob.extend(b'\0'*((-len(blob))%4));view.update(buffer=0,byteOffset=len(blob));blob.extend(binary[start:start+size])
    for a in d.get('accessors',[]):
        if 'bufferView' in a:a['bufferView']=maps['bufferViews'][a['bufferView']]
        if a.get('sparse'):
            for key in ('indices','values'):a['sparse'][key]['bufferView']=maps['bufferViews'][a['sparse'][key]['bufferView']]
    for image in d.get('images',[]):
        if 'bufferView' in image:image['bufferView']=maps['bufferViews'][image['bufferView']]
    for texture in d.get('textures',[]):
        if 'source' in texture:texture['source']=maps['images'][texture['source']]
        if 'sampler' in texture:texture['sampler']=maps['samplers'][texture['sampler']]
        for ext in texture.get('extensions',{}).values():
            if isinstance(ext,dict) and 'source' in ext:ext['source']=maps['images'][ext['source']]
    for material in d.get('materials',[]):
        textures(material,maps['textures']);relief=material.get('extras',{}).get('relief')
        if relief and 'index' in relief:relief['index']=maps['textures'][relief['index']]
    for mesh in d.get('meshes',[]):
        for p in mesh['primitives']:
            p['attributes']={key:maps['accessors'][value] for key,value in p['attributes'].items()}
            if 'indices' in p:p['indices']=maps['accessors'][p['indices']]
            if 'material' in p:p['material']=maps['materials'][p['material']]
            if p.get('targets'):p['targets']=[{key:maps['accessors'][value] for key,value in target.items()} for target in p['targets']]
            draco=p.get('extensions',{}).get('KHR_draco_mesh_compression')
            if draco:draco['bufferView']=maps['bufferViews'][draco['bufferView']]
    for node in d['nodes']:
        if 'mesh' in node:node['mesh']=maps['meshes'][node['mesh']]
        attributes=node.get('extensions',{}).get('EXT_mesh_gpu_instancing',{}).get('attributes')
        if attributes is not None:
            node['extensions']['EXT_mesh_gpu_instancing']['attributes']={key:maps['accessors'][value] for key,value in attributes.items()}
    d['buffers']=[{'byteLength':len(blob)}]
    return d,bytes(blob)


def narrow_indices(document, binary):
    """
    Triangle lists stored as 32-bit numbers rewritten as 16-bit wherever every index is under
    65,535: lossless (the same triangles), about a quarter smaller on most building and object
    meshes. Shared, strided, sparse or compressed index data is left as it is.
    """
    import numpy as np
    d = copy.deepcopy(document)
    views = {}
    for a in d.get('accessors', []):
        if 'bufferView' in a:
            views[a['bufferView']] = views.get(a['bufferView'], 0) + 1
    tail, done, changed = bytearray(binary), set(), False
    for mesh in d.get('meshes', []):
        for p in mesh['primitives']:
            i = p.get('indices')
            if i is None or i in done or p.get('extensions', {}).get('KHR_draco_mesh_compression'):
                continue
            done.add(i)
            a = d['accessors'][i]
            if a.get('componentType') != 5125 or a.get('type') != 'SCALAR' or a.get('sparse') or 'bufferView' not in a or not a.get('count'):
                continue
            v = d['bufferViews'][a['bufferView']]
            if v.get('byteStride') or views.get(a['bufferView'], 0) != 1:
                continue
            start = v.get('byteOffset', 0) + a.get('byteOffset', 0)
            if start + 4 * a['count'] > len(binary):
                continue
            values = np.frombuffer(binary, dtype='<u4', count=a['count'], offset=start)
            if int(values.max()) >= 65535:
                continue
            tail.extend(b'\0' * ((-len(tail)) % 4))
            v['byteOffset'], v['byteLength'] = len(tail), 2 * a['count']
            tail.extend(values.astype('<u2').tobytes())
            a.pop('byteOffset', None)
            a['componentType'] = 5123
            changed = True
    if not changed:
        return document, binary
    d['buffers'] = [{'byteLength': len(tail)}]
    return compact(d, bytes(tail))       # drops the 32-bit copies no view points at any more
