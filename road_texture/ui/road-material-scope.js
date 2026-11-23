// Keep imported assets out of the generated-road material runtime, regardless of how they enter the 3D scene.
export function markImportedAssetRoot(root){
  if(root?.userData) root.userData.rta_imported_asset = true;
  return root;
}

export function isImportedObjectMesh(mesh,root){
  for(let node=mesh;node;node=node.parent){
    const data=node.userData||{};
    if(data.road_object||data.roadObjects||data.rta_imported_asset)return true;
    if(node===root)break;
  }
  return false;
}
