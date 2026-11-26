// Mobile-only coarse visibility culling for exported city/building scenes.
// This changes draw visibility; it deliberately does not fetch or unload assets.
export function createMobileSceneCuller(THREE, selection, options = {}) {
  let maxDistance = Math.max(100, Number(options.maxDistance) || 1400);
  const cellSize = Math.max(24, Number(options.cellSize) || 96);
  const updateInterval = Math.max(16, Number(options.updateInterval) || 120);
  const padding = Math.max(0, Number.isFinite(+options.padding) && options.padding !== null && options.padding !== '' ? +options.padding : 24);
  const nearKeep = Math.max(0, Number.isFinite(+options.nearKeep) && options.nearKeep !== null && options.nearKeep !== '' ? +options.nearKeep : 55);
  const transitionDistance = Math.max(0, Number(options.transitionDistance ?? 3));
  const batchSize = Math.max(1, Math.floor(Number(options.batchSize) || 96));
  const lodGrace = Number.isFinite(+options.lodGrace) ? Math.max(0, +options.lodGrace) : 3;
  const lodHysteresis = Number.isFinite(+options.lodHysteresis) ? Math.max(0, +options.lodHysteresis) : 0.35;
  const cells = new Map(), entries = new Set(), lodPairs = [], lodPairsById = new Map();
  const bounds = new THREE.Box3(), frustum = new THREE.Frustum();
  const cameraPosition = new THREE.Vector3(), viewProjection = new THREE.Matrix4();
  const lastCamera = new THREE.Matrix4(), lastProjection = new THREE.Matrix4();
  let lastUpdate = -Infinity, disposed = false, hasCamera = false;
  let dirty = true, pendingGroups = null, pendingIndex = 0;
  for (const info of selection.list()) {
    const roots = selection.roots(info.id) || [];
    if (!roots.length) continue;
    const rootSet = new Set(roots);
    const topRoots = roots.filter(root => { for (let p = root.parent; p; p = p.parent) if (rootSet.has(p)) return false; return true; });
    bounds.makeEmpty(); for (const root of topRoots) bounds.union(new THREE.Box3().setFromObject(root));
    if (bounds.isEmpty()) continue;
    // A paired export root owns one full and one low-detail child. Keep the pair's
    // bounds and switch only child visibility; selection/search still sees one object.
    for (const top of topRoots) top.traverse(node => {
      const pair = node.userData?.rta_lod_pair;
      if (!pair || typeof pair !== 'object') return;
      const full = node.children?.find(child => child.uuid === pair.full);
      const low = node.children?.find(child => child.uuid === pair.low);
      if (!full || !low) return;
      const box = new THREE.Box3().setFromObject(node);
      if (box.isEmpty()) return;
      const sphere = box.getBoundingSphere(new THREE.Sphere());
      const makeSphere = radius => new THREE.Sphere(sphere.center.clone(), Math.max(0, radius));
      const pairEntry = {root: node, full, low, sphere,
        enterSphere: makeSphere(sphere.radius + lodHysteresis),
        exitSphere: makeSphere(Math.max(0, sphere.radius - lodHysteresis)),
        graceSphere: makeSphere(sphere.radius + lodGrace), state: 'full'};
      lodPairs.push(pairEntry);
      if (!lodPairsById.has(info.id)) lodPairsById.set(info.id, []);
      lodPairsById.get(info.id).push(pairEntry);
    });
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
  function updateLodPair(pair) {
    const distance = cameraPosition.distanceTo(pair.sphere.center) - pair.sphere.radius;
    if (distance > maxDistance + lodGrace) pair.state = 'hidden';
    else if (distance > maxDistance) pair.state = 'low';
    else if (frustum.intersectsSphere(pair.state === 'full' ? pair.exitSphere : pair.enterSphere)) pair.state = 'full';
    else if (frustum.intersectsSphere(pair.graceSphere)) pair.state = 'low';
    else pair.state = 'hidden';
    const active = pair.root.visible;
    pair.full.visible = active && pair.state === 'full';
    pair.low.visible = active && pair.state === 'low';
  }
  function update(now = 0, camera) {
    if (disposed || !camera) return false;
    camera.updateMatrixWorld();
    const moved = !hasCamera || !lastCamera.equals(camera.matrixWorld) || !lastProjection.equals(camera.projectionMatrix);
    if (now - lastUpdate < updateInterval) return false;
    lastUpdate = now;
    if (moved) {
      hasCamera = true;
      lastCamera.copy(camera.matrixWorld);
      lastProjection.copy(camera.projectionMatrix);
      dirty = true;
      // Do not restart an active batch on every orbit frame. That would starve
      // later cells while the camera is moving. The current frustum is refreshed
      // each update and the cursor continues through the whole scene.
      if (!pendingGroups) { pendingGroups = groups; pendingIndex = 0; }
    }
    if (!dirty && !pendingGroups) return false;
    // Always evaluate against the latest camera pose, including during orbit.
    cameraPosition.setFromMatrixPosition(camera.matrixWorld);
    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(viewProjection);
    if (!pendingGroups) { pendingGroups = groups; pendingIndex = 0; }
    const end = Math.min(groups.length, pendingIndex + batchSize);
    for (; pendingIndex < end; pendingIndex++) {
      const group = groups[pendingIndex], distance = cameraPosition.distanceTo(group.sphere.center);
      const radius = group.sphere.radius + transitionDistance;
      const hidden = distance - group.sphere.radius > maxDistance ||
        (distance - radius > nearKeep && !frustum.intersectsSphere({...group.sphere, radius}));
      for (const entry of group.entries) {
        if (entry.id !== undefined) {
          selection.setCulled(entry.id, hidden);
          for (const pair of lodPairsById.get(entry.id) || []) updateLodPair(pair);
        } else { entry.root.visible = entry.originalVisible && !hidden; entry.root.userData.rta_culled = entry.originalVisible && hidden; }   // rta_culled: hidden only for being out of view
      }
    }
    if (pendingIndex >= groups.length) { pendingGroups = null; dirty = false; }
    return true;
  }
  return {
    update,
    setMaxDistance(value) {
      const next = Math.max(100, Number(value) || maxDistance);
      if (next !== maxDistance) { maxDistance = next; dirty = true; pendingGroups = groups; pendingIndex = 0; }
    },
    get pending() { return dirty || !!pendingGroups; },
    get stats() { return {objects: entries.size, cells: groups.length, maxDistance, pending: dirty || !!pendingGroups, lodPairs: lodPairs.length, lodGrace}; },
    dispose() {
      if (disposed) return; disposed = true;
      for (const entry of entries) {
        if (typeof entry === 'string') selection.setCulled(entry, false);
        else { entry.root.visible = entry.originalVisible; entry.root.userData.rta_culled = false; }
      }
      for (const pair of lodPairs) { pair.full.visible = true; pair.low.visible = false; }
      entries.clear(); cells.clear(); groups.length = 0; pendingGroups = null; lodPairs.length = 0;
    }
  };
}
