"""Attribute-preserving cuts for imported floor volumes, in source-local metres."""
import numpy as np
from shapely.geometry import Polygon

ATTRIBUTES=('positions','normals','uv0','uv1','uv2','uv3','colors')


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
    return {**p,**{k:np.asarray(p[k])[used] for k in ATTRIBUTES if p.get(k) is not None},'indices':inverse.reshape(-1,3)}


def convex_clip(p,planes):
    attrs={k:np.asarray(p[k],float) for k in ATTRIBUTES if p.get(k) is not None}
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
    if q is None:return q
    if not outline:return cap_horizontal(cap_horizontal(q,base,False),top,True)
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
    for k in ATTRIBUTES:
        if q.get(k) is not None:out[k]=np.concatenate([piece[k] for piece in pieces])
    faces=np.concatenate(indices);keys=np.sort(np.round(out['positions'][faces],7).view([('',float)]*3).reshape(-1,3),axis=1)
    # Vertical faces exactly on a triangulation diagonal belong to only one section.
    _,unique=np.unique(keys.reshape(len(faces),-1),axis=0,return_index=True);out['indices']=faces[np.sort(unique)]
    return cap_horizontal(cap_horizontal(compact(out),base,False),top,True)

def cap_horizontal(p,y,up=True):
    """Close open section loops at a horizontal clipping plane, preserving holes."""
    from shapely.geometry import LineString,Polygon
    from shapely.ops import polygonize,triangulate
    pos=np.asarray(p['positions']);faces=np.asarray(p['indices']).reshape(-1,3)
    rounded=np.round(pos,7);unique,inverse=np.unique(rounded,axis=0,return_inverse=True)
    f=inverse[faces];edges=np.sort(np.concatenate([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]),axis=1);edge,count=np.unique(edges,axis=0,return_counts=True)
    edge=edge[(count==1)&(np.abs(unique[edge][:,:,1]-y)<1e-6).all(axis=1)]
    if not len(edge):return p
    polys=list(polygonize([LineString(unique[e][:,[0,2]]) for e in edge]));rings=[Polygon(poly.exterior) for poly in polys];tris=[]
    for poly in polys:
        if sum(r.covers(poly.representative_point()) for r in rings)%2==0:continue
        for tri in triangulate(poly):
            if not poly.covers(tri):continue
            v=np.array([[x,y,z] for x,z in list(tri.exterior.coords)[:3]])
            if (np.cross(v[1]-v[0],v[2]-v[0])[1]>0)!=up:v=v[::-1]
            tris.extend(v)
    if not tris:return p
    extra=np.asarray(tris);out={**p};n=len(pos);out['positions']=np.concatenate([pos,extra]);out['indices']=np.concatenate([faces,np.arange(n,n+len(extra)).reshape(-1,3)])
    for key in ['normals','uv0','uv1','uv2','uv3','colors']:
        if p.get(key) is None:continue
        old=np.asarray(p[key]);values=np.tile([0,1 if up else -1,0],(len(extra),1)) if key=='normals' else extra[:,[0,2]] if key.startswith('uv') else np.tile(old[0],(len(extra),1));out[key]=np.concatenate([old,values])
    return out


def solid_shell(outline,base,top,thickness,material,add_floor=True):
    """Explicit inward wall shell, capped top/bottom, plus a thin floor slab."""
    from shapely.geometry import Polygon
    from shapely.ops import triangulate
    outer=Polygon(outline).buffer(-.001,join_style=2);inner=Polygon(outline).buffer(-thickness,join_style=2)
    if inner.is_empty:raise ValueError('Wall thickness is too large for this floor outline.')
    ring=outer.difference(inner);pos=[];normals=[]
    def triangle(v):
        n=np.cross(v[1]-v[0],v[2]-v[0]);n/=max(np.linalg.norm(n),1e-12);pos.extend(v);normals.extend([n]*3)
    def horizontal(poly,y,up):
        for t in triangulate(poly):
            if not poly.covers(t):continue
            v=np.array([[x,y,z] for x,z in list(t.exterior.coords)[:3]])
            if (np.cross(v[1]-v[0],v[2]-v[0])[1]>0)!=up:v=v[::-1]
            triangle(v)
    for poly in ([ring] if ring.geom_type=='Polygon' else ring.geoms):
        horizontal(poly,top,True);horizontal(poly,base,False)
        for boundary in [poly.exterior,*poly.interiors]:
            coords=list(boundary.coords)
            for a,b in zip(coords,coords[1:]):
                A=np.array([a[0],base,a[1]]);B=np.array([b[0],base,b[1]]);C=np.array([b[0],top,b[1]]);D=np.array([a[0],top,a[1]]);triangle(np.array([A,B,C]));triangle(np.array([A,C,D]))
    if add_floor:horizontal(inner,base+.015,True)
    return {'positions':np.array(pos),'normals':np.array(normals),'indices':np.arange(len(pos)).reshape(-1,3),'uv0':np.array(pos)[:,[0,2]],'material':material}
