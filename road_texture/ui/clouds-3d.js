// Lightweight animated alpha-textured depth cloud layers.
// Renders stacked translucent cloud sheets with UV animation and camera-in-cloud immersion
// without heavy volumetric raymarching.

export function createCloudLayer(THREE, scene, initial = {}) {
  const settings = {
    enabled: initial.enabled !== false,
    height: Number.isFinite(+initial.height) ? +initial.height : 1800,
    density: Number.isFinite(+initial.density) ? +initial.density : 65,
    speed: Number.isFinite(+initial.speed) ? +initial.speed : 60,
  };

  // Generate a seamless tileable soft alpha cloud texture once (256x256)
  function makeCloudTexture(seed = 1) {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, size, size);

    let s = seed * 16807 % 2147483647;
    const rnd = () => { s = (s * 48271) % 2147483647; return (s - 1) / 2147483646; };

    // Draw wrapped multi-scale soft puffs so UV tiling has zero seams
    const puffCount = 54;
    for (let i = 0; i < puffCount; i++) {
      const cx = rnd() * size;
      const cy = rnd() * size;
      const r = size * (0.09 + rnd() * 0.19);
      const a = 0.08 + rnd() * 0.14;
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          const x = cx + ox, y = cy + oy;
          if (x + r < 0 || x - r > size || y + r < 0 || y - r > size) continue;
          const g = ctx.createRadialGradient(x, y, r * 0.12, x, y, r);
          g.addColorStop(0, `rgba(255,255,255,${a.toFixed(3)})`);
          g.addColorStop(0.55, `rgba(250,252,255,${(a * 0.55).toFixed(3)})`);
          g.addColorStop(1, 'rgba(245,250,255,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const group = new THREE.Group();
  group.name = '_rtaClouds';
  group.userData.rta_runtime = true;

  // 5 depth-offset layers create true vertical parallax and an "inside the clouds" look on zoom-out
  const layerSpecs = [
    { dy: -18, repeat: 4.5, vx: 0.0085, vz: 0.0030, op: 0.52, seed: 11 },
    { dy: -9,  repeat: 5.5, vx: 0.0110, vz: 0.0045, op: 0.68, seed: 23 },
    { dy: 0,   repeat: 3.8, vx: 0.0070, vz: 0.0025, op: 0.80, seed: 37 },
    { dy: 11,  repeat: 5.0, vx: 0.0130, vz: 0.0050, op: 0.62, seed: 53 },
    { dy: 24,  repeat: 3.2, vx: 0.0060, vz: 0.0020, op: 0.45, seed: 71 },
  ];

  // Large camera-following cloud deck with a smooth grayscale radial alphaMap.
  // Three.js alphaMap samples the GREEN channel, so the canvas MUST be filled with
  // solid black first and use grayscale stops (#fff -> #000) to avoid a hard disc edge.
  const planeGeo = new THREE.PlaneGeometry(18000, 18000, 1, 1);
  planeGeo.rotateX(-Math.PI / 2);
  const radialCanvas = document.createElement('canvas');
  radialCanvas.width = radialCanvas.height = 512;
  const radialCtx = radialCanvas.getContext('2d');
  radialCtx.fillStyle = '#000000';
  radialCtx.fillRect(0, 0, 512, 512);
  const radialGradient = radialCtx.createRadialGradient(256, 256, 24, 256, 256, 252);
  radialGradient.addColorStop(0.0, '#ffffff');
  radialGradient.addColorStop(0.32, '#dcdcdc');
  radialGradient.addColorStop(0.62, '#5a5a5a');
  radialGradient.addColorStop(0.86, '#141414');
  radialGradient.addColorStop(1.0, '#000000');
  radialCtx.fillStyle = radialGradient;
  radialCtx.fillRect(0, 0, 512, 512);
  const radialAlphaTex = new THREE.CanvasTexture(radialCanvas);
  radialAlphaTex.colorSpace = THREE.NoColorSpace;
  radialAlphaTex.needsUpdate = true;

  const layers = layerSpecs.map((spec, idx) => {
    const tex = makeCloudTexture(spec.seed);
    tex.repeat.set(spec.repeat * 2.6, spec.repeat * 2.6);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      alphaMap: radialAlphaTex,
      color: new THREE.Color(0xf6f9ff),
      transparent: true,
      opacity: spec.op,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    const mesh = new THREE.Mesh(planeGeo, mat);
    mesh.position.y = spec.dy;
    mesh.renderOrder = 1 + idx * 0.1;
    mesh.frustumCulled = false;
    mesh.raycast = () => {};
    group.add(mesh);
    return { spec, tex, mat, mesh };
  });

  // Soft camera-local cloud veil that fades in gently when the camera enters the cloud layer
  const veilTex = makeCloudTexture(97);
  const veilMat = new THREE.MeshBasicMaterial({
    map: veilTex,
    color: new THREE.Color(0xf4f8ff),
    transparent: true,
    opacity: 0,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
  const veilGeo = new THREE.PlaneGeometry(18, 18);
  const veilMesh = new THREE.Mesh(veilGeo, veilMat);
  veilMesh.renderOrder = 25;
  veilMesh.frustumCulled = false;
  veilMesh.raycast = () => {};
  veilMesh.visible = false;
  group.add(veilMesh);

  scene.add(group);
  const forward = new THREE.Vector3();

  function applyVisibility() {
    group.visible = !!settings.enabled && settings.density > 0;
  }
  applyVisibility();

  const _litTint = new THREE.Color(0xf6f9ff);
  function update(dt, camera, tintColor = null, exposure = 1.0) {
    if (!group.visible) return;
    const exp = Number.isFinite(+exposure) && +exposure > 1e-4 ? +exposure : 1.0;
    const skyGain = Math.min(8.5, Math.max(0.65, 0.72 / exp));
    _litTint.copy(tintColor && tintColor.isColor ? tintColor : _litTint.setHex(0xf6f9ff));
    _litTint.multiplyScalar(skyGain);
    const step = Math.min(Math.max(dt || 0, 0), 0.1);
    const speedScale = Math.max(0, settings.speed) / 100;
    const dens = Math.max(0, Math.min(1, settings.density / 100));

    // Keep cloud sheets centered horizontally over the camera so they extend to the horizon
    if (camera) {
      group.position.set(camera.position.x, settings.height, camera.position.z);
    } else {
      group.position.y = settings.height;
    }

    const isOrtho = !!(camera?.isOrthographicCamera || camera?._ortho?.active);
    const orthoOpacityScale = isOrtho ? 0.06 : 1.0;
    // Fade clouds softly when zoomed high above the cloud deck looking down so the terrain/city stays clear
    let aboveFade = 1.0;
    if (camera && !isOrtho && camera.position.y > settings.height - 180) {
      const t = Math.max(0, Math.min(1, (camera.position.y - (settings.height - 180)) / 420));
      aboveFade = 1.0 - t * 0.90;
    }

    for (const l of layers) {
      l.tex.offset.x = (l.tex.offset.x + l.spec.vx * speedScale * step) % 1;
      l.tex.offset.y = (l.tex.offset.y + l.spec.vz * speedScale * step) % 1;
      l.mat.color.copy(_litTint);
      // Softly fade individual planes right at camera altitude to avoid harsh clipping edges
      let proximityFade = 1;
      if (camera && !isOrtho) {
        const layerY = settings.height + l.spec.dy;
        const distY = Math.abs(camera.position.y - layerY);
        if (distY < 18) proximityFade = 0.25 + 0.75 * (distY / 18);
      }
      l.mat.opacity = l.spec.op * 0.72 * dens * proximityFade * orthoOpacityScale * aboveFade;
    }

    // "Inside the clouds" misty immersion when camera zooms out into or near the cloud altitude band
    // Disabled completely in Top / Orthographic views so the map stays crisp.
    if (camera && !isOrtho) {
      const distFromBand = Math.abs(camera.position.y - settings.height);
      const bandHalf = 32;
      const immersion = Math.max(0, 1 - distFromBand / bandHalf);
      const veilAlpha = immersion * immersion * 0.05 * dens;
      veilMesh.visible = veilAlpha > 0.005;
      if (veilMesh.visible) {
        camera.getWorldDirection(forward);
        veilMesh.position.copy(camera.position).addScaledVector(forward, 4.5).sub(group.position);
        veilMesh.quaternion.copy(camera.quaternion);
        veilTex.offset.x = (veilTex.offset.x + 0.015 * speedScale * step) % 1;
        veilTex.offset.y = (veilTex.offset.y + 0.006 * speedScale * step) % 1;
        veilMat.color.copy(_litTint);
        veilMat.opacity = veilAlpha;
      }
    } else {
      veilMesh.visible = false;
    }
  }

  function setSettings(next = {}) {
    if ('enabled' in next) settings.enabled = !!next.enabled;
    if (Number.isFinite(+next.height)) settings.height = Math.max(15, Math.min(12000, +next.height));
    if (Number.isFinite(+next.density)) settings.density = Math.max(0, Math.min(100, +next.density));
    if (Number.isFinite(+next.speed)) settings.speed = Math.max(0, Math.min(400, +next.speed));
    applyVisibility();
  }

  function dispose() {
    scene.remove(group);
    planeGeo.dispose();
    radialAlphaTex.dispose();
    veilGeo.dispose();
    veilTex.dispose();
    veilMat.dispose();
    for (const l of layers) {
      l.tex.dispose();
      l.mat.dispose();
    }
  }

  return {
    group,
    update,
    setSettings,
    getSettings: () => ({ ...settings }),
    dispose,
  };
}
