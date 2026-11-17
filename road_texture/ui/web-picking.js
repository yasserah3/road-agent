// A spatial index accelerates high-poly picking without changing triangles,
// materials or per-building ownership. Keep ordinary raycasting as a fallback.
export async function accelerateWebPicking(root,bvh,{minVertices=1000}={}) {
 const built=new Set();let indexed=0;
 const meshes=[];root.traverse(node=>{if(node.isMesh)meshes.push(node);});
 for(const mesh of meshes){
  const geometry=mesh.geometry;
  if(mesh.isSkinnedMesh||mesh.isInstancedMesh||!geometry?.isBufferGeometry||geometry.attributes.position?.count<minVertices||Object.keys(geometry.morphAttributes||{}).length)continue;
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
