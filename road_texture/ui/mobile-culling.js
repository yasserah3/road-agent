// Mobile-only coarse visibility culling for exported city/building scenes.
// Camera movement never triggers a full visibility sweep: work is deferred until the view
// settles, then applied in small batches so orbiting cannot hitch the render loop.
export function createMobileSceneCuller(THREE, selection, options = {}) {
  let maxDistance = Math.max(100, Number(options.maxDistance) || 1400);
  const cellSize = Math.max(24, Number(options.cellSize) || 96);
  const updateInterval = Math.max(16, Number(options.updateInterval) || 50);
  const padding = Math.max(0, Number(options.padding) || 24);
  const nearKeep = Math.max(0, Number(options.nearKeep) || 55);
  const transitionDistance = Math.max(0, Number(options.transitionDistance ?? 3));
  const settleDelay = Math.max(0, Number(options.settleDelay ?? 180));
  const batchSize = Math.max(1, Math.floor(Number(options.batchSize) || 96));
  const cells = new Map(), entries = new Set();
  const bounds = new THREE.Box3(), frustum = new THREE.Frustum();
  const cameraPosition = new THREE.Vector3(), viewProjection = new THREE.Matrix4();
  const lastCamera = new THREE.Matrix4(), lastProjection = new THREE.Matrix4();
  let lastUpdate = -Infinity, motionAt = -Infinity, disposed = false, hasCamera = false;
  let dirty = true, pendingGroups = null, pendingIndex = 0;
  for (const info of selection.list()) {
    const roots = selection.roots(info.id) || [];
    if (!roots.length) continue;
    const rootSet = new Set(roots);
    const topRoots = roots.filter(root => { for (let p = root.parent; p; p = p.parent) if (rootSet.has(p)) return false; return true; });
    bounds.makeEmpty(); for (const root of topRoots) bounds.union(new THREE.Box3().setFromObject(root));
    if (bounds.isEmpty()) continue;
    const center = bounds.getCenter(new THREE.Vector3()), key = Math.floor(center.x / cellSize) + ':' + Math.floor(center.z / cellSize);
    let cell = cells.get(key); if (!cell) cells.set(key, cell = {entries: [], bounds: new THREE.Box3()});
    cell.entries.push({id: info.id}); cell.bounds.union(bounds); entries.add(info.id);
  }
  // System-generated road GLBs are separate groups and can be culled as whole chunks too.
  const roadRoots = [];
  if (options.scene) options.scene.traverse(node => {
    if (!node.userData?.rta_system_road) return;
    for (let parent = node.parent; parent; parent = parent.parent) if (parent.userData?.rta_system_road) return;
    roadRoots.push(node);
  });
  for (const root of roadRoots) {
    bounds.setFromObject(root); if (bounds.isEmpty()) continue;
    const center = bounds.getCenter(new THREE.Vector3()), key = Math.floor(center.x / cellSize) + ':' + Math.floor(center.z / cellSize);
    let cell = cells.get(key); if (!cell) cells.set(key, cell = {entries: [], bounds: new THREE.Box3()});
    const entry = {root, originalVisible: root.visible}; cell.entries.push(entry); cell.bounds.union(bounds); entries.add(entry);
  }
  const groups = [...cells.values()].map(cell => {
    const expanded = cell.bounds.clone(); expanded.min.addScalar(-padding); expanded.max.addScalar(padding);
    return {entries: cell.entries, sphere: expanded.getBoundingSphere(new THREE.Sphere())};
  });
  function update(now = 0, camera) {
    if (disposed || !camera) return false;
    camera.updateMatrixWorld();
    const moved = !hasCamera || !lastCamera.equals(camera.matrixWorld) || !lastProjection.equals(camera.projectionMatrix);
    if (moved) {
      hasCamera = true; lastCamera.copy(camera.matrixWorld); lastProjection.copy(camera.projectionMatrix);
      motionAt = now; dirty = true; pendingGroups = null; pendingIndex = 0;
      return false;
    }
    if (now - lastUpdate < updateInterval) return false;
    lastUpdate = now;
    if (!dirty && !pendingGroups) return false;
    // Wait until orbit/pan/zoom has stopped before doing visibility work.
    if (motionAt !== -Infinity && now - motionAt < settleDelay) return false;
    if (!pendingGroups) {
      cameraPosition.setFromMatrixPosition(camera.matrixWorld);
      viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(viewProjection);
      pendingGroups = groups; pendingIndex = 0;
    }
    const end = Math.min(groups.length, pendingIndex + batchSize);
    for (; pendingIndex < end; pendingIndex++) {
      const group = groups[pendingIndex], distance = cameraPosition.distanceTo(group.sphere.center);
      // The extra 3 m is a soft edge around the view: objects just beyond the frustum
      // stay resident instead of popping out exactly at the screen boundary.
      const radius = group.sphere.radius + transitionDistance;
      const hidden = distance - group.sphere.radius > maxDistance ||
        (distance - radius > nearKeep && !frustum.intersectsSphere({...group.sphere, radius}));
      for (const entry of group.entries) {
        if (entry.id !== undefined) selection.setCulled(entry.id, hidden);
        else entry.root.visible = entry.originalVisible && !hidden;
      }
    }
    if (pendingIndex >= groups.length) { pendingGroups = null; dirty = false; }
    return true;
  }
  return {
    update,
    setMaxDistance(value) {
      const next = Math.max(100, Number(value) || maxDistance);
      if (next !== maxDistance) { maxDistance = next; dirty = true; pendingGroups = null; pendingIndex = 0; motionAt = -Infinity; }
    },
    get pending() { return dirty || !!pendingGroups; },
    get stats() { return {objects: entries.size, cells: groups.length, maxDistance, pending: dirty || !!pendingGroups}; },
    dispose() {
      if (disposed) return; disposed = true;
      for (const entry of entries) {
        if (typeof entry === 'string') selection.setCulled(entry, false);
        else entry.root.visible = entry.originalVisible;
      }
      entries.clear(); cells.clear(); groups.length = 0; pendingGroups = null;
    }
  };
}
