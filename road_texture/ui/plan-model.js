import {featureBoxes} from './feature-model.js';
import {area,rectPoints,validatePolygon,coverage,hasClearWidth,overlap,paddedContains} from './orthogonal.js';
// Orthogonal room regions with shared, directed wall references. No meshes.
import {entityId,setFootprint} from './building-model.js';
import {validateOpenings} from './opening-model.js';
export const isJoinedPlan=s=>!!s&&(s.rooms.length>1||s.walls.length>4||s.rooms[0]?.boundary.some(e=>e.reversed));
const E=1e-6, near=(a,b)=>Math.abs(a-b)<E;
const point=(x,z)=>({x,z}), equal=(a,b)=>near(a.x,b.x)&&near(a.z,b.z);
const length=w=>Math.hypot(w.end.x-w.start.x,w.end.z-w.start.z);
const on=(p,w)=>Math.abs((p.x-w.start.x)*(w.end.z-w.start.z)-(p.z-w.start.z)*(w.end.x-w.start.x))<E && p.x>=Math.min(w.start.x,w.end.x)-E && p.x<=Math.max(w.start.x,w.end.x)+E && p.z>=Math.min(w.start.z,w.end.z)-E && p.z<=Math.max(w.start.z,w.end.z)+E;
export function roomRegion(s,room){
 const walls=room.boundary.map(e=>s.walls.find(w=>w.id===e.wall_id));
 if(walls.some(w=>!w))throw new Error('Room boundary references a missing wall.');
 const vertices=walls.map((w,i)=>room.boundary[i].reversed?w.end:w.start), ends=walls.map((w,i)=>room.boundary[i].reversed?w.start:w.end);
 if(ends.some((p,i)=>!equal(p,vertices[(i+1)%vertices.length])))throw new Error('Room boundary must be a closed ordered loop.');
 const xs=vertices.map(p=>p.x),zs=vertices.map(p=>p.z),x0=Math.min(...xs),x1=Math.max(...xs),z0=Math.min(...zs),z1=Math.max(...zs);
 const points=validatePolygon(vertices.map(p=>[p.x,p.z])),size=area(points);
 return {room,walls,points,area:size,rectangular:near(size,(x1-x0)*(z1-z0)),thickness:walls[0].thickness_m,bounds:[x0,x1,z0,z1],rect:{x:(x0+x1)/2,z:(z0+z1)/2,w:x1-x0,l:z1-z0}};
}
export function roomPlan(s){
 if(s.kind!=='floor'||!s.rooms.length||!s.footprint)throw new Error('A room plan needs a floor and closed rooms.');
 if(s.rooms.length>100)throw new Error('Use at most 100 rooms per storey.');
 const regions=s.rooms.map(r=>roomRegion(s,r)),t=s.walls[0]?.thickness_m,uses=new Map();
 for(const r of regions){
  if(!hasClearWidth(r.points,.5+t))throw new Error('Room needs at least 0.5 m clear interior width and length.');
  r.room.boundary.forEach(e=>{if(!uses.has(e.wall_id))uses.set(e.wall_id,[]);uses.get(e.wall_id).push({room:r.room,reversed:e.reversed});});
 }
 for(const w of s.walls){
  const refs=uses.get(w.id)||[];
  if(!refs.length||refs.length>2||refs.length===2&&refs[0].reversed===refs[1].reversed)throw new Error('A shared wall needs opposite references from two rooms.');
  if(!near(w.thickness_m,t)||w.height_m!==null&&!near(w.height_m,s.height_m))throw new Error('Joined rooms share the storey wall thickness and height.');
  if(length(w)<=t+E)throw new Error('Keep junctions more than one wall thickness apart.');
 }
 for(let i=0;i<regions.length;i++)for(let j=0;j<i;j++){
  if(overlap(regions[i].points,regions[j].points))throw new Error('Room interiors cannot overlap.');
 }
 // Every coincident interval must be represented by one shared wall, including T nodes.
 for(let i=0;i<s.walls.length;i++)for(let j=0;j<i;j++){
  const a=s.walls[i],b=s.walls[j],h=near(a.start.z,a.end.z),bh=near(b.start.z,b.end.z);
  if(h===bh){const axis=h?'x':'z',other=h?'z':'x';if(near(a.start[other],b.start[other])&&Math.min(Math.max(a.start[axis],a.end[axis]),Math.max(b.start[axis],b.end[axis]))-Math.max(Math.min(a.start[axis],a.end[axis]),Math.min(b.start[axis],b.end[axis]))>E)throw new Error('Coincident walls must share one identity.');}
  else {const x=h?b.start.x:a.start.x,z=h?a.start.z:b.start.z,p=point(x,z);if(on(p,a)&&on(p,b)&&(![a.start,a.end].some(v=>equal(v,p))||![b.start,b.end].some(v=>equal(v,p))))throw new Error('Split walls at every junction.');}
 }
 const reached=new Set([regions[0].room.id]);let before;
 do{before=reached.size;for(const refs of uses.values())if(refs.some(r=>reached.has(r.room.id)))refs.forEach(r=>reached.add(r.room.id));}while(reached.size>before);
 if(reached.size!==regions.length)throw new Error('Each room must join another room along a shared wall.');
 const bounds=[Math.min(...regions.map(r=>r.bounds[0]))-t/2,Math.max(...regions.map(r=>r.bounds[1]))+t/2,Math.min(...regions.map(r=>r.bounds[2]))-t/2,Math.max(...regions.map(r=>r.bounds[3]))+t/2],f=s.footprint.rect;
 if(![f.x-f.w/2,f.x+f.w/2,f.z-f.l/2,f.z+f.l/2].every((v,i)=>near(v,bounds[i])))throw new Error('Storey footprint must bound its rooms.');
 validateOpenings(s);return {regions,uses,thickness:t,bounds};
}
export const outerRect=r=>({x:r.rect.x,z:r.rect.z,w:r.rect.w+r.thickness,l:r.rect.l+r.thickness});
export function wallLabel(s,w){const refs=s.rooms.flatMap(r=>r.boundary.filter(e=>e.wall_id===w.id).map(e=>r.name));return `${refs.join(' ↔ ')} · ${near(w.start.z,w.end.z)?'horizontal':'vertical'} ${s.walls.indexOf(w)+1}${refs.length===2?' (shared)':''}`;}

// Builds a storey's walls and rooms from rectangles ({room, rect}) or shaped rooms ({room, points}).
export function planFromRegions(s,regions,t){return rebuild(s,regions,t);}
// Rebuild on a detached copy; segment inheritance keeps world-space openings intact.
function rebuild(s,regions,t,inherit={}){
 const old=s.walls,oldUses=new Map(old.map(w=>[w.id,s.rooms.flatMap(r=>r.boundary.filter(e=>e.wall_id===w.id).map(e=>({room:r.id,reversed:e.reversed})))]));
 const segments=regions.flatMap(r=>{const ps=(r.points||rectPoints(r.rect)).map(([x,z])=>point(x,z));return ps.map((start,i)=>({start,end:ps[(i+1)%ps.length],room:r.room}));});
 const vertices=[...segments.flatMap(w=>[w.start,w.end]),...old.flatMap(w=>[w.start,w.end])],walls=[],byKey=new Map(),claimed=new Set(),rooms=regions.map(r=>({...structuredClone(r.room),boundary:[]}));
 for(const edge of segments){
  const n=length(edge),dx=(edge.end.x-edge.start.x)/n,dz=(edge.end.z-edge.start.z)/n;
  const cuts=[...new Set(vertices.filter(p=>on(p,edge)).map(p=>Math.round(((p.x-edge.start.x)*dx+(p.z-edge.start.z)*dz)*1e6)/1e6))].sort((a,b)=>a-b);
  for(let i=0;i<cuts.length-1;i++){
   const start=point(edge.start.x+dx*cuts[i],edge.start.z+dz*cuts[i]),end=point(edge.start.x+dx*cuts[i+1],edge.start.z+dz*cuts[i+1]);
   const key=[`${start.x.toFixed(6)},${start.z.toFixed(6)}`,`${end.x.toFixed(6)},${end.z.toFixed(6)}`].sort().join('|');let wall=byKey.get(key);
   if(!wall){
    const parent=old.find(w=>on(start,w)&&on(end,w));
    let inherited=parent?structuredClone(parent):{height_m:null,materials:{left:null,right:null}};
    // Keep parent direction, so offsets and left/right assignments retain their meanings.
    const reverse=parent && ((end.x-start.x)*(parent.end.x-parent.start.x)+(end.z-start.z)*(parent.end.z-parent.start.z))<0;
    wall={...inherited,id:parent&&!claimed.has(parent.id)?parent.id:entityId('wall'),start:reverse?end:start,end:reverse?start:end,thickness_m:t};claimed.add(wall.id);walls.push(wall);byKey.set(key,wall);
   }
   const reversed=!equal(wall.start,start),side=reversed?'right':'left';
   const previous=oldUses.get(old.find(w=>on(wall.start,w)&&on(wall.end,w))?.id)||[];
   if(!previous.some(r=>r.room===edge.room.id||(inherit[edge.room.id]||[]).includes(r.room)))wall.materials[side]=null;
   rooms.find(r=>r.id===edge.room.id).boundary.push({wall_id:wall.id,reversed});
  }
 }
 const openings=s.openings.map(o=>{
  const parent=old.find(w=>w.id===o.wall_id),n=length(parent),dx=(parent.end.x-parent.start.x)/n,dz=(parent.end.z-parent.start.z)/n;
  const a=point(parent.start.x+dx*o.offset_m,parent.start.z+dz*o.offset_m),b=point(a.x+dx*o.width_m,a.z+dz*o.width_m);
  const host=walls.find(w=>on(a,w)&&on(b,w));if(!host)throw new Error('This edit crosses an opening. Move or delete the opening first.');
  const wn=length(host),hx=(host.end.x-host.start.x)/wn,hz=(host.end.z-host.start.z)/wn,same=dx*hx+dz*hz>0;
  const p=same?a:b;return {...o,wall_id:host.id,offset_m:(p.x-host.start.x)*hx+(p.z-host.start.z)*hz,facing:same?o.facing:o.facing==='left'?'right':'left'};
 });
 // Keep additions anchored to the same world interval when a wall is segmented.
 if(s.features)s.features=s.features.map(f=>{
  if(!f.wall_id)return f;
  const parent=old.find(w=>w.id===f.wall_id),n=length(parent),dx=(parent.end.x-parent.start.x)/n,dz=(parent.end.z-parent.start.z)/n,a=f.kind==='wall-column'?f.offset_m-f.width_m/2:f.offset_m,b=a+f.width_m,p=point(parent.start.x+dx*a,parent.start.z+dz*a),q=point(parent.start.x+dx*b,parent.start.z+dz*b),host=walls.find(w=>on(p,w)&&on(q,w));
  if(!host)throw new Error('This edit divides an architectural addition. Move or remove it first.');
  const hn=length(host),hx=(host.end.x-host.start.x)/hn,hz=(host.end.z-host.start.z)/hn,station=v=>(v.x-host.start.x)*hx+(v.z-host.start.z)*hz;
  return {...f,wall_id:host.id,offset_m:Math.min(station(p),station(q))+(f.kind==='wall-column'?f.width_m/2:0)};
 });
 s.walls=walls;s.rooms=rooms;s.openings=openings;
 const ps=segments.map(e=>e.start),x0=Math.min(...ps.map(p=>p.x))-t/2,x1=Math.max(...ps.map(p=>p.x))+t/2,z0=Math.min(...ps.map(p=>p.z))-t/2,z1=Math.max(...ps.map(p=>p.z))+t/2;
 if(x1-x0>2000||z1-z0>2000||[x0,x1,z0,z1].some(v=>Math.abs(v)>5000))throw new Error('Room exceeds the supported building coordinate range.');
 setFootprint(s,{x:(x0+x1)/2,z:(z0+z1)/2,w:x1-x0,l:z1-z0});roomPlan(s);featureBoxes(s);return s;
}
export function joinRoom(s,id,side,depth=4,span=null,offset=0){
 const copy=structuredClone(s),plan=roomPlan(copy),r=plan.regions.find(r=>r.room.id===id)||plan.regions[0],t=plan.thickness;
 if(!r.rectangular)throw new Error('Use corner or wall dragging inside a shaped room. Join side requires a rectangular room.');
 if(!['front','right','back','left'].includes(side))throw new Error('Choose a join side.');
 const horizontal=['front','back'].includes(side),available=horizontal?r.rect.w:r.rect.l;
 span=span??available;
 if(![depth,span,offset].every(Number.isFinite)||depth-t<.5||span-t<.5||offset<0||offset+span>available+E)throw new Error('Join span and offset must fit the selected room side, with at least 0.5 m clear space.');
 const rect=horizontal?{x:r.rect.x-r.rect.w/2+offset+span/2,z:r.rect.z+(side==='front'?-1:1)*(r.rect.l/2+(depth-t)/2),w:span,l:depth-t}:{x:r.rect.x+(side==='left'?-1:1)*(r.rect.w/2+(depth-t)/2),z:r.rect.z-r.rect.l/2+offset+span/2,w:depth-t,l:span};
 const room={id:entityId('room'),name:'Room '+(s.rooms.length+1),boundary:[],materials:structuredClone(r.room.materials),style_id:r.room.style_id};
 rebuild(copy,[...plan.regions,{room,rect}],t);Object.assign(s,copy);return room.id;
}
export function deleteRoom(s,id){
 if(s.rooms.length<=1)throw new Error('Keep one room, or delete the whole floor.');
 const copy=structuredClone(s),plan=roomPlan(copy),removed=new Set(copy.rooms.find(r=>r.id===id)?.boundary.map(e=>e.wall_id)||[]);
 if(!removed.size)throw new Error('Select a room first.');
 copy.openings=copy.openings.filter(o=>!removed.has(o.wall_id)||plan.uses.get(o.wall_id).length===2);
 rebuild(copy,plan.regions.filter(r=>r.room.id!==id),plan.thickness);Object.assign(s,copy);
}
export function splitRoom(s,id,axis,coordinate){
 const copy=structuredClone(s),plan=roomPlan(copy),r=plan.regions.find(r=>r.room.id===id);
 if(!r)throw new Error('Start inside a room on the active storey.');
 if(!r.rectangular)throw new Error('Use corner or wall dragging in this shaped room.');
 if(!['x','z'].includes(axis)||!Number.isFinite(coordinate))throw new Error('Draw a horizontal or vertical partition.');
 const [x0,x1,z0,z1]=r.bounds,lo=axis==='x'?x0:z0,hi=axis==='x'?x1:z1,t=plan.thickness;
 if(coordinate-lo-t<.5-E||hi-coordinate-t<.5-E)throw new Error('Both rooms need at least 0.5 m clear floor space. Move the wall away from the room edge.');
 let serial=2,name;do{name=r.room.name.slice(0,79-String(serial).length)+' '+serial++;}while(s.rooms.some(room=>room.name===name));
 const first={...r,points:undefined,rect:{...r.rect}},second={room:{...structuredClone(r.room),id:entityId('room'),name},rect:{...r.rect}};
 if(axis==='x'){first.rect.x=(x0+coordinate)/2;first.rect.w=coordinate-x0;second.rect.x=(coordinate+x1)/2;second.rect.w=x1-coordinate;}
 else{first.rect.z=(z0+coordinate)/2;first.rect.l=coordinate-z0;second.rect.z=(coordinate+z1)/2;second.rect.l=z1-coordinate;}
 rebuild(copy,plan.regions.flatMap(region=>region.room.id===id?[first,second]:[region]),t,{[second.room.id]:[r.room.id]});
 Object.assign(s,copy);return {room_ids:[r.room.id,second.room.id],wall_ids:s.walls.filter(w=>s.rooms.filter(room=>[r.room.id,second.room.id].includes(room.id)&&room.boundary.some(e=>e.wall_id===w.id)).length===2).map(w=>w.id)};
}
export function mergeRoomsAtWall(s,wallId,keepId=null){
 const copy=structuredClone(s),plan=roomPlan(copy),refs=plan.uses.get(wallId);
 if(refs?.length!==2)throw new Error('Select a shared interior wall. Exterior walls cannot be removed with this tool.');
 const ids=refs.map(v=>v.room.id),regions=plan.regions.filter(r=>ids.includes(r.room.id)),keep=regions.find(r=>r.room.id===keepId)||regions[0];
 const union=coverage(regions.map(r=>r.points));if(union.loops.length!==1||area(union.loops[0])<=0)throw new Error('Merged rooms must form one region without holes.');
 const common=new Set([...plan.uses].filter(([id,uses])=>uses.length===2&&uses.every(v=>ids.includes(v.room.id))).map(([id])=>id));
 copy.openings=copy.openings.filter(o=>!common.has(o.wall_id));
 const merged={room:keep.room,points:union.loops[0]};
 rebuild(copy,plan.regions.filter(r=>!ids.includes(r.room.id)).concat(merged),plan.thickness,{[keep.room.id]:ids});
 Object.assign(s,copy);return keep.room.id;
}
// Carve a rectangular child out of a corner or wall. The remainder stays one real room.
export function carveRoom(s,id,rect){
 const copy=structuredClone(s),plan=roomPlan(copy),r=plan.regions.find(r=>r.room.id===id);
 if(!r)throw new Error('Choose a room wall or corner.');
 const ps=rectPoints(rect);if(![rect.x,rect.z,rect.w,rect.l].every(Number.isFinite)||Math.min(rect.w,rect.l)<plan.thickness+.5-E)throw new Error('New room needs at least 0.5 m clear floor space.');
 const outside=coverage([ps],{subtract:[r.points]});if(outside.cells.size)throw new Error('Drag into the room. The new room must stay inside its floor.');
 // A boundary may have several collinear wall segments at existing junctions.
 const shared=ps.map((a,i)=>{const b=ps[(i+1)%4],h=near(a[1],b[1]),k=h?'x':'z',o=h?'z':'x',lo=Math.min(a[h?0:1],b[h?0:1]),hi=Math.max(a[h?0:1],b[h?0:1]);return near(r.walls.filter(w=>near(w.start[o],a[h?1:0])&&near(w.end[o],a[h?1:0])).reduce((sum,w)=>sum+Math.max(0,Math.min(hi,Math.max(w.start[k],w.end[k]))-Math.max(lo,Math.min(w.start[k],w.end[k]))),0),hi-lo);});
 const count=4-shared.filter(Boolean).length;if(![2,3].includes(count))throw new Error('Start at a corner for two walls, or on a wall for three walls.');
 const remainder=coverage([r.points],{subtract:[ps]});if(remainder.loops.length!==1||area(remainder.loops[0])<=0)throw new Error('Leave one connected room around the new room, without holes.');
 let serial=2,name;do{name=r.room.name.slice(0,79-String(serial).length)+' '+serial++;}while(s.rooms.some(v=>v.name===name));
 const child={...structuredClone(r.room),id:entityId('room'),name},regions=plan.regions.flatMap(v=>v.room.id===id?[{room:r.room,points:remainder.loops[0]},{room:child,points:ps}]:[v]);
 rebuild(copy,regions,plan.thickness,{[child.id]:[id]});Object.assign(s,copy);
 return {room_ids:[id,child.id],new_wall_count:count,wall_ids:s.walls.filter(w=>s.rooms.filter(v=>[id,child.id].includes(v.id)&&v.boundary.some(e=>e.wall_id===w.id)).length===2).map(w=>w.id)};
}
export function duplicateStorey(model,index){
 const source=model.storeys[index];if(!source||source.kind!=='floor')throw new Error('Select a floor to duplicate.');
 if(model.storeys.length>=200)throw new Error('The building has reached its storey limit.');
 const s=structuredClone(source),ids=new Map();
 for(const record of [s,...(s.footprint?[s.footprint]:[]),...s.walls,...s.rooms,...s.openings,...(s.features||[]),...(s.stairs||[])]){const id=entityId(record===s?'sty':record===s.footprint?'fp':s.walls.includes(record)?'wall':s.rooms.includes(record)?'room':s.openings.includes(record)?'op':(s.stairs||[]).includes(record)?'stair':'feature');ids.set(record.id,id);record.id=id;}
 s.rooms.forEach(r=>r.boundary.forEach(e=>e.wall_id=ids.get(e.wall_id)));s.openings.forEach(o=>o.wall_id=ids.get(o.wall_id));(s.features||[]).forEach(f=>{if(f.wall_id)f.wall_id=ids.get(f.wall_id);if(f.balcony_room_id)f.balcony_room_id=ids.get(f.balcony_room_id);if(f.balcony_parent_id)f.balcony_parent_id=ids.get(f.balcony_parent_id);});
 model.storeys.splice(index+1,0,s);return index+1;
}
export function joinedWallBounds(s,w,base){
 const h=near(w.start.z,w.end.z),t=w.thickness_m/2;
 const adjust=p=>{const neighbors=s.walls.filter(v=>v.id!==w.id&&[v.start,v.end].some(q=>equal(q,p)));if(!h&&neighbors.some(v=>near(v.start.z,v.end.z)))return -t;return neighbors.some(v=>near(v.start.z,v.end.z)===h)?0:t;};
 const lo=h?(w.start.x<w.end.x?w.start:w.end):(w.start.z<w.end.z?w.start:w.end),hi=lo===w.start?w.end:w.start,a=adjust(lo),b=adjust(hi);
 return h?[lo.x-a,hi.x+b,base,base+s.height_m,lo.z-t,lo.z+t]:[lo.x-t,lo.x+t,base,base+s.height_m,lo.z-a,hi.z+b];
}
// Tile outer room coverage once. Cells retain each polygon room's floor finish.
export function planSlabs(s,base,slab){
 const plan=roomPlan(s),t=plan.thickness/2;
 if(plan.regions.some(r=>!r.rectangular)){
  const rs=plan.regions,{xs,zs}=coverage(rs.map(r=>r.points),{pad:t}),out=[];
  for(let i=0;i<xs.length-1;i++)for(let j=0;j<zs.length-1;j++){
   const x=(xs[i]+xs[i+1])/2,z=(zs[j]+zs[j+1])/2,r=rs.find(r=>paddedContains(r.points,x,z))||rs.find(r=>paddedContains(r.points,x,z,t));
   if(r)out.push({id:`${r.room.id}_floor_${i}_${j}`,room_id:r.room.id,role:'slab',bounds:[xs[i],xs[i+1],base-slab,base,zs[j],zs[j+1]]});
  }return out;
 }
 const rs=plan.regions.map(r=>({...r,b:[r.bounds[0]-t,r.bounds[1]+t,r.bounds[2]-t,r.bounds[3]+t]}));
 const xs=[...new Set(rs.flatMap(r=>r.b.slice(0,2)))].sort((a,b)=>a-b),zs=[...new Set(rs.flatMap(r=>r.b.slice(2)))].sort((a,b)=>a-b),out=[];
 for(let i=0;i<xs.length-1;i++)for(let j=0;j<zs.length-1;j++){
  const x=(xs[i]+xs[i+1])/2,z=(zs[j]+zs[j+1])/2,r=rs.find(r=>x>r.b[0]-E&&x<r.b[1]+E&&z>r.b[2]-E&&z<r.b[3]+E);
  if(r)out.push({id:`${r.room.id}_floor_${i}_${j}`,room_id:r.room.id,role:'slab',bounds:[xs[i],xs[i+1],base-slab,base,zs[j],zs[j+1]]});
 }return out;
}
