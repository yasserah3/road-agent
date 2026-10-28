// Orthogonal polygon operations. Points are [X,Z]; positive area follows room boundaries.
export const EPS=1e-6;
export const area=ps=>ps.reduce((sum,p,i)=>sum+p[0]*ps[(i+1)%ps.length][1]-ps[(i+1)%ps.length][0]*p[1],0)/2;
export const rectPoints=r=>[[r.x-r.w/2,r.z-r.l/2],[r.x+r.w/2,r.z-r.l/2],[r.x+r.w/2,r.z+r.l/2],[r.x-r.w/2,r.z+r.l/2]];
const eq=(a,b)=>Math.abs(a-b)<EPS;
const key=p=>p.map(v=>+v.toFixed(6)).join(',');
export function simplify(ps){return ps.filter((p,i)=>{const a=ps[(i+ps.length-1)%ps.length],b=ps[(i+1)%ps.length];return !((eq(a[0],p[0])&&eq(p[0],b[0])||eq(a[1],p[1])&&eq(p[1],b[1]))&&((p[0]-a[0])*(b[0]-p[0])+(p[1]-a[1])*(b[1]-p[1]))>0);});}
export function contains(ps,x,z){
 let yes=false;
 for(let i=0,j=ps.length-1;i<ps.length;j=i++){
  const a=ps[j],b=ps[i];if((eq(a[0],b[0])&&eq(x,a[0])&&z>=Math.min(a[1],b[1])-EPS&&z<=Math.max(a[1],b[1])+EPS)||(eq(a[1],b[1])&&eq(z,a[1])&&x>=Math.min(a[0],b[0])-EPS&&x<=Math.max(a[0],b[0])+EPS))return true;
  if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])yes=!yes;
 }return yes;
}
export function paddedContains(ps,x,z,pad=0){
 const hit=contains(ps,x,z);if(!pad)return hit;
 const near=ps.some((a,i)=>{const b=ps[(i+1)%ps.length];return x>=Math.min(a[0],b[0])-Math.abs(pad)+EPS&&x<=Math.max(a[0],b[0])+Math.abs(pad)-EPS&&z>=Math.min(a[1],b[1])-Math.abs(pad)+EPS&&z<=Math.max(a[1],b[1])+Math.abs(pad)-EPS;});
 return pad>0?hit||near:hit&&!near;
}
export function validatePolygon(raw){
 const ps=simplify(raw);if(ps.length<4||ps.some(p=>p.some(v=>!Number.isFinite(v)))||area(ps)<=EPS)throw new Error('Room boundary must be a clockwise orthogonal polygon.');
 const es=ps.map((a,i)=>({a,b:ps[(i+1)%ps.length]}));
 for(let i=0;i<es.length;i++){
  const a=es[i],h=eq(a.a[1],a.b[1]);if(!h&&!eq(a.a[0],a.b[0]))throw new Error('Room walls must be horizontal or vertical.');
  if(Math.hypot(a.b[0]-a.a[0],a.b[1]-a.a[1])<EPS)throw new Error('Room boundary has a zero-length edge.');
  for(let j=0;j<i;j++){
   const b=es[j],bh=eq(b.a[1],b.b[1]),adj=i===j+1||i===es.length-1&&j===0;
   if(h===bh){const k=h?0:1,o=1-k;if(eq(a.a[o],b.a[o])&&Math.min(Math.max(a.a[k],a.b[k]),Math.max(b.a[k],b.b[k]))-Math.max(Math.min(a.a[k],a.b[k]),Math.min(b.a[k],b.b[k]))>EPS)throw new Error('Room boundary overlaps itself.');}
   else {const x=h?b.a[0]:a.a[0],z=h?a.a[1]:b.a[1],on=e=>x>=Math.min(e.a[0],e.b[0])-EPS&&x<=Math.max(e.a[0],e.b[0])+EPS&&z>=Math.min(e.a[1],e.b[1])-EPS&&z<=Math.max(e.a[1],e.b[1])+EPS;if(on(a)&&on(b)&&!adj)throw new Error('Room boundary crosses or touches itself.');}
  }
 }return ps;
}
function unique(values){const out=[];for(const v of [...new Set(values)].sort((a,b)=>a-b))if(!out.length||v-out.at(-1)>EPS)out.push(v);return out;}
export function coverage(polygons,{pad=0,subtract=[]}={}){
 if(!polygons.length)return {xs:[],zs:[],cells:new Set(),tiles:[],loops:[]};
 const all=polygons.concat(subtract),xs=unique(all.flatMap(ps=>ps.flatMap(p=>pad?[p[0]-Math.abs(pad),p[0]+Math.abs(pad)]:[p[0]]))),zs=unique(all.flatMap(ps=>ps.flatMap(p=>pad?[p[1]-Math.abs(pad),p[1]+Math.abs(pad)]:[p[1]]))),cells=new Set();
 for(let j=0;j<zs.length-1;j++)for(let i=0;i<xs.length-1;i++){const x=(xs[i]+xs[i+1])/2,z=(zs[j]+zs[j+1])/2;if(polygons.some(ps=>paddedContains(ps,x,z,pad))&&!subtract.some(ps=>contains(ps,x,z)))cells.add(i+','+j);}
 const tiles=[],edges=[];
 for(let j=0;j<zs.length-1;j++){
  let start=null;
  for(let i=0;i<xs.length;i++){
   const filled=cells.has(i+','+j);if(filled&&start===null)start=i;
   if(!filled&&start!==null){const r=[xs[start],xs[i],zs[j],zs[j+1]],old=tiles.find(t=>eq(t[0],r[0])&&eq(t[1],r[1])&&eq(t[3],r[2]));if(old)old[3]=r[3];else tiles.push(r);start=null;}
   if(!filled)continue;
   if(!cells.has(i+','+(j-1)))edges.push([[xs[i],zs[j]],[xs[i+1],zs[j]]]);
   if(!cells.has((i+1)+','+j))edges.push([[xs[i+1],zs[j]],[xs[i+1],zs[j+1]]]);
   if(!cells.has(i+','+(j+1)))edges.push([[xs[i+1],zs[j+1]],[xs[i],zs[j+1]]]);
   if(!cells.has((i-1)+','+j))edges.push([[xs[i],zs[j+1]],[xs[i],zs[j]]]);
  }
 }
 const next=new Map(),used=new Set(),loops=[];edges.forEach((e,i)=>{const k=key(e[0]);if(!next.has(k))next.set(k,[]);next.get(k).push(i);});
 for(let i=0;i<edges.length;i++){if(used.has(i))continue;let at=i;const loop=[];
  do{if(used.has(at))throw new Error('The room region is not a simple closed loop.');used.add(at);loop.push(edges[at][0]);const choices=next.get(key(edges[at][1]))||[];if(choices.length!==1)throw new Error('Room regions cannot meet only at a point.');at=choices[0];}while(at!==i);
  loops.push(simplify(loop));
 }
 return {xs,zs,cells,tiles,loops};
}
export function hasClearWidth(ps,minimum){
 const {xs,zs,cells}=coverage([ps]);
 for(const k of cells){const [i,j]=k.split(',').map(Number);let a=i,b=i,c=j,d=j;while(cells.has((a-1)+','+j))a--;while(cells.has((b+1)+','+j))b++;while(cells.has(i+','+(c-1)))c--;while(cells.has(i+','+(d+1)))d++;if(xs[b+1]-xs[a]<minimum-EPS||zs[d+1]-zs[c]<minimum-EPS)return false;}
 return cells.size>0;
}
export function overlap(a,b){const both=coverage([a],{subtract:[b]});return area(a)-both.tiles.reduce((sum,r)=>sum+(r[1]-r[0])*(r[3]-r[2]),0)>EPS;}
