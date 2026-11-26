import * as THREE from './vendor/three/three.module.min.js';
// Apply saved, per-layer material values without touching the imported source or other scene copies.
export function applySceneLayerMaterialOverrides(root,layers=[]){
  if(!root||!Array.isArray(layers))return 0;
  let changed=0;
  for(const layer of layers){
    const override=layer.material_override;
    if(!override?.enabled||!layer.visible)continue;
    const active=['specular','roughness','metalness'].filter(key=>override[key]?.enabled);
    if(!active.length)continue;
    const copies=[];root.traverse(node=>{if(node.userData?.road_object?.copy_id===layer.id)copies.push(node);});
    const materialCopies=new Map();
    for(const copy of copies)copy.traverse(node=>{
      if(!node.isMesh||!node.material)return;
      const replace=source=>{
        if(materialCopies.has(source))return materialCopies.get(source);
        let material;
        if(active.includes('specular')&&!source.isMeshPhysicalMaterial){
          // MeshPhysicalMaterial.copy reads physical-only fields (clearcoat, sheen…) that a standard
          // material does not have: copy the standard fields only, the physical ones keep their defaults.
          material=new THREE.MeshPhysicalMaterial();THREE.MeshStandardMaterial.prototype.copy.call(material,source);
          material.name=source.name;material.userData={...source.userData};
          material.onBeforeCompile=source.onBeforeCompile;material.customProgramCacheKey=source.customProgramCacheKey;
        }else material=source.clone();
        material.userData={...source.userData};
        if(active.includes('specular'))material.specularIntensity=override.specular.value;
        if(active.includes('roughness'))material.roughness=override.roughness.value;
        if(active.includes('metalness'))material.metalness=override.metalness.value;
        material.needsUpdate=true;materialCopies.set(source,material);changed++;return material;
      };
      node.material=Array.isArray(node.material)?node.material.map(replace):replace(node.material);
    });
  }
  return changed;
}
