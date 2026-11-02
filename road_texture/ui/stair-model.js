import {spiralLayout} from './spiral-stairs.js';
import {openingRailSegments} from './stair-opening-rails.js';
import {stairRailings} from './stair-railings.js';
// Prefer a connection above the selected floor; on the top floor use the one below.
export function stairSourceIndex(model,index){
 const floors=model?.storeys||[],roomFloor=i=>floors[i]?.kind==='floor'&&!!floors[i].rooms?.length;
 if(!Number.isInteger(index)||!roomFloor(index))return null;
 if(roomFloor(index+1))return index;
 return roomFloor(index-1)?index-1:null;
}
import {roomPlan} from './plan-model.js';
import {coverage,rectPoints} from './orthogonal.js';
import {featureBoxes} from './feature-model.js';
const E=1e-6;
export const createStair=()=>({id:'stair_'+crypto.randomUUID().replaceAll('-',''),name:'Stairs',type:'straight',x:0,z:0,width_m:1,run_m:3.6,landing_m:1,gap_m:.15,steps:18,rotation_deg:0,turn:'right',material_id:'oak'});
const finite=(v,lo,hi,label)=>{if(!Number.isFinite(v)||v<lo||v>hi)throw new Error(`${label} must be between ${lo} and ${hi}.`);};
export function stairLayout(s,height,base=0){
 if(!['straight','l','u','spiral'].includes(s.type)||!['left','right'].includes(s.turn)||![0,90,180,270].includes(s.rotation_deg))throw new Error('Choose a valid stair type, turn and direction.');
 finite(s.x,-5000,5000,'Start X');finite(s.z,-5000,5000,'Start Z');finite(s.width_m,.5,5,'Stair width');finite(s.run_m,.5,30,'Flight run');finite(s.landing_m,s.width_m,5,'Landing length');finite(s.gap_m,0,3,'Flight gap');
 if(!Number.isInteger(s.steps)||s.steps<4||s.steps>128)throw new Error('Use 4–128 steps.');
 finite(height/s.steps,.05,.5,'Riser height');
 if(s.type==='spiral')return spiralLayout(s,height,base);
 const n1=s.type==='straight'?s.steps:Math.ceil(s.steps/2),n2=s.steps-n1,w=s.width_m,F=s.run_m/(s.type==='straight'?1:2),L=s.landing_m,g=s.gap_m;
 if(F/n1<.1-E||n2&&F/n2<.1-E)throw new Error('Increase the run or reduce the step count: each tread needs at least 0.1 m.');
 const mirror=s.type!=='straight'&&s.turn==='left'?-1:1;
 const point=(u,v)=>{u*=mirror;switch(s.rotation_deg){case 90:return [s.x-v,s.z+u];case 180:return [s.x-u,s.z-v];case 270:return [s.x+v,s.z-u];default:return [s.x+u,s.z+v];}};
 const rect=([u0,u1,v0,v1])=>{const ps=[point(u0,v0),point(u1,v0),point(u1,v1),point(u0,v1)];return [Math.min(...ps.map(p=>p[0])),Math.max(...ps.map(p=>p[0])),Math.min(...ps.map(p=>p[1])),Math.max(...ps.map(p=>p[1]))];};
 const pieces=[],emit=(suffix,role,r,y)=>{const b=rect(r);pieces.push({id:s.id+'_'+suffix,stair_id:s.id,role,bounds:[b[0],b[1],base,base+y,b[2],b[3]],material_id:s.material_id});};
 for(let i=0;i<n1;i++)emit('step_'+i,'stair-step',[-w/2,w/2,i*F/n1,(i+1)*F/n1],height*(i+1)/s.steps);
 let holes=[[-w/2,w/2,0,F]],exit=[-w/2,w/2,F,F+L];
 if(s.type==='l'){
  const u=L-w/2,v=F+L-w;emit('landing','stair-landing',[-w/2,u,F,F+L],height*n1/s.steps);holes.push([-w/2,u,F,F+L],[u,u+F,v,v+w]);
  for(let i=0;i<n2;i++)emit('step_'+(n1+i),'stair-step',[u+i*F/n2,u+(i+1)*F/n2,v,v+w],height*(n1+i+1)/s.steps);
  exit=[u+F,u+F+L,v,v+w];
 }else if(s.type==='u'){
  const u=w+g;emit('landing','stair-landing',[-w/2,u+w/2,F,F+L],height*n1/s.steps);holes=[[-w/2,u+w/2,0,F+L]];
  for(let i=0;i<n2;i++)emit('step_'+(n1+i),'stair-step',[u-w/2,u+w/2,F-(i+1)*F/n2,F-i*F/n2],height*(n1+i+1)/s.steps);
  exit=[u-w/2,u+w/2,-L,0];
 }
 const openingSegments=openingRailSegments(holes,exit,height);
 const entry=rect([-w/2,w/2,-L,0]);holes=holes.map(rect);exit=rect(exit);
 if([...holes,entry,exit].some(b=>b.some(v=>Math.abs(v)>5000)))throw new Error('Stairs exceed the building coordinate range.');
 pieces.push(...stairRailings(s,height,base,point),...stairRailings(s,height,base,point,openingSegments));
 return {pieces,holes,entry,exit,riser_m:height/s.steps,tread_m:F/n1};
}
const overlap=(a,b)=>Math.min(a[1],b[1])-Math.max(a[0],b[0])>E&&Math.min(a[3],b[3])-Math.max(a[2],b[2])>E;
const polygon=b=>rectPoints({x:(b[0]+b[1])/2,z:(b[2]+b[3])/2,w:b[1]-b[0],l:b[3]-b[2]});
export function validateStairs(model){
 if(!model?.storeys?.some(s=>s.stairs?.length))return;
 const ids=new Set(),clear=new Map(),layouts=new Map();
 const indoor=s=>{if(!clear.has(s.id)){const plan=roomPlan(s),outdoor=new Set((s.features||[]).filter(f=>f.balcony_type==='interior').map(f=>f.balcony_room_id));clear.set(s.id,plan.regions.filter(r=>!outdoor.has(r.room.id)).flatMap(r=>coverage([r.points],{pad:-plan.thickness/2}).loops));}return clear.get(s.id);};
 const fits=(s,rects)=>{const floor=indoor(s);if(rects.some(b=>coverage([polygon(b)],{subtract:floor}).cells.size))throw new Error('Stairs, their landings and the opening must fit inside clear indoor space on both floors.');};
 model.storeys.forEach((source,i)=>{
  if(!source.stairs?.length)return;if(source.stairs.length>32)throw new Error('Use at most 32 stairs per floor.');
  const target=model.storeys[i+1];if(source.kind!=='floor'||!source.rooms.length||target?.kind!=='floor'||!target.rooms.length)throw new Error('Stairs need a hollow room floor immediately above their starting floor.');
  const own=[];
  for(const stair of source.stairs){
   if(ids.has(stair.id))throw new Error('Duplicate stair identity.');ids.add(stair.id);const layout=stairLayout(stair,source.height_m);fits(source,[...(layout.footprint||layout.holes),layout.entry]);fits(target,[...layout.holes,layout.exit]);
   if(layout.upper_landing&&layout.pieces.some(p=>!p.opening_guard&&['stair-handrail','stair-post','stair-infill'].includes(p.role)&&overlap([p.bounds[0],p.bounds[1],p.bounds[4],p.bounds[5]],layout.upper_landing)&&Math.min(p.bounds[3],source.height_m)-Math.max(p.bounds[2],source.height_m-model.defaults.slab_thickness_m)>E))throw new Error('The spiral railing intersects the upper landing. Reduce its height or the slab thickness.');
   for(const floor of [source,target])for(const p of featureBoxes(floor).filter(p=>p.role==='column')){const b=p.bounds;if([...(floor===source?(layout.footprint||layout.holes):layout.holes),...(floor===source?[layout.entry]:[layout.exit])].some(r=>overlap(r,[b[0],b[1],b[4],b[5]])))throw new Error('Stairs or their landing would intersect a column.');}
   for(const other of own)if((layout.footprint||layout.holes).some(a=>(other.footprint||other.holes).some(b=>overlap(a,b)))||(layout.footprint||layout.holes).some(a=>overlap(a,other.entry)||overlap(a,other.exit))||(other.footprint||other.holes).some(a=>overlap(a,layout.entry)||overlap(a,layout.exit)))throw new Error('Stairs and their access landings cannot block another staircase.');
   own.push(layout);
  }layouts.set(i,own);
 });
 // Keep outgoing lower access on intact floor when incoming stairs cut this level.
 for(const [i,own] of layouts)for(const a of own)for(const incoming of layouts.get(i-1)||[])if(incoming.holes.some(b=>overlap(a.entry,b)))throw new Error('The stair entry needs intact floor beside the incoming stair opening.');
}
export function stairsForStorey(model,index,base=0){const s=model.storeys[index];const own=(s.stairs||[]).flatMap(stair=>stairLayout(stair,s.height_m,base).pieces.filter(p=>!p.opening_guard));
 if(index<1)return own;
 const previous=model.storeys[index-1],guards=(previous.stairs||[]).flatMap(stair=>stairLayout(stair,previous.height_m,base-previous.height_m).pieces.filter(p=>p.opening_guard));
 if(!guards.length)return own;
 const plan=roomPlan(s),outdoor=new Set((s.features||[]).filter(f=>f.balcony_type==='interior').map(f=>f.balcony_room_id)),floor=plan.regions.filter(r=>!outdoor.has(r.room.id)).flatMap(r=>coverage([r.points],{pad:-plan.thickness/2}).loops),holes=stairOpenings(model,index);
 return own.concat(guards.filter(p=>{const b=p.bounds,shape=polygon([b[0],b[1],b[4],b[5]]);return !coverage([shape],{subtract:floor}).cells.size&&!holes.some(h=>overlap([b[0],b[1],b[4],b[5]],h))&&!featureBoxes(s).filter(c=>c.role==='column').some(c=>overlap([b[0],b[1],b[4],b[5]],[c.bounds[0],c.bounds[1],c.bounds[4],c.bounds[5]]));}));}
export function stairOpenings(model,index){if(index<1)return [];const source=model.storeys[index-1];return (source.stairs||[]).flatMap(stair=>stairLayout(stair,source.height_m).holes);}
export function editStair(model,index,stair,remove=false){const copy=structuredClone(model),s=copy.storeys[index];s.stairs=s.stairs||[];const at=s.stairs.findIndex(v=>v.id===stair.id);if(remove)s.stairs=s.stairs.filter(v=>v.id!==stair.id);else if(at<0)s.stairs.push(structuredClone(stair));else s.stairs[at]=structuredClone(stair);validateStairs(copy);model.storeys=copy.storeys;return stair.id;}
