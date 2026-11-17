import {validateStairs} from './stair-model.js';
import {roomRegion} from './plan-model.js';
import {coverage as polygonCoverage} from './orthogonal.js';
// Persistent site features and deterministic metre/Y-up geometry; Python parity in site_geometry.py.
import {entityId} from './building-model.js';
const E=1e-6,near=(a,b)=>Math.abs(a-b)<E;
export const siteDefaults=()=>({foundation_height_m:0,foundation_material:'sandstone',deck_elevation_m:0,deck_thickness_m:.18,deck_material:'oak',deck_supports:true,deck_fence:false,deck_fence_height_m:1.1,deck_fence_spacing_m:1.8,deck_fence_material:'charcoal',entry_side:'front',entry_width_m:1.2,decks:[],fences:[]});
export const siteOf=b=>({...siteDefaults(),...(b?.site||{})});
export const foundationHeight=b=>b?.site?.foundation_height_m||0;
const rectBounds=r=>[r.x-r.w/2,r.x+r.w/2,r.z-r.l/2,r.z+r.l/2];
const inside=(p,r)=>p[0]>r[0]-E&&p[0]<r[1]+E&&p[1]>r[2]-E&&p[1]<r[3]+E;
const key=p=>p.map(v=>Number(v.toFixed(6))).join(',');
export function groundRects(b){
 const s=b.storeys[0];if(!s?.footprint)return [];
 if(!s.rooms.length)return [rectBounds(s.footprint.rect)];
 const regions=s.rooms.map(r=>roomRegion(s,r));if(regions.some(r=>!r.rectangular))return polygonCoverage(regions.map(r=>r.points),{pad:regions[0].thickness/2}).tiles;
 return s.rooms.map(room=>{const ws=room.boundary.map(e=>s.walls.find(w=>w.id===e.wall_id));if(ws.some(w=>!w))throw new Error('Room boundary references a missing wall.');const t=ws[0].thickness_m/2,ps=ws.flatMap(w=>[w.start,w.end]);return [Math.min(...ps.map(p=>p.x))-t,Math.max(...ps.map(p=>p.x))+t,Math.min(...ps.map(p=>p.z))-t,Math.max(...ps.map(p=>p.z))+t];});
}
// Axis-aligned union minus the building. Merge cells into strips; retain exposed boundary edges.
export function coverage(rects,subtract=[]){
 if(!rects.length)return {tiles:[],edges:[]};
 const all=[...rects,...subtract],xs=[...new Set(all.flatMap(r=>r.slice(0,2)))].sort((a,b)=>a-b),zs=[...new Set(all.flatMap(r=>r.slice(2)))].sort((a,b)=>a-b),cells=new Set();
 for(let j=0;j<zs.length-1;j++)for(let i=0;i<xs.length-1;i++){const p=[(xs[i]+xs[i+1])/2,(zs[j]+zs[j+1])/2];if(rects.some(r=>inside(p,r))&&!subtract.some(r=>inside(p,r)))cells.add(i+','+j);}
 const strips=[],rawEdges=[];
 for(let j=0;j<zs.length-1;j++){
  let start=null;
  for(let i=0;i<xs.length;i++){
   const filled=cells.has(i+','+j);
   if(filled&&start===null)start=i;
   if(!filled&&start!==null){strips.push([xs[start],xs[i],zs[j],zs[j+1]]);start=null;}
   if(!filled)continue;
   if(!cells.has(i+','+(j-1)))rawEdges.push({a:[xs[i],zs[j]],b:[xs[i+1],zs[j]],side:'front'});
   if(!cells.has((i+1)+','+j))rawEdges.push({a:[xs[i+1],zs[j]],b:[xs[i+1],zs[j+1]],side:'right'});
   if(!cells.has(i+','+(j+1)))rawEdges.push({a:[xs[i+1],zs[j+1]],b:[xs[i],zs[j+1]],side:'back'});
   if(!cells.has((i-1)+','+j))rawEdges.push({a:[xs[i],zs[j+1]],b:[xs[i],zs[j]],side:'left'});
  }
 }
 const tiles=[];
 for(const r of strips){const old=tiles.find(t=>near(t[0],r[0])&&near(t[1],r[1])&&near(t[3],r[2]));if(old)old[3]=r[3];else tiles.push([...r]);}
 const edges=[];
 for(const side of ['front','right','back','left']){
  const h=['front','back'].includes(side),axis=h?0:1,other=1-axis,sign=['front','right'].includes(side)?1:-1;
  const list=rawEdges.filter(e=>e.side===side).sort((a,b)=>a.a[other]-b.a[other]||sign*(a.a[axis]-b.a[axis]));
  for(const e of list){const old=edges.at(-1);if(old?.side===side&&key(old.b)===key(e.a))old.b=e.b;else edges.push({...e});}
 }
 return {tiles,edges};
}
function finite(v,lo,hi,label){if(!Number.isFinite(v)||v<lo||v>hi)throw new Error(`${label} must be between ${lo} and ${hi} m.`);}
function pathSegments(f){
 if(!Array.isArray(f.points)||f.points.length<2||f.points.length>32)throw new Error('Fence needs 2 to 32 points.');
 if(f.closed&&f.points.length<4)throw new Error('A closed fence needs at least four corners.');
 const segments=[];
 for(const p of f.points){finite(p.x,-5000,5000,'Fence X');finite(p.z,-5000,5000,'Fence Z');}
 if(new Set(f.points.map(p=>key([p.x,p.z]))).size!==f.points.length)throw new Error('Do not repeat fence points; use Close loop instead.');
 for(let i=0;i<f.points.length-(f.closed?0:1);i++){
  const a=f.points[i],b=f.points[(i+1)%f.points.length],n=Math.hypot(a.x-b.x,a.z-b.z);
  if(n<.3-E||n>200+E||!(near(a.x,b.x)||near(a.z,b.z)))throw new Error('Fence segments must be horizontal or vertical, from 0.3 to 200 m long.');
  segments.push({a:[a.x,a.z],b:[b.x,b.z]});
 }
 for(let i=0;i<segments.length;i++)for(let j=0;j<i;j++){
  const a=segments[i],b=segments[j],h=near(a.a[1],a.b[1]),bh=near(b.a[1],b.b[1]),adj=i===j+1||f.closed&&i===segments.length-1&&j===0;
  if(h===bh){const axis=h?0:1,o=1-axis;if(near(a.a[o],b.a[o])&&Math.min(Math.max(a.a[axis],a.b[axis]),Math.max(b.a[axis],b.b[axis]))-Math.max(Math.min(a.a[axis],a.b[axis]),Math.min(b.a[axis],b.b[axis]))>E)throw new Error('Fence runs cannot overlap themselves.');}
  else {const x=h?b.a[0]:a.a[0],z=h?a.a[1]:b.a[1],contains=e=>x>=Math.min(e.a[0],e.b[0])-E&&x<=Math.max(e.a[0],e.b[0])+E&&z>=Math.min(e.a[1],e.b[1])-E&&z<=Math.max(e.a[1],e.b[1])+E;if(contains(a)&&contains(b)&&!adj)throw new Error('Fence runs cannot cross themselves.');}
 }return segments;
}
export function siteBoxes(b){
 validateStairs(b);
 if(!b?.site)return [];
 const plot=b.site.plot;if(plot){for(const field of ['w','l'])finite(plot[field],1,1000,'Plot size');for(const field of ['x','z'])finite(plot[field],-5000,5000,'Plot position');if(rectBounds(plot).some(v=>Math.abs(v)>5000))throw new Error('Plot exceeds the supported coordinate range.');}
 const s=siteOf(b),h=s.foundation_height_m,slab=b.defaults.slab_thickness_m,ground=groundRects(b),floorGround=b.storeys[0]?.rooms.length?-slab:0;
 finite(h,0,10,'Foundation height');finite(s.deck_elevation_m,-10,10,'Deck elevation');finite(s.deck_thickness_m,.05,1,'Deck thickness');finite(s.deck_fence_height_m,.4,3,'Fence height');finite(s.deck_fence_spacing_m,.4,5,'Post spacing');finite(s.entry_width_m,0,5,'Entry width');
 if(!['none','front','right','back','left'].includes(s.entry_side))throw new Error('Choose a valid deck entry side.');
 if(!Array.isArray(s.decks)||s.decks.length>32||!Array.isArray(s.fences)||s.fences.length>32)throw new Error('Use at most 32 decks and 32 fence runs.');
 if((h>0||s.decks.length)&&!ground.length)throw new Error('Draw the ground floor before adding foundations or decks.');
 const result=[],emit=(id,role,bounds,material_id,entity_id=null)=>{if(result.length>=20000)throw new Error('Site exceeds the 20,000-piece limit. Reduce fence length or increase post spacing.');if(bounds[1]-bounds[0]>E&&bounds[3]-bounds[2]>E&&bounds[5]-bounds[4]>E)result.push({id,role,bounds,material_id,entity_id});};
 if(h>0)coverage(ground).tiles.forEach((r,i)=>emit('site_foundation_'+i,'foundation',[r[0],r[1],floorGround,h+floorGround,r[2],r[3]],s.foundation_material));
 const rects=s.decks.map(d=>{finite(d.rect.x,-5000,5000,'Deck X');finite(d.rect.z,-5000,5000,'Deck Z');finite(d.rect.w,.5,200,'Deck width');finite(d.rect.l,.5,200,'Deck length');const r=rectBounds(d.rect);if(r.some(v=>Math.abs(v)>5000))throw new Error('Deck exceeds the supported coordinate range.');if(!coverage([r],ground).tiles.length)throw new Error('A deck must extend beyond the ground-floor walls.');return r;});
 const merged=coverage(rects,ground),top=h+s.deck_elevation_m,bottom=top-s.deck_thickness_m;
 if(s.decks.length&&bottom<floorGround-E)throw new Error('Deck underside is below ground. Raise its elevation or reduce its thickness.');
 const deckPostPoints=new Map(),fencePosts=new Map(),runs=[];
 function fence(segments,base,height,spacing,material,prefix,entity=null){
  finite(height,.4,3,'Fence height');finite(spacing,.4,5,'Post spacing');finite(base-floorGround,0,30,'Fence base');
  for(const [index,e] of segments.entries()){
   for(const old of runs){if(!near(old.base,base))continue;const a=e,b=old.e,h=near(a.a[1],a.b[1]),bh=near(b.a[1],b.b[1]);if(h===bh){const axis=h?0:1;if(near(a.a[1-axis],b.a[1-axis])&&Math.min(Math.max(a.a[axis],a.b[axis]),Math.max(b.a[axis],b.b[axis]))-Math.max(Math.min(a.a[axis],a.b[axis]),Math.min(b.a[axis],b.b[axis]))>E)throw new Error('Fence runs at the same elevation cannot overlap.');}else{const p=[h?b.a[0]:a.a[0],h?a.a[1]:b.a[1]],contains=v=>p[0]>=Math.min(v.a[0],v.b[0])-E&&p[0]<=Math.max(v.a[0],v.b[0])+E&&p[1]>=Math.min(v.a[1],v.b[1])-E&&p[1]<=Math.max(v.a[1],v.b[1])+E;if(contains(a)&&contains(b)&&!([a.a,a.b].some(v=>key(v)===key(p))&&[b.a,b.b].some(v=>key(v)===key(p))))throw new Error('Fence runs must meet at endpoints rather than cross.');}}
   runs.push({e,base});
   const n=Math.hypot(e.b[0]-e.a[0],e.b[1]-e.a[1]),count=Math.ceil(n/spacing),dx=(e.b[0]-e.a[0])/n,dz=(e.b[1]-e.a[1])/n;
   for(let i=0;i<=count;i++){const p=[e.a[0]+dx*n*i/count,e.a[1]+dz*n*i/count],k=key([...p,base]);if(!fencePosts.has(k)){const id=prefix+'_post_'+index+'_'+i;emit(id,'fence-post',[p[0]-.05,p[0]+.05,base,base+height,p[1]-.05,p[1]+.05],material,entity);fencePosts.set(k,result.at(-1));}else fencePosts.get(k).bounds[3]=Math.max(fencePosts.get(k).bounds[3],base+height);}
   for(let i=0;i<count;i++)for(let rail=0;rail<2;rail++){
    const a=n*i/count+.05,c=n*(i+1)/count-.05,y=base+height*(rail===0?.35:.85);
    if(c>a)emit(prefix+'_rail_'+index+'_'+i+'_'+rail,'fence-rail',[Math.min(e.a[0]+dx*a,e.a[0]+dx*c)-Math.abs(dz)*.03,Math.max(e.a[0]+dx*a,e.a[0]+dx*c)+Math.abs(dz)*.03,y-.035,y+.035,Math.min(e.a[1]+dz*a,e.a[1]+dz*c)-Math.abs(dx)*.03,Math.max(e.a[1]+dz*a,e.a[1]+dz*c)+Math.abs(dx)*.03],material,entity);
   }
  }
 }
 merged.tiles.forEach((r,i)=>{emit('site_deck_'+i,'deck',[r[0],r[1],bottom,top,r[2],r[3]],s.deck_material);for(const x of r.slice(0,2))for(const z of r.slice(2))deckPostPoints.set(key([x,z]),[x,z]);});
 // House-adjacent boundaries are not fenced. Keep a single entry on the longest chosen edge.
 let edges=[];
 for(const e of merged.edges){
  const axis=near(e.a[1],e.b[1])?0:1,other=1-axis,sign=Math.sign(e.b[axis]-e.a[axis]);
  const cuts=[...new Set([e.a[axis],e.b[axis],...ground.flatMap(r=>axis===0?r.slice(0,2):r.slice(2)).filter(v=>v>Math.min(e.a[axis],e.b[axis])+E&&v<Math.max(e.a[axis],e.b[axis])-E)])].sort((a,b)=>sign*(a-b));
  for(let i=0;i<cuts.length-1;i++){const a=[...e.a],b=[...e.b];a[axis]=cuts[i];b[axis]=cuts[i+1];const dx=b[0]-a[0],dz=b[1]-a[1],n=Math.hypot(dx,dz),p=[(a[0]+b[0])/2+dz/n*.001,(a[1]+b[1])/2-dx/n*.001];if(ground.some(r=>inside(p,r)))continue;const old=edges.at(-1);if(old?.side===e.side&&key(old.b)===key(a))old.b=b;else edges.push({a,b,side:e.side});}
 }
 const entry=edges.filter(e=>e.side===s.entry_side).sort((a,b)=>Math.hypot(...[b.b[0]-b.a[0],b.b[1]-b.a[1]])-Math.hypot(a.b[0]-a.a[0],a.b[1]-a.a[1]))[0];
 if(entry&&s.entry_width_m>0&&s.deck_fence){const n=Math.hypot(entry.b[0]-entry.a[0],entry.b[1]-entry.a[1]);if(n<s.entry_width_m+.5)throw new Error('Deck entry is too wide for its fence edge. Reduce entry width.');const dx=(entry.b[0]-entry.a[0])/n,dz=(entry.b[1]-entry.a[1])/n,a=(n-s.entry_width_m-.1)/2,c=(n+s.entry_width_m+.1)/2;edges=edges.flatMap(e=>e!==entry?[e]:[{a:e.a,b:[e.a[0]+dx*a,e.a[1]+dz*a]},{a:[e.a[0]+dx*c,e.a[1]+dz*c],b:e.b}]);}
 for(const e of edges){const n=Math.hypot(e.b[0]-e.a[0],e.b[1]-e.a[1]),count=Math.max(1,Math.ceil(n/2));for(let i=0;i<=count;i++){const p=[e.a[0]+(e.b[0]-e.a[0])*i/count,e.a[1]+(e.b[1]-e.a[1])*i/count];deckPostPoints.set(key(p),p);}}
 if(s.deck_supports&&bottom>floorGround+E)for(const [i,p] of [...deckPostPoints.values()].entries())emit('site_support_'+i,'deck-support',[p[0]-.07,p[0]+.07,floorGround,bottom,p[1]-.07,p[1]+.07],s.deck_material);
 if(s.deck_fence)fence(edges,top,s.deck_fence_height_m,s.deck_fence_spacing_m,s.deck_fence_material,'site_deck_fence');
 for(const f of s.fences){finite(f.base_m,0,10,'Fence elevation');fence(pathSegments(f),floorGround+f.base_m,f.height_m,f.post_spacing_m,f.material_id,f.id,f.id);}
 return result;
}
export function editSite(b,action){const copy=structuredClone(b);copy.site=siteOf(copy);action(copy.site);siteBoxes(copy);b.site=copy.site;return b.site;}
export function addDeck(b,rect){let id;editSite(b,s=>{id=entityId('deck');s.decks.push({id,name:'Deck '+(s.decks.length+1),rect:{...rect}});});return id;}
export function addFence(b,points){let id;editSite(b,s=>{id=entityId('fence');s.fences.push({id,name:'Fence '+(s.fences.length+1),points:structuredClone(points),closed:false,height_m:1.1,base_m:0,post_spacing_m:1.8,material_id:'charcoal'});});return id;}
