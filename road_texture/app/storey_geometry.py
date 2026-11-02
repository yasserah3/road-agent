"""Upper slabs own their volume; covered lower solids end at the underside."""
from app.site_geometry import coverage
EPS=1e-6

def trim_under_slabs(pieces,slabs):
    groups={}
    for p in slabs:
        b=p[3:];groups.setdefault(tuple(b[2:4]),[]).append([b[0],b[1],b[4],b[5]])
    masks=[[r[0],r[1],*y,r[2],r[3]] for y,rects in groups.items() for r in coverage(rects)['tiles']]
    return subtract_volumes(pieces,masks,skip=('slab','balcony'))

def subtract_volumes(pieces,masks,roles=None,suffix='cut_ceiling',skip=()):
    result=[]
    for p in pieces:
        if p[1] in skip or roles is not None and p[1] not in roles:
            result.append(p);continue
        boxes=[list(p[3:])]
        for mask in masks:
            cut=[]
            for box in boxes:
                lo=[max(box[k],mask[k]) for k in (0,2,4)];hi=[min(box[k+1],mask[k+1]) for k in (0,2,4)]
                if any(hi[i]-v<=EPS for i,v in enumerate(lo)):
                    cut.append(box);continue
                core=box[:]
                for axis in range(3):
                    k=axis*2
                    if lo[axis]-core[k]>EPS:
                        b=core[:];b[k+1]=lo[axis];cut.append(b);core[k]=lo[axis]
                    if core[k+1]-hi[axis]>EPS:
                        b=core[:];b[k]=hi[axis];cut.append(b);core[k+1]=hi[axis]
            boxes=cut
        result.extend((p[0] if not i else f'{p[0]}_{suffix}_{i}',*p[1:3],*b) for i,b in enumerate(boxes))
    return result
