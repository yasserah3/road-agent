import {roomRegion} from './plan-model.js';
// One shared catalog is loaded by the application and explicitly by Node tests.
let catalog={materials:[],styles:[],packs:[]};
export function configureCatalog(data){
  if(data.version!==1 || data.units!=='m' || data.axes?.up!=='Y' || data.axes?.front!=='-Z')throw new Error('Unsupported building catalog.');
  const ids=new Set();for(const item of [...data.materials,...data.styles,...data.packs]){if(ids.has(item.id))throw new Error('Duplicate catalog identity.');ids.add(item.id);}
  for(const m of data.materials){if(!m.image.startsWith('building-materials/') || m.image.includes('..') || m.tile_m.some(v=>!Number.isFinite(v)||v<=0))throw new Error('Invalid material definition.');}
  for(const s of data.styles){
    if(!data.packs.some(p=>p.id===s.pack_id))throw new Error('Style needs a pack.');
    for(const ref of [...Object.values(s.materials),...Object.values(s.slots).map(v=>v.material_id).filter(Boolean)])if(!data.materials.some(m=>m.id===ref))throw new Error('Style references a missing material.');
    for(const key of ['wall_short','wall_long','corner','door_frame','window_frame'])if(!s.slots[key])throw new Error('Style is missing a semantic slot.');
    const corner=s.slots.corner;
    if(![corner.width_m,corner.projection_m].every(v=>Number.isFinite(v)&&v>0) || corner.width_m>.1 || corner.projection_m>.02)throw new Error('Style cannot fit the room corner contract.');
    for(const key of ['wall_short','wall_long'])if(!Number.isFinite(s.slots[key].nominal_length_m) || s.slots[key].nominal_length_m<=0 || s.slots[key].nominal_length_m>2)throw new Error('Invalid wall module length.');
    for(const key of ['door_frame','window_frame'])if(![s.slots[key].member_width_m,s.slots[key].depth_m].every(v=>Number.isFinite(v)&&v>0))throw new Error('Invalid frame fit.');
  }
  catalog=structuredClone(data);return catalog;
}
export const getCatalog=()=>catalog;
export const getStyle=id=>catalog.styles.find(s=>s.id===id) || null;
export const getMaterial=id=>catalog.materials.find(m=>m.id===id) || null;
export function applyStyle(storey,id,roomId=null){
  const room=storey.rooms.find(r=>r.id===roomId)||storey.rooms[0];
  const style=getStyle(id);if(!style)throw new Error('Choose an available style.');
  if(!room)throw new Error('Select a room first.');
  room.style_id=id;
  const outdoor=new Set((storey.features||[]).filter(f=>f.balcony_type==='interior').map(f=>f.balcony_room_id));
  for(const e of room.boundary){const wall=storey.walls.find(w=>w.id===e.wall_id),inside=e.reversed?'right':'left',outside=e.reversed?'left':'right';wall.materials[inside]=style.materials.interior;if(!outdoor.has(room.id)&&storey.rooms.filter(r=>!outdoor.has(r.id)&&r.boundary.some(b=>b.wall_id===wall.id)).length<=1)wall.materials[outside]=style.materials.exterior;}
  room.materials.floor=style.materials.floor;for(const f of storey.features||[])if(f.balcony_room_id===room.id)f.material_id=style.materials.floor;
}
export function applyFinish(storey,role,id,target='all',roomId=null){
  const room=storey.rooms.find(r=>r.id===roomId)||storey.rooms[0];
  if(id!==null && !getMaterial(id))throw new Error('Choose an available finish.');
  if(role==='floor'){if(!room)throw new Error('Select a room first.');room.materials.floor=id;for(const f of storey.features||[])if(f.balcony_room_id===room.id)f.material_id=id;return;}
  if(!['interior','exterior'].includes(role))throw new Error('Unknown finish role.');
  const walls=storey.walls.filter(w=>room.boundary.some(e=>e.wall_id===w.id)&&(target==='all'||w.id===target));if(!walls.length)throw new Error('Select a wall first.');
  const outdoor=new Set((storey.features||[]).filter(f=>f.balcony_type==='interior').map(f=>f.balcony_room_id));
  for(const wall of walls){const indoor=storey.rooms.find(r=>!outdoor.has(r.id)&&r.boundary.some(e=>e.wall_id===wall.id)),e=(role==='exterior'?indoor:room)?.boundary.find(e=>e.wall_id===wall.id)||room.boundary.find(e=>e.wall_id===wall.id);if(role==='exterior' && storey.rooms.filter(r=>!outdoor.has(r.id)&&r.boundary.some(e=>e.wall_id===wall.id)).length>1)continue;wall.materials[(role==='interior')!==e.reversed?'left':'right']=id;}
}
export const needsFinishes=s=>!!s.features?.length || s.rooms.some(r=>!!r.style_id || !!r.materials.floor) || s.walls.some(w=>w.materials.left || w.materials.right);
const DEFAULTS={wall:[.86,.85,.82,1],slab:[.57,.53,.46,1],frame:[.24,.28,.32,1],glass:[.45,.7,.9,.3],'door-leaf':[.40,.25,.13,1]};
const NORMALS=[[0,0,1],[0,0,-1],[1,0,0],[-1,0,0],[0,1,0],[0,-1,0]];
const QUADS=[[4,5,6,7],[1,0,3,2],[5,1,2,6],[0,4,7,3],[3,7,6,2],[0,1,5,4]];
export function surfaceFaces(piece,storey,base=0){
  if(piece.rail_faces){
    const faces=surfaceFaces({...piece,rail_faces:null},storey,base),tile=getMaterial(piece.material_id)?.tile_m||[1,1];
    return piece.rail_faces.map((points,i)=>{const face=faces[i%faces.length],a=points[0],u=points[1].map((v,k)=>v-a[k]),v=points.at(-1).map((v,k)=>v-a[k]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],length=Math.hypot(...n),U=Math.hypot(...u),normal=n.map(x=>x/length),axis=u.map(x=>x/U),other=[normal[1]*axis[2]-normal[2]*axis[1],normal[2]*axis[0]-normal[0]*axis[2],normal[0]*axis[1]-normal[1]*axis[0]];return {...face,id:piece.id+'_face_'+i,points,normal,uv:points.map(p=>[p.reduce((v,x,k)=>v+(x-a[k])*axis[k],0)/tile[0],p.reduce((v,x,k)=>v+(x-a[k])*other[k],0)/tile[1]])};});
  }
  const [x0,x1,y0,y1,z0,z1]=piece.bounds;
  const owner=storey.rooms.find(r=>piece.id.startsWith(r.id+'_'))||storey.rooms[0];let style=getStyle(owner?.style_id);
  const corners=[[x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]];
  const wall=storey.walls.find(w=>w.id===piece.wall_id || w.id===piece.id || piece.id.startsWith(w.id+'_cut_'));
  const opening=storey.openings.find(o=>o.id===piece.opening_id || piece.id.startsWith(o.id+'_'));
  const len=wall?Math.hypot(wall.end.x-wall.start.x,wall.end.z-wall.start.z):1,dx=wall?(wall.end.x-wall.start.x)/len:0,dz=wall?(wall.end.z-wall.start.z)/len:0;
  const station=p=>(p[0]-wall.start.x)*dx+(p[2]-wall.start.z)*dz;
  const result=[];
  QUADS.forEach((indices,face)=>{
    const normal=NORMALS[face],side=wall && piece.role==='wall' ? normal[0]*(-dz)+normal[2]*dx : 0;
    const surface=Math.abs(side)>.5?(side>0?'left':'right'):piece.role==='slab' && normal[1]>.5?'floor':'edge';
    const outdoor=new Set((storey.features||[]).filter(f=>f.balcony_type==='interior').map(f=>f.balcony_room_id)),sideRoom=wall && storey.rooms.find(r=>!outdoor.has(r.id)&&r.boundary.some(e=>e.wall_id===wall.id && e.reversed===(surface==='right')));
    if(sideRoom)style=getStyle(sideRoom.style_id);else if(wall){const r=storey.rooms.find(r=>!outdoor.has(r.id)&&r.boundary.some(e=>e.wall_id===wall.id));style=getStyle(r?.style_id);}
    let material_id=null;
    if('material_id' in piece)material_id=piece.material_id;
    else if(piece.role==='wall')material_id=wall.materials[surface==='left'?'left':'right'] ?? style?.materials[sideRoom?'interior':'exterior'] ?? null;
    else if(piece.role==='slab')material_id=surface==='floor'?(owner.materials.floor ?? style?.materials.floor ?? null):(style?.materials.exterior ?? null);
    else if(piece.role==='corner-trim')material_id=style?.slots.corner.material_id ?? null;
    else if(piece.role==='frame')material_id=style?.slots[opening?.kind==='door'?'door_frame':'window_frame'].material_id ?? null;
    else if(piece.role==='door-leaf')material_id=style?.materials.leaf ?? null;
    const material=getMaterial(material_id),colour=material?.colour || piece.colour || DEFAULTS[piece.role] || DEFAULTS.wall;
    const original=indices.map(i=>[...corners[i]]),runs=[];
    if(style && Math.abs(side)>.5){
      const u=original.map(station);let a=Math.min(...u),end=Math.max(...u);
      while(end-a>1e-8){const slot=end-a>style.slots.wall_short.nominal_length_m+1e-8?'wall_long':'wall_short',b=Math.min(end,a+style.slots[slot].nominal_length_m);runs.push({a,b,slot});a=b;}
    }else runs.push({slot:piece.role==='corner-trim'?'corner':piece.role==='frame'?(opening?.kind==='door'?'door_frame':'window_frame'):null});
    runs.forEach((run,i)=>{
      let points=original.map(p=>[...p]);
      if(run.a!==undefined){const values=original.map(station),lo=Math.min(...values),hi=Math.max(...values);points=points.map((p,k)=>{const u=values[k],target=Math.abs(u-lo)<Math.abs(u-hi)?run.a:run.b;return[p[0]+dx*(target-u),p[1],p[2]+dz*(target-u)];});}
      const tile=material?.tile_m || [1,1];
      const uv=points.map(p=>{
        if(Math.abs(normal[1])>.5)return[p[0]/tile[0],p[2]/tile[1]];
        if(wall && piece.role==='wall')return[(Math.abs(side)>.5?station(p):(-dz*p[0]+dx*p[2]))/tile[0],(p[1]-base)/tile[1]];
        return[(Math.abs(normal[0])>.5?p[2]:p[0])/tile[0],(p[1]-base)/tile[1]];
      });
      result.push({id:`${piece.id}_${surface}_${face}_${i}`,surface_id:wall && piece.role==='wall'?`${wall.id}:${surface}`:piece.id,slot:run.slot,points,normal,uv,material_id,colour,roughness:material?.roughness ?? (piece.role==='glass'?.15:.85),image:material?.image || null});
    });
  });
  return result;
}
export function cornerBoxes(storey,base){
  if(storey.rooms.length>1 || storey.walls.length>4 || storey.rooms[0]?.boundary.some(e=>e.reversed)){
    const result=[];
    for(const room of storey.rooms){const region=roomRegion(storey,room);
      if(!region.rectangular){
       const style=getStyle(room.style_id);if(!style)continue;
       const {width_m:w,projection_m:p}=style.slots.corner,t=region.thickness/2,top=base+storey.height_m,ps=region.points;
       for(let i=0;i<ps.length;i++){
        const a=ps[(i+ps.length-1)%ps.length],v=ps[i],b=ps[(i+1)%ps.length],dx=v[0]-a[0],dz=v[1]-a[1],ex=b[0]-v[0],ez=b[1]-v[1];if(dx*ez-dz*ex<=0)continue;
        const incident=storey.walls.filter(w=>[w.start,w.end].some(q=>Math.hypot(q.x-v[0],q.z-v[1])<1e-6));if(incident.length!==2||incident.some(w=>storey.rooms.filter(r=>r.boundary.some(e=>e.wall_id===w.id)).length!==1))continue;
        const sx=Math.sign(dz)+Math.sign(ez),sz=-Math.sign(dx)-Math.sign(ex),x=v[0]+sx*t,z=v[1]+sz*t,order=(a,b)=>[Math.min(a,b),Math.max(a,b)];
        result.push({id:`${room.id}_corner_vertex${i}_x`,role:'corner-trim',bounds:[...order(x-sx*w,x+sx*p),base,top,...order(z,z+sz*p)]},{id:`${room.id}_corner_vertex${i}_z`,role:'corner-trim',bounds:[...order(x,x+sx*p),base,top,...order(z-sz*w,z)]});
       }continue;
      }
      const t=region.thickness/2,r={...region.rect,w:region.rect.w+2*t,l:region.rect.l+2*t};const mini={...storey,rooms:[room],walls:[],footprint:{rect:r}};
      mini.rooms=[{...room,boundary:room.boundary.map(e=>({...e,reversed:false}))}];const corners=cornerBoxes(mini,base);
      for(const piece of corners){const [sx,sz]=piece.id.slice((room.id+'_corner_').length).split('_').map(Number),p={x:region.rect.x+sx*region.rect.w/2,z:region.rect.z+sz*region.rect.l/2};
        const incident=storey.walls.filter(w=>[w.start,w.end].some(q=>Math.hypot(q.x-p.x,q.z-p.z)<1e-6));if(incident.length===2 && incident.every(w=>storey.rooms.filter(r=>r.boundary.some(e=>e.wall_id===w.id)).length===1))result.push(piece);}
    }return result;
  }
  const style=getStyle(storey.rooms[0]?.style_id),r=storey.footprint?.rect;if(!style || !r)return[];
  const {width_m:w,projection_m:p}=style.slots.corner,top=base+storey.height_m,result=[];
  for(const sx of [-1,1])for(const sz of [-1,1]){
    const x=r.x+sx*r.w/2,z=r.z+sz*r.l/2;
    const order=(a,b)=>[Math.min(a,b),Math.max(a,b)];
    result.push({id:`${storey.rooms[0].id}_corner_${sx}_${sz}_x`,role:'corner-trim',bounds:[...order(x-sx*w,x+sx*p),base,top,...order(z,z+sz*p)]});
    result.push({id:`${storey.rooms[0].id}_corner_${sx}_${sz}_z`,role:'corner-trim',bounds:[...order(x,x+sx*p),base,top,...order(z-sz*w,z)]});
  }
  return result;
}
