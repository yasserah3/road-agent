// Storey-owned architectural additions. Geometry is mirrored in app/feature_geometry.py.
import {entityId} from './building-model.js';
import {roomPlan,planSlabs} from './plan-model.js';
import {coverage,rectPoints} from './orthogonal.js';
const E=1e-6;
export function createFeature(kind,wall_id=null){return {id:entityId('feature'),name:{column:'Interior column','wall-column':'Exterior column',cladding:'Cladding',balcony:'Balcony'}[kind],kind,...(kind==='balcony'?{balcony_type:'exterior'}:{}),wall_id,x:0,z:0,offset_m:kind==='wall-column'?1:0.5,width_m:kind==='column'||kind==='wall-column'?.4:3,depth_m:kind==='balcony'?1.5:.4,height_m:null,base_m:0,thickness_m:kind==='balcony'?.18:.06,material_id:kind==='balcony'?'slate':'sandstone',railing:true,railing_height_m:1.1,railing_material_id:'charcoal'};}
const finite=(v,lo,hi,label)=>{if(!Number.isFinite(v)||v<lo||v>hi)throw new Error(`${label} must be between ${lo} and ${hi} m.`);};
export function featureBoxes(s,base=0){
 const fs=s.features||[];if(!fs.length)return [];
 if(s.kind!=='floor'||!s.rooms.length)throw new Error('Architectural additions need a hollow room floor.');
 if(fs.length>128)throw new Error('Use at most 128 architectural additions per floor.');
 const outdoor=new Set(fs.filter(f=>f.balcony_type==='interior').map(f=>f.balcony_room_id)),plan=roomPlan(s),out=[],ids=new Set(),envelope=coverage(plan.regions.filter(r=>!outdoor.has(r.room.id)).map(r=>r.points),{pad:plan.thickness/2}).tiles.map(r=>rectPoints({x:(r[0]+r[1])/2,z:(r[2]+r[3])/2,w:r[1]-r[0],l:r[3]-r[2]}));
 const emit=(f,suffix,role,bounds,material_id=f.material_id)=>{if(out.length>=20000)throw new Error('Architectural additions exceed the piece limit.');out.push({id:f.id+'_'+suffix,feature_id:f.id,role,bounds,material_id});};
 for(const f of fs){
  if(ids.has(f.id))throw new Error('Duplicate architectural addition identity.');ids.add(f.id);
  if(!['column','wall-column','cladding','balcony'].includes(f.kind))throw new Error('Unknown architectural addition.');
  if(f.balcony_type!=null&&!['interior','exterior'].includes(f.balcony_type))throw new Error('Choose an interior or exterior balcony.');
  if(f.balcony_type!=='interior'&&(f.balcony_room_id||f.balcony_parent_id))throw new Error('Only an interior balcony can own a recessed room.');
  if(typeof f.railing!=='boolean')throw new Error('Railing must be on or off.');
  finite(f.x,-5000,5000,'Column X');finite(f.z,-5000,5000,'Column Z');finite(f.width_m,.1,200,'Width');finite(f.depth_m,.1,10,'Depth');finite(f.thickness_m,.01,.5,'Panel/slab thickness');finite(f.offset_m,0,10000,'Wall offset');finite(f.railing_height_m,.4,2,'Railing height');
  const column=['column','wall-column'].includes(f.kind),bottom=f.kind==='cladding'?(f.base_m??0):0;finite(bottom,0,s.height_m,'Cladding base');const h=column?(f.kind==='column'&&f.own_height&&f.height_m!=null?f.height_m:s.height_m):(f.height_m??s.height_m-bottom);finite(h,.1,s.height_m-bottom,'Height');
  if(f.kind==='column'){
   const r={x:f.x,z:f.z,w:f.width_m,l:f.depth_m},ps=rectPoints(r);
   if(!plan.regions.some(r=>coverage([ps],{subtract:coverage([r.points],{pad:-plan.thickness/2}).loops}).cells.size===0))throw new Error('Place the entire interior column inside one clear room floor.');
   emit(f,'body','column',[f.x-f.width_m/2,f.x+f.width_m/2,base,base+h,f.z-f.depth_m/2,f.z+f.depth_m/2]);continue;
  }
  const w=s.walls.find(w=>w.id===f.wall_id),allRefs=plan.uses.get(f.wall_id),insideRefs=allRefs?.filter(v=>!outdoor.has(v.room.id)),refs=insideRefs?.length?insideRefs:allRefs;
  if(!w||refs?.length!==1)throw new Error('Choose an exterior wall on this floor. Shared interior walls cannot host exterior additions.');
  const length=Math.hypot(w.end.x-w.start.x,w.end.z-w.start.z),dx=(w.end.x-w.start.x)/length,dz=(w.end.z-w.start.z)/length,sign=refs[0].reversed?-1:1,nx=sign*dz,nz=-sign*dx,t=w.thickness_m/2;
  const a=f.kind==='wall-column'?f.offset_m-f.width_m/2:f.offset_m,b=a+f.width_m;
  if(a<0-E||b>length+E)throw new Error('Width and offset must fit along the selected wall. Offset starts at the wall start; for columns it marks the centre.');
  const faceBox=(a,b,d0,d1,y0,y1)=>{const ps=[a,b].flatMap(u=>[d0,d1].map(d=>[w.start.x+dx*u+nx*d,w.start.z+dz*u+nz*d]));return [Math.min(...ps.map(p=>p[0])),Math.max(...ps.map(p=>p[0])),y0,y1,Math.min(...ps.map(p=>p[1])),Math.max(...ps.map(p=>p[1]))];};
  const holes=s.openings.filter(o=>o.wall_id===w.id);
  if(f.kind==='wall-column'){
   if(holes.some(o=>a<o.offset_m+o.width_m-E&&b>o.offset_m+E&&o.sill_m<h-E))throw new Error('An exterior column would block a door or window.');
   emit(f,'body','column',faceBox(a,b,t,t+f.depth_m,base,base+h));
  }else if(f.kind==='cladding'){
   const cuts=[a,b,...holes.flatMap(o=>[o.offset_m,o.offset_m+o.width_m]).filter(v=>v>a&&v<b)].sort((a,b)=>a-b);
   for(let i=0;i<cuts.length-1;i++){
    const lo=cuts[i],hi=cuts[i+1];if(hi-lo<E)continue;
    const hole=holes.find(o=>(lo+hi)/2>o.offset_m&&(lo+hi)/2<o.offset_m+o.width_m),spans=hole?[[bottom,Math.min(bottom+h,hole.sill_m)],[hole.sill_m+hole.height_m,bottom+h]]:[[bottom,bottom+h]];
    spans.forEach(([y0,y1],j)=>{y0=Math.max(bottom,y0);y1=Math.min(bottom+h,y1);if(y1-y0>E)emit(f,`panel_${i}_${j}`,'cladding',faceBox(lo,hi,t,t+f.thickness_m,base+y0,base+y1));});
   }
  }else{
   finite(f.depth_m,.5,10,'Balcony projection');
   const recessed=f.balcony_type==='interior';
   if(recessed){
    const r=plan.regions.find(r=>r.room.id===f.balcony_room_id),parent=plan.regions.find(r=>r.room.id===f.balcony_parent_id);
    if(!r||!parent||!r.rectangular||refs[0].room.id!==r.room.id)throw new Error('Interior balcony needs its recessed room and parent room.');
    if(!r.room.boundary.some(e=>plan.uses.get(e.wall_id).some(v=>v.room.id===parent.room.id)))throw new Error('Interior balcony must adjoin its parent room.');
    const us=r.points.map(p=>(p[0]-w.start.x)*dx+(p[1]-w.start.z)*dz),ds=r.points.map(p=>(p[0]-w.start.x)*nx+(p[1]-w.start.z)*nz);
    if(Math.abs(Math.min(...us)-a)>E||Math.abs(Math.max(...us)-b)>E||Math.abs(Math.max(...ds))>E||Math.abs(Math.min(...ds)+f.depth_m)>E)throw new Error('Interior balcony footprint must match its room boundary.');
    if(s.openings.some(o=>o.wall_id===w.id))throw new Error('The balcony front edge is open; put doors and windows on its recessed walls.');
    for(const p of planSlabs(s,base,f.thickness_m).filter(p=>p.room_id===r.room.id))emit(f,'floor_'+p.id.split('_floor_')[1],'balcony',p.bounds);
   }else{
    const slab=faceBox(a,b,t,t+f.depth_m,base-f.thickness_m,base),ps=rectPoints({x:(slab[0]+slab[1])/2,z:(slab[4]+slab[5])/2,w:slab[1]-slab[0],l:slab[5]-slab[4]});
    const inside=coverage([ps],{subtract:envelope});if(Math.abs(inside.tiles.reduce((sum,r)=>sum+(r[1]-r[0])*(r[3]-r[2]),0)-f.width_m*f.depth_m)>E)throw new Error('Balcony projection intersects another room. Choose an open exterior wall.');
    emit(f,'slab','balcony',slab);
   }
   if(f.railing){
    const edges=recessed?[[[a,t],[b,t]]]:[[[a,t],[a,t+f.depth_m]],[[a,t+f.depth_m],[b,t+f.depth_m]],[[b,t+f.depth_m],[b,t]]],posts=new Set();
    edges.forEach(([p,q],i)=>{
     for(const [j,y] of [[0,f.railing_height_m],[1,f.railing_height_m*.5]])emit(f,`rail_${i}_${j}`,'balcony-rail',faceBox(Math.min(p[0],q[0])-.025,Math.max(p[0],q[0])+.025,Math.min(p[1],q[1])-.025,Math.max(p[1],q[1])+.025,base+y-.05,base+y),f.railing_material_id);
     const n=Math.ceil(Math.hypot(q[0]-p[0],q[1]-p[1])/1.5);for(let j=0;j<=n;j++){const u=p[0]+(q[0]-p[0])*j/n,d=p[1]+(q[1]-p[1])*j/n,key=u.toFixed(6)+','+d.toFixed(6);if(posts.has(key))continue;posts.add(key);emit(f,`post_${posts.size}`,'balcony-post',faceBox(u-.035,u+.035,d-.035,d+.035,base,base+f.railing_height_m),f.railing_material_id);}
    });
   }
  }
 }
 for(const p of out.filter(p=>['column','cladding'].includes(p.role))){const f=fs.find(f=>f.id===p.feature_id);if(f.kind==='column')continue;const b=p.bounds,ps=rectPoints({x:(b[0]+b[1])/2,z:(b[4]+b[5])/2,w:b[1]-b[0],l:b[5]-b[4]}),outside=coverage([ps],{subtract:envelope});if((b[1]-b[0])*(b[5]-b[4])-outside.tiles.reduce((sum,r)=>sum+(r[1]-r[0])*(r[3]-r[2]),0)>E)throw new Error('Exterior addition intersects another part of the building.');}
 // Prevent overlapping additions; cladding may intentionally surround column bases.
 const bodies=out.filter(p=>['column','balcony'].includes(p.role));for(let i=0;i<bodies.length;i++)for(let j=0;j<i;j++){const a=bodies[i].bounds,b=bodies[j].bounds;if([0,2,4].every(k=>Math.min(a[k+1],b[k+1])-Math.max(a[k],b[k])>E))throw new Error('Columns and balcony slabs cannot overlap.');}
 for(const p of out)if([0,1,4,5].some(i=>Math.abs(p.bounds[i])>5000))throw new Error('Addition exceeds the building coordinate range.');
 return out;
}
export function editFeatures(s,action){const copy=structuredClone(s);copy.features=copy.features||[];action(copy.features);featureBoxes(copy);s.features=copy.features;}
