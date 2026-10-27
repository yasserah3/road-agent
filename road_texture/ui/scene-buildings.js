// Also imported by Node tests as a side-effect-only module.
(function(root){
 const usedIds=(p,packages=[])=>p.layout?[...new Set((p.items||[]).map(it=>it.object))]:p.package?(packages.find(pk=>pk.id===p.package)?.slots||[]).map(s=>s.object):p.object?[p.object]:[];
 const valid=s=>s && [s.width_m,s.depth_m].every(v=>Number.isFinite(Number(v))&&Number(v)>0&&Number(v)<=1e6);
 function captureSpacing(p,objects,packages=[]){
  if(p.auto || p.layout)return false;
  let changed=false;const spacing=p.spacing || {};
  for(const id of usedIds(p,packages)){
   const o=objects.find(o=>o.id===id);
   if(o && !valid(spacing[id]) && valid(o)){spacing[id]={width_m:o.width_m,depth_m:o.depth_m};changed=true;}
  }
  if(Object.keys(spacing).length)p.spacing=spacing;
  return changed;
 }
 const spacingObject=(p,o)=>({...o,...(valid(p.spacing?.[o.id])?p.spacing[o.id]:{})});
 function versions(placements,objects,packages=[],includeSource=false){
  const ids=[...new Set(placements.flatMap(p=>usedIds(p,packages)))].sort();
  return ids.map(id=>{const o=objects.find(o=>o.id===id);return o?[id,o.content_revision||null,o.source_revision??null,o.scale,o.turn,o.width_m,o.depth_m,includeSource?o.source_current_revision??null:null]:[id,'missing'];});
 }
 root.RoadBuildingIntegration={usedIds,captureSpacing,spacingObject,versions};
})(globalThis);
