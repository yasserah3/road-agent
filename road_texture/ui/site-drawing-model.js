import {siteOf,siteBoxes,addDeck,addFence,editSite} from './site-model.js';
export function siteGesture(building,kind,start,end,{step=.5,rectangle=false}={}){
 const snap=p=>({x:Math.round(p.x/step)*step,z:Math.round(p.z/step)*step});start=snap(start);end=snap(end);
 if(!['plot','platform','fence'].includes(kind))throw new Error('Choose Plot, Platform or Fence.');
 const copy=structuredClone(building),rect={x:(start.x+end.x)/2,z:(start.z+end.z)/2,w:Math.abs(end.x-start.x),l:Math.abs(end.z-start.z)};let id;
 if(kind==='plot'){
  if(rect.w<1||rect.l<1||rect.w>1000||rect.l>1000)throw new Error('Draw a plot from 1 to 1,000 metres on each side.');
  if(Math.abs(rect.x)+rect.w/2>5000||Math.abs(rect.z)+rect.l/2>5000)throw new Error('Plot exceeds the coordinate range.');
  copy.site={...siteOf(copy),plot:rect};
 }else if(kind==='platform'){
  id=addDeck(copy,rect);
 }else if(rectangle){
  const points=[start,{x:end.x,z:start.z},end,{x:start.x,z:end.z}];id=addFence(copy,points);editSite(copy,s=>{s.fences.find(f=>f.id===id).closed=true;});
 }else{
  const dx=Math.abs(end.x-start.x),dz=Math.abs(end.z-start.z);end=dx>=dz?{x:end.x,z:start.z}:{x:start.x,z:end.z};
  if(Math.hypot(end.x-start.x,end.z-start.z)<.3)throw new Error('A fence run must be at least 0.3 m long.');
  const site=siteOf(copy),connected=site.fences.find(f=>!f.closed&&f.points.length<32&&Math.hypot(f.points.at(-1).x-start.x,f.points.at(-1).z-start.z)<1e-6);
  if(connected){id=connected.id;editSite(copy,s=>{const f=s.fences.find(f=>f.id===id);if(Math.hypot(f.points[0].x-end.x,f.points[0].z-end.z)<1e-6)f.closed=true;else f.points.push(end);});}else id=addFence(copy,[start,end]);
 }
 siteBoxes(copy);return {site:copy.site,id,rect,start,end};
}
