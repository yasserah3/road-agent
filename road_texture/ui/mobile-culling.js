// Mobile-only coarse visibility culling for exported city/building scenes.
// This changes draw visibility; it deliberately does not fetch or unload assets.
export function createMobileSceneCuller(THREE, selection, options = {}) {
  let maxDistance = Math.max(100, Number(options.maxDistance) || 1400);
  const cellSize = Math.max(24, Number(options.cellSize) || 96);
  const updateInterval = Math.max(50, Number(options.updateInterval) || 120);
  const padding = Math.max(0, Number(options.padding) || 24);
  const nearKeep = Math.max(0, Number(options.nearKeep) || 55);
  const cells = new Map(), entries = new Set();
  const bounds = new THREE.Box3(), frustum = new THREE.Frustum();
  const cameraPosition = new THREE.Vector3(), viewProjection = new THREE.Matrix4(), lastCamera = new THREE.Matrix4(), lastProjection = new THREE.Matrix4();
  let lastUpdate = -Infinity, disposed = false, hasCamera = false, dirty = true;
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
  const groups = [...cells.values()].map(cell => { const expanded = cell.bounds.clone(); expanded.min.addScalar(-padding); expanded.max.addScalar(padding); return {entries: cell.entries, sphere: expanded.getBoundingSphere(new THREE.Sphere())}; });
  function update(now = 0, camera) {
    if (disposed || !camera) return false;
    camera.updateMatrixWorld(); if (now - lastUpdate < updateInterval) return false;
    if (hasCamera && !dirty && lastCamera.equals(camera.matrixWorld) && lastProjection.equals(camera.projectionMatrix)) return false;
    lastUpdate = now; hasCamera = true; dirty = false; lastCamera.copy(camera.matrixWorld); lastProjection.copy(camera.projectionMatrix);
    cameraPosition.setFromMatrixPosition(camera.matrixWorld); viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(viewProjection);
    for (const group of groups) {
      const distance = cameraPosition.distanceTo(group.sphere.center);
      const hidden = distance - group.sphere.radius > maxDistance || (distance - group.sphere.radius > nearKeep && !frustum.intersectsSphere(group.sphere));
      for (const entry of group.entries) { if (entry.id !== undefined) selection.setCulled(entry.id, hidden); else entry.root.visible = entry.originalVisible && !hidden; }
    }
    return true;
  }
  return {update, setMaxDistance(value) { const next = Math.max(100, Number(value) || maxDistance); if (next !== maxDistance) { maxDistance = next; dirty = true; } }, get stats() { return {objects: entries.size, cells: groups.length, maxDistance}; },
    dispose() { if (disposed) return; disposed = true; for (const entry of entries) { if (typeof entry === 'string') selection.setCulled(entry, false); else entry.root.visible = entry.originalVisible; } entries.clear(); cells.clear(); groups.length = 0; }};
}
