// Identify scene textures whose detail is spatially important to the site layout.
// These are kept at source resolution in the phone export and receive a 2K minimum
// during texture compression. The classification follows explicit scene metadata,
// never mesh/material names.
export function protectedExportImageIds(scene) {
  const protectedMaterials = new Set();
  const walk = (node, inherited = false) => {
    const own = inherited || node?.userData?.rta_system_road === true ||
      node?.userData?.road_object?.scene_role === 'layout';
    if (own) {
      for (const id of [].concat(node?.material || [])) if (typeof id === 'string') protectedMaterials.add(id);
    }
    for (const child of node?.children || []) walk(child, own);
  };
  walk(scene?.object);
  if (!protectedMaterials.size) return new Set();
  const textureIds = new Set();
  for (const material of scene?.materials || []) {
    if (!protectedMaterials.has(material.uuid)) continue;
    for (const [key, value] of Object.entries(material)) {
      if (key === 'uuid' || key === 'type' || key === 'name' || key === 'userData' || key === 'version') continue;
      if (typeof value === 'string') textureIds.add(value);
      else if (Array.isArray(value)) for (const id of value) if (typeof id === 'string') textureIds.add(id);
    }
  }
  const imageIds = new Set();
  for (const texture of scene?.textures || []) if (textureIds.has(texture.uuid) && typeof texture.image === 'string') imageIds.add(texture.image);
  return imageIds;
}

// The images of baked light maps (phone-bake.js): kept at their own size (a ground's light map can
// be larger than the texture size limit) and compressed with their own setting.
export function lightMapImageIds(scene) {
  const ids = new Set(), textures = new Map((scene?.textures || []).map(t => [t.uuid, t]));
  for (const material of scene?.materials || []) { const t = textures.get(material.lightMap); if (t && typeof t.image === 'string') ids.add(t.image); }
  return ids;
}

export function keepGeometryForPhone(geometry, objects) {
  if (geometry?.userData?.rta_phone_ready) return true;
  return (objects || []).some(object => {
    for (let node = object; node; node = node.parent) {
      if (node.userData?.rta_foliage || node.userData?.rta_system_road === true ||
          node.userData?.rta_imported_asset === true ||
          node.userData?.road_object?.scene_role === 'layout') return true;
    }
    return false;
  });
}
