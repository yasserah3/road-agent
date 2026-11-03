// Road Agent's ground-aware wheel navigation, shared by standalone viewers and tests.
export function createWebNavigation(THREE, camera, controls, settings = {}) {
  const groundY = Number.isFinite(settings.groundY) ? settings.groundY : 0;
  const eyeHeight = 1.6, minimumHeight = 0.6;
  const limit = Number.isFinite(settings.maxDistance) && settings.maxDistance > 0 ? settings.maxDistance : 2500;
  controls.maxDistance = limit;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.enableZoom = false;
  const raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2();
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
    const notches = THREE.MathUtils.clamp(-dy / 100, -4, 4);
    if (!notches || !(bounds.width > 0 && bounds.height > 0)) return;
    constrain(); camera.updateMatrixWorld();
    ndc.set((x - bounds.left) / bounds.width * 2 - 1, -(y - bounds.top) / bounds.height * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const ray = raycaster.ray;
    const distance = Math.abs(ray.direction.y) > 1e-6 ? (groundY - ray.origin.y) / ray.direction.y : -1;
    const point = distance > 0 ? ray.origin.clone().addScaledVector(ray.direction, distance)
      : ray.origin.clone().addScaledVector(ray.direction, Math.max(1, camera.position.distanceTo(controls.target)));
    let scale = Math.pow(0.82, notches);
    const height = camera.position.y - groundY;
    if (scale > 1) scale = Math.min(scale, Math.max(1, limit / Math.max(camera.position.distanceTo(controls.target), 1e-6)));
    else if (height * scale < eyeHeight) {
      const lower = Math.min(1, eyeHeight / Math.max(height, 1e-6));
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
  return {zoom, constrain, translate, groundY, eyeHeight, minimumHeight, maxDistance: limit};
}
