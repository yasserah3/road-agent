// Road Agent's ground-aware wheel navigation, shared by standalone viewers and tests.
// Keep depth precision tied to the actual model, not a permanently tiny near plane.
// Camera clip: 'auto' fits near/far to the model; 'manual' uses the near and far given (metres).
// Flat layers a few centimetres apart (road, pavement, ground) only stay apart on screen when
// near is not tiny: depth precision falls with far/near.
export function createSceneDepthController(THREE,camera,{minNear=.035,minFar=26000,target=null,clip=null,closest=null}={}) {
  const bounds=new THREE.Box3(),center=new THREE.Vector3(),size=new THREE.Vector3();
  let radius=0,mode='auto',manualNear=1,manualFar=20000;
  function setClip(value={}){
    if(value.mode==='auto'||value.mode==='manual')mode=value.mode;
    if(Number.isFinite(+value.near)&&+value.near>0)manualNear=Math.min(1000,Math.max(.001,+value.near));
    if(Number.isFinite(+value.far)&&+value.far>0)manualFar=Math.min(1e7,Math.max(manualNear*2,+value.far));
    return {mode,near:manualNear,far:manualFar};
  }
  if(clip)setClip(clip);
  function setScene(root) {
    bounds.makeEmpty();
    if(root){
      root.updateWorldMatrix(true,true);
      root.traverseVisible(node=>{
        if(!node.isMesh || node.userData.webSelectionOverlay || (node.name==='ground'&&node.geometry?.type==='CircleGeometry'))return;
        for(let p=node.parent;p&&p!==root;p=p.parent)if(p.userData.webSelectionOverlay)return;
        bounds.expandByObject(node);
      });
    }
    if(!bounds.isEmpty()){bounds.getCenter(center);radius=bounds.getSize(size).length()/2;}
    return !bounds.isEmpty();
  }
  function update() {
    if(camera.isOrthographicCamera)return false;
    if(mode==='manual'){
      if(Math.abs(camera.near-manualNear)<1e-6&&Math.abs(camera.far-manualFar)<1e-6)return false;
      camera.near=manualNear;camera.far=manualFar;camera.updateProjectionMatrix();return true;
    }
    if(bounds.isEmpty())return false;
    // Bound forward depth, not just Euclidean distance: even a point at a wide
    // frustum corner must stay beyond the near plane. Leave 20% clearance.
    const tangent=Math.tan(THREE.MathUtils.degToRad(camera.fov)/2);
    const cornerCosine=1/Math.sqrt(1+tangent*tangent*(1+camera.aspect*camera.aspect));
    let near=Math.max(minNear,bounds.distanceToPoint(camera.position)*cornerCosine*.8);
    // Over the model (inside its box) that distance is 0: use the camera's height above the
    // ground instead, capped by the distance to the orbit point, so a city overview keeps its
    // precision and a close-up or interior view (orbit point near) still sees close surfaces.
    const height=camera.position.y-bounds.min.y,focus=typeof target==='function'?target():target;
    if(height>0){const reach=focus?camera.position.distanceTo(focus)*.05:height*.08;near=Math.max(near,Math.min(height*.08,reach));}
    // a close look (the 3D tab's wheel goes down to 2 cm from a selected object): near within that distance
    const close=typeof closest==='function'?closest():null;
    if(close!=null&&close<minNear*4)near=Math.min(near,Math.max(.002,close*.25));
    const far=Math.max(minFar,near*2,camera.position.distanceTo(center)+radius*1.1);
    if(Math.abs(camera.near-near)<1e-6&&Math.abs(camera.far-far)<1e-6)return false;
    camera.near=near;camera.far=far;camera.updateProjectionMatrix();return true;
  }
  return {setScene,update,setClip,get clip(){return {mode,near:manualNear,far:manualFar};},get bounds(){return bounds.clone();}};
}

// Straight verticals (as an architectural camera's lens shift): the picture is taken with the camera
// held level and the view shifted up or down instead of the camera tilted, so a building's walls stay
// upright in a low shot. Full up to 25° of tilt, faded out by 35° (looking down on a city is left
// as it is). Applied only while drawing: returns what puts the camera back, or null.
export function levelCamera(THREE, camera) {
  if (!camera?.isPerspectiveCamera) return null;
  const e = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ'), pitch = e.x, a = Math.abs(pitch);
  const k = 1 - THREE.MathUtils.smoothstep(a, THREE.MathUtils.degToRad(25), THREE.MathUtils.degToRad(35));
  if (k <= 0 || a < THREE.MathUtils.degToRad(.3)) return null;
  const q = camera.quaternion.clone(), p = camera.projectionMatrix.clone(), pi = camera.projectionMatrixInverse.clone(), shifted = pitch * k;
  e.x = pitch - shifted; camera.quaternion.setFromEuler(e); camera.updateMatrixWorld(true);
  camera.projectionMatrix.elements[9] += Math.tan(shifted) / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  return () => { camera.quaternion.copy(q); camera.updateMatrixWorld(true); camera.projectionMatrix.copy(p); camera.projectionMatrixInverse.copy(pi); };
}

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
  raycaster.firstHitOnly = true;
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
