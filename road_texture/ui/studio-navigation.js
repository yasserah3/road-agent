// Cursor-centred zoom translates both eye and target, so it can pass the old orbit pivot.
export function createStudioNavigation(THREE,camera,controls,{pickRoots=()=>[],groundY=()=>0}={}){
 const ray=new THREE.Raycaster(),mouse=new THREE.Vector2();controls.enableZoom=false;controls.minDistance=.02;
 function zoom(deltaY,deltaMode,x,y,bounds){if(!(bounds.width>0&&bounds.height>0)||!deltaY)return;
  camera.updateMatrixWorld();mouse.set((x-bounds.left)/bounds.width*2-1,-(y-bounds.top)/bounds.height*2+1);ray.setFromCamera(mouse,camera);
  const meshes=[];for(const root of pickRoots()){root?.updateWorldMatrix(true,true);root?.traverseVisible(n=>{if(n.isMesh&&!n.userData.webSelectionOverlay)meshes.push(n);});}
  const hit=ray.intersectObjects(meshes,false)[0],floor=groundY();let point=hit?.point.clone();
  if(!point){const distance=Math.abs(ray.ray.direction.y)>1e-7?(floor-ray.ray.origin.y)/ray.ray.direction.y:-1;point=distance>0?ray.ray.at(distance,new THREE.Vector3()):ray.ray.at(Math.max(1,camera.position.distanceTo(controls.target)),new THREE.Vector3());}
  const dy=deltaY*(deltaMode===1?33:deltaMode===2?400:1),scale=Math.pow(.82,THREE.MathUtils.clamp(-dy/100,-4,4));
  const delta=point.clone().sub(camera.position).multiplyScalar(1-scale);if(hit&&scale<1&&camera.position.distanceTo(hit.point)<.04)delta.setLength(0);
  delta.y=Math.max(delta.y,floor+.04-camera.position.y);camera.position.add(delta);controls.target.add(delta);controls.maxDistance=Math.max(6000,camera.position.distanceTo(controls.target)*2);controls.minDistance=.02;
  camera.near=Math.min(camera.near,.005);camera.updateProjectionMatrix();controls.update();return delta;
 }
 return {zoom};
}

export function numberedToolKey(event){return !event.ctrlKey&&!event.metaKey&&!event.altKey&&!event.repeat&&/^[0-9]$/.test(event.key)&&!event.target?.closest?.('input,textarea,select,[contenteditable="true"],dialog')?(event.key==='0'?9:Number(event.key)-1):-1;}
