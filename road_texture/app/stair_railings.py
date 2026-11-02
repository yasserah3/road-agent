"""Closed sloping railing solids shared by the preview and exported stair design."""
import math

def stair_railings(s,height,base,point,opening_segments=None,flight_segments=None):
    r=s.get('opening_railing') if opening_segments is not None else s.get('railing')
    if not r:return []
    if r['style'] not in ('none','pickets','horizontal','panel') or r['sides'] not in ('both','left','right') or isinstance(r['height_m'],bool) or not isinstance(r['height_m'],(int,float)) or not math.isfinite(r['height_m']) or not .4<=r['height_m']<=2:raise ValueError('choose a railing style, side and height between 0.4 and 2 m')
    if r['style']=='none':return []
    post_keys=set();pieces=[];w=s['width_m'];F=s['run_m']/(1 if s['type']=='straight' else 2);L=s['landing_m'];n=s['steps'] if s['type']=='straight' else math.ceil(s['steps']/2);mid=height*n/s['steps'];t=.04
    def beam(a,b,thickness,depth,material,role):
        dx=b[0]-a[0];dz=b[2]-a[2];length=math.hypot(dx,dz)
        if length<1e-6:return
        ux=-dz/length*thickness/2;uz=dx/length*thickness/2
        local=[[a[0]+ux,a[1],a[2]+uz],[a[0]-ux,a[1],a[2]-uz],[a[0]-ux,a[1]+depth,a[2]-uz],[a[0]+ux,a[1]+depth,a[2]+uz],[b[0]+ux,b[1],b[2]+uz],[b[0]-ux,b[1],b[2]-uz],[b[0]-ux,b[1]+depth,b[2]-uz],[b[0]+ux,b[1]+depth,b[2]+uz]]
        vertices=[]
        for p in local:
            q=point(p[0],p[2]);vertices.append([q[0],base+p[1],q[1]])
        quads=[[4,5,6,7],[1,0,3,2],[5,1,2,6],[0,4,7,3],[3,7,6,2],[0,1,5,4]]
        if s['type']!='straight' and s['turn']=='left':quads=[list(reversed(q)) for q in quads]
        pieces.append({'id':s['id']+'_railing_'+str(len(pieces)),'stair_id':s['id'],'role':role,'material_id':material,'rail_faces':[[vertices[i] for i in q] for q in quads],'bounds':[min(p[0] for p in vertices),max(p[0] for p in vertices),min(p[1] for p in vertices),max(p[1] for p in vertices),min(p[2] for p in vertices),max(p[2] for p in vertices)]})
    def segment(a,b,start_post=True,end_post=True):
        H=r['height_m'];length=math.hypot(b[0]-a[0],b[2]-a[2])
        if length<.07:return
        def at(u,y=0):return [v+(b[k]-v)*u+(y if k==1 else 0) for k,v in enumerate(a)]
        beam(at(0,H-t),at(1,H-t),.055,t,r['material_id'],'stair-handrail')
        count=max(1,math.ceil(length/1.2))
        for i in range(count+1):
            if i==0 and not start_post or i==count and not end_post:continue
            p=at(i/count);key=','.join(f'{v:.8f}' for v in p)
            if key in post_keys:continue
            post_keys.add(key);beam([p[0],p[1],p[2]-.02],[p[0],p[1],p[2]+.02],.04,H-t,r['material_id'],'stair-post')
        if r['style']=='pickets':
            n=math.ceil(length/.12)
            for i in range(1,n):
                if abs(i/n*count-round(i/n*count))<.03:continue
                p=at(i/n);beam([p[0],p[1],p[2]-.01],[p[0],p[1],p[2]+.01],.02,H-t,r['infill_material_id'],'stair-infill')
        if r['style']=='horizontal':
            for fraction in (.25,.5,.75):beam(at(0,H*fraction),at(1,H*fraction),.025,.025,r['infill_material_id'],'stair-infill')
        if r['style']=='panel':beam(at(0,.1),at(1,.1),.025,H-.18,r['infill_material_id'],'stair-infill')
    if opening_segments is not None:
        for a,b in opening_segments:segment(a,b)
        return [{**p,'id':p['id'].replace('_railing_','_opening_guard_'),'role':p['role'].replace('stair-','stair-opening-'),'opening_guard':True} for p in pieces]
    if flight_segments is not None:
        for i,(a,b) in enumerate(flight_segments):
            segment(a,b,i%9==0,(i+1)%9==0)
            if r['style']=='pickets' and i%9:beam([a[0],a[1],a[2]-.01],[a[0],a[1],a[2]+.01],.02,r['height_m']-t,r['infill_material_id'],'stair-infill')
        return pieces
    sides=[-1,1] if r['sides']=='both' else [-1 if r['sides']=='left' else 1]
    if s['type']!='straight' and s['turn']=='left':sides=[-v for v in sides]
    for sign in sides:
        x=sign*(w/2-.035);segment([x,height/s['steps'],0],[x,mid,F])
        if s['type']=='l':
            u=L-w/2;v=F+L-w;segment([u,mid,v+w/2-sign*(w/2-.035)],[u+F,height,v+w/2-sign*(w/2-.035)])
        if s['type']=='u':
            x2=w+s['gap_m']-sign*(w/2-.035);segment([x2,mid,F],[x2,height,0])
    if s['type']!='straight':
        right=L-w/2 if s['type']=='l' else 1.5*w+s['gap_m'];left=-w/2;z0=F;z1=F+L;e=.035
        segment([left+e,mid,z0],[left+e,mid,z1-e]);segment([left+e,mid,z1-e],[right-e,mid,z1-e])
        if s['type']=='u':
            segment([right-e,mid,z1-e],[right-e,mid,z0])
            if s['gap_m']>.07:segment([w/2,mid,z0+e],[w/2+s['gap_m'],mid,z0+e])
        else:
            end=F+L-w
            if end>z0+.07:segment([right-e,mid,z0],[right-e,mid,end])
            if right>w/2+.07:segment([w/2,mid,z0+e],[right-e,mid,z0+e])
    return pieces
