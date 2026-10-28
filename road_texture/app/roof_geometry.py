"""Parametric rectangular roof solids; browser parity in ui/roof-model.js."""
import math

def roof_run(rect,r):
    w=rect['w']+2*r['overhang_m'];l=rect['l']+2*r['overhang_m']
    return min(w,l)/2 if r['type']=='hip' else (l if r['axis']=='x' else w)/(1 if r['type']=='shed' else 2)

def roof_height(rect,r):return r['eave_height_m']+(0 if r['type']=='flat' else math.tan(math.radians(r['pitch_deg']))*roof_run(rect,r))

def validate_roof(s):
    r=s.get('roof')
    if not r:return
    if s['kind']!='roof' or any(s.get(k) for k in ('walls','rooms','openings','features')):raise ValueError('roof settings belong to an empty roof storey')
    if r['type']=='flat' and r['pitch_deg']!=0 or r['type']!='flat' and not 1<=r['pitch_deg']<=75:raise ValueError('pitched roofs need a slope of 1–75 degrees; flat roofs use zero')
    if not s.get('footprint'):return
    h=roof_height(s['footprint']['rect'],r)
    if h>100 or abs(h-s['height_m'])>1e-6:raise ValueError('roof height must match its footprint and pitch and stay below 100 m')

def roof_geometry(s,base=0):
    validate_roof(s)
    if not s.get('roof') or not s.get('footprint'):return None
    r=s['roof'];rect=s['footprint']['rect'];axis=('x' if rect['w']>=rect['l'] else 'z') if r['type']=='hip' else r['axis']
    length=(rect['w'] if axis=='x' else rect['l'])+2*r['overhang_m'];width=(rect['l'] if axis=='x' else rect['w'])+2*r['overhang_m']
    e=base+r['eave_height_m'];top=base+s['height_m']
    local=[[-length/2,base,-width/2],[length/2,base,-width/2],[length/2,base,width/2],[-length/2,base,width/2],[-length/2,e,-width/2],[length/2,e,-width/2],[length/2,e,width/2],[-length/2,e,width/2]]
    faces=[[3,2,1,0],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]]
    if r['type'] in ('gable','hip'):
        inset=width/2 if r['type']=='hip' else 0
        local.extend([[-length/2+inset,top,0],[length/2-inset,top,0]])
        faces.extend([[4,5,9,8],[8,9,6,7],[4,8,7],[5,6,9]])
    else:
        if r['type']=='shed':local[4 if r.get('reverse') else 6][1]=top;local[5 if r.get('reverse') else 7][1]=top
        faces.append([4,5,6,7])
    positions=[[rect['x']+(u if axis=='x' else v),y,rect['z']+(v if axis=='x' else u)] for u,y,v in local]
    center=[sum(p[i] for p in positions)/len(positions) for i in range(3)];result=[]
    for ids in faces:
        ps=[]
        for i in ids:
            if not any(all(abs(a-b)<1e-9 for a,b in zip(positions[i],positions[j])) for j in ps):ps.append(i)
        if len(ps)<3:continue
        a,b,c=[positions[i] for i in ps[:3]];u=[b[i]-a[i] for i in range(3)];v=[c[i]-a[i] for i in range(3)]
        n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]]
        if sum(n[i]*(a[i]-center[i]) for i in range(3))<0:ps.reverse()
        result.append(ps)
    return {'id':s['id'],'positions':positions,'faces':result,'bounds':[min(p[0] for p in positions),max(p[0] for p in positions),base,top,min(p[2] for p in positions),max(p[2] for p in positions)],'material_id':r['material_id']}


def roof_surfaces(mesh,tile=(1,1)):
    result=[]
    for i,ids in enumerate(mesh['faces']):
        points=[mesh['positions'][j] for j in ids];a=points[0];u=[points[1][k]-a[k] for k in range(3)];length=math.sqrt(sum(x*x for x in u));u=[x/length for x in u];w=[points[2][k]-a[k] for k in range(3)]
        n=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]];length=math.sqrt(sum(x*x for x in n));n=[x/length for x in n]
        v=[n[1]*u[2]-n[2]*u[1],n[2]*u[0]-n[0]*u[2],n[0]*u[1]-n[1]*u[0]]
        result.append({'id':f"{mesh['id']}_roof_face_{i}",'points':points,'normal':n,'uv':[[sum((p[k]-a[k])*u[k] for k in range(3))/tile[0],sum((p[k]-a[k])*v[k] for k in range(3))/tile[1]] for p in points]})
    return result
