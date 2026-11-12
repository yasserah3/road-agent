"""Attribute-preserving cuts for imported floor volumes, in source-local metres."""
import numpy as np
from shapely.geometry import Polygon


def triangles(points):
    """Ear clipping of a reviewed simple outline; no hull or bounding-box substitution."""
    polygon=Polygon(points).simplify(1e-9,preserve_topology=True)
    if not polygon.is_valid or polygon.area<.01:raise ValueError('Use a simple floor outline with a visible area.')
    ps=np.asarray(polygon.exterior.coords[:-1],float)
    cross=lambda a,b:float(a[0]*b[1]-a[1]*b[0])
    if sum(cross(ps[i],ps[(i+1)%len(ps)]) for i in range(len(ps)))<0:ps=ps[::-1]
    ids=list(range(len(ps)));out=[]
    while len(ids)>3:
        for j,b in enumerate(ids):
            a,c=ids[j-1],ids[(j+1)%len(ids)];A,B,C=ps[[a,b,c]]
            if cross(B-A,C-B)<=1e-10:continue
            if any(all(cross(v-u,ps[k]-u)>=-1e-10 for u,v in [(A,B),(B,C),(C,A)]) for k in ids if k not in (a,b,c)):continue
            out.append([A,B,C]);ids.pop(j);break
        else:raise ValueError('Remove repeated or collinear outline corners before applying the floor.')
    out.append(ps[ids]);return out


def compact(p):
    used,inverse=np.unique(np.asarray(p['indices']).reshape(-1),return_inverse=True)
    return {**p,**{k:np.asarray(p[k])[used] for k in ('positions','normals','uv0','colors') if p.get(k) is not None},'indices':inverse.reshape(-1,3)}


def convex_clip(p,planes):
    attrs={k:np.asarray(p[k],float) for k in ('positions','normals','uv0','colors') if p.get(k) is not None}
    pos=attrs['positions'];faces=np.asarray(p['indices']).reshape(-1,3)
    distances=np.array([pos@normal+offset for normal,offset in planes]);inside=(distances[:,faces]>=-1e-8).all(axis=(0,2))
    outside=(distances[:,faces]<-1e-8).all(axis=2).any(axis=0)
    values={k:list(v[faces[inside]].reshape(-1,v.shape[1])) for k,v in attrs.items()}
    for face in faces[~inside&~outside]:
        poly=[np.eye(3)[i] for i in range(3)]
        for normal,offset in planes:
            result=[]
            for i,A in enumerate(poly):
                B=poly[(i+1)%len(poly)];a=float((A@pos[face])@normal+offset);b=float((B@pos[face])@normal+offset)
                if a>=-1e-8:result.append(A)
                if (a>=-1e-8)!=(b>=-1e-8):result.append(A+(B-A)*(a/(a-b)))
            poly=result
            if len(poly)<3:break
        for i in range(1,len(poly)-1):
            weights=np.asarray([poly[0],poly[i],poly[i+1]]);corners=weights@pos[face]
            if np.linalg.norm(np.cross(corners[1]-corners[0],corners[2]-corners[0]))<1e-10:continue
            for k,v in attrs.items():values[k].extend(weights@v[face])
    if not values['positions']:return None
    out={**p,**{k:np.asarray(v) for k,v in values.items()}};out['indices']=np.arange(len(out['positions'])).reshape(-1,3)
    if out.get('normals') is not None:out['normals']/=np.maximum(np.linalg.norm(out['normals'],axis=1,keepdims=True),1e-15)
    return out


def section(p,base,top,outline=None):
    q=convex_clip(p,[(np.array([0,1,0]),-base),(np.array([0,-1,0]),top)])
    if q is None or not outline:return q
    pieces=[]
    for tri in triangles(outline):
        planes=[]
        for i,a in enumerate(tri):
            b=tri[(i+1)%3];dx,dz=b-a
            planes.append((np.array([-dz,0,dx]),dz*a[0]-dx*a[1]))
        cut=convex_clip(q,planes)
        if cut is not None:pieces.append(cut)
    if not pieces:return None
    out={**q};offset=0;indices=[]
    for piece in pieces:indices.append(piece['indices']+offset);offset+=len(piece['positions'])
    for k in ('positions','normals','uv0','colors'):
        if q.get(k) is not None:out[k]=np.concatenate([piece[k] for piece in pieces])
    faces=np.concatenate(indices);keys=np.sort(np.round(out['positions'][faces],7).view([('',float)]*3).reshape(-1,3),axis=1)
    # Vertical faces exactly on a triangulation diagonal belong to only one section.
    _,unique=np.unique(keys.reshape(len(faces),-1),axis=0,return_index=True);out['indices']=faces[np.sort(unique)]
    return compact(out)
