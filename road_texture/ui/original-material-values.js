// Uniform/texture-transform updates only: geometry and image data stay on the GPU.
export function applyOriginalMaterialValues(THREE,root,{objectId,slot,originalKey,values}){
 let changed=0;const materialCopies=new Map(),textureCopies=new Map();
 function visit(node,owner){owner=node.userData?.road_object?.object_id||owner;
  if(node.isMesh&&(!objectId||owner===objectId)){
   const list=[].concat(node.material||[]);let touched=false;
   const next=list.map(source=>{
    const matches=originalKey?(source.userData?.original_material?.key===originalKey||source.uuid===originalKey):((source.userData?.preview_slot??node.geometry?.userData?.material_slot)===slot);
    if(!matches||!source.isMeshStandardMaterial)return source;touched=true;
    if(materialCopies.has(source))return materialCopies.get(source);
    const m=source.clone(),v=values,previous=source.userData.original_slot_tiling||{x:1,y:1},x=v.tile_x??1,y=v.tile_y??1;
    m.onBeforeCompile=source.rtaProbeHooks?.previous||source.onBeforeCompile;m.customProgramCacheKey=source.rtaProbeHooks?.key||source.customProgramCacheKey;
    if(v.base_color){m.color.fromArray(v.base_color);m.opacity=v.base_color[3];}if(v.emissive){m.emissive.fromArray(v.emissive);m.emissiveIntensity=1;}
    m.roughness=v.roughness;m.metalness=v.metallic;m.aoMapIntensity=v.occlusion_strength;
    if(m.normalScale&&v.normal_scale!==source.normalScale.x)m.normalScale.set(v.normal_scale,source.normalScale.x?v.normal_scale*source.normalScale.y/source.normalScale.x:v.normal_scale);
    m.transparent=v.alpha_mode==='BLEND';m.alphaTest=v.alpha_mode==='MASK'?v.alpha_cutoff:0;m.side=v.double_sided?THREE.DoubleSide:THREE.FrontSide;
    if(x!==previous.x||y!==previous.y)for(const field of ['map','normalMap','roughnessMap','metalnessMap','aoMap','emissiveMap','specularColorMap','bumpMap']){const t=source[field];if(!t)continue;if(!textureCopies.has(t)){const c=t.userData.rtaMaterialTransform?t:t.clone();const wrapChanged=c.wrapS!==THREE.RepeatWrapping||c.wrapT!==THREE.RepeatWrapping;c.repeat.x*=x/previous.x;c.repeat.y*=y/previous.y;c.wrapS=c.wrapT=THREE.RepeatWrapping;c.updateMatrix();c.userData={...c.userData,rtaMaterialTransform:true};if(wrapChanged)c.needsUpdate=true;textureCopies.set(t,c);}m[field]=textureCopies.get(t);}
    m.userData={...m.userData,original_material:m.userData.original_material||(originalKey?{key:originalKey}:undefined),original_slot_tiling:{x,y},original_slot_edited:true};m.needsUpdate=true;materialCopies.set(source,m);changed++;return m;
   });if(touched)node.material=Array.isArray(node.material)?next:next[0];
  }for(const child of node.children||[])visit(child,owner);
 }visit(root,null);return changed;
}
