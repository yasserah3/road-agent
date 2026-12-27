// Shared High-Detail Browser-Optimized Houdini-Grade GPU VFX & Attributes Physics Simulation Engine
// Used by: Simulations & VFX Tab, 3D Viewport (view3d.js), Object Editor, and Exported Client HTML.
//
// Solvers:
//   1. gpu_pyro            - 3D Volumetric Ray-Marched Pyro (Blackbody Fire + Beer-Lambert Smoke/Steam/Fog/Dust) + micro-embers + flickering PointLight
//   2. gpu_flip            - 32K-65K GPU Houdini FLIP + POP Replicator Micro-Particle Fluid Solver
//   3. gpu_puddles         - Analytical 28-drop Interfering Wave-Packet Wet Puddle Surface + 5K Crown Splashes
//   4. gpu_streaks         - GPU Instanced Velocity-Aligned Motion-Blurred Ribbons (Rain / Drizzle / Bouncing Sparks)
//   5. gpu_instanced_3d    - GPU Instanced Real 3D Tumbling Botanical Leaves, Petals & Flat-Shaded Stone Debris
//   6. gpu_field_particles - High-Count GPU Shader Micro-Particles + 3D Plasma Lightning Bolts + God-Rays

export const VFX_CATEGORIES = [
  { id: 'fire',    label: 'Fire & Pyro',          icon: '🔥' },
  { id: 'water',   label: 'Water & Fluids',       icon: '💧' },
  { id: 'weather', label: 'Weather & Atmosphere', icon: '🌧️' },
  { id: 'nature',  label: 'Nature & Organic',     icon: '🍃' },
  { id: 'dust',    label: 'Dust & Debris',        icon: '💨' },
  { id: 'energy',  label: 'Lighting & Energy',    icon: '⚡' },
];

export const VFX_PRESETS = [
  // ---- Fire & Pyro (3D Volumetric Ray-Marched Pyro + Micro-Embers + Firelight) ----
  {
    id: 'burning_log_fire', name: 'Burning Log Pyro (3D Volume)', category: 'fire', badge: 'Pyro 3D',
    desc: 'Houdini-grade 3D ray-marched blackbody flame tongues, glowing bark embers & drifting charcoal smoke.',
    recommendedParent: 'object', defaultPrimitive: 'burning_log',
    solver: 'gpu_pyro', pyroMode: 'burning_log', volSize: [2.8, 4.0, 2.8], sprite: 'spark',
    defaults: {
      particleCount: 1600, speed: 1.55, gravity: -0.6, spread: 0.36, size: 1.0, sizeEnd: 1.0,
      life: 1.8, opacity: 1.08, smokeDensity: 0.65, temperature: 1.05, turbulence: 1.28,
      windX: -0.34, windZ: 0.08, colorStart: '#fff5c8', colorEnd: '#ff5200', additive: false,
      offsetY: 0.0, jetArcs: 1, spawnRadius: 0.30, lightIntensity: 3.4,
    },
  },
  {
    id: 'campfire', name: 'Campfire / Hearth Fire (3D Pyro)', category: 'fire', badge: 'Pyro 3D',
    desc: '3D volumetric ray-marched campfire with curling blackbody tongues, soot smoke & rising sparks.',
    recommendedParent: 'object', defaultPrimitive: 'burning_log',
    solver: 'gpu_pyro', pyroMode: 'campfire', volSize: [2.6, 3.6, 2.6], sprite: 'spark',
    defaults: {
      particleCount: 4500, speed: 1.45, gravity: -0.6, spread: 0.48, size: 1.0, sizeEnd: 1.0,
      life: 1.6, opacity: 1.12, smokeDensity: 0.78, temperature: 1.12, turbulence: 1.18,
      windX: -0.25, windZ: 0.08, colorStart: '#fff4c2', colorEnd: '#e63900', additive: false,
      offsetY: 0.0, jetArcs: 1, spawnRadius: 0.45, lightIntensity: 3.2,
    },
  },
  {
    id: 'torch_flame', name: 'Torch / Brazier Flame (3D Pyro)', category: 'fire', badge: 'Pyro 3D',
    desc: 'Focused wind-reactive 3D volumetric architectural torch flame with wisps of dark smoke.',
    recommendedParent: 'object', defaultPrimitive: 'torch',
    solver: 'gpu_pyro', pyroMode: 'torch', volSize: [1.55, 2.75, 1.55], sprite: 'spark',
    defaults: {
      particleCount: 2800, speed: 1.9, gravity: -0.5, spread: 0.28, size: 1.0, sizeEnd: 1.0,
      life: 1.2, opacity: 1.18, smokeDensity: 0.65, temperature: 1.18, turbulence: 1.15,
      windX: -0.35, windZ: 0.1, colorStart: '#fff7d4', colorEnd: '#ff4800', additive: false,
      offsetY: 1.52, jetArcs: 1, spawnRadius: 0.22, lightIntensity: 2.8,
    },
  },
  {
    id: 'fireball_burst', name: 'Explosive Fireball Burst (3D Pyro)', category: 'fire', badge: 'Pyro 3D',
    desc: 'Cyclic Houdini pyroclastic mushroom detonation rolling from white-gold plasma into billowing dark smoke.',
    recommendedParent: 'geometry', defaultPrimitive: 'box',
    solver: 'gpu_pyro', pyroMode: 'fireball', volSize: [5.6, 6.2, 5.6], sprite: 'spark',
    defaults: {
      particleCount: 7500, speed: 1.15, gravity: -0.4, spread: 0.85, size: 1.0, sizeEnd: 1.0,
      life: 3.6, opacity: 1.28, smokeDensity: 1.25, temperature: 1.32, turbulence: 1.35,
      windX: -0.3, windZ: 0.1, colorStart: '#fffbe0', colorEnd: '#cc2200', additive: false,
      offsetY: 0.0, jetArcs: 1, spawnRadius: 0.55, burstLoop: true, lightIntensity: 4.8,
    },
  },
  {
    id: 'thick_smoke', name: 'Thick Smoke Plume (3D Volume)', category: 'fire', badge: 'Volume',
    desc: 'Dense self-shadowed Beer-Lambert billowing charcoal smoke column with curl turbulence.',
    recommendedParent: 'object', defaultPrimitive: 'burning_log',
    solver: 'gpu_pyro', pyroMode: 'thick_smoke', volSize: [3.6, 5.8, 3.6], sprite: 'smoke',
    defaults: {
      particleCount: 0, speed: 0.95, gravity: -0.5, spread: 0.52, size: 1.0, sizeEnd: 1.0,
      life: 3.4, opacity: 0.95, smokeDensity: 1.15, temperature: 0.0, turbulence: 1.18,
      windX: -0.65, windZ: 0.18, colorStart: '#3d4046', colorEnd: '#1a1c20', additive: false,
      offsetY: 0.3, jetArcs: 1, spawnRadius: 0.45,
    },
  },
  {
    id: 'chimney_smoke', name: 'Chimney / Exhaust Smoke (3D Volume)', category: 'fire', badge: 'Volume',
    desc: 'Soft wind-drifted volumetric architectural chimney smoke plume with sunlit tops.',
    recommendedParent: 'object', defaultPrimitive: 'box',
    solver: 'gpu_pyro', pyroMode: 'chimney_smoke', volSize: [3.6, 5.0, 3.6], sprite: 'smoke',
    defaults: {
      particleCount: 0, speed: 0.85, gravity: -0.4, spread: 0.38, size: 1.0, sizeEnd: 1.0,
      life: 3.8, opacity: 0.78, smokeDensity: 0.82, temperature: 0.0, turbulence: 0.95,
      windX: 0.95, windZ: 0.25, colorStart: '#d6dce4', colorEnd: '#7d8794', additive: false,
      offsetY: 1.6, jetArcs: 1, spawnRadius: 0.3,
    },
  },
  {
    id: 'bonfire_embers', name: 'Glowing Embers & Sparks', category: 'fire', badge: 'GPU 9K',
    desc: '9K curl-advected incandescent blackbody micro-embers carried upward by thermal drafts.',
    recommendedParent: 'object', defaultPrimitive: 'burning_log',
    solver: 'gpu_field_particles', fieldMode: 'embers', sprite: 'spark',
    defaults: {
      particleCount: 9000, speed: 2.8, gravity: -0.75, spread: 0.85, size: 1.0, sizeEnd: 1.0,
      life: 2.4, opacity: 0.95, turbulence: 1.55, windX: -0.55, windZ: 0.15,
      colorStart: '#ffea94', colorEnd: '#ff3400', additive: true,
      offsetY: 0.65, jetArcs: 1, spawnRadius: 0.55,
    },
  },
  {
    id: 'welding_sparks', name: 'Welding / Impact Sparks', category: 'fire', badge: 'Streaks',
    desc: '10K velocity-aligned ballistic spark ribbons with multi-bounce floor restitution.',
    recommendedParent: 'object', defaultPrimitive: 'torch',
    solver: 'gpu_streaks', streakMode: 'sparks', sprite: 'streak',
    defaults: {
      particleCount: 10000, speed: 8.6, gravity: 11.8, spread: 1.35, size: 1.0, sizeEnd: 1.0,
      life: 1.15, opacity: 0.98, turbulence: 0.45, windX: 0.2, windZ: 0.1,
      colorStart: '#fff9e0', colorEnd: '#ff6a00', additive: true,
      offsetY: 1.35, jetArcs: 1, spawnRadius: 0.18, bounceFloor: true,
    },
  },

  // ---- Water & Fluids (GPU FLIP + POP Replicator / Volumetric Steam / Wave Puddles) ----
  {
    id: 'fountain_jets', name: 'Fountain Jets (GPU FLIP)', category: 'water', badge: 'FLIP 48K',
    desc: '48K GPU FLIP + POP Replicator liquid tendrils, aerated whitewater spray & splash.',
    recommendedParent: 'object', defaultPrimitive: 'fountain',
    solver: 'gpu_flip', gpuFlip: true, flipMode: 'fountain', sprite: 'droplet',
    defaults: {
      particleCount: 48000, speed: 7.4, gravity: 9.8, spread: 0.44, size: 1.0, sizeEnd: 1.0,
      life: 1.65, opacity: 0.88, turbulence: 0.85, windX: 0.25, windZ: 0.1,
      colorStart: '#ffffff', colorEnd: '#7ad4ff', additive: false,
      offsetY: 2.02, jetArcs: 6, spawnRadius: 0.22, renderStyle: 'realistic', drag: 0.42,
    },
  },
  {
    id: 'water_explosion', name: 'Water Explosion / Geyser (FLIP)', category: 'water', badge: 'FLIP 55K',
    desc: '55K Houdini-style FLIP water column & explosion with curl-noise tendrils, mist & radial splash.',
    recommendedParent: 'geometry', defaultPrimitive: 'fountain',
    solver: 'gpu_flip', gpuFlip: true, flipMode: 'geyser', sprite: 'droplet',
    defaults: {
      particleCount: 55000, speed: 12.2, gravity: 10.5, spread: 0.36, size: 1.0, sizeEnd: 1.0,
      life: 2.15, opacity: 0.92, turbulence: 1.35, windX: 0.35, windZ: 0.15,
      colorStart: '#ffffff', colorEnd: '#52c8ff', additive: false,
      offsetY: 0.15, jetArcs: 1, spawnRadius: 0.65, renderStyle: 'realistic', drag: 0.62,
    },
  },
  {
    id: 'waterfall', name: 'Waterfall Cascade (GPU FLIP)', category: 'water', badge: 'FLIP 48K',
    desc: '48K GPU FLIP plunging waterfall tendrils off basalt cliff into foaming plunge basin.',
    recommendedParent: 'object', defaultPrimitive: 'waterfall_cliff',
    solver: 'gpu_flip', gpuFlip: true, flipMode: 'waterfall', sprite: 'droplet',
    defaults: {
      particleCount: 48000, speed: 3.1, gravity: 11.8, spread: 0.42, size: 1.0, sizeEnd: 1.0,
      life: 1.5, opacity: 0.9, turbulence: 1.18, windX: 0.08, windZ: 1.0,
      colorStart: '#ffffff', colorEnd: '#6ec9f5', additive: false,
      offsetY: 3.52, jetArcs: 1, spawnRadius: 1.9, renderStyle: 'realistic', drag: 0.32,
    },
  },
  {
    id: 'water_splash', name: 'Water Splash & Mist (GPU FLIP)', category: 'water', badge: 'FLIP 32K',
    desc: '32K GPU FLIP aerated spray mist & energetic droplet crown rising from pools or shorelines.',
    recommendedParent: 'object', defaultPrimitive: 'fountain',
    solver: 'gpu_flip', gpuFlip: true, flipMode: 'splash_mist', sprite: 'droplet',
    defaults: {
      particleCount: 32000, speed: 5.4, gravity: 7.5, spread: 0.95, size: 1.0, sizeEnd: 1.0,
      life: 1.55, opacity: 0.85, turbulence: 1.25, windX: 0.25, windZ: 0.15,
      colorStart: '#f5fbff', colorEnd: '#9fdcf5', additive: false,
      offsetY: 0.18, jetArcs: 1, spawnRadius: 1.35, renderStyle: 'realistic', drag: 0.72,
    },
  },
  {
    id: 'rain_puddles', name: 'Rain Puddles & Ripples', category: 'water', badge: 'Wave GPU',
    desc: 'Analytical 28-drop interfering wave-packet wet puddle surface + 5K crown splashes.',
    recommendedParent: 'geometry', defaultPrimitive: 'box',
    solver: 'gpu_puddles', sprite: 'ripple',
    defaults: {
      particleCount: 5000, speed: 1.2, gravity: 9.8, spread: 0.5, size: 1.0, sizeEnd: 1.0,
      life: 1.1, opacity: 0.92, turbulence: 0.4, windX: 0, windZ: 0,
      colorStart: '#d8eeff', colorEnd: '#7ab4d6', additive: false,
      offsetY: 0.02, jetArcs: 1, spawnRadius: 4.5, flatOnGround: true,
    },
  },
  {
    id: 'steam_vent', name: 'Steam / Hot Spring (3D Volume)', category: 'water', badge: 'Volume',
    desc: 'Soft silky buoyant 3D ray-marched white steam rising smoothly from vents or pools.',
    recommendedParent: 'geometry', defaultPrimitive: 'fountain',
    solver: 'gpu_pyro', pyroMode: 'steam', volSize: [3.4, 4.4, 3.4], sprite: 'smoke',
    defaults: {
      particleCount: 0, speed: 1.05, gravity: -0.6, spread: 0.45, size: 1.0, sizeEnd: 1.0,
      life: 2.8, opacity: 0.72, smokeDensity: 0.85, temperature: 0.0, turbulence: 1.15,
      windX: 0.35, windZ: 0.15, colorStart: '#ffffff', colorEnd: '#c8d9e6', additive: false,
      offsetY: 0.05, jetArcs: 1, spawnRadius: 0.85,
    },
  },
  {
    id: 'bubbles', name: 'Bubble Stream (10K Thin-Film)', category: 'water', badge: 'GPU 10K',
    desc: '10K iridescent Fresnel thin-film spherical bubbles drifting upward with sinusoidal wobble.',
    recommendedParent: 'object', defaultPrimitive: 'fountain',
    solver: 'gpu_field_particles', fieldMode: 'bubbles', sprite: 'ripple',
    defaults: {
      particleCount: 10000, speed: 1.55, gravity: -0.5, spread: 0.65, size: 1.0, sizeEnd: 1.0,
      life: 2.8, opacity: 0.86, turbulence: 1.25, windX: 0.12, windZ: 0.05,
      colorStart: '#e8fcff', colorEnd: '#8ae8ff', additive: false,
      offsetY: 0.35, jetArcs: 1, spawnRadius: 1.1,
    },
  },

  // ---- Weather & Atmosphere ----
  {
    id: 'heavy_rain', name: 'Heavy Rain (Frustum Streaks)', category: 'weather', badge: '18K Strk',
    desc: '18K velocity-aligned slanted rain ribbons + ground splash crowns inside camera frustum.',
    recommendedParent: 'global', defaultPrimitive: 'box',
    solver: 'gpu_streaks', streakMode: 'rain', sprite: 'streak',
    defaults: {
      particleCount: 18000, speed: 16.5, gravity: 0.0, spread: 0.12, size: 1.0, sizeEnd: 1.0,
      life: 1.1, opacity: 0.58, turbulence: 0.18, windX: 2.8, windZ: 0.8,
      colorStart: '#dceeff', colorEnd: '#9bc4e6', additive: false,
      frustumWidth: 28, frustumHeight: 16, frustumDepth: 26, fallDown: true,
    },
  },
  {
    id: 'light_drizzle', name: 'Light Drizzle (Frustum Streaks)', category: 'weather', badge: '10K Strk',
    desc: '10K fine misty rain streaks with subtle wind slant & surface splashes.',
    recommendedParent: 'global', defaultPrimitive: 'box',
    solver: 'gpu_streaks', streakMode: 'drizzle', sprite: 'streak',
    defaults: {
      particleCount: 10000, speed: 10.5, gravity: 0.0, spread: 0.18, size: 0.8, sizeEnd: 0.8,
      life: 1.5, opacity: 0.42, turbulence: 0.32, windX: 1.2, windZ: 0.4,
      colorStart: '#e8f5ff', colorEnd: '#b2d5ef', additive: false,
      frustumWidth: 26, frustumHeight: 15, frustumDepth: 24, fallDown: true,
    },
  },
  {
    id: 'snowfall', name: 'Snowfall (22K Crystalline)', category: 'weather', badge: 'GPU 22K',
    desc: '22K 6-fold SDF crystalline snowflakes tumbling in curl gusts inside the camera frustum.',
    recommendedParent: 'global', defaultPrimitive: 'box',
    solver: 'gpu_field_particles', fieldMode: 'snow', sprite: 'glow',
    defaults: {
      particleCount: 22000, speed: 2.0, gravity: 0.0, spread: 0.5, size: 1.0, sizeEnd: 1.0,
      life: 4.5, opacity: 0.88, turbulence: 1.35, windX: 1.25, windZ: 0.45,
      colorStart: '#ffffff', colorEnd: '#dceeff', additive: false,
      frustumWidth: 30, frustumHeight: 16, frustumDepth: 28, fallDown: true,
    },
  },
  {
    id: 'sandstorm', name: 'Desert Sandstorm (3D Volume + Grit)', category: 'weather', badge: 'Vol+26K',
    desc: 'Billowing golden 3D volumetric sand haze + 26K high-speed windblown desert grit particles.',
    recommendedParent: 'global', defaultPrimitive: 'box',
    solver: 'gpu_pyro', pyroMode: 'sandstorm', volSize: [26.0, 9.0, 26.0], sprite: 'smoke',
    defaults: {
      particleCount: 24000, speed: 2.2, gravity: 0.0, spread: 0.45, size: 1.0, sizeEnd: 1.0,
      life: 2.4, opacity: 0.72, smokeDensity: 0.85, temperature: 0.0, turbulence: 1.45,
      windX: 4.8, windZ: 1.1, colorStart: '#d9b17b', colorEnd: '#a87d48', additive: false,
      offsetY: 0.0, frustumWidth: 34, frustumHeight: 14, frustumDepth: 34, fallDown: false,
    },
  },
  {
    id: 'ground_fog', name: 'Rolling Ground Fog (3D Volume)', category: 'weather', badge: 'Volume',
    desc: 'Wide undulating 3D ray-marched low-lying mist drifting over plazas, parks, or water.',
    recommendedParent: 'geometry', defaultPrimitive: 'box',
    solver: 'gpu_pyro', pyroMode: 'fog', volSize: [11.5, 2.5, 11.5], sprite: 'smoke',
    defaults: {
      particleCount: 0, speed: 0.45, gravity: 0.0, spread: 0.5, size: 1.0, sizeEnd: 1.0,
      life: 5.0, opacity: 0.65, smokeDensity: 0.85, temperature: 0.0, turbulence: 0.95,
      windX: 0.72, windZ: 0.22, colorStart: '#e2ecf5', colorEnd: '#a8bac9', additive: false,
      offsetY: 0.0, jetArcs: 1, spawnRadius: 4.5,
    },
  },
  {
    id: 'sunbeam_dust', name: 'Sunbeam Dust & God-Rays', category: 'weather', badge: 'GPU 14K',
    desc: '14K luminous floating dust motes catching slanted volumetric Tyndall light beams.',
    recommendedParent: 'global', defaultPrimitive: 'box',
    solver: 'gpu_field_particles', fieldMode: 'sunbeam', sprite: 'glow',
    defaults: {
      particleCount: 14000, speed: 0.35, gravity: 0.0, spread: 0.6, size: 1.0, sizeEnd: 1.0,
      life: 4.8, opacity: 0.75, turbulence: 0.9, windX: 0.28, windZ: 0.14,
      colorStart: '#fff5d4', colorEnd: '#ffd480', additive: true,
      frustumWidth: 20, frustumHeight: 12, frustumDepth: 20, fallDown: false,
    },
  },

  // ---- Nature & Organic (Real 3D Instanced Geometry) ----
  {
    id: 'autumn_leaves', name: 'Falling Autumn Leaves (3D)', category: 'nature', badge: '3D 4K',
    desc: '4,000 real curved 3D botanical leaves tumbling & fluttering on wind gusts before settling.',
    recommendedParent: 'geometry', defaultPrimitive: 'tree',
    solver: 'gpu_instanced_3d', instMode: 'leaf', sprite: 'leaf',
    defaults: {
      particleCount: 4000, speed: 1.45, gravity: 0.85, spread: 0.75, size: 1.0, sizeEnd: 1.0,
      life: 4.8, opacity: 0.98, turbulence: 1.5, windX: 1.35, windZ: 0.45,
      colorStart: '#e88b26', colorEnd: '#a62d14', additive: false,
      offsetY: 4.4, jetArcs: 1, spawnRadius: 4.0, fallDown: true,
    },
  },
  {
    id: 'floating_petals', name: 'Blossom Petals (3D)', category: 'nature', badge: '3D 4K',
    desc: '4,000 delicate arched 3D cherry-blossom petals drifting across courtyards & gardens.',
    recommendedParent: 'geometry', defaultPrimitive: 'tree',
    solver: 'gpu_instanced_3d', instMode: 'petal', sprite: 'leaf',
    defaults: {
      particleCount: 4000, speed: 0.95, gravity: 0.4, spread: 0.65, size: 0.82, sizeEnd: 0.82,
      life: 5.2, opacity: 0.96, turbulence: 1.35, windX: 1.0, windZ: 0.35,
      colorStart: '#ffd4e6', colorEnd: '#fff6fa', additive: false,
      offsetY: 4.0, jetArcs: 1, spawnRadius: 3.8, fallDown: true,
    },
  },
  {
    id: 'fireflies', name: 'Fireflies Swarm (2.5K Glow)', category: 'nature', badge: 'GPU 2.5K',
    desc: '2,500 bioluminescent fireflies bobbing organically with warm pulsing flash halos.',
    recommendedParent: 'geometry', defaultPrimitive: 'tree',
    solver: 'gpu_field_particles', fieldMode: 'fireflies', sprite: 'glow',
    defaults: {
      particleCount: 2500, speed: 0.75, gravity: 0.0, spread: 1.2, size: 1.0, sizeEnd: 1.0,
      life: 3.6, opacity: 0.95, turbulence: 1.75, windX: 0.1, windZ: 0.1,
      colorStart: '#e8ff7a', colorEnd: '#52ff38', additive: true,
      offsetY: 1.6, jetArcs: 1, spawnRadius: 4.2,
    },
  },

  // ---- Dust & Debris (3D Volumetric Dust + 3D Rock Shards) ----
  {
    id: 'road_dust', name: 'Windblown Road Dust (3D Volume)', category: 'dust', badge: 'Vol+16K',
    desc: 'Low skimming 3D volumetric street dust plume + 16K wind-driven fine grit particles.',
    recommendedParent: 'geometry', defaultPrimitive: 'box',
    solver: 'gpu_pyro', pyroMode: 'road_dust', volSize: [8.0, 2.5, 8.0], sprite: 'smoke',
    defaults: {
      particleCount: 16000, speed: 1.4, gravity: 0.0, spread: 0.55, size: 1.0, sizeEnd: 1.0,
      life: 2.4, opacity: 0.72, smokeDensity: 0.85, temperature: 0.0, turbulence: 1.25,
      windX: 2.6, windZ: 0.5, colorStart: '#cfb999', colorEnd: '#8c7a60', additive: false,
      offsetY: 0.0, jetArcs: 1, spawnRadius: 3.4,
    },
  },
  {
    id: 'construction_dust', name: 'Construction Dust (3D Volume)', category: 'dust', badge: 'Vol+18K',
    desc: 'Dense billowing 3D volumetric concrete dust cloud + 18K suspended silt motes.',
    recommendedParent: 'geometry', defaultPrimitive: 'wall',
    solver: 'gpu_pyro', pyroMode: 'construction_dust', volSize: [7.0, 4.2, 7.0], sprite: 'smoke',
    defaults: {
      particleCount: 18000, speed: 1.15, gravity: 0.0, spread: 0.8, size: 1.0, sizeEnd: 1.0,
      life: 3.1, opacity: 0.88, smokeDensity: 1.05, temperature: 0.0, turbulence: 1.38,
      windX: 1.2, windZ: 0.4, colorStart: '#c7b8a3', colorEnd: '#7d7263', additive: false,
      offsetY: 0.0, jetArcs: 1, spawnRadius: 2.8,
    },
  },
  {
    id: 'falling_debris', name: 'Falling Gravel & Debris (3D)', category: 'dust', badge: '3D 2.4K',
    desc: '2,400 faceted 3D stone shards with multi-bounce restitution + 4K impact dust.',
    recommendedParent: 'object', defaultPrimitive: 'wall',
    solver: 'gpu_instanced_3d', instMode: 'debris', sprite: 'droplet',
    defaults: {
      particleCount: 2400, speed: 4.8, gravity: 13.5, spread: 1.15, size: 1.0, sizeEnd: 1.0,
      life: 2.2, opacity: 1.0, turbulence: 0.4, windX: 0.2, windZ: 0.1,
      colorStart: '#9e9282', colorEnd: '#575046', additive: false,
      offsetY: 2.8, jetArcs: 1, spawnRadius: 1.1, bounceFloor: true,
    },
  },

  // ---- Lighting & Energy ----
  {
    id: 'magic_aura', name: 'Luminous Rising Aura (28K Helix)', category: 'energy', badge: 'GPU 28K',
    desc: '28K micro-particles advecting along intertwined double-helix curl-vortex filaments.',
    recommendedParent: 'object', defaultPrimitive: 'fountain',
    solver: 'gpu_field_particles', fieldMode: 'aura', sprite: 'glow',
    defaults: {
      particleCount: 28000, speed: 1.85, gravity: -0.4, spread: 0.45, size: 1.0, sizeEnd: 1.0,
      life: 2.5, opacity: 0.92, turbulence: 1.15, windX: 0, windZ: 0,
      colorStart: '#7df0ff', colorEnd: '#2563eb', additive: true,
      offsetY: 0.2, jetArcs: 1, spawnRadius: 1.35, swirl: 2.2,
    },
  },
  {
    id: 'electric_arcs', name: 'Plasma Lightning & Arcs (3D)', category: 'energy', badge: '3D Arcs',
    desc: 'Branching jagged 3D plasma lightning bolts + corona glow + 10K sparks + live electric light.',
    recommendedParent: 'object', defaultPrimitive: 'torch',
    solver: 'gpu_field_particles', fieldMode: 'lightning', sprite: 'spark',
    defaults: {
      particleCount: 10000, speed: 7.2, gravity: 4.5, spread: 1.8, size: 1.0, sizeEnd: 1.0,
      life: 0.85, opacity: 1.0, turbulence: 2.4, windX: 0, windZ: 0,
      colorStart: '#f0fcff', colorEnd: '#388bff', additive: true,
      offsetY: 1.25, jetArcs: 1, spawnRadius: 0.45, lightIntensity: 3.6,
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

  // ---- Destruction & Fracture (Watertight Solid 3D BSP Plane-Sliced Chunks) ----
  {
    id: 'wall_fracture_collapse', name: 'Wall Fracture & Collapse', category: 'destruction', badge: 'Solid 3D',
    desc: 'Splits wall into watertight solid 3D Voronoi masonry chunks with interior cap faces.',
    mode: 'fracture', fractureStyle: 'structural',
    defaults: {
      chunkCount: 28, impactForce: 6.2, gravity: 11.8, angularSpin: 3.2,
      floorY: 0.0, bounciness: 0.28, friction: 0.74, triggerTime: 0.35,
      reactToColliders: true, colliderRadius: 1.4,
    },
  },
  {
    id: 'glass_shatter', name: 'Glass Shatter Burst', category: 'destruction', badge: 'Solid 3D',
    desc: 'Radial tempered glass fracture producing 44 watertight sharp triangular glass shards.',
    mode: 'fracture', fractureStyle: 'radial',
    defaults: {
      chunkCount: 44, impactForce: 8.8, gravity: 10.5, angularSpin: 6.2,
      floorY: 0.0, bounciness: 0.2, friction: 0.6, triggerTime: 0.28,
      reactToColliders: true, colliderRadius: 1.25,
    },
  },
  {
    id: 'concrete_crumble', name: 'Concrete Crumble & Debris', category: 'destruction', badge: 'Solid 3D',
    desc: 'Heavy structural masonry crumbling into thick solid tumbling rubble chunks.',
    mode: 'fracture', fractureStyle: 'isotropic',
    defaults: {
      chunkCount: 24, impactForce: 3.8, gravity: 14.2, angularSpin: 2.0,
      floorY: 0.0, bounciness: 0.16, friction: 0.85, triggerTime: 0.4,
      reactToColliders: true, colliderRadius: 1.5,
    },
  },
  {
    id: 'explosive_radial_break', name: 'Explosive Radial Break', category: 'destruction', badge: 'Solid 3D',
    desc: 'Violent outward blast shattering the solid volume from its center with 3-axis spin.',
    mode: 'fracture', fractureStyle: 'isotropic',
    defaults: {
      chunkCount: 36, impactForce: 13.0, gravity: 10.2, angularSpin: 5.8,
      floorY: 0.0, bounciness: 0.35, friction: 0.65, triggerTime: 0.22,
      reactToColliders: true, colliderRadius: 1.6,
    },
  },

  // ---- Soft Body & Deform ----
  {
    id: 'softbody_jiggle', name: 'Soft Body Squash & Bounce', category: 'softbody', badge: 'Soft',
    desc: 'Volume-preserving elastic drop & bounce with damped squash-and-stretch wobble.',
    mode: 'deform',
    defaults: {
      windStrength: 0.8, windFreq: 3.8, gustiness: 0.25, windDirDeg: 0,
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
    desc: 'Multi-bounce analytical rigid-body drop with restitution decay & impact rock.',
    mode: 'rigid',
    defaults: {
      dropHeight: 3.2, gravity: 11.0, bounciness: 0.58, damping: 0.96,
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

// ---------------------------------------------------------------- Procedural Charred Bark & Ember Textures
let _barkTexCache = null;
function getCharredBarkTextures(THREE) {
  if (_barkTexCache) return _barkTexCache;
  const W = 512, H = 512;
  const colCv = document.createElement('canvas'); colCv.width = W; colCv.height = H;
  const bmpCv = document.createElement('canvas'); bmpCv.width = W; bmpCv.height = H;
  const emiCv = document.createElement('canvas'); emiCv.width = W; emiCv.height = H;
  const cc = colCv.getContext('2d');
  const bc = bmpCv.getContext('2d');
  const ec = emiCv.getContext('2d');

  // Base deep charred wood charcoal-brown
  cc.fillStyle = '#1b1410';
  cc.fillRect(0, 0, W, H);
  bc.fillStyle = '#404040';
  bc.fillRect(0, 0, W, H);
  ec.fillStyle = '#000000';
  ec.fillRect(0, 0, W, H);

  // Deterministic pseudo-random helper
  let s = 1337;
  const rnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };

  // Vertical bark ridges and charred crocodile-skin plates
  for (let i = 0; i < 420; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const w = 4 + rnd() * 14;
    const h = 28 + rnd() * 110;
    const tone = rnd();
    const r = Math.round(20 + tone * 34);
    const g = Math.round(14 + tone * 24);
    const b = Math.round(10 + tone * 16);
    cc.fillStyle = `rgba(${r},${g},${b},${0.55 + rnd() * 0.4})`;
    cc.fillRect(x, y, w, h);

    const bv = Math.round(70 + tone * 170);
    bc.fillStyle = `rgba(${bv},${bv},${bv},0.65)`;
    bc.fillRect(x, y, w * 0.78, h * 0.92);
  }

  // Glowing molten fissures & ember veins concentrated along upper-middle burning faces (v = 0.2..0.95)
  for (let i = 0; i < 150; i++) {
    const x0 = rnd() * W;
    const y0 = rnd() * H * 0.78; // top of canvas = top of cylinder UV (v=1 -> y=0)
    const len = 18 + rnd() * 88;
    const lw = 1.2 + rnd() * 3.8;
    const heat = 1.0 - (y0 / H) * 0.85;
    // Deep fissure in bump & albedo
    cc.strokeStyle = '#080504';
    cc.lineWidth = lw + 1.5;
    bc.strokeStyle = '#080808';
    bc.lineWidth = lw + 1.5;
    // Emissive glowing orange-gold crack
    const er = Math.round(230 + 25 * heat);
    const eg = Math.round(55 + 150 * Math.pow(heat, 1.4));
    const eb = Math.round(5 + 35 * Math.pow(heat, 2.5));
    ec.strokeStyle = `rgba(${er},${eg},${eb},${0.45 + 0.55 * heat})`;
    ec.lineWidth = lw;

    for (const ctx of [cc, bc, ec]) {
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      let cx = x0, cy = y0;
      for (let k = 0; k < 5; k++) {
        cx += (rnd() - 0.5) * 14;
        cy += len / 5;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }
  }

  // Pale grey/white wood-ash crust strictly at bottom 14% base of the log
  const ashGrad = cc.createLinearGradient(0, H * 0.86, 0, H);
  ashGrad.addColorStop(0.0, 'rgba(185,178,166,0.0)');
  ashGrad.addColorStop(0.65, 'rgba(185,178,166,0.32)');
  ashGrad.addColorStop(1.0, 'rgba(212,205,194,0.78)');
  cc.fillStyle = ashGrad;
  cc.fillRect(0, H * 0.86, W, H * 0.14);

  for (let i = 0; i < 65; i++) {
    const x = rnd() * W;
    const y = H * (0.87 + rnd() * 0.13);
    const rad = 5 + rnd() * 14;
    cc.fillStyle = `rgba(206,198,188,${0.12 + rnd() * 0.22})`;
    cc.beginPath(); cc.arc(x, y, rad, 0, Math.PI * 2); cc.fill();
  }

  const emMask = ec.createLinearGradient(0, H * 0.84, 0, H);
  emMask.addColorStop(0.0, 'rgba(0,0,0,0.0)');
  emMask.addColorStop(1.0, 'rgba(0,0,0,0.95)');
  ec.fillStyle = emMask;
  ec.fillRect(0, H * 0.84, W, H * 0.16);

  const map = new THREE.CanvasTexture(colCv);
  const bumpMap = new THREE.CanvasTexture(bmpCv);
  const emissiveMap = new THREE.CanvasTexture(emiCv);
  map.wrapS = bumpMap.wrapS = emissiveMap.wrapS = THREE.RepeatWrapping;
  map.needsUpdate = bumpMap.needsUpdate = emissiveMap.needsUpdate = true;
  _barkTexCache = { map, bumpMap, emissiveMap };
  return _barkTexCache;
}

// ---------------------------------------------------------------- Geometry Density Subdivision
export function subdivideGeometry(THREE, srcGeo, level = 0) {
  const lvl = Math.max(0, Math.min(3, Math.round(Number(level) || 0)));
  let geo = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
  for (let step = 0; step < lvl; step++) {
    const pos = geo.attributes.position;
    const nrm = geo.attributes.normal;
    const uv = geo.attributes.uv;
    const triCount = Math.floor(pos.count / 3);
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

// Shared animated caustic pool shader factory (used by Fountain & Waterfall Cliff)
function createCausticPoolMaterial(THREE) {
  return new THREE.ShaderMaterial({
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
        float rip = sin(r * 26.0 - uTime * 7.5) * 0.5 + 0.5;
        float impactFoam = 0.0;
        for (int i = 0; i < 6; i++) {
          float a = float(i) * 1.04719755;
          vec2 ip = vec2(cos(a), sin(a)) * 0.62;
          float d = length(p - ip);
          rip += (sin(d * 34.0 - uTime * 9.2 + float(i)) * 0.5 + 0.5) * exp(-d * 3.8) * 0.45;
          impactFoam += smoothstep(0.24, 0.02, d) * (0.65 + 0.35 * sin(uTime * 11.0 + d * 24.0 + float(i) * 2.1));
        }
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
        vec3 L = normalize(vec3(0.55, 0.82, 0.55));
        vec3 H = normalize(L + V);
        col += vec3(1.0, 0.98, 0.92) * pow(max(dot(N, H), 0.0), 96.0) * 1.4;
        float centerFoam = smoothstep(0.38, 0.14, r) * (0.55 + 0.45 * sin(r * 30.0 - uTime * 8.0));
        float foam = clamp(impactFoam * 0.88 + centerFoam * 0.65, 0.0, 0.95);
        col = mix(col, vec3(0.96, 0.99, 1.0), foam);
        gl_FragColor = vec4(col, clamp(0.84 + fres * 0.14 + foam * 0.14, 0.0, 0.98));
      }
    `,
  });
}

// ---------------------------------------------------------------- Built-in Studio Architectural Primitives
export function createPrimitiveObject(THREE, kind = 'fountain') {
  const grp = new THREE.Group();
  grp.name = `vfx_prim_${kind}`;
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x9aa4ae, roughness: 0.72, metalness: 0.08 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x2c323b, roughness: 0.48, metalness: 0.58 });

  if (kind === 'burning_log') {
    const texSet = getCharredBarkTextures(THREE);
    // Pale sandy/ash ground mound matching the Houdini Pyro reference
    const moundGeo = new THREE.CylinderGeometry(0.56, 0.78, 0.11, 28, 2);
    const mp = moundGeo.attributes.position;
    for (let i = 0; i < mp.count; i++) {
      const vx = mp.getX(i), vy = mp.getY(i), vz = mp.getZ(i);
      const ang = Math.atan2(vz, vx);
      const wobble = 1.0 + 0.14 * Math.sin(ang * 3.0 + 0.6) + 0.09 * Math.cos(ang * 5.0 - 0.8);
      mp.setX(i, vx * wobble);
      mp.setZ(i, vz * wobble);
      if (vy > 0) mp.setY(i, vy + 0.018 * Math.sin(vx * 7.0) * Math.cos(vz * 6.0));
    }
    moundGeo.computeVertexNormals();
    const mound = new THREE.Mesh(
      moundGeo,
      new THREE.MeshStandardMaterial({ color: 0xbcb09e, roughness: 0.95, metalness: 0.02 })
    );
    mound.position.set(0.0, 0.04, 0.0);

    // Gnarled leaning charred wood limb rising (-0.26, 0.03, 0) -> (0.48, 1.78, 0)
    const logGeo = new THREE.CylinderGeometry(0.125, 0.215, 1.92, 28, 36);
    const lp = logGeo.attributes.position;
    for (let i = 0; i < lp.count; i++) {
      const lx = lp.getX(i), ly = lp.getY(i), lz = lp.getZ(i);
      const t = (ly + 0.96) / 1.92; // 0 bottom -> 1 top
      const ang = Math.atan2(lz, lx);
      const ridge = 1.0
        + 0.13 * Math.sin(ang * 6.0 + t * 5.5)
        + 0.08 * Math.cos(ang * 11.0 - t * 9.0)
        + 0.09 * Math.sin(t * 7.0) * (1.0 - t * 0.4);
      // Slight natural flare at base & slight curve along height
      const baseFlare = t < 0.18 ? 1.0 + Math.pow(1.0 - t / 0.18, 2.0) * 0.42 : 1.0;
      const bendX = Math.sin(t * 2.4) * 0.06 + (t - 0.5) * 0.72;
      const bendZ = Math.sin(t * 3.8 + 0.7) * 0.035;
      lp.setX(i, lx * ridge * baseFlare + bendX);
      lp.setZ(i, lz * ridge * baseFlare + bendZ);
      lp.setY(i, t * 1.76 + 0.02);
    }
    logGeo.computeVertexNormals();
    const barkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: texSet.map,
      bumpMap: texSet.bumpMap,
      bumpScale: 0.048,
      emissive: new THREE.Color(0xff6200),
      emissiveMap: texSet.emissiveMap,
      emissiveIntensity: 2.4,
      roughness: 0.92,
      metalness: 0.04,
    });
    const mainLog = new THREE.Mesh(logGeo, barkMat);
    mainLog.position.set(0.11, 0.0, 0.0);

    // Broken charred root / side branch stub near bottom-left
    const stubGeo = new THREE.CylinderGeometry(0.055, 0.11, 0.42, 16, 8);
    const stub = new THREE.Mesh(stubGeo, barkMat);
    stub.position.set(-0.32, 0.34, 0.04);
    stub.rotation.z = 0.85;
    stub.rotation.x = 0.18;

    // Small glowing ember coals at base crevices
    const coalMat = new THREE.MeshStandardMaterial({
      color: 0x221610, emissive: new THREE.Color(0xff4a00), emissiveIntensity: 1.9, roughness: 0.85,
    });
    const coals = [[-0.08, 0.1, 0.18, 0.075], [0.06, 0.09, -0.14, 0.065], [-0.22, 0.11, -0.1, 0.06]];
    for (const [cx, cy, cz, cr] of coals) {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(cr, 1), coalMat);
      m.position.set(cx, cy, cz);
      m.scale.set(1.2, 0.65, 1.0);
      grp.add(m);
    }

    grp.add(mound, mainLog, stub);
  } else if (kind === 'waterfall_cliff') {
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x545d66, roughness: 0.78, metalness: 0.05 });
    const wetRockMat = new THREE.MeshStandardMaterial({ color: 0x363e47, roughness: 0.24, metalness: 0.14 });
    // Sculpted stepped basalt cliff blocks behind Z = 0
    const buildRock = (w, h, d, x, y, z, wet = false, seed = 1) => {
      const g = new THREE.BoxGeometry(w, h, d, 8, 8, 6);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
        const n = Math.sin(vx * 2.1 + seed) * Math.cos(vy * 1.9 - seed * 0.7) * Math.sin(vz * 2.3 + seed * 1.3);
        const ledge = Math.sin(vy * 4.5 + seed) * 0.09;
        pos.setXYZ(i, vx + n * 0.16, vy + n * 0.08, vz + n * 0.18 + ledge);
      }
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, wet ? wetRockMat : rockMat);
      m.position.set(x, y, z);
      return m;
    };
    const backWall = buildRock(5.4, 3.6, 2.2, 0, 1.8, -1.65, true, 2.1);
    const sideL = buildRock(1.6, 4.1, 2.6, -2.55, 2.05, -0.85, false, 4.4);
    const sideR = buildRock(1.7, 3.9, 2.6, 2.55, 1.95, -0.8, false, 7.2);
    const topLedge = buildRock(4.6, 0.45, 2.0, 0, 3.38, -1.25, true, 9.8);
    // Upper river channel water strip
    const upperWater = new THREE.Mesh(
      new THREE.PlaneGeometry(3.8, 1.8),
      new THREE.MeshStandardMaterial({ color: 0x3596b8, roughness: 0.12, metalness: 0.18, transparent: true, opacity: 0.88 })
    );
    upperWater.rotation.x = -Math.PI / 2;
    upperWater.position.set(0, 3.55, -1.15);

    // Plunge pool rim + animated caustic water basin at bottom
    const poolRim = new THREE.Mesh(
      new THREE.TorusGeometry(3.35, 0.24, 14, 44),
      rockMat
    );
    poolRim.rotation.x = Math.PI / 2;
    poolRim.scale.set(1.08, 0.72, 1.0);
    poolRim.position.set(0, 0.14, 0.75);
    const poolFloor = new THREE.Mesh(
      new THREE.CircleGeometry(3.3, 40),
      new THREE.MeshStandardMaterial({ color: 0x103b4d, roughness: 0.45 })
    );
    poolFloor.rotation.x = -Math.PI / 2;
    poolFloor.scale.set(1.08, 0.72, 1.0);
    poolFloor.position.set(0, 0.04, 0.75);
    const poolMat = createCausticPoolMaterial(THREE);
    const pool = new THREE.Mesh(new THREE.CircleGeometry(3.26, 44), poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.scale.set(1.08, 0.72, 1.0);
    pool.position.set(0, 0.16, 0.75);
    pool.userData.__rtaWaterShaderMat = poolMat;

    grp.add(backWall, sideL, sideR, topLedge, upperWater, poolRim, poolFloor, pool);
  } else if (kind === 'glass_pane') {
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xa0daf2,
      emissive: 0x0c344a,
      emissiveIntensity: 0.25,
      roughness: 0.07,
      metalness: 0.22,
      transparent: true,
      opacity: 0.66,
      side: THREE.DoubleSide,
    });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(3.6, 2.7, 0.12, 10, 8, 2), glassMat);
    slab.position.y = 1.45;
    grp.add(slab);
  } else if (kind === 'fountain') {
    const travMat = new THREE.MeshStandardMaterial({ color: 0xd8cfc2, roughness: 0.62, metalness: 0.05 });
    const wetTravMat = new THREE.MeshStandardMaterial({ color: 0x8d8578, roughness: 0.22, metalness: 0.08 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xc59b48, roughness: 0.28, metalness: 0.85 });

    const basinOuter = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.15, 0.58, 48, 2), travMat);
    basinOuter.position.y = 0.29;
    const basinRim = new THREE.Mesh(new THREE.TorusGeometry(2.26, 0.14, 16, 48), travMat);
    basinRim.rotation.x = Math.PI / 2;
    basinRim.position.y = 0.58;
    const innerFloor = new THREE.Mesh(new THREE.CylinderGeometry(2.12, 2.12, 0.1, 40), new THREE.MeshStandardMaterial({ color: 0x164a5e, roughness: 0.45 }));
    innerFloor.position.y = 0.12;

    const poolMat = createCausticPoolMaterial(THREE);
    const pool = new THREE.Mesh(new THREE.CircleGeometry(2.14, 48), poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = 0.595;
    pool.userData.__rtaWaterShaderMat = poolMat;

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
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c402c, roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3b7a42, roughness: 0.72 });
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.32, 2.5, 16, 12), trunkMat);
    trunk.position.y = 1.25;
    const b1 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.12, 1.35, 10, 4), trunkMat);
    b1.position.set(0.45, 2.1, 0.22); b1.rotation.z = -0.68; b1.rotation.x = 0.25;
    const b2 = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.11, 1.25, 10, 4), trunkMat);
    b2.position.set(-0.42, 2.2, -0.2); b2.rotation.z = 0.62; b2.rotation.x = -0.22;
    const b3 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.095, 1.05, 10, 4), trunkMat);
    b3.position.set(0.08, 2.35, -0.45); b3.rotation.x = -0.62;
    const clusters = [
      [0, 3.1, 0, 1.22],
      [0.85, 2.55, 0.42, 0.85],
      [-0.78, 2.65, -0.32, 0.82],
      [0.12, 2.75, -0.82, 0.72],
      [-0.25, 2.85, 0.72, 0.68],
    ];
    grp.add(trunk, b1, b2, b3);
    for (const [cx, cy, cz, r] of clusters) {
      const c = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 2), leafMat);
      c.position.set(cx, cy, cz);
      grp.add(c);
    }
  } else if (kind === 'wall') {
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xb99e82, roughness: 0.82, metalness: 0.04 });
    const wall = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.8, 0.46, 10, 7, 2), wallMat);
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
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 0.16, 20), darkMat);
    base.position.y = 0.08;
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.22, 1.38, 16, 4), darkMat);
    stand.position.y = 0.82;
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.045, 10, 20), darkMat);
    collar.rotation.x = Math.PI / 2; collar.position.y = 1.42;
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.18, 0.34, 24, 3), darkMat);
    cup.position.y = 1.56;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.035, 10, 24), darkMat);
    rim.rotation.x = Math.PI / 2; rim.position.y = 1.72;
    const coalMat = new THREE.MeshStandardMaterial({
      color: 0x2a1810, emissive: new THREE.Color(0xff5200), emissiveIntensity: 2.2, roughness: 0.82,
    });
    grp.add(base, stand, collar, cup, rim);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const r = i === 0 ? 0.0 : 0.22;
      const coal = new THREE.Mesh(new THREE.IcosahedronGeometry(i === 0 ? 0.14 : 0.105, 1), coalMat);
      coal.position.set(Math.cos(a) * r, 1.66 + (i === 0 ? 0.04 : 0.0), Math.sin(a) * r);
      coal.scale.set(1.15, 0.65, 1.0);
      grp.add(coal);
    }
  } else {
    const box = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.0, 2.0, 6, 6, 6), stoneMat);
    box.position.y = 1.0;
    grp.add(box);
  }
  grp.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return grp;
}

// ---------------------------------------------------------------- 2D Point-in-Polygon helper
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

// ---------------------------------------------------------------- Multi-Solver GPU VFX Instance
export class VfxEmitterInstance {
  constructor(THREE, presetId, params = {}, parentSpec = {}) {
    this.THREE = THREE;
    this.preset = VFX_PRESET_MAP[presetId] || VFX_PRESETS[0];
    this.params = { ...this.preset.defaults, ...params };
    this.parentSpec = {
      type: 'object',
      shape: 'sphere',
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
    this.hasVolume = false;
    this.volumeLabel = '';
    this.group = new THREE.Group();
    this.group.name = `vfx_emitter_${this.preset.id}`;
    this._camDir = new THREE.Vector3();
    this._camRight = new THREE.Vector3();
    this._camUp = new THREE.Vector3();
    this._invMat = new THREE.Matrix4();
    this._localCam = new THREE.Vector3();
    this._disposables = [];
    this._shaderMats = [];
    this._boltTimer = 0;
    this._build();
  }

  _track(obj) { if (obj) this._disposables.push(obj); return obj; }

  _clearBuild() {
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    for (const d of this._disposables) {
      try { d.dispose?.(); } catch (_) {}
    }
    this._disposables = [];
    this._shaderMats = [];
    this.points = null;
    this._flipMat = null;
    this._pyroMat = null;
    this._pyroMesh = null;
    this._pyroLight = null;
    this._puddleMat = null;
    this._streakMat = null;
    this._splashMat = null;
    this._instMat = null;
    this._fieldMat = null;
    this._boltCore = null;
    this._boltGlow = null;
    this._boltLight = null;
    this._companionMat = null;
    this.hasVolume = false;
    this.volumeLabel = '';
    this.count = 0;
  }

  _build() {
    this._clearBuild();
    const solver = this.preset.solver || (this.preset.gpuFlip ? 'gpu_flip' : 'gpu_field_particles');
    this.solver = solver;
    this.isGpuFlip = solver === 'gpu_flip';
    if (solver === 'gpu_pyro') {
      this._buildGpuPyro();
    } else if (solver === 'gpu_flip') {
      this._buildGpuFlipParticles();
    } else if (solver === 'gpu_puddles') {
      this._buildGpuPuddles();
    } else if (solver === 'gpu_streaks') {
      this._buildGpuStreaks();
    } else if (solver === 'gpu_instanced_3d') {
      this._buildGpuInstanced3D();
    } else {
      this._buildGpuFieldParticles();
    }
  }

  // Cached seamless periodic 32^3 3D RGBA noise volume atlas (272x136, 8x4 grid of 34x34 bordered tiles)
  static _getPyroVolumeTexture(THREE) {
    if (VfxEmitterInstance._pyroVolTexCache) return VfxEmitterInstance._pyroVolTexCache;
    const N = 32, BORDER = 1, TS = N + BORDER * 2, COLS = 8, ROWS = 4;
    const W = COLS * TS, H = ROWS * TS; // 272 x 136

    // Deterministic periodic 3D value noise
    const grid = (p, seed) => {
      const n = new Float32Array(p * p * p);
      let s = seed | 0;
      for (let i = 0; i < n.length; i++) {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        n[i] = s / 4294967296;
      }
      return n;
    };
    const samplePer = (g, p, u, v, w) => {
      const fx = u * p, fy = v * p, fz = w * p;
      const x0 = Math.floor(fx) % p, y0 = Math.floor(fy) % p, z0 = Math.floor(fz) % p;
      const x1 = (x0 + 1) % p, y1 = (y0 + 1) % p, z1 = (z0 + 1) % p;
      const tx = fx - Math.floor(fx), ty = fy - Math.floor(fy), tz = fz - Math.floor(fz);
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty), sz = tz * tz * (3 - 2 * tz);
      const at = (x, y, z) => g[(z * p + y) * p + x];
      const c00 = at(x0, y0, z0) + (at(x1, y0, z0) - at(x0, y0, z0)) * sx;
      const c10 = at(x0, y1, z0) + (at(x1, y1, z0) - at(x0, y1, z0)) * sx;
      const c01 = at(x0, y0, z1) + (at(x1, y0, z1) - at(x0, y0, z1)) * sx;
      const c11 = at(x0, y1, z1) + (at(x1, y1, z1) - at(x0, y1, z1)) * sx;
      const c0 = c00 + (c10 - c00) * sy;
      const c1 = c01 + (c11 - c01) * sy;
      return c0 + (c1 - c0) * sz;
    };

    const g4 = grid(4, 101), g8 = grid(8, 211), g16 = grid(16, 307);
    const gD8 = grid(8, 409), gD16 = grid(16, 521);
    const gW4 = grid(4, 613), gW8 = grid(8, 719);

    // Periodic 3D Worley cell feature points (4x4x4 cells -> smooth cauliflower billows!)
    const WC = 4, wPts = new Float32Array(WC * WC * WC * 3);
    let ws = 997;
    for (let i = 0; i < wPts.length; i++) {
      ws = (Math.imul(ws, 1664525) + 1013904223) >>> 0;
      wPts[i] = ws / 4294967296;
    }
    const worley3 = (u, v, w) => {
      const fx = u * WC, fy = v * WC, fz = w * WC;
      const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
      let minD2 = 9.0;
      for (let dz = -1; dz <= 1; dz++) {
        const cz = (iz + dz + WC) % WC;
        for (let dy = -1; dy <= 1; dy++) {
          const cy = (iy + dy + WC) % WC;
          for (let dx = -1; dx <= 1; dx++) {
            const cx = (ix + dx + WC) % WC;
            const o = ((cz * WC + cy) * WC + cx) * 3;
            const px = ix + dx + wPts[o] - fx;
            const py = iy + dy + wPts[o + 1] - fy;
            const pz = iz + dz + wPts[o + 2] - fz;
            const d2 = px * px + py * py + pz * pz;
            if (d2 < minD2) minD2 = d2;
          }
        }
      }
      return Math.max(0, Math.min(1, 1.0 - Math.sqrt(minD2) * 1.15));
    };

    // Precompute the 32x32x32 volume first, then pack into 8x4 bordered tiles
    const vol = new Uint8Array(N * N * N * 4);
    for (let z = 0; z < N; z++) {
      const w = z / N;
      for (let y = 0; y < N; y++) {
        const v = y / N;
        for (let x = 0; x < N; x++) {
          const u = x / N;
          const fbm = samplePer(g4, 4, u, v, w) * 0.52 + samplePer(g8, 8, u, v, w) * 0.30 + samplePer(g16, 16, u, v, w) * 0.18;
          const wor = worley3(u, v, w);
          const det = samplePer(gD8, 8, u, v, w) * 0.55 + samplePer(gD16, 16, u, v, w) * 0.45;
          const wrp = samplePer(gW4, 4, u, v, w) * 0.65 + samplePer(gW8, 8, u, v, w) * 0.35;
          const idx = ((z * N + y) * N + x) * 4;
          vol[idx]     = Math.max(0, Math.min(255, Math.round(fbm * 255)));
          vol[idx + 1] = Math.max(0, Math.min(255, Math.round(wor * 255)));
          vol[idx + 2] = Math.max(0, Math.min(255, Math.round(det * 255)));
          vol[idx + 3] = Math.max(0, Math.min(255, Math.round(wrp * 255)));
        }
      }
    }

    const data = new Uint8Array(W * H * 4);
    for (let z = 0; z < N; z++) {
      const ox = (z % COLS) * TS;
      const oy = Math.floor(z / COLS) * TS;
      for (let ty = 0; ty < TS; ty++) {
        const vy = (ty - BORDER + N) % N;
        for (let tx = 0; tx < TS; tx++) {
          const vx = (tx - BORDER + N) % N;
          const sIdx = ((z * N + vy) * N + vx) * 4;
          const dIdx = (((oy + ty) * W) + (ox + tx)) * 4;
          data[dIdx]     = vol[sIdx];
          data[dIdx + 1] = vol[sIdx + 1];
          data[dIdx + 2] = vol[sIdx + 2];
          data[dIdx + 3] = vol[sIdx + 3];
        }
      }
    }

    const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.flipY = false;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    VfxEmitterInstance._pyroVolTexCache = tex;
    return tex;
  }

  // Per-mode specialized GLSL evalField() so WebGL/SwiftShader compiles tiny shaders (<0.4s)
  static _buildPyroEvalGlsl(modeId) {
    if (modeId === 0) {
      // Burning Log Pyro (matches Houdini reference: cohesive ragged flame plume licking off upper-left/top of leaning charred log -> soft translucent charcoal smoke top-left)
      return `
        vec2 evalField(vec3 p, out float lightHint) {
          float hN = clamp(p.y + 0.5, 0.0, 1.0);
          vec3 pm = p * uVolSize;
          float ym = hN * uVolSize.y;
          lightHint = 0.6;

          // Leaning log line (matches createPrimitiveObject('burning_log'))
          float dLog = segDist(vec3(pm.x, ym, pm.z), vec3(-0.22, 0.14, 0.0), vec3(0.46, 1.72, 0.0));
          float burnH = smoothstep(0.62, 1.18, ym);
          // Tight ember-lick band along the upper-left side & top crest of the log
          float sideBias = smoothstep(0.42, -0.18, pm.x - (ym - 0.65) * 0.42);
          float logBand = exp(-pow(max(0.0, dLog - 0.12) / 0.22, 1.9)) * burnH * (1.0 - smoothstep(1.75, 2.25, ym)) * (0.42 + 0.58 * sideBias);

          // Single cohesive teardrop plume rising seamlessly off the upper log & curving gently left
          float pRise = clamp((ym - 0.92) / 2.05, 0.0, 1.0);
          vec2 pC = vec2(mix(0.20, -0.26, pow(pRise, 0.85)) + uWind.x * 0.24 * pRise, 0.0);
          float rP = length((pm.xz - pC) * vec2(1.0, 1.18));
          float pRad = mix(0.62, 0.78, sin(pRise * 2.6)) * (1.0 - 0.68 * pow(pRise, 1.45));
          float pEnv = smoothstep(pRad + 0.22, 0.04, rP) * smoothstep(0.76, 1.18, ym) * (1.0 - smoothstep(2.35, 3.05, ym));

          // Soft translucent charcoal smoke plume drifting gracefully above & slightly left
          float sRise = clamp((ym - 1.38) / 2.55, 0.0, 1.0);
          vec2 sC = vec2(mix(-0.04, -0.58, pow(sRise, 0.92)) + uWind.x * 0.62 * sRise, uWind.z * 0.45 * sRise);
          float rS = length(pm.xz - sC);
          float sRad = mix(0.46, 1.45, pow(sRise, 0.78));
          float sEnv = smoothstep(sRad, sRad * 0.06, rS) * smoothstep(1.22, 1.92, ym) * (1.0 - smoothstep(3.35, 3.98, ym));
          if (max(max(logBand, pEnv), sEnv) < 0.015) return vec2(0.0);

          // Vertically stretched dual-scale curl warp for authentic Houdini flickering tongues
          vec3 flow = vec3(-uWind.x * pow(hN, 1.05) * 0.24, -uTime * uSpeed * 0.44, -uWind.z * pow(hN, 1.05) * 0.24);
          vec3 q = vec3(pm.x * 0.95, pm.y * 0.58, pm.z * 0.95) + flow;
          vec4 s1 = sampleVol(q);
          vec3 warp = vec3(s1.a - 0.5, (s1.g - 0.5) * 0.78, s1.r - 0.5) * (0.82 * uTurb * (0.50 + 0.90 * pRise));
          vec4 s2 = sampleVol(q * 1.90 + warp + vec3(0.17, -uTime * 0.65, 0.29));
          vec4 s3 = sampleVol(q * 3.25 - warp * 0.78 + vec3(0.0, -uTime * 0.95, 0.11));
          float turbN = s1.r * 0.28 + s1.g * 0.20 + s2.b * 0.30 + s3.g * 0.22;

          // Strong subtractive curl erosion carves razor-sharp jagged Houdini flame tongues & detached wisps
          float shape = max(logBand * 0.94, pEnv * 1.30);
          float eroded = shape - (1.0 - turbN) * (0.98 + 0.45 * pRise);
          float heat = smoothstep(0.06, 0.38, eroded) * (0.72 + 0.42 * s2.g) * uTemp;
          // Luminous cream-gold pockets strictly inside deepest folded flame cores
          heat += smoothstep(0.24, 0.56, eroded) * (1.0 - pRise * 0.38) * 0.46 * uTemp;
          heat = clamp(heat, 0.0, 1.28);

          float smN = mix(s1.r, s2.b, 0.48) * 0.72 + s3.g * 0.28;
          float smEroded = sEnv - (1.0 - smN) * 0.58;
          float smoke = smoothstep(0.06, 0.56, smEroded) * uSmoke * 0.72;
          lightHint = clamp(0.34 + (pm.x * uSunDir.x + s2.b * 0.55) * 0.68, 0.16, 1.0);
          return vec2(heat, smoke);
        }`;
    }
    if (modeId === 1 || modeId === 2) {
      const isT = modeId === 2 ? '1.0' : '0.0';
      return `
        vec2 evalField(vec3 p, out float lightHint) {
          float hN = clamp(p.y + 0.5, 0.0, 1.0);
          vec3 pm = p * uVolSize;
          lightHint = 0.6;
          float isTorch = ${isT};
          vec2 c = vec2(uWind.x * 0.52 * pow(hN, 1.15), uWind.z * 0.52 * pow(hN, 1.15));
          float r = length(pm.xz - c);
          float baseR = mix(0.76, 0.42, isTorch) * (1.0 - 0.52 * pow(hN, 0.9));
          float env = smoothstep(baseR + 0.16, 0.0, r) * smoothstep(0.0, 0.10, hN) * (1.0 - smoothstep(0.55, 0.84, hN));
          float sRad = mix(0.42, 1.15 / (0.8 + isTorch * 0.35), hN);
          float sEnv = smoothstep(sRad, sRad * 0.08, r) * smoothstep(0.24, 0.58, hN) * (1.0 - smoothstep(0.84, 1.0, hN));
          if (max(env, sEnv) < 0.02) return vec2(0.0);

          vec3 flow = vec3(-uWind.x * pow(hN, 1.1) * 0.32, -uTime * uSpeed * 0.46, -uWind.z * pow(hN, 1.1) * 0.32);
          vec3 q = pm * mix(0.52, 0.82, isTorch) + flow;
          vec4 s1 = sampleVol(q);
          vec3 warp = vec3(s1.a - 0.5, s1.g - 0.5, s1.r - 0.5) * (0.52 * uTurb * (0.4 + 0.75 * hN));
          vec4 s2 = sampleVol(q * 1.85 + warp + vec3(0.11, -uTime * 0.55, 0.07));
          float fn = mix(s1.r, s1.g, 0.5) * 0.52 + s2.b * 0.48;
          float eroded = env * 1.15 - (1.0 - fn) * (0.64 + 0.34 * hN);
          float heat = smoothstep(0.02, 0.52, eroded) * uTemp * 1.18;
          float smEroded = sEnv - (1.0 - mix(s1.r, s2.b, 0.42)) * 0.50;
          float smoke = smoothstep(0.02, 0.55, smEroded) * uSmoke;
          lightHint = clamp(0.32 + s2.b * 0.55 + pm.x * uSunDir.x * 0.35, 0.14, 1.0);
          return vec2(heat, smoke);
        }`;
    }
    if (modeId === 3) {
      // Explosive Fireball / Pyroclastic Mushroom Burst with roaring orange-gold boiling lobes separated by dark soot crevices
      return `
        vec2 evalField(vec3 p, out float lightHint) {
          float hN = clamp(p.y + 0.5, 0.0, 1.0);
          vec3 pm = p * uVolSize;
          float ym = hN * uVolSize.y;
          lightHint = 0.6;
          float bT = fract(uTime / max(1.2, uLife));
          float expand = smoothstep(0.0, 0.55, bT);
          float riseY = mix(0.85, 3.65, pow(bT, 0.80));
          float capR = mix(0.75, 2.35, expand);
          float dCap = length((pm - vec3(0.0, riseY - uVolSize.y * 0.5, 0.0)) * vec3(1.0, 1.15, 1.0)) / capR;
          float stemR = mix(0.48, 0.88, bT) * (1.0 - 0.32 * hN);
          float dStem = length(pm.xz) / stemR;
          float stemMask = (1.0 - smoothstep(0.55, 1.10, dStem)) * smoothstep(0.0, 0.12, ym) * (1.0 - smoothstep(riseY * 0.88, riseY + 0.35, ym));
          float capMask = 1.0 - smoothstep(0.28, 1.05, dCap);
          float shape = max(capMask, stemMask * 0.84);
          if (shape < 0.02) return vec2(0.0);

          vec3 q = pm * 0.32 + vec3(0.0, -bT * 0.72, 0.0);
          vec4 s1 = sampleVol(q);
          vec3 warp = vec3(s1.a - 0.5, s1.g - 0.5, s1.r - 0.5) * (0.62 * uTurb);
          vec4 s2 = sampleVol(q * 2.10 + warp - vec3(0.0, bT * 0.45, 0.0));
          float billow = mix(s1.r, s1.g, 0.54) * 0.56 + s2.b * 0.44;

          float densRaw = shape * 1.24 - (1.0 - billow) * 0.64;
          float dens = smoothstep(0.08, 0.46, densRaw);
          float fadeOut = 1.0 - smoothstep(0.78, 1.0, bT);

          // High-contrast pyroclastic heat: bright boiling orange-gold lobes, dark cooled soot in recessed cracks & outer crust
          float hotLobe = smoothstep(0.32, 0.72, billow);
          float coreHeat = (1.0 - smoothstep(0.18, 0.92, dCap)) * (1.0 - smoothstep(0.32, 0.85, bT));
          float stemHeat = stemMask * smoothstep(0.28, 0.68, billow) * (1.0 - smoothstep(0.15, 0.72, bT));
          float heat = dens * (hotLobe * (0.72 + coreHeat * 0.78) + stemHeat * 0.62) * uTemp * fadeOut;
          heat = clamp(heat, 0.0, 1.18);

          // Smoke dominates in crevices early and across the whole mushroom as it cools after bT > 0.42
          float coolFactor = smoothstep(0.18, 0.68, bT);
          float creviceSoot = 1.0 - smoothstep(0.28, 0.62, billow);
          float smoke = dens * (creviceSoot * 0.68 + coolFactor * 0.78) * uSmoke * fadeOut * 0.72;
          lightHint = clamp(0.28 + (dot(normalize(pm - vec3(0.0, riseY - uVolSize.y * 0.5, 0.0) + vec3(0.001)), uSunDir) * 0.5 + 0.5) * 0.72, 0.14, 1.0);
          return vec2(heat, smoke);
        }`;
    }
    if (modeId === 4 || modeId === 5 || modeId === 6) {
      const isChim = modeId === 5 ? '1.0' : '0.0';
      const isSteam = modeId === 6 ? '1.0' : '0.0';
      return `
        vec2 evalField(vec3 p, out float lightHint) {
          float hN = clamp(p.y + 0.5, 0.0, 1.0);
          vec3 pm = p * uVolSize;
          lightHint = 0.6;
          float isChim = ${isChim};
          float isSteam = ${isSteam};
          vec2 driftC = vec2(uWind.x * pow(hN, 1.2) * (1.0 + isChim * 0.85), uWind.z * pow(hN, 1.2) * 1.0);
          float r = length(pm.xz - driftC);
          float rad = mix(mix(0.48, 0.28, isChim), mix(1.48, 1.18, isChim), pow(hN, 0.75));
          float env = smoothstep(rad, rad * 0.10, r) * smoothstep(0.0, 0.12, hN) * (1.0 - smoothstep(0.80, 1.0, hN));
          if (env < 0.015) return vec2(0.0);
          vec3 q = pm * mix(0.24, 0.30, isSteam) + vec3(-uWind.x * hN * 0.25, -uTime * uSpeed * 0.22, -uWind.z * hN * 0.25);
          vec4 s1 = sampleVol(q);
          vec4 s2 = sampleVol(q * 1.9 + vec3(s1.a - 0.5, 0.0, s1.g - 0.5) * 0.28 * uTurb);
          float n = mix(s1.r, s1.g, 0.48) * 0.65 + s2.b * 0.35;
          float smoke = smoothstep(0.22, 0.74, env * (0.45 + n * 1.32)) * uSmoke;
          lightHint = clamp(0.32 + (s2.b * 0.45 + (pm.x * uSunDir.x + pm.y * uSunDir.y) * 0.25), 0.18, 1.0);
          return vec2(0.0, smoke);
        }`;
    }
    if (modeId === 7) {
      return `
        vec2 evalField(vec3 p, out float lightHint) {
          float hN = clamp(p.y + 0.5, 0.0, 1.0);
          vec3 pm = p * uVolSize;
          lightHint = 0.6;
          float r = length(p.xz * 2.0);
          float edge = smoothstep(1.0, 0.22, r);
          float hProf = exp(-hN * 2.6) * smoothstep(0.0, 0.08, hN);
          if (edge * hProf < 0.015) return vec2(0.0);
          vec3 q = vec3(pm.x * 0.095 - uTime * uWind.x * 0.06, pm.y * 0.18, pm.z * 0.095 - uTime * uWind.z * 0.06);
          vec4 s1 = sampleVol(q);
          vec4 s2 = sampleVol(q * 1.85 + vec3(s1.a - 0.5) * 0.22 * uTurb);
          float n = mix(s1.r, s1.g, 0.36) * 0.65 + s2.b * 0.35;
          float smoke = smoothstep(0.20, 0.72, n * 1.38) * edge * hProf * uSmoke;
          lightHint = clamp(0.55 + n * 0.45, 0.35, 1.0);
          return vec2(0.0, smoke);
        }`;
    }
    // Dust & Sandstorm (8=sandstorm, 9=road_dust, 10=construction_dust)
    const freq = modeId === 8 ? '0.05' : '0.14';
    const isRoad = modeId === 9 ? '1.0' : '0.0';
    return `
      vec2 evalField(vec3 p, out float lightHint) {
        float hN = clamp(p.y + 0.5, 0.0, 1.0);
        vec3 pm = p * uVolSize;
        lightHint = 0.6;
        float r = length(p.xz * 2.0);
        float edge = smoothstep(1.0, 0.14, r);
        float hProf = ${isRoad} > 0.5 ? exp(-hN * 2.5) * smoothstep(0.0, 0.08, hN) : smoothstep(0.0, 0.14, hN) * (1.0 - smoothstep(0.68, 1.0, hN));
        if (edge * hProf < 0.015) return vec2(0.0);
        vec3 q = pm * ${freq} + vec3(-uTime * (uWind.x * 0.09 + 0.06), -uTime * uSpeed * 0.05, -uTime * uWind.z * 0.09);
        vec4 s1 = sampleVol(q);
        vec4 s2 = sampleVol(q * 1.9 + vec3(s1.a - 0.5) * 0.25 * uTurb);
        float n = mix(s1.r, s1.g, 0.44) * 0.66 + s2.b * 0.34;
        float smoke = smoothstep(0.22, 0.74, n * 1.32) * edge * hProf * uSmoke;
        lightHint = clamp(0.36 + s2.b * 0.42 + hN * 0.26, 0.2, 1.0);
        return vec2(0.0, smoke);
      }`;
  }

  // ---- Solver 1: 3D Volumetric Ray-Marched Pyro (Seamless 3D Noise Atlas + Per-Mode GLSL) ----
  _buildGpuPyro() {
    const THREE = this.THREE;
    const p = this.params;
    const ps = this.parentSpec;
    const mode = this.preset.pyroMode || 'burning_log';
    const baseVol = this.preset.volSize || [2.8, 4.0, 2.8];
    const szScale = Math.max(0.35, Number(p.size) || 1.0);
    const sx = (Number(ps.scale?.[0]) || 1) * szScale;
    const sy = (Number(ps.scale?.[1]) || 1) * szScale;
    const sz = (Number(ps.scale?.[2]) || 1) * szScale;
    const volW = baseVol[0] * sx;
    const volH = baseVol[1] * sy;
    const volD = baseVol[2] * sz;

    const px = Number(ps.position?.[0]) || 0;
    const py = Number(ps.position?.[1]) || 0;
    const pz = Number(ps.position?.[2]) || 0;
    const offY = Number(p.offsetY) || 0;

    const modeMap = {
      burning_log: 0, campfire: 1, torch: 2, fireball: 3,
      thick_smoke: 4, chimney_smoke: 5, steam: 6, fog: 7,
      sandstorm: 8, road_dust: 9, construction_dust: 10,
    };
    const modeId = modeMap[mode] ?? 0;
    const isFire = modeId <= 3;

    this.hasVolume = true;
    this.volumeLabel = '3D Ray-Marched Volume';

    const noiseTex = VfxEmitterInstance._getPyroVolumeTexture(THREE);
    const evalGlsl = VfxEmitterInstance._buildPyroEvalGlsl(modeId);
    const isSmokeOnlyLit = modeId >= 4 ? '1.0' : '0.0';
    const extFactor = (modeId === 0 || modeId === 3) ? '0.88' : modeId >= 8 ? '0.58' : (modeId === 6 || modeId === 7) ? '0.82' : '1.25';

    const geo = this._track(new THREE.BoxGeometry(1, 1, 1));
    const mat = this._track(new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.FrontSide,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: {
        uTime: { value: modeId === 3 ? 1.18 : 2.8 },
        uMode: { value: modeId },
        uNoiseTex: { value: noiseTex },
        uVolSize: { value: new THREE.Vector3(volW, volH, volD) },
        uInvModelMatrix: { value: new THREE.Matrix4() },
        uSpeed: { value: Number(p.speed) || 1.4 },
        uTurb: { value: Number(p.turbulence) || 1.2 },
        uDensity: { value: Number(p.opacity) || 1.1 },
        uSmoke: { value: p.smokeDensity !== undefined ? Number(p.smokeDensity) : 0.9 },
        uTemp: { value: p.temperature !== undefined ? Number(p.temperature) : 1.12 },
        uLife: { value: Math.max(0.8, Number(p.life) || 3.4) },
        uWind: { value: new THREE.Vector3(Number(p.windX) || -0.4, 0.0, Number(p.windZ) || 0.1) },
        uColorStart: { value: new THREE.Color(p.colorStart || '#d8d8d8') },
        uColorEnd: { value: new THREE.Color(p.colorEnd || '#3a3a3e') },
        uSunDir: { value: new THREE.Vector3(0.55, 0.78, 0.52).normalize() },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform sampler2D uNoiseTex;
        uniform vec3 uVolSize;
        uniform mat4 uInvModelMatrix;
        uniform float uSpeed;
        uniform float uTurb;
        uniform float uDensity;
        uniform float uSmoke;
        uniform float uTemp;
        uniform float uLife;
        uniform vec3 uWind;
        uniform vec3 uColorStart;
        uniform vec3 uColorEnd;
        uniform vec3 uSunDir;

        varying vec3 vWorldPos;

        // Hardware-interpolated 3D lookup from seamless 32^3 atlas (272x136, 8x4 grid of 34x34 bordered tiles)
        vec4 sampleVol(vec3 p) {
          vec3 u = fract(p) * 32.0;
          float z0 = floor(u.z);
          float z1 = mod(z0 + 1.0, 32.0);
          float zf = u.z - z0;
          vec2 t0 = vec2(mod(z0, 8.0), floor(z0 / 8.0)) * 34.0;
          vec2 t1 = vec2(mod(z1, 8.0), floor(z1 / 8.0)) * 34.0;
          vec2 lpx = u.xy + 1.5;
          vec4 s0 = texture2D(uNoiseTex, (t0 + lpx) / vec2(272.0, 136.0));
          vec4 s1 = texture2D(uNoiseTex, (t1 + lpx) / vec2(272.0, 136.0));
          return mix(s0, s1, zf);
        }

        vec3 blackbody(float t) {
          t = clamp(t, 0.0, 1.35);
          vec3 c0 = vec3(0.14, 0.015, 0.002);
          vec3 c1 = vec3(0.76, 0.12, 0.008);
          vec3 c2 = vec3(1.00, 0.35, 0.020);
          vec3 c3 = vec3(1.00, 0.70, 0.14);
          vec3 c4 = vec3(1.00, 0.94, 0.64);
          if (t < 0.28) return mix(c0, c1, t / 0.28);
          if (t < 0.60) return mix(c1, c2, (t - 0.28) / 0.32);
          if (t < 0.94) return mix(c2, c3, (t - 0.60) / 0.34);
          return mix(c3, c4, clamp((t - 0.94) / 0.38, 0.0, 1.0));
        }

        float segDist(vec3 p, vec3 a, vec3 b) {
          vec3 pa = p - a, ba = b - a;
          float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
          return length(pa - ba * h);
        }

        ${evalGlsl}

        void main() {
          vec3 camLocal = (uInvModelMatrix * vec4(cameraPosition, 1.0)).xyz;
          vec3 hitLocal = (uInvModelMatrix * vec4(vWorldPos, 1.0)).xyz;
          vec3 rd = normalize(hitLocal - camLocal);

          vec3 invRd = 1.0 / (rd + sign(rd + vec3(1e-7)) * 1e-6);
          vec3 t0s = (vec3(-0.5) - camLocal) * invRd;
          vec3 t1s = (vec3( 0.5) - camLocal) * invRd;
          vec3 tminV = min(t0s, t1s);
          vec3 tmaxV = max(t0s, t1s);
          float tEnter = max(max(tminV.x, tminV.y), max(tminV.z, 0.0));
          float tExit  = min(min(tmaxV.x, tmaxV.y), tmaxV.z);
          if (tExit <= tEnter) discard;

          float segLen = tExit - tEnter;
          float dt = segLen / 28.0;
          float jitter = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
          float t = tEnter + dt * jitter;

          vec3 accumRGB = vec3(0.0);
          float trans = 1.0;
          float stepMeters = dt * (uVolSize.x + uVolSize.y + uVolSize.z) * 0.333;

          for (int i = 0; i < 28; i++) {
            vec3 p = camLocal + rd * t;
            ${modeId === 0 ? `
            vec3 pmLog = vec3(p.x * uVolSize.x, (p.y + 0.5) * uVolSize.y, p.z * uVolSize.z);
            if (segDist(pmLog, vec3(-0.22, 0.14, 0.0), vec3(0.46, 1.72, 0.0)) < 0.115 && pmLog.y > 0.06 && pmLog.y < 1.78) break;
            ` : ''}

            float lightHint = 0.6;
            vec2 fs = evalField(p, lightHint);
            float heat = fs.x;
            float smoke = fs.y;

            if (heat > 0.015 || smoke > 0.008) {
              float smokeExt = smoke * uDensity * stepMeters * ${extFactor};
              float fireExt  = heat  * uDensity * stepMeters * ${isSmokeOnlyLit === '1.0' ? '0.0' : '1.65'};
              float ext = smokeExt + fireExt;
              float alphaStep = 1.0 - exp(-ext);

              vec3 darkSoot = vec3(0.105, 0.092, 0.084);
              vec3 warmSoot = vec3(0.25, 0.21, 0.185);
              vec3 smAlbedo = ${isSmokeOnlyLit} > 0.5
                ? mix(uColorEnd, uColorStart, lightHint)
                : mix(darkSoot, warmSoot, lightHint * 0.85) + vec3(0.68, 0.24, 0.03) * clamp(heat * 0.38, 0.0, 0.42);

              // Physically bounded blackbody emission: vivid tangerine-orange outer tongues, luminous cream-gold core pockets
              vec3 fireEmit = ${isSmokeOnlyLit === '1.0' ? 'vec3(0.0)' : 'blackbody(heat * 0.94) * (0.55 + pow(max(heat, 0.0), 1.25) * 1.45)'};
              float wSmoke = smokeExt / max(ext, 0.0001);
              float wFire = fireExt / max(ext, 0.0001);
              vec3 stepCol = smAlbedo * wSmoke * alphaStep + fireEmit * max(wFire, 0.28) * alphaStep;

              accumRGB += trans * stepCol;
              trans *= (1.0 - alphaStep);
              if (trans < 0.018) { trans = 0.0; break; }
            }
            t += dt;
          }

          float outAlpha = clamp(1.0 - trans, 0.0, 1.0);
          if (outAlpha < 0.004) discard;
          accumRGB = accumRGB / (1.0 + accumRGB * 0.26);
          gl_FragColor = vec4(accumRGB, outAlpha);
        }
      `,
    }));

    const mesh = this._track(new THREE.Mesh(geo, mat));
    mesh.scale.set(volW, volH, volD);
    mesh.position.set(px, py + offY + volH * 0.5, pz);
    mesh.renderOrder = 8;
    mesh.frustumCulled = false;

    const invMat = this._invMat;
    const localCam = this._localCam;
    mesh.onBeforeRender = (_r, _s, cam) => {
      mesh.updateMatrixWorld();
      invMat.copy(mesh.matrixWorld).invert();
      mat.uniforms.uInvModelMatrix.value.copy(invMat);
      localCam.copy(cam.position).applyMatrix4(invMat);
      const inside = Math.abs(localCam.x) < 0.505 && Math.abs(localCam.y) < 0.505 && Math.abs(localCam.z) < 0.505;
      const desiredSide = inside ? THREE.BackSide : THREE.FrontSide;
      if (mat.side !== desiredSide) {
        mat.side = desiredSide;
        mat.needsUpdate = true;
      }
    };

    this._pyroMesh = mesh;
    this._pyroMat = mat;
    this._shaderMats.push(mat);
    this.group.add(mesh);

    if (isFire) {
      const baseInt = Number(p.lightIntensity) || 3.2;
      const pl = new THREE.PointLight(0xff8c32, baseInt, 16, 1.65);
      pl.position.set(px, py + offY + (mode === 'torch' ? 0.55 : mode === 'fireball' ? 1.8 : 1.25), pz + 0.35);
      pl.userData.__baseIntensity = baseInt;
      this._pyroLight = pl;
      this.group.add(pl);
    }

    const compN = Math.max(0, Math.min(28000, Math.round(Number(p.particleCount) || 0)));
    this.count = compN;
    if (compN > 0 && (isFire || modeId >= 8)) {
      this._buildPyroCompanionParticles(compN, isFire ? 'ember' : 'grit', { px, py: py + offY, pz, volW, volH, volD, modeId });
    }
  }

  _buildPyroCompanionParticles(n, kind, cfg) {
    const THREE = this.THREE;
    const p = this.params;
    const origins = new Float32Array(n * 3);
    const meta = new Float32Array(n * 4); // phase, life, sizeSeed, role
    for (let i = 0; i < n; i++) {
      const i3 = i * 3, i4 = i * 4;
      if (kind === 'ember') {
        const a = Math.random() * Math.PI * 2;
        const r = (Number(p.spawnRadius) || 0.35) * Math.sqrt(Math.random());
        origins[i3] = Math.cos(a) * r + (cfg.modeId === 0 ? 0.14 : 0);
        origins[i3 + 1] = cfg.modeId === 0 ? (0.45 + Math.random() * 1.15) : (0.1 + Math.random() * 0.4);
        origins[i3 + 2] = Math.sin(a) * r;
      } else {
        origins[i3] = (Math.random() - 0.5) * cfg.volW;
        origins[i3 + 1] = Math.random() * cfg.volH * 0.92;
        origins[i3 + 2] = (Math.random() - 0.5) * cfg.volD;
      }
      meta[i4] = Math.random();
      meta[i4 + 1] = Math.max(0.8, (Number(p.life) || 2.2) * (0.7 + Math.random() * 0.7));
      meta[i4 + 2] = Math.random();
      meta[i4 + 3] = Math.random();
    }

    const geo = this._track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(origins, 3));
    geo.setAttribute('aMeta', new THREE.BufferAttribute(meta, 4));

    const mat = this._track(new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: kind === 'ember' ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: {
        uTime: { value: 2.8 },
        uKind: { value: kind === 'ember' ? 0.0 : 1.0 },
        uSpeed: { value: Number(p.speed) || 1.8 },
        uTurb: { value: Number(p.turbulence) || 1.2 },
        uWind: { value: new THREE.Vector3(Number(p.windX) || -0.4, 0, Number(p.windZ) || 0.1) },
        uVolSize: { value: new THREE.Vector3(cfg.volW, cfg.volH, cfg.volD) },
        uColA: { value: new THREE.Color(kind === 'ember' ? '#fff2b0' : (p.colorStart || '#d8b482')) },
        uColB: { value: new THREE.Color(kind === 'ember' ? '#ff4d00' : (p.colorEnd || '#9a7345')) },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      vertexShader: `
        attribute vec4 aMeta;
        uniform float uTime;
        uniform float uKind;
        uniform float uSpeed;
        uniform float uTurb;
        uniform vec3 uWind;
        uniform vec3 uVolSize;
        uniform float uPixelRatio;
        varying float vAgeN;
        varying float vSeed;
        void main() {
          float phase = aMeta.x;
          float life = aMeta.y;
          float seed = aMeta.z;
          float ageN = fract(uTime / life + phase);
          vec3 pos = position;
          if (uKind < 0.5) {
            float age = ageN * life;
            pos.y += age * (1.5 + uSpeed * 0.85 + seed * 1.1);
            pos.x += uWind.x * age * (0.95 + seed * 0.45) + sin(age * 4.5 + seed * 24.0) * 0.22 * uTurb;
            pos.z += uWind.z * age * (0.95 + seed * 0.45) + cos(age * 4.1 + seed * 19.0) * 0.22 * uTurb;
          } else {
            vec3 halfV = uVolSize * 0.5;
            pos.x = mod(pos.x + uWind.x * uTime * (1.2 + seed * 0.8) + halfV.x, uVolSize.x) - halfV.x;
            pos.z = mod(pos.z + uWind.z * uTime * (1.2 + seed * 0.8) + halfV.z, uVolSize.z) - halfV.z;
            pos.y += sin(uTime * 2.2 + seed * 31.0) * 0.28 * uTurb;
          }
          vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mvPos;
          float basePx = uKind < 0.5 ? (0.85 + seed * 1.45) : (1.1 + seed * 1.6);
          float persp = clamp(7.5 / max(1.0, -mvPos.z), 0.45, 2.1);
          gl_PointSize = clamp(basePx * persp * uPixelRatio, 1.0, 4.0);
          vAgeN = ageN;
          vSeed = seed;
        }
      `,
      fragmentShader: `
        uniform float uKind;
        uniform vec3 uColA;
        uniform vec3 uColB;
        varying float vAgeN;
        varying float vSeed;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float r2 = dot(uv, uv);
          if (r2 > 0.25) discard;
          float d = sqrt(r2) * 2.0;
          float shape = pow(1.0 - d, uKind < 0.5 ? 2.4 : 1.4);
          float fade = uKind < 0.5
            ? smoothstep(0.0, 0.08, vAgeN) * (1.0 - smoothstep(0.50, 1.0, vAgeN))
            : 0.48;
          vec3 col = mix(uColA, uColB, clamp(vAgeN * 1.25, 0.0, 1.0));
          float alpha = shape * fade * (uKind < 0.5 ? (0.42 + 0.30 * sin(vSeed * 40.0 + vAgeN * 18.0)) : 0.65);
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    }));

    const pts = this._track(new THREE.Points(geo, mat));
    pts.position.set(cfg.px, cfg.py, cfg.pz);
    pts.frustumCulled = false;
    pts.renderOrder = 9;
    this.points = pts;
    this._companionMat = mat;
    this._shaderMats.push(mat);
    this.group.add(pts);
  }

  // ---- Solver 2: 32K-65K GPU WebGL Houdini FLIP + POP Replicator Micro-Particle Fluid Solver ----
  _buildGpuFlipParticles() {
    const THREE = this.THREE;
    const p = this.params;
    const ps = this.parentSpec;
    const mode = this.preset.flipMode || 'geyser'; // 'geyser' | 'fountain' | 'waterfall' | 'splash_mist'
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
    const meta = new Float32Array(n * 4);
    const filInfo = new Float32Array(n * 4);

    const spd = Math.max(1.0, Number(p.speed) || 10.0);
    const spr = Math.max(0.05, Number(p.spread) || 0.4);
    const baseLife = Math.max(0.5, Number(p.life) || 1.9);
    const offY = Number(p.offsetY) ?? (mode === 'fountain' ? 2.02 : mode === 'waterfall' ? 3.52 : 0.12);
    const arcs = Math.max(4, Math.min(12, Math.round(Number(p.jetArcs) || 6)));
    const spawnR = Math.max(0.08, Number(p.spawnRadius) || 0.45);
    const wfWidth = Math.max(1.8, Number(ps.width) || 3.8);

    const numFilaments = 380;
    const filaments = [];
    for (let f = 0; f < numFilaments; f++) {
      const u = Math.random(), v = Math.random(), w = Math.random();
      const ang = u * Math.PI * 2;
      let ox = 0, oy = offY, oz = 0;
      let vx = 0, vy = spd, vz = 0;
      let life = baseLife * (0.72 + v * 0.56);

      if (mode === 'geyser') {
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
        const groupPick = f % (arcs + 4);
        if (groupPick < arcs) {
          const jetAng = (groupPick / arcs) * Math.PI * 2 + (Math.random() - 0.5) * 0.08;
          ox = Math.cos(jetAng) * 0.09;
          oz = Math.sin(jetAng) * 0.09;
          oy = offY;
          const outSpd = spd * (0.28 + spr * 0.34) * (0.9 + Math.random() * 0.2);
          vx = Math.cos(jetAng) * outSpd;
          vz = Math.sin(jetAng) * outSpd;
          vy = spd * (0.86 + Math.random() * 0.22);
        } else if (groupPick < arcs + 2) {
          const r = 0.07 * Math.sqrt(w);
          ox = Math.cos(ang) * r;
          oz = Math.sin(ang) * r;
          oy = offY + 0.02;
          vx = Math.cos(ang) * spd * 0.09 * Math.random();
          vz = Math.sin(ang) * spd * 0.09 * Math.random();
          vy = spd * (1.05 + Math.random() * 0.32);
        } else {
          ox = Math.cos(ang) * 1.07;
          oz = Math.sin(ang) * 1.07;
          oy = 1.66;
          vx = Math.cos(ang) * (0.42 + Math.random() * 0.25);
          vz = Math.sin(ang) * (0.42 + Math.random() * 0.25);
          vy = -0.3 - Math.random() * 0.6;
          life = baseLife * 0.65;
        }
      } else if (mode === 'splash_mist') {
        const r = spawnR * Math.sqrt(w);
        ox = Math.cos(ang) * r;
        oz = Math.sin(ang) * r;
        oy = offY + Math.random() * 0.08;
        const out = spd * (0.35 + spr * 0.55) * (0.5 + Math.random() * 0.8);
        vx = Math.cos(ang) * out;
        vz = Math.sin(ang) * out;
        vy = spd * (0.42 + Math.random() * 0.62);
        life = baseLife * (0.55 + Math.random() * 0.6);
      } else {
        // Waterfall Cascade plunging from sculpted cliff ledge at z ~ -0.35 forward into basin
        ox = (u - 0.5) * Math.min(3.5, wfWidth);
        oz = -0.35 + (v - 0.5) * 0.35;
        oy = offY;
        vx = (Math.random() - 0.5) * 0.35;
        vz = spd * (0.48 + Math.random() * 0.28);
        vy = -spd * (0.05 + Math.random() * 0.25);
      }
      filaments.push({ ox, oy, oz, vx, vy, vz, life, phase: Math.random(), id: f / numFilaments });
    }

    for (let i = 0; i < n; i++) {
      const fil = filaments[i % numFilaments];
      const i3 = i * 3, i4 = i * 4;
      const rPick = Math.random();
      const role = rPick < 0.36 ? 0.0 : rPick < 0.68 ? 1.0 : rPick < 0.92 ? 2.0 : 3.0;
      const spreadScale = role === 0 ? 0.09 : role === 1 ? 0.22 : role === 2 ? 0.44 : 0.62;
      const g1 = (Math.random() + Math.random() - 1.0) * spreadScale;
      const g2 = (Math.random() + Math.random() - 1.0) * spreadScale;
      const g3 = (Math.random() + Math.random() - 1.0) * spreadScale;

      origins[i3] = fil.ox;
      origins[i3 + 1] = fil.oy;
      origins[i3 + 2] = fil.oz;

      const vJit = role === 2 ? 0.22 : role === 3 ? 0.28 : 0.08;
      vels[i3] = fil.vx * (1.0 + (Math.random() - 0.5) * vJit) + g1 * 1.4;
      vels[i3 + 1] = fil.vy * (1.0 + (Math.random() - 0.5) * vJit) + g2 * 0.8;
      vels[i3 + 2] = fil.vz * (1.0 + (Math.random() - 0.5) * vJit) + g3 * 1.4;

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

    const geo = this._track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(origins, 3));
    geo.setAttribute('aVel', new THREE.BufferAttribute(vels, 3));
    geo.setAttribute('aMeta', new THREE.BufferAttribute(meta, 4));
    geo.setAttribute('aFil', new THREE.BufferAttribute(filInfo, 4));

    const floorY = mode === 'fountain' ? 0.60 : mode === 'waterfall' ? 0.18 : 0.02;
    const mat = this._track(new THREE.ShaderMaterial({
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
        attribute vec4 aMeta;
        attribute vec4 aFil;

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

          float d = max(0.08, uDrag * (role > 2.5 ? 1.55 : role > 1.5 ? 1.25 : 0.9));
          float dragT = (1.0 - exp(-d * age)) / d;

          vec3 pos = position + aVel * dragT + uWind * (age * age * 0.35);
          pos.y -= 0.5 * uGravity * age * age;

          float curlGrow = smoothstep(0.02, 0.45, ageN) * (0.28 + ageN * 0.85);
          float roleCurl = role < 0.5 ? 0.55 : role < 1.5 ? 1.05 : role < 2.5 ? 1.35 : 1.7;
          vec3 cVec = curlField(pos * 0.65 + vec3(aFil.w * 7.3), uTime);
          pos += cVec * (uTurb * 0.42 * curlGrow * roleCurl);
          pos += aFil.xyz * (0.35 + ageN * 1.65);

          vec3 instVel = aVel * exp(-d * age) + vec3(0.0, -uGravity * age, 0.0);

          float splash = 0.0;
          if (pos.y < uFloorY) {
            float overT = clamp((uFloorY - pos.y) / max(1.0, abs(instVel.y) + 2.0), 0.0, 1.0);
            vec2 radDir = normalize(pos.xz + vec2(0.0001, 0.0002));
            float splashDist = overT * (1.8 + seed * 2.8) * (role > 1.5 ? 1.35 : 1.0);
            pos.xz += radDir * splashDist;
            pos.y = uFloorY + abs(sin(overT * 3.14159)) * (0.22 + seed * 0.48) * (1.0 - overT * 0.55);
            splash = smoothstep(0.0, 0.15, overT);
          }

          vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mvPos;

          float basePx = role < 0.5 ? (2.6 + seed * 2.2)
                       : role < 1.5 ? (2.0 + seed * 2.0)
                       : role < 2.5 ? (1.1 + seed * 1.3)
                       : (14.0 + seed * 16.0);
          float persp = clamp(8.5 / max(1.2, -mvPos.z), 0.35, 3.2);
          gl_PointSize = clamp(basePx * persp * uSizeScale * uPixelRatio, 1.0, 44.0);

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
          float r = sqrt(r2) * 2.0;

          float shape = vRole < 0.5 ? smoothstep(1.0, 0.18, r)
                      : vRole < 1.5 ? smoothstep(1.0, 0.12, r)
                      : vRole < 2.5 ? smoothstep(1.0, 0.05, r)
                      : pow(1.0 - r, 2.4);

          float lifeFade = smoothstep(0.0, 0.06, vAgeNorm) * (1.0 - smoothstep(0.72, 1.0, vAgeNorm));

          // Realistic Whitewater with subtle aqua-turquoise subsurface scattering in dense fluid cores
          vec3 sssDeep = vec3(0.20, 0.56, 0.72);
          vec3 shadowCol = vec3(0.42, 0.60, 0.74);
          vec3 litWaterCol = vec3(0.84, 0.94, 0.99);
          vec3 pureFoam = vec3(0.985, 0.995, 1.0);
          vec3 coreTint = mix(sssDeep, shadowCol, vLight);
          vec3 realCol = mix(coreTint, litWaterCol, clamp(vLight * 0.78 + 0.22 + (vRole > 0.5 ? 0.18 : 0.0), 0.0, 1.0));
          realCol = mix(realCol, pureFoam, clamp(vSpeedNorm * 0.52 + vSplash * 0.72 + (vRole > 1.5 ? 0.35 : 0.0), 0.0, 1.0));
          realCol += vec3(0.22) * smoothstep(0.45, 0.0, r) * (vRole < 2.5 ? 1.0 : 0.0);

          vec3 flipDeep = vec3(0.03, 0.16, 0.88);
          vec3 flipMid  = vec3(0.06, 0.62, 0.98);
          vec3 flipFast = vec3(0.62, 0.95, 1.0);
          vec3 velCol = mix(flipDeep, flipMid, smoothstep(0.08, 0.55, vSpeedNorm + vAgeNorm * 0.25));
          velCol = mix(velCol, flipFast, smoothstep(0.5, 0.95, vSpeedNorm + (vRole > 1.5 ? 0.35 : 0.0)));

          vec3 col = mix(realCol, velCol, uVelocityPreview);

          float roleAlpha = vRole < 0.5 ? 0.60
                          : vRole < 1.5 ? 0.50
                          : vRole < 2.5 ? 0.78
                          : 0.085;
          float alpha = shape * lifeFade * roleAlpha * uOpacity;
          if (alpha < 0.008) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    }));

    this.points = this._track(new THREE.Points(geo, mat));
    this.points.position.set(px, py, pz);
    this.points.scale.set(sx, sy, sz);
    this.points.frustumCulled = false;
    this._flipMat = mat;
    this._shaderMats.push(mat);
    this.group.add(this.points);
  }

  // ---- Solver 3: Analytical 28-Drop Interfering Wave-Packet Wet Puddle Surface + 5K Crown Splashes ----
  _buildGpuPuddles() {
    const THREE = this.THREE;
    const p = this.params;
    const ps = this.parentSpec;
    const px = Number(ps.position?.[0]) || 0;
    const py = Number(ps.position?.[1]) || 0;
    const pz = Number(ps.position?.[2]) || 0;
    const offY = Number(p.offsetY) || 0.02;

    let geo;
    let spanX = 8.0, spanZ = 8.0;
    if (ps.type === 'geometry' && ps.shape === 'rectangle') {
      spanX = Math.max(2.0, Number(ps.width) || 8.0);
      spanZ = Math.max(2.0, Number(ps.depth) || 8.0);
      geo = new THREE.PlaneGeometry(spanX, spanZ, 1, 1);
      geo.rotateX(-Math.PI / 2);
    } else if (ps.type === 'geometry' && ps.shape === 'freedraw' && Array.isArray(ps.polygon) && ps.polygon.length >= 3) {
      const sh = new THREE.Shape(ps.polygon.map(pt => new THREE.Vector2(pt[0], -pt[1])));
      geo = new THREE.ShapeGeometry(sh);
      geo.rotateX(-Math.PI / 2);
    } else {
      const r = Math.max(2.0, Number(ps.radius) || Number(p.spawnRadius) || 4.2);
      spanX = spanZ = r * 2.0;
      geo = new THREE.CircleGeometry(r, 48);
      geo.rotateX(-Math.PI / 2);
    }
    this._track(geo);

    const mat = this._track(new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 2.0 },
        uOpacity: { value: Number(p.opacity) || 0.92 },
        uSpan: { value: new THREE.Vector2(spanX, spanZ) },
        uColA: { value: new THREE.Color(p.colorStart || '#d8eeff') },
      },
      vertexShader: `
        varying vec3 vWPos;
        varying vec2 vLocalXZ;
        void main() {
          vLocalXZ = position.xz;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uOpacity;
        uniform vec2 uSpan;
        uniform vec3 uColA;
        varying vec3 vWPos;
        varying vec2 vLocalXZ;

        float hash21(vec2 p) {
          p = fract(p * vec2(234.34, 435.345));
          p += dot(p, p + 34.23);
          return fract(p.x * p.y);
        }
        float noise2(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
            mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }

        void main() {
          vec2 uv = vLocalXZ / max(uSpan, vec2(1.0));
          float edge = smoothstep(0.5, 0.25, max(abs(uv.x), abs(uv.y)));
          // Organic puddle mask + damp rim
          float n1 = noise2(vLocalXZ * 0.72 + 1.3);
          float n2 = noise2(vLocalXZ * 1.65 - 2.7);
          float pMask = n1 * 0.7 + n2 * 0.3;
          float puddle = smoothstep(0.32, 0.48, pMask) * edge;
          float damp = smoothstep(0.20, 0.44, pMask) * edge;
          if (damp < 0.02) discard;

          // Sum 28 deterministic expanding concentric raindrop wave packets
          vec2 grad = vec2(0.0);
          float ringFoam = 0.0;
          for (int i = 0; i < 28; i++) {
            float fi = float(i);
            float period = 0.85 + hash21(vec2(fi, 3.1)) * 0.9;
            float age = fract(uTime / period + hash21(vec2(fi, 7.7)));
            float cycle = floor(uTime / period + hash21(vec2(fi, 7.7)));
            vec2 dp = (vec2(hash21(vec2(fi, cycle + 1.3)), hash21(vec2(fi, cycle + 9.4))) - 0.5) * uSpan * 0.82;
            vec2 diff = vLocalXZ - dp;
            float d = length(diff);
            float front = age * 1.45;
            float band = exp(-pow((d - front) / 0.14, 2.0));
            float env = (1.0 - age) * exp(-d * 1.15);
            float w = sin((d - front) * 34.0) * band * env;
            grad += (diff / max(d, 0.001)) * w * 1.85;
            ringFoam += band * env * (0.55 + 0.45 * smoothstep(0.08, 0.0, d));
          }

          vec3 N = normalize(vec3(-grad.x, 1.0, -grad.y));
          vec3 V = normalize(cameraPosition - vWPos);
          vec3 L = normalize(vec3(0.55, 0.82, 0.52));
          vec3 H = normalize(L + V);
          float fres = pow(1.0 - max(dot(N, V), 0.0), 3.2);
          float spec = pow(max(dot(N, H), 0.0), 92.0) * 1.6;

          vec3 dampCol = vec3(0.07, 0.09, 0.12);
          vec3 skyRefl = mix(vec3(0.32, 0.44, 0.58), vec3(0.76, 0.88, 0.98), clamp(N.y * 0.5 + fres * 0.7, 0.0, 1.0));
          vec3 waterCol = mix(vec3(0.06, 0.14, 0.22), skyRefl, clamp(0.28 + fres * 0.72, 0.0, 1.0));
          waterCol += uColA * clamp(ringFoam * 0.95, 0.0, 1.0);
          waterCol += vec3(1.0, 0.98, 0.95) * spec;

          vec3 col = mix(dampCol, waterCol, puddle);
          float alpha = clamp((damp * 0.45 + puddle * (0.48 + fres * 0.38 + ringFoam * 0.35)) * uOpacity, 0.0, 0.95);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    }));

    const mesh = this._track(new THREE.Mesh(geo, mat));
    mesh.position.set(px, py + offY, pz);
    mesh.renderOrder = 3;
    this._puddleMat = mat;
    this._shaderMats.push(mat);
    this.group.add(mesh);

    // Companion 5K GPU crown-splash micro-droplets popping off the puddles
    const splN = Math.max(500, Math.min(10000, Math.round(Number(p.particleCount) || 5000)));
    this.count = splN;
    this.hasVolume = true;
    this.volumeLabel = 'Wave-Packet Puddle';
    this._buildGroundSplashParticles(splN, spanX * 0.88, spanZ * 0.88, px, py + offY, pz);
  }

  _buildGroundSplashParticles(n, w, d, px, py, pz) {
    const THREE = this.THREE;
    const pos = new Float32Array(n * 3);
    const meta = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const i3 = i * 3, i4 = i * 4;
      pos[i3] = (Math.random() - 0.5) * w;
      pos[i3 + 1] = 0.01;
      pos[i3 + 2] = (Math.random() - 0.5) * d;
      meta[i4] = Math.random(); // phase
      meta[i4 + 1] = 0.25 + Math.random() * 0.35; // life
      meta[i4 + 2] = Math.random() * Math.PI * 2; // radial angle
      meta[i4 + 3] = Math.random(); // speed seed
    }
    const geo = this._track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aMeta', new THREE.BufferAttribute(meta, 4));
    const mat = this._track(new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 1.0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      vertexShader: `
        attribute vec4 aMeta;
        uniform float uTime;
        uniform float uPixelRatio;
        varying float vA;
        void main() {
          float ageN = fract(uTime / aMeta.y + aMeta.x);
          float rSpd = 0.28 + aMeta.w * 0.55;
          float ang = aMeta.z;
          vec3 p = position;
          p.x += cos(ang) * rSpd * ageN;
          p.z += sin(ang) * rSpd * ageN;
          p.y += (1.1 + aMeta.w * 1.1) * ageN * (1.0 - ageN) * 0.85;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp((1.6 + aMeta.w * 1.5) * (6.0 / max(1.0, -mv.z)) * uPixelRatio, 1.0, 5.0);
          vA = (1.0 - ageN) * smoothstep(0.0, 0.12, ageN);
        }
      `,
      fragmentShader: `
        varying float vA;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float r2 = dot(uv, uv);
          if (r2 > 0.25) discard;
          gl_FragColor = vec4(vec3(0.84, 0.94, 1.0), (1.0 - r2 * 4.0) * vA * 0.85);
        }
      `,
    }));
    const pts = this._track(new THREE.Points(geo, mat));
    pts.position.set(px, py, pz);
    pts.frustumCulled = false;
    this.points = pts;
    this._splashMat = mat;
    this._shaderMats.push(mat);
    this.group.add(pts);
  }

  // ---- Solver 4: GPU Instanced Velocity-Aligned Motion-Blurred Ribbons (Rain / Drizzle / Bouncing Sparks) ----
  _buildGpuStreaks() {
    const THREE = this.THREE;
    const p = this.params;
    const ps = this.parentSpec;
    const mode = this.preset.streakMode || 'rain'; // 'rain' | 'drizzle' | 'sparks'
    const isSparks = mode === 'sparks';
    const n = Math.max(400, Math.min(28000, Math.round(Number(p.particleCount) || (isSparks ? 10000 : 18000))));
    this.count = n;

    // 4-vertex quad ribbon instanced N times
    const base = new THREE.PlaneGeometry(1, 1);
    const geo = this._track(new THREE.InstancedBufferGeometry());
    geo.index = base.index;
    geo.setAttribute('position', base.attributes.position);
    geo.setAttribute('uv', base.attributes.uv);
    base.dispose();

    const origins = new Float32Array(n * 3);
    const vels = new Float32Array(n * 3);
    const meta = new Float32Array(n * 4);

    const px = Number(ps.position?.[0]) || 0;
    const py = Number(ps.position?.[1]) || 0;
    const pz = Number(ps.position?.[2]) || 0;
    const offY = Number(p.offsetY) || 0;
    const spd = Math.max(1.0, Number(p.speed) || 12.0);
    const spr = Number(p.spread) || 0.8;
    const life = Math.max(0.3, Number(p.life) || 1.2);
    const fw = Number(p.frustumWidth) || Number(ps.width) || 26;
    const fh = Number(p.frustumHeight) || 16;
    const fd = Number(p.frustumDepth) || Number(ps.depth) || 24;

    for (let i = 0; i < n; i++) {
      const i3 = i * 3, i4 = i * 4;
      if (isSparks) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * (Number(p.spawnRadius) || 0.18);
        origins[i3] = px + Math.cos(a) * r;
        origins[i3 + 1] = py + offY;
        origins[i3 + 2] = pz + Math.sin(a) * r;
        const elev = (Math.random() - 0.18) * 1.15;
        const vMag = spd * (0.45 + Math.random() * 0.85);
        vels[i3] = Math.cos(a) * Math.cos(elev) * vMag * spr;
        vels[i3 + 1] = Math.sin(elev) * vMag + spd * 0.32;
        vels[i3 + 2] = Math.sin(a) * Math.cos(elev) * vMag * spr;
      } else {
        origins[i3] = Math.random() * fw;
        origins[i3 + 1] = Math.random() * fh;
        origins[i3 + 2] = Math.random() * fd;
        vels[i3] = (Number(p.windX) || 2.5) + (Math.random() - 0.5) * 0.6;
        vels[i3 + 1] = -spd * (0.85 + Math.random() * 0.32);
        vels[i3 + 2] = (Number(p.windZ) || 0.8) + (Math.random() - 0.5) * 0.6;
      }
      meta[i4] = Math.random();
      meta[i4 + 1] = life * (0.7 + Math.random() * 0.6);
      meta[i4 + 2] = Math.random();
      meta[i4 + 3] = mode === 'drizzle' ? 0.6 : 1.0;
    }

    geo.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(origins, 3));
    geo.setAttribute('aVel', new THREE.InstancedBufferAttribute(vels, 3));
    geo.setAttribute('aMeta', new THREE.InstancedBufferAttribute(meta, 4));
    geo.instanceCount = n;

    const mat = this._track(new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: isSparks ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: {
        uTime: { value: 2.0 },
        uMode: { value: isSparks ? 1.0 : 0.0 },
        uGravity: { value: Number(p.gravity) || 11.8 },
        uFloorY: { value: py + 0.02 },
        uBox: { value: new THREE.Vector3(fw, fh, fd) },
        uCenter: { value: new THREE.Vector3(px, py + fh * 0.5, pz) },
        uSize: { value: Number(p.size) || 1.0 },
        uOpacity: { value: Number(p.opacity) || (isSparks ? 0.98 : 0.56) },
        uColA: { value: new THREE.Color(p.colorStart || (isSparks ? '#fff9e0' : '#dceeff')) },
        uColB: { value: new THREE.Color(p.colorEnd || (isSparks ? '#ff6a00' : '#8cb8de')) },
      },
      vertexShader: `
        attribute vec3 aOrigin;
        attribute vec3 aVel;
        attribute vec4 aMeta;
        uniform float uTime;
        uniform float uMode;
        uniform float uGravity;
        uniform float uFloorY;
        uniform vec3 uBox;
        uniform vec3 uCenter;
        uniform float uSize;
        varying vec2 vUv;
        varying float vAgeN;
        varying float vSeed;
        void main() {
          vUv = uv;
          float phase = aMeta.x;
          float life = aMeta.y;
          float seed = aMeta.z;
          float wScale = aMeta.w;
          float ageN = fract(uTime / life + phase);
          float age = ageN * life;

          vec3 wp;
          vec3 instVel = aVel;

          if (uMode > 0.5) {
            // Ballistic sparks with analytical 2-bounce floor restitution
            wp = aOrigin + aVel * age;
            wp.y -= 0.5 * uGravity * age * age;
            instVel.y -= uGravity * age;
            if (wp.y < uFloorY) {
              float over = uFloorY - wp.y;
              float b = abs(sin(over * 3.8 + seed * 2.0)) * exp(-over * 0.65);
              wp.y = uFloorY + b * (0.28 + seed * 0.42);
              instVel.y = abs(instVel.y) * 0.32;
            }
          } else {
            // Wrapped rain streaks inside box around camera target / center
            vec3 raw = aOrigin + aVel * uTime;
            vec3 wrapped = mod(raw, uBox);
            wp = uCenter - uBox * 0.5 + wrapped;
            if (wp.y < uFloorY) wp.y += uBox.y;
          }

          vec3 viewDir = normalize(cameraPosition - wp);
          vec3 velDir = normalize(instVel + vec3(0.0001));
          vec3 side = normalize(cross(viewDir, velDir));

          float len = (uMode > 0.5 ? (0.14 + length(instVel) * 0.032) : (0.38 + seed * 0.42) * wScale) * uSize;
          float wid = (uMode > 0.5 ? (0.014 + seed * 0.016) : (0.012 + seed * 0.012) * wScale) * uSize;

          vec3 worldVert = wp + side * (position.x * wid) + velDir * (position.y * len);
          gl_Position = projectionMatrix * viewMatrix * vec4(worldVert, 1.0);
          vAgeN = ageN;
          vSeed = seed;
        }
      `,
      fragmentShader: `
        uniform float uMode;
        uniform float uOpacity;
        uniform vec3 uColA;
        uniform vec3 uColB;
        varying vec2 vUv;
        varying float vAgeN;
        varying float vSeed;
        void main() {
          float along = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.75, 1.0, vUv.y));
          float across = 1.0 - abs(vUv.x - 0.5) * 2.0;
          across = pow(max(across, 0.0), 1.8);
          vec3 col = mix(uColA, uColB, uMode > 0.5 ? clamp(vAgeN * 1.15, 0.0, 1.0) : vUv.y);
          float lifeFade = uMode > 0.5 ? (1.0 - smoothstep(0.62, 1.0, vAgeN)) : 1.0;
          float alpha = along * across * lifeFade * uOpacity;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    }));

    const mesh = this._track(new THREE.Mesh(geo, mat));
    mesh.frustumCulled = false;
    this.points = mesh;
    this._streakMat = mat;
    this._shaderMats.push(mat);
    this.group.add(mesh);

    if (!isSparks) {
      this._buildGroundSplashParticles(3500, fw * 0.72, fd * 0.72, px, py + 0.02, pz);
    }
  }

  // ---- Solver 5: GPU Instanced Real 3D Tumbling Botanical Leaves, Petals & Faceted Rock Debris ----
  _buildGpuInstanced3D() {
    const THREE = this.THREE;
    const p = this.params;
    const ps = this.parentSpec;
    const mode = this.preset.instMode || 'leaf'; // 'leaf' | 'petal' | 'debris'
    const isDebris = mode === 'debris';
    const n = Math.max(200, Math.min(8000, Math.round(Number(p.particleCount) || (isDebris ? 2400 : 4000))));
    this.count = n;

    // Build real 3D base geometry
    let srcGeo;
    if (isDebris) {
      srcGeo = new THREE.IcosahedronGeometry(0.085, 0).toNonIndexed();
      const rp = srcGeo.attributes.position;
      for (let i = 0; i < rp.count; i++) {
        const vx = rp.getX(i), vy = rp.getY(i), vz = rp.getZ(i);
        const s = 0.75 + 0.45 * Math.sin(vx * 29 + vy * 37 + vz * 19);
        rp.setXYZ(i, vx * s, vy * s * 0.82, vz * s);
      }
      srcGeo.computeVertexNormals();
    } else {
      // Curved 3D arched leaf / petal blade with midrib crease
      const w = mode === 'petal' ? 0.065 : 0.095;
      const l = mode === 'petal' ? 0.11 : 0.16;
      srcGeo = new THREE.BufferGeometry();
      const verts = new Float32Array([
        0, 0, -l,       w, 0.025, -l * 0.15,  0, -0.012, 0,
        0, 0, -l,       0, -0.012, 0,        -w, 0.025, -l * 0.15,
        0, -0.012, 0,   w, 0.025, -l * 0.15,  w * 0.65, 0.018, l * 0.5,
        0, -0.012, 0,  -w * 0.65, 0.018, l * 0.5, -w, 0.025, -l * 0.15,
        0, -0.012, 0,   w * 0.65, 0.018, l * 0.5,  0, 0.006, l,
        0, -0.012, 0,   0, 0.006, l,         -w * 0.65, 0.018, l * 0.5,
      ]);
      srcGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
      srcGeo.computeVertexNormals();
    }

    const geo = this._track(new THREE.InstancedBufferGeometry());
    geo.setAttribute('position', srcGeo.attributes.position);
    geo.setAttribute('normal', srcGeo.attributes.normal);
    srcGeo.dispose();

    const origins = new Float32Array(n * 3);
    const meta = new Float32Array(n * 4);
    const tint = new Float32Array(n * 3);

    const px = Number(ps.position?.[0]) || 0;
    const py = Number(ps.position?.[1]) || 0;
    const pz = Number(ps.position?.[2]) || 0;
    const offY = Number(p.offsetY) || (isDebris ? 2.8 : 4.2);
    const sr = Number(p.spawnRadius) || (isDebris ? 1.1 : 3.8);
    const life = Math.max(0.8, Number(p.life) || 4.5);

    const cA = new THREE.Color(p.colorStart || '#e88b26');
    const cB = new THREE.Color(p.colorEnd || '#a62d14');
    const cGold = new THREE.Color('#f4c44e');
    const tmpC = new THREE.Color();

    for (let i = 0; i < n; i++) {
      const i3 = i * 3, i4 = i * 4;
      const a = Math.random() * Math.PI * 2;
      const r = sr * Math.sqrt(Math.random());
      origins[i3] = px + Math.cos(a) * r;
      origins[i3 + 1] = py + offY + (Math.random() - 0.5) * 0.9;
      origins[i3 + 2] = pz + Math.sin(a) * r;

      meta[i4] = Math.random(); // phase
      meta[i4 + 1] = life * (0.72 + Math.random() * 0.55); // life
      meta[i4 + 2] = Math.random(); // spin/flutter seed
      meta[i4 + 3] = 0.7 + Math.random() * 0.75; // size mult

      const mixT = Math.random();
      if (mode === 'leaf') {
        tmpC.copy(mixT < 0.35 ? cGold : cA).lerp(cB, Math.random() * 0.85);
      } else {
        tmpC.copy(cA).lerp(cB, mixT);
      }
      tint[i3] = tmpC.r; tint[i3 + 1] = tmpC.g; tint[i3 + 2] = tmpC.b;
    }

    geo.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(origins, 3));
    geo.setAttribute('aMeta', new THREE.InstancedBufferAttribute(meta, 4));
    geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 3));
    geo.instanceCount = n;

    const mat = this._track(new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 2.2 },
        uMode: { value: isDebris ? 1.0 : 0.0 },
        uFloorY: { value: py + 0.04 },
        uGravity: { value: Number(p.gravity) || (isDebris ? 13.5 : 0.85) },
        uWind: { value: new THREE.Vector3(Number(p.windX) || 1.2, 0, Number(p.windZ) || 0.4) },
        uTurb: { value: Number(p.turbulence) || 1.35 },
        uSize: { value: Number(p.size) || 1.0 },
        uSunDir: { value: new THREE.Vector3(0.55, 0.78, 0.52).normalize() },
      },
      vertexShader: `
        attribute vec3 aOrigin;
        attribute vec4 aMeta;
        attribute vec3 aTint;
        uniform float uTime;
        uniform float uMode;
        uniform float uFloorY;
        uniform float uGravity;
        uniform vec3 uWind;
        uniform float uTurb;
        uniform float uSize;
        varying vec3 vNrm;
        varying vec3 vCol;

        mat3 rotXYZ(vec3 e) {
          float cx = cos(e.x), sx = sin(e.x);
          float cy = cos(e.y), sy = sin(e.y);
          float cz = cos(e.z), sz = sin(e.z);
          return mat3(
            cy*cz, cz*sx*sy - cx*sz, cx*cz*sy + sx*sz,
            cy*sz, cx*cz + sx*sy*sz, cx*sy*sz - cz*sx,
            -sy,   cy*sx,            cx*cy
          );
        }

        void main() {
          float ageN = fract(uTime / aMeta.y + aMeta.x);
          float age = ageN * aMeta.y;
          float seed = aMeta.z;
          vec3 wp = aOrigin;
          vec3 eul;

          if (uMode > 0.5) {
            // Faceted tumbling rock debris with multi-bounce settling
            float ang = seed * 6.28318;
            float outSpd = 0.8 + seed * 2.2;
            wp.x += cos(ang) * outSpd * age;
            wp.z += sin(ang) * outSpd * age;
            wp.y -= 0.5 * uGravity * age * age;
            if (wp.y < uFloorY) {
              float over = uFloorY - wp.y;
              wp.y = uFloorY + abs(sin(over * 2.4 + seed)) * exp(-over * 0.7) * 0.35;
            }
            float spinDecay = wp.y <= uFloorY + 0.06 ? 0.35 : 1.0;
            eul = vec3(age * 4.5 * spinDecay + seed * 6.0, age * 3.8 * spinDecay + seed * 11.0, age * 2.7 * spinDecay);
          } else {
            // Fluttering tumbling leaves & petals settling gently on ground
            float fall = age * (0.68 + uGravity * 0.52 + seed * 0.25);
            wp.y = max(uFloorY, wp.y - fall);
            float moving = wp.y > uFloorY + 0.03 ? 1.0 : 0.0;
            wp.x += (uWind.x * age * 0.65 + sin(age * 2.6 + seed * 19.0) * 0.58 * uTurb) * (0.2 + 0.8 * moving);
            wp.z += (uWind.z * age * 0.65 + cos(age * 2.3 + seed * 23.0) * 0.58 * uTurb) * (0.2 + 0.8 * moving);
            eul = moving > 0.5
              ? vec3(age * (2.6 + seed * 2.4), age * (1.8 + seed * 1.9), sin(age * 3.8 + seed * 14.0) * 1.4)
              : vec3(0.0, seed * 6.28318, 0.0);
          }

          mat3 rMat = rotXYZ(eul);
          vec3 localV = rMat * (position * uSize * aMeta.w);
          vNrm = normalize(rMat * normal);
          vCol = aTint;
          gl_Position = projectionMatrix * viewMatrix * vec4(wp + localV, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        uniform float uMode;
        varying vec3 vNrm;
        varying vec3 vCol;
        void main() {
          vec3 n = gl_FrontFacing ? vNrm : -vNrm;
          float ndl = max(dot(n, uSunDir), 0.0);
          float backLit = max(dot(-n, uSunDir), 0.0) * (uMode < 0.5 ? 0.35 : 0.0);
          vec3 lit = vCol * (0.34 + ndl * 0.72 + backLit);
          gl_FragColor = vec4(lit, 1.0);
        }
      `,
    }));

    const mesh = this._track(new THREE.Mesh(geo, mat));
    mesh.frustumCulled = false;
    this.points = mesh;
    this._instMat = mat;
    this._shaderMats.push(mat);
    this.group.add(mesh);

    if (isDebris) {
      this._buildGroundSplashParticles(4000, sr * 2.4, sr * 2.4, px, py + 0.05, pz);
    }
  }

  // ---- Solver 6: High-Count GPU Field Micro-Particles + 3D Plasma Lightning Bolts + God-Rays ----
  _buildGpuFieldParticles() {
    const THREE = this.THREE;
    const p = this.params;
    const ps = this.parentSpec;
    const mode = this.preset.fieldMode || 'embers'; // 'embers' | 'bubbles' | 'snow' | 'sunbeam' | 'fireflies' | 'aura' | 'lightning'
    const n = Math.max(300, Math.min(35000, Math.round(Number(p.particleCount) || 10000)));
    this.count = n;

    const px = Number(ps.position?.[0]) || 0;
    const py = Number(ps.position?.[1]) || 0;
    const pz = Number(ps.position?.[2]) || 0;
    const offY = Number(p.offsetY) || 0;
    const sr = Number(p.spawnRadius) || 2.0;
    const fw = Number(p.frustumWidth) || 28;
    const fh = Number(p.frustumHeight) || 16;
    const fd = Number(p.frustumDepth) || 26;

    const origins = new Float32Array(n * 3);
    const meta = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const i3 = i * 3, i4 = i * 4;
      if (mode === 'snow' || mode === 'sunbeam') {
        origins[i3] = Math.random() * fw;
        origins[i3 + 1] = Math.random() * fh;
        origins[i3 + 2] = Math.random() * fd;
      } else if (mode === 'aura') {
        const strand = i % 2;
        const h = Math.random() * 4.2;
        const ang = h * 2.2 + strand * Math.PI + (Math.random() - 0.5) * 0.45;
        const r = sr * (0.75 + Math.random() * 0.5);
        origins[i3] = Math.cos(ang) * r;
        origins[i3 + 1] = h;
        origins[i3 + 2] = Math.sin(ang) * r;
      } else {
        const a = Math.random() * Math.PI * 2;
        const r = sr * Math.sqrt(Math.random());
        origins[i3] = Math.cos(a) * r;
        origins[i3 + 1] = mode === 'fireflies' ? (Math.random() * 3.0) : (Math.random() * 0.35);
        origins[i3 + 2] = Math.sin(a) * r;
      }
      meta[i4] = Math.random();
      meta[i4 + 1] = Math.max(0.4, (Number(p.life) || 2.4) * (0.7 + Math.random() * 0.65));
      meta[i4 + 2] = Math.random();
      meta[i4 + 3] = Math.random();
    }

    const modeIds = { embers: 0, bubbles: 1, snow: 2, sunbeam: 3, fireflies: 4, aura: 5, lightning: 6 };
    const mId = modeIds[mode] ?? 0;

    const geo = this._track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(origins, 3));
    geo.setAttribute('aMeta', new THREE.BufferAttribute(meta, 4));

    const mat = this._track(new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: (mode === 'snow' || mode === 'bubbles') ? THREE.NormalBlending : THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 2.5 },
        uMode: { value: mId },
        uSpeed: { value: Number(p.speed) || 2.0 },
        uTurb: { value: Number(p.turbulence) || 1.2 },
        uWind: { value: new THREE.Vector3(Number(p.windX) || 0, 0, Number(p.windZ) || 0) },
        uBox: { value: new THREE.Vector3(fw, fh, fd) },
        uSize: { value: Number(p.size) || 1.0 },
        uOpacity: { value: Number(p.opacity) || 0.9 },
        uColA: { value: new THREE.Color(p.colorStart || '#ffffff') },
        uColB: { value: new THREE.Color(p.colorEnd || '#3b82f6') },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      vertexShader: `
        attribute vec4 aMeta;
        uniform float uTime;
        uniform int uMode;
        uniform float uSpeed;
        uniform float uTurb;
        uniform vec3 uWind;
        uniform vec3 uBox;
        uniform float uSize;
        uniform float uPixelRatio;
        varying float vAgeN;
        varying float vSeed;
        void main() {
          float ageN = fract(uTime / aMeta.y + aMeta.x);
          float age = ageN * aMeta.y;
          float seed = aMeta.z;
          vec3 p = position;

          if (uMode == 0) {
            // Curl-advected blackbody embers
            p.y += age * (uSpeed + seed * 1.4);
            p.x += uWind.x * age + sin(age * 3.8 + seed * 22.0) * 0.35 * uTurb;
            p.z += uWind.z * age + cos(age * 3.5 + seed * 19.0) * 0.35 * uTurb;
          } else if (uMode == 1) {
            // Iridescent bubbles rising with wobble
            p.y += age * (uSpeed * 0.75 + seed * 0.65);
            p.x += sin(age * 2.4 + seed * 25.0) * 0.28 * uTurb + uWind.x * age * 0.25;
            p.z += cos(age * 2.1 + seed * 21.0) * 0.28 * uTurb + uWind.z * age * 0.25;
          } else if (uMode == 2) {
            // 22K SDF snowflakes wrapped in frustum box
            vec3 raw = p + vec3(uWind.x * uTime + sin(uTime * 1.3 + seed * 20.0) * 0.6, -uSpeed * uTime, uWind.z * uTime + cos(uTime * 1.1 + seed * 17.0) * 0.6);
            p = mod(raw, uBox) - uBox * 0.5 + vec3(0.0, uBox.y * 0.5, 0.0);
          } else if (uMode == 3) {
            // Sunbeam dust motes
            vec3 raw = p + vec3(sin(uTime * 0.35 + seed * 19.0) * 0.45 + uWind.x * uTime * 0.15, cos(uTime * 0.28 + seed * 23.0) * 0.35, sin(uTime * 0.25 + seed * 13.0) * 0.45);
            p = mod(raw, uBox) - uBox * 0.5 + vec3(0.0, uBox.y * 0.45, 0.0);
          } else if (uMode == 4) {
            // Fireflies wandering organically
            p.x += sin(uTime * 0.8 + seed * 31.0) * 0.85 * uTurb;
            p.y += sin(uTime * 1.1 + seed * 17.0) * 0.52;
            p.z += cos(uTime * 0.75 + seed * 23.0) * 0.85 * uTurb;
          } else if (uMode == 5) {
            // Intertwined double-helix rising aura
            float ang = uTime * 1.6 + age * 1.45;
            float ca = cos(ang), sa = sin(ang);
            p.xz = vec2(p.x * ca - p.z * sa, p.x * sa + p.z * ca);
            p.y = mod(p.y + age * uSpeed * 0.75, 4.4);
          } else {
            // Radial ballistic plasma sparks around lightning core
            float th = seed * 6.28318;
            float ph = aMeta.w * 3.14159 - 1.5707;
            vec3 dir = vec3(cos(th) * cos(ph), sin(ph), sin(th) * cos(ph));
            p = dir * (uSpeed * 0.55 * age) - vec3(0.0, 2.5 * age * age, 0.0);
          }

          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float basePx = uMode == 1 ? (5.5 + seed * 9.5)
                       : uMode == 2 ? (2.2 + seed * 3.8)
                       : uMode == 4 ? (3.5 + seed * 4.5)
                       : uMode == 5 ? (1.6 + seed * 2.4)
                       : (1.5 + seed * 2.6);
          float persp = clamp(7.5 / max(1.0, -mv.z), 0.4, 2.8);
          gl_PointSize = clamp(basePx * persp * uSize * uPixelRatio, 1.0, 22.0);
          vAgeN = ageN;
          vSeed = seed;
        }
      `,
      fragmentShader: `
        uniform int uMode;
        uniform float uTime;
        uniform float uOpacity;
        uniform vec3 uColA;
        uniform vec3 uColB;
        varying float vAgeN;
        varying float vSeed;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float r2 = dot(uv, uv);
          if (r2 > 0.25) discard;
          float r = sqrt(r2) * 2.0;

          if (uMode == 1) {
            // Iridescent thin-film soap bubble Fresnel normal shading
            float z = sqrt(max(0.0, 1.0 - r * r));
            vec3 n = normalize(vec3(uv.x * 2.0, -uv.y * 2.0, z));
            float fres = pow(1.0 - z, 2.6);
            float spec = pow(max(dot(n, normalize(vec3(0.5, 0.7, 0.6))), 0.0), 32.0);
            vec3 irid = 0.55 + 0.45 * cos(vec3(0.0, 2.1, 4.2) + fres * 6.0 + vSeed * 6.28);
            vec3 col = mix(vec3(0.85, 0.96, 1.0), irid, 0.7) + vec3(1.0) * spec;
            gl_FragColor = vec4(col, clamp((fres * 0.75 + spec * 0.9 + 0.08) * uOpacity, 0.0, 0.95));
            return;
          }

          if (uMode == 2) {
            // 6-fold crystalline snowflake SDF
            float ang = atan(uv.y, uv.x) + vSeed * 6.28 + uTime * 0.4;
            float star = 0.65 + 0.35 * cos(ang * 6.0);
            float alpha = smoothstep(0.95 * star, 0.15, r) * uOpacity * 0.9;
            if (alpha < 0.02) discard;
            gl_FragColor = vec4(mix(uColA, uColB, r), alpha);
            return;
          }

          float shape = pow(1.0 - r, uMode == 4 ? 2.8 : 2.0);
          float pulse = uMode == 4 ? (0.2 + 0.8 * pow(sin(uTime * 3.0 + vSeed * 40.0) * 0.5 + 0.5, 3.0)) : 1.0;
          float fade = (uMode == 2 || uMode == 3) ? 1.0 : smoothstep(0.0, 0.08, vAgeN) * (1.0 - smoothstep(0.65, 1.0, vAgeN));
          vec3 col = mix(uColA, uColB, clamp(vAgeN * 1.15, 0.0, 1.0));
          float alpha = shape * fade * pulse * uOpacity;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    }));

    const pts = this._track(new THREE.Points(geo, mat));
    pts.position.set(px, py + offY, pz);
    pts.frustumCulled = false;
    this.points = pts;
    this._fieldMat = mat;
    this._shaderMats.push(mat);
    this.group.add(pts);

    // Sunbeam translucent volumetric slanted god-ray light cones
    if (mode === 'sunbeam') {
      const rayMat = this._track(new THREE.MeshBasicMaterial({
        color: 0xffe9ad, transparent: true, opacity: 0.065, depthWrite: false,
        side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      }));
      for (let i = 0; i < 4; i++) {
        const cone = new THREE.Mesh(this._track(new THREE.CylinderGeometry(0.4, 2.2, 13.0, 16, 1, true)), rayMat);
        cone.position.set(px + (i - 1.5) * 3.2, py + 5.2, pz - 1.5 + (i % 2) * 1.8);
        cone.rotation.z = -0.34;
        cone.rotation.x = 0.14;
        this.group.add(cone);
      }
    }

    // Procedural 3D jagged branching plasma lightning bolts + flickering electric-blue PointLight
    if (mode === 'lightning') {
      this._boltOrigin = [px, py + offY, pz];
      const coreGeo = this._track(new THREE.BufferGeometry());
      const glowGeo = this._track(new THREE.BufferGeometry());
      const coreMat = this._track(new THREE.LineBasicMaterial({ color: 0xf4fdff, transparent: true, opacity: 1.0, blending: THREE.AdditiveBlending }));
      const glowMat = this._track(new THREE.LineBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending }));
      this._boltCore = new THREE.LineSegments(coreGeo, coreMat);
      this._boltGlow = new THREE.LineSegments(glowGeo, glowMat);
      this._boltLight = new THREE.PointLight(0x60a5fa, Number(p.lightIntensity) || 3.6, 16, 1.5);
      this._boltLight.position.set(px, py + offY + 0.5, pz);
      this.group.add(this._boltCore, this._boltGlow, this._boltLight);
      this._regenerateLightningBolts();
    }
  }

  _regenerateLightningBolts() {
    if (!this._boltCore || !this._boltGlow) return;
    const THREE = this.THREE;
    const [ox, oy, oz] = this._boltOrigin || [0, 1.2, 0];
    const coreVerts = [];
    const glowVerts = [];

    const addBranch = (ax, ay, az, bx, by, bz, depth, amp, out) => {
      if (depth <= 0) {
        out.push(ax, ay, az, bx, by, bz);
        return;
      }
      const mx = (ax + bx) * 0.5 + (Math.random() - 0.5) * amp;
      const my = (ay + by) * 0.5 + (Math.random() - 0.5) * amp * 0.6;
      const mz = (az + bz) * 0.5 + (Math.random() - 0.5) * amp;
      addBranch(ax, ay, az, mx, my, mz, depth - 1, amp * 0.52, out);
      addBranch(mx, my, mz, bx, by, bz, depth - 1, amp * 0.52, out);
      if (depth === 3 && Math.random() < 0.72) {
        addBranch(
          mx, my, mz,
          mx + (Math.random() - 0.5) * 1.4,
          my - 0.2 + (Math.random() - 0.5) * 1.1,
          mz + (Math.random() - 0.5) * 1.4,
          2, amp * 0.42, out
        );
      }
    };

    // 5 main jagged branching plasma arcs arcing from emitter to nearby points / ground
    for (let b = 0; b < 5; b++) {
      const ang = (b / 5) * Math.PI * 2 + (Math.random() - 0.5) * 0.8;
      const r = 1.6 + Math.random() * 1.8;
      const tx = ox + Math.cos(ang) * r;
      const ty = b % 2 === 0 ? 0.04 : oy + 1.2 + Math.random() * 1.6;
      const tz = oz + Math.sin(ang) * r;
      addBranch(ox, oy, oz, tx, ty, tz, 4, 0.95, coreVerts);
      // Offset twin corona lines for thick additive glow appearance
      for (let k = 0; k < coreVerts.length; k += 6) {
        glowVerts.push(
          coreVerts[k] + (Math.random() - 0.5) * 0.04, coreVerts[k + 1] + (Math.random() - 0.5) * 0.04, coreVerts[k + 2],
          coreVerts[k + 3] + (Math.random() - 0.5) * 0.04, coreVerts[k + 4] + (Math.random() - 0.5) * 0.04, coreVerts[k + 5]
        );
      }
    }
    this._boltCore.geometry.setAttribute('position', new THREE.Float32BufferAttribute(coreVerts, 3));
    this._boltGlow.geometry.setAttribute('position', new THREE.Float32BufferAttribute(glowVerts, 3));
  }

  updateConfig(paramsPatch, parentPatch) {
    const prevCount = this.count;
    const prevSpeed = this.params.speed;
    const prevSpread = this.params.spread;
    const prevSize = this.params.size;
    if (paramsPatch) Object.assign(this.params, paramsPatch);
    if (parentPatch) Object.assign(this.parentSpec, parentPatch);

    if (this._pyroMat && !parentPatch) {
      if (paramsPatch?.particleCount !== undefined && Number(paramsPatch.particleCount) !== prevCount) {
        this._build(); return;
      }
      if (paramsPatch?.size !== undefined && Number(paramsPatch.size) !== prevSize) {
        this._build(); return;
      }
      const u = this._pyroMat.uniforms;
      u.uSpeed.value = Number(this.params.speed) || 1.4;
      u.uTurb.value = Number(this.params.turbulence) || 1.2;
      u.uDensity.value = Number(this.params.opacity) || 1.1;
      u.uSmoke.value = this.params.smokeDensity !== undefined ? Number(this.params.smokeDensity) : 0.9;
      u.uTemp.value = this.params.temperature !== undefined ? Number(this.params.temperature) : 1.12;
      u.uLife.value = Math.max(0.8, Number(this.params.life) || 3.4);
      u.uWind.value.set(Number(this.params.windX) || 0, 0, Number(this.params.windZ) || 0);
      if (this._companionMat) {
        this._companionMat.uniforms.uSpeed.value = u.uSpeed.value;
        this._companionMat.uniforms.uTurb.value = u.uTurb.value;
        this._companionMat.uniforms.uWind.value.copy(u.uWind.value);
      }
      return;
    }

    if (this._flipMat && !parentPatch) {
      const nextN = Math.max(8000, Math.min(65000, Math.round(Number(this.params.particleCount) || 48000)));
      if (nextN !== prevCount || this.params.speed !== prevSpeed || this.params.spread !== prevSpread) {
        this._build(); return;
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

    this._build();
  }

  step(dt, _camera) {
    if (!this.enabled) return;
    const h = Math.min(0.05, Math.max(0.001, dt));
    this.time += h;
    const tOffset = this._pyroMat ? (this._pyroMat.uniforms.uMode.value === 3 ? 0.95 : 2.8) : 2.5;
    for (const m of this._shaderMats) {
      if (m.uniforms?.uTime) m.uniforms.uTime.value = tOffset + this.time;
    }
    if (this._pyroLight) {
      const base = this._pyroLight.userData.__baseIntensity || 3.2;
      const flicker = 0.86 + 0.14 * Math.sin(this.time * 13.0) + 0.08 * Math.sin(this.time * 27.3 + 1.2);
      this._pyroLight.intensity = base * flicker;
    }
    if (this._boltCore) {
      this._boltTimer += h;
      if (this._boltTimer > 0.048) {
        this._boltTimer = 0;
        this._regenerateLightningBolts();
      }
      if (this._boltLight) {
        this._boltLight.intensity = (Number(this.params.lightIntensity) || 3.6) * (0.6 + Math.random() * 0.8);
      }
    }
  }

  dispose() {
    this._clearBuild();
  }
}

// ---------------------------------------------------------------- Solid 3D BSP Plane-Sliced Fracture Helper
function splitTriangleListByPlane(tris, nx, ny, nz, d) {
  const posTris = [];
  const negTris = [];
  const cutSegs = [];
  const EPS = 1e-5;

  const evalS = (p) => p[0] * nx + p[1] * ny + p[2] * nz - d;
  const lerpP = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const lerpU = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

  for (const tri of tris) {
    const { v, uv } = tri;
    const s = [evalS(v[0]), evalS(v[1]), evalS(v[2])];
    const inPos = s.map(x => x >= -EPS);
    const inNeg = s.map(x => x <= EPS);
    if (inPos[0] && inPos[1] && inPos[2]) { posTris.push(tri); continue; }
    if (inNeg[0] && inNeg[1] && inNeg[2]) { negTris.push(tri); continue; }

    // Clip polygon against plane for + and - sides
    const clipSide = (sign) => {
      const outV = [];
      const outU = [];
      const hits = [];
      for (let i = 0; i < 3; i++) {
        const j = (i + 1) % 3;
        const si = s[i] * sign;
        const sj = s[j] * sign;
        if (si >= -EPS) { outV.push(v[i]); outU.push(uv[i]); }
        if ((si > EPS && sj < -EPS) || (si < -EPS && sj > EPS)) {
          const t = si / (si - sj);
          const pv = lerpP(v[i], v[j], t);
          const pu = lerpU(uv[i], uv[j], t);
          outV.push(pv); outU.push(pu);
          hits.push(pv);
        }
      }
      return { outV, outU, hits };
    };

    const cp = clipSide(1);
    const cn = clipSide(-1);
    if (cp.outV.length >= 3) {
      for (let k = 1; k + 1 < cp.outV.length; k++) {
        posTris.push({ v: [cp.outV[0], cp.outV[k], cp.outV[k + 1]], uv: [cp.outU[0], cp.outU[k], cp.outU[k + 1]] });
      }
    }
    if (cn.outV.length >= 3) {
      for (let k = 1; k + 1 < cn.outV.length; k++) {
        negTris.push({ v: [cn.outV[0], cn.outV[k], cn.outV[k + 1]], uv: [cn.outU[0], cn.outU[k], cn.outU[k + 1]] });
      }
    }
    if (cp.hits.length === 2) {
      cutSegs.push([cp.hits[0], cp.hits[1]]);
    }
  }

  // Cap interior cut face with centroid triangle fan (watertight solid interior walls!)
  if (cutSegs.length >= 3) {
    let cx = 0, cy = 0, cz = 0;
    for (const seg of cutSegs) {
      cx += seg[0][0] + seg[1][0];
      cy += seg[0][1] + seg[1][1];
      cz += seg[0][2] + seg[1][2];
    }
    const inv = 1.0 / (cutSegs.length * 2);
    const ctr = [cx * inv, cy * inv, cz * inv];
    const zeroUv = [0.5, 0.5];
    for (const [a, b] of cutSegs) {
      const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
      const acx = ctr[0] - a[0], acy = ctr[1] - a[1], acz = ctr[2] - a[2];
      const crx = aby * acz - abz * acy;
      const cry = abz * acx - abx * acz;
      const crz = abx * acy - aby * acx;
      const dotN = crx * nx + cry * ny + crz * nz;
      if (Math.abs(dotN) < 1e-8) continue;
      // Positive chunk cap faces along -n, negative chunk cap faces along +n
      if (dotN > 0) {
        negTris.push({ v: [a, b, ctr], uv: [zeroUv, zeroUv, zeroUv] });
        posTris.push({ v: [b, a, ctr], uv: [zeroUv, zeroUv, zeroUv] });
      } else {
        posTris.push({ v: [a, b, ctr], uv: [zeroUv, zeroUv, zeroUv] });
        negTris.push({ v: [b, a, ctr], uv: [zeroUv, zeroUv, zeroUv] });
      }
    }
  }

  return { posTris, negTris };
}

function buildSolidFractureGeometry(THREE, srcGeo, targetChunks, style = 'structural', seedBase = 1) {
  const nonIdx = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
  const pos = nonIdx.attributes.position;
  const uvAttr = nonIdx.attributes.uv;
  const initTris = [];
  for (let i = 0; i + 2 < pos.count; i += 3) {
    initTris.push({
      v: [
        [pos.getX(i), pos.getY(i), pos.getZ(i)],
        [pos.getX(i + 1), pos.getY(i + 1), pos.getZ(i + 1)],
        [pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2)],
      ],
      uv: uvAttr ? [
        [uvAttr.getX(i), uvAttr.getY(i)],
        [uvAttr.getX(i + 1), uvAttr.getY(i + 1)],
        [uvAttr.getX(i + 2), uvAttr.getY(i + 2)],
      ] : [[0, 0], [0, 0], [0, 0]],
    });
  }
  nonIdx.dispose();

  const computeBounds = (tris) => {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const tr of tris) {
      for (const p of tr.v) {
        if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0];
        if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1];
        if (p[2] < minZ) minZ = p[2]; if (p[2] > maxZ) maxZ = p[2];
      }
    }
    const cx = (minX + maxX) * 0.5, cy = (minY + maxY) * 0.5, cz = (minZ + maxZ) * 0.5;
    const sx = maxX - minX, sy = maxY - minY, sz = maxZ - minZ;
    return { cx, cy, cz, sx, sy, sz, vol: sx * sy * sz + Math.max(sx, sy, sz) * 0.01 };
  };

  let s = 4219 + seedBase * 73;
  const rnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };

  let chunks = [{ tris: initTris, b: computeBounds(initTris) }];
  const desired = Math.max(6, Math.min(52, Math.round(targetChunks)));

  for (let iter = 0; iter < desired - 1 && chunks.length < desired; iter++) {
    // Pick largest chunk to bisect
    let bestIdx = 0, bestScore = -1;
    for (let i = 0; i < chunks.length; i++) {
      const score = chunks[i].tris.length >= 4 ? chunks[i].b.vol : -1;
      if (score > bestScore) { bestScore = score; bestIdx = i; }
    }
    const target = chunks[bestIdx];
    const b = target.b;
    let nx, ny, nz, px = b.cx, py = b.cy, pz = b.cz;
    if (style === 'radial') {
      // Radial tempered glass cracks from panel center
      const ang = (iter / Math.max(1, desired)) * Math.PI * 2 + (rnd() - 0.5) * 0.45;
      nx = Math.cos(ang);
      ny = Math.sin(ang);
      nz = (rnd() - 0.5) * 0.14;
      if (iter % 3 === 2) { px += (rnd() - 0.5) * b.sx * 0.32; py += (rnd() - 0.5) * b.sy * 0.32; }
    } else if (style === 'structural') {
      // Bias planes along largest XY masonry axes with organic tilt
      if (b.sx >= b.sy) { nx = 1; ny = (rnd() - 0.5) * 0.55; nz = (rnd() - 0.5) * 0.25; }
      else { nx = (rnd() - 0.5) * 0.55; ny = 1; nz = (rnd() - 0.5) * 0.25; }
      px += (rnd() - 0.5) * b.sx * 0.28;
      py += (rnd() - 0.5) * b.sy * 0.28;
    } else {
      nx = rnd() - 0.5; ny = rnd() - 0.5; nz = (rnd() - 0.5) * 0.85;
      px += (rnd() - 0.5) * b.sx * 0.25;
      py += (rnd() - 0.5) * b.sy * 0.25;
      pz += (rnd() - 0.5) * b.sz * 0.25;
    }
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    const d = px * nx + py * ny + pz * nz;

    const { posTris, negTris } = splitTriangleListByPlane(target.tris, nx, ny, nz, d);
    if (posTris.length >= 4 && negTris.length >= 4) {
      chunks.splice(bestIdx, 1,
        { tris: posTris, b: computeBounds(posTris) },
        { tris: negTris, b: computeBounds(negTris) }
      );
    }
  }

  let totalTris = 0;
  for (const ch of chunks) totalTris += ch.tris.length;
  const outPos = new Float32Array(totalTris * 9);
  const outUv = new Float32Array(totalTris * 6);
  const triChunk = new Uint16Array(totalTris);
  const centers = [];
  const halfRadii = [];

  let tIdx = 0;
  for (let cid = 0; cid < chunks.length; cid++) {
    const ch = chunks[cid];
    centers.push([ch.b.cx, ch.b.cy, ch.b.cz]);
    halfRadii.push(Math.max(0.06, Math.min(ch.b.sx, ch.b.sy, Math.max(0.12, ch.b.sz)) * 0.52));
    for (const tr of ch.tris) {
      const po = tIdx * 9;
      const uo = tIdx * 6;
      for (let k = 0; k < 3; k++) {
        outPos[po + k * 3] = tr.v[k][0];
        outPos[po + k * 3 + 1] = tr.v[k][1];
        outPos[po + k * 3 + 2] = tr.v[k][2];
        outUv[uo + k * 2] = tr.uv[k][0];
        outUv[uo + k * 2 + 1] = tr.uv[k][1];
      }
      triChunk[tIdx] = cid;
      tIdx++;
    }
  }

  const outGeo = new THREE.BufferGeometry();
  outGeo.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
  outGeo.setAttribute('uv', new THREE.BufferAttribute(outUv, 2));
  outGeo.computeVertexNormals();
  outGeo.computeBoundingBox();
  outGeo.computeBoundingSphere();

  return { geo: outGeo, centers, halfRadii, triChunk, triCount: totalTris, restPos: new Float32Array(outPos) };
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
      playbackMode: opts.bakeConfig?.playbackMode || 'loop',
    };
    this.bakedFrames = opts.bakedFrames || null;
    this.isBaked = !!this.bakedFrames;
    this.time = 0;
    this.triggered = false;
    this.wireOverlays = [];
    this.meshEntries = [];
    this._fractureState = null;
    this._fractureSig = '';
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

    const fracFx = this.effects.find(e => e.enabled !== false && ATTR_PRESET_MAP[e.presetId]?.mode === 'fracture');
    const fracChunks = fracFx ? Math.max(6, Math.min(52, Math.round(Number(fracFx.params?.chunkCount) || 28))) : 0;
    const fracStyle = fracFx ? (ATTR_PRESET_MAP[fracFx.presetId]?.fractureStyle || 'structural') : '';
    this._fractureSig = fracFx ? `${fracFx.presetId}:${fracChunks}:${this.subdivLevel}` : '';

    const perMeshFrac = [];
    for (let mi = 0; mi < meshes.length; mi++) {
      const mesh = meshes[mi];
      if (!mesh.userData.__rtaOrigGeo) {
        mesh.userData.__rtaOrigGeo = mesh.geometry.clone();
      }
      let nextGeo, restPos, triCount;
      if (fracFx) {
        // Watertight Solid 3D BSP Plane-Sliced Fracture on clean source volume
        const solid = buildSolidFractureGeometry(this.THREE, mesh.userData.__rtaOrigGeo, fracChunks, fracStyle, mi + 1);
        nextGeo = solid.geo;
        restPos = solid.restPos;
        triCount = solid.triCount;
        perMeshFrac.push({ centers: solid.centers, halfRadii: solid.halfRadii, triChunk: solid.triChunk });
      } else {
        nextGeo = subdivideGeometry(this.THREE, mesh.userData.__rtaOrigGeo, this.subdivLevel);
        restPos = new Float32Array(nextGeo.attributes.position.array);
        triCount = Math.floor(restPos.length / 9);
      }

      mesh.geometry.dispose();
      mesh.geometry = nextGeo;
      this.meshEntries.push({
        mesh,
        restPos,
        triCount,
        meshLocalOffsetY: mesh.position.y || 0,
      });

      if (this.showGreenWireframe) {
        const wMat = new this.THREE.MeshBasicMaterial({
          color: 0x22ff66,
          wireframe: true,
          transparent: true,
          opacity: 0.65,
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
    this._fractureState = fracFx ? { perMeshFrac } : null;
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
    const fracChunks = fracFx ? Math.max(6, Math.min(52, Math.round(Number(fracFx.params?.chunkCount) || 28))) : 0;
    const nextSig = fracFx ? `${fracFx.presetId}:${fracChunks}:${this.subdivLevel}` : '';
    if (nextSig !== this._fractureSig) {
      this._captureOriginals();
    }
  }

  reset() { this.resetPose(); }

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
    this._buildFractureClusters();

    const b = this.bounds;
    const hSpan = Math.max(0.2, b.maxY - b.minY);
    const wSpan = Math.max(0.2, b.maxX - b.minX);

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
            const hN = Math.max(0, Math.min(1, (y + entry.meshLocalOffsetY - b.minY) / hSpan));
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
              const phase = tSec % 3.0;
              const dropH = Math.max(0, 1.6 - 5.5 * phase * phase);
              const postBounce = phase > 0.54 ? Math.sin((phase - 0.54) * freq * 2.4) * str * 0.26 * Math.exp(-(phase - 0.54) * 2.1) : 0;
              const yScale = Math.max(0.55, 1.0 - postBounce);
              const xzScale = 1.0 / Math.sqrt(yScale); // exact volume preservation!
              out[o] = b.center.x + (x - b.center.x) * xzScale;
              out[o + 1] = b.minY + (y - b.minY) * yScale + dropH;
              out[o + 2] = b.center.z + (z - b.center.z) * xzScale;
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
              const bend = Math.pow(Math.max(0, hN - (Number(p.anchorRatio) || 0.1)), 1.75);
              const sway = Math.sin(tSec * freq + (y + entry.meshLocalOffsetY) * 0.45) * str * (1.1 - stiff * 0.55) * 0.44 * bend * gustWave;
              const leafFlut = Math.sin(tSec * freq * 3.4 + x * 4.2 + z * 3.7) * flut * bend;
              out[o] += sway * dxDir + leafFlut;
              out[o + 2] += sway * dzDir + leafFlut * 0.7;
              out[o + 1] -= Math.abs(sway) * 0.18 * bend;
            }

            if (p.reactToColliders && hitCollider) {
              const cdx = out[o] - hitCollider.x;
              const cdy = out[o + 1] + entry.meshLocalOffsetY - hitCollider.y;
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
        } else if (preset.mode === 'fracture' && this._fractureState?.perMeshFrac?.[mi]) {
          const frac = this._fractureState.perMeshFrac[mi];
          const { centers, halfRadii, triChunk } = frac;
          const force = Number(p.impactForce) || 6.2;
          const grav = Number(p.gravity) || 11.8;
          const spin = Number(p.angularSpin) || 3.2;
          const floorLocalY = (Number(p.floorY) || 0.0) - entry.meshLocalOffsetY;
          const bounce = Number(p.bounciness) || 0.25;
          const friction = Number(p.friction) || 0.72;
          const trigT = hitCollider ? 0 : (Number(p.triggerTime) || 0.3);
          const impX = hitCollider ? hitCollider.x : b.center.x;
          const impY = hitCollider ? (hitCollider.y - entry.meshLocalOffsetY) : (b.center.y - entry.meshLocalOffsetY);
          const impZ = hitCollider ? hitCollider.z : b.center.z - 0.55;

          const baseT = Math.max(0, tSec - trigT);
          if (baseT > 0) {
            for (let t = 0; t < entry.triCount; t++) {
              const cid = triChunk[t];
              const c = centers[cid];
              const hr = halfRadii[cid];
              const distImp = Math.hypot(c[0] - impX, c[1] - impY, c[2] - impZ);
              const ft = Math.max(0, baseT - distImp * 0.042);
              if (ft <= 0) continue;

              const vx0 = c[0] - impX, vy0 = (c[1] - impY) + 0.55, vz0 = (c[2] - impZ) + 0.32;
              const vlen = Math.hypot(vx0, vy0, vz0) || 1;
              const spd = (force * (0.48 + ((cid * 37) % 100) / 135)) / Math.max(0.6, vlen * 0.62);

              // Multi-bounce analytical vertical trajectory with friction & spin settling
              let y0 = c[1] - (floorLocalY + hr);
              const vyInit = (vy0 / vlen) * spd * 0.75;
              let yRel = y0 + vyInit * ft - 0.5 * grav * ft * ft;
              let bounces = 0;
              let horizMul = ft;
              if (yRel < 0) {
                // Find first hit time and damp subsequent bounces smoothly
                const disc = Math.max(0, vyInit * vyInit + 2 * grav * Math.max(0, y0));
                const tHit = (vyInit + Math.sqrt(disc)) / Math.max(1, grav);
                const tAfter = Math.max(0, ft - tHit);
                horizMul = tHit + tAfter * Math.exp(-tAfter * (1.2 + friction * 1.4));
                const vHit = Math.sqrt(disc) * bounce;
                const bCycle = (2 * vHit) / Math.max(1, grav);
                if (bCycle > 0.04 && tAfter < bCycle * 2.5) {
                  const localT = tAfter % bCycle;
                  const bIdx = Math.floor(tAfter / bCycle);
                  bounces = bIdx + 1;
                  const damp = Math.pow(bounce, bIdx);
                  yRel = Math.max(0, (vHit * localT - 0.5 * grav * localT * localT) * damp);
                } else {
                  yRel = 0;
                  bounces = 3;
                }
              }

              const dx = (vx0 / vlen) * spd * horizMul;
              const dz = (vz0 / vlen) * spd * horizMul;
              const newCY = floorLocalY + hr + yRel;
              const dy = newCY - c[1];

              // 3-axis solid rigid tumble that settles down smoothly as bounces complete
              const settleT = bounces > 0 ? Math.min(ft, ft * Math.exp(-Math.max(0, bounces - 0.5) * 0.65)) : ft;
              const sx = spin * (0.4 + ((cid * 13) % 10) * 0.12) * settleT * (cid % 2 === 0 ? 1 : -1);
              const sy = spin * (0.5 + ((cid * 29) % 10) * 0.11) * settleT * (cid % 3 === 0 ? 1 : -1);
              const sz = spin * (0.35 + ((cid * 17) % 10) * 0.10) * settleT;
              const cx = Math.cos(sx), sxs = Math.sin(sx);
              const cy = Math.cos(sy), sys = Math.sin(sy);
              const cz = Math.cos(sz), szs = Math.sin(sz);

              for (let v = 0; v < 3; v++) {
                const o = t * 9 + v * 3;
                const lx = out[o] - c[0], ly = out[o + 1] - c[1], lz = out[o + 2] - c[2];
                // Rx * Ry * Rz
                const y1 = ly * cx - lz * sxs, z1 = ly * sxs + lz * cx;
                const x2 = lx * cy + z1 * sys, z2 = -lx * sys + z1 * cy;
                const x3 = x2 * cz - y1 * szs, y3 = x2 * szs + y1 * cz;
                out[o] = c[0] + x3 + dx;
                out[o + 1] = Math.max(floorLocalY + 0.015, c[1] + y3 + dy);
                out[o + 2] = c[2] + z2 + dz;
              }
            }
          }
        } else if (preset.mode === 'rigid') {
          const dropH = Number(p.dropHeight) || 3.2;
          const grav = Number(p.gravity) || 11.0;
          const floorY = Number(p.floorY) || 0.0;
          const bounce = Math.min(0.88, Math.max(0.1, Number(p.bounciness) || 0.56));
          let yOff = dropH - 0.5 * grav * tSec * tSec;
          if (yOff < 0) {
            let tRem = tSec - Math.sqrt((2 * dropH) / Math.max(1, grav));
            let vB = Math.sqrt(2 * grav * dropH) * bounce;
            yOff = 0;
            for (let k = 0; k < 6; k++) {
              const dur = (2 * vB) / Math.max(1, grav);
              if (dur < 0.02) break;
              if (tRem <= dur) {
                yOff = Math.max(0, vB * tRem - 0.5 * grav * tRem * tRem);
                break;
              }
              tRem -= dur;
              vB *= bounce;
            }
          }
          const vCount = out.length / 3;
          for (let i = 0; i < vCount; i++) {
            out[i * 3 + 1] = Math.max(floorY - entry.meshLocalOffsetY, out[i * 3 + 1] + yOff);
          }
        }
      }

      entry.mesh.geometry.attributes.position.needsUpdate = true;
      entry.mesh.geometry.computeVertexNormals();
    }
  }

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
    this.emitters = new Map();
    this.attrControllers = new Map();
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
