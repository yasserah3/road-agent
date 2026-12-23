// Render Studio: 3D Camera System, Render Photo, 4K Render (Isolated Render Window),
// Capture Video / Clip (per-camera recording with Pause/Resume jump-cuts & Stop auto-save),
// and standalone Capture Scene.
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { saveMediaItem, saveMediaItemWithOverwritePrompt, saveBlobToPc } from './media-store.js';
import { transformSettings, createTransformModeWidget } from './transform-settings.js';
import { recordVideo } from './web-video.js';

const STORAGE_PREFIX = 'rta-render-studio:';

const ASPECT_MAP = {
  '16:9': 16 / 9,
  '21:9': 21 / 9,
  '4:3': 4 / 3,
  '1:1': 1,
  '9:16': 9 / 16,
};

const RES_MAP = {
  '720p': [1280, 720],
  '1080p': [1920, 1080],
  '1440p': [2560, 1440],
  '4k': [3840, 2160],
};

const SENSOR_PRESETS = {
  '35mm':    { label: '35mm Full Frame (36 mm)', width: 36.0 },
  'super35': { label: 'Super 35 Cinema (24.9 mm)', width: 24.9 },
  'apsc':    { label: 'APS-C (23.6 mm)', width: 23.6 },
  'mft':     { label: 'Micro 4/3 (17.3 mm)', width: 17.3 },
  'medium':  { label: 'Medium Format (44 mm)', width: 44.0 },
  'custom':  { label: 'Custom Sensor', width: 36.0 },
};

function focalToFov(focalMm, sensorWidthMm = 36, aspect = 16 / 9) {
  const sensorH = Math.max(6, sensorWidthMm / Math.max(0.4, aspect));
  return Number((2 * Math.atan(sensorH / (2 * Math.max(6, focalMm))) * 180 / Math.PI).toFixed(1));
}
function fovToFocal(fovDeg, sensorWidthMm = 36, aspect = 16 / 9) {
  const sensorH = Math.max(6, sensorWidthMm / Math.max(0.4, aspect));
  const rad = Math.max(5, Math.min(140, fovDeg)) * Math.PI / 180;
  return Number((sensorH / (2 * Math.tan(rad / 2))).toFixed(1));
}

function defaultCameraData(index = 1) {
  return {
    id: 'cam_' + Math.random().toString(36).slice(2, 10),
    name: `Camera ${index}`,
    visible: true,
    pos: [12, 5, 16],
    quat: [0, 0, 0, 1],
    // Film / Sensor
    sensorPreset: '35mm',
    sensorWidth: 36.0,
    sensorFit: 'auto', // 'auto' | 'horizontal' | 'vertical'
    aspect: '16:9',
    // Lens & POV
    camType: 'perspective', // 'perspective' | 'orthographic'
    fov: 45,
    focal: fovToFocal(45, 36, 16 / 9),
    zoom: 1.0,
    shiftX: 0, // %
    shiftY: 0, // %
    tiltX: 0,
    tiltY: 0,
    autoVerticalTilt: false,
    distortionType: 'none', // 'none' | 'cubic'
    distortionAmt: 0,
    // Depth of Field & Bokeh
    dof: false,
    fstop: 4.0,
    focusDist: 18,
    apertureShape: 'circular', // 'circular' | 'bladed'
    blades: 7,
    bladeRotation: 0,
    anisotropy: 0,
    opticalVignetting: 0,
    // Exposure, Shutter & Vignetting
    exposure: 0,
    iso: 100,
    whiteBalance: 6500,
    shutter: '1/125',
    motionBlur: false,
    vignetting: false,
    vignetteAmt: 0.35,
    // Clipping & Viewport Display
    near: 0.2,
    far: 2000,
    showFrustum: true,
    showSafeAreas: false,
    passepartout: 0.5,
  };
}

function defaultVideoData(index = 1, cameraId = 'viewport') {
  return {
    id: 'vid_' + Math.random().toString(36).slice(2, 10),
    name: `Clip ${index}`,
    cameraId,
    resolution: '1080p',
    fps: 30,
    bitrate: 16, // Mbps
    format: 'webm-vp9', // 'webm-vp9' | 'webm-vp8' | 'mp4'
    aspect: '16:9',
  };
}

function loadState(key) {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + key);
    if (!raw) return { cameras: [], videos: [] };
    const parsed = JSON.parse(raw);
    return {
      cameras: Array.isArray(parsed.cameras) ? parsed.cameras : [],
      videos: Array.isArray(parsed.videos) ? parsed.videos : [],
    };
  } catch {
    return { cameras: [], videos: [] };
  }
}

function saveState(key, state) {
  try {
    localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(state));
  } catch (e) {
    console.warn('Render studio save:', e);
  }
}

// ---------- Styles (Native Road-Agent theme.css OLED slate + indigo-cyan design system)
function ensureStyles() {
  if (document.getElementById('render-studio-css')) return;
  const st = document.createElement('style');
  st.id = 'render-studio-css';
  st.textContent = `
    #renderStudioPanel .rs-block { display: flex; flex-direction: column; gap: 7px; }
    #renderStudioPanel .rs-cam-list,
    #renderStudioPanel .rs-vid-list { display: flex; flex-direction: column; gap: 6px; margin-top: 6px; }
    #renderStudioPanel .rs-row {
      display: flex; align-items: center; gap: 5px; padding: 6px 7px; cursor: pointer;
      border-radius: var(--r-sm, 8px); border: 1px solid var(--line, #243049); background: var(--field, #0c1427);
      font-size: 12.5px; transition: border-color 150ms ease, background 150ms ease;
    }
    #renderStudioPanel .rs-row:hover { border-color: rgba(165,180,252,.55); }
    #renderStudioPanel .rs-row.active {
      border-color: var(--sel-line, #a5b4fc);
      background: var(--sel-bg, rgba(129,140,248,.20));
    }
    #renderStudioPanel .rs-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; user-select: none; }
    #renderStudioPanel .rs-badge {
      font-size: 10px; padding: 2px 6px; border-radius: 999px;
      background: var(--sel-bg, rgba(129,140,248,.20)); color: var(--blue-ink, #a5b4fc);
      border: 1px solid rgba(165,180,252,.35); white-space: nowrap;
    }
    #renderStudioPanel .rs-badge.rec {
      background: rgba(239,68,68,.22); color: #fca5a5; border-color: rgba(248,113,113,.65);
      animation: rs-pulse 1.1s ease-in-out infinite;
    }
    @keyframes rs-pulse { 0%, 100% { opacity: 1; } 50% { opacity: .45; } }
    .rs-icon-btn {
      width: 25px; height: 25px; padding: 0; border-radius: 6px; border: 1px solid var(--line, #243049);
      background: var(--panel-2, #18223a); color: var(--muted, #94a3b8); cursor: pointer;
      display: inline-flex; align-items: center; justify-content: center; font-size: 12px; flex-shrink: 0;
      transition: border-color 150ms ease, color 150ms ease, background 150ms ease;
    }
    .rs-icon-btn:hover { border-color: var(--sel-line, #a5b4fc); color: var(--ink, #e2e8f0); background: var(--sel-bg, rgba(129,140,248,.20)); }
    .rs-icon-btn.off { opacity: 0.45; }
    .rs-icon-btn.rec-btn { color: #f87171; border-color: rgba(248,113,113,.45); }
    .rs-icon-btn.rec-btn:hover { background: rgba(239,68,68,.22); color: #fff; border-color: #f87171; }
    .rs-icon-btn.pause-btn { color: #fbbf24; border-color: rgba(251,191,36,.5); }
    .rs-icon-btn.stop-btn { color: #fff; background: linear-gradient(135deg,#b91c1c,#dc2626); border-color: transparent; }

    #renderStudioPanel .rs-gizmo-bar {
      display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; margin-top: 6px;
      padding: 4px; border-radius: var(--r-sm, 8px);
      background: var(--app, #0B1120); border: 1px solid var(--line, #243049);
    }
    #renderStudioPanel .rs-gbtn {
      height: 29px; padding: 0; border-radius: 6px; cursor: pointer;
      border: 1px solid transparent; background: transparent; color: var(--muted, #94a3b8);
      display: inline-flex; align-items: center; justify-content: center;
      transition: background 150ms ease, color 150ms ease, border-color 150ms ease;
    }
    #renderStudioPanel .rs-gbtn svg { width: 15px; height: 15px; stroke: currentColor; fill: none; stroke-width: 1.85; stroke-linecap: round; stroke-linejoin: round; }
    #renderStudioPanel .rs-gbtn:hover { color: var(--ink, #e2e8f0); background: var(--panel-2, #18223a); border-color: rgba(165,180,252,.35); }
    #renderStudioPanel .rs-gbtn.active { background: var(--sel-bg, rgba(129,140,248,.20)); border-color: var(--sel-line, #a5b4fc); color: #fff; }

    #renderStudioPanel .rs-sub {
      margin-top: 9px; border: 1px solid var(--line, #243049); border-radius: var(--r-sm, 8px);
      background: rgba(11, 17, 32, 0.45); overflow: hidden;
    }
    #renderStudioPanel .rs-sub > summary {
      list-style: none; cursor: pointer; user-select: none;
      display: flex; align-items: center; justify-content: space-between;
      padding: 8px 10px; font-size: 12px; font-weight: 600; color: var(--ink, #e2e8f0);
      background: rgba(24, 34, 58, 0.55); border-bottom: 1px solid transparent;
      transition: background 150ms ease, color 150ms ease;
    }
    #renderStudioPanel .rs-sub > summary::-webkit-details-marker { display: none; }
    #renderStudioPanel .rs-sub[open] > summary { border-bottom-color: var(--line, #243049); color: var(--blue-ink, #a5b4fc); }
    #renderStudioPanel .rs-sub > summary::after { content: "▸"; font-size: 11px; color: var(--muted, #94a3b8); transition: transform 150ms ease; }
    #renderStudioPanel .rs-sub[open] > summary::after { transform: rotate(90deg); color: var(--blue-ink, #a5b4fc); }
    #renderStudioPanel .rs-sub-body { padding: 9px 10px 10px; display: flex; flex-direction: column; gap: 7px; }
    #renderStudioPanel .rs-vid-card {
      border: 1px solid var(--line, #243049); border-radius: var(--r-sm, 8px);
      background: var(--field, #0c1427); padding: 7px 8px; display: flex; flex-direction: column; gap: 6px;
    }
    #renderStudioPanel .rs-vid-top { display: flex; align-items: center; gap: 5px; }
    #renderStudioPanel .rs-vid-ctrls { display: flex; align-items: center; gap: 5px; }
    #renderStudioPanel .rs-vid-ctrls select {
      flex: 1; min-width: 0; background: var(--app, #0B1120); border: 1px solid var(--line, #243049);
      border-radius: 6px; color: var(--ink, #e2e8f0); padding: 4px 6px; font-size: 11.5px; color-scheme: dark;
    }
    #renderStudioPanel .rs-vid-ctrls select option { background: var(--panel, #111a2e); color: var(--ink, #e2e8f0); }
    #renderStudioPanel .rs-divider { height: 1px; background: var(--line, #243049); margin: 10px 0 8px; }

    /* Floating Settings Popover (Camera Settings & Video Settings) */
    .rs-pop {
      position: fixed; z-index: 12300; width: 308px; max-height: calc(100vh - 28px);
      overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin;
      scrollbar-color: rgba(129, 140, 248, 0.45) transparent;
      background: linear-gradient(180deg, var(--panel-2, #18223a), var(--panel, #111a2e));
      color: var(--ink, #e2e8f0); border: 1px solid var(--sel-line, #a5b4fc);
      border-radius: var(--r-md, 12px); box-shadow: var(--shadow, 0 20px 52px rgba(2,6,23,.85));
      padding: 13px; display: flex; flex-direction: column; gap: 9px;
      font-family: 'IBM Plex Sans', Inter, system-ui, sans-serif;
    }
    .rs-pop > * { flex-shrink: 0; }
    .rs-pop-hdr {
      position: sticky; top: -13px; z-index: 3;
      margin: -13px -13px 0; padding: 11px 13px 8px;
      background: var(--panel-2, #18223a);
      display: flex; align-items: center; justify-content: space-between;
      border-bottom: 1px solid var(--line, #243049);
      font-size: 12.5px; font-weight: 650; color: var(--blue-ink, #a5b4fc);
    }
    .rs-field { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--ink, #e2e8f0); }
    .rs-field-row { display: flex; align-items: center; justify-content: space-between; font-size: 12px; }
    .rs-val { font-size: 11.5px; color: var(--blue-ink, #a5b4fc); font-family: "IBM Plex Mono", monospace; font-variant-numeric: tabular-nums; }
    .rs-field input[type="text"], .rs-field input[type="number"], .rs-field select {
      width: 100%; background: var(--app, #0B1120); border: 1px solid var(--line, #243049); border-radius: 6px;
      color: var(--ink, #e2e8f0); padding: 6px 8px; font-size: 12px; color-scheme: dark;
    }
    .rs-field select option { background: var(--panel, #111a2e); color: var(--ink, #e2e8f0); }
    .rs-field input[type="range"] { width: 100%; accent-color: var(--blue, #6366f1); cursor: pointer; }
    .rs-grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
    .rs-check { display: flex; align-items: center; gap: 7px; font-size: 12px; cursor: pointer; }
    .rs-check input { width: auto; margin: 0; accent-color: var(--blue, #6366f1); }

    /* Modal Backdrop (Video Create Popup & Isolated Render Process Window) */
    .rs-backdrop {
      position: fixed; inset: 0; z-index: 12400;
      background: rgba(5, 8, 18, 0.78); backdrop-filter: blur(8px);
      display: flex; align-items: center; justify-content: center; padding: 18px;
      font-family: 'IBM Plex Sans', Inter, system-ui, sans-serif;
    }
    .rs-modal {
      width: min(1140px, 95vw); height: min(760px, 90vh);
      background: linear-gradient(180deg, var(--panel-2, #18223a), var(--panel, #111a2e));
      color: var(--ink, #e2e8f0); border: 1px solid var(--line, #243049);
      border-radius: var(--r-lg, 16px); box-shadow: var(--shadow, 0 28px 80px rgba(2,6,23,.9));
      display: flex; flex-direction: column; overflow: hidden;
    }
    .rs-modal.compact { width: min(440px, 94vw); height: auto; max-height: 88vh; }

    /* Non-blocking Floating Hover Render Window (Draggable, Resizable, Minimizable) */
    .rs-float-win {
      position: fixed; z-index: 12400;
      width: min(840px, 76vw); height: min(560px, 74vh);
      min-width: 360px; min-height: 240px; resize: both; overflow: hidden;
      background: linear-gradient(180deg, var(--panel-2, #18223a), var(--panel, #111a2e));
      color: var(--ink, #e2e8f0); border: 1px solid var(--sel-line, #a5b4fc);
      border-radius: var(--r-lg, 14px); box-shadow: 0 24px 64px rgba(2,6,23,.82);
      display: flex; flex-direction: column;
      font-family: 'IBM Plex Sans', Inter, system-ui, sans-serif;
    }
    .rs-float-win .rs-m-hdr { cursor: grab; user-select: none; padding: 9px 12px; }
    .rs-float-win .rs-m-hdr:active { cursor: grabbing; }
    .rs-float-win.minimized {
      width: 360px !important; height: auto !important; min-width: 0; min-height: 0; resize: none;
      left: auto !important; top: auto !important; right: 18px !important; bottom: 18px !important;
      border-radius: 12px; box-shadow: 0 16px 40px rgba(2,6,23,.85);
    }
    .rs-float-win.minimized .rs-render-stage { display: none; }
    .rs-float-win.minimized .rs-render-foot { padding: 7px 12px; gap: 10px; }
    .rs-float-win.minimized .rs-m-hdr { cursor: pointer; }
    .rs-float-win.minimized [data-r-submeta] { display: none; }
    .rs-m-hdr {
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      padding: 12px 16px; border-bottom: 1px solid var(--line, #243049);
      background: linear-gradient(180deg, rgba(24,34,58,.94), rgba(17,26,46,.92));
    }
    .rs-m-title { display: flex; align-items: center; gap: 9px; font-size: 14px; font-weight: 600; }
    .rs-dot { width: 10px; height: 10px; border-radius: 3px; background: var(--grad, linear-gradient(135deg,#6366f1,#22d3ee)); box-shadow: var(--glow); }
    .rs-m-actions { display: flex; align-items: center; gap: 8px; }
    .rs-m-body {
      flex: 1; min-height: 0; display: flex; flex-direction: column; overflow: hidden;
    }
    .rs-render-stage {
      flex: 1; min-height: 0; background: #070b14; display: flex; align-items: center; justify-content: center;
      padding: 14px; overflow: hidden; position: relative;
    }
    .rs-render-stage canvas {
      max-width: 100%; max-height: 100%; width: auto; height: auto;
      border-radius: 8px; border: 1px solid var(--line, #243049); box-shadow: 0 14px 40px rgba(0,0,0,.6);
    }
    .rs-render-foot {
      padding: 10px 16px; border-top: 1px solid var(--line, #243049); background: var(--panel, #111a2e);
      display: flex; align-items: center; justify-content: space-between; gap: 14px; font-size: 12px;
    }
    .rs-prog-track {
      flex: 1; height: 7px; border-radius: 999px; background: var(--app, #0B1120);
      border: 1px solid var(--line, #243049); overflow: hidden;
    }
    .rs-prog-fill {
      height: 100%; width: 0%; background: var(--grad, linear-gradient(135deg,#6366f1,#22d3ee));
      transition: width 120ms ease;
    }
    .rs-btn {
      width: auto; margin: 0; padding: 7px 13px; border-radius: var(--r-sm, 8px); font-size: 12.5px; font-weight: 550;
      border: 1px solid var(--line, #243049); background: var(--panel-2, #18223a); color: var(--ink, #e2e8f0);
      cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
      transition: border-color 150ms ease, background 150ms ease;
    }
    .rs-btn:hover { border-color: var(--sel-line, #a5b4fc); background: var(--sel-bg, rgba(129,140,248,.20)); }
    .rs-btn.primary {
      border-color: transparent; background: var(--grad-btn, linear-gradient(135deg,#4f46e5,#0e7490));
      color: #fff; box-shadow: var(--glow);
    }
    .rs-btn.warn { border-color: rgba(251,191,36,.55); color: #fde68a; background: rgba(251,191,36,.12); }

    #renderStudioPanel .rs-icon-btn.cam-active {
      background: var(--grad-btn, linear-gradient(135deg,#4f46e5,#0e7490));
      border-color: #22d3ee; color: #fff; box-shadow: 0 0 12px rgba(34,211,238,.45);
    }
    .rs-cam-sec {
      border: 1px solid var(--line, #243049); border-radius: 8px; background: rgba(11,17,32,.48); overflow: hidden;
    }
    .rs-cam-sec > summary {
      list-style: none; cursor: pointer; padding: 6px 9px; font-size: 11.5px; font-weight: 600;
      color: var(--blue-ink, #a5b4fc); background: rgba(24,34,58,.6);
      display: flex; align-items: center; justify-content: space-between;
    }
    .rs-cam-sec > summary::-webkit-details-marker { display: none; }
    .rs-cam-sec > summary::after { content: "▸"; font-size: 10px; color: var(--muted, #94a3b8); }
    .rs-cam-sec[open] > summary::after { content: "▾"; color: var(--blue-ink, #a5b4fc); }
    .rs-cam-sec-b { padding: 8px 9px; display: flex; flex-direction: column; gap: 7px; border-top: 1px solid var(--line, #243049); }

    /* Top-left 3D Viewport HUD (View/Camera dropdown + Split 1/2/3/4) */
    #rsViewportHud {
      position: absolute; left: 12px; top: 12px; z-index: 25;
      display: flex; align-items: center; gap: 6px; padding: 4px 6px;
      background: rgba(11, 17, 32, 0.84); border: 1px solid var(--line, #243049);
      border-radius: 10px; backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
      box-shadow: 0 8px 24px rgba(2,6,23,.55);
      font-family: 'IBM Plex Sans', Inter, system-ui, sans-serif;
    }
    #rsViewportHud select, .rs-pane-hud select {
      background: var(--field, #0c1427); border: 1px solid var(--line, #243049);
      border-radius: 7px; color: var(--ink, #e2e8f0); padding: 4px 8px;
      font-size: 12px; font-weight: 550; cursor: pointer; color-scheme: dark;
    }
    #rsViewportHud select:focus, .rs-pane-hud select:focus { outline: none; border-color: #818cf8; }
    #rsViewportHud select option, #rsViewportHud select optgroup,
    .rs-pane-hud select option, .rs-pane-hud select optgroup {
      background: var(--panel, #111a2e); color: var(--ink, #e2e8f0);
    }
    .rs-split-grp {
      display: inline-flex; align-items: center; gap: 2px; padding: 2px;
      border-radius: 7px; background: var(--app, #0B1120); border: 1px solid var(--line, #243049);
    }
    .rs-split-btn {
      width: 26px; height: 24px; padding: 0; border-radius: 5px; border: 1px solid transparent;
      background: transparent; color: var(--muted, #94a3b8); font-size: 11.5px; font-weight: 600;
      cursor: pointer; display: inline-flex; align-items: center; justify-content: center;
      transition: background 140ms ease, color 140ms ease, border-color 140ms ease;
    }
    .rs-split-btn svg { width: 15px; height: 15px; stroke: currentColor; fill: none; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
    .rs-split-btn:hover { color: var(--ink, #e2e8f0); background: var(--panel-2, #18223a); }
    .rs-split-btn.active {
      background: var(--sel-bg, rgba(129,140,248,.24));
      border-color: var(--sel-line, #a5b4fc); color: #fff;
    }

    /* Camera Perspective Safe-Area / Passepartout Overlay */
    .rs-cam-overlay {
      position: absolute; inset: 0; z-index: 15; pointer-events: none;
      display: flex; align-items: center; justify-content: center;
    }
    .rs-safe-box {
      position: relative; width: 88%; height: 84%;
      border: 1.5px solid rgba(34, 211, 238, 0.55); border-radius: 2px;
      box-shadow: 0 0 0 9999px rgba(5, 8, 18, var(--rs-pass, 0.45));
    }
    .rs-safe-title {
      position: absolute; inset: 7%; border: 1px dashed rgba(165, 180, 252, 0.5);
    }
    .rs-cam-pill {
      position: absolute; top: 8px; right: 10px; padding: 3px 8px; border-radius: 999px;
      background: rgba(11,17,32,.82); border: 1px solid rgba(34,211,238,.55);
      color: #67e8f9; font-size: 11px; font-weight: 600;
    }

    /* Multi-Pane Split Viewport Grid (2, 3, 4 windows) */
    .rs-split-grid {
      position: absolute; inset: 0; z-index: 20; background: #070b14;
      display: grid; gap: 3px; padding: 0;
    }
    .rs-split-grid.n2 { grid-template-columns: 1fr 1fr; grid-template-rows: 1fr; }
    .rs-split-grid.n3 { grid-template-columns: 1.25fr 1fr; grid-template-rows: 1fr 1fr; }
    .rs-split-grid.n3 .rs-pane:first-child { grid-row: 1 / span 2; }
    .rs-split-grid.n4 { grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr; }
    .rs-pane {
      position: relative; overflow: hidden; background: #0b1120;
      border: 1.5px solid var(--line, #243049); cursor: grab;
    }
    .rs-pane:active { cursor: grabbing; }
    .rs-pane.active { border-color: var(--sel-line, #a5b4fc); }
    .rs-pane canvas { width: 100%; height: 100%; display: block; }
    .rs-pane-hud {
      position: absolute; left: 8px; top: 8px; z-index: 5;
      display: flex; align-items: center; gap: 5px;
    }
    .rs-split-grid .rs-pane:first-child .rs-pane-hud { left: 146px; top: 15px; }
  `;
  document.head.appendChild(st);
}

// ---------- Visible 3D Camera Rig Mesh (Cinema Body + Lens + Frustum Wireframe)
function buildCameraRig(THREE, data) {
  const root = new THREE.Group();
  root.name = 'StudioCamera_' + data.name;
  root.userData.rta_runtime = true;
  root.userData.studioCamId = data.id;

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.55 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0x6366f1, emissive: 0x4f46e5, emissiveIntensity: 0.45, roughness: 0.35 });
  const lensMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2, metalness: 0.8 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.38, 0.72), bodyMat);
  body.userData.studioCamId = data.id;
  root.add(body);

  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.28, 16), lensMat);
  lens.rotation.x = Math.PI / 2;
  lens.position.set(0, 0, -0.48);
  lens.userData.studioCamId = data.id;
  root.add(lens);

  const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.32), accentMat);
  topBar.position.set(0, 0.23, -0.05);
  topBar.userData.studioCamId = data.id;
  root.add(topBar);

  // Frustum wireframe cone showing exact camera FOV & aspect
  const frustum = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x818cf8, transparent: true, opacity: 0.78 }));
  frustum.name = 'CameraFrustum';
  frustum.userData.studioCamId = data.id;
  root.add(frustum);
  root.userData.frustum = frustum;

  updateCameraFrustum(THREE, root, data);
  return root;
}

function updateCameraFrustum(THREE, root, data) {
  const frustum = root.userData.frustum;
  if (!frustum) return;
  frustum.visible = data.showFrustum !== false;
  const aspect = ASPECT_MAP[data.aspect] || (16 / 9);
  const d = 3.2;
  const halfH = Math.tan(THREE.MathUtils.degToRad(Math.max(10, Math.min(120, data.fov || 45)) * 0.5)) * d;
  const halfW = halfH * aspect;
  const pts = [
    // 4 rays from camera origin to near-preview plane at -d
    0, 0, -0.5, -halfW, halfH, -d,
    0, 0, -0.5,  halfW, halfH, -d,
    0, 0, -0.5,  halfW, -halfH, -d,
    0, 0, -0.5, -halfW, -halfH, -d,
    // rectangle frame
    -halfW, halfH, -d,  halfW, halfH, -d,
     halfW, halfH, -d,  halfW, -halfH, -d,
     halfW, -halfH, -d, -halfW, -halfH, -d,
    -halfW, -halfH, -d, -halfW, halfH, -d,
    // tiny top-up triangle indicator
    -halfW * 0.16, halfH, -d, 0, halfH + 0.26, -d,
     halfW * 0.16, halfH, -d, 0, halfH + 0.26, -d,
  ];
  frustum.geometry.dispose();
  frustum.geometry = new THREE.BufferGeometry();
  frustum.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
}

function setFrustumHighlight(root, selected) {
  const f = root?.userData?.frustum;
  if (!f?.material) return;
  f.material.color.setHex(selected ? 0x22d3ee : 0x818cf8);
  f.material.opacity = selected ? 0.98 : 0.72;
}

// ---------- Main Render Studio Module
export function createRenderStudio(THREE, {
  panel,
  scene = null,
  camera = null,
  renderer = null,
  composer = null,
  controls = null,
  onCaptureScene = null,
  sceneKey = () => 'generated',
} = {}) {
  ensureStyles();

  const camGroup = new THREE.Group();
  camGroup.name = 'StudioCamerasGroup';
  camGroup.userData.rta_runtime = true;

  let curScene = null, curCamera = null, curRenderer = null, curComposer = null, curControls = null;
  let transformControls = null;
  let pickBound = false;
  let selectedCamId = null;
  let activeCamViewId = null;
  let savedSystemView = null;
  let camOverlayEl = null;
  let gizmoMode = 'translate'; // 'translate' | 'rotate' | 'scale'
  let scaleDragStartFov = null;
  let activePop = null;

  let state = { cameras: [], videos: [] };
  const rigById = new Map(); // camId -> THREE.Group

  // Active video recordings: vidId -> { recorder, chunks, canvas, ctx, raf, paused, startMs, elapsedMs, renderCam, target, stream }
  const activeRecs = new Map();

  // Viewport HUD & Split-View state (initialized below after panel wiring)
  let vpHudEl = null;
  let vpViewSelect = null;
  let splitCount = 1;
  let splitGridEl = null;
  let splitPanes = [];
  let splitRaf = 0;

  // Build Render panel UI inside #renderStudioPanel
  if (panel) {
    panel.innerHTML = `
      <div class="panel-h">Render</div>
      <div class="panel-b">
        <div class="rs-block">
          <button type="button" class="btn" id="btnCreateStudioCamera" style="width:100%">+ Create Camera</button>
          <div class="rs-cam-list" data-cam-list></div>
          <div class="rs-gizmo-bar" data-cam-gizmo hidden>
            <button type="button" class="rs-gbtn active" data-cgmode="translate" title="Move Camera in 3D" aria-label="Move Camera">
              <svg viewBox="0 0 24 24"><path d="M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20"/></svg>
            </button>
            <button type="button" class="rs-gbtn" data-cgmode="rotate" title="Rotate Camera in 3D" aria-label="Rotate Camera">
              <svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>
            </button>
            <button type="button" class="rs-gbtn" data-cgmode="scale" title="Scale Camera View (FOV / Zoom)" aria-label="Scale Camera View">
              <svg viewBox="0 0 24 24"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>
            </button>
            <button type="button" class="rs-gbtn" data-cgact="dup" title="Duplicate Camera" aria-label="Duplicate Camera">
              <svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
            </button>
          </div>
        </div>

        <details class="rs-sub" open>
          <summary>Render Photo</summary>
          <div class="rs-sub-body">
            <div class="field"><label for="photoCamSelect">Camera</label><select id="photoCamSelect" class="select-full" data-cam-select></select></div>
            <div class="field"><label for="photoRes">Resolution</label>
              <select id="photoRes" class="select-full">
                <option value="1080p" selected>Full HD (1920 × 1080)</option>
                <option value="1440p">QHD (2560 × 1440)</option>
                <option value="720p">HD (1280 × 720)</option>
              </select>
            </div>
            <div class="field"><label for="photoSamples">Quality</label>
              <select id="photoSamples" class="select-full">
                <option value="16">Fast (16)</option>
                <option value="32" selected>Good (32)</option>
                <option value="64">Best (64)</option>
                <option value="128">Very high (128)</option>
              </select>
            </div>
            <div class="field"><label for="photoDenoise">Denoise</label><input type="checkbox" id="photoDenoise" checked style="justify-self:start;accent-color:var(--blue)"></div>
            <div class="field"><label for="photoNeural" title="Run 3D-Guided Neural Render (Color + Depth) automatically after rendering">Neural Photoreal (Color+Depth)</label><input type="checkbox" id="photoNeural" style="justify-self:start;accent-color:var(--blue)"></div>
            <button type="button" class="btn" id="btnPhoto" style="width:100%">Render Photo</button>
          </div>
        </details>

        <details class="rs-sub">
          <summary>4K Render</summary>
          <div class="rs-sub-body">
            <div class="field"><label for="still4kCamSelect">Camera</label><select id="still4kCamSelect" class="select-full" data-cam-select></select></div>
            <div class="field"><label for="still4kMethod">4K method</label>
              <select id="still4kMethod" class="select-full">
                <option value="ai" selected>AI upscale from 1080p (about 4× faster)</option>
                <option value="full">Full 4K trace (3840 × 2160)</option>
              </select>
            </div>
            <div class="field"><label for="still4kSamples">4K quality</label>
              <select id="still4kSamples" class="select-full">
                <option value="32">Fast (32)</option>
                <option value="64" selected>Good (64)</option>
                <option value="128">Best (128)</option>
                <option value="256">Very high (256)</option>
              </select>
            </div>
            <div class="field"><label for="still4kDenoise">Denoise</label><input type="checkbox" id="still4kDenoise" checked style="justify-self:start;accent-color:var(--blue)"></div>
            <div class="field"><label for="still4kNeural" title="Run 3D-Guided Neural Render (Color + Depth) automatically after rendering">Neural Photoreal (Color+Depth)</label><input type="checkbox" id="still4kNeural" style="justify-self:start;accent-color:var(--blue)"></div>
            <button type="button" class="btn" id="btnStill4k" style="width:100%">Render 4K</button>
          </div>
        </details>

        <details class="rs-sub">
          <summary>✨ Neural Render (Color + Depth)</summary>
          <div class="rs-sub-body">
            <div class="field"><label for="neuralPreset">Style Preset</label>
              <select id="neuralPreset" class="select-full">
                <option value="daylight" selected>Daylight ArchViz</option>
                <option value="golden_hour">Golden Hour</option>
                <option value="twilight">Twilight Cinema</option>
                <option value="overcast">Overcast Soft</option>
              </select>
            </div>
            <div class="field">
              <label for="neuralStrength">Strength <span id="neuralStrengthVal" class="mono" style="color:var(--faint)">65%</span></label>
              <input type="range" id="neuralStrength" min="10" max="100" value="65" style="width:100%;accent-color:var(--blue)">
            </div>
            <div class="field">
              <label for="neuralPrompt">Detail Prompt (optional)</label>
              <input type="text" id="neuralPrompt" placeholder="e.g. travertine stone, reflective glass" style="width:100%;background:var(--field,#0b1120);border:1px solid var(--line,#243049);border-radius:6px;padding:5px 8px;color:var(--ink,#e2e8f0);font-size:11.5px">
            </div>
            <div class="field">
              <label for="neuralEndpoint" title="Optional local SD Forge / Automatic1111 ControlNet Depth img2img endpoint. Leave blank for built-in Depth-Guided Photoreal engine.">GPU Diffusion API (optional)</label>
              <input type="text" id="neuralEndpoint" placeholder="http://127.0.0.1:7860/sdapi/v1/img2img" style="width:100%;background:var(--field,#0b1120);border:1px solid var(--line,#243049);border-radius:6px;padding:5px 8px;color:var(--ink,#e2e8f0);font-size:11.5px">
            </div>
            <div class="note" id="neuralEngineNote" style="margin-top:2px">Engine: Depth-Guided Photoreal (Color + Depth)</div>
          </div>
        </details>

        <details class="rs-sub">
          <summary>Capture Video / Clip</summary>
          <div class="rs-sub-body">
            <button type="button" class="btn secondary" id="btnCreateVideoClip" style="width:100%">+ Create Video / Clip…</button>
            <div class="rs-vid-list" data-vid-list></div>
          </div>
        </details>

        <div id="rsViewsSlot"></div>

        <div class="rs-divider"></div>
        <button type="button" class="btn secondary" id="btnSaveImg" style="width:100%" title="Capture the current 3D view immediately as a PNG">Capture Scene</button>
        <div class="note" id="photoNote" style="margin-top:6px">Create cameras to frame shots, render in an isolated window without freezing the viewport, or record camera clips.</div>
      </div>
    `;
  }

  const camListEl = panel?.querySelector('[data-cam-list]');
  const camGizmoBar = panel?.querySelector('[data-cam-gizmo]');
  const vidListEl = panel?.querySelector('[data-vid-list]');

  function closePop() {
    if (activePop) { activePop.remove(); activePop = null; }
  }

  function persist() {
    saveState(sceneKey(), state);
  }

  function captureRigTransform(camData) {
    const rig = rigById.get(camData.id);
    if (!rig) return;
    camData.pos = [
      Number(rig.position.x.toFixed(3)),
      Number(rig.position.y.toFixed(3)),
      Number(rig.position.z.toFixed(3)),
    ];
    camData.quat = [
      Number(rig.quaternion.x.toFixed(6)),
      Number(rig.quaternion.y.toFixed(6)),
      Number(rig.quaternion.z.toFixed(6)),
      Number(rig.quaternion.w.toFixed(6)),
    ];
  }

  function syncGizmoBar() {
    if (!camGizmoBar) return;
    camGizmoBar.hidden = !selectedCamId;
    camGizmoBar.querySelectorAll('[data-cgmode]').forEach(b => {
      b.classList.toggle('active', b.dataset.cgmode === gizmoMode);
    });
  }

  function syncCamSelectionUI() {
    camListEl?.querySelectorAll('.rs-row').forEach(r => {
      r.classList.toggle('active', r.dataset.camId === selectedCamId);
      const pvBtn = r.querySelector('[data-camview]');
      if (pvBtn) pvBtn.classList.toggle('cam-active', r.dataset.camId === activeCamViewId);
    });
    for (const [id, rig] of rigById) setFrustumHighlight(rig, id === selectedCamId);
    syncGizmoBar();
  }

  function syncCameraGizmo() {
    if (!transformControls) return;
    const rig = selectedCamId ? rigById.get(selectedCamId) : null;
    if (rig && rig.visible && rig.parent === camGroup && camGroup.parent === curScene && selectedCamId !== activeCamViewId) {
      transformControls.setSpace(transformSettings.space);
      transformControls.setMode(gizmoMode);
      transformControls.attach(rig);
      transformControls.getHelper().visible = true;
    } else {
      transformControls.detach();
      transformControls.getHelper().visible = false;
    }
    syncCamSelectionUI();
  }

  function selectCamera(camId) {
    selectedCamId = camId || null;
    syncCameraGizmo();
  }

  function updateCamOverlay(camData) {
    const host = document.getElementById('view3d');
    if (!host) return;
    if (!camData) {
      if (camOverlayEl) { camOverlayEl.remove(); camOverlayEl = null; }
      return;
    }
    if (!camOverlayEl) {
      camOverlayEl = document.createElement('div');
      camOverlayEl.className = 'rs-cam-overlay';
      host.appendChild(camOverlayEl);
    }
    const pass = Math.max(0, Math.min(0.95, Number(camData.passepartout ?? 0.5)));
    camOverlayEl.innerHTML = `
      ${camData.showSafeAreas ? `<div class="rs-safe-box" style="--rs-pass:${pass}"><div class="rs-safe-title"></div></div>` : ''}
      <div class="rs-cam-pill">🎥 ${camData.name.replace(/</g, '&lt;')} · ${Math.round(camData.focal || 29)}mm (${camData.fov || 45}°)</div>
    `;
  }

  let suppressCamSync = false;
  let camOrbitSyncBound = false;

  function syncActiveCameraFromViewport(doPersist = false) {
    if (!activeCamViewId || suppressCamSync || !curCamera) return;
    const camData = state.cameras.find(c => c.id === activeCamViewId);
    if (!camData) return;
    camData.pos = [
      Number(curCamera.position.x.toFixed(3)),
      Number(curCamera.position.y.toFixed(3)),
      Number(curCamera.position.z.toFixed(3)),
    ];
    camData.quat = [
      Number(curCamera.quaternion.x.toFixed(6)),
      Number(curCamera.quaternion.y.toFixed(6)),
      Number(curCamera.quaternion.z.toFixed(6)),
      Number(curCamera.quaternion.w.toFixed(6)),
    ];
    if (curControls) {
      camData.focusDist = Number(Math.max(1, curCamera.position.distanceTo(curControls.target)).toFixed(2));
    }
    const rig = rigById.get(camData.id);
    if (rig) {
      rig.position.copy(curCamera.position);
      rig.quaternion.copy(curCamera.quaternion);
    }
    if (doPersist) persist();
  }

  function bindCameraOrbitSync() {
    if (camOrbitSyncBound || !curControls) return;
    camOrbitSyncBound = true;
    curControls.addEventListener('change', () => syncActiveCameraFromViewport(false));
    curControls.addEventListener('end', () => syncActiveCameraFromViewport(true));
  }

  function applyCamDataToViewport(camData) {
    if (!camData || !curCamera || !curControls) return;
    suppressCamSync = true;
    try {
      captureRigTransform(camData);
      const pos = new THREE.Vector3(...camData.pos);
      const q = new THREE.Quaternion(...camData.quat).normalize();
      if (camData.autoVerticalTilt) {
        const eu = new THREE.Euler().setFromQuaternion(q, 'YXZ');
        eu.x = 0; eu.z = 0;
        q.setFromEuler(eu);
      }
      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
      curCamera.position.copy(pos);
      curCamera.fov = camData.fov || 45;
      curCamera.zoom = Math.max(0.2, Math.min(8, Number(camData.zoom) || 1));
      curCamera.near = Math.max(0.05, Number(camData.near) || 0.2);
      curCamera.far = Math.max(50, Number(camData.far) || 2000);
      const sx = Number(camData.shiftX) || 0;
      const sy = Number(camData.shiftY) || 0;
      const dom = curRenderer?.domElement;
      if ((sx !== 0 || sy !== 0) && dom && dom.clientWidth && dom.clientHeight) {
        const w = dom.clientWidth, h = dom.clientHeight;
        curCamera.setViewOffset(w, h, -(sx / 100) * w, (sy / 100) * h, w, h);
      } else {
        curCamera.clearViewOffset();
      }
      curCamera.updateProjectionMatrix();
      curControls.target.copy(pos).addScaledVector(forward, Math.max(4, camData.focusDist || 15));
      curControls.update();
      updateCamOverlay(camData);
    } finally {
      suppressCamSync = false;
    }
  }

  function enterCameraView(camData) {
    if (!camData || !curCamera || !curControls) return;
    // Restore previous active camera's rig if switching directly between two cameras
    if (activeCamViewId && activeCamViewId !== camData.id) {
      const prevCam = state.cameras.find(c => c.id === activeCamViewId);
      const prevRig = rigById.get(activeCamViewId);
      if (prevRig && prevCam) prevRig.visible = prevCam.visible !== false;
    }
    if (!savedSystemView) {
      savedSystemView = {
        pos: curCamera.position.clone(),
        target: curControls.target.clone(),
        fov: curCamera.fov,
        zoom: curCamera.zoom || 1,
        near: curCamera.near,
        far: curCamera.far,
      };
    }
    activeCamViewId = camData.id;
    const rig = rigById.get(camData.id);
    if (rig) rig.visible = false;
    applyCamDataToViewport(camData);
    syncCameraGizmo();
    syncViewportHudOptions();
    if (vpViewSelect) vpViewSelect.value = `cam:${camData.id}`;
  }

  function exitCameraView() {
    if (!activeCamViewId) return;
    const prevCam = state.cameras.find(c => c.id === activeCamViewId);
    const prevRig = rigById.get(activeCamViewId);
    if (prevRig && prevCam) prevRig.visible = prevCam.visible !== false;
    activeCamViewId = null;
    updateCamOverlay(null);
    if (savedSystemView && curCamera && curControls) {
      curCamera.position.copy(savedSystemView.pos);
      curCamera.fov = savedSystemView.fov;
      curCamera.zoom = savedSystemView.zoom;
      curCamera.near = savedSystemView.near;
      curCamera.far = savedSystemView.far;
      curCamera.clearViewOffset();
      curCamera.updateProjectionMatrix();
      curControls.target.copy(savedSystemView.target);
      curControls.update();
    }
    savedSystemView = null;
    currentVpView = 'perspective';
    syncCameraGizmo();
    if (vpViewSelect) vpViewSelect.value = 'perspective';
  }

  function toggleCameraView(camData) {
    if (!camData) return;
    if (activeCamViewId === camData.id) exitCameraView();
    else enterCameraView(camData);
  }

  function viewThroughCamera(camData) {
    enterCameraView(camData);
  }

  function matchCameraToViewport(camData) {
    if (!camData || !curCamera) return;
    camData.pos = [
      Number(curCamera.position.x.toFixed(3)),
      Number(curCamera.position.y.toFixed(3)),
      Number(curCamera.position.z.toFixed(3)),
    ];
    camData.quat = [
      Number(curCamera.quaternion.x.toFixed(6)),
      Number(curCamera.quaternion.y.toFixed(6)),
      Number(curCamera.quaternion.z.toFixed(6)),
      Number(curCamera.quaternion.w.toFixed(6)),
    ];
    camData.fov = Number((curCamera.fov || 45).toFixed(1));
    camData.focal = fovToFocal(camData.fov, camData.sensorWidth || 36, ASPECT_MAP[camData.aspect] || 16 / 9);
    const rig = rigById.get(camData.id);
    if (rig) {
      rig.position.set(...camData.pos);
      rig.quaternion.set(...camData.quat).normalize();
      updateCameraFrustum(THREE, rig, camData);
    }
    persist();
  }

  function buildPerspectiveFromData(camData, width, height) {
    if (!camData || camData === 'viewport') {
      const c = curCamera ? curCamera.clone() : new THREE.PerspectiveCamera(45, width / height, 0.2, 2000);
      c.aspect = width / height;
      c.updateProjectionMatrix();
      return c;
    }
    captureRigTransform(camData);
    const near = Math.max(0.05, camData.near || 0.2);
    const far = Math.max(50, camData.far || 2000);
    let c;
    if (camData.camType === 'orthographic') {
      const dist = Math.max(5, camData.focusDist || 18);
      const halfH = Math.tan(THREE.MathUtils.degToRad((camData.fov || 45) * 0.5)) * dist / Math.max(0.2, camData.zoom || 1);
      const halfW = halfH * (width / height);
      c = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, near, far);
    } else {
      c = new THREE.PerspectiveCamera(camData.fov || 45, width / height, near, far);
      c.zoom = Math.max(0.2, Math.min(8, Number(camData.zoom) || 1));
    }
    c.position.set(...camData.pos);
    const q = new THREE.Quaternion(...camData.quat).normalize();
    if (camData.autoVerticalTilt) {
      const eu = new THREE.Euler().setFromQuaternion(q, 'YXZ');
      eu.x = 0; eu.z = 0;
      q.setFromEuler(eu);
    }
    c.quaternion.copy(q);
    const sx = Number(camData.shiftX) || 0;
    const sy = Number(camData.shiftY) || 0;
    if ((sx !== 0 || sy !== 0) && c.setViewOffset) {
      c.setViewOffset(width, height, -(sx / 100) * width, (sy / 100) * height, width, height);
    }
    c.updateProjectionMatrix();
    c.updateMatrixWorld(true);
    return c;
  }

  function getCameraById(id) {
    if (!id || id === 'viewport') return 'viewport';
    return state.cameras.find(c => c.id === id) || 'viewport';
  }

  function syncCameraDropdowns() {
    const optsHtml = `<option value="viewport">Active Viewport</option>` +
      state.cameras.map(c => `<option value="${c.id}">${c.name.replace(/</g, '&lt;')}</option>`).join('');
    panel?.querySelectorAll('[data-cam-select]').forEach(sel => {
      const prev = sel.value;
      sel.innerHTML = optsHtml;
      if (prev && [...sel.options].some(o => o.value === prev)) sel.value = prev;
    });
    syncViewportHudOptions();
  }

  function rebuildCameraRigs() {
    if (transformControls) {
      transformControls.detach();
      transformControls.getHelper().visible = false;
    }
    for (const rig of rigById.values()) camGroup.remove(rig);
    rigById.clear();

    for (const camData of state.cameras) {
      const rig = buildCameraRig(THREE, camData);
      rig.visible = (camData.visible !== false) && (camData.id !== activeCamViewId);
      rig.position.set(...(camData.pos || [12, 5, 16]));
      if (Array.isArray(camData.quat) && camData.quat.length === 4) {
        rig.quaternion.set(...camData.quat).normalize();
      }
      camGroup.add(rig);
      rigById.set(camData.id, rig);
    }
    if (selectedCamId && !rigById.has(selectedCamId)) selectedCamId = null;
    if (activeCamViewId && !rigById.has(activeCamViewId)) exitCameraView();
    syncCameraGizmo();
    syncCameraDropdowns();
  }

  function createCamera() {
    const camData = defaultCameraData(state.cameras.length + 1);
    if (curCamera) {
      // Spawn right at the current viewport angle, nudged slightly back so user sees the camera rig
      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(curCamera.quaternion);
      const spawnPos = curCamera.position.clone().addScaledVector(forward, 3.5);
      camData.pos = [Number(spawnPos.x.toFixed(3)), Number(Math.max(1.2, spawnPos.y).toFixed(3)), Number(spawnPos.z.toFixed(3))];
      camData.quat = [
        Number(curCamera.quaternion.x.toFixed(6)),
        Number(curCamera.quaternion.y.toFixed(6)),
        Number(curCamera.quaternion.z.toFixed(6)),
        Number(curCamera.quaternion.w.toFixed(6)),
      ];
      camData.fov = Number((curCamera.fov || 45).toFixed(1));
      camData.focal = fovToFocal(camData.fov, camData.sensorWidth, ASPECT_MAP[camData.aspect] || 16 / 9);
    }
    state.cameras.push(camData);
    selectedCamId = camData.id;
    persist();
    rebuildCameraRigs();
    renderCameraList();
    renderVideoList();
  }

  function duplicateCamera(camId) {
    const src = state.cameras.find(c => c.id === camId);
    if (!src) return;
    captureRigTransform(src);
    const clone = structuredClone(src);
    clone.id = 'cam_' + Math.random().toString(36).slice(2, 10);
    clone.name = `${src.name} copy`;
    const q = new THREE.Quaternion(...(src.quat || [0, 0, 0, 1])).normalize();
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q).multiplyScalar(2.5);
    clone.pos = [
      Number((src.pos[0] + right.x).toFixed(3)),
      Number((src.pos[1] + right.y).toFixed(3)),
      Number((src.pos[2] + right.z).toFixed(3)),
    ];
    state.cameras.push(clone);
    selectedCamId = clone.id;
    persist();
    rebuildCameraRigs();
    renderCameraList();
    renderVideoList();
  }

  function openCameraSettings(camData, anchorBtn) {
    closePop();
    const pop = document.createElement('div');
    pop.className = 'rs-pop';
    pop.style.width = '312px';
    const r = anchorBtn.getBoundingClientRect();
    const topPx = Math.max(14, Math.min(window.innerHeight - 540, r.top - 120));
    pop.style.left = Math.min(window.innerWidth - 332, Math.max(12, r.right + 10)) + 'px';
    pop.style.top = topPx + 'px';
    pop.style.maxHeight = `calc(100vh - ${topPx + 14}px)`;

    const inThisCam = activeCamViewId === camData.id;
    const sw = camData.sensorWidth || 36;
    const asp = ASPECT_MAP[camData.aspect] || (16 / 9);

    pop.innerHTML = `
      <div class="rs-pop-hdr">
        <span>Physical Camera · ${camData.name}</span>
        <button type="button" class="rs-icon-btn" data-close>×</button>
      </div>
      <div class="rs-field"><label>Camera Name</label><input type="text" data-c="name" value="${camData.name.replace(/"/g, '&quot;')}"></div>

      <details class="rs-cam-sec" open>
        <summary>Film &amp; Sensor</summary>
        <div class="rs-cam-sec-b">
          <div class="rs-field">
            <label>Sensor Preset</label>
            <select data-c="sensorPreset">
              ${Object.entries(SENSOR_PRESETS).map(([k, v]) => `<option value="${k}" ${(camData.sensorPreset || '35mm') === k ? 'selected' : ''}>${v.label}</option>`).join('')}
            </select>
          </div>
          <div class="rs-grid-2">
            <div class="rs-field"><label>Sensor Width (mm)</label><input type="number" step="0.1" min="8" max="70" value="${sw}" data-c="sensorWidth"></div>
            <div class="rs-field">
              <label>Sensor Fit</label>
              <select data-c="sensorFit">
                <option value="auto" ${(camData.sensorFit || 'auto') === 'auto' ? 'selected' : ''}>Auto</option>
                <option value="horizontal" ${camData.sensorFit === 'horizontal' ? 'selected' : ''}>Horizontal</option>
                <option value="vertical" ${camData.sensorFit === 'vertical' ? 'selected' : ''}>Vertical</option>
              </select>
            </div>
          </div>
          <div class="rs-field">
            <label>Aspect Ratio</label>
            <select data-c="aspect">
              ${Object.keys(ASPECT_MAP).map(k => `<option value="${k}" ${camData.aspect === k ? 'selected' : ''}>${k}</option>`).join('')}
            </select>
          </div>
        </div>
      </details>

      <details class="rs-cam-sec" open>
        <summary>Lens &amp; POV</summary>
        <div class="rs-cam-sec-b">
          <div class="rs-grid-2">
            <div class="rs-field">
              <label>Camera Type</label>
              <select data-c="camType">
                <option value="perspective" ${(camData.camType || 'perspective') === 'perspective' ? 'selected' : ''}>Perspective</option>
                <option value="orthographic" ${camData.camType === 'orthographic' ? 'selected' : ''}>Orthographic</option>
              </select>
            </div>
            <div class="rs-field"><label>Zoom Factor</label><input type="number" step="0.05" min="0.2" max="8" value="${camData.zoom || 1}" data-c="zoom"></div>
          </div>
          <div class="rs-field">
            <div class="rs-field-row"><span>Focal Length (mm)</span><span class="rs-val" data-cv="focal">${camData.focal} mm</span></div>
            <input type="range" min="10" max="250" step="1" value="${camData.focal}" data-c="focal">
          </div>
          <div class="rs-field">
            <div class="rs-field-row"><span>POV / Field of View (°)</span><span class="rs-val" data-cv="fov">${camData.fov}°</span></div>
            <input type="range" min="10" max="125" step="0.5" value="${camData.fov}" data-c="fov">
          </div>
          <div class="rs-grid-2">
            <div class="rs-field"><label>Lens Shift X (%)</label><input type="number" step="1" min="-50" max="50" value="${camData.shiftX || 0}" data-c="shiftX"></div>
            <div class="rs-field"><label>Lens Shift Y (%)</label><input type="number" step="1" min="-50" max="50" value="${camData.shiftY || 0}" data-c="shiftY"></div>
          </div>
          <label class="rs-check"><input type="checkbox" data-c="autoVerticalTilt" ${camData.autoVerticalTilt ? 'checked' : ''}> Auto Vertical Tilt Correction (2-Point)</label>
          <div class="rs-grid-2">
            <div class="rs-field">
              <label>Lens Distortion</label>
              <select data-c="distortionType">
                <option value="none" ${(camData.distortionType || 'none') === 'none' ? 'selected' : ''}>None</option>
                <option value="cubic" ${camData.distortionType === 'cubic' ? 'selected' : ''}>Cubic</option>
              </select>
            </div>
            <div class="rs-field"><label>Distortion Amt</label><input type="number" step="0.05" min="-1" max="1" value="${camData.distortionAmt || 0}" data-c="distortionAmt"></div>
          </div>
        </div>
      </details>

      <details class="rs-cam-sec">
        <summary>Depth of Field &amp; Bokeh</summary>
        <div class="rs-cam-sec-b">
          <label class="rs-check"><input type="checkbox" data-c="dof" ${camData.dof ? 'checked' : ''}> Enable Depth of Field</label>
          <div class="rs-grid-2">
            <div class="rs-field"><label>Aperture (f-stop)</label><input type="number" step="0.2" min="1.0" max="32" value="${camData.fstop || 4}" data-c="fstop"></div>
            <div class="rs-field"><label>Focus Distance (m)</label><input type="number" step="0.5" min="0.5" value="${camData.focusDist || 18}" data-c="focusDist"></div>
          </div>
          <div class="rs-grid-2">
            <div class="rs-field">
              <label>Aperture Shape</label>
              <select data-c="apertureShape">
                <option value="circular" ${(camData.apertureShape || 'circular') === 'circular' ? 'selected' : ''}>Circular</option>
                <option value="bladed" ${camData.apertureShape === 'bladed' ? 'selected' : ''}>Bladed</option>
              </select>
            </div>
            <div class="rs-field"><label>Blades</label><input type="number" step="1" min="3" max="16" value="${camData.blades || 7}" data-c="blades"></div>
          </div>
          <div class="rs-grid-2">
            <div class="rs-field"><label>Rotation (°)</label><input type="number" step="5" min="-180" max="180" value="${camData.bladeRotation || 0}" data-c="bladeRotation"></div>
            <div class="rs-field"><label>Anisotropy</label><input type="number" step="0.05" min="-1" max="1" value="${camData.anisotropy || 0}" data-c="anisotropy"></div>
          </div>
          <div class="rs-field">
            <div class="rs-field-row"><span>Optical Vignetting</span><span class="rs-val" data-cv="opticalVignetting">${Number(camData.opticalVignetting || 0).toFixed(2)}</span></div>
            <input type="range" min="0" max="1" step="0.05" value="${camData.opticalVignetting || 0}" data-c="opticalVignetting">
          </div>
        </div>
      </details>

      <details class="rs-cam-sec">
        <summary>Exposure, Shutter &amp; Vignetting</summary>
        <div class="rs-cam-sec-b">
          <div class="rs-field">
            <div class="rs-field-row"><span>Exposure Offset</span><span class="rs-val" data-cv="exposure">${Number(camData.exposure || 0).toFixed(2)} EV</span></div>
            <input type="range" min="-3" max="3" step="0.05" value="${camData.exposure || 0}" data-c="exposure">
          </div>
          <div class="rs-grid-2">
            <div class="rs-field"><label>Target ISO</label><input type="number" step="50" min="50" max="6400" value="${camData.iso || 100}" data-c="iso"></div>
            <div class="rs-field"><label>White Balance (K)</label><input type="number" step="100" min="2500" max="10000" value="${camData.whiteBalance || 6500}" data-c="whiteBalance"></div>
          </div>
          <div class="rs-grid-2">
            <div class="rs-field">
              <label>Shutter Speed</label>
              <select data-c="shutter">
                ${['1/30','1/60','1/125','1/250','1/500','1/1000','1/2000'].map(s => `<option value="${s}" ${(camData.shutter || '1/125') === s ? 'selected' : ''}>${s} s</option>`).join('')}
              </select>
            </div>
            <label class="rs-check" style="align-self:end;padding-bottom:6px"><input type="checkbox" data-c="motionBlur" ${camData.motionBlur ? 'checked' : ''}> Motion Blur</label>
          </div>
          <label class="rs-check"><input type="checkbox" data-c="vignetting" ${camData.vignetting ? 'checked' : ''}> Enable Vignetting</label>
          <div class="rs-field">
            <div class="rs-field-row"><span>Vignetting Amount</span><span class="rs-val" data-cv="vignetteAmt">${Number(camData.vignetteAmt ?? 0.35).toFixed(2)}</span></div>
            <input type="range" min="0" max="1" step="0.05" value="${camData.vignetteAmt ?? 0.35}" data-c="vignetteAmt">
          </div>
        </div>
      </details>

      <details class="rs-cam-sec">
        <summary>Clipping &amp; Viewport Display</summary>
        <div class="rs-cam-sec-b">
          <div class="rs-grid-2">
            <div class="rs-field"><label>Clip Start (m)</label><input type="number" step="0.1" min="0.05" value="${camData.near || 0.2}" data-c="near"></div>
            <div class="rs-field"><label>Clip End (m)</label><input type="number" step="50" min="50" value="${camData.far || 2000}" data-c="far"></div>
          </div>
          <div class="rs-grid-2">
            <label class="rs-check"><input type="checkbox" data-c="showFrustum" ${camData.showFrustum !== false ? 'checked' : ''}> Show Frustum</label>
            <label class="rs-check"><input type="checkbox" data-c="showSafeAreas" ${camData.showSafeAreas ? 'checked' : ''}> Safe Areas</label>
          </div>
          <div class="rs-field">
            <div class="rs-field-row"><span>Passepartout</span><span class="rs-val" data-cv="passepartout">${Math.round((camData.passepartout ?? 0.5) * 100)}%</span></div>
            <input type="range" min="0" max="0.95" step="0.05" value="${camData.passepartout ?? 0.5}" data-c="passepartout">
          </div>
        </div>
      </details>

      <div class="rs-grid-2" style="padding-top:4px">
        <button type="button" class="rs-btn" data-match-vp>Match Viewport</button>
        <button type="button" class="rs-btn primary" data-view-cam>${inThisCam ? 'Exit Camera' : 'Enter Camera'}</button>
      </div>
    `;
    document.body.appendChild(pop);
    activePop = pop;

    const refreshRig = () => {
      const rig = rigById.get(camData.id);
      if (rig) updateCameraFrustum(THREE, rig, camData);
      if (activeCamViewId === camData.id) applyCamDataToViewport(camData);
      persist();
      renderCameraList();
      syncCameraDropdowns();
      renderVideoList();
    };

    const syncFovFromFocal = () => {
      const curAsp = ASPECT_MAP[camData.aspect] || asp;
      camData.fov = focalToFov(camData.focal, camData.sensorWidth || 36, curAsp);
      pop.querySelector('[data-cv="focal"]').textContent = `${camData.focal} mm`;
      pop.querySelector('[data-cv="fov"]').textContent = `${camData.fov}°`;
      pop.querySelector('[data-c="fov"]').value = camData.fov;
      refreshRig();
    };

    pop.querySelector('[data-c="name"]').oninput = e => {
      camData.name = e.target.value.trim() || 'Camera';
      if (activeCamViewId === camData.id) updateCamOverlay(camData);
      persist(); renderCameraList(); syncCameraDropdowns(); renderVideoList();
    };
    pop.querySelector('[data-c="sensorPreset"]').onchange = e => {
      camData.sensorPreset = e.target.value;
      const preset = SENSOR_PRESETS[camData.sensorPreset];
      if (preset && camData.sensorPreset !== 'custom') {
        camData.sensorWidth = preset.width;
        pop.querySelector('[data-c="sensorWidth"]').value = preset.width;
      }
      syncFovFromFocal();
    };
    pop.querySelector('[data-c="sensorWidth"]').oninput = e => {
      camData.sensorWidth = Math.max(8, Math.min(70, Number(e.target.value) || 36));
      camData.sensorPreset = 'custom';
      pop.querySelector('[data-c="sensorPreset"]').value = 'custom';
      syncFovFromFocal();
    };
    pop.querySelector('[data-c="sensorFit"]').onchange = e => { camData.sensorFit = e.target.value; refreshRig(); };
    pop.querySelector('[data-c="aspect"]').onchange = e => { camData.aspect = e.target.value; syncFovFromFocal(); };
    pop.querySelector('[data-c="camType"]').onchange = e => { camData.camType = e.target.value; refreshRig(); };
    pop.querySelector('[data-c="zoom"]').oninput = e => { camData.zoom = Math.max(0.2, Math.min(8, Number(e.target.value) || 1)); refreshRig(); };
    pop.querySelector('[data-c="focal"]').oninput = e => { camData.focal = Number(e.target.value); syncFovFromFocal(); };
    pop.querySelector('[data-c="fov"]').oninput = e => {
      camData.fov = Number(e.target.value);
      camData.focal = fovToFocal(camData.fov, camData.sensorWidth || 36, ASPECT_MAP[camData.aspect] || 16 / 9);
      pop.querySelector('[data-cv="fov"]').textContent = `${camData.fov}°`;
      pop.querySelector('[data-cv="focal"]').textContent = `${camData.focal} mm`;
      pop.querySelector('[data-c="focal"]').value = camData.focal;
      refreshRig();
    };
    pop.querySelector('[data-c="shiftX"]').oninput = e => { camData.shiftX = Number(e.target.value) || 0; refreshRig(); };
    pop.querySelector('[data-c="shiftY"]').oninput = e => { camData.shiftY = Number(e.target.value) || 0; refreshRig(); };
    pop.querySelector('[data-c="autoVerticalTilt"]').onchange = e => { camData.autoVerticalTilt = e.target.checked; refreshRig(); };
    pop.querySelector('[data-c="distortionType"]').onchange = e => { camData.distortionType = e.target.value; persist(); };
    pop.querySelector('[data-c="distortionAmt"]').oninput = e => { camData.distortionAmt = Number(e.target.value) || 0; persist(); };
    pop.querySelector('[data-c="dof"]').onchange = e => { camData.dof = e.target.checked; persist(); };
    pop.querySelector('[data-c="fstop"]').oninput = e => { camData.fstop = Math.max(1.0, Number(e.target.value) || 4); persist(); };
    pop.querySelector('[data-c="focusDist"]').oninput = e => { camData.focusDist = Math.max(0.5, Number(e.target.value) || 18); refreshRig(); };
    pop.querySelector('[data-c="apertureShape"]').onchange = e => { camData.apertureShape = e.target.value; persist(); };
    pop.querySelector('[data-c="blades"]').oninput = e => { camData.blades = Math.max(3, Math.min(16, Number(e.target.value) || 7)); persist(); };
    pop.querySelector('[data-c="bladeRotation"]').oninput = e => { camData.bladeRotation = Number(e.target.value) || 0; persist(); };
    pop.querySelector('[data-c="anisotropy"]').oninput = e => { camData.anisotropy = Number(e.target.value) || 0; persist(); };
    pop.querySelector('[data-c="opticalVignetting"]').oninput = e => {
      camData.opticalVignetting = Number(e.target.value) || 0;
      pop.querySelector('[data-cv="opticalVignetting"]').textContent = camData.opticalVignetting.toFixed(2);
      persist();
    };
    pop.querySelector('[data-c="exposure"]').oninput = e => {
      camData.exposure = Number(e.target.value);
      pop.querySelector('[data-cv="exposure"]').textContent = `${camData.exposure.toFixed(2)} EV`;
      persist();
    };
    pop.querySelector('[data-c="iso"]').oninput = e => { camData.iso = Math.max(50, Number(e.target.value) || 100); persist(); };
    pop.querySelector('[data-c="whiteBalance"]').oninput = e => { camData.whiteBalance = Math.max(2500, Number(e.target.value) || 6500); persist(); };
    pop.querySelector('[data-c="shutter"]').onchange = e => { camData.shutter = e.target.value; persist(); };
    pop.querySelector('[data-c="motionBlur"]').onchange = e => { camData.motionBlur = e.target.checked; persist(); };
    pop.querySelector('[data-c="vignetting"]').onchange = e => { camData.vignetting = e.target.checked; persist(); };
    pop.querySelector('[data-c="vignetteAmt"]').oninput = e => {
      camData.vignetteAmt = Number(e.target.value) || 0;
      pop.querySelector('[data-cv="vignetteAmt"]').textContent = camData.vignetteAmt.toFixed(2);
      persist();
    };
    pop.querySelector('[data-c="near"]').oninput = e => { camData.near = Math.max(0.05, Number(e.target.value) || 0.2); refreshRig(); };
    pop.querySelector('[data-c="far"]').oninput = e => { camData.far = Math.max(50, Number(e.target.value) || 2000); refreshRig(); };
    pop.querySelector('[data-c="showFrustum"]').onchange = e => { camData.showFrustum = e.target.checked; refreshRig(); };
    pop.querySelector('[data-c="showSafeAreas"]').onchange = e => { camData.showSafeAreas = e.target.checked; refreshRig(); };
    pop.querySelector('[data-c="passepartout"]').oninput = e => {
      camData.passepartout = Number(e.target.value) || 0;
      pop.querySelector('[data-cv="passepartout"]').textContent = `${Math.round(camData.passepartout * 100)}%`;
      refreshRig();
    };
    pop.querySelector('[data-match-vp]').onclick = () => { matchCameraToViewport(camData); closePop(); };
    pop.querySelector('[data-view-cam]').onclick = e => {
      toggleCameraView(camData);
      e.currentTarget.textContent = activeCamViewId === camData.id ? 'Exit Camera' : 'Enter Camera';
    };
    pop.querySelector('[data-close]').onclick = closePop;
  }

  function renderCameraList() {
    if (!camListEl) return;
    camListEl.innerHTML = '';
    state.cameras.forEach((camData, idx) => {
      const inView = activeCamViewId === camData.id;
      const row = document.createElement('div');
      row.className = 'rs-row' + (camData.id === selectedCamId ? ' active' : '');
      row.dataset.camId = camData.id;
      row.title = 'Click to select & transform in 3D · Click 🎥 to toggle Camera Perspective';
      row.innerHTML = `
        <button type="button" class="rs-icon-btn ${camData.visible !== false ? '' : 'off'}" data-vis title="Show / hide camera rig">${camData.visible !== false ? '👁' : '◌'}</button>
        <span class="rs-name">${camData.name}</span>
        <span class="rs-badge">${Math.round(camData.focal || 29)}mm</span>
        <button type="button" class="rs-icon-btn ${inView ? 'cam-active' : ''}" data-camview title="${inView ? 'Exit Camera Perspective (return to System Perspective)' : 'Enter Camera Perspective'}">🎥</button>
        <button type="button" class="rs-icon-btn" data-gear title="Physical Camera settings">⚙</button>
        <button type="button" class="rs-icon-btn" data-rm title="Delete camera">×</button>
      `;
      row.onclick = e => {
        if (e.target.closest('button')) return;
        selectCamera(camData.id === selectedCamId ? null : camData.id);
      };
      row.ondblclick = e => {
        if (e.target.closest('button')) return;
        e.preventDefault();
        selectCamera(camData.id);
        toggleCameraView(camData);
      };
      row.querySelector('[data-camview]').onclick = e => {
        e.stopPropagation();
        toggleCameraView(camData);
      };
      row.querySelector('[data-vis]').onclick = e => {
        e.stopPropagation();
        camData.visible = camData.visible === false;
        const rig = rigById.get(camData.id);
        if (rig) rig.visible = camData.visible && activeCamViewId !== camData.id;
        if (!camData.visible && selectedCamId === camData.id) selectedCamId = null;
        syncCameraGizmo();
        persist();
        renderCameraList();
      };
      row.querySelector('[data-gear]').onclick = e => {
        e.stopPropagation();
        openCameraSettings(camData, e.currentTarget);
      };
      row.querySelector('[data-rm]').onclick = e => {
        e.stopPropagation();
        closePop();
        if (activeCamViewId === camData.id) exitCameraView();
        if (selectedCamId === camData.id) selectedCamId = null;
        state.cameras.splice(idx, 1);
        for (const v of state.videos) { if (v.cameraId === camData.id) v.cameraId = 'viewport'; }
        persist();
        rebuildCameraRigs();
        renderCameraList();
        renderVideoList();
      };
      camListEl.appendChild(row);
    });
    syncGizmoBar();
  }

  // ---------- 3D TransformControls for Cameras (Scale scales camera view/FOV!)
  function ensureGizmo() {
    if (transformControls || !curScene || !curCamera || !curRenderer?.domElement) return;
    transformControls = new TransformControls(curCamera, curRenderer.domElement);
    transformControls.setSpace(transformSettings.space);
    transformSettings.subscribe(({ space }) => {
      if (transformControls) transformControls.setSpace(space);
    });
    const helper = transformControls.getHelper();
    helper.name = '_studioCameraGizmo';
    helper.userData.rta_runtime = true;
    helper.visible = false;
    curScene.add(helper);

    transformControls.addEventListener('dragging-changed', e => {
      if (curControls) curControls.enabled = !e.value;
      const camData = state.cameras.find(c => c.id === selectedCamId);
      const rig = selectedCamId ? rigById.get(selectedCamId) : null;
      if (e.value) {
        scaleDragStartFov = camData ? (camData.fov || 45) : 45;
      } else {
        if (rig && gizmoMode === 'scale') rig.scale.set(1, 1, 1);
        scaleDragStartFov = null;
        if (camData) { captureRigTransform(camData); persist(); renderCameraList(); }
      }
    });

    transformControls.addEventListener('objectChange', () => {
      const rig = transformControls.object;
      if (!rig) return;
      const camData = state.cameras.find(c => c.id === rig.userData.studioCamId);
      if (!camData) return;
      if (gizmoMode === 'scale' && scaleDragStartFov != null) {
        // Scaling a camera scales its view frustum (FOV) without distorting the camera body!
        const avgScale = (rig.scale.x + rig.scale.y + rig.scale.z) / 3;
        camData.fov = Number(Math.max(12, Math.min(110, scaleDragStartFov * avgScale)).toFixed(1));
        camData.focal = fovToFocal(camData.fov);
        rig.scale.set(1, 1, 1);
        updateCameraFrustum(THREE, rig, camData);
      } else {
        captureRigTransform(camData);
      }
    });

    if (!pickBound) {
      pickBound = true;
      let downAt = null;
      curRenderer.domElement.addEventListener('pointerdown', e => {
        if (e.button === 0 && !transformControls?.dragging) downAt = [e.clientX, e.clientY];
      });
      curRenderer.domElement.addEventListener('pointerup', e => {
        if (!downAt || e.button !== 0 || transformControls?.dragging) { downAt = null; return; }
        const [x0, y0] = downAt; downAt = null;
        if (Math.hypot(e.clientX - x0, e.clientY - y0) > 5) return;
        if (!camGroup.children.length || !curCamera) return;
        const r = curRenderer.domElement.getBoundingClientRect();
        const ray = new THREE.Raycaster();
        ray.setFromCamera({ x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1 }, curCamera);
        const hits = ray.intersectObject(camGroup, true);
        const hit = hits.find(h => h.object?.visible && h.object?.userData?.studioCamId);
        if (hit) selectCamera(hit.object.userData.studioCamId);
      });
    }
  }

  // ---------- Helper: Render 1 frame from any camera without showing editor gizmos/rigs
  function hideHelpersForRender() {
    const hidden = [];
    const hideObj = obj => {
      if (obj && obj.visible) { obj.visible = false; hidden.push(obj); }
    };
    hideObj(camGroup);
    if (curScene) {
      curScene.traverse(o => {
        if (o.name === '_studioCameraGizmo' || o.name === '_parallaxGizmo' || o.name === '_decalGizmo' || o.name === '_sceneTransformGizmo') {
          hideObj(o);
        }
      });
    }
    return () => { for (const o of hidden) o.visible = true; };
  }

  // GPU HDR -> ACES Filmic Tone Mapping + Exposure + sRGB offscreen pipeline
  function createToneMapPipeline(width, height) {
    const hdrRT = new THREE.WebGLRenderTarget(width, height, {
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat, type: THREE.HalfFloatType,
    });
    const ldrRT = new THREE.WebGLRenderTarget(width, height, {
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat, type: THREE.UnsignedByteType,
    });
    const blitScene = new THREE.Scene();
    const blitCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const blitMat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: {
        tDiffuse: { value: hdrRT.texture },
        uExposure: { value: 1.0 },
      },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform float uExposure;
        varying vec2 vUv;
        vec3 aces(vec3 x) {
          const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
          return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
        }
        void main() {
          vec3 col = texture2D(tDiffuse, vUv).rgb * uExposure;
          col = aces(max(col, vec3(0.0)));
          col = pow(col, vec3(1.0 / 2.2));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blitMat);
    blitScene.add(quad);

    return {
      renderToPixels(cam, exposure, pixelBuf) {
        const prevRT = curRenderer.getRenderTarget();
        try {
          curRenderer.setRenderTarget(hdrRT);
          curRenderer.clear();
          curRenderer.render(curScene, cam);
          blitMat.uniforms.uExposure.value = exposure;
          curRenderer.setRenderTarget(ldrRT);
          curRenderer.clear();
          curRenderer.render(blitScene, blitCam);
          curRenderer.readRenderTargetPixels(ldrRT, 0, 0, width, height, pixelBuf);
        } finally {
          curRenderer.setRenderTarget(prevRT);
        }
      },
      dispose() {
        hdrRT.dispose();
        ldrRT.dispose();
        quad.geometry.dispose();
        blitMat.dispose();
      },
    };
  }

  // ---------- Isolated Render Window (Render Photo & 4K Render — Non-blocking, Pause/Resume, Save PNG)
  function openIsolatedRenderWindow({ title, width, height, targetSamples, cameraId, denoise, upscaleTo4k = false, neuralPass = false, neuralOpts = null }) {
    if (!curRenderer || !curScene) return;
    closePop();

    const camData = getCameraById(cameraId);
    const outW = upscaleTo4k ? 3840 : width;
    const outH = upscaleTo4k ? 2160 : height;

    const win = document.createElement('div');
    win.className = 'rs-float-win';
    win.setAttribute('role', 'dialog');
    win.setAttribute('aria-modal', 'false');
    win.setAttribute('aria-label', title);
    const initW = Math.min(840, Math.round(window.innerWidth * 0.72));
    const initH = Math.min(560, Math.round(window.innerHeight * 0.70));
    win.style.left = Math.max(24, Math.round((window.innerWidth - initW) * 0.56)) + 'px';
    win.style.top = Math.max(24, Math.round((window.innerHeight - initH) * 0.45)) + 'px';

    win.innerHTML = `
      <div class="rs-m-hdr" data-r-drag>
        <div class="rs-m-title">
          <span class="rs-dot"></span>
          <span>${title}</span>
          <span data-r-submeta style="font-size:11.5px;color:var(--muted,#94a3b8)">${outW}×${outH} · ${camData === 'viewport' ? 'Active Viewport' : camData.name}</span>
        </div>
        <div class="rs-m-actions">
          <button type="button" class="rs-btn" data-r-neural title="Run 3D-Guided Neural Photoreal Pass (Color + Depth)">✨ Neural Pass</button>
          <button type="button" class="rs-btn" data-r-view hidden title="Toggle between Neural Photoreal, Original 3D, and 3D Depth Map">View: Neural</button>
          <button type="button" class="rs-btn warn" data-r-pause>Pause</button>
          <button type="button" class="rs-btn primary" data-r-save>Save PNG</button>
          <button type="button" class="rs-icon-btn" data-r-min title="Minimize render window" aria-label="Minimize">–</button>
          <button type="button" class="rs-icon-btn" data-r-close title="Close render window" aria-label="Close">×</button>
        </div>
      </div>
      <div class="rs-m-body">
        <div class="rs-render-stage">
          <canvas data-r-canvas></canvas>
        </div>
        <div class="rs-render-foot">
          <span data-r-status style="min-width:120px;color:var(--blue-ink,#a5b4fc)">Preparing render…</span>
          <div class="rs-prog-track"><div class="rs-prog-fill" data-r-prog></div></div>
          <span data-r-meta style="min-width:86px;text-align:right;color:var(--muted,#94a3b8)">0 / ${targetSamples}</span>
        </div>
      </div>
    `;
    document.body.appendChild(win);

    // Draggable floating window header
    const hdr = win.querySelector('[data-r-drag]');
    let dragOff = null;
    hdr.addEventListener('pointerdown', e => {
      if (e.target.closest('button')) return;
      if (win.classList.contains('minimized')) {
        toggleMinimize();
        return;
      }
      const rect = win.getBoundingClientRect();
      dragOff = [e.clientX - rect.left, e.clientY - rect.top];
      hdr.setPointerCapture?.(e.pointerId);
    });
    hdr.addEventListener('pointermove', e => {
      if (!dragOff) return;
      const nx = Math.max(8, Math.min(window.innerWidth - 140, e.clientX - dragOff[0]));
      const ny = Math.max(8, Math.min(window.innerHeight - 60, e.clientY - dragOff[1]));
      win.style.left = nx + 'px';
      win.style.top = ny + 'px';
    });
    hdr.addEventListener('pointerup', () => { dragOff = null; });

    // Minimize / Restore toggle
    const minBtn = win.querySelector('[data-r-min]');
    function toggleMinimize() {
      const isMin = win.classList.toggle('minimized');
      minBtn.textContent = isMin ? '▢' : '–';
      minBtn.title = isMin ? 'Restore render window' : 'Minimize render window';
      minBtn.setAttribute('aria-label', isMin ? 'Restore' : 'Minimize');
    }
    minBtn.onclick = e => { e.stopPropagation(); toggleMinimize(); };

    const dispCanvas = win.querySelector('[data-r-canvas]');
    dispCanvas.width = width;
    dispCanvas.height = height;
    const dispCtx = dispCanvas.getContext('2d', { willReadFrequently: false });

    const statusEl = win.querySelector('[data-r-status]');
    const progEl = win.querySelector('[data-r-prog]');
    const metaEl = win.querySelector('[data-r-meta]');
    const pauseBtn = win.querySelector('[data-r-pause]');
    const neuralBtn = win.querySelector('[data-r-neural]');
    const viewBtn = win.querySelector('[data-r-view]');

    const pipe = createComposerBlitPipeline(width, height);
    const pixelBuf = new Uint8Array(width * height * 4);
    const accum = new Float32Array(width * height * 4);
    const imgData = dispCtx.createImageData(width, height);
    const renderCam = buildPerspectiveFromData(camData, width, height);

    let sample = 0;
    let paused = false;
    let closed = false;
    let timer = 0;
    let neuralBusy = false;
    let rawColorCanvas = null;
    let depthCanvas = null;
    let neuralCanvas = null;
    let viewMode = 'raw'; // 'raw' | 'neural' | 'depth'
    const t0 = performance.now();

    function readNeuralOpts() {
      if (neuralOpts) return neuralOpts;
      return {
        preset: panel?.querySelector('#neuralPreset')?.value || 'daylight',
        strength: Math.max(0.1, Math.min(1.0, (Number(panel?.querySelector('#neuralStrength')?.value) || 65) / 100)),
        prompt: panel?.querySelector('#neuralPrompt')?.value || '',
        endpointUrl: panel?.querySelector('#neuralEndpoint')?.value || '',
      };
    }

    function captureDepthCanvas() {
      const dCanvas = document.createElement('canvas');
      dCanvas.width = width;
      dCanvas.height = height;
      const dCtx = dCanvas.getContext('2d');
      const dImg = dCtx.createImageData(width, height);

      const rt = new THREE.WebGLRenderTarget(width, height, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        type: THREE.UnsignedByteType,
      });
      const depthMat = new THREE.MeshDepthMaterial();
      const prevOverride = curScene.overrideMaterial;
      const prevBg = curScene.background;
      const prevRT = curRenderer.getRenderTarget();
      const prevClearCol = curRenderer.getClearColor(new THREE.Color());
      const prevClearAlpha = curRenderer.getClearAlpha();
      const restoreHelpers = hideHelpersForRender();
      try {
        curScene.overrideMaterial = depthMat;
        curScene.background = null;
        curRenderer.setRenderTarget(rt);
        curRenderer.setClearColor(0x000000, 1);
        curRenderer.clear(true, true, false);
        curRenderer.render(curScene, renderCam);
        const buf = new Uint8Array(width * height * 4);
        curRenderer.readRenderTargetPixels(rt, 0, 0, width, height, buf);
        const dst = dImg.data;
        // MeshDepthMaterial outputs 1 (white) at near and 0 (black) at far — ideal for ControlNet Depth
        for (let y = 0; y < height; y++) {
          const sr = (height - 1 - y) * width * 4;
          const dr = y * width * 4;
          for (let x = 0; x < width * 4; x += 4) {
            const v = buf[sr + x];
            dst[dr + x] = v;
            dst[dr + x + 1] = v;
            dst[dr + x + 2] = v;
            dst[dr + x + 3] = 255;
          }
        }
        dCtx.putImageData(dImg, 0, 0);
      } finally {
        curScene.overrideMaterial = prevOverride;
        curScene.background = prevBg;
        curRenderer.setRenderTarget(prevRT);
        curRenderer.setClearColor(prevClearCol, prevClearAlpha);
        restoreHelpers();
        depthMat.dispose();
        rt.dispose();
      }
      return dCanvas;
    }

    const dotEl = win.querySelector('.rs-dot');

    function markRenderDone(label) {
      pauseBtn.disabled = true;
      pauseBtn.hidden = true;
      dotEl?.classList.add('done');
      statusEl.style.color = '#4ade80';
      statusEl.textContent = label;
      window.rtaLog?.(`${title}: ${label}`, 'ok', 'Render');
    }

    window.rtaLog?.(`Started ${title} (${width}×${height}${upscaleTo4k ? ' → 3840×2160' : ''}, ${targetSamples} samples, camera: ${camData === 'viewport' ? 'Viewport' : camData.name})`, 'proc', 'Render');

    function clientFallbackNeuralEnhance(srcCanvas, dCanvas, opts) {
      const outC = document.createElement('canvas');
      outC.width = width;
      outC.height = height;
      const ctx = outC.getContext('2d');
      const amt = Math.max(0.05, Math.min(1.0, opts.strength ?? 0.65));
      const preset = opts.preset || 'daylight';

      ctx.drawImage(srcCanvas, 0, 0);
      const srcData = ctx.getImageData(0, 0, width, height);
      const px = srcData.data;

      // Blurred depth & blurred color for real 3D Depth-Guided SSAO + micro-clarity
      let dPx = null, dBlurPx = null;
      if (dCanvas) {
        const dc = document.createElement('canvas');
        dc.width = width; dc.height = height;
        const dctx = dc.getContext('2d');
        dctx.drawImage(dCanvas, 0, 0);
        dPx = dctx.getImageData(0, 0, width, height).data;

        const dbc = document.createElement('canvas');
        dbc.width = width; dbc.height = height;
        const dbctx = dbc.getContext('2d');
        dbctx.filter = `blur(${Math.max(3, Math.round(Math.min(width, height) * 0.006))}px)`;
        dbctx.drawImage(dCanvas, 0, 0);
        dBlurPx = dbctx.getImageData(0, 0, width, height).data;
      }

      const bc = document.createElement('canvas');
      bc.width = width; bc.height = height;
      const bctx = bc.getContext('2d');
      bctx.filter = 'blur(1.4px)';
      bctx.drawImage(srcCanvas, 0, 0);
      const bPx = bctx.getImageData(0, 0, width, height).data;

      const hazeRgb = preset === 'golden_hour' ? [0.97, 0.80, 0.62]
        : preset === 'twilight' ? [0.38, 0.50, 0.74]
        : preset === 'overcast' ? [0.82, 0.85, 0.89]
        : [0.78, 0.86, 0.96];
      const hazeAmt = preset === 'golden_hour' ? 0.26 : preset === 'twilight' ? 0.22 : preset === 'overcast' ? 0.16 : 0.20;
      const warm = preset === 'golden_hour' ? 0.12 : preset === 'twilight' ? -0.08 : preset === 'overcast' ? -0.02 : 0.04;
      const cFac = 1 + ((preset === 'twilight' ? 1.16 : preset === 'golden_hour' ? 1.14 : 1.10) - 1) * amt;
      const sFac = 1 + ((preset === 'golden_hour' ? 1.16 : preset === 'overcast' ? 0.98 : 1.09) - 1) * amt;

      for (let i = 0; i < px.length; i += 4) {
        const r0 = px[i] / 255, g0 = px[i + 1] / 255, b0 = px[i + 2] / 255;
        const dNear = dPx ? (dPx[i] / 255) : 0.5;
        const dBlur = dBlurPx ? (dBlurPx[i] / 255) : dNear;
        const geoMask = Math.max(0, Math.min(1, (dNear - 0.015) / 0.08));
        const farMask = 1 - dNear;

        // 1) Depth-guided contact SSAO in architectural recesses
        const occl = Math.max(0, Math.min(1, (dBlur - dNear) * 6.5));
        const ssao = 1 - 0.34 * occl * geoMask * amt;

        // 2) Micro-surface clarity (high-pass detail masked to geometry)
        const dGain = 0.52 * amt * geoMask;
        let r = Math.max(0, Math.min(1, r0 + (r0 - bPx[i] / 255) * dGain)) * ssao;
        let g = Math.max(0, Math.min(1, g0 + (g0 - bPx[i + 1] / 255) * dGain)) * ssao;
        let b = Math.max(0, Math.min(1, b0 + (b0 - bPx[i + 2] / 255) * dGain)) * ssao;

        // 3) Warm bounce GI shadow fill
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const shFill = Math.max(0, 1 - lum * 2.5) * geoMask * 0.09 * amt;
        r += shFill * 1.08;
        g += shFill * 1.01;
        b += shFill * 0.94;

        // 4) Depth-weighted aerial perspective haze
        const hf = Math.min(0.45, Math.pow(farMask, 1.8) * hazeAmt * amt) * geoMask;
        r = r * (1 - hf) + hazeRgb[0] * hf;
        g = g * (1 - hf) + hazeRgb[1] * hf;
        b = b * (1 - hf) + hazeRgb[2] * hf;

        // 5) Preset warmth + ACES-like filmic curve + contrast/saturation
        r *= (1 + warm * amt);
        b *= (1 - warm * 0.85 * amt);
        const aces = v => {
          const x = Math.max(0, v) * 1.12;
          return Math.max(0, Math.min(1, (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)));
        };
        const aMix = 0.45 * amt;
        r = r * (1 - aMix) + aces(r) * aMix;
        g = g * (1 - aMix) + aces(g) * aMix;
        b = b * (1 - aMix) + aces(b) * aMix;

        r = (r - 0.5) * cFac + 0.5;
        g = (g - 0.5) * cFac + 0.5;
        b = (b - 0.5) * cFac + 0.5;
        const gr = 0.299 * r + 0.587 * g + 0.114 * b;
        r = gr + (r - gr) * sFac;
        g = gr + (g - gr) * sFac;
        b = gr + (b - gr) * sFac;

        // Final strength blend
        px[i]     = Math.max(0, Math.min(255, Math.round((r0 * (1 - amt) + r * amt) * 255)));
        px[i + 1] = Math.max(0, Math.min(255, Math.round((g0 * (1 - amt) + g * amt) * 255)));
        px[i + 2] = Math.max(0, Math.min(255, Math.round((b0 * (1 - amt) + b * amt) * 255)));
      }
      ctx.putImageData(srcData, 0, 0);
      return outC;
    }

    function showView(mode) {
      viewMode = mode;
      if (mode === 'neural' && neuralCanvas) {
        dispCtx.clearRect(0, 0, width, height);
        dispCtx.drawImage(neuralCanvas, 0, 0, width, height);
        viewBtn.textContent = 'View: Neural';
      } else if (mode === 'depth' && depthCanvas) {
        dispCtx.clearRect(0, 0, width, height);
        dispCtx.drawImage(depthCanvas, 0, 0, width, height);
        viewBtn.textContent = 'View: Depth';
      } else if (rawColorCanvas) {
        dispCtx.clearRect(0, 0, width, height);
        dispCtx.drawImage(rawColorCanvas, 0, 0, width, height);
        viewBtn.textContent = 'View: 3D Raw';
      }
    }

    async function runNeuralPass() {
      if (closed || neuralBusy) return;
      neuralBusy = true;
      neuralBtn.disabled = true;
      neuralBtn.textContent = '✨ Enhancing…';
      dotEl?.classList.remove('done');
      statusEl.style.color = 'var(--blue-ink,#a5b4fc)';
      statusEl.textContent = 'Capturing 3D Depth + running Neural Photoreal pass…';

      try {
        if (!rawColorCanvas) {
          rawColorCanvas = document.createElement('canvas');
          rawColorCanvas.width = width;
          rawColorCanvas.height = height;
          rawColorCanvas.getContext('2d').drawImage(dispCanvas, 0, 0);
        }
        if (!depthCanvas) {
          depthCanvas = captureDepthCanvas();
        }
        const opts = readNeuralOpts();
        const [colorBlob, depthBlob] = await Promise.all([
          new Promise(r => rawColorCanvas.toBlob(r, 'image/png')),
          new Promise(r => depthCanvas.toBlob(r, 'image/png')),
        ]);

        const fd = new FormData();
        fd.append('color', colorBlob, 'color.png');
        if (depthBlob) fd.append('depth', depthBlob, 'depth.png');
        fd.append('preset', opts.preset || 'daylight');
        fd.append('strength', String(opts.strength ?? 0.65));
        fd.append('prompt', opts.prompt || '');
        fd.append('endpoint_url', opts.endpointUrl || '');

        let engineName = 'Depth-Guided Photoreal (Local)';
        let ms = 0;
        const tN = performance.now();
        try {
          const resp = await fetch('/api/neural_render', { method: 'POST', body: fd });
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          engineName = resp.headers.get('X-Neural-Engine') || 'Depth-Guided Photoreal';
          ms = Number(resp.headers.get('X-Neural-Ms') || Math.round(performance.now() - tN));
          const outBlob = await resp.blob();
          const bmp = await createImageBitmap(outBlob);
          neuralCanvas = document.createElement('canvas');
          neuralCanvas.width = width;
          neuralCanvas.height = height;
          neuralCanvas.getContext('2d').drawImage(bmp, 0, 0, width, height);
          bmp.close?.();
        } catch (_err) {
          neuralCanvas = clientFallbackNeuralEnhance(rawColorCanvas, depthCanvas, opts);
          ms = Math.round(performance.now() - tN);
        }

        if (!closed) {
          viewBtn.hidden = false;
          showView('neural');
          markRenderDone(`✓ Done · ✨ ${engineName} (${(ms / 1000).toFixed(2)}s)`);
        }
      } finally {
        neuralBusy = false;
        if (!closed) {
          neuralBtn.disabled = false;
          neuralBtn.textContent = '✨ Neural Pass';
        }
      }
    }

    neuralBtn.onclick = () => runNeuralPass();
    viewBtn.onclick = () => {
      const next = viewMode === 'neural' ? 'raw' : viewMode === 'raw' ? 'depth' : 'neural';
      showView(next);
    };

    function halton(index, base) {
      let f = 1, r = 0, i = index;
      while (i > 0) { f /= base; r += f * (i % base); i = Math.floor(i / base); }
      return r;
    }

    function stepSample() {
      if (closed || paused) return;
      if (sample >= targetSamples) {
        markRenderDone(`✓ Done · ${((performance.now() - t0) / 1000).toFixed(1)}s`);
        return;
      }

      const restoreHelpers = hideHelpersForRender();
      try {
        const baseExp = curRenderer.toneMappingExposure || 1.0;
        const effExp = (camData !== 'viewport' && camData.exposure) ? baseExp * Math.pow(2, camData.exposure) : baseExp;
        const jx = (halton(sample + 1, 2) - 0.5) * 1.1;
        const jy = (halton(sample + 1, 3) - 0.5) * 1.1;
        renderCam.setViewOffset(width, height, jx, jy, width, height);
        pipe.renderToPixels(renderCam, effExp, pixelBuf);
      } finally {
        renderCam.clearViewOffset();
        restoreHelpers();
      }

      sample++;
      const inv = 1 / sample;
      const out = imgData.data;
      for (let y = 0; y < height; y++) {
        const srcRow = (height - 1 - y) * width * 4;
        const dstRow = y * width * 4;
        for (let x = 0; x < width * 4; x += 4) {
          const si = srcRow + x, di = dstRow + x;
          accum[di]     += pixelBuf[si];
          accum[di + 1] += pixelBuf[si + 1];
          accum[di + 2] += pixelBuf[si + 2];
          out[di]     = Math.min(255, Math.round(accum[di] * inv));
          out[di + 1] = Math.min(255, Math.round(accum[di + 1] * inv));
          out[di + 2] = Math.min(255, Math.round(accum[di + 2] * inv));
          out[di + 3] = 255;
        }
      }
      dispCtx.putImageData(imgData, 0, 0);

      const pct = Math.round((sample / targetSamples) * 100);
      progEl.style.width = `${pct}%`;
      metaEl.textContent = `${sample} / ${targetSamples} (${pct}%)`;
      if (sample === 1 || sample === targetSamples || sample % Math.max(1, Math.round(targetSamples / 4)) === 0) {
        window.rtaLog?.(`${title}: sample ${sample} / ${targetSamples} (${pct}%) · ${((performance.now() - t0) / 1000).toFixed(1)}s`, 'proc', 'Render');
      }

      if (sample < targetSamples && !paused && !closed) {
        statusEl.textContent = `Rendering… ${((performance.now() - t0) / 1000).toFixed(1)}s`;
        timer = window.setTimeout(stepSample, 16);
      } else if (sample >= targetSamples) {
        rawColorCanvas = document.createElement('canvas');
        rawColorCanvas.width = width;
        rawColorCanvas.height = height;
        rawColorCanvas.getContext('2d').drawImage(dispCanvas, 0, 0);
        if (neuralPass) {
          pauseBtn.disabled = true;
          pauseBtn.hidden = true;
          runNeuralPass();
        } else {
          markRenderDone(`✓ Done · ${((performance.now() - t0) / 1000).toFixed(1)}s${denoise ? ' · Clean' : ''}`);
        }
      }
    }

    pauseBtn.onclick = () => {
      if (sample >= targetSamples) return;
      paused = !paused;
      pauseBtn.textContent = paused ? 'Resume' : 'Pause';
      statusEl.textContent = paused ? `Paused at ${sample} / ${targetSamples} samples` : 'Resuming render…';
      window.rtaLog?.(`${title}: ${paused ? `paused at ${sample}/${targetSamples} samples` : 'resumed'}`, paused ? 'warn' : 'proc', 'Render');
      if (!paused) timer = window.setTimeout(stepSample, 16);
    };

    win.querySelector('[data-r-save]').onclick = () => {
      const tSave = performance.now();
      let exportCanvas = dispCanvas;
      if (upscaleTo4k && (dispCanvas.width !== 3840 || dispCanvas.height !== 2160)) {
        window.rtaLog?.(`${title}: upscaling to 3840×2160…`, 'proc', 'Render');
        exportCanvas = document.createElement('canvas');
        exportCanvas.width = 3840;
        exportCanvas.height = 2160;
        const c2 = exportCanvas.getContext('2d');
        c2.imageSmoothingEnabled = true;
        c2.imageSmoothingQuality = 'high';
        c2.drawImage(dispCanvas, 0, 0, 3840, 2160);
      }
      window.rtaLog?.(`${title}: encoding PNG (${exportCanvas.width}×${exportCanvas.height})…`, 'proc', 'Render');
      exportCanvas.toBlob(blob => {
        if (!blob) { window.rtaLog?.(`${title}: PNG encoding failed.`, 'bad', 'Render'); return; }
        const tag = upscaleTo4k || outW >= 3840 ? '4k' : 'photo';
        const imgName = `${title} (${camData === 'viewport' ? 'Viewport' : camData.name})`;
        const fileName = `road_agent_${tag}_${Date.now()}.png`;
        const mb = (blob.size / (1024 * 1024)).toFixed(2);
        window.rtaLog?.(`${title}: PNG ready (${outW}×${outH}, ${mb} MB) in ${((performance.now() - tSave) / 1000).toFixed(1)}s`, 'ok', 'Render');

        const backdrop = document.createElement('div');
        backdrop.className = 'rs-backdrop';
        backdrop.innerHTML = `
          <div class="rs-modal compact" role="dialog" aria-modal="true" aria-label="Save Rendered Image">
            <div class="rs-m-hdr">
              <div class="rs-m-title"><span class="rs-dot"></span><span>Save Rendered Image</span></div>
              <button type="button" class="rs-icon-btn" data-close>×</button>
            </div>
            <div class="rs-m-body" style="padding:16px;gap:12px">
              <div style="font-size:12.5px;color:var(--muted,#94a3b8);line-height:1.5">
                <strong style="color:var(--ink,#e2e8f0)">${imgName.replace(/</g, '&lt;')}</strong>
                · ${outW}×${outH} · ${mb} MB
              </div>
              <div style="display:flex;flex-direction:column;gap:8px">
                <button type="button" class="rs-btn primary" data-is-sys>Save to System (Add to Image Edit Active Tab)</button>
                <button type="button" class="rs-btn" data-is-pc>Save to PC (Explorer + Add to Image Edit)</button>
                <button type="button" class="rs-btn" data-is-both>Save Both (System &amp; PC)</button>
              </div>
            </div>
          </div>
        `;
        document.body.appendChild(backdrop);
        const close = () => backdrop.remove();
        backdrop.querySelector('[data-close]').onclick = close;

        const sendToImageEdit = async () => {
          const saved = await saveMediaItem({
            bucket: 'system_images',
            name: imgName,
            mime: 'image/png',
            width: outW,
            height: outH,
            blob,
          });
          window.dispatchEvent(new CustomEvent('rta-image-edit-add', { detail: { item: saved } }));
        };
        const savePc = async () => {
          await saveBlobToPc(blob, fileName, { 'image/png': ['.png'] });
        };

        backdrop.querySelector('[data-is-sys]').onclick = async () => { await sendToImageEdit(); close(); };
        backdrop.querySelector('[data-is-pc]').onclick = async () => { await savePc(); await sendToImageEdit(); close(); };
        backdrop.querySelector('[data-is-both]').onclick = async () => { await sendToImageEdit(); await savePc(); close(); };
      }, 'image/png');
    };

    function cleanup() {
      if (closed) return;
      closed = true;
      if (timer) clearTimeout(timer);
      pipe.dispose();
      win.remove();
    }
    win.querySelector('[data-r-close]').onclick = cleanup;
    timer = window.setTimeout(stepSample, 30);
  }

  // ---------- Video / Clip Creation & Settings Modal
  function openVideoSettingsModal(existingVideo = null) {
    closePop();
    const isEdit = !!existingVideo;
    const v = existingVideo ? structuredClone(existingVideo) : defaultVideoData(state.videos.length + 1, state.cameras[0]?.id || 'viewport');

    const backdrop = document.createElement('div');
    backdrop.className = 'rs-backdrop';
    backdrop.innerHTML = `
      <div class="rs-modal compact" role="dialog" aria-modal="true" aria-label="Video Settings">
        <div class="rs-m-hdr">
          <div class="rs-m-title"><span class="rs-dot"></span><span>${isEdit ? 'Video Clip Settings' : 'Create Video / Clip'}</span></div>
          <button type="button" class="rs-icon-btn" data-vc-close>×</button>
        </div>
        <div class="rs-m-body" style="padding:14px;gap:10px;overflow-y:auto">
          <div class="rs-field"><label>Clip Name</label><input type="text" data-vf="name" value="${v.name.replace(/"/g, '&quot;')}"></div>
          <div class="rs-field">
            <label>Assigned Camera</label>
            <select data-vf="cameraId">
              <option value="viewport" ${v.cameraId === 'viewport' ? 'selected' : ''}>Active Viewport</option>
              ${state.cameras.map(c => `<option value="${c.id}" ${v.cameraId === c.id ? 'selected' : ''}>${c.name.replace(/</g, '&lt;')}</option>`).join('')}
            </select>
          </div>
          <div class="rs-grid-2">
            <div class="rs-field">
              <label>Resolution</label>
              <select data-vf="resolution">
                <option value="720p" ${v.resolution === '720p' ? 'selected' : ''}>720p (1280×720)</option>
                <option value="1080p" ${v.resolution === '1080p' ? 'selected' : ''}>1080p (1920×1080)</option>
                <option value="1440p" ${v.resolution === '1440p' ? 'selected' : ''}>1440p (2560×1440)</option>
                <option value="4k" ${v.resolution === '4k' ? 'selected' : ''}>4K (3840×2160)</option>
              </select>
            </div>
            <div class="rs-field">
              <label>Frame Rate (FPS)</label>
              <select data-vf="fps">
                <option value="24" ${Number(v.fps) === 24 ? 'selected' : ''}>24 fps (Cinema)</option>
                <option value="30" ${Number(v.fps) === 30 ? 'selected' : ''}>30 fps (Standard)</option>
                <option value="60" ${Number(v.fps) === 60 ? 'selected' : ''}>60 fps (Smooth)</option>
              </select>
            </div>
          </div>
          <div class="rs-grid-2">
            <div class="rs-field">
              <label>Format / Codec</label>
              <select data-vf="format">
                <option value="webm-vp9" ${v.format === 'webm-vp9' ? 'selected' : ''}>WebM (VP9 High)</option>
                <option value="webm-vp8" ${v.format === 'webm-vp8' ? 'selected' : ''}>WebM (VP8 Fast)</option>
                <option value="mp4" ${v.format === 'mp4' ? 'selected' : ''}>MP4 (H.264 if supported)</option>
              </select>
            </div>
            <div class="rs-field">
              <label>Aspect Ratio</label>
              <select data-vf="aspect">
                ${Object.keys(ASPECT_MAP).map(k => `<option value="${k}" ${v.aspect === k ? 'selected' : ''}>${k}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="rs-field">
            <div class="rs-field-row"><span>Video Bitrate</span><span class="rs-val" data-vbr>${v.bitrate} Mbps</span></div>
            <input type="range" min="4" max="40" step="2" value="${v.bitrate}" data-vf="bitrate">
          </div>
          <div style="display:flex;justify-content:flex-end;gap:8px;padding-top:6px">
            <button type="button" class="rs-btn" data-vc-cancel>Cancel</button>
            <button type="button" class="rs-btn primary" data-vc-ok>${isEdit ? 'Save Settings' : 'Create Clip Layer'}</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    const br = backdrop.querySelector('[data-vf="bitrate"]');
    br.oninput = () => { backdrop.querySelector('[data-vbr]').textContent = `${br.value} Mbps`; };

    const closeModal = () => backdrop.remove();
    backdrop.querySelector('[data-vc-close]').onclick = closeModal;
    backdrop.querySelector('[data-vc-cancel]').onclick = closeModal;
    backdrop.querySelector('[data-vc-ok]').onclick = () => {
      v.name = backdrop.querySelector('[data-vf="name"]').value.trim() || 'Clip';
      v.cameraId = backdrop.querySelector('[data-vf="cameraId"]').value;
      v.resolution = backdrop.querySelector('[data-vf="resolution"]').value;
      v.fps = Number(backdrop.querySelector('[data-vf="fps"]').value) || 30;
      v.format = backdrop.querySelector('[data-vf="format"]').value;
      v.aspect = backdrop.querySelector('[data-vf="aspect"]').value;
      v.bitrate = Number(backdrop.querySelector('[data-vf="bitrate"]').value) || 16;
      if (isEdit) {
        const idx = state.videos.findIndex(x => x.id === existingVideo.id);
        if (idx >= 0) state.videos[idx] = v;
      } else {
        state.videos.push(v);
      }
      persist();
      renderVideoList();
      closeModal();
    };
  }

  // ---------- Per-Camera Video Recording (Record -> Pause/Resume Jump-Cut -> Stop & Save)
  function pickMimeType(fmt) {
    const prefs = fmt === 'mp4'
      ? ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.4d002a', 'video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm']
      : fmt === 'webm-vp8'
        ? ['video/webm;codecs=vp8', 'video/webm']
        : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    for (const m of prefs) {
      if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) return m;
    }
    return '';
  }

  // Exact 3D-viewport-matching pipeline: renders through curComposer (4x MSAA + Bloom + Look/GradePass)
  // offscreen into readBuffer, then GPU-blits to UnsignedByteType ldrRT at exact recording resolution.
  function createComposerBlitPipeline(width, height) {
    const fallback = createToneMapPipeline(width, height);
    const ldrRT = new THREE.WebGLRenderTarget(width, height, {
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat, type: THREE.UnsignedByteType,
    });
    const blitScene = new THREE.Scene();
    const blitCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const blitMat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: { tDiffuse: { value: null } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        varying vec2 vUv;
        void main() { gl_FragColor = vec4(clamp(texture2D(tDiffuse, vUv).rgb, 0.0, 1.0), 1.0); }
      `,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blitMat);
    blitScene.add(quad);

    return {
      renderToPixels(cam, exposure, pixelBuf) {
        if (!curComposer || !curComposer.passes?.length) {
          fallback.renderToPixels(cam, exposure, pixelBuf);
          return;
        }
        const prevRT = curRenderer.getRenderTarget();
        const prevRenderToScreen = curComposer.renderToScreen;
        const prevExp = curRenderer.toneMappingExposure;
        const savedPassCams = [];
        try {
          for (const pass of curComposer.passes) {
            if (pass && 'camera' in pass && pass.camera) {
              savedPassCams.push([pass, pass.camera]);
              pass.camera = cam;
            }
          }
          curRenderer.toneMappingExposure = exposure;
          curComposer.renderToScreen = false;
          curComposer.render();

          blitMat.uniforms.tDiffuse.value = curComposer.readBuffer.texture;
          curRenderer.setRenderTarget(ldrRT);
          curRenderer.clear();
          curRenderer.render(blitScene, blitCam);
          curRenderer.readRenderTargetPixels(ldrRT, 0, 0, width, height, pixelBuf);
        } finally {
          for (const [pass, origCam] of savedPassCams) pass.camera = origCam;
          curComposer.renderToScreen = prevRenderToScreen;
          curRenderer.toneMappingExposure = prevExp;
          curRenderer.setRenderTarget(prevRT);
        }
      },
      dispose() {
        fallback.dispose();
        ldrRT.dispose();
        quad.geometry.dispose();
        blitMat.dispose();
      },
    };
  }

  // Smoothly fly any actively-recording scene cameras when user clicks Go on a saved View
  function flyRecordingCameras(position, target, fov = null, ms = 1400) {
    if (!activeRecs.size) return;
    const camIds = new Set();
    for (const [vidId, rec] of activeRecs) {
      if (rec.paused) continue;
      const vid = state.videos.find(v => v.id === vidId);
      if (vid && vid.cameraId && vid.cameraId !== 'viewport' && vid.cameraId !== activeCamViewId) {
        camIds.add(vid.cameraId);
      }
    }
    if (!camIds.size) return;

    const endPos = position.clone();
    const endTarget = target.clone();
    const dummy = new THREE.PerspectiveCamera();
    dummy.position.copy(endPos);
    dummy.lookAt(endTarget);
    const endQuat = dummy.quaternion.clone().normalize();
    const endFocus = Math.max(1, endPos.distanceTo(endTarget));

    for (const camId of camIds) {
      const camData = state.cameras.find(c => c.id === camId);
      const rig = rigById.get(camId);
      if (!camData) continue;
      captureRigTransform(camData);
      const p0 = new THREE.Vector3(...(camData.pos || [12, 5, 16]));
      const q0 = new THREE.Quaternion(...(camData.quat || [0, 0, 0, 1])).normalize();
      const fov0 = camData.fov || 45;
      const fov1 = Number.isFinite(fov) ? fov : fov0;
      const start = performance.now();
      const step = now => {
        const k = Math.min(1, (now - start) / Math.max(1, ms));
        const e = k * k * k * (k * (k * 6 - 15) + 10);
        const curP = p0.clone().lerp(endPos, e);
        const curQ = q0.clone().slerp(endQuat, e).normalize();
        camData.pos = [Number(curP.x.toFixed(3)), Number(curP.y.toFixed(3)), Number(curP.z.toFixed(3))];
        camData.quat = [Number(curQ.x.toFixed(6)), Number(curQ.y.toFixed(6)), Number(curQ.z.toFixed(6)), Number(curQ.w.toFixed(6))];
        camData.fov = Number((fov0 + (fov1 - fov0) * e).toFixed(1));
        camData.focusDist = Number(endFocus.toFixed(2));
        if (rig) {
          rig.position.copy(curP);
          rig.quaternion.copy(curQ);
          updateCameraFrustum(THREE, rig, camData);
        }
        if (k < 1) requestAnimationFrame(step);
        else persist();
      };
      requestAnimationFrame(step);
    }
  }

  function drawDomCover(ctx, dom, dstW, dstH) {
    const srcW = dom.width || dstW;
    const srcH = dom.height || dstH;
    const srcAsp = srcW / Math.max(1, srcH);
    const dstAsp = dstW / Math.max(1, dstH);
    let sx = 0, sy = 0, sw = srcW, sh = srcH;
    if (srcAsp > dstAsp) {
      sw = Math.round(srcH * dstAsp);
      sx = Math.round((srcW - sw) * 0.5);
    } else if (srcAsp < dstAsp) {
      sh = Math.round(srcW / dstAsp);
      sy = Math.round((srcH - sh) * 0.5);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(dom, sx, sy, sw, sh, 0, 0, dstW, dstH);
  }

  function startRecording(vid) {
    if (!curRenderer || !curScene || activeRecs.has(vid.id)) return;
    const [baseW, baseH] = RES_MAP[vid.resolution] || [1920, 1080];
    const aspect = ASPECT_MAP[vid.aspect] || (baseW / baseH);
    const width = Math.round(baseH * aspect);
    const height = baseH;
    const fps = Math.max(15, Math.min(60, Number(vid.fps) || 30));

    // Save current WebGL/Composer buffer dimensions and switch internal backing buffer
    // to true native recording resolution (updateStyle=false keeps the 3D tab layout untouched!)
    const prevPR = curRenderer.getPixelRatio();
    const prevSize = curRenderer.getSize(new THREE.Vector2());
    const prevAspect = curCamera ? curCamera.aspect : (width / height);
    if (activeRecs.size === 0) {
      curRenderer.setPixelRatio(1);
      curRenderer.setSize(width, height, false);
      if (curComposer) {
        curComposer.setPixelRatio(1);
        curComposer.setSize(width, height);
      }
    }

    const recCanvas = document.createElement('canvas');
    recCanvas.width = width;
    recCanvas.height = height;
    const ctx = recCanvas.getContext('2d', { alpha: false, desynchronized: true });

    const stream = recCanvas.captureStream(fps);
    const mimeType = pickMimeType(vid.format);
    const options = { videoBitsPerSecond: Math.max(20, Number(vid.bitrate) || 28) * 1_000_000 };
    if (mimeType) options.mimeType = mimeType;

    function promptSaveRecordedVideo(blob, meta) {
      const backdrop = document.createElement('div');
      backdrop.className = 'rs-backdrop';
      const mb = (blob.size / (1024 * 1024)).toFixed(2);
      backdrop.innerHTML = `
        <div class="rs-modal compact" role="dialog" aria-modal="true" aria-label="Save Recorded Video">
          <div class="rs-m-hdr">
            <div class="rs-m-title"><span class="rs-dot"></span><span>Save Recorded Clip</span></div>
            <button type="button" class="rs-icon-btn" data-close>×</button>
          </div>
          <div class="rs-m-body" style="padding:16px;gap:12px">
            <div style="font-size:12.5px;color:var(--muted,#94a3b8);line-height:1.5">
              <strong style="color:var(--ink,#e2e8f0)">${meta.name.replace(/</g, '&lt;')}</strong>
              · ${meta.width}×${meta.height} · ${meta.fps} fps · ${mb} MB
            </div>
            <div style="display:flex;flex-direction:column;gap:8px">
              <button type="button" class="rs-btn primary" data-save-sys>Save to System (Send to Video Edit)</button>
              <button type="button" class="rs-btn" data-save-pc>Save to PC (Choose Folder…)</button>
              <button type="button" class="rs-btn" data-save-both>Save to System &amp; PC</button>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(backdrop);
      const close = () => backdrop.remove();
      backdrop.querySelector('[data-close]').onclick = close;
      const saveSys = async () => {
        await saveMediaItemWithOverwritePrompt({
          bucket: 'system_clips',
          name: meta.name,
          mime: meta.mime,
          width: meta.width,
          height: meta.height,
          fps: meta.fps,
          duration: meta.duration,
          blob,
        });
      };
      const savePc = async () => {
        const safeName = (meta.name || 'clip').replace(/[^a-z0-9_-]+/gi, '_');
        await saveBlobToPc(blob, `${safeName}_${Date.now()}.${meta.ext}`, { [meta.mime || 'video/webm']: [`.${meta.ext}`] });
      };
      backdrop.querySelector('[data-save-sys]').onclick = async () => { await saveSys(); close(); };
      backdrop.querySelector('[data-save-pc]').onclick = async () => { await savePc(); close(); };
      backdrop.querySelector('[data-save-both]').onclick = async () => { await saveSys(); await savePc(); close(); };
    }

    const recStartMs = performance.now();
    const recorder = new MediaRecorder(stream, options);
    const chunks = [];
    recorder.ondataavailable = e => { if (e.data && e.data.size > 0) chunks.push(e.data); };
    recorder.onstop = () => {
      const ext = (mimeType && mimeType.includes('mp4')) ? 'mp4' : 'webm';
      const blob = new Blob(chunks, { type: mimeType || 'video/webm' });
      const duration = Math.max(0.1, (performance.now() - recStartMs) / 1000);
      const mb = (blob.size / (1024 * 1024)).toFixed(2);
      window.rtaLog?.(`Recorded clip "${vid.name || 'Clip'}" (${width}×${height} @ ${fps}fps, ${duration.toFixed(1)}s, ${mb} MB)`, 'ok', 'Video');
      promptSaveRecordedVideo(blob, { name: vid.name || 'Clip', mime: mimeType || 'video/webm', ext, width, height, fps, duration });
    };

    const recState = {
      recorder, chunks, recCanvas, ctx, paused: false, raf: 0, lastFrameMs: 0, startMs: performance.now(),
      prevPR, prevSize, prevAspect, name: vid.name || 'Clip',
    };
    activeRecs.set(vid.id, recState);
    recorder.start(1000);
    window.rtaLog?.(`Started recording "${vid.name || 'Clip'}" (${width}×${height} @ ${fps}fps)…`, 'proc', 'Video');

    const minFrameMs = fps >= 55 ? 0 : (1000 / fps) - 2;
    const dom = curRenderer.domElement;

    function pumpFrame(now) {
      if (!activeRecs.has(vid.id)) return;
      recState.raf = requestAnimationFrame(pumpFrame);
      if (recState.paused) return;
      if (minFrameMs > 0 && now - recState.lastFrameMs < minFrameMs) return;
      recState.lastFrameMs = now;

      // Ensure ResizeObserver didn't shrink backing buffer back to CSS size mid-recording
      if (dom.width !== width || dom.height !== height) {
        curRenderer.setPixelRatio(1);
        curRenderer.setSize(width, height, false);
        if (curComposer) { curComposer.setPixelRatio(1); curComposer.setSize(width, height); }
      }

      const camData = getCameraById(vid.cameraId);
      const sameAsViewport = (camData === 'viewport') || (activeCamViewId && camData.id === activeCamViewId);
      if (activeCamViewId && camData !== 'viewport' && camData.id === activeCamViewId) {
        syncActiveCameraFromViewport(false);
      } else if (camData === 'viewport' && curCamera) {
        curCamera.updateMatrixWorld(true);
      }

      const restoreHelpers = hideHelpersForRender();
      const prevExp = curRenderer.toneMappingExposure;
      const savedPassCams = [];
      try {
        if (camData !== 'viewport' && camData.exposure) {
          curRenderer.toneMappingExposure = prevExp * Math.pow(2, camData.exposure);
        }
        if (sameAsViewport) {
          if (curCamera && Math.abs(curCamera.aspect - (width / height)) > 0.001) {
            curCamera.aspect = width / height;
            curCamera.updateProjectionMatrix();
          }
          if (curComposer && curComposer.passes?.length) {
            curComposer.renderToScreen = true;
            curComposer.render();
          } else if (curCamera) {
            curRenderer.render(curScene, curCamera);
          }
          ctx.drawImage(dom, 0, 0, width, height);
        } else {
          const renderCam = buildPerspectiveFromData(camData, width, height);
          if (curComposer && curComposer.passes?.length) {
            for (const pass of curComposer.passes) {
              if (pass && 'camera' in pass && pass.camera) {
                savedPassCams.push([pass, pass.camera]);
                pass.camera = renderCam;
              }
            }
            curComposer.renderToScreen = true;
            curComposer.render();
          } else {
            curRenderer.render(curScene, renderCam);
          }
          ctx.drawImage(dom, 0, 0, width, height);
        }
      } finally {
        for (const [pass, origCam] of savedPassCams) pass.camera = origCam;
        curRenderer.toneMappingExposure = prevExp;
        restoreHelpers();
        if (!sameAsViewport && curCamera) {
          if (curComposer && curComposer.passes?.length) curComposer.render();
          else curRenderer.render(curScene, curCamera);
        }
      }
    }

    recState.raf = requestAnimationFrame(pumpFrame);
    renderVideoList();
  }

  function togglePauseRecording(vidId) {
    const rec = activeRecs.get(vidId);
    if (!rec) return;
    rec.paused = !rec.paused;
    if (rec.paused && rec.recorder.state === 'recording') rec.recorder.pause();
    else if (!rec.paused && rec.recorder.state === 'paused') rec.recorder.resume();
    renderVideoList();
  }

  function stopRecording(vidId) {
    const rec = activeRecs.get(vidId);
    if (!rec) return;
    if (rec.raf) cancelAnimationFrame(rec.raf);
    activeRecs.delete(vidId);
    if (rec.recorder.state !== 'inactive') rec.recorder.stop();
    // Restore original WebGL & Composer dimensions once all recordings have stopped
    if (activeRecs.size === 0 && curRenderer) {
      curRenderer.setPixelRatio(rec.prevPR);
      curRenderer.setSize(rec.prevSize.x, rec.prevSize.y, false);
      if (curComposer) {
        curComposer.setPixelRatio(rec.prevPR);
        curComposer.setSize(rec.prevSize.x, rec.prevSize.y);
      }
      if (curCamera) {
        curCamera.aspect = rec.prevAspect;
        curCamera.updateProjectionMatrix();
      }
    }
    renderVideoList();
  }

  function openVideoSettingsPopover(vid, anchorBtn) {
    closePop();
    const pop = document.createElement('div');
    pop.className = 'rs-pop';
    pop.style.width = '296px';
    const r = anchorBtn.getBoundingClientRect();
    const topPx = Math.max(14, Math.min(window.innerHeight - 440, r.top - 24));
    pop.style.left = Math.min(window.innerWidth - 314, Math.max(12, r.right + 10)) + 'px';
    pop.style.top = topPx + 'px';
    pop.style.maxHeight = `calc(100vh - ${topPx + 14}px)`;

    pop.innerHTML = `
      <div class="rs-pop-hdr">
        <span>Video Settings · ${vid.name}</span>
        <button type="button" class="rs-icon-btn" data-close>×</button>
      </div>
      <div class="rs-field"><label>Clip Name</label><input type="text" data-vp="name" value="${vid.name.replace(/"/g, '&quot;')}"></div>
      <div class="rs-field">
        <label>Assigned Camera</label>
        <select data-vp="cameraId">
          <option value="viewport" ${vid.cameraId === 'viewport' ? 'selected' : ''}>Active Viewport</option>
          ${state.cameras.map(c => `<option value="${c.id}" ${vid.cameraId === c.id ? 'selected' : ''}>${c.name.replace(/</g, '&lt;')}</option>`).join('')}
        </select>
      </div>
      <div class="rs-grid-2">
        <div class="rs-field">
          <label>Resolution</label>
          <select data-vp="resolution">
            <option value="720p" ${vid.resolution === '720p' ? 'selected' : ''}>720p (1280×720)</option>
            <option value="1080p" ${vid.resolution === '1080p' ? 'selected' : ''}>1080p (1920×1080)</option>
            <option value="1440p" ${vid.resolution === '1440p' ? 'selected' : ''}>1440p (2560×1440)</option>
            <option value="4k" ${vid.resolution === '4k' ? 'selected' : ''}>4K (3840×2160)</option>
          </select>
        </div>
        <div class="rs-field">
          <label>Frame Rate</label>
          <select data-vp="fps">
            <option value="24" ${Number(vid.fps) === 24 ? 'selected' : ''}>24 fps</option>
            <option value="30" ${Number(vid.fps) === 30 ? 'selected' : ''}>30 fps</option>
            <option value="60" ${Number(vid.fps) === 60 ? 'selected' : ''}>60 fps</option>
          </select>
        </div>
      </div>
      <div class="rs-grid-2">
        <div class="rs-field">
          <label>Format / Codec</label>
          <select data-vp="format">
            <option value="webm-vp9" ${vid.format === 'webm-vp9' ? 'selected' : ''}>WebM (VP9)</option>
            <option value="webm-vp8" ${vid.format === 'webm-vp8' ? 'selected' : ''}>WebM (VP8)</option>
            <option value="mp4" ${vid.format === 'mp4' ? 'selected' : ''}>MP4 (H.264)</option>
          </select>
        </div>
        <div class="rs-field">
          <label>Aspect Ratio</label>
          <select data-vp="aspect">
            ${Object.keys(ASPECT_MAP).map(k => `<option value="${k}" ${vid.aspect === k ? 'selected' : ''}>${k}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="rs-field">
        <div class="rs-field-row"><span>Video Bitrate</span><span class="rs-val" data-vp-br>${vid.bitrate} Mbps</span></div>
        <input type="range" min="4" max="40" step="2" value="${vid.bitrate}" data-vp="bitrate">
      </div>
    `;
    document.body.appendChild(pop);
    activePop = pop;

    const commit = () => { persist(); renderVideoList(); };
    pop.querySelector('[data-vp="name"]').oninput = e => { vid.name = e.target.value.trim() || 'Clip'; commit(); };
    pop.querySelector('[data-vp="cameraId"]').onchange = e => { vid.cameraId = e.target.value; commit(); };
    pop.querySelector('[data-vp="resolution"]').onchange = e => { vid.resolution = e.target.value; commit(); };
    pop.querySelector('[data-vp="fps"]').onchange = e => { vid.fps = Number(e.target.value) || 30; commit(); };
    pop.querySelector('[data-vp="format"]').onchange = e => { vid.format = e.target.value; commit(); };
    pop.querySelector('[data-vp="aspect"]').onchange = e => { vid.aspect = e.target.value; commit(); };
    pop.querySelector('[data-vp="bitrate"]').oninput = e => {
      vid.bitrate = Number(e.target.value) || 16;
      pop.querySelector('[data-vp-br]').textContent = `${vid.bitrate} Mbps`;
      commit();
    };
    pop.querySelector('[data-close]').onclick = closePop;
  }

  function renderVideoList() {
    if (!vidListEl) return;
    vidListEl.innerHTML = '';
    state.videos.forEach((vid, idx) => {
      const rec = activeRecs.get(vid.id);
      const card = document.createElement('div');
      card.className = 'rs-vid-card';
      const camOpts = `<option value="viewport" ${vid.cameraId === 'viewport' ? 'selected' : ''}>Active Viewport</option>` +
        state.cameras.map(c => `<option value="${c.id}" ${vid.cameraId === c.id ? 'selected' : ''}>${c.name.replace(/</g, '&lt;')}</option>`).join('');

      card.innerHTML = `
        <div class="rs-vid-top">
          <span class="rs-name" title="${vid.name}">${vid.name}</span>
          <span class="rs-badge ${rec ? 'rec' : ''}">${rec ? (rec.paused ? 'PAUSED' : 'REC') : `${vid.resolution} · ${vid.fps}fps`}</span>
          <button type="button" class="rs-icon-btn" data-vgear title="Video settings">⚙</button>
          <button type="button" class="rs-icon-btn" data-vrm title="Delete clip layer">×</button>
        </div>
        <div class="rs-vid-ctrls">
          <select data-vcam title="Assign camera to record" ${rec ? 'disabled' : ''}>${camOpts}</select>
          ${rec
            ? `<button type="button" class="rs-icon-btn pause-btn" data-vpause title="${rec.paused ? 'Resume recording (jump cut)' : 'Pause recording'}">${rec.paused ? '▶' : '⏸'}</button>
               <button type="button" class="rs-icon-btn stop-btn" data-vstop title="Stop & Save Video">⏹</button>`
            : `<button type="button" class="rs-icon-btn rec-btn" data-vrec title="Record from assigned camera">●</button>`}
        </div>
      `;

      card.querySelector('[data-vcam]').onchange = e => {
        vid.cameraId = e.target.value;
        persist();
      };
      card.querySelector('[data-vgear]').onclick = e => {
        e.stopPropagation();
        openVideoSettingsPopover(vid, e.currentTarget);
      };
      card.querySelector('[data-vrm]').onclick = () => {
        if (activeRecs.has(vid.id)) stopRecording(vid.id);
        state.videos.splice(idx, 1);
        persist();
        renderVideoList();
      };
      const recBtn = card.querySelector('[data-vrec]');
      if (recBtn) recBtn.onclick = () => startRecording(vid);
      const pauseBtn = card.querySelector('[data-vpause]');
      if (pauseBtn) pauseBtn.onclick = () => togglePauseRecording(vid.id);
      const stopBtn = card.querySelector('[data-vstop]');
      if (stopBtn) stopBtn.onclick = () => stopRecording(vid.id);

      vidListEl.appendChild(card);
    });
  }

  // ---------- Top-Left 3D Viewport HUD (View / Camera Switcher + Dynamic Split Layout Icons)
  const STANDARD_VIEWS = [
    { value: 'perspective', label: 'Perspective' },
    { value: 'front',       label: 'Front (Ortho)' },
    { value: 'back',        label: 'Back (Ortho)' },
    { value: 'left',        label: 'Left (Ortho)' },
    { value: 'right',       label: 'Right (Ortho)' },
    { value: 'top',         label: 'Top (Ortho)' },
  ];
  const ORTHO_VIEWS = new Set(['front', 'back', 'left', 'right', 'top']);

  let currentVpView = 'perspective';
  let savedPerspectivePose = null;
  let orbitAutoSwitchBound = false;

  function saveCurrentPerspectivePose() {
    if (!curCamera || !curControls || curCamera.isOrthographicCamera) return;
    savedPerspectivePose = {
      pos: curCamera.position.clone(),
      target: curControls.target.clone(),
      fov: curCamera.fov,
      zoom: curCamera.zoom || 1,
      near: curCamera.near,
      far: curCamera.far,
    };
  }

  function restorePerspectivePose() {
    if (!savedPerspectivePose || !curCamera || !curControls) return false;
    curCamera.position.copy(savedPerspectivePose.pos);
    curCamera.fov = savedPerspectivePose.fov;
    curCamera.zoom = savedPerspectivePose.zoom;
    curCamera.near = savedPerspectivePose.near;
    curCamera.far = savedPerspectivePose.far;
    curCamera.clearViewOffset();
    curCamera.updateProjectionMatrix();
    curControls.target.copy(savedPerspectivePose.target);
    curControls.update();
    return true;
  }

  function bindOrbitAutoSwitch() {
    if (orbitAutoSwitchBound || !curRenderer?.domElement) return;
    orbitAutoSwitchBound = true;
    const dom = curRenderer.domElement;
    let downPos = null;
    dom.addEventListener('pointerdown', e => {
      // Left-drag without Shift/Ctrl = OrbitControls rotate (skip if any 3D transform gizmo is dragging)
      if (e.button === 0 && !e.shiftKey && !e.ctrlKey && !e.metaKey && !transformControls?.dragging && !window.isAnyTransformGizmoDragging?.()) {
        downPos = [e.clientX, e.clientY];
      } else {
        downPos = null;
      }
    });
    dom.addEventListener('pointermove', e => {
      if (!downPos || transformControls?.dragging || window.isAnyTransformGizmoDragging?.()) {
        downPos = null;
        return;
      }
      if (Math.hypot(e.clientX - downPos[0], e.clientY - downPos[1]) < 4) return;
      downPos = null;
      if (!activeCamViewId && currentVpView !== 'perspective') {
        currentVpView = 'perspective';
        if (vpViewSelect) vpViewSelect.value = 'perspective';
        window.setViewportProjectionMode?.(false, { matchDistance: true });
      }
    });
    dom.addEventListener('pointerup', () => {
      downPos = null;
      if (!activeCamViewId && currentVpView === 'perspective') {
        saveCurrentPerspectivePose();
      }
    });
  }

  function buildViewSelectHtml(selectedVal = 'perspective') {
    const std = STANDARD_VIEWS.map(v => `<option value="${v.value}" ${selectedVal === v.value ? 'selected' : ''}>${v.label}</option>`).join('');
    const cams = state.cameras.length
      ? `<optgroup label="Cameras">${state.cameras.map(c => `<option value="cam:${c.id}" ${selectedVal === 'cam:' + c.id ? 'selected' : ''}>🎥 ${c.name.replace(/</g, '&lt;')}</option>`).join('')}</optgroup>`
      : '';
    return std + cams;
  }

  function applyStandardViewToCam(viewName, cam, target, fixedDist = null) {
    if (!cam || !target) return;
    const dist = Number.isFinite(fixedDist) && fixedDist > 0 ? fixedDist : Math.max(8, cam.position.distanceTo(target));
    const dirs = {
      perspective: new THREE.Vector3(0.65, 0.42, 0.78).normalize(),
      front:       new THREE.Vector3(0, 0, 1),
      back:        new THREE.Vector3(0, 0, -1),
      left:        new THREE.Vector3(-1, 0, 0),
      right:       new THREE.Vector3(1, 0, 0),
      top:         new THREE.Vector3(0, 1, 1e-4).normalize(),
    };
    const d = dirs[viewName] || dirs.perspective;
    cam.position.copy(target).addScaledVector(d, dist);
    cam.lookAt(target);
    cam.updateMatrixWorld(true);
  }

  function applyMainViewportSelection(val) {
    if (!val) return;
    // Save current Perspective pose whenever leaving Perspective for another view
    if (!activeCamViewId && currentVpView === 'perspective' && val !== 'perspective') {
      saveCurrentPerspectivePose();
    }
    if (val.startsWith('cam:')) {
      window.setViewportProjectionMode?.(false, { matchDistance: false });
      const camData = state.cameras.find(c => c.id === val.slice(4));
      if (camData) {
        currentVpView = val;
        enterCameraView(camData);
      }
      return;
    }
    if (activeCamViewId) exitCameraView();
    if (!curCamera || !curControls) return;
    currentVpView = val;
    if (val === 'perspective') {
      window.setViewportProjectionMode?.(false, { matchDistance: false });
      restorePerspectivePose();
    } else if (ORTHO_VIEWS.has(val)) {
      const fovHalf = THREE.MathUtils.degToRad((curCamera.fov || 45) * 0.5);
      const curDist = Math.max(8, curCamera.position.distanceTo(curControls.target));
      const halfH = curCamera.isOrthographicCamera && curCamera._ortho?.halfH
        ? curCamera._ortho.halfH
        : Math.max(1, curDist * Math.tan(fovHalf) / Math.max(0.05, curCamera.zoom || 1));
      const idealDist = Math.max(8, Math.min(2000, halfH / Math.max(0.05, Math.tan(fovHalf))));
      applyStandardViewToCam(val, curCamera, curControls.target, idealDist);
      window.setViewportProjectionMode?.(true, { halfHeight: halfH });
      curControls.update();
    } else {
      window.setViewportProjectionMode?.(false, { matchDistance: false });
      applyStandardViewToCam(val, curCamera, curControls.target);
      curControls.update();
    }
    if (vpViewSelect) vpViewSelect.value = val;
  }

  function syncViewportHudOptions() {
    if (vpViewSelect) {
      const wanted = activeCamViewId ? `cam:${activeCamViewId}` : (currentVpView || 'perspective');
      vpViewSelect.innerHTML = buildViewSelectHtml(wanted);
      if ([...vpViewSelect.options].some(o => o.value === wanted)) vpViewSelect.value = wanted;
    }
    for (const pane of splitPanes) {
      if (!pane.sel) continue;
      const curVal = pane.view;
      pane.sel.innerHTML = buildViewSelectHtml(curVal);
      if ([...pane.sel.options].some(o => o.value === curVal)) pane.sel.value = curVal;
      else { pane.view = 'perspective'; pane.sel.value = 'perspective'; }
    }
  }

  function destroySplitView() {
    if (splitRaf) { cancelAnimationFrame(splitRaf); splitRaf = 0; }
    for (const p of splitPanes) { if (p.pipe) p.pipe.dispose(); }
    splitPanes = [];
    if (splitGridEl) { splitGridEl.remove(); splitGridEl = null; }
  }

  function setSplitView(n) {
    const host = document.getElementById('view3d');
    if (!host) return;
    splitCount = Math.max(1, Math.min(4, Number(n) || 1));
    if (vpViewSelect) vpViewSelect.hidden = splitCount > 1;
    vpHudEl?.querySelectorAll('[data-split]').forEach(b => {
      b.classList.toggle('active', Number(b.dataset.split) === splitCount);
    });
    destroySplitView();
    if (splitCount === 1) return;

    const defaults = splitCount === 2
      ? ['perspective', state.cameras[0] ? `cam:${state.cameras[0].id}` : 'top']
      : splitCount === 3
        ? ['perspective', 'front', 'top']
        : ['perspective', 'front', 'right', 'top'];

    splitGridEl = document.createElement('div');
    splitGridEl.className = `rs-split-grid n${splitCount}`;
    host.appendChild(splitGridEl);

    const baseTarget = curControls ? curControls.target.clone() : new THREE.Vector3(0, 0, 0);
    const baseDist = curCamera ? Math.max(10, curCamera.position.distanceTo(baseTarget)) : 32;
    const baseOrthoHalfH = curCamera?.isOrthographicCamera && curCamera._ortho?.halfH
      ? curCamera._ortho.halfH
      : Math.max(2, baseDist * Math.tan(THREE.MathUtils.degToRad(22.5)));

    defaults.forEach((defView, idx) => {
      const paneEl = document.createElement('div');
      paneEl.className = 'rs-pane' + (idx === 0 ? ' active' : '');
      const canvas = document.createElement('canvas');
      const hud = document.createElement('div');
      hud.className = 'rs-pane-hud';
      const sel = document.createElement('select');
      sel.className = 'rs-hud-sel';
      sel.innerHTML = buildViewSelectHtml(defView);
      sel.value = defView;
      hud.appendChild(sel);
      paneEl.appendChild(canvas);
      paneEl.appendChild(hud);
      splitGridEl.appendChild(paneEl);

      const paneCam = new THREE.PerspectiveCamera(45, 16 / 9, 0.2, 2000);
      const paneOrthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, -4000, 8000);
      const paneTarget = baseTarget.clone();
      paneCam.position.copy(paneTarget).add(new THREE.Vector3(0.65, 0.42, 0.78).normalize().multiplyScalar(baseDist));
      paneCam.lookAt(paneTarget);
      const initPerspPos = paneCam.position.clone();
      if (!defView.startsWith('cam:') && defView !== 'perspective') {
        applyStandardViewToCam(defView, paneCam, paneTarget);
      }

      const pane = {
        el: paneEl, canvas, ctx: canvas.getContext('2d'), sel,
        view: defView, cam: paneCam, orthoCam: paneOrthoCam, orthoHalfH: baseOrthoHalfH, target: paneTarget,
        savedPerspPos: initPerspPos, savedPerspTarget: paneTarget.clone(),
        pipe: null, pix: null, imgData: null, rw: 0, rh: 0,
      };

      sel.onchange = e => {
        const nextView = e.target.value;
        if (pane.view === 'perspective' && nextView !== 'perspective') {
          pane.savedPerspPos = pane.cam.position.clone();
          pane.savedPerspTarget = pane.target.clone();
        }
        pane.view = nextView;
        if (nextView === 'perspective') {
          pane.cam.position.copy(pane.savedPerspPos);
          pane.target.copy(pane.savedPerspTarget);
          pane.cam.lookAt(pane.target);
        } else if (!nextView.startsWith('cam:')) {
          applyStandardViewToCam(nextView, pane.cam, pane.target);
        }
      };

      // Interactive click-to-activate + drag-to-orbit (auto-switches cardinal views to Perspective) + wheel-to-zoom
      let dragging = false, lx = 0, ly = 0;
      paneEl.addEventListener('pointerdown', e => {
        if (e.target.closest('select')) return;
        splitPanes.forEach(p => p.el.classList.toggle('active', p === pane));
        dragging = true; lx = e.clientX; ly = e.clientY;
        paneEl.setPointerCapture?.(e.pointerId);
      });
      paneEl.addEventListener('pointermove', e => {
        if (!dragging || pane.view.startsWith('cam:')) return;
        const dx = e.clientX - lx, dy = e.clientY - ly;
        if (Math.hypot(dx, dy) < 1) return;
        lx = e.clientX; ly = e.clientY;
        if (pane.view !== 'perspective') {
          pane.view = 'perspective';
          pane.sel.value = 'perspective';
        }
        const off = pane.cam.position.clone().sub(pane.target);
        const sph = new THREE.Spherical().setFromVector3(off);
        sph.theta -= dx * 0.007;
        sph.phi = Math.max(0.08, Math.min(Math.PI - 0.08, sph.phi - dy * 0.007));
        off.setFromSpherical(sph);
        pane.cam.position.copy(pane.target).add(off);
        pane.cam.lookAt(pane.target);
        pane.savedPerspPos = pane.cam.position.clone();
        pane.savedPerspTarget = pane.target.clone();
      });
      paneEl.addEventListener('pointerup', () => { dragging = false; });
      paneEl.addEventListener('wheel', e => {
        if (pane.view.startsWith('cam:')) return;
        e.preventDefault();
        const factor = e.deltaY > 0 ? 1.12 : 0.89;
        if (ORTHO_VIEWS.has(pane.view)) {
          pane.orthoHalfH = Math.max(0.5, Math.min(2000, pane.orthoHalfH * factor));
          return;
        }
        const off = pane.cam.position.clone().sub(pane.target);
        off.multiplyScalar(Math.max(0.2, Math.min(10, factor)));
        if (off.length() > 2 && off.length() < 500) {
          pane.cam.position.copy(pane.target).add(off);
          pane.cam.lookAt(pane.target);
          if (pane.view === 'perspective') pane.savedPerspPos = pane.cam.position.clone();
        }
      }, { passive: false });

      splitPanes.push(pane);
    });

    let lastDraw = 0;
    function tickSplit(now) {
      if (splitCount <= 1 || !splitGridEl) return;
      splitRaf = requestAnimationFrame(tickSplit);
      if (now - lastDraw < 48 || !curRenderer || !curScene) return; // ~20fps smooth multi-pane
      lastDraw = now;
      const baseExp = curRenderer.toneMappingExposure || 1.0;

      for (const p of splitPanes) {
        const rect = p.el.getBoundingClientRect();
        const w = Math.max(120, Math.min(720, Math.round(rect.width)));
        const h = Math.max(90, Math.min(540, Math.round(rect.height)));
        if (w !== p.rw || h !== p.rh) {
          if (p.pipe) p.pipe.dispose();
          p.rw = w; p.rh = h;
          p.canvas.width = w; p.canvas.height = h;
          p.pipe = createToneMapPipeline(w, h);
          p.pix = new Uint8Array(w * h * 4);
          p.imgData = p.ctx.createImageData(w, h);
        }

        let useCam;
        let effExp = baseExp;
        if (p.view.startsWith('cam:')) {
          const cd = state.cameras.find(c => c.id === p.view.slice(4));
          useCam = buildPerspectiveFromData(cd || 'viewport', w, h);
          if (cd && cd.exposure) effExp = baseExp * Math.pow(2, cd.exposure);
        } else if (ORTHO_VIEWS.has(p.view)) {
          const asp = w / h;
          const hh = Math.max(0.5, p.orthoHalfH || 25);
          p.orthoCam.left = -hh * asp;
          p.orthoCam.right = hh * asp;
          p.orthoCam.top = hh;
          p.orthoCam.bottom = -hh;
          p.orthoCam.position.copy(p.cam.position);
          p.orthoCam.quaternion.copy(p.cam.quaternion);
          p.orthoCam.updateProjectionMatrix();
          p.orthoCam.updateMatrixWorld(true);
          useCam = p.orthoCam;
        } else {
          p.cam.aspect = w / h;
          p.cam.updateProjectionMatrix();
          useCam = p.cam;
        }

        const restoreHelpers = p.view.startsWith('cam:') ? hideHelpersForRender() : null;
        const isOrthoPane = ORTHO_VIEWS.has(p.view);
        const savedFog = isOrthoPane && curScene ? curScene.fog : undefined;
        const savedCloudOps = [];
        if (isOrthoPane && curScene) {
          curScene.fog = null;
          const cg = curScene.getObjectByName('_rtaClouds');
          if (cg) {
            cg.traverse(o => {
              if (o.isMesh && o.material && typeof o.material.opacity === 'number') {
                savedCloudOps.push([o.material, o.material.opacity]);
                o.material.opacity *= 0.08;
              }
            });
          }
        }
        try {
          p.pipe.renderToPixels(useCam, effExp, p.pix);
        } finally {
          for (const [m, op] of savedCloudOps) m.opacity = op;
          if (isOrthoPane && curScene) curScene.fog = savedFog;
          if (restoreHelpers) restoreHelpers();
        }
        const out = p.imgData.data;
        for (let y = 0; y < h; y++) {
          const sr = (h - 1 - y) * w * 4;
          const dr = y * w * 4;
          out.set(p.pix.subarray(sr, sr + w * 4), dr);
        }
        p.ctx.putImageData(p.imgData, 0, 0);
      }
    }
    splitRaf = requestAnimationFrame(tickSplit);
  }

  function ensureViewportHud() {
    const host = document.getElementById('view3d');
    if (!host || vpHudEl) return;
    vpHudEl = document.createElement('div');
    vpHudEl.id = 'rsViewportHud';
    vpHudEl.innerHTML = `
      <select class="rs-hud-sel" data-vp-view title="Switch 3D Viewport View or Camera">
        ${buildViewSelectHtml('perspective')}
      </select>
      <div class="rs-split-grp" title="Split 3D Viewport layout">
        <button type="button" class="rs-split-btn active" data-split="1" title="Single Viewport" aria-label="Single Viewport">
          <svg viewBox="0 0 18 18"><rect x="2" y="2.5" width="14" height="13" rx="2"/></svg>
        </button>
        <button type="button" class="rs-split-btn" data-split="2" title="2-Pane Split Viewport" aria-label="2-Pane Split Viewport">
          <svg viewBox="0 0 18 18"><rect x="2" y="2.5" width="14" height="13" rx="2"/><line x1="9" y1="2.5" x2="9" y2="15.5"/></svg>
        </button>
        <button type="button" class="rs-split-btn" data-split="3" title="3-Pane Split Viewport" aria-label="3-Pane Split Viewport">
          <svg viewBox="0 0 18 18"><rect x="2" y="2.5" width="14" height="13" rx="2"/><line x1="9.5" y1="2.5" x2="9.5" y2="15.5"/><line x1="9.5" y1="9" x2="16" y2="9"/></svg>
        </button>
        <button type="button" class="rs-split-btn" data-split="4" title="4-Pane Quad Viewport" aria-label="4-Pane Quad Viewport">
          <svg viewBox="0 0 18 18"><rect x="2" y="2.5" width="14" height="13" rx="2"/><line x1="9" y1="2.5" x2="9" y2="15.5"/><line x1="2" y1="9" x2="16" y2="9"/></svg>
        </button>
      </div>
    `;
    host.appendChild(vpHudEl);
    vpViewSelect = vpHudEl.querySelector('[data-vp-view]');
    vpViewSelect.onchange = e => applyMainViewportSelection(e.target.value);
    vpHudEl.querySelectorAll('[data-split]').forEach(btn => {
      btn.onclick = () => setSplitView(Number(btn.dataset.split));
    });
    vpHudEl.appendChild(createTransformModeWidget({ compact: true }));
  }

  // ---------- Wire Panel Buttons
  panel?.querySelector('#btnCreateStudioCamera')?.addEventListener('click', createCamera);

  camGizmoBar?.querySelectorAll('[data-cgmode]').forEach(btn => {
    btn.onclick = () => {
      gizmoMode = btn.dataset.cgmode;
      syncCameraGizmo();
    };
  });
  camGizmoBar?.querySelector('[data-cgact="dup"]')?.addEventListener('click', () => {
    if (selectedCamId) duplicateCamera(selectedCamId);
  });

  panel?.querySelector('#neuralStrength')?.addEventListener('input', e => {
    const valEl = panel.querySelector('#neuralStrengthVal');
    if (valEl) valEl.textContent = `${e.target.value}%`;
  });

  const neuralNoteEl = panel?.querySelector('#neuralEngineNote');
  if (neuralNoteEl) {
    fetch('/api/neural_render/status')
      .then(r => r.ok ? r.json() : null)
      .then(info => {
        if (info?.engine_label) {
          neuralNoteEl.textContent = `Engine: ${info.engine_label}`;
        }
      })
      .catch(() => {});
  }

  panel?.querySelector('#btnPhoto')?.addEventListener('click', () => {
    const camId = panel.querySelector('#photoCamSelect')?.value || 'viewport';
    const resKey = panel.querySelector('#photoRes')?.value || '1080p';
    const [w, h] = RES_MAP[resKey] || [1920, 1080];
    const samples = Math.max(4, Number(panel.querySelector('#photoSamples')?.value) || 32);
    const denoise = !!panel.querySelector('#photoDenoise')?.checked;
    const neuralPass = !!panel.querySelector('#photoNeural')?.checked;
    openIsolatedRenderWindow({ title: 'Render Photo', width: w, height: h, targetSamples: samples, cameraId: camId, denoise, upscaleTo4k: false, neuralPass });
  });

  panel?.querySelector('#btnStill4k')?.addEventListener('click', () => {
    const camId = panel.querySelector('#still4kCamSelect')?.value || 'viewport';
    const method = panel.querySelector('#still4kMethod')?.value || 'ai';
    const ai = method === 'ai';
    const [w, h] = ai ? [1920, 1080] : [3840, 2160];
    const samples = Math.max(8, Number(panel.querySelector('#still4kSamples')?.value) || 64);
    const denoise = !!panel.querySelector('#still4kDenoise')?.checked;
    const neuralPass = !!panel.querySelector('#still4kNeural')?.checked;
    openIsolatedRenderWindow({ title: '4K Render', width: w, height: h, targetSamples: samples, cameraId: camId, denoise, upscaleTo4k: ai, neuralPass });
  });

  panel?.querySelector('#btnCreateVideoClip')?.addEventListener('click', () => openVideoSettingsModal(null));

  panel?.querySelector('#btnSaveImg')?.addEventListener('click', () => {
    if (onCaptureScene) onCaptureScene();
  });

  function attachScene(ctx) {
    if (!ctx) return;
    if (ctx.scene) curScene = ctx.scene;
    if (ctx.camera) curCamera = ctx.camera;
    if (ctx.renderer) curRenderer = ctx.renderer;
    if (ctx.composer) curComposer = ctx.composer;
    if (ctx.controls) curControls = ctx.controls;
    if (curScene && camGroup.parent !== curScene) curScene.add(camGroup);
    ensureGizmo();
    ensureViewportHud();
    bindOrbitAutoSwitch();
    bindCameraOrbitSync();
    syncCameraGizmo();
    syncViewportHudOptions();
  }

  function reload() {
    closePop();
    exitCameraView();
    setSplitView(1);
    currentVpView = 'perspective';
    savedPerspectivePose = null;
    for (const vidId of [...activeRecs.keys()]) stopRecording(vidId);
    selectedCamId = null;
    state = loadState(sceneKey());
    rebuildCameraRigs();
    renderCameraList();
    renderVideoList();
    ensureViewportHud();
    syncViewportHudOptions();
  }

  function findCamera(idOrName) {
    if (!idOrName) return state.cameras.find(c => c.id === selectedCamId) || state.cameras[0] || null;
    const s = String(idOrName).trim().toLowerCase();
    const direct = state.cameras.find(c => c.id === idOrName)
      || state.cameras.find(c => c.name.toLowerCase() === s)
      || state.cameras.find(c => c.name.toLowerCase().includes(s));
    if (direct) return direct;
    const ord = /^cam(?:era)?\s*(\d+)$/i.exec(s);
    if (ord) {
      const idx = Number(ord[1]) - 1;
      if (idx >= 0 && idx < state.cameras.length) return state.cameras[idx];
    }
    return null;
  }

  function applyPoseToCameraData(camData, { pos, target, quat, rollDeg = 0 } = {}) {
    if (!camData) return camData;
    if (Array.isArray(pos) && pos.length >= 3) {
      camData.pos = [Number(pos[0]), Number(pos[1]), Number(pos[2])];
    }
    if (Array.isArray(quat) && quat.length >= 4) {
      const q = new THREE.Quaternion(Number(quat[0]), Number(quat[1]), Number(quat[2]), Number(quat[3])).normalize();
      camData.quat = [q.x, q.y, q.z, q.w].map(n => Number(n.toFixed(6)));
    } else if (Array.isArray(target) && target.length >= 3) {
      const eye = new THREE.Vector3(...(camData.pos || [12, 5, 16]));
      const tgt = new THREE.Vector3(Number(target[0]), Number(target[1]), Number(target[2]));
      const m = new THREE.Matrix4().lookAt(eye, tgt, new THREE.Vector3(0, 1, 0));
      const q = new THREE.Quaternion().setFromRotationMatrix(m);
      if (Number(rollDeg)) {
        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
        q.premultiply(new THREE.Quaternion().setFromAxisAngle(fwd, THREE.MathUtils.degToRad(Number(rollDeg))));
      }
      camData.quat = [q.x, q.y, q.z, q.w].map(n => Number(n.toFixed(6)));
      camData.focusDist = Number(Math.max(0.5, eye.distanceTo(tgt)).toFixed(2));
    } else if (Number(rollDeg)) {
      const q = new THREE.Quaternion(...(camData.quat || [0, 0, 0, 1])).normalize();
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
      q.premultiply(new THREE.Quaternion().setFromAxisAngle(fwd, THREE.MathUtils.degToRad(Number(rollDeg))));
      camData.quat = [q.x, q.y, q.z, q.w].map(n => Number(n.toFixed(6)));
    }
    const rig = rigById.get(camData.id);
    if (rig) {
      rig.position.set(...camData.pos);
      rig.quaternion.set(...camData.quat).normalize();
      updateCameraFrustum(THREE, rig, camData);
    }
    if (activeCamViewId === camData.id) applyCamDataToViewport(camData);
    return camData;
  }

  function createCameraWithOptions(opts = {}) {
    createCamera();
    const camData = state.cameras[state.cameras.length - 1];
    if (!camData) return null;
    return updateCameraData(camData.id, opts);
  }

  function updateCameraData(idOrName, patch = {}) {
    const camData = typeof idOrName === 'object' ? idOrName : findCamera(idOrName);
    if (!camData) return null;
    const oldAsp = ASPECT_MAP[camData.aspect] || (16 / 9);
    if (patch.name != null) camData.name = String(patch.name).trim() || camData.name;
    if (patch.visible != null) camData.visible = !!patch.visible;
    if (patch.sensorPreset && SENSOR_PRESETS[patch.sensorPreset]) {
      camData.sensorPreset = patch.sensorPreset;
      if (patch.sensorPreset !== 'custom') camData.sensorWidth = SENSOR_PRESETS[patch.sensorPreset].width;
    }
    if (patch.sensorWidth != null) camData.sensorWidth = Math.max(8, Math.min(70, Number(patch.sensorWidth) || 36));
    if (patch.sensorFit) camData.sensorFit = patch.sensorFit;
    if (patch.aspect && ASPECT_MAP[patch.aspect]) camData.aspect = patch.aspect;
    if (patch.camType === 'orthographic' || patch.camType === 'perspective') camData.camType = patch.camType;
    if (patch.zoom != null) camData.zoom = Math.max(0.2, Math.min(8, Number(patch.zoom) || 1));
    const curAsp = ASPECT_MAP[camData.aspect] || oldAsp;
    if (patch.focal != null) {
      camData.focal = Math.max(8, Math.min(300, Number(patch.focal) || 35));
      camData.fov = focalToFov(camData.focal, camData.sensorWidth || 36, curAsp);
    } else if (patch.fov != null) {
      camData.fov = Math.max(8, Math.min(130, Number(patch.fov) || 45));
      camData.focal = fovToFocal(camData.fov, camData.sensorWidth || 36, curAsp);
    } else if (patch.sensorWidth != null || patch.sensorPreset != null || patch.aspect != null) {
      camData.fov = focalToFov(camData.focal || 35, camData.sensorWidth || 36, curAsp);
    }
    for (const k of ['shiftX', 'shiftY', 'tiltX', 'tiltY', 'distortionAmt', 'fstop', 'focusDist', 'blades', 'bladeRotation', 'anisotropy', 'opticalVignetting', 'exposure', 'iso', 'whiteBalance', 'vignetteAmt', 'near', 'far', 'passepartout']) {
      if (patch[k] != null && Number.isFinite(Number(patch[k]))) camData[k] = Number(patch[k]);
    }
    for (const k of ['autoVerticalTilt', 'dof', 'motionBlur', 'vignetting', 'showFrustum', 'showSafeAreas']) {
      if (patch[k] != null) camData[k] = !!patch[k];
    }
    if (patch.distortionType) camData.distortionType = patch.distortionType;
    if (patch.apertureShape) camData.apertureShape = patch.apertureShape;
    if (patch.shutter) camData.shutter = String(patch.shutter);
    if (patch.pos || patch.target || patch.lookAt || patch.quat || patch.rollDeg != null) {
      applyPoseToCameraData(camData, {
        pos: patch.pos,
        target: patch.target || patch.lookAt,
        quat: patch.quat,
        rollDeg: patch.rollDeg,
      });
    } else {
      const rig = rigById.get(camData.id);
      if (rig) updateCameraFrustum(THREE, rig, camData);
      if (activeCamViewId === camData.id) applyCamDataToViewport(camData);
    }
    persist();
    renderCameraList();
    syncCameraDropdowns();
    renderVideoList();
    return camData;
  }

  function deleteCameraById(idOrName) {
    const camData = findCamera(idOrName);
    if (!camData) return null;
    if (activeCamViewId === camData.id) exitCameraView();
    if (selectedCamId === camData.id) selectedCamId = null;
    state.cameras = state.cameras.filter(c => c.id !== camData.id);
    persist();
    rebuildCameraRigs();
    renderCameraList();
    syncCameraDropdowns();
    renderVideoList();
    return camData;
  }

  function enterCameraViewById(idOrName) {
    if (!idOrName || String(idOrName).toLowerCase() === 'viewport' || String(idOrName).toLowerCase() === 'exit') {
      exitCameraView();
      return null;
    }
    const camData = findCamera(idOrName);
    if (!camData) return null;
    enterCameraView(camData);
    return camData;
  }

  function renderCameraFrameOnce(camDataOrViewport, width, height, { samplesPerFrame = 1, dof: dofOpt = null } = {}) {
    if (!curRenderer || !curScene) return;
    const restoreHelpers = hideHelpersForRender();
    const prevExp = curRenderer.toneMappingExposure;
    const savedPassCams = [];
    const camData = (camDataOrViewport && camDataOrViewport !== 'viewport') ? camDataOrViewport : null;
    const view3d = typeof window !== 'undefined' ? window.rta3DView : null;
    let appliedDof = false;
    try {
      if (camData?.exposure) curRenderer.toneMappingExposure = prevExp * Math.pow(2, camData.exposure);
      const renderCam = camData ? buildPerspectiveFromData(camData, width, height) : (() => {
        const c = curCamera;
        if (c && Math.abs((c.aspect || 1) - width / height) > 0.001) {
          c.aspect = width / height;
          c.updateProjectionMatrix();
        }
        return c;
      })();
      const useDof = dofOpt ? !!dofOpt.enabled : !!camData?.dof;
      if (useDof && view3d?.setDofOverride && renderCam) {
        view3d.setDofOverride({
          enabled: true,
          fstop: dofOpt?.fstop ?? camData?.fstop ?? 2.8,
          focusDist: dofOpt?.focusDist ?? camData?.focusDist ?? 25,
          camera: renderCam,
        });
        appliedDof = true;
      }
      const nSamples = Math.max(1, Math.min(16, Math.round(Number(samplesPerFrame) || 1)));
      if (nSamples > 1 && view3d?.renderAccumulatedFrame && renderCam) {
        view3d.renderAccumulatedFrame(nSamples, renderCam);
      } else if (curComposer && curComposer.passes?.length) {
        for (const pass of curComposer.passes) {
          if (pass && 'camera' in pass && pass.camera && renderCam) {
            savedPassCams.push([pass, pass.camera]);
            pass.camera = renderCam;
          }
        }
        curComposer.renderToScreen = true;
        curComposer.render();
      } else if (renderCam) {
        curRenderer.render(curScene, renderCam);
      }
    } finally {
      if (appliedDof) view3d?.clearDofOverride?.();
      for (const [pass, origCam] of savedPassCams) pass.camera = origCam;
      curRenderer.toneMappingExposure = prevExp;
      restoreHelpers();
    }
  }

  async function recordCameraSequence({
    camId = null,
    duration = 6,
    fps = 30,
    resolution = '1080p',
    aspect = '16:9',
    width = null,
    height = null,
    bitrate = 12_000_000,
    samplesPerFrame = 1,
    quality = 'standard',
    dof = null,
    onFrame = null,
    progress = null,
    stopped = null,
  } = {}) {
    if (!curRenderer || !curScene) throw new Error('3D renderer is not active.');
    const camData = camId && camId !== 'viewport' ? findCamera(camId) : null;
    const effAspect = aspect || camData?.aspect || '16:9';
    const [rw, rh] = RES_MAP[resolution] || RES_MAP['1080p'];
    const aspRatio = ASPECT_MAP[effAspect] || (16 / 9);
    const outW = Math.max(320, Math.round((width || (aspRatio >= 1 ? rw : Math.round(rh * aspRatio))) / 2) * 2);
    const outH = Math.max(240, Math.round((height || (aspRatio >= 1 ? Math.round(outW / aspRatio) : rh)) / 2) * 2);
    const effFps = Math.max(12, Math.min(60, Number(fps) || 30));
    const totalDur = Math.max(0.5, Number(duration) || 6);
    const frames = Math.max(2, Math.round(totalDur * effFps));
    const nSamples = Math.max(1, Math.min(16, Math.round(Number(samplesPerFrame) || (quality === 'photoreal' ? 4 : 1))));

    const prevPR = curRenderer.getPixelRatio();
    const prevSize = curRenderer.getSize(new THREE.Vector2());
    const prevAspect = curCamera ? curCamera.aspect : (16 / 9);
    const savedPos = camData ? [...camData.pos] : curCamera?.position.toArray();
    const savedQuat = camData ? [...camData.quat] : curCamera?.quaternion.toArray();
    const savedFov = camData ? camData.fov : curCamera?.fov;
    const savedDof = camData ? { dof: camData.dof, fstop: camData.fstop, focusDist: camData.focusDist } : null;

    try {
      curRenderer.setPixelRatio(1);
      curRenderer.setSize(outW, outH, false);
      if (curComposer) { curComposer.setPixelRatio(1); curComposer.setSize(outW, outH); }
      const blob = await recordVideo({
        canvas: curRenderer.domElement,
        width: outW,
        height: outH,
        fps: effFps,
        frames,
        bitrate,
        progress: typeof progress === 'function' ? progress : () => {},
        stopped: typeof stopped === 'function' ? stopped : () => false,
        draw: i => {
          const u = frames > 1 ? i / (frames - 1) : 0;
          const elapsedSec = i / effFps;
          if (typeof onFrame === 'function') {
            onFrame({ index: i, frames, u, elapsedSec, duration: totalDur, camData, camera: curCamera, controls: curControls });
          }
          let frameDof = null;
          if (dof?.enabled || camData?.dof) {
            const fStart = Number(dof?.focusDistStart ?? dof?.focusDist ?? camData?.focusDist ?? 25);
            const fEnd = Number(dof?.focusDistEnd ?? fStart);
            const curFocus = Math.max(0.3, fStart + (fEnd - fStart) * u);
            frameDof = {
              enabled: true,
              fstop: Number(dof?.fstop ?? camData?.fstop ?? 2.8),
              focusDist: curFocus,
            };
          }
          renderCameraFrameOnce(camData || 'viewport', outW, outH, { samplesPerFrame: nSamples, dof: frameDof });
        },
      });
      return { blob, mime: 'video/webm', width: outW, height: outH, fps: effFps, duration: totalDur, frames, samplesPerFrame: nSamples, cameraName: camData?.name || 'Viewport' };
    } finally {
      if (camData && savedPos && savedQuat) {
        camData.pos = savedPos;
        camData.quat = savedQuat;
        camData.fov = savedFov;
        if (savedDof) { camData.dof = savedDof.dof; camData.fstop = savedDof.fstop; camData.focusDist = savedDof.focusDist; }
        applyPoseToCameraData(camData, {});
      } else if (curCamera && savedPos && savedQuat) {
        curCamera.position.set(...savedPos);
        curCamera.quaternion.set(...savedQuat);
        if (savedFov) curCamera.fov = savedFov;
        curCamera.aspect = prevAspect;
        curCamera.updateProjectionMatrix();
      }
      curRenderer.setPixelRatio(prevPR);
      curRenderer.setSize(prevSize.x, prevSize.y, false);
      if (curComposer) { curComposer.setPixelRatio(prevPR); curComposer.setSize(prevSize.x, prevSize.y); }
      if (curCamera) { curCamera.aspect = prevAspect; curCamera.updateProjectionMatrix(); }
      if (curCamera && curScene) {
        if (curComposer?.passes?.length) curComposer.render();
        else curRenderer.render(curScene, curCamera);
      }
    }
  }

  attachScene({ scene, camera, renderer, composer, controls });
  reload();

  const api = {
    camGroup,
    attachScene,
    reload,
    createCamera: createCameraWithOptions,
    duplicateCamera: (idOrName) => {
      const src = findCamera(idOrName);
      if (!src) return null;
      duplicateCamera(src.id);
      return state.cameras[state.cameras.length - 1] || null;
    },
    deleteCamera: deleteCameraById,
    selectCamera: (idOrName) => {
      const c = findCamera(idOrName);
      selectCamera(c ? c.id : null);
      return c;
    },
    getCamera: findCamera,
    updateCamera: updateCameraData,
    setCameraPose: (idOrName, pose) => updateCameraData(idOrName, pose),
    enterCameraView: (camOrId) => enterCameraViewById(typeof camOrId === 'object' ? camOrId?.id : camOrId),
    exitCameraView,
    setSplitView,
    flyRecordingCameras,
    getCameras: () => state.cameras,
    getActiveCameraId: () => activeCamViewId,
    getSelectedCameraId: () => selectedCamId,
    renderCameraFrameOnce,
    recordCameraSequence,
  };
  if (typeof window !== 'undefined') window.rtaRenderStudio = api;
  return api;
}
