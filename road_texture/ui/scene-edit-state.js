// Embedded in linked viewers. Applying a draft never reloads geometry or the camera.
export function createSceneEditState(viewer){
 const objects=new Map(),materials=new Map(),owned=new Map();let generation=0;
 const keys=['color','emissive','roughness','metalness','opacity','transparent','emissiveIntensity','normalScale','aoMapIntensity','side','alphaTest'];
 const maps=['map','normalMap','roughnessMap','metalnessMap','aoMap','emissiveMap','alphaMap','specularColorMap'];
 function restore(){for(const [node,base] of objects){node.position.copy(base.position);node.quaternion.copy(base.quaternion);node.scale.copy(base.scale);node.name=base.name;node.visible=base.visible;node.matrixAutoUpdate=base.matrixAutoUpdate;node.updateMatrix();node.matrixWorldNeedsUpdate=true;if(node.userData.road_object&&base.roadName!==undefined)node.userData.road_object.name=base.roadName;}
  for(const [m,base] of materials){for(const key of keys){if(base[key]?.isColor||base[key]?.isVector2)m[key]?.copy(base[key]);else if(base[key]!==undefined)m[key]=base[key];}for(const key of maps)if(m[key]!==base[key]){m[key]=base[key];m.needsUpdate=true;}}
 }
 function baseMaterial(m){if(!materials.has(m)){const base={};for(const key of [...keys,...maps])base[key]=m[key]?.isColor||m[key]?.isVector2?m[key].clone():m[key];materials.set(m,base);}return materials.get(m);}
 function rememberObject(node){if(typeof node==='string')node=viewer.scene.getObjectByProperty('uuid',node);if(node&&!objects.has(node))objects.set(node,{position:node.position.clone(),quaternion:node.quaternion.clone(),scale:node.scale.clone(),name:node.name,visible:node.visible,matrixAutoUpdate:node.matrixAutoUpdate,roadName:node.userData.road_object?.name});}
 async function apply(edits={}){const sequence=++generation;const allMaterials=new Map();viewer.scene.traverse(n=>{for(const m of [].concat(n.material||[]))allMaterials.set(m.uuid,m);});
  const prepared=new Map();for(const [id,patch] of Object.entries(edits.materials||{})){const m=allMaterials.get(id);if(!m)continue;const base=baseMaterial(m);
   for(const [key,record] of Object.entries(patch.maps||{})){if(!maps.includes(key)||record===null)continue;let texture=owned.get(record.uuid);
    if(!texture){if(record.url){const loaded=await new viewer.THREE.TextureLoader().loadAsync(record.url);if(base[key]&&!base[key].isCompressedTexture&&!base[key].userData?.rtaKTX2){texture=base[key].clone();texture.image=loaded.image;loaded.dispose();}else{texture=loaded;if(base[key]){for(const prop of ['offset','repeat','center'])texture[prop].copy(base[key][prop]);for(const prop of ['rotation','channel','wrapS','wrapT'])texture[prop]=base[key][prop];}}}else texture=base[key]?.clone();if(!texture)throw new Error('The source map is missing.');texture.uuid=record.uuid;texture.needsUpdate=true;owned.set(record.uuid,texture);}
    prepared.set(id+':'+key,texture);
   }
  }
  if(sequence!==generation)return;restore();
  for(const [id,patch] of Object.entries(edits.objects||{})){const n=viewer.scene.getObjectByProperty('uuid',id);if(!n)continue;
   rememberObject(n);
   if(patch.position)n.position.fromArray(patch.position);if(patch.rotation)n.rotation.set(...patch.rotation,'XYZ');if(patch.scale)n.scale.fromArray(patch.scale);if(patch.name!==undefined){n.name=patch.name;if(n.userData.road_object)n.userData.road_object.name=patch.name;}if(patch.visible!==undefined)n.visible=patch.visible;
   n.matrixAutoUpdate=true;n.updateMatrix();n.updateMatrixWorld(true);
  }
  for(const [id,patch] of Object.entries(edits.materials||{})){const m=allMaterials.get(id);if(!m)continue;baseMaterial(m);
   for(const [key,value] of Object.entries(patch.values||{})){if(!keys.includes(key))continue;if(m[key]?.isColor)m[key].setHex(value);else if(m[key]?.isVector2)m[key].fromArray(value);else m[key]=value;}
   for(const [key,record] of Object.entries(patch.maps||{})){if(!maps.includes(key))continue;const texture=record===null?null:prepared.get(id+':'+key);if(texture){for(const prop of ['repeat','offset'])if(record[prop])texture[prop].fromArray(record[prop]);for(const prop of ['rotation','colorSpace','flipY','wrapS','wrapT'])if(record[prop]!==undefined&&texture[prop]!==record[prop]){texture[prop]=record[prop];if(prop!=='rotation')texture.needsUpdate=true;}}if(m[key]!==texture){m[key]=texture;m.needsUpdate=true;}}
   if(['transparent','side','alphaTest'].some(key=>key in (patch.values||{})))m.needsUpdate=true;
  }
  const used=new Set();for(const m of allMaterials.values())for(const key of maps)if(m[key])used.add(m[key]);for(const base of materials.values())for(const key of maps)if(base[key])used.add(base[key]);for(const [id,texture] of owned)if(!used.has(texture)){texture.dispose();owned.delete(id);}
  viewer.scene.updateMatrixWorld(true);viewer.invalidate?.();
 }
 async function commit(edits){await apply(edits);objects.clear();materials.clear();}
 return {apply,commit,rememberObject,reset:()=>apply({}),dispose(){generation++;restore();for(const texture of owned.values())texture.dispose();owned.clear();objects.clear();materials.clear();}};
}
