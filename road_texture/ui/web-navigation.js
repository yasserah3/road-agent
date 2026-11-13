// Road Agent's ground-aware wheel navigation, shared by standalone viewers and tests.
export function createWebNavigation(THREE, camera, controls, settings = {}) {
  let groundY = Number.isFinite(settings.groundY) ? settings.groundY : 0;
  const eyeHeight = 1.6, minimumHeight = 0.6;
  let limit = Number.isFinite(settings.maxDistance) && settings.maxDistance > 0 ? settings.maxDistance : 2500;
  controls.maxDistance = limit;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.enableZoom = false;
  let scrollSpeed = 1;
  const setScrollSpeed = value => {
    const number = Number(value);
    scrollSpeed = Number.isFinite(number) ? THREE.MathUtils.clamp(number, 0.25, 4) : 1;
    return scrollSpeed;
  };
  const raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let pickScene = null, orbitPivot = null;
  const rayAt = (x,y,bounds) => {
    camera.updateMatrixWorld();
    ndc.set((x-bounds.left)/bounds.width*2-1,-(y-bounds.top)/bounds.height*2+1);
    raycaster.setFromCamera(ndc,camera);return raycaster.ray;
  };
  const pickPoint = (x,y,bounds) => {
    const ray=rayAt(x,y,bounds);
    if(pickScene){
      pickScene.updateMatrixWorld(true);const meshes=[];
      pickScene.traverseVisible(o=>{if(o.isMesh && !o.userData.webSelectionOverlay)meshes.push(o);});
      const hit=raycaster.intersectObjects(meshes,false)[0];if(hit)return hit.point.clone();
    }
    const distance=Math.abs(ray.direction.y)>1e-6?(groundY-ray.origin.y)/ray.direction.y:-1;
    return distance>0 ? ray.origin.clone().addScaledVector(ray.direction,distance)
      : ray.origin.clone().addScaledVector(ray.direction,Math.max(1,camera.position.distanceTo(controls.target)));
  };
  const beginOrbit = (x,y,bounds) => {orbitPivot=pickPoint(x,y,bounds);return orbitPivot.clone();};
  const orbit = (dx,dy,height) => {
    if(!orbitPivot || !(height>0))return;
    const yaw=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),-dx*2*Math.PI/height);
    const right=new THREE.Vector3(1,0,0).applyQuaternion(camera.quaternion);
    const pitch=new THREE.Quaternion().setFromAxisAngle(right,-dy*2*Math.PI/height);
    let rotation=yaw.clone().multiply(pitch);
    const direction=camera.getWorldDirection(new THREE.Vector3()).applyQuaternion(rotation);
    const next=camera.position.clone().sub(orbitPivot).applyQuaternion(rotation).add(orbitPivot);
    if(direction.y > -Math.cos(controls.maxPolarAngle) || direction.y < -0.9999 || next.y < groundY+minimumHeight)rotation=yaw;
    camera.position.sub(orbitPivot).applyQuaternion(rotation).add(orbitPivot);
    controls.target.sub(orbitPivot).applyQuaternion(rotation).add(orbitPivot);
    camera.quaternion.premultiply(rotation);camera.updateMatrixWorld();
  };
  const constrain = () => {
    if (camera.position.y < groundY + minimumHeight) {
      const lift = groundY + minimumHeight - camera.position.y;
      camera.position.y += lift; controls.target.y += lift;
    }
  };
  const translate = delta => {
    delta = delta.clone();
    delta.y = Math.max(delta.y, groundY + minimumHeight - camera.position.y);
    camera.position.add(delta); controls.target.add(delta);
  };
  const zoom = (deltaY, deltaMode, x, y, bounds, free = false) => {
    const dy = deltaY * (deltaMode === 1 ? 33 : deltaMode === 2 ? 400 : 1);
    const notches = THREE.MathUtils.clamp(-dy / 100, -4, 4) * scrollSpeed;
    if (!notches || !(bounds.width > 0 && bounds.height > 0)) return;
    constrain();
    const point = pickPoint(x,y,bounds);
    let scale = Math.pow(0.82, notches);
    if (scale > 1) scale = Math.min(scale, Math.max(1, limit / Math.max(camera.position.distanceTo(controls.target), 1e-6)));
    else if (point.y+(camera.position.y-point.y)*scale < groundY+eyeHeight) {
      const lower = THREE.MathUtils.clamp((groundY+eyeHeight-point.y)/Math.max(camera.position.y-point.y,1e-6),0,1);
      if (lower < 1) {
        camera.position.sub(point).multiplyScalar(lower).add(point);
        controls.target.sub(point).multiplyScalar(lower).add(point);
      }
      const ahead = new THREE.Vector3(point.x - camera.position.x, 0, point.z - camera.position.z);
      if (ahead.lengthSq() < 0.01) ahead.copy(camera.getWorldDirection(new THREE.Vector3())).setY(0);
      if (ahead.lengthSq() > 1e-8) translate(ahead.setLength(Math.max(ahead.length(), 8) * (1 - scale)));
      camera.position.y = Math.max(camera.position.y, groundY + eyeHeight);
      if (!free) controls.update();
      constrain(); return;
    }
    camera.position.sub(point).multiplyScalar(scale).add(point);
    controls.target.sub(point).multiplyScalar(scale).add(point);
    if (!free) controls.update();
    constrain();
  };
  const configure=next=>{groundY=Number.isFinite(next?.groundY)?next.groundY:0;limit=Number.isFinite(next?.maxDistance)&&next.maxDistance>0?next.maxDistance:2500;controls.maxDistance=limit;orbitPivot=null;};
  return {zoom, constrain, translate, beginOrbit, orbit,configure,setPickScene:scene=>{pickScene=scene;}, setScrollSpeed, get scrollSpeed(){return scrollSpeed;},get groundY(){return groundY;}, eyeHeight, minimumHeight,get maxDistance(){return limit;}};
}
