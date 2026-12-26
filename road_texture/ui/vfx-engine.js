// Shared High-Detail Browser-Optimized VFX & Attributes Physics Simulation Engine
// Used by: Simulations & VFX Tab, 3D Viewport (view3d.js), Object Editor, and Exported Client HTML.

export const VFX_CATEGORIES = [
  { id: 'water',   label: 'Water & Fluids',       icon: '💧' },
  { id: 'fire',    label: 'Fire & Pyro',          icon: '🔥' },
  { id: 'weather', label: 'Weather & Atmosphere', icon: '🌧️' },
  { id: 'nature',  label: 'Nature & Organic',     icon: '🍃' },
  { id: 'dust',    label: 'Dust & Debris',        icon: '💨' },
  { id: 'energy',  label: 'Lighting & Energy',    icon: '⚡' },
];

export const VFX_PRESETS = [
  // ---- Water & Fluids (GPU FLIP + POP Replicator Micro-Particle Solver) ----
  {
    id: 'fountain_jets', name: 'Fountain Jets (GPU FLIP)', category: 'water', badge: 'FLIP',
    desc: '48K GPU FLIP + POP Replicator liquid tendrils, aerated whitewater spray & splash.',
    recommendedParent: 'object', sprite: 'droplet', gpuFlip: true, flipMode: 'fountain',
    defaults: {
      particleCount: 48000, speed: 7.4, gravity: 9.8, spread: 0.44, size: 1.0, sizeEnd: 1.0,
      life: 1.65, opacity: 0.88, turbulence: 0.85, windX: 0.25, windZ: 0.1,
      colorStart: '#ffffff', colorEnd: '#7ad4ff', additive: false,
      offsetY: 2.02, jetArcs: 6, spawnRadius: 0.22, renderStyle: 'realistic', drag: 0.42,
    },
  },
  {
    id: 'water_explosion', name: 'Water Explosion / Geyser (FLIP)', category: 'water', badge: 'FLIP',
    desc: '55K Houdini-style FLIP water column & explosion with curl-noise tendrils, mist & radial splash.',
    recommendedParent: 'geometry', sprite: 'droplet', gpuFlip: true, flipMode: 'geyser',
    defaults: {
      particleCount: 55000, speed: 12.2, gravity: 10.5, spread: 0.36, size: 1.0, sizeEnd: 1.0,
      life: 2.15, opacity: 0.92, turbulence: 1.35, windX: 0.35, windZ: 0.15,
      colorStart: '#ffffff', colorEnd: '#52c8ff', additive: false,
      offsetY: 0.15, jetArcs: 1, spawnRadius: 0.65, renderStyle: 'realistic', drag: 0.62,
    },
  },
  {
    id: 'waterfall', name: 'Waterfall Cascade (GPU FLIP)', category: 'water', badge: 'FLIP',
    desc: '45K GPU FLIP plunging waterfall tendrils with turbulent aerated mist & splash pool.',
    recommendedParent: 'geometry', sprite: 'droplet', gpuFlip: true, flipMode: 'waterfall',
    defaults: {
      particleCount: 45000, speed: 3.4, gravity: 11.5, spread: 0.45, size: 1.0, sizeEnd: 1.0,
      life: 1.55, opacity: 0.86, turbulence: 1.15, windX: 0.2, windZ: 0.9,
      colorStart: '#ffffff', colorEnd: '#6ec9f5', additive: false,
      offsetY: 3.6, jetArcs: 1, spawnRadius: 1.8, renderStyle: 'realistic', drag: 0.35,
    },
  },
  {
    id: 'rain_puddles', name: 'Rain Puddles & Ripples', category: 'water', badge: 'Surface',
    desc: 'Expanding concentric raindrop ripples across wet ground puddles.',
    recommendedParent: 'geometry', sprite: 'ripple',
    defaults: {
      particleCount: 220, speed: 0.05, gravity: 0.0, spread: 0.1, size: 0.18, sizeEnd: 1.35,
      life: 1.15, opacity: 0.65, turbulence: 0.05, windX: 0, windZ: 0,
      colorStart: '#e0f4ff', colorEnd: '#6ba8cc', additive: true,
      offsetY: 0.05, jetArcs: 1, spawnRadius: 3.0, flatOnGround: true,
    },
  },
  {
    id: 'water_splash', name: 'Water Splash & Mist', category: 'water', badge: 'Fluid',
    desc: 'Fine aerated spray mist rising from pools, fountains, or shorelines.',
    recommendedParent: 'object', sprite: 'smoke',
    defaults: {
      particleCount: 420, speed: 1.8, gravity: 1.4, spread: 1.1, size: 0.55, sizeEnd: 1.65,
      life: 1.8, opacity: 0.36, turbulence: 0.9, windX: 0.3, windZ: 0.15,
      colorStart: '#eef9ff', colorEnd: '#b4ddf2', additive: false,
      offsetY: 0.35, jetArcs: 1, spawnRadius: 0.9,
    },
  },
  {
    id: 'steam_vent', name: 'Steam / Hot Spring', category: 'water', badge: 'Vapor',
    desc: 'Buoyant curling white steam rising smoothly from vents or pools.',
    recommendedParent: 'geometry', sprite: 'smoke',
    defaults: {
      particleCount: 380, speed: 1.65, gravity: -0.9, spread: 0.5, size: 0.65, sizeEnd: 2.3,
      life: 2.8, opacity: 0.34, turbulence: 1.25, windX: 0.45, windZ: 0.2,
      colorStart: '#ffffff', colorEnd: '#c8d9e6', additive: false,
      offsetY: 0.15, jetArcs: 1, spawnRadius: 0.85,
    },
  },
  {
    id: 'bubbles', name: 'Bubble Stream', category: 'water', badge: 'Fluid',
    desc: 'Shimmering buoyant bubbles drifting upward with sinusoidal wobble.',
    recommendedParent: 'object', sprite: 'ripple',
    defaults: {
      particleCount: 300, speed: 1.4, gravity: -0.7, spread: 0.4, size: 0.14, sizeEnd: 0.24,
      life: 2.6, opacity: 0.72, turbulence: 1.35, windX: 0.1, windZ: 0.05,
      colorStart: '#e8fcff', colorEnd: '#8ae8ff', additive: true,
      offsetY: 0.2, jetArcs: 1, spawnRadius: 0.55,
    },
  },

  // ---- Fire & Pyro ----
  {
    id: 'campfire', name: 'Campfire / Hearth Fire', category: 'fire', badge: 'Pyro',
    desc: 'High-detail flickering volumetric fire tongues with golden core.',
    recommendedParent: 'object', sprite: 'glow',
    defaults: {
      particleCount: 520, speed: 2.6, gravity: -2.1, spread: 0.36, size: 0.65, sizeEnd: 0.12,
      life: 1.05, opacity: 0.9, turbulence: 1.45, windX: 0.3, windZ: 0.1,
      colorStart: '#fff2a6', colorEnd: '#e63900', additive: true,
      offsetY: 0.4, jetArcs: 1, spawnRadius: 0.45,
    },
  },
  {
    id: 'torch_flame', name: 'Torch / Brazier Flame', category: 'fire', badge: 'Pyro',
    desc: 'Focused wind-reactive architectural torch flame.',
    recommendedParent: 'object', sprite: 'glow',
    defaults: {
      particleCount: 320, speed: 2.9, gravity: -1.8, spread: 0.22, size: 0.36, sizeEnd: 0.06,
      life: 0.75, opacity: 0.92, turbulence: 1.2, windX: 0.45, windZ: 0.15,
      colorStart: '#fff7c2', colorEnd: '#ff4800', additive: true,
      offsetY: 1.65, jetArcs: 1, spawnRadius: 0.14,
    },
  },
  {
    id: 'bonfire_embers', name: 'Glowing Embers & Sparks', category: 'fire', badge: 'Pyro',
    desc: 'Swirling incandescent embers carried upward by thermal drafts.',
    recommendedParent: 'object', sprite: 'spark',
    defaults: {
      particleCount: 360, speed: 3.4, gravity: -0.9, spread: 0.85, size: 0.12, sizeEnd: 0.03,
      life: 2.2, opacity: 0.95, turbulence: 2.2, windX: 0.65, windZ: 0.25,
      colorStart: '#ffd466', colorEnd: '#ff3b00', additive: true,
      offsetY: 0.5, jetArcs: 1, spawnRadius: 0.5,
    },
  },
  {
    id: 'thick_smoke', name: 'Thick Smoke Plume', category: 'fire', badge: 'Pyro',
    desc: 'Dense billowing charcoal smoke column expanding as it rises.',
    recommendedParent: 'object', sprite: 'smoke',
    defaults: {
      particleCount: 420, speed: 2.1, gravity: -0.75, spread: 0.45, size: 0.75, sizeEnd: 2.9,
      life: 3.4, opacity: 0.52, turbulence: 1.35, windX: 0.8, windZ: 0.3,
      colorStart: '#45484f', colorEnd: '#1c1f24', additive: false,
      offsetY: 1.0, jetArcs: 1, spawnRadius: 0.45,
    },
  },
  {
    id: 'chimney_smoke', name: 'Chimney / Exhaust Smoke', category: 'fire', badge: 'Pyro',
    desc: 'Soft wind-drifted architectural chimney smoke stream.',
    recommendedParent: 'object', sprite: 'smoke',
    defaults: {
      particleCount: 300, speed: 1.5, gravity: -0.55, spread: 0.25, size: 0.5, sizeEnd: 2.2,
      life: 3.8, opacity: 0.38, turbulence: 0.9, windX: 1.35, windZ: 0.45,
      colorStart: '#cfd6de', colorEnd: '#7e8896', additive: false,
      offsetY: 2.0, jetArcs: 1, spawnRadius: 0.25,
    },
  },
  {
    id: 'fireball_burst', name: 'Explosive Fireball Burst', category: 'fire', badge: 'Pyro',
    desc: 'High-energy radial pyroclastic burst with bright shock core.',
    recommendedParent: 'geometry', sprite: 'glow',
    defaults: {
      particleCount: 680, speed: 7.5, gravity: -0.6, spread: 2.6, size: 0.95, sizeEnd: 0.2,
      life: 1.25, opacity: 0.92, turbulence: 2.1, windX: 0.2, windZ: 0.1,
      colorStart: '#fff5b8', colorEnd: '#cc2200', additive: true,
      offsetY: 0.5, jetArcs: 1, spawnRadius: 0.35, burstLoop: true,
    },
  },
  {
    id: 'welding_sparks', name: 'Welding / Impact Sparks', category: 'fire', badge: 'Pyro',
    desc: 'Fast ballistic sparks with gravity arc & floor bounce.',
    recommendedParent: 'object', sprite: 'streak',
    defaults: {
      particleCount: 450, speed: 8.5, gravity: 11.5, spread: 1.25, size: 0.18, sizeEnd: 0.05,
      life: 0.95, opacity: 0.98, turbulence: 0.55, windX: 0.2, windZ: 0.1,
      colorStart: '#ffffff', colorEnd: '#ff8c1a', additive: true,
      offsetY: 0.9, jetArcs: 1, spawnRadius: 0.15, bounceFloor: true,
    },
  },

  // ---- Weather & Atmosphere (Camera-Frustum Culled for Global Layers!) ----
  {
    id: 'heavy_rain', name: 'Heavy Rain (Frustum)', category: 'weather', badge: 'Global',
    desc: 'Slanted high-speed rain streaks rendered only inside the active camera view.',
    recommendedParent: 'global', sprite: 'streak',
    defaults: {
      particleCount: 1600, speed: 18.0, gravity: 8.0, spread: 0.08, size: 0.38, sizeEnd: 0.38,
      life: 1.1, opacity: 0.55, turbulence: 0.25, windX: 2.4, windZ: 0.8,
      colorStart: '#d6eeff', colorEnd: '#8fb8d9', additive: false,
      frustumWidth: 34, frustumHeight: 22, frustumDepth: 36, fallDown: true,
    },
  },
  {
    id: 'light_drizzle', name: 'Light Drizzle (Frustum)', category: 'weather', badge: 'Global',
    desc: 'Delicate misty rain droplets localized around the camera frustum.',
    recommendedParent: 'global', sprite: 'droplet',
    defaults: {
      particleCount: 900, speed: 10.5, gravity: 4.0, spread: 0.12, size: 0.22, sizeEnd: 0.22,
      life: 1.5, opacity: 0.42, turbulence: 0.35, windX: 1.1, windZ: 0.4,
      colorStart: '#e4f4ff', colorEnd: '#a4cbe8', additive: false,
      frustumWidth: 32, frustumHeight: 20, frustumDepth: 34, fallDown: true,
    },
  },
  {
    id: 'snowfall', name: 'Snowfall (Frustum)', category: 'weather', badge: 'Global',
    desc: 'Soft swirling snowflakes drifting gently inside the camera view.',
    recommendedParent: 'global', sprite: 'glow',
    defaults: {
      particleCount: 1200, speed: 2.1, gravity: 0.4, spread: 0.45, size: 0.24, sizeEnd: 0.2,
      life: 4.5, opacity: 0.84, turbulence: 1.55, windX: 1.2, windZ: 0.5,
      colorStart: '#ffffff', colorEnd: '#dceeff', additive: false,
      frustumWidth: 36, frustumHeight: 22, frustumDepth: 38, fallDown: true,
    },
  },
  {
    id: 'sandstorm', name: 'Desert Sandstorm (Frustum)', category: 'weather', badge: 'Global',
    desc: 'Wind-driven golden sand haze & grit optimized for Saudi/desert archviz.',
    recommendedParent: 'global', sprite: 'smoke',
    defaults: {
      particleCount: 850, speed: 9.5, gravity: 0.3, spread: 0.35, size: 1.35, sizeEnd: 2.4,
      life: 2.4, opacity: 0.32, turbulence: 1.8, windX: 9.5, windZ: 2.2,
      colorStart: '#e2be8a', colorEnd: '#b88b54', additive: false,
      frustumWidth: 40, frustumHeight: 18, frustumDepth: 42, fallDown: false,
    },
  },
  {
    id: 'ground_fog', name: 'Rolling Ground Fog', category: 'weather', badge: 'Area',
    desc: 'Low-lying volumetric mist drifting softly over plazas, parks, or water.',
    recommendedParent: 'geometry', sprite: 'smoke',
    defaults: {
      particleCount: 280, speed: 0.45, gravity: 0.0, spread: 0.4, size: 2.8, sizeEnd: 4.2,
      life: 5.0, opacity: 0.22, turbulence: 0.65, windX: 0.75, windZ: 0.25,
      colorStart: '#e8f1f8', colorEnd: '#b7c8d6', additive: false,
      offsetY: 0.6, jetArcs: 1, spawnRadius: 4.5,
    },
  },
  {
    id: 'sunbeam_dust', name: 'Sunbeam Dust Motes (Frustum)', category: 'weather', badge: 'Global',
    desc: 'Luminous floating atmospheric dust motes catching sunlight in camera view.',
    recommendedParent: 'global', sprite: 'glow',
    defaults: {
      particleCount: 550, speed: 0.28, gravity: 0.0, spread: 0.6, size: 0.12, sizeEnd: 0.14,
      life: 4.8, opacity: 0.58, turbulence: 0.85, windX: 0.25, windZ: 0.15,
      colorStart: '#fff5d6', colorEnd: '#ffd98c', additive: true,
      frustumWidth: 26, frustumHeight: 16, frustumDepth: 28, fallDown: false,
    },
  },

  // ---- Nature & Organic ----
  {
    id: 'autumn_leaves', name: 'Falling Autumn Leaves', category: 'nature', badge: 'Organic',
    desc: 'Fluttering golden & crimson leaves tumbling on wind gusts.',
    recommendedParent: 'geometry', sprite: 'leaf',
    defaults: {
      particleCount: 420, speed: 1.4, gravity: 0.75, spread: 0.7, size: 0.34, sizeEnd: 0.32,
      life: 4.2, opacity: 0.92, turbulence: 2.1, windX: 1.5, windZ: 0.6,
      colorStart: '#f29f38', colorEnd: '#b83c1c', additive: false,
      offsetY: 4.2, jetArcs: 1, spawnRadius: 3.5, fallDown: true,
    },
  },
  {
    id: 'floating_petals', name: 'Blossom Petals / Pollen', category: 'nature', badge: 'Organic',
    desc: 'Delicate pink & white petals drifting gently across gardens.',
    recommendedParent: 'geometry', sprite: 'leaf',
    defaults: {
      particleCount: 380, speed: 1.0, gravity: 0.35, spread: 0.6, size: 0.22, sizeEnd: 0.2,
      life: 4.6, opacity: 0.88, turbulence: 1.6, windX: 1.1, windZ: 0.4,
      colorStart: '#ffd6e8', colorEnd: '#fff4f8', additive: false,
      offsetY: 3.5, jetArcs: 1, spawnRadius: 3.2, fallDown: true,
    },
  },
  {
    id: 'fireflies', name: 'Fireflies Swarm', category: 'nature', badge: 'Organic',
    desc: 'Warm bioluminescent fireflies bobbing organically at dusk/night.',
    recommendedParent: 'geometry', sprite: 'glow',
    defaults: {
      particleCount: 240, speed: 0.65, gravity: 0.0, spread: 1.2, size: 0.22, sizeEnd: 0.08,
      life: 3.6, opacity: 0.95, turbulence: 2.4, windX: 0.1, windZ: 0.1,
      colorStart: '#e4ff7a', colorEnd: '#7aff38', additive: true,
      offsetY: 1.4, jetArcs: 1, spawnRadius: 3.8,
    },
  },

  // ---- Dust & Debris ----
  {
    id: 'road_dust', name: 'Windblown Road Dust', category: 'dust', badge: 'Debris',
    desc: 'Fine kicked-up street dust skimming low across asphalt & curbs.',
    recommendedParent: 'geometry', sprite: 'smoke',
    defaults: {
      particleCount: 440, speed: 2.4, gravity: 0.25, spread: 0.55, size: 0.85, sizeEnd: 2.2,
      life: 2.4, opacity: 0.32, turbulence: 1.3, windX: 2.8, windZ: 0.6,
      colorStart: '#d4c2a5', colorEnd: '#9e8d73', additive: false,
      offsetY: 0.25, jetArcs: 1, spawnRadius: 2.8,
    },
  },
  {
    id: 'construction_dust', name: 'Construction Dust Cloud', category: 'dust', badge: 'Debris',
    desc: 'Dense billowing concrete & earth dust cloud for active sites.',
    recommendedParent: 'geometry', sprite: 'smoke',
    defaults: {
      particleCount: 520, speed: 1.8, gravity: 0.15, spread: 0.9, size: 1.1, sizeEnd: 3.1,
      life: 3.1, opacity: 0.44, turbulence: 1.6, windX: 1.2, windZ: 0.4,
      colorStart: '#c7b8a3', colorEnd: '#8c7f6d', additive: false,
      offsetY: 0.5, jetArcs: 1, spawnRadius: 2.2,
    },
  },
  {
    id: 'falling_debris', name: 'Falling Gravel & Debris', category: 'dust', badge: 'Debris',
    desc: 'Ballistic stone chips & rubble with gravity acceleration & ground bounce.',
    recommendedParent: 'object', sprite: 'droplet',
    defaults: {
      particleCount: 380, speed: 4.5, gravity: 13.5, spread: 1.1, size: 0.2, sizeEnd: 0.16,
      life: 1.8, opacity: 0.95, turbulence: 0.4, windX: 0.2, windZ: 0.1,
      colorStart: '#968b7c', colorEnd: '#595248', additive: false,
      offsetY: 2.5, jetArcs: 1, spawnRadius: 0.8, bounceFloor: true,
    },
  },

  // ---- Lighting & Energy ----
  {
    id: 'magic_aura', name: 'Luminous Rising Aura', category: 'energy', badge: 'FX',
    desc: 'Spiraling cyan/gold presentation highlight particles around hero landmarks.',
    recommendedParent: 'object', sprite: 'glow',
    defaults: {
      particleCount: 340, speed: 1.9, gravity: -0.6, spread: 0.4, size: 0.26, sizeEnd: 0.06,
      life: 2.3, opacity: 0.9, turbulence: 1.8, windX: 0, windZ: 0,
      colorStart: '#5ce1ff', colorEnd: '#387dff', additive: true,
      offsetY: 0.3, jetArcs: 1, spawnRadius: 1.2, swirl: 1.8,
    },
  },
  {
    id: 'electric_arcs', name: 'Electric Spark Burst', category: 'energy', badge: 'FX',
    desc: 'High-frequency crackling plasma sparks radiating from an object.',
    recommendedParent: 'object', sprite: 'spark',
    defaults: {
      particleCount: 320, speed: 6.2, gravity: 1.5, spread: 1.8, size: 0.22, sizeEnd: 0.04,
      life: 0.55, opacity: 0.98, turbulence: 3.4, windX: 0, windZ: 0,
      colorStart: '#e0f7ff', colorEnd: '#3b82f6', additive: true,
      offsetY: 1.0, jetArcs: 1, spawnRadius: 0.4,
    },
  },
];

export const ATTR_CATEGORIES = [
  { id: 'wind',        label: 'Wind & Foliage',        icon: '🌿' },
  { id: 'destruction', label: 'Destruction & Fracture', icon: '💥' },
  { id: 'softbody',    label: 'Soft Body & Deform',    icon: '🫧' },
  { id: 'rigidbody',   label: 'Rigid Body & Colliders', icon: '🧱' },
];

export const ATTR_PRESETS = [
  // ---- Wind & Foliage ----
  {
    id: 'tree_wind_bend', name: 'Tree Wind Sway & Bend', category: 'wind', badge: 'Deform',
    desc: 'Root-anchored quadratic wind bending + secondary leaf/branch flutter.',
    mode: 'deform',
    defaults: {
      windStrength: 1.15, windFreq: 1.8, gustiness: 0.55, windDirDeg: 30,
      stiffness: 0.35, flutterAmp: 0.08, anchorRatio: 0.12,
      reactToColliders: true, colliderRadius: 1.2,
    },
  },
  {
    id: 'cloth_flag_ripple', name: 'Flag / Cloth Wind Ripple', category: 'wind', badge: 'Cloth',
    desc: 'Traveling aerodynamic cloth waves pinned along one edge.',
    mode: 'deform',
    defaults: {
      windStrength: 1.4, windFreq: 3.6, gustiness: 0.35, windDirDeg: 0,
      stiffness: 0.2, flutterAmp: 0.16, anchorRatio: 0.08,
      reactToColliders: true, colliderRadius: 1.0,
    },
  },
  {
    id: 'grass_gusts', name: 'Grass / Shrub Gusts', category: 'wind', badge: 'Deform',
    desc: 'Rolling turf & shrub wind waves across low vegetation.',
    mode: 'deform',
    defaults: {
      windStrength: 0.85, windFreq: 2.6, gustiness: 0.7, windDirDeg: 45,
      stiffness: 0.45, flutterAmp: 0.12, anchorRatio: 0.15,
      reactToColliders: true, colliderRadius: 0.9,
    },
  },
  {
    id: 'pendulum_sway', name: 'Hanging Lamp / Sign Sway', category: 'wind', badge: 'Rigid',
    desc: 'Top-pivoted damped pendulum swing driven by wind or impact.',
    mode: 'deform',
    defaults: {
      windStrength: 0.9, windFreq: 1.4, gustiness: 0.3, windDirDeg: 15,
      stiffness: 0.5, flutterAmp: 0.02, anchorRatio: 0.9,
      reactToColliders: true, colliderRadius: 1.0,
    },
  },

  // ---- Destruction & Fracture ----
  {
    id: 'wall_fracture_collapse', name: 'Wall Fracture & Collapse', category: 'destruction', badge: 'Fracture',
    desc: 'Splits wall into rigid Voronoi chunks that shatter & collapse when hit by a collider.',
    mode: 'fracture',
    defaults: {
      chunkCount: 28, impactForce: 6.5, gravity: 11.5, angularSpin: 3.2,
      floorY: 0.0, bounciness: 0.28, friction: 0.72, triggerTime: 0.4,
      reactToColliders: true, colliderRadius: 1.4,
    },
  },
  {
    id: 'glass_shatter', name: 'Glass Shatter Burst', category: 'destruction', badge: 'Fracture',
    desc: 'High-count crisp glass shards bursting outward on collider impact.',
    mode: 'fracture',
    defaults: {
      chunkCount: 44, impactForce: 9.2, gravity: 10.5, angularSpin: 6.5,
      floorY: 0.0, bounciness: 0.18, friction: 0.6, triggerTime: 0.3,
      reactToColliders: true, colliderRadius: 1.2,
    },
  },
  {
    id: 'concrete_crumble', name: 'Concrete Crumble & Debris', category: 'destruction', badge: 'Fracture',
    desc: 'Heavy structural masonry crumbling downward into tumbling rubble.',
    mode: 'fracture',
    defaults: {
      chunkCount: 22, impactForce: 3.8, gravity: 14.0, angularSpin: 1.8,
      floorY: 0.0, bounciness: 0.15, friction: 0.85, triggerTime: 0.5,
      reactToColliders: true, colliderRadius: 1.5,
    },
  },
  {
    id: 'explosive_radial_break', name: 'Explosive Radial Break', category: 'destruction', badge: 'Fracture',
    desc: 'Violent outward blast fracturing the entire mesh from its center.',
    mode: 'fracture',
    defaults: {
      chunkCount: 36, impactForce: 13.5, gravity: 9.8, angularSpin: 5.5,
      floorY: 0.0, bounciness: 0.35, friction: 0.65, triggerTime: 0.25,
      reactToColliders: true, colliderRadius: 1.6,
    },
  },

  // ---- Soft Body & Deform ----
  {
    id: 'softbody_jiggle', name: 'Soft Body Squash & Bounce', category: 'softbody', badge: 'Soft',
    desc: 'Volume-preserving elastic squash-and-stretch with damped wobble.',
    mode: 'deform',
    defaults: {
      windStrength: 0.65, windFreq: 4.2, gustiness: 0.25, windDirDeg: 0,
      stiffness: 0.4, flutterAmp: 0.18, anchorRatio: 0.1,
      reactToColliders: true, colliderRadius: 1.2,
    },
  },
  {
    id: 'wave_ripple_deform', name: 'Wave Ripple Surface Deform', category: 'softbody', badge: 'Deform',
    desc: 'Harmonic 3D sine ripple traveling across subdivided geometry.',
    mode: 'deform',
    defaults: {
      windStrength: 0.55, windFreq: 3.0, gustiness: 0.2, windDirDeg: 20,
      stiffness: 0.3, flutterAmp: 0.22, anchorRatio: 0.0,
      reactToColliders: false, colliderRadius: 1.0,
    },
  },
  {
    id: 'noise_turbulence_deform', name: 'Turbulent Noise Displace', category: 'softbody', badge: 'Deform',
    desc: 'Organic Houdini-style 3D turbulent displacement along vertex normals.',
    mode: 'deform',
    defaults: {
      windStrength: 0.45, windFreq: 2.2, gustiness: 0.85, windDirDeg: 0,
      stiffness: 0.25, flutterAmp: 0.24, anchorRatio: 0.0,
      reactToColliders: false, colliderRadius: 1.0,
    },
  },

  // ---- Rigid Body & Physics ----
  {
    id: 'rigid_drop_bounce', name: 'Gravity Drop & Bounce', category: 'rigidbody', badge: 'Rigid',
    desc: 'Rigid body drop under gravity with floor restitution & collider response.',
    mode: 'rigid',
    defaults: {
      dropHeight: 3.2, gravity: 11.0, bounciness: 0.52, damping: 0.96,
      floorY: 0.0, reactToColliders: true, colliderRadius: 1.2,
    },
  },
];

export const VFX_PRESET_MAP = Object.fromEntries(VFX_PRESETS.map(p => [p.id, p]));
export const ATTR_PRESET_MAP = Object.fromEntries(ATTR_PRESETS.map(p => [p.id, p]));

// ---------------------------------------------------------------- Procedural Soft Sprite Cache
const _spriteCache = new Map();

export function getVfxSpriteTexture(THREE, kind = 'glow') {
  if (_spriteCache.has(kind)) return _spriteCache.get(kind);
  const size = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  const cx = size / 2, cy = size / 2;

  if (kind === 'glow') {
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, cx);
    g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
    g.addColorStop(0.32, 'rgba(255,255,255,0.82)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.22)');
    g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  } else if (kind === 'smoke') {
    // Multi-lobe soft cloud puff
    const lobes = [
      [0, 0, 0.46, 0.55], [-0.18, -0.1, 0.34, 0.4], [0.2, -0.06, 0.32, 0.38],
      [-0.1, 0.18, 0.34, 0.36], [0.16, 0.16, 0.3, 0.34],
    ];
    for (const [ox, oy, rad, alpha] of lobes) {
      const gx = cx + ox * size, gy = cy + oy * size, r = rad * size;
      const g = ctx.createRadialGradient(gx, gy, 1, gx, gy, r);
      g.addColorStop(0, `rgba(255,255,255,${alpha})`);
      g.addColorStop(0.6, `rgba(255,255,255,${alpha * 0.45})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
    }
  } else if (kind === 'droplet') {
    const g = ctx.createRadialGradient(cx - 8, cy - 8, 3, cx, cy, cx * 0.85);
    g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
    g.addColorStop(0.55, 'rgba(235,248,255,0.78)');
    g.addColorStop(0.85, 'rgba(200,235,255,0.25)');
    g.addColorStop(1.0, 'rgba(200,235,255,0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, cx * 0.85, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'streak') {
    const g = ctx.createLinearGradient(cx, 6, cx, size - 6);
    g.addColorStop(0.0, 'rgba(255,255,255,0.0)');
    g.addColorStop(0.3, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.95)');
    g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - 7, 6, 14, size - 12);
  } else if (kind === 'ripple') {
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(cx, cy, cx * 0.72, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, cx * 0.44, 0, Math.PI * 2);
    ctx.stroke();
  } else if (kind === 'leaf') {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.4);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -44);
    ctx.bezierCurveTo(32, -22, 34, 22, 0, 46);
    ctx.bezierCurveTo(-34, 22, -32, -22, 0, -44);
    ctx.fill();
    ctx.restore();
  } else {
    // spark diamond
    const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, cx * 0.75);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.4, 'rgba(255,255,255,0.7)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.needsUpdate = true;
  _spriteCache.set(kind, tex);
  return tex;
}

// ---------------------------------------------------------------- Geometry Density Subdivision
// Midpoint triangle subdivision (0..3 levels) so imported or primitive meshes get dense tris
// for smooth Houdini/Blender-style wind bending, soft-body deformation, and crisp fracturing.
export function subdivideGeometry(THREE, srcGeo, level = 0) {
  const lvl = Math.max(0, Math.min(3, Math.round(Number(level) || 0)));
  let geo = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
  for (let step = 0; step < lvl; step++) {
    const pos = geo.attributes.position;
    const nrm = geo.attributes.normal;
    const uv = geo.attributes.uv;
    const triCount = Math.floor(pos.count / 3);
    // Safety cap (~160K tris max in browser)
    if (triCount * 4 > 160000) break;
    const newPos = new Float32Array(triCount * 12 * 3);
    const newNrm = nrm ? new Float32Array(triCount * 12 * 3) : null;
    const newUv = uv ? new Float32Array(triCount * 12 * 2) : null;

    let pOff = 0, nOff = 0, uOff = 0;
    const pushV3 = (arr, off, x, y, z) => { arr[off] = x; arr[off + 1] = y; arr[off + 2] = z; return off + 3; };
    const pushV2 = (arr, off, x, y) => { arr[off] = x; arr[off + 1] = y; return off + 2; };

    for (let t = 0; t < triCount; t++) {
      const i0 = t * 3, i1 = i0 + 1, i2 = i0 + 2;
      const ax = pos.getX(i0), ay = pos.getY(i0), az = pos.getZ(i0);
      const bx = pos.getX(i1), by = pos.getY(i1), bz = pos.getZ(i1);
      const cx = pos.getX(i2), cy = pos.getY(i2), cz = pos.getZ(i2);
      const abx = (ax + bx) * 0.5, aby = (ay + by) * 0.5, abz = (az + bz) * 0.5;
      const bcx = (bx + cx) * 0.5, bcy = (by + cy) * 0.5, bcz = (bz + cz) * 0.5;
      const cax = (cx + ax) * 0.5, cay = (cy + ay) * 0.5, caz = (cz + az) * 0.5;

      const pts = [
        [ax, ay, az], [abx, aby, abz], [cax, cay, caz],
        [abx, aby, abz], [bx, by, bz], [bcx, bcy, bcz],
        [cax, cay, caz], [bcx, bcy, bcz], [cx, cy, cz],
        [abx, aby, abz], [bcx, bcy, bcz], [cax, cay, caz],
      ];
      for (const p of pts) pOff = pushV3(newPos, pOff, p[0], p[1], p[2]);

      if (newNrm) {
        const nax = nrm.getX(i0), nay = nrm.getY(i0), naz = nrm.getZ(i0);
        const nbx = nrm.getX(i1), nby = nrm.getY(i1), nbz = nrm.getZ(i1);
        const ncx = nrm.getX(i2), ncy = nrm.getY(i2), ncz = nrm.getZ(i2);
        const nab = [(nax + nbx) * 0.5, (nay + nby) * 0.5, (naz + nbz) * 0.5];
        const nbc = [(nbx + ncx) * 0.5, (nby + ncy) * 0.5, (nbz + ncz) * 0.5];
        const nca = [(ncx + nax) * 0.5, (ncy + nay) * 0.5, (ncz + naz) * 0.5];
        const npts = [
          [nax, nay, naz], nab, nca,
          nab, [nbx, nby, nbz], nbc,
          nca, nbc, [ncx, ncy, ncz],
          nab, nbc, nca,
        ];
        for (const n of npts) nOff = pushV3(newNrm, nOff, n[0], n[1], n[2]);
      }
      if (newUv) {
        const uax = uv.getX(i0), uay = uv.getY(i0);
        const ubx = uv.getX(i1), uby = uv.getY(i1);
        const ucx = uv.getX(i2), ucy = uv.getY(i2);
        const uab = [(uax + ubx) * 0.5, (uay + uby) * 0.5];
        const ubc = [(ubx + ucx) * 0.5, (uby + ucy) * 0.5];
        const uca = [(ucx + uax) * 0.5, (ucy + uay) * 0.5];
        const upts = [
          [uax, uay], uab, uca,
          uab, [ubx, uby], ubc,
          uca, ubc, [ucx, ucy],
          uab, ubc, uca,
        ];
        for (const u of upts) uOff = pushV2(newUv, uOff, u[0], u[1]);
      }
    }
    const next = new THREE.BufferGeometry();
    next.setAttribute('position', new THREE.BufferAttribute(newPos, 3));
    if (newNrm) next.setAttribute('normal', new THREE.BufferAttribute(newNrm, 3));
    if (newUv) next.setAttribute('uv', new THREE.BufferAttribute(newUv, 2));
    if (!newNrm) next.computeVertexNormals();
    geo.dispose();
    geo = next;
  }
  if (!geo.attributes.normal) geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

// ---------------------------------------------------------------- Built-in Demo Architectural Primitives
export function createPrimitiveObject(THREE, kind = 'fountain') {
  const grp = new THREE.Group();
  grp.name = `vfx_prim_${kind}`;
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x9aa4ae, roughness: 0.72, metalness: 0.08 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.55, metalness: 0.45 });
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x2a8fb8, roughness: 0.14, metalness: 0.15, transparent: true, opacity: 0.85 });

  if (kind === 'fountain') {
    const travMat = new THREE.MeshStandardMaterial({ color: 0xd8cfc2, roughness: 0.62, metalness: 0.05 });
    const wetTravMat = new THREE.MeshStandardMaterial({ color: 0x8d8578, roughness: 0.22, metalness: 0.08 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xc59b48, roughness: 0.28, metalness: 0.85 });

    // Outer carved basin wall + rounded travertine coping rim
    const basinOuter = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.15, 0.58, 48, 2), travMat);
    basinOuter.position.y = 0.29;
    const basinRim = new THREE.Mesh(new THREE.TorusGeometry(2.26, 0.14, 16, 48), travMat);
    basinRim.rotation.x = Math.PI / 2;
    basinRim.position.y = 0.58;
    const innerFloor = new THREE.Mesh(new THREE.CylinderGeometry(2.12, 2.12, 0.1, 40), new THREE.MeshStandardMaterial({ color: 0x164a5e, roughness: 0.45 }));
    innerFloor.position.y = 0.12;

    // Animated caustic & concentric-ripple pool surface
    const poolMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: { value: 0 } },
      vertexShader: `
        varying vec2 vUv; varying vec3 vWPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        varying vec2 vUv; varying vec3 vWPos;
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          if (r > 1.0) discard;
          // Concentric ripples from center + 6 outer jet splash impact points
          float rip = sin(r * 26.0 - uTime * 7.5) * 0.5 + 0.5;
          float impactFoam = 0.0;
          for (int i = 0; i < 6; i++) {
            float a = float(i) * 1.04719755;
            vec2 ip = vec2(cos(a), sin(a)) * 0.62;
            float d = length(p - ip);
            rip += (sin(d * 34.0 - uTime * 9.2 + float(i)) * 0.5 + 0.5) * exp(-d * 3.8) * 0.45;
            impactFoam += smoothstep(0.24, 0.02, d) * (0.65 + 0.35 * sin(uTime * 11.0 + d * 24.0 + float(i) * 2.1));
          }
          // Animated Voronoi-like sunlit caustics
          float c1 = sin(p.x * 16.0 + uTime * 2.2 + sin(p.y * 12.0 - uTime * 1.7));
          float c2 = cos(p.y * 18.0 - uTime * 2.6 + cos(p.x * 14.0 + uTime * 1.9));
          float caustic = pow(clamp((c1 * c2) * 0.5 + 0.5, 0.0, 1.0), 3.0);

          vec3 V = normalize(cameraPosition - vWPos);
          vec3 N = normalize(vec3((rip - 0.5) * 0.16 * p.x, 1.0, (rip - 0.5) * 0.16 * p.y));
          float fres = pow(1.0 - max(dot(N, V), 0.0), 3.5);
          vec3 deepCol = vec3(0.05, 0.30, 0.42);
          vec3 shallowCol = vec3(0.14, 0.58, 0.68);
          vec3 skyCol = vec3(0.76, 0.88, 0.98);
          vec3 col = mix(deepCol, shallowCol, clamp(0.35 + (1.0 - r) * 0.35 + caustic * 0.45, 0.0, 1.0));
          col += vec3(0.45, 0.85, 0.95) * caustic * 0.32;
          col = mix(col, skyCol, fres * 0.68);
          // Sun glint
          vec3 L = normalize(vec3(0.55, 0.82, 0.55));
          vec3 H = normalize(L + V);
          col += vec3(1.0, 0.98, 0.92) * pow(max(dot(N, H), 0.0), 96.0) * 1.4;
          // Aerated white impact foam rings + center spill foam
          float centerFoam = smoothstep(0.38, 0.14, r) * (0.55 + 0.45 * sin(r * 30.0 - uTime * 8.0));
          float foam = clamp(impactFoam * 0.88 + centerFoam * 0.65, 0.0, 0.95);
          col = mix(col, vec3(0.96, 0.99, 1.0), foam);
          gl_FragColor = vec4(col, clamp(0.84 + fres * 0.14 + foam * 0.14, 0.0, 0.98));
        }
      `,
    });
    const pool = new THREE.Mesh(new THREE.CircleGeometry(2.14, 48), poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = 0.595;
    pool.userData.__rtaWaterShaderMat = poolMat;

    // Pedestal, sculpted wet bowl, upper water disc, and brass nozzle crown
    const basePlinth = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.72, 0.45, 28), wetTravMat);
    basePlinth.position.y = 0.55;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 0.95, 28, 4), wetTravMat);
    stem.position.y = 1.05;
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 0.36, 0.32, 36, 3), travMat);
    bowl.position.y = 1.52;
    const bowlRim = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.065, 14, 36), wetTravMat);
    bowlRim.rotation.x = Math.PI / 2;
    bowlRim.position.y = 1.67;
    const bowlPool = new THREE.Mesh(new THREE.CircleGeometry(1.04, 32), poolMat);
    bowlPool.rotation.x = -Math.PI / 2;
    bowlPool.position.y = 1.69;
    const nozzleBase = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.36, 20), brassMat);
    nozzleBase.position.y = 1.82;
    const nozzleCrown = new THREE.Mesh(new THREE.SphereGeometry(0.14, 18, 14), brassMat);
    nozzleCrown.position.y = 2.02;

    grp.add(basinOuter, basinRim, innerFloor, pool, basePlinth, stem, bowl, bowlRim, bowlPool, nozzleBase, nozzleCrown);
  } else if (kind === 'tree') {
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4c35, roughness: 0.88 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3b7a42, roughness: 0.72 });
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.32, 2.4, 14, 10), trunkMat);
    trunk.position.y = 1.2;
    const crown1 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.35, 2), leafMat);
    crown1.position.set(0, 2.85, 0);
    const crown2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.95, 2), leafMat);
    crown2.position.set(0.65, 2.45, 0.35);
    const crown3 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9, 2), leafMat);
    crown3.position.set(-0.6, 2.55, -0.3);
    grp.add(trunk, crown1, crown2, crown3);
  } else if (kind === 'wall') {
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xb59c84, roughness: 0.82 });
    const wall = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.8, 0.45, 10, 7, 2), wallMat);
    wall.position.y = 1.4;
    grp.add(wall);
  } else if (kind === 'flag') {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 4.2, 12, 4), darkMat);
    pole.position.set(-1.1, 2.1, 0);
    const clothMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.65, side: THREE.DoubleSide });
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.35, 16, 10), clothMat);
    cloth.position.set(0.02, 3.4, 0);
    grp.add(pole, cloth);
  } else if (kind === 'torch') {
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.28, 1.45, 16, 4), darkMat);
    stand.position.y = 0.725;
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.16, 0.32, 18, 2), darkMat);
    cup.position.y = 1.56;
    grp.add(stand, cup);
  } else {
    const box = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.0, 2.0, 6, 6, 6), stoneMat);
    box.position.y = 1.0;
    grp.add(box);
  }
  grp.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return grp;
}

// ---------------------------------------------------------------- 2D Point-in-Polygon helper (for Free-Draw)
function pointInPolygon2D(x, z, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], zi = pts[i][1];
    const xj = pts[j][0], zj = pts[j][1];
    const intersect = ((zi > z) !== (zj > z)) && (x < ((xj - xi) * (z - zi)) / ((zj - zi) || 1e-6) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

// ---------------------------------------------------------------- GPU-Friendly Particle Emitter Instance
export class VfxEmitterInstance {
  constructor(THREE, presetId, params = {}, parentSpec = {}) {
    this.THREE = THREE;
    this.preset = VFX_PRESET_MAP[presetId] || VFX_PRESETS[0];
    this.params = { ...this.preset.defaults, ...params };
    this.parentSpec = {
      type: 'object', // 'object' | 'geometry' | 'global'
      shape: 'sphere', // 'sphere' | 'rectangle' | 'freedraw'
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      radius: 2.5,
      width: 6.0,
      depth: 6.0,
      height: 1.0,
      polygon: [[-2.5, -2.0], [2.5, -2.0], [3.0, 2.2], [-2.0, 2.5]],
      ...parentSpec,
    };
    this.enabled = true;
    this.time = 0;
    this.group = new THREE.Group();
    this.group.name = `vfx_emitter_${this.preset.id}`;
    this._camDir = new THREE.Vector3();
    this._camRight = new THREE.Vector3();
    this._camUp = new THREE.Vector3();
    this._build();
  }

  _build() {
    const THREE = this.THREE;
    if (this.points) {
      this.group.remove(this.points);
      this.points.geometry.dispose();
      this.points.material.dispose();
      this.points = null;
    }
    if (this.streamGroup) {
      this.streamGroup.traverse(o => { if (o.isMesh) o.geometry?.dispose?.(); });
      this.group.remove(this.streamGroup);
      this.streamGroup = null;
    }
    if (this._waterStreamMat) {
      this._waterStreamMat.dispose();
      this._waterStreamMat = null;
    }
    this.isGpuFlip = !!this.preset.gpuFlip;
    if (this.isGpuFlip) {
      this._buildGpuFlipParticles();
      return;
    }

    const n = Math.max(20, Math.min(3500, Math.round(Number(this.params.particleCount) || 400)));
    this.count = n;
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.age = new Float32Array(n);
    this.maxAge = new Float32Array(n);
    this.col = new Float32Array(n * 3);
    this.seed = new Float32Array(n);

    this.colA = new THREE.Color(this.params.colorStart || '#ffffff');
    this.colB = new THREE.Color(this.params.colorEnd || '#88ccff');

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));

    const tex = getVfxSpriteTexture(THREE, this.preset.sprite || 'glow');
    const mat = new THREE.PointsMaterial({
      size: Math.max(0.05, Number(this.params.size) || 0.35),
      map: tex,
      vertexColors: true,
      transparent: true,
      opacity: Math.max(0.05, Math.min(1, Number(this.params.opacity) || 0.8)),
      depthWrite: false,
      blending: this.params.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.group.add(this.points);

    for (let i = 0; i < n; i++) {
      this.seed[i] = Math.random();
      this._respawn(i, null, true);
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  }

  // 100% GPU WebGL Houdini FLIP + POP Replicator Micro-Particle Fluid Solver (45K-65K particles, 1 draw call, 0% CPU)
  _buildGpuFlipParticles() {
    const THREE = this.THREE;
    const p = this.params;
    const ps = this.parentSpec;
    const mode = this.preset.flipMode || 'geyser'; // 'geyser' | 'fountain' | 'waterfall'
    const n = Math.max(8000, Math.min(65000, Math.round(Number(p.particleCount) || 48000)));
    this.count = n;

    const px = Number(ps.position?.[0]) || 0;
    const py = Number(ps.position?.[1]) || 0;
    const pz = Number(ps.position?.[2]) || 0;
    const sx = Number(ps.scale?.[0]) || 1;
    const sy = Number(ps.scale?.[1]) || 1;
    const sz = Number(ps.scale?.[2]) || 1;

    const origins = new Float32Array(n * 3);
    const vels = new Float32Array(n * 3);
    const meta = new Float32Array(n * 4);   // x=phase, y=life, z=role(0..3), w=jitterSeed
    const filInfo = new Float32Array(n * 4);// x=filOffsetX, y=filOffsetY, z=filOffsetZ, w=filId

    const spd = Math.max(1.0, Number(p.speed) || 10.0);
    const spr = Math.max(0.05, Number(p.spread) || 0.4);
    const baseLife = Math.max(0.5, Number(p.life) || 1.9);
    const offY = Number(p.offsetY) ?? (mode === 'fountain' ? 2.02 : mode === 'waterfall' ? 3.6 : 0.12);
    const arcs = Math.max(4, Math.min(12, Math.round(Number(p.jetArcs) || 6)));
    const spawnR = Math.max(0.08, Number(p.spawnRadius) || 0.45);
    const wfWidth = Math.max(1.5, Number(ps.width) || 3.8);

    // POP Replicator: build coherent primary fluid filaments, then replicate ~120-160 micro-particles per filament
    const numFilaments = 380;
    const filaments = [];
    for (let f = 0; f < numFilaments; f++) {
      const u = Math.random(), v = Math.random(), w = Math.random();
      const ang = u * Math.PI * 2;
      let ox = 0, oy = offY, oz = 0;
      let vx = 0, vy = spd, vz = 0;
      let life = baseLife * (0.72 + v * 0.56);

      if (mode === 'geyser') {
        // Houdini Water Explosion / Vertical Plume: dense vertical spires + angled secondary side spikes
        const isCore = f < numFilaments * 0.62;
        const r = spawnR * Math.pow(w, 0.7) * (isCore ? 0.65 : 1.35);
        ox = Math.cos(ang) * r;
        oz = Math.sin(ang) * r;
        oy = offY + Math.random() * 0.15;
        const heightVar = isCore ? (0.78 + Math.random() * 0.52) : (0.48 + Math.random() * 0.55);
        const radial = spd * spr * (isCore ? (0.14 + Math.random() * 0.22) : (0.38 + Math.random() * 0.58));
        vx = Math.cos(ang) * radial;
        vz = Math.sin(ang) * radial;
        vy = spd * heightVar;
      } else if (mode === 'fountain') {
        // Architectural Fountain: central geyser spire + 6 outer parabolic FLIP arcs + bowl rim cascade
        const groupPick = f % (arcs + 4);
        if (groupPick < arcs) {
          // Outer pressurized arc jet
          const jetAng = (groupPick / arcs) * Math.PI * 2 + (Math.random() - 0.5) * 0.08;
          ox = Math.cos(jetAng) * 0.09;
          oz = Math.sin(jetAng) * 0.09;
          oy = offY;
          const outSpd = spd * (0.28 + spr * 0.34) * (0.9 + Math.random() * 0.2);
          vx = Math.cos(jetAng) * outSpd;
          vz = Math.sin(jetAng) * outSpd;
          vy = spd * (0.86 + Math.random() * 0.22);
        } else if (groupPick < arcs + 2) {
          // Central tall foaming geyser plume
          const r = 0.07 * Math.sqrt(w);
          ox = Math.cos(ang) * r;
          oz = Math.sin(ang) * r;
          oy = offY + 0.02;
          vx = Math.cos(ang) * spd * 0.09 * Math.random();
          vz = Math.sin(ang) * spd * 0.09 * Math.random();
          vy = spd * (1.05 + Math.random() * 0.32);
        } else {
          // Upper bowl 360° spill-over waterfall rim
          ox = Math.cos(ang) * 1.07;
          oz = Math.sin(ang) * 1.07;
          oy = 1.66;
          vx = Math.cos(ang) * (0.42 + Math.random() * 0.25);
          vz = Math.sin(ang) * (0.42 + Math.random() * 0.25);
          vy = -0.3 - Math.random() * 0.6;
          life = baseLife * 0.65;
        }
      } else {
        // Waterfall Cascade: plunging turbulent ribbons along crest width
        ox = (u - 0.5) * wfWidth;
        oz = (v - 0.5) * 0.35;
        oy = offY;
        vx = (Math.random() - 0.5) * 0.45;
        vz = spd * (0.45 + Math.random() * 0.35);
        vy = -spd * (0.12 + Math.random() * 0.35);
      }
      filaments.push({ ox, oy, oz, vx, vy, vz, life, phase: Math.random(), id: f / numFilaments });
    }

    for (let i = 0; i < n; i++) {
      const fil = filaments[i % numFilaments];
      const i3 = i * 3, i4 = i * 4;
      const rPick = Math.random();
      // Role distribution: 0=Dense Core (36%), 1=Jagged Tendril (32%), 2=Crisp Micro-Spray (24%), 3=Wispy Mist (8%)
      const role = rPick < 0.36 ? 0.0 : rPick < 0.68 ? 1.0 : rPick < 0.92 ? 2.0 : 3.0;
      const spreadScale = role === 0 ? 0.09 : role === 1 ? 0.22 : role === 2 ? 0.44 : 0.62;

      // Gaussian-like micro-clump offset around the filament spine
      const g1 = (Math.random() + Math.random() - 1.0) * spreadScale;
      const g2 = (Math.random() + Math.random() - 1.0) * spreadScale;
      const g3 = (Math.random() + Math.random() - 1.0) * spreadScale;

      origins[i3] = fil.ox;
      origins[i3 + 1] = fil.oy;
      origins[i3 + 2] = fil.oz;

      // POP Replicator velocity inheritance with slight shear variance for outer spray
      const vJit = role === 2 ? 0.22 : role === 3 ? 0.28 : 0.08;
      vels[i3] = fil.vx * (1.0 + (Math.random() - 0.5) * vJit) + g1 * 1.4;
      vels[i3 + 1] = fil.vy * (1.0 + (Math.random() - 0.5) * vJit) + g2 * 0.8;
      vels[i3 + 2] = fil.vz * (1.0 + (Math.random() - 0.5) * vJit) + g3 * 1.4;

      // Coherent phase along the filament so particles form continuous organic liquid tendrils!
      const trailLag = (Math.random() - 0.5) * (role === 0 ? 0.07 : role === 1 ? 0.14 : 0.22);
      meta[i4] = (fil.phase + trailLag + 1.0) % 1.0;
      meta[i4 + 1] = fil.life * (0.9 + Math.random() * 0.22);
      meta[i4 + 2] = role;
      meta[i4 + 3] = Math.random();

      filInfo[i4] = g1;
      filInfo[i4 + 1] = g2;
      filInfo[i4 + 2] = g3;
      filInfo[i4 + 3] = fil.id;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(origins, 3));
    geo.setAttribute('aVel', new THREE.BufferAttribute(vels, 3));
    geo.setAttribute('aMeta', new THREE.BufferAttribute(meta, 4));
    geo.setAttribute('aFil', new THREE.BufferAttribute(filInfo, 4));

    const floorY = mode === 'fountain' ? 0.60 : 0.02;
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: {
        uTime: { value: 2.5 },
        uGravity: { value: Number(p.gravity) || 10.0 },
        uDrag: { value: Number(p.drag) || 0.52 },
        uTurb: { value: Number(p.turbulence) || 1.15 },
        uWind: { value: new THREE.Vector3(Number(p.windX) || 0.25, 0, Number(p.windZ) || 0.1) },
        uFloorY: { value: floorY },
        uSizeScale: { value: Number(p.size) || 1.0 },
        uOpacity: { value: Number(p.opacity) || 0.9 },
        uVelocityPreview: { value: p.renderStyle === 'velocity' ? 1.0 : 0.0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      vertexShader: `
        attribute vec3 aVel;
        attribute vec4 aMeta; // x=phase, y=life, z=role(0..3), w=seed
        attribute vec4 aFil;  // xyz=clumpOffset, w=filId

        uniform float uTime;
        uniform float uGravity;
        uniform float uDrag;
        uniform float uTurb;
        uniform vec3 uWind;
        uniform float uFloorY;
        uniform float uSizeScale;
        uniform float uPixelRatio;

        varying float vRole;
        varying float vAgeNorm;
        varying float vSpeedNorm;
        varying float vSeed;
        varying float vLight;
        varying float vSplash;

        // Fast divergence-free 3D Curl-Noise approximation for organic Houdini liquid tendrils
        vec3 curlField(vec3 p, float t) {
          float f1 = 0.85, f2 = 1.95;
          vec3 q = p * f1 + vec3(0.0, -t * 1.6, 0.0);
          vec3 c1 = vec3(
            sin(q.y * 1.7 + q.z * 1.3) - cos(q.z * 1.9 - q.x * 1.1),
            sin(q.z * 1.5 + q.x * 1.4) - cos(q.x * 1.6 + q.y * 1.2),
            sin(q.x * 1.8 - q.y * 1.3) - cos(q.y * 1.5 + q.z * 1.4)
          );
          vec3 q2 = p * f2 + vec3(t * 0.9, -t * 2.8, -t * 0.7);
          vec3 c2 = vec3(
            cos(q2.y * 2.1 - q2.z * 1.8),
            sin(q2.z * 1.9 + q2.x * 2.2),
            cos(q2.x * 2.0 + q2.y * 1.7)
          ) * 0.45;
          return c1 + c2;
        }

        void main() {
          float phase = aMeta.x;
          float life = max(0.35, aMeta.y);
          float role = aMeta.z;
          float seed = aMeta.w;
          float age = fract(uTime / life + phase) * life;
          float ageN = age / life;

          // Exponential aerodynamic drag + gravity (key to real billowing Houdini water plumes)
          float d = max(0.08, uDrag * (role > 2.5 ? 1.55 : role > 1.5 ? 1.25 : 0.9));
          float dragT = (1.0 - exp(-d * age)) / d;

          vec3 pos = position + aVel * dragT + uWind * (age * age * 0.35);
          pos.y -= 0.5 * uGravity * age * age;

          // Coherent filament curl-noise advection (forms jagged branching liquid spikes & tendrils!)
          float curlGrow = smoothstep(0.02, 0.45, ageN) * (0.28 + ageN * 0.85);
          float roleCurl = role < 0.5 ? 0.55 : role < 1.5 ? 1.05 : role < 2.5 ? 1.35 : 1.7;
          vec3 cVec = curlField(pos * 0.65 + vec3(aFil.w * 7.3), uTime);
          pos += cVec * (uTurb * 0.42 * curlGrow * roleCurl);
          pos += aFil.xyz * (0.35 + ageN * 1.65);

          // Instantaneous velocity for FLIP shading & splash spread
          vec3 instVel = aVel * exp(-d * age) + vec3(0.0, -uGravity * age, 0.0);

          // Floor / Basin Impact Radial Splash Ring (particles fan outward across water surface!)
          float splash = 0.0;
          if (pos.y < uFloorY) {
            float overT = clamp((uFloorY - pos.y) / max(1.0, abs(instVel.y) + 2.0), 0.0, 1.0);
            vec2 radDir = normalize(pos.xz + vec2(0.0001, 0.0002));
            float splashDist = overT * (1.8 + seed * 2.8) * (role > 1.5 ? 1.35 : 1.0);
            pos.xz += radDir * splashDist;
            pos.y = uFloorY + abs(sin(overT * 3.14159)) * (0.22 + seed * 0.45) * (1.0 - overT * 0.6);
            splash = smoothstep(0.0, 0.15, overT);
          }

          vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mvPos;

          // Perspective-scaled micro-particle sizes (crisp 1-3px spray, dense 2.5-5px core, soft mist veils)
          float basePx = role < 0.5 ? (2.6 + seed * 2.2)
                       : role < 1.5 ? (2.0 + seed * 2.0)
                       : role < 2.5 ? (1.1 + seed * 1.3)
                       : (14.0 + seed * 16.0);
          float persp = clamp(8.5 / max(1.2, -mvPos.z), 0.35, 3.2);
          gl_PointSize = clamp(basePx * persp * uSizeScale * uPixelRatio, 1.0, 44.0);

          // Approximate directional lighting across plume volume (sunlit front-top, cool shadow back)
          vec3 approxN = normalize(vec3(pos.x, max(0.2, pos.y - uFloorY) * 0.35, pos.z) + vec3(0.001));
          vec3 sunDir = normalize(vec3(0.55, 0.78, 0.52));
          vLight = clamp(dot(approxN, sunDir) * 0.5 + 0.5, 0.0, 1.0);
          vRole = role;
          vAgeNorm = ageN;
          vSpeedNorm = clamp(length(instVel) / 11.0, 0.0, 1.0);
          vSeed = seed;
          vSplash = splash;
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        uniform float uVelocityPreview;

        varying float vRole;
        varying float vAgeNorm;
        varying float vSpeedNorm;
        varying float vSeed;
        varying float vLight;
        varying float vSplash;

        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float r2 = dot(uv, uv);
          if (r2 > 0.25) discard;
          float r = sqrt(r2) * 2.0; // 0 center -> 1 edge

          // Shape sharpness per role: crisp glassy droplets vs soft airy mist puffs
          float shape = vRole < 0.5 ? smoothstep(1.0, 0.18, r)
                      : vRole < 1.5 ? smoothstep(1.0, 0.12, r)
                      : vRole < 2.5 ? smoothstep(1.0, 0.05, r)
                      : pow(1.0 - r, 2.4);

          float lifeFade = smoothstep(0.0, 0.06, vAgeNorm) * (1.0 - smoothstep(0.72, 1.0, vAgeNorm));

          // 1. Realistic Whitewater Shading (sunlit white foam + cool sky shadow + crisp spray)
          vec3 shadowCol = vec3(0.46, 0.62, 0.74);
          vec3 litWaterCol = vec3(0.86, 0.94, 0.99);
          vec3 pureFoam = vec3(0.98, 0.995, 1.0);
          vec3 realCol = mix(shadowCol, litWaterCol, clamp(vLight * 0.85 + 0.18, 0.0, 1.0));
          realCol = mix(realCol, pureFoam, clamp(vSpeedNorm * 0.55 + vSplash * 0.65 + (vRole > 1.5 ? 0.35 : 0.0), 0.0, 1.0));
          // Specular core glint on droplets
          realCol += vec3(0.18) * smoothstep(0.45, 0.0, r) * (vRole < 2.5 ? 1.0 : 0.0);

          // 2. Houdini FLIP Velocity Preview Shading (Deep Cobalt Blue -> Electric Cyan -> White Spray)
          vec3 flipDeep = vec3(0.03, 0.16, 0.88);
          vec3 flipMid  = vec3(0.06, 0.62, 0.98);
          vec3 flipFast = vec3(0.62, 0.95, 1.0);
          vec3 velCol = mix(flipDeep, flipMid, smoothstep(0.08, 0.55, vSpeedNorm + vAgeNorm * 0.25));
          velCol = mix(velCol, flipFast, smoothstep(0.5, 0.95, vSpeedNorm + (vRole > 1.5 ? 0.35 : 0.0)));

          vec3 col = mix(realCol, velCol, uVelocityPreview);

          float roleAlpha = vRole < 0.5 ? 0.58
                          : vRole < 1.5 ? 0.48
                          : vRole < 2.5 ? 0.78
                          : 0.075;
          float alpha = shape * lifeFade * roleAlpha * uOpacity;
          if (alpha < 0.008) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    this.points = new THREE.Points(geo, mat);
    this.points.position.set(px, py, pz);
    this.points.scale.set(sx, sy, sz);
    this.points.frustumCulled = false;
    this._flipMat = mat;
    this.group.add(this.points);
  }

  updateConfig(paramsPatch, parentPatch) {
    const prevCount = this.count;
    const prevAdd = !!this.params.additive;
    const prevSpeed = this.params.speed;
    const prevSpread = this.params.spread;
    if (paramsPatch) Object.assign(this.params, paramsPatch);
    if (parentPatch) Object.assign(this.parentSpec, parentPatch);

    if (this.isGpuFlip && this._flipMat) {
      const nextN = Math.max(8000, Math.min(65000, Math.round(Number(this.params.particleCount) || 48000)));
      if (nextN !== prevCount || this.params.speed !== prevSpeed || this.params.spread !== prevSpread || parentPatch) {
        this._build();
        return;
      }
      this._flipMat.uniforms.uGravity.value = Number(this.params.gravity) || 10.0;
      this._flipMat.uniforms.uDrag.value = Number(this.params.drag) || 0.52;
      this._flipMat.uniforms.uTurb.value = Number(this.params.turbulence) || 1.15;
      this._flipMat.uniforms.uWind.value.set(Number(this.params.windX) || 0.25, 0, Number(this.params.windZ) || 0.1);
      this._flipMat.uniforms.uSizeScale.value = Number(this.params.size) || 1.0;
      this._flipMat.uniforms.uOpacity.value = Number(this.params.opacity) || 0.9;
      this._flipMat.uniforms.uVelocityPreview.value = this.params.renderStyle === 'velocity' ? 1.0 : 0.0;
      return;
    }

    const nextCount = Math.max(20, Math.min(3500, Math.round(Number(this.params.particleCount) || 400)));
    if (nextCount !== prevCount || !!this.params.additive !== prevAdd) {
      this._build();
      return;
    }
    this.colA.set(this.params.colorStart || '#ffffff');
    this.colB.set(this.params.colorEnd || '#88ccff');
    if (this.points?.material) {
      this.points.material.size = Math.max(0.05, Number(this.params.size) || 0.35);
      this.points.material.opacity = Math.max(0.05, Math.min(1, Number(this.params.opacity) || 0.8));
    }
  }

  _sampleSpawnPoint(camera) {
    const ps = this.parentSpec;
    const p = this.params;
    const px = Number(ps.position?.[0]) || 0;
    const py = Number(ps.position?.[1]) || 0;
    const pz = Number(ps.position?.[2]) || 0;

    if (ps.type === 'global' && camera) {
      // Camera-Frustum-Culled Global Weather: spawn strictly inside the active camera frustum box!
      camera.getWorldDirection(this._camDir).normalize();
      this._camRight.crossVectors(this._camDir, camera.up).normalize();
      this._camUp.crossVectors(this._camRight, this._camDir).normalize();
      const fw = Number(p.frustumWidth) || 34;
      const fh = Number(p.frustumHeight) || 22;
      const fd = Number(p.frustumDepth) || 36;
      const dist = 1.5 + Math.random() * fd;
      const lateral = (Math.random() - 0.5) * fw * (0.45 + 0.55 * (dist / fd));
      const vert = p.fallDown
        ? (0.25 + Math.random() * 0.75) * fh
        : (Math.random() - 0.5) * fh;
      const x = camera.position.x + this._camDir.x * dist + this._camRight.x * lateral + this._camUp.x * vert;
      const y = Math.max(0.2, camera.position.y + this._camDir.y * dist + this._camRight.y * lateral + this._camUp.y * vert);
      const z = camera.position.z + this._camDir.z * dist + this._camRight.z * lateral + this._camUp.z * vert;
      return [x, y, z];
    }

    if (ps.type === 'geometry') {
      const sh = ps.shape || 'sphere';
      const offY = Number(p.offsetY) || 0;
      if (sh === 'sphere') {
        const rad = Math.max(0.2, Number(ps.radius) || 2.5);
        const u = Math.random(), v = Math.random();
        const th = u * Math.PI * 2;
        const ph = Math.acos(2 * v - 1);
        const r = rad * Math.cbrt(Math.random());
        const sy = p.flatOnGround ? 0.04 : r * Math.cos(ph) * 0.5 + rad * 0.35;
        return [px + r * Math.sin(ph) * Math.cos(th), py + Math.max(0.04, sy + offY), pz + r * Math.sin(ph) * Math.sin(th)];
      }
      if (sh === 'rectangle') {
        const w = Math.max(0.4, Number(ps.width) || 6.0);
        const d = Math.max(0.4, Number(ps.depth) || 6.0);
        const h = p.flatOnGround ? 0.04 : Math.max(0.05, Number(ps.height) || 0.6);
        return [px + (Math.random() - 0.5) * w, py + Math.random() * h + offY, pz + (Math.random() - 0.5) * d];
      }
      if (sh === 'freedraw' && Array.isArray(ps.polygon) && ps.polygon.length >= 3) {
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (const pt of ps.polygon) {
          if (pt[0] < minX) minX = pt[0];
          if (pt[0] > maxX) maxX = pt[0];
          if (pt[1] < minZ) minZ = pt[1];
          if (pt[1] > maxZ) maxZ = pt[1];
        }
        for (let tries = 0; tries < 24; tries++) {
          const rx = minX + Math.random() * (maxX - minX);
          const rz = minZ + Math.random() * (maxZ - minZ);
          if (pointInPolygon2D(rx, rz, ps.polygon)) {
            return [px + rx, py + (p.flatOnGround ? 0.05 : offY), pz + rz];
          }
        }
      }
    }

    // Default: Object layer spawn around object nozzle/origin
    const sr = Math.max(0.05, Number(p.spawnRadius) || 0.35) * (Number(ps.scale?.[0]) || 1);
    const ang = Math.random() * Math.PI * 2;
    const rr = sr * Math.sqrt(Math.random());
    const oy = (Number(p.offsetY) || 0) * (Number(ps.scale?.[1]) || 1);
    return [px + Math.cos(ang) * rr, py + oy, pz + Math.sin(ang) * rr];
  }

  _respawn(i, camera, stagger = false) {
    const p = this.params;
    const [x, y, z] = this._sampleSpawnPoint(camera);
    const i3 = i * 3;
    this.pos[i3] = x;
    this.pos[i3 + 1] = y;
    this.pos[i3 + 2] = z;

    const spd = Number(p.speed) || 2.0;
    const spr = Number(p.spread) || 0.4;
    const arcs = Math.max(1, Math.round(Number(p.jetArcs) || 1));

    if (p.fallDown) {
      this.vel[i3] = (Number(p.windX) || 0) + (Math.random() - 0.5) * spr;
      this.vel[i3 + 1] = -spd * (0.8 + Math.random() * 0.4);
      this.vel[i3 + 2] = (Number(p.windZ) || 0) + (Math.random() - 0.5) * spr;
    } else if (arcs > 1) {
      // Multi-arc fountain jets
      const jetIdx = i % arcs;
      const baseAng = (jetIdx / arcs) * Math.PI * 2 + (Math.random() - 0.5) * 0.14;
      const outSpd = spd * (0.28 + spr * 0.55) * (0.85 + Math.random() * 0.3);
      this.vel[i3] = Math.cos(baseAng) * outSpd;
      this.vel[i3 + 1] = spd * (0.82 + Math.random() * 0.34);
      this.vel[i3 + 2] = Math.sin(baseAng) * outSpd;
    } else if (p.burstLoop) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      const rSpd = spd * (0.4 + Math.random() * 0.8);
      this.vel[i3] = Math.sin(ph) * Math.cos(th) * rSpd;
      this.vel[i3 + 1] = Math.abs(Math.cos(ph)) * rSpd * 0.85;
      this.vel[i3 + 2] = Math.sin(ph) * Math.sin(th) * rSpd;
    } else {
      const ang = Math.random() * Math.PI * 2;
      const r = Math.random() * spr * spd;
      this.vel[i3] = Math.cos(ang) * r;
      this.vel[i3 + 1] = spd * (0.65 + Math.random() * 0.55);
      this.vel[i3 + 2] = Math.sin(ang) * r;
    }

    const life = Math.max(0.25, Number(p.life) || 1.5) * (0.7 + Math.random() * 0.6);
    this.maxAge[i] = life;
    this.age[i] = stagger ? Math.random() * life : 0;

    this.col[i3] = this.colA.r;
    this.col[i3 + 1] = this.colA.g;
    this.col[i3 + 2] = this.colA.b;
  }

  step(dt, camera) {
    if (!this.enabled || !this.points) return;
    const h = Math.min(0.05, Math.max(0.001, dt));
    this.time += h;
    if (this.isGpuFlip && this._flipMat) {
      this._flipMat.uniforms.uTime.value = 2.5 + this.time;
      return;
    }
    const p = this.params;
    const grav = Number(p.gravity) || 0;
    const turb = Number(p.turbulence) || 0;
    const wx = Number(p.windX) || 0;
    const wz = Number(p.windZ) || 0;
    const swirl = Number(p.swirl) || 0;
    const bounce = !!p.bounceFloor;
    const floorY = Number(this.parentSpec.position?.[1]) || 0;
    const cA = this.colA, cB = this.colB;

    for (let i = 0; i < this.count; i++) {
      this.age[i] += h;
      if (this.age[i] >= this.maxAge[i]) {
        this._respawn(i, camera, false);
        continue;
      }
      const i3 = i * 3;
      const tNorm = this.age[i] / this.maxAge[i];
      const ph = this.time * 2.4 + this.seed[i] * 18.0;

      this.vel[i3] += (wx * 0.6 + Math.sin(ph) * turb) * h;
      this.vel[i3 + 1] -= grav * h;
      this.vel[i3 + 2] += (wz * 0.6 + Math.cos(ph * 1.13) * turb) * h;

      if (swirl > 0) {
        const dx = this.pos[i3] - (this.parentSpec.position?.[0] || 0);
        const dz = this.pos[i3 + 2] - (this.parentSpec.position?.[2] || 0);
        this.vel[i3] += -dz * swirl * h;
        this.vel[i3 + 2] += dx * swirl * h;
      }

      this.pos[i3] += this.vel[i3] * h;
      this.pos[i3 + 1] += this.vel[i3 + 1] * h;
      this.pos[i3 + 2] += this.vel[i3 + 2] * h;

      if (bounce && this.pos[i3 + 1] < floorY + 0.04) {
        this.pos[i3 + 1] = floorY + 0.04;
        this.vel[i3 + 1] = Math.abs(this.vel[i3 + 1]) * 0.38;
        this.vel[i3] *= 0.72;
        this.vel[i3 + 2] *= 0.72;
      } else if (p.fallDown && this.pos[i3 + 1] < floorY) {
        this._respawn(i, camera, false);
        continue;
      }

      // Smooth fade-in/out tint
      const fade = Math.sin(Math.min(1, tNorm) * Math.PI);
      const mixT = Math.min(1, tNorm * 1.15);
      this.col[i3] = (cA.r + (cB.r - cA.r) * mixT) * (0.45 + 0.55 * fade);
      this.col[i3 + 1] = (cA.g + (cB.g - cA.g) * mixT) * (0.45 + 0.55 * fade);
      this.col[i3 + 2] = (cA.b + (cB.b - cA.b) * mixT) * (0.45 + 0.55 * fade);
    }

    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
    if (this._waterStreamMat) {
      this._waterStreamMat.uniforms.uTime.value = this.time;
    }
  }

  dispose() {
    if (this.points) {
      this.points.geometry.dispose();
      this.points.material.dispose();
      this.group.remove(this.points);
    }
    if (this.streamGroup) {
      this.streamGroup.traverse(o => { if (o.isMesh) o.geometry?.dispose?.(); });
      this.group.remove(this.streamGroup);
      this.streamGroup = null;
    }
    if (this._waterStreamMat) {
      this._waterStreamMat.dispose();
      this._waterStreamMat = null;
    }
  }
}

// ---------------------------------------------------------------- Attributes Physics & Bake Engine
export class AttrSimController {
  constructor(THREE, targetRoot, opts = {}) {
    this.THREE = THREE;
    this.targetRoot = targetRoot;
    this.subdivLevel = Math.max(0, Math.min(3, Math.round(Number(opts.subdivLevel) || 0)));
    this.showGreenWireframe = opts.showGreenWireframe !== false;
    this.effects = Array.isArray(opts.effects) ? opts.effects : [];
    this.bakeConfig = {
      durationSec: Number(opts.bakeConfig?.durationSec) || 5.0,
      fps: Number(opts.bakeConfig?.fps) || 30,
      playbackMode: opts.bakeConfig?.playbackMode || 'loop', // 'loop' | 'once' | 'trigger_collision'
    };
    this.bakedFrames = opts.bakedFrames || null; // Array of Float32Array vertex snapshots per mesh
    this.isBaked = !!this.bakedFrames;
    this.time = 0;
    this.triggered = false;
    this.wireOverlays = [];
    this.meshEntries = [];
    this._fractureState = null;
    this._captureOriginals();
  }

  _captureOriginals() {
    this._clearWireframes();
    this.meshEntries = [];
    if (!this.targetRoot) return;
    this.targetRoot.updateMatrixWorld(true);
    const box = new this.THREE.Box3().setFromObject(this.targetRoot);
    this.bounds = {
      minY: Number.isFinite(box.min.y) ? box.min.y : 0,
      maxY: Number.isFinite(box.max.y) ? box.max.y : 2,
      minX: Number.isFinite(box.min.x) ? box.min.x : -1,
      maxX: Number.isFinite(box.max.x) ? box.max.x : 1,
      center: box.getCenter(new this.THREE.Vector3()),
      size: box.getSize(new this.THREE.Vector3()),
    };

    const meshes = [];
    this.targetRoot.traverse(o => {
      if (o.isMesh && !o.userData.__rtaWireOverlay && o.geometry?.attributes?.position) {
        meshes.push(o);
      }
    });

    for (const mesh of meshes) {
      if (!mesh.userData.__rtaOrigGeo) {
        mesh.userData.__rtaOrigGeo = mesh.geometry.clone();
      }
      const subGeo = subdivideGeometry(this.THREE, mesh.userData.__rtaOrigGeo, this.subdivLevel);
      mesh.geometry.dispose();
      mesh.geometry = subGeo;
      const restPos = new Float32Array(subGeo.attributes.position.array);
      const restNrm = subGeo.attributes.normal ? new Float32Array(subGeo.attributes.normal.array) : null;
      this.meshEntries.push({ mesh, restPos, restNrm, triCount: Math.floor(restPos.length / 9) });

      if (this.showGreenWireframe) {
        const wMat = new this.THREE.MeshBasicMaterial({
          color: 0x22ff66,
          wireframe: true,
          transparent: true,
          opacity: 0.72,
          depthTest: true,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
        const wMesh = new this.THREE.Mesh(mesh.geometry, wMat);
        wMesh.userData.__rtaWireOverlay = true;
        wMesh.renderOrder = 5;
        mesh.add(wMesh);
        this.wireOverlays.push(wMesh);
      }
    }
    this._buildFractureClusters();
  }

  _clearWireframes() {
    for (const w of this.wireOverlays) {
      w.parent?.remove(w);
      w.material?.dispose?.();
    }
    this.wireOverlays = [];
  }

  setSubdivision(level, showWire) {
    this.subdivLevel = Math.max(0, Math.min(3, Math.round(Number(level) || 0)));
    if (showWire !== undefined) this.showGreenWireframe = !!showWire;
    this.bakedFrames = null;
    this.isBaked = false;
    this._captureOriginals();
  }

  setWireframeVisible(show) {
    this.showGreenWireframe = !!show;
    if (this.showGreenWireframe && !this.wireOverlays.length) {
      this._captureOriginals();
    } else {
      for (const w of this.wireOverlays) w.visible = this.showGreenWireframe;
    }
  }

  getTotalTriangles() {
    return this.meshEntries.reduce((sum, e) => sum + e.triCount, 0);
  }

  _buildFractureClusters() {
    const fracFx = this.effects.find(e => e.enabled !== false && ATTR_PRESET_MAP[e.presetId]?.mode === 'fracture');
    if (!fracFx) { this._fractureState = null; return; }
    const k = Math.max(6, Math.min(64, Math.round(Number(fracFx.params?.chunkCount) || 24)));
    // Generate deterministic Voronoi seed centers inside bounding box
    const centers = [];
    const b = this.bounds;
    for (let c = 0; c < k; c++) {
      const f1 = Math.sin(c * 12.9898) * 43758.5453; const rx = f1 - Math.floor(f1);
      const f2 = Math.sin(c * 78.233) * 24634.6345; const ry = f2 - Math.floor(f2);
      const f3 = Math.sin(c * 45.164) * 19283.1234; const rz = f3 - Math.floor(f3);
      centers.push([
        b.minX + rx * Math.max(0.2, b.size.x),
        b.minY + ry * Math.max(0.2, b.size.y),
        (b.center.z - b.size.z * 0.5) + rz * Math.max(0.2, b.size.z),
      ]);
    }
    const perMesh = this.meshEntries.map(entry => {
      const rp = entry.restPos;
      const triCount = entry.triCount;
      const triChunk = new Uint16Array(triCount);
      for (let t = 0; t < triCount; t++) {
        const o = t * 9;
        const cx = (rp[o] + rp[o + 3] + rp[o + 6]) / 3;
        const cy = (rp[o + 1] + rp[o + 4] + rp[o + 7]) / 3;
        const cz = (rp[o + 2] + rp[o + 5] + rp[o + 8]) / 3;
        let best = 0, bestD = Infinity;
        for (let c = 0; c < k; c++) {
          const dx = cx - centers[c][0], dy = cy - centers[c][1], dz = cz - centers[c][2];
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < bestD) { bestD = d2; best = c; }
        }
        triChunk[t] = best;
      }
      return triChunk;
    });
    this._fractureState = { centers, perMesh, k };
  }

  resetPose() {
    this.time = 0;
    this.triggered = false;
    for (const entry of this.meshEntries) {
      entry.mesh.geometry.attributes.position.array.set(entry.restPos);
      entry.mesh.geometry.attributes.position.needsUpdate = true;
      entry.mesh.geometry.computeVertexNormals();
    }
  }

  evaluateAt(tSec, colliders = []) {
    const active = this.effects.filter(e => e.enabled !== false);
    if (!active.length) return;
    if (!this._fractureState && active.some(e => ATTR_PRESET_MAP[e.presetId]?.mode === 'fracture')) {
      this._buildFractureClusters();
    }

    const b = this.bounds;
    const hSpan = Math.max(0.2, b.maxY - b.minY);
    const wSpan = Math.max(0.2, b.maxX - b.minX);

    // Check collider proximity if any effect reacts to colliders
    let hitCollider = null;
    if (colliders && colliders.length) {
      for (const col of colliders) {
        const dx = col.x - b.center.x, dy = col.y - b.center.y, dz = col.z - b.center.z;
        const dist = Math.hypot(dx, dy, dz);
        const reach = (col.radius || 1.2) + Math.max(b.size.x, b.size.y, b.size.z) * 0.55;
        if (dist <= reach) { hitCollider = col; this.triggered = true; break; }
      }
    }

    for (let mi = 0; mi < this.meshEntries.length; mi++) {
      const entry = this.meshEntries[mi];
      const rp = entry.restPos;
      const out = entry.mesh.geometry.attributes.position.array;
      out.set(rp);

      for (const fx of active) {
        const preset = ATTR_PRESET_MAP[fx.presetId];
        if (!preset) continue;
        const p = { ...preset.defaults, ...(fx.params || {}) };

        if (preset.mode === 'deform') {
          const str = Number(p.windStrength) || 1.0;
          const freq = Number(p.windFreq) || 1.8;
          const gust = Number(p.gustiness) || 0.4;
          const rad = ((Number(p.windDirDeg) || 0) * Math.PI) / 180;
          const dxDir = Math.cos(rad), dzDir = Math.sin(rad);
          const stiff = Math.max(0.05, Number(p.stiffness) || 0.35);
          const flut = Number(p.flutterAmp) || 0.08;
          const gustWave = 1.0 + gust * Math.sin(tSec * freq * 0.43) * Math.cos(tSec * freq * 0.27);
          const vCount = out.length / 3;

          for (let i = 0; i < vCount; i++) {
            const o = i * 3;
            const x = out[o], y = out[o + 1], z = out[o + 2];
            const hN = Math.max(0, Math.min(1, (y - b.minY) / hSpan));
            const wN = Math.max(0, Math.min(1, (x - b.minX) / wSpan));

            if (fx.presetId === 'cloth_flag_ripple') {
              const pin = Math.pow(wN, 1.35);
              const wave = Math.sin(wN * 7.5 - tSec * freq * 2.2 + y * 1.4) * str * 0.28 * pin * gustWave;
              const flutZ = Math.cos(wN * 14.0 - tSec * freq * 3.8) * flut * pin;
              out[o + 2] += wave + flutZ;
              out[o + 1] += Math.sin(wN * 5.0 - tSec * freq) * flut * 0.45 * pin;
            } else if (fx.presetId === 'pendulum_sway') {
              const swing = Math.sin(tSec * freq * 1.6) * str * 0.42 * (1 - hN);
              out[o] += swing * dxDir;
              out[o + 2] += swing * dzDir;
            } else if (fx.presetId === 'softbody_jiggle') {
              const sq = Math.sin(tSec * freq * 2.0) * str * 0.22 * Math.exp(-0.08 * (tSec % 3.0));
              out[o] = b.center.x + (x - b.center.x) * (1 + sq * 0.6);
              out[o + 1] = b.minY + (y - b.minY) * (1 - sq);
              out[o + 2] = b.center.z + (z - b.center.z) * (1 + sq * 0.6);
            } else if (fx.presetId === 'wave_ripple_deform') {
              const r = Math.hypot(x - b.center.x, z - b.center.z);
              out[o + 1] += Math.sin(r * 3.8 - tSec * freq * 2.2) * str * 0.22;
            } else if (fx.presetId === 'noise_turbulence_deform') {
              const n1 = Math.sin(x * 3.1 + tSec * freq) * Math.cos(y * 2.7 - tSec * freq * 0.8);
              const n2 = Math.cos(z * 3.3 + tSec * freq * 1.1);
              out[o] += n1 * flut * str;
              out[o + 1] += n2 * flut * str * 0.7;
              out[o + 2] += (n1 - n2) * flut * str * 0.6;
            } else {
              // Tree wind bend & grass gusts (quadratic root-anchored bend)
              const bend = Math.pow(Math.max(0, hN - (Number(p.anchorRatio) || 0.1)), 1.75);
              const sway = Math.sin(tSec * freq + y * 0.45) * str * (1.1 - stiff * 0.55) * 0.42 * bend * gustWave;
              const leafFlut = Math.sin(tSec * freq * 3.4 + x * 4.2 + z * 3.7) * flut * bend;
              out[o] += sway * dxDir + leafFlut;
              out[o + 2] += sway * dzDir + leafFlut * 0.7;
              out[o + 1] -= Math.abs(sway) * 0.18 * bend;
            }

            // Collider push deflection
            if (p.reactToColliders && hitCollider) {
              const cdx = out[o] - hitCollider.x;
              const cdy = out[o + 1] - hitCollider.y;
              const cdz = out[o + 2] - hitCollider.z;
              const cd = Math.hypot(cdx, cdy, cdz) || 0.001;
              const cRad = Number(p.colliderRadius) || 1.2;
              if (cd < cRad) {
                const push = (cRad - cd) * 0.85;
                out[o] += (cdx / cd) * push;
                out[o + 1] += (cdy / cd) * push * 0.4;
                out[o + 2] += (cdz / cd) * push;
              }
            }
          }
        } else if (preset.mode === 'fracture' && this._fractureState) {
          const trigT = hitCollider ? 0 : (Number(p.triggerTime) || 0.35);
          const ft = Math.max(0, tSec - trigT);
          if (ft > 0) {
            const { centers, perMesh } = this._fractureState;
            const triChunk = perMesh[mi];
            const force = Number(p.impactForce) || 6.5;
            const grav = Number(p.gravity) || 11.5;
            const spin = Number(p.angularSpin) || 3.0;
            const floorY = Number(p.floorY) || 0.0;
            const bounce = Number(p.bounciness) || 0.25;
            const impX = hitCollider ? hitCollider.x : b.center.x;
            const impY = hitCollider ? hitCollider.y : b.center.y;
            const impZ = hitCollider ? hitCollider.z : b.center.z - 0.6;

            for (let t = 0; t < entry.triCount; t++) {
              const cid = triChunk[t];
              const c = centers[cid];
              const vx0 = c[0] - impX, vy0 = (c[1] - impY) + 0.55, vz0 = (c[2] - impZ) + 0.35;
              const vlen = Math.hypot(vx0, vy0, vz0) || 1;
              const spd = (force * (0.55 + ((cid * 37) % 100) / 140)) / Math.max(0.65, vlen * 0.65);
              const dx = (vx0 / vlen) * spd * ft;
              const dz = (vz0 / vlen) * spd * ft;
              let dy = (vy0 / vlen) * spd * ft - 0.5 * grav * ft * ft;
              // Simple floor bounce clamp
              const chunkY = c[1] + dy;
              if (chunkY < floorY + 0.08) {
                const over = (floorY + 0.08) - chunkY;
                dy += over + Math.min(0.45, over * bounce * Math.exp(-ft * 1.4));
              }
              const ang = spin * ft * (0.5 + (cid % 5) * 0.2);
              const ca = Math.cos(ang), sa = Math.sin(ang);

              for (let v = 0; v < 3; v++) {
                const o = t * 9 + v * 3;
                const lx = out[o] - c[0], ly = out[o + 1] - c[1], lz = out[o + 2] - c[2];
                const rx = lx * ca - lz * sa;
                const rz = lx * sa + lz * ca;
                out[o] = c[0] + rx + dx;
                out[o + 1] = Math.max(floorY + 0.02, c[1] + ly + dy);
                out[o + 2] = c[2] + rz + dz;
              }
            }
          }
        } else if (preset.mode === 'rigid') {
          const dropH = Number(p.dropHeight) || 3.0;
          const grav = Number(p.gravity) || 11.0;
          const floorY = Number(p.floorY) || 0.0;
          const bounce = Number(p.bounciness) || 0.5;
          let yOff = dropH - 0.5 * grav * tSec * tSec;
          if (yOff < 0) {
            const tHit = Math.sqrt((2 * dropH) / Math.max(1, grav));
            const dtAfter = Math.max(0, tSec - tHit);
            const vHit = Math.sqrt(2 * grav * dropH) * bounce;
            yOff = Math.max(0, vHit * dtAfter - 0.5 * grav * dtAfter * dtAfter);
          }
          const vCount = out.length / 3;
          for (let i = 0; i < vCount; i++) {
            out[i * 3 + 1] = Math.max(floorY, out[i * 3 + 1] + yOff);
          }
        }
      }

      entry.mesh.geometry.attributes.position.needsUpdate = true;
      entry.mesh.geometry.computeVertexNormals();
    }
  }

  // Bake animation into quantized frame cache so playback requires ZERO physics recalculation
  bake(colliders = []) {
    const dur = Math.max(0.5, Math.min(20, Number(this.bakeConfig.durationSec) || 5.0));
    const fps = Math.max(10, Math.min(60, Math.round(Number(this.bakeConfig.fps) || 30)));
    const totalFrames = Math.max(2, Math.round(dur * fps));
    const frames = [];
    this.resetPose();
    for (let f = 0; f < totalFrames; f++) {
      const tSec = (f / Math.max(1, totalFrames - 1)) * dur;
      this.evaluateAt(tSec, colliders);
      frames.push(this.meshEntries.map(e => new Float32Array(e.mesh.geometry.attributes.position.array)));
    }
    this.bakedFrames = frames;
    this.isBaked = true;
    this.time = 0;
    this.applyBakedFrame(0);
    return { totalFrames, durationSec: dur, fps };
  }

  applyBakedFrame(idx) {
    if (!this.bakedFrames || !this.bakedFrames.length) return;
    const clamped = Math.max(0, Math.min(this.bakedFrames.length - 1, idx));
    const snap = this.bakedFrames[clamped];
    for (let i = 0; i < this.meshEntries.length; i++) {
      if (!snap[i]) continue;
      const arr = this.meshEntries[i].mesh.geometry.attributes.position.array;
      if (arr.length === snap[i].length) {
        arr.set(snap[i]);
        this.meshEntries[i].mesh.geometry.attributes.position.needsUpdate = true;
        this.meshEntries[i].mesh.geometry.computeVertexNormals();
      }
    }
  }

  step(dt, colliders = []) {
    const dur = Math.max(0.5, Number(this.bakeConfig.durationSec) || 5.0);
    const mode = this.bakeConfig.playbackMode || 'loop';
    if (mode === 'trigger_collision' && !this.triggered) {
      if (colliders && colliders.length) {
        const b = this.bounds;
        for (const col of colliders) {
          const dist = Math.hypot(col.x - b.center.x, col.y - b.center.y, col.z - b.center.z);
          if (dist <= (col.radius || 1.2) + Math.max(b.size.x, b.size.y, b.size.z) * 0.6) {
            this.triggered = true;
            this.time = 0;
            break;
          }
        }
      }
      if (!this.triggered) return;
    }

    this.time += Math.min(0.05, Math.max(0.001, dt));
    if (mode === 'loop') {
      this.time = this.time % dur;
    } else if (this.time > dur) {
      this.time = dur;
    }

    if (this.isBaked && this.bakedFrames?.length) {
      const fIdx = Math.floor((this.time / dur) * (this.bakedFrames.length - 1));
      this.applyBakedFrame(fIdx);
    } else {
      this.evaluateAt(this.time, colliders);
    }
  }

  // Export compact JSON-serializable state for Project Save, System Library & Client HTML
  serialize() {
    return {
      subdivLevel: this.subdivLevel,
      showGreenWireframe: false,
      effects: this.effects.map(e => ({ id: e.id, presetId: e.presetId, name: e.name, enabled: e.enabled !== false, params: { ...(e.params || {}) } })),
      bakeConfig: { ...this.bakeConfig },
      isBaked: this.isBaked,
    };
  }

  dispose() {
    this._clearWireframes();
    this.bakedFrames = null;
  }
}

// ---------------------------------------------------------------- Live Scene VFX Runtime (3D Tab & Client HTML)
export class VfxSceneRuntime {
  constructor(THREE, scene) {
    this.THREE = THREE;
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = 'rta_vfx_runtime_root';
    this.scene.add(this.root);
    this.emitters = new Map(); // id -> VfxEmitterInstance
    this.attrControllers = new Map(); // id -> AttrSimController
    this.enabled = true;
  }

  addEmitter(id, presetId, params, parentSpec) {
    this.removeEmitter(id);
    const em = new VfxEmitterInstance(this.THREE, presetId, params, parentSpec);
    this.root.add(em.group);
    this.emitters.set(id, em);
    return em;
  }

  removeEmitter(id) {
    const prev = this.emitters.get(id);
    if (prev) {
      this.root.remove(prev.group);
      prev.dispose();
      this.emitters.delete(id);
    }
  }

  attachAttributeSim(id, meshRoot, simConfig) {
    this.detachAttributeSim(id);
    const ctrl = new AttrSimController(this.THREE, meshRoot, {
      ...simConfig,
      showGreenWireframe: false,
    });
    if (simConfig?.isBaked) ctrl.bake();
    this.attrControllers.set(id, ctrl);
    return ctrl;
  }

  detachAttributeSim(id) {
    const prev = this.attrControllers.get(id);
    if (prev) {
      prev.dispose();
      this.attrControllers.delete(id);
    }
  }

  collectSceneColliders() {
    const out = [];
    const box = new this.THREE.Box3();
    const ctr = new this.THREE.Vector3();
    const sz = new this.THREE.Vector3();
    this.scene.traverse(o => {
      if (o.visible && o.userData?.rta_collider?.enabled) {
        box.setFromObject(o);
        if (!box.isEmpty()) {
          box.getCenter(ctr);
          box.getSize(sz);
          out.push({ x: ctr.x, y: ctr.y, z: ctr.z, radius: Math.max(sz.x, sz.y, sz.z) * 0.5 });
        }
      }
    });
    return out;
  }

  tick(dt, camera) {
    if (!this.enabled) return;
    for (const em of this.emitters.values()) em.step(dt, camera);
    if (this.attrControllers.size > 0) {
      const cols = this.collectSceneColliders();
      for (const ctrl of this.attrControllers.values()) ctrl.step(dt, cols);
    }
  }

  exportSerializable() {
    const emitters = [];
    for (const [id, em] of this.emitters.entries()) {
      emitters.push({
        id,
        presetId: em.preset.id,
        params: { ...em.params },
        parentSpec: { ...em.parentSpec },
        enabled: em.enabled,
      });
    }
    const attributes = [];
    for (const [id, ctrl] of this.attrControllers.entries()) {
      attributes.push({
        id,
        targetName: ctrl.targetRoot?.name || '',
        ...ctrl.serialize(),
      });
    }
    return { emitters, attributes };
  }

  clearAll() {
    for (const id of [...this.emitters.keys()]) this.removeEmitter(id);
    for (const id of [...this.attrControllers.keys()]) this.detachAttributeSim(id);
  }
}
