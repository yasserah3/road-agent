// A spatial index accelerates high-poly picking without changing triangles,
// materials or per-building ownership. Keep ordinary raycasting as a fallback.
// lazy: build a mesh's index only the first time a ray reaches its bounding sphere (phones:
// most meshes are never touched, so their indexes never take memory or load time).
export async function accelerateWebPicking(root,bvh,{minVertices=1000,lazy=false}={}) {
 const built=new Set();let indexed=0;
 const meshes=[];root.traverse(node=>{if(node.isMesh)meshes.push(node);});
 for(const mesh of meshes){
  const geometry=mesh.geometry;
  if(mesh.isSkinnedMesh||mesh.isInstancedMesh||!geometry?.isBufferGeometry||geometry.attributes.position?.count<minVertices||Object.keys(geometry.morphAttributes||{}).length)continue;
  if(lazy){
   if(!geometry.boundsTree)mesh.raycast=lazyRaycast(bvh);else mesh.raycast=bvh.acceleratedRaycast;
   continue;
  }
  if(!built.has(geometry)){
   built.add(geometry);
   try{geometry.boundsTree??=new bvh.MeshBVH(geometry,{indirect:true});indexed++;}
   catch{continue;}
   if(indexed%16===0)await new Promise(resolve=>setTimeout(resolve,0));
  }
  if(geometry.boundsTree)mesh.raycast=bvh.acceleratedRaycast;
 }
 return indexed;
}
// The same hits as acceleratedRaycast: a ray that misses the bounding sphere finds nothing
// either way; one that reaches it builds the index once (shared by every mesh using it).
function lazyRaycast(bvh){
 return function(raycaster,intersects){
  const geometry=this.geometry;
  if(!geometry.boundsTree&&!geometry.userData.rtaPickingFailed){
   if(geometry.boundingSphere===null)geometry.computeBoundingSphere();
   const sphere=geometry.boundingSphere.clone().applyMatrix4(this.matrixWorld);
   if(!raycaster.ray.intersectsSphere(sphere))return;
   try{geometry.boundsTree=new bvh.MeshBVH(geometry,{indirect:true});}catch{geometry.userData.rtaPickingFailed=true;}
  }
  return bvh.acceleratedRaycast.call(this,raycaster,intersects);
 };
}
