// Trace the union boundary, omitting the edge where the stair exits onto the floor.
export function openingRailSegments(holes,exit,height){
 const xs=[...new Set(holes.flatMap(r=>r.slice(0,2)))].sort((a,b)=>a-b),zs=[...new Set(holes.flatMap(r=>r.slice(2,4)))].sort((a,b)=>a-b),cells=new Set(),edges=[];
 for(let i=0;i<xs.length-1;i++)for(let j=0;j<zs.length-1;j++)if(holes.some(r=>xs[i]>=r[0]-1e-8&&xs[i+1]<=r[1]+1e-8&&zs[j]>=r[2]-1e-8&&zs[j+1]<=r[3]+1e-8))cells.add(i+','+j);
 for(const key of cells){const [i,j]=key.split(',').map(Number);for(const [di,dj,axis,line,a,b,normal] of [[-1,0,'z',xs[i],zs[j],zs[j+1],-1],[1,0,'z',xs[i+1],zs[j],zs[j+1],1],[0,-1,'x',zs[j],xs[i],xs[i+1],-1],[0,1,'x',zs[j+1],xs[i],xs[i+1],1]])if(!cells.has((i+di)+','+(j+dj)))edges.push({axis,line,a,b,normal});}
 const merged=[];
 for(const e of edges.sort((a,b)=>a.axis.localeCompare(b.axis)||a.line-b.line||a.normal-b.normal||a.a-b.a)){const last=merged.at(-1);if(last&&last.axis===e.axis&&last.line===e.line&&last.normal===e.normal&&Math.abs(last.b-e.a)<1e-8)last.b=e.b;else merged.push({...e});}
 return merged.flatMap(e=>{const vertical=e.axis==='z',lo=vertical?exit[2]:exit[0],hi=vertical?exit[3]:exit[1],sides=vertical?exit.slice(0,2):exit.slice(2,4);let spans=[[e.a,e.b]];
  if(sides.some(v=>Math.abs(v-e.line)<1e-8))spans=spans.flatMap(([a,b])=>[[a,Math.min(b,lo)],[Math.max(a,hi),b]].filter(([a,b])=>b-a>1e-8));
  const line=e.line+e.normal*.04;return spans.filter(([a,b])=>b-a>.07).map(([a,b])=>vertical?[[line,height,a],[line,height,b]]:[[a,height,line],[b,height,line]]);
 });
}
