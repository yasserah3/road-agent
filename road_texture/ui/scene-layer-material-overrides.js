import * as THREE from './vendor/three/three.module.min.js';
// Apply saved or live per-layer material values without touching the imported source or other scene copies.
export function applySceneLayerMaterialOverrides(root,layers=[]){
  if(!root||!Array.isArray(layers))return 0;
  let changed=0;
  for(const layer of layers){
    const override=layer.material_override;
    const active=override?.enabled?['specular','roughness','metalness'].filter(key=>override[key]?.enabled):[];
    const copies=[];root.traverse(node=>{if(node.userData?.road_object?.copy_id===layer.id)copies.push(node);});
    if(!copies.length)continue;

    if(!active.length){
      for(const copy of copies)copy.traverse(node=>{
        if(!node.isMesh||!node.userData?._layerBaseMaterial)return;
        const base=node.userData._layerBaseMaterial,prev=node.material;
        if(prev!==base){
          const baseSet=new Set([].concat(base));
          for(const m of [].concat(prev||[]))if(m&&!baseSet.has(m))m.dispose?.();
          node.material=base;
          changed++;
        }
        delete node.userData._layerBaseMaterial;
      });
      continue;
    }

    if(!layer.visible)continue;
    const materialCopies=new Map();
    for(const copy of copies)copy.traverse(node=>{
      if(!node.isMesh||!node.material)return;
      if(!node.userData._layerBaseMaterial)node.userData._layerBaseMaterial=node.material;
      const base=node.userData._layerBaseMaterial,prev=node.material;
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
      const nextMat=Array.isArray(base)?base.map(replace):replace(base);
      if(prev!==base){
        const keepSet=new Set([].concat(base,nextMat));
        for(const m of [].concat(prev||[]))if(m&&!keepSet.has(m))m.dispose?.();
      }
      node.material=nextMat;
    });
  }
  return changed;
}

export function sceneLayerQuat(pose){
  const rx=(Number(pose?.rotation_x_deg)||0)*Math.PI/180;
  const ry=(Number(pose?.rotation_deg)||0)*Math.PI/180;
  const rz=(Number(pose?.rotation_z_deg)||0)*Math.PI/180;
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(rx,ry,rz,'YXZ'));
}

export function sceneLayerPoseMatrix(pose){
  const px=Number(pose?.position?.[0])||0,py=Number(pose?.position?.[1])||0,pz=Number(pose?.position?.[2])||0;
  const k=Number.isFinite(Number(pose?.scale))&&Number(pose.scale)>0?Number(pose.scale):1;
  const sx=pose?.mirror_x?-k:k,sz=pose?.mirror_z?-k:k;
  return new THREE.Matrix4().compose(
    new THREE.Vector3(px,py,pz),
    sceneLayerQuat(pose),
    new THREE.Vector3(sx,k,sz)
  );
}

export function rememberSceneLayerPoses(root,layers=[]){
  if(!root||!Array.isArray(layers))return;
  const byId=new Map(layers.map(l=>[l.id,l]));
  root.traverse(node=>{
    const cid=node.userData?.road_object?.copy_id;
    if(!cid||!byId.has(cid))return;
    const l=byId.get(cid);
    node.updateMatrix();
    node.userData._baseLocalMatrix=node.matrix.clone();
    node.userData._basePose={position:[...(l.position||[0,0,0])],rotation_deg:Number(l.rotation_deg)||0,rotation_x_deg:Number(l.rotation_x_deg)||0,rotation_z_deg:Number(l.rotation_z_deg)||0,scale:Number(l.scale)||1,mirror_x:!!l.mirror_x,mirror_z:!!l.mirror_z};
  });
}

export function setSceneLayersVisibleFast(root,visMap){
  const matchedIds=new Set();
  if(!root||!visMap||!visMap.size)return {found:0,matchedIds};
  let found=0;
  root.traverse(node=>{
    const cid=node.userData?.road_object?.copy_id;
    if(cid&&visMap.has(cid)){
      node.visible=!!visMap.get(cid);
      matchedIds.add(cid);
      found++;
    }
  });
  return {found,matchedIds};
}

export function applySceneLayerLivePatch(root,layer,fallbackBasePose=null){
  if(!root||!layer)return {found:0};
  const copies=[];
  root.traverse(node=>{if(node.userData?.road_object?.copy_id===layer.id)copies.push(node);});
  if(!copies.length)return {found:0};

  const P1=sceneLayerPoseMatrix(layer);
  const q1=sceneLayerQuat(layer);
  const k=Number.isFinite(Number(layer.scale))&&Number(layer.scale)>0?Number(layer.scale):1;

  for(const node of copies){
    if(!node.userData._baseLocalMatrix){
      node.updateMatrix();
      node.userData._baseLocalMatrix=node.matrix.clone();
    }
    if(!node.userData._basePose){
      const fp=node.userData.road_object?.floor_pose;
      if(fallbackBasePose){
        node.userData._basePose={position:[...(fallbackBasePose.position||[0,0,0])],rotation_deg:Number(fallbackBasePose.rotation_deg)||0,rotation_x_deg:Number(fallbackBasePose.rotation_x_deg)||0,rotation_z_deg:Number(fallbackBasePose.rotation_z_deg)||0,scale:Number(fallbackBasePose.scale)||1,mirror_x:!!fallbackBasePose.mirror_x,mirror_z:!!fallbackBasePose.mirror_z};
      }else if(fp?.position){
        const q=new THREE.Quaternion(fp.quaternion?.[0]||0,fp.quaternion?.[1]||0,fp.quaternion?.[2]||0,fp.quaternion?.[3]??1);
        const e=new THREE.Euler().setFromQuaternion(q,'YXZ');
        node.userData._basePose={position:[...fp.position],rotation_deg:THREE.MathUtils.radToDeg(e.y),rotation_x_deg:THREE.MathUtils.radToDeg(e.x),rotation_z_deg:THREE.MathUtils.radToDeg(e.z),scale:node.userData.road_object?.floor_scale?.[0]||1,mirror_x:false,mirror_z:false};
      }else{
        node.userData._basePose={position:[...(layer.position||[0,0,0])],rotation_deg:Number(layer.rotation_deg)||0,rotation_x_deg:Number(layer.rotation_x_deg)||0,rotation_z_deg:Number(layer.rotation_z_deg)||0,scale:k,mirror_x:!!layer.mirror_x,mirror_z:!!layer.mirror_z};
      }
    }
    const P0=sceneLayerPoseMatrix(node.userData._basePose);
    const L1=new THREE.Matrix4().multiplyMatrices(P1,P0.clone().invert()).multiply(node.userData._baseLocalMatrix);
    L1.decompose(node.position,node.quaternion,node.scale);
    node.visible=!!layer.visible;
    if(layer.name)node.name=layer.name;
    node.updateMatrix();
    node.updateMatrixWorld(true);
    const ro=node.userData.road_object;
    if(ro){
      if(layer.name)ro.name=layer.name;
      if(layer.role){ro.scene_role=layer.role;ro.kind=layer.role==='building'?'building':'object';}
      if('object_group' in layer)ro.object_group=layer.object_group||'';
      ro.floor_pose={position:[...(layer.position||[0,0,0])],quaternion:[q1.x,q1.y,q1.z,q1.w]};
      ro.floor_scale=[k,k,k];
    }
  }
  applySceneLayerMaterialOverrides(root,[layer]);
  return {found:copies.length};
}
