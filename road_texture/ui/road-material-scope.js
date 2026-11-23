// Keep imported assets out of the generated-road material runtime, regardless of how they enter the 3D scene.
export function markImportedAssetRoot(root){
  if(root?.userData) root.userData.rta_imported_asset = true;
  return root;
}

export function markImportedSceneRoot(root){
  if(root?.userData) root.userData.rta_material_isolated = true;
  return root;
}

export function isImportedObjectMesh(mesh,root){
  for(let node=mesh;node;node=node.parent){
    const data=node.userData||{};
    if(data.road_object||data.roadObjects||data.rta_imported_asset||data.rta_material_isolated)return true;
    if(node===root)break;
  }
  return false;
}

export function collectEditableObjects(root){
  if(!root)return [];
  const found=[];
  const visit=node=>{
    const data=node.userData||{};
    if(data.rta_system_road)return;
    if(data.road_object||data.roadObjects||data.rta_imported_asset){found.push(node);return;}
    for(const child of node.children||[])visit(child);
  };
  visit(root);
  return found;
}
