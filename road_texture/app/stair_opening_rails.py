"""Opening union perimeter, excluding the shared upper landing exit edge."""
def opening_rail_segments(holes,exit,height):
    xs=sorted({v for r in holes for v in r[:2]});zs=sorted({v for r in holes for v in r[2:]});cells=set();edges=[]
    for i in range(len(xs)-1):
        for j in range(len(zs)-1):
            if any(xs[i]>=r[0]-1e-8 and xs[i+1]<=r[1]+1e-8 and zs[j]>=r[2]-1e-8 and zs[j+1]<=r[3]+1e-8 for r in holes):cells.add((i,j))
    for i,j in sorted(cells):
        for di,dj,axis,line,a,b,normal in [(-1,0,'z',xs[i],zs[j],zs[j+1],-1),(1,0,'z',xs[i+1],zs[j],zs[j+1],1),(0,-1,'x',zs[j],xs[i],xs[i+1],-1),(0,1,'x',zs[j+1],xs[i],xs[i+1],1)]:
            if (i+di,j+dj) not in cells:edges.append(dict(axis=axis,line=line,a=a,b=b,normal=normal))
    merged=[]
    for e in sorted(edges,key=lambda e:(e['axis'],e['line'],e['normal'],e['a'])):
        last=merged[-1] if merged else None
        if last and all(last[k]==e[k] for k in ('axis','line','normal')) and abs(last['b']-e['a'])<1e-8:last['b']=e['b']
        else:merged.append(dict(e))
    result=[]
    for e in merged:
        vertical=e['axis']=='z';lo,hi=exit[2:] if vertical else exit[:2];sides=exit[:2] if vertical else exit[2:];spans=[(e['a'],e['b'])]
        if any(abs(v-e['line'])<1e-8 for v in sides):spans=[(a,b) for start,end in spans for a,b in [(start,min(end,lo)),(max(start,hi),end)] if b-a>1e-8]
        line=e['line']+e['normal']*.04
        for a,b in spans:
            if b-a>.07:result.append([[line,height,a],[line,height,b]] if vertical else [[a,height,line],[b,height,line]])
    return result
