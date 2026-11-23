// Replaces scene contents in place, retaining the page, renderer and its canvas.
export async function replaceWebScene(THREE,scene,next,unpack,beforeSwap=()=>{},restoreTextureTransforms=root=>root){
 if(next?.format!=='road-agent-web'||!next.scene?.object)throw new Error('Invalid linked scene snapshot.');
 const replacement=await new THREE.ObjectLoader().parseAsync(await unpack(structuredClone(next.scene)));
 restoreTextureTransforms(replacement);
 beforeSwap();
 const geometries=new Set(),materials=new Set(),textures=new Set();scene.traverse(node=>{if(node.geometry)geometries.add(node.geometry);node.shadow?.map?.dispose();node.shadow?.mapPass?.dispose();for(const m of [].concat(node.material||[])){materials.add(m);for(const value of Object.values(m))if(value?.isTexture)textures.add(value);}});
 for(const value of [scene.background,scene.environment])if(value?.isTexture)textures.add(value);
 scene.clear();geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());
 for(const key of ['background','environment','backgroundIntensity','environmentIntensity','fog'])scene[key]=replacement[key];
 scene.backgroundRotation.copy(replacement.backgroundRotation);scene.environmentRotation.copy(replacement.environmentRotation);
 for(const child of [...replacement.children])scene.add(child);
 return scene;
}
