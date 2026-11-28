// HTML scenes share world-space metres with the editor. Imports never clear the world.
export function mergeHTMLScene(THREE,world,restored,key){
 const existing=world.children.find(n=>n.userData.htmlImport===key);if(existing)return {root:existing,added:false};
 const root=new THREE.Group();root.name='HTML · '+key;root.userData.htmlImport=key;
 const targets=new Set(),lights=[];restored.updateWorldMatrix(true,true);restored.traverse(n=>{if(n.isLight){lights.push(n);if(n.target)targets.add(n.target);}});for(const n of [...lights,...targets])if(n.parent!==restored)restored.attach(n);
 for(const child of [...restored.children])if(!child.isLight&&!targets.has(child)&&child.name!=='Street lamps')root.add(child);
 // Namespaced UUIDs prevent unrelated source documents with reused IDs from
 // overwriting geometry/material/texture entries during the next JSON export.
 const seen=new Set(),namespace=resource=>{if(resource&&!seen.has(resource)){seen.add(resource);resource.uuid=THREE.MathUtils.generateUUID();}};
 root.traverse(n=>{namespace(n);namespace(n.geometry);for(const m of [].concat(n.material||[])){namespace(m);for(const t of Object.values(m))if(t?.isTexture){namespace(t);namespace(t.source);}}const info=n.userData.road_object;if(info)info.id=key+':'+(info.id||n.uuid);});
 world.add(root);return {root,added:true};
}
export function mergeHTMLAssets(base,incoming,root,key){
 const result={floorCatalog:{...base.floorCatalog},floorImages:{...base.floorImages},propertyImages:{...base.propertyImages,...incoming.propertyImages},skies:[...(base.skies||[])]},imageKeys=new Map();
 for(const [id,value] of Object.entries(incoming.floorImages||{})){const target=result.floorImages[id]&&result.floorImages[id]!==value?key+'_'+id:id;imageKeys.set(id,target);result.floorImages[target]=value;}
 for(const [id,entry] of Object.entries(incoming.floorCatalog||{})){
  const copied={...entry,floors:(entry.floors||[]).map(floor=>({...floor,...(floor.scene?{scene:{...floor.scene,images:(floor.scene.images||[]).map(image=>({...image,...(typeof image.url==='string'&&image.url.startsWith('floor-image:')?{url:'floor-image:'+(imageKeys.get(image.url.slice(12))||image.url.slice(12))}:{})}))}}:{})}))};
  let target=id;if(result.floorCatalog[id]&&JSON.stringify(result.floorCatalog[id])!==JSON.stringify(copied))target=key+'_'+id;
  result.floorCatalog[target]=copied;if(incoming.bakedErt?.[id])(result.bakedErt||={...base.bakedErt})[target]=incoming.bakedErt[id];if(target!==id)root.traverse(n=>{if(n.userData.road_object?.object_id===id){n.userData.road_object.source_object_id=id;n.userData.road_object.object_id=target;}});
 }
 for(const sky of incoming.skies||[]){const old=result.skies.find(s=>s.id===sky.id);if(!old)result.skies.push(sky);else if(JSON.stringify(old)!==JSON.stringify(sky))result.skies.push({...sky,id:key+'_'+sky.id,name:sky.name+' · imported'});}
 if(!result.bakedErt&&base.bakedErt)result.bakedErt={...base.bakedErt};
 return result;
}
export function sceneMapObjects(THREE,roots){
 const records=new Map();const visit=node=>{
  if(!node.visible)return;const info=node.userData.road_object;
  if(info||node.isMesh){
   const box=new THREE.Box3().setFromObject(node);
   if(!box.isEmpty()){const key=info?.id||node.uuid,record=records.get(key);if(record)record.box.union(box);else records.set(key,{id:node.uuid,name:info?.name||node.name||'HTML object',role:info?.scene_role||info?.role||'object',box});}
   if(info)return;
  }
  for(const child of node.children)visit(child);
 };
 for(const root of roots){root.updateWorldMatrix(true,true);visit(root);}
 return [...records.values()].map(({box,...record})=>({...record,bounds:[box.min.x,box.min.z,box.max.x,box.max.z],height:box.max.y-box.min.y}));
}
export function mapHTMLPoint(point,frame){return [(point[0]-frame.x)/frame.width*frame.pixelsW,(point[1]-frame.z)/frame.depth*frame.pixelsH];}
