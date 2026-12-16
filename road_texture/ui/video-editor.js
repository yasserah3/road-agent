// DaVinci Resolve–inspired Video Editor Tab for Road Texture Agent
// Features: Dynamic closeable/rearrangeable dock panels, File (.raveproj / .ravetl),
// Views checkmark menu, Workspace (.ravews system layouts), Media Pool (System 3D clips + Imports),
// right-click "Create Timeline from Selected Clip", Timelines switcher + Create Timeline modal,
// separate Edit Tools / Color Correction / Audio FX / Effects / Inspector panels,
// dual Video + Audio timeline with drag-and-drop, and Footer top-left Render & Save menu
// (Save as Loading Screen, Save as Content, Save to My PC).

import {
  saveMediaItem, saveMediaItemWithOverwritePrompt, listMediaItems, deleteMediaItem,
  saveWorkspaceLayout, listWorkspaceLayouts, deleteWorkspaceLayout,
  saveBlobToPc,
} from './media-store.js';
import { recordVideo } from './web-video.js';

const LUT_PRESETS = {
  neutral:     { label: 'Neutral',       exposure: 0,    contrast: 1,    saturation: 1,    temp: 0,   tint: 0,  vignette: 0 },
  archviz:     { label: 'ArchViz Warm',  exposure: 0.08, contrast: 1.08, saturation: 1.12, temp: 12,  tint: 2,  vignette: 0.14 },
  tealOrange:  { label: 'Teal & Orange', exposure: 0.04, contrast: 1.18, saturation: 1.22, temp: 18,  tint: -8, vignette: 0.22 },
  cinemaCold:  { label: 'Cinema Cold',   exposure: -0.04,contrast: 1.14, saturation: 0.88, temp: -16, tint: 4,  vignette: 0.25 },
  goldenHour:  { label: 'Golden Hour',   exposure: 0.12, contrast: 1.10, saturation: 1.28, temp: 28,  tint: 6,  vignette: 0.18 },
  noir:        { label: 'Noir B&W',      exposure: 0.02, contrast: 1.32, saturation: 0,    temp: 0,   tint: 0,  vignette: 0.35 },
};

const EFFECTS_CATALOG = {
  transitions: [
    { id: 'fx_dissolve', name: 'Cross Dissolve', cat: 'transition', dur: 0.8 },
    { id: 'fx_dipblack', name: 'Dip to Black',   cat: 'transition', dur: 0.8 },
    { id: 'fx_slide',    name: 'Slide Wipe',     cat: 'transition', dur: 0.6 },
    { id: 'fx_zoom',     name: 'Zoom Cut',       cat: 'transition', dur: 0.5 },
  ],
  video: [
    { id: 'fx_blur',     name: 'Gaussian Blur',  cat: 'video', amount: 4 },
    { id: 'fx_sharpen',  name: 'Sharpen',        cat: 'video', amount: 0.4 },
    { id: 'fx_vignette', name: 'Cinema Vignette',cat: 'video', amount: 0.35 },
    { id: 'fx_grain',    name: 'Film Grain',     cat: 'video', amount: 0.2 },
    { id: 'fx_glow',     name: 'Soft Glow',      cat: 'video', amount: 0.3 },
    { id: 'fx_title',    name: 'Title Overlay',  cat: 'title', text: 'Road Agent Presentation' },
  ],
  audio: [
    { id: 'afx_fade',    name: 'Fade In / Out',  cat: 'audio', fadeIn: 0.5, fadeOut: 0.5 },
    { id: 'afx_eq',      name: 'Warm Broadcast EQ', cat: 'audio', low: 3, mid: 0, high: 2 },
    { id: 'afx_reverb',  name: 'Hall Reverb',    cat: 'audio', mix: 0.25 },
    { id: 'afx_comp',    name: 'Voice Compressor', cat: 'audio', ratio: 4 },
    { id: 'afx_denoise', name: 'Noise Gate',     cat: 'audio', threshold: -40 },
  ],
};

const PANEL_DEFS = [
  { id: 'media',     title: 'Media Pool',        zone: 'left' },
  { id: 'timelines', title: 'Timelines',         zone: 'left' },
  { id: 'effects',   title: 'Effects',           zone: 'left' },
  { id: 'editTools', title: 'Edit Tools',        zone: 'right' },
  { id: 'color',     title: 'Color Correction',  zone: 'right' },
  { id: 'audio',     title: 'Audio FX & Mixer',  zone: 'right' },
  { id: 'inspector', title: 'Inspector',         zone: 'right' },
  { id: 'timeline',  title: 'Timeline',          zone: 'bottom' },
];

function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function fmtTC(sec, fps = 30) {
  const s = Math.max(0, sec || 0);
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = Math.floor(s % 60);
  const ff = Math.floor((s % 1) * fps);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}:${String(ff).padStart(2, '0')}`;
}

function defaultGrade() {
  return {
    lut: 'neutral', exposure: 0, contrast: 1, pivot: 0.5, saturation: 1, colorBoost: 0,
    temp: 0, tint: 0, highlights: 0, shadows: 0, midtone: 0, sharpen: 0, vignette: 0, grain: 0,
    liftX: 0, liftY: 0, liftL: 0,
    gammaX: 0, gammaY: 0, gammaL: 0,
    gainX: 0, gainY: 0, gainL: 0,
    offsetX: 0, offsetY: 0, offsetL: 0,
  };
}

function defaultAudioSettings() {
  return {
    volume: 100, pan: 0, pitch: 0, finePitch: 0, fadeIn: 0, fadeOut: 0,
    eq60: 0, eq180: 0, eq500: 0, eq1k5: 0, eq4k: 0, eq12k: 0,
    reverb: 0, reverbRoom: 40, reverbDecay: 1.4,
    comp: 0, compThresh: -18, compRatio: 3,
    noiseGate: -60, hpFreq: 20, lpFreq: 20000, muted: false,
  };
}

function defaultTimeline(name = 'Timeline 1', opts = {}) {
  return {
    id: uid('tl'),
    name,
    width: opts.width || 1920,
    height: opts.height || 1080,
    fps: opts.fps || 30,
    sampleRate: opts.sampleRate || 48000,
    customDuration: opts.customDuration ?? null, // null = auto-fit clips; number = explicit length in seconds
    bgColor: opts.bgColor || '#000000',
    scaleMode: opts.scaleMode || 'fit', // 'fit' | 'fill' | 'center'
    startTC: opts.startTC || '00:00:00:00',
    videoTracks: [
      { id: 'V1', name: 'V1', muted: false, locked: false },
      { id: 'V2', name: 'V2', muted: false, locked: false },
    ],
    audioTracks: [
      { id: 'A1', name: 'A1', muted: false, solo: false, locked: false, volume: 100 },
      { id: 'A2', name: 'A2', muted: false, solo: false, locked: false, volume: 100 },
    ],
    clips: [], // { id, mediaId, name, kind:'video'|'audio', trackId, start, duration, trimIn, speed, opacity, posX, posY, scale, rot, grade, audio, effects:[], transitionIn:'', transitionOut:'' }
  };
}

function injectStyles() {
  if (document.getElementById('ve-styles')) return;
  const st = document.createElement('style');
  st.id = 've-styles';
  st.textContent = `
    #pane-videoedit, #pane-imageedit {
      height: 100%; max-height: calc(100vh - 78px); overflow: hidden;
    }
    #pane-videoedit {
      background: var(--app, #0B1120); color: var(--ink, #e2e8f0);
      font-family: 'IBM Plex Sans', Inter, system-ui, sans-serif; font-size: 12px;
      user-select: none;
    }
    /* DaVinci Resolve 3-Tab Bottom Switcher (Edit | Color | Audio) */
    .ve-btab-bar {
      display: flex; align-items: center; gap: 4px; padding: 4px 10px;
      background: rgba(8,13,26,.96); border-bottom: 1px solid var(--line, #243049); flex-shrink: 0;
    }
    .ve-btab {
      padding: 4px 12px; border-radius: 6px; border: 1px solid transparent;
      background: transparent; color: var(--muted, #94a3b8); font-size: 11.5px; font-weight: 600;
      cursor: pointer; display: inline-flex; align-items: center; gap: 5px;
      transition: background 140ms ease, color 140ms ease, border-color 140ms ease;
    }
    .ve-btab:hover { color: var(--ink, #e2e8f0); background: var(--panel-2, #18223a); }
    .ve-btab.active {
      background: var(--grad-btn, linear-gradient(135deg,#4f46e5,#0e7490));
      color: #fff; border-color: rgba(34,211,238,.45);
    }
    /* DaVinci Resolve Color Page (4 Interactive Canvas Wheels + Primaries + Scope) */
    .ve-color-page {
      flex: 1; min-height: 0; display: grid; grid-template-columns: 1.55fr 1.1fr 0.7fr;
      gap: 8px; padding: 8px 10px; overflow: auto; background: #080d1a;
    }
    .ve-wheels-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; align-items: start; }
    .ve-rwheel-card {
      background: rgba(17,26,46,.86); border: 1px solid var(--line, #243049); border-radius: 10px;
      padding: 7px 6px; display: flex; flex-direction: column; align-items: center; gap: 5px;
    }
    .ve-rwheel-card b { font-size: 11px; color: var(--blue-ink, #a5b4fc); letter-spacing: .04em; text-transform: uppercase; }
    .ve-rwheel-cv { width: 104px; height: 104px; border-radius: 50%; cursor: crosshair; display: block; }
    .ve-rwheel-card input[type="range"] { width: 100%; accent-color: #22d3ee; cursor: pointer; }
    .ve-color-sliders {
      background: rgba(17,26,46,.72); border: 1px solid var(--line, #243049); border-radius: 10px;
      padding: 8px 10px; display: grid; grid-template-columns: 1fr 1fr; gap: 6px 10px; align-content: start; overflow-y: auto;
    }
    .ve-scope-box {
      background: rgba(11,17,32,.9); border: 1px solid var(--line, #243049); border-radius: 10px;
      padding: 8px; display: flex; flex-direction: column; gap: 6px;
    }
    .ve-scope-box canvas { width: 100%; flex: 1; min-height: 110px; background: #04070f; border-radius: 6px; border: 1px solid #1e293b; }
    /* DaVinci Fairlight Audio Page */
    .ve-audio-page {
      flex: 1; min-height: 0; display: grid; grid-template-columns: 1.1fr 1.1fr 0.9fr;
      gap: 8px; padding: 8px 10px; overflow: auto; background: #080d1a;
    }
    .ve-aud-card {
      background: rgba(17,26,46,.78); border: 1px solid var(--line, #243049); border-radius: 10px;
      padding: 8px 10px; display: flex; flex-direction: column; gap: 6px; overflow-y: auto;
    }
    .ve-aud-t { font-size: 10.5px; font-weight: 700; color: #6ee7b7; text-transform: uppercase; letter-spacing: .06em; }
    .ve-eq-grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 4px; }
    .ve-eq-col { display: flex; flex-direction: column; align-items: center; gap: 3px; font-size: 9.5px; color: var(--muted, #94a3b8); }
    .ve-eq-col input[type="range"] { writing-mode: vertical-lr; direction: rtl; height: 78px; width: 18px; accent-color: #10b981; cursor: pointer; }
    .ve-mixer-row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; flex: 1; }
    .ve-strip {
      background: rgba(11,17,32,.85); border: 1px solid var(--line, #243049); border-radius: 8px;
      padding: 6px 5px; display: flex; flex-direction: column; align-items: center; gap: 5px;
    }
    .ve-strip-fader { display: flex; align-items: center; gap: 6px; flex: 1; }
    .ve-strip-fader input[type="range"] { writing-mode: vertical-lr; direction: rtl; height: 96px; width: 20px; accent-color: #22d3ee; cursor: pointer; }
    .ve-vu-v {
      width: 10px; height: 96px; border-radius: 4px; background: #070b14; border: 1px solid #1e293b;
      position: relative; overflow: hidden; display: flex; align-items: flex-end;
    }
    .ve-vu-v i {
      display: block; width: 100%; height: 42%;
      background: linear-gradient(0deg, #10b981 0%, #22d3ee 55%, #f59e0b 82%, #ef4444 100%);
      transition: height 90ms ease;
    }
    .ve-menubar {
      height: 34px; flex-shrink: 0; display: flex; align-items: center; gap: 4px; padding: 0 10px;
      background: linear-gradient(180deg, rgba(24,34,58,.96), rgba(17,26,46,.96));
      border-bottom: 1px solid var(--line, #243049); position: relative; z-index: 40;
    }
    .ve-menu-btn {
      padding: 4px 10px; border-radius: 6px; border: 1px solid transparent; background: transparent;
      color: var(--ink, #e2e8f0); font-size: 12px; font-weight: 550; cursor: pointer;
    }
    .ve-menu-btn:hover, .ve-menu-btn.open {
      background: var(--sel-bg, rgba(129,140,248,.20)); border-color: rgba(165,180,252,.4); color: #fff;
    }
    .ve-menu-sep { width: 1px; height: 16px; background: var(--line, #243049); margin: 0 6px; }
    .ve-proj-pill {
      margin-left: auto; font-size: 11.5px; color: var(--blue-ink, #a5b4fc);
      background: rgba(12,20,39,.7); border: 1px solid var(--line, #243049);
      border-radius: 999px; padding: 3px 10px;
    }
    .ve-dropdown {
      position: fixed; z-index: 12600; min-width: 220px; padding: 5px;
      background: linear-gradient(180deg, var(--panel-2, #18223a), var(--panel, #111a2e));
      border: 1px solid var(--sel-line, #a5b4fc); border-radius: 10px;
      box-shadow: 0 18px 46px rgba(2,6,23,.88); display: flex; flex-direction: column; gap: 2px;
    }
    .ve-dd-item {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      padding: 6px 10px; border-radius: 6px; border: none; background: transparent;
      color: var(--ink, #e2e8f0); font-size: 12px; cursor: pointer; text-align: left; width: 100%;
    }
    .ve-dd-item:hover { background: var(--sel-bg, rgba(129,140,248,.22)); color: #fff; }
    .ve-dd-item small { color: var(--muted, #94a3b8); font-size: 10.5px; }
    .ve-dd-div { height: 1px; background: var(--line, #243049); margin: 4px 4px; }

    /* Main Workspace Grid */
    .ve-main {
      flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 5px; padding: 6px; overflow: hidden;
    }
    .ve-top-row {
      flex: 1.15; min-height: 0; display: flex; gap: 6px; overflow: hidden;
    }
    .ve-dock {
      width: 286px; min-width: 220px; flex-shrink: 0;
      display: flex; flex-direction: column; gap: 6px; overflow-y: auto; scrollbar-width: thin;
    }
    .ve-dock:empty { display: none; }
    .ve-center {
      flex: 1; min-width: 300px; display: flex; flex-direction: column;
      background: var(--panel, #111a2e); border: 1px solid var(--line, #243049);
      border-radius: 10px; overflow: hidden;
    }
    .ve-bottom-row {
      flex: 0.92; min-height: 215px; max-height: 46%; display: flex; flex-direction: column;
    }
    .ve-bottom-row:empty { display: none; }

    /* Dynamic Dockable Panel */
    .ve-panel {
      background: linear-gradient(180deg, rgba(24,34,58,.9), rgba(17,26,46,.95));
      border: 1px solid var(--line, #243049); border-radius: 10px;
      display: flex; flex-direction: column; overflow: hidden; flex-shrink: 0;
    }
    .ve-panel.drag-over { border-color: #22d3ee; box-shadow: 0 0 0 2px rgba(34,211,238,.28); }
    .ve-bottom-row .ve-panel { flex: 1; min-height: 0; }
    .ve-p-hdr {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 6px 9px; background: rgba(11,17,32,.6); border-bottom: 1px solid var(--line, #243049);
      font-size: 11.5px; font-weight: 650; color: var(--blue-ink, #a5b4fc); cursor: grab;
    }
    .ve-p-hdr:active { cursor: grabbing; }
    .ve-p-close {
      width: 20px; height: 20px; border-radius: 5px; border: 1px solid var(--line, #243049);
      background: var(--panel-2, #18223a); color: var(--muted, #94a3b8); cursor: pointer;
      display: inline-flex; align-items: center; justify-content: center; font-size: 12px; padding: 0;
    }
    .ve-p-close:hover { color: #fff; border-color: var(--sel-line, #a5b4fc); background: var(--sel-bg, rgba(129,140,248,.22)); }
    .ve-p-body { padding: 8px; display: flex; flex-direction: column; gap: 7px; overflow-y: auto; max-height: 290px; scrollbar-width: thin; }
    .ve-bottom-row .ve-p-body { max-height: none; flex: 1; min-height: 0; padding: 0; }

    /* Media Pool & Clips */
    .ve-clip-list { display: flex; flex-direction: column; gap: 5px; }
    .ve-clip-card {
      display: flex; align-items: center; gap: 7px; padding: 6px 7px; border-radius: 7px;
      background: var(--field, #0c1427); border: 1px solid var(--line, #243049); cursor: grab;
      transition: border-color 140ms ease, background 140ms ease;
    }
    .ve-clip-card:hover { border-color: var(--sel-line, #a5b4fc); background: rgba(129,140,248,.12); }
    .ve-clip-thumb {
      width: 44px; height: 28px; border-radius: 5px; background: #070b14; flex-shrink: 0;
      border: 1px solid var(--line, #243049); display: flex; align-items: center; justify-content: center;
      font-size: 11px; color: #22d3ee; overflow: hidden;
    }
    .ve-clip-meta { flex: 1; min-width: 0; }
    .ve-clip-name { font-weight: 600; font-size: 11.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .ve-clip-sub { font-size: 10px; color: var(--muted, #94a3b8); }
    .ve-tag {
      font-size: 9.5px; padding: 1px 5px; border-radius: 999px;
      background: rgba(34,211,238,.14); color: #67e8f9; border: 1px solid rgba(34,211,238,.35);
    }
    .ve-tag.imp { background: rgba(129,140,248,.16); color: #c7d2fe; border-color: rgba(129,140,248,.4); }

    /* Preview Monitor */
    .ve-stage {
      flex: 1; min-height: 0; background: #050810; display: flex; align-items: center; justify-content: center;
      position: relative; overflow: hidden; padding: 8px;
    }
    .ve-stage canvas {
      max-width: 100%; max-height: 100%; width: auto; height: auto; background: #000;
      border-radius: 6px; border: 1px solid #1e293b; box-shadow: 0 10px 34px rgba(0,0,0,.65);
    }
    .ve-transport {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 6px 12px; background: rgba(11,17,32,.85); border-top: 1px solid var(--line, #243049);
    }
    .ve-tc {
      font-family: "IBM Plex Mono", monospace; font-size: 13px; font-weight: 600;
      color: #67e8f9; letter-spacing: .04em;
    }
    .ve-t-btns { display: flex; align-items: center; gap: 5px; }
    .ve-tbtn {
      height: 28px; min-width: 30px; padding: 0 9px; border-radius: 6px;
      border: 1px solid var(--line, #243049); background: var(--panel-2, #18223a); color: var(--ink, #e2e8f0);
      cursor: pointer; font-size: 12px; font-weight: 600; display: inline-flex; align-items: center; justify-content: center; gap: 4px;
    }
    .ve-tbtn:hover { border-color: var(--sel-line, #a5b4fc); background: var(--sel-bg, rgba(129,140,248,.22)); }
    .ve-tbtn.active, .ve-tbtn.primary {
      background: var(--grad-btn, linear-gradient(135deg,#4f46e5,#0e7490)); border-color: transparent; color: #fff;
    }

    /* Controls / Sliders */
    .ve-row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .ve-row3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5px; }
    .ve-fld { display: flex; flex-direction: column; gap: 3px; font-size: 11px; }
    .ve-fld-top { display: flex; justify-content: space-between; color: var(--muted, #94a3b8); }
    .ve-fld-top b { color: var(--blue-ink, #a5b4fc); font-weight: 500; font-family: "IBM Plex Mono", monospace; }
    .ve-fld input[type="range"] { width: 100%; accent-color: var(--blue, #6366f1); cursor: pointer; margin: 0; }
    .ve-fld select, .ve-fld input[type="text"], .ve-fld input[type="number"] {
      width: 100%; background: var(--app, #0B1120); border: 1px solid var(--line, #243049);
      border-radius: 6px; color: var(--ink, #e2e8f0); padding: 4px 6px; font-size: 11.5px; color-scheme: dark;
    }
    .ve-wheel {
      display: flex; flex-direction: column; align-items: center; gap: 3px;
      padding: 6px 4px; border-radius: 8px; background: rgba(11,17,32,.6); border: 1px solid var(--line, #243049);
    }
    .ve-wheel input[type="color"] {
      width: 34px; height: 34px; border: 1px solid var(--line, #243049); border-radius: 50%;
      background: transparent; cursor: pointer; padding: 0; overflow: hidden;
    }
    .ve-fx-chip {
      display: flex; align-items: center; justify-content: space-between; gap: 6px;
      padding: 4px 7px; border-radius: 6px; background: var(--field, #0c1427); border: 1px solid var(--line, #243049);
      font-size: 11px; cursor: pointer;
    }
    .ve-fx-chip:hover { border-color: #22d3ee; }

    /* Dual DaVinci-Style Timeline (Video Tracks TOP | Divider | Audio Tracks BOTTOM) */
    .ve-tl-bar {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 4px 10px; background: rgba(11,17,32,.82); border-bottom: 1px solid var(--line, #243049);
    }
    .ve-tl-wrap {
      flex: 1; min-height: 0; display: flex; overflow: hidden; position: relative;
    }
    .ve-tl-headers {
      width: 96px; flex-shrink: 0; background: #0c1427; border-right: 1px solid var(--line, #243049);
      display: flex; flex-direction: column; overflow: hidden;
    }
    .ve-tl-ruler-hdr { height: 24px; border-bottom: 1px solid var(--line, #243049); display: flex; align-items: center; justify-content: center; font-size: 10px; color: var(--muted, #94a3b8); }
    .ve-tl-trk-hdr {
      height: 44px; padding: 4px 6px; border-bottom: 1px solid rgba(36,48,73,.7);
      display: flex; align-items: center; justify-content: space-between; gap: 3px; font-size: 11px; font-weight: 600;
    }
    .ve-tl-trk-hdr.v { border-left: 3px solid #6366f1; color: #c7d2fe; }
    .ve-tl-trk-hdr.a { border-left: 3px solid #10b981; color: #6ee7b7; }
    .ve-tl-split-line {
      height: 6px; background: linear-gradient(90deg, rgba(99,102,241,.45), rgba(16,185,129,.45));
      border-top: 1px solid #334155; border-bottom: 1px solid #334155;
      font-size: 9px; color: #cbd5e1; display: flex; align-items: center; justify-content: center;
    }
    .ve-tl-lanes {
      flex: 1; min-width: 0; overflow: auto; position: relative; background: #080d1a;
    }
    .ve-tl-ruler {
      height: 24px; position: sticky; top: 0; z-index: 6; background: #0d1528;
      border-bottom: 1px solid var(--line, #243049); cursor: ew-resize;
    }
    .ve-tl-lane {
      height: 44px; position: relative; border-bottom: 1px solid rgba(36,48,73,.55);
    }
    .ve-tl-lane.drop-hi { background: rgba(34,211,238,.12); }
    .ve-tl-clip {
      position: absolute; top: 4px; height: 36px; border-radius: 6px; padding: 3px 7px;
      display: flex; align-items: center; justify-content: space-between; gap: 4px;
      font-size: 11px; font-weight: 600; overflow: hidden; white-space: nowrap; cursor: grab;
      border: 1px solid rgba(165,180,252,.55); box-sizing: border-box;
    }
    .ve-tl-clip.v { background: linear-gradient(135deg, rgba(79,70,229,.78), rgba(14,116,144,.75)); color: #fff; }
    .ve-tl-clip.a { background: linear-gradient(135deg, rgba(5,150,105,.75), rgba(13,148,136,.72)); color: #ecfdf5; border-color: rgba(52,211,153,.55); }
    .ve-tl-clip.sel { outline: 2px solid #22d3ee; outline-offset: -1px; z-index: 4; }
    .ve-tl-clip.muted { opacity: 0.42; filter: grayscale(0.75); border-style: dashed; }
    .ve-tl-marquee {
      position: absolute; border: 1.5px solid #22d3ee; background: rgba(34,211,238,.16);
      pointer-events: none; z-index: 20; border-radius: 3px;
    }
    .ve-tl-playhead {
      position: absolute; top: 0; bottom: 0; width: 2px; background: #f43f5e;
      z-index: 10; pointer-events: none;
    }
    .ve-tl-playhead::before {
      content: ""; position: absolute; top: 0; left: -5px;
      border-left: 6px solid transparent; border-right: 6px solid transparent; border-top: 9px solid #f43f5e;
    }
    .ve-tl-out-shade {
      position: absolute; top: 24px; bottom: 0; right: 0;
      background: repeating-linear-gradient(-45deg, rgba(2,6,23,.68), rgba(2,6,23,.68) 6px, rgba(15,23,42,.52) 6px, rgba(15,23,42,.52) 12px);
      pointer-events: none; z-index: 6;
    }
    .ve-tl-out-handle {
      position: absolute; top: 0; bottom: 0; width: 12px; margin-left: -6px;
      z-index: 12; cursor: ew-resize; touch-action: none;
    }
    .ve-tl-out-handle::before {
      content: ""; position: absolute; top: 0; bottom: 0; left: 5px; width: 2px;
      background: #f59e0b; box-shadow: 0 0 8px rgba(245,158,11,.75);
    }
    .ve-tl-out-tag {
      position: absolute; top: 2px; left: 7px; padding: 1px 5px; border-radius: 4px;
      background: #f59e0b; color: #0b1120; font-size: 9.5px; font-weight: 800;
      white-space: nowrap; pointer-events: none; box-shadow: 0 2px 8px rgba(0,0,0,.5);
    }
    .ve-tl-out-handle:hover::before, .ve-tl-out-handle.dragging::before {
      background: #fbbf24; width: 3px; left: 4.5px;
    }

    /* Footer Bar with Top-Left Render & Save Button */
    .ve-footer {
      height: 40px; flex-shrink: 0; padding: 0 12px;
      background: linear-gradient(180deg, rgba(17,26,46,.98), rgba(11,17,32,.98));
      border-top: 1px solid var(--line, #243049);
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      position: relative;
    }
    .ve-render-btn {
      padding: 6px 14px; border-radius: 8px; border: none; cursor: pointer;
      background: var(--grad-btn, linear-gradient(135deg,#4f46e5,#0e7490));
      color: #fff; font-size: 12px; font-weight: 650; display: inline-flex; align-items: center; gap: 6px;
      box-shadow: 0 4px 16px rgba(79,70,229,.45);
    }
    .ve-render-btn:hover { filter: brightness(1.1); }
    .ve-vu { display: flex; gap: 3px; height: 10px; align-items: flex-end; }
    .ve-vu i { flex: 1; border-radius: 2px; background: linear-gradient(90deg, #10b981, #f59e0b, #ef4444); height: 100%; }
  `;
  document.head.appendChild(st);
}

function initVideoEditor() {
  const root = document.getElementById('pane-videoedit');
  if (!root) return;
  injectStyles();

  // State
  let projectName = 'Untitled Project';
  let timelines = [defaultTimeline('Timeline 1')];
  let activeTimelineId = timelines[0].id;
  let mediaAssets = []; // { id, source:'system'|'import', name, kind:'video'|'audio', mime, width, height, fps, duration, url, videoEl, audioEl, blob }
  let selectedClipId = null;
  let selectedClipIds = new Set();
  let activeTool = 'select'; // 'select' | 'blade' | 'trim' | 'slip'
  let snapEnabled = true;
  let linkVA = true;
  let playhead = 0;
  let playing = false;
  let loopPlay = false;
  let pxPerSec = 56;
  let playRaf = 0;
  let lastPlayTs = 0;
  let activeMenuEl = null;

  // Dynamic workspace layout (panel visibility & zone ordering)
  let layout = {
    visible: Object.fromEntries(PANEL_DEFS.map(p => [p.id, true])),
    order: {
      left:   ['media', 'timelines', 'effects'],
      right:  ['editTools', 'color', 'audio', 'inspector'],
      bottom: ['timeline'],
    },
  };

  function getTL() {
    return timelines.find(t => t.id === activeTimelineId) || timelines[0];
  }
  function getSelClip() {
    const tl = getTL();
    return tl?.clips.find(c => c.id === selectedClipId) || null;
  }
  function getAutoClipsDuration(tl = getTL()) {
    if (!tl || !tl.clips.length) return 10;
    return Math.max(1, ...tl.clips.map(c => c.start + c.duration));
  }
  function getTimelineDuration(tl = getTL()) {
    if (!tl) return 10;
    if (Number.isFinite(tl.customDuration) && tl.customDuration > 0) return tl.customDuration;
    return getAutoClipsDuration(tl);
  }

  function closeMenus() {
    if (activeMenuEl) { activeMenuEl.remove(); activeMenuEl = null; }
    root.querySelectorAll('.ve-menu-btn.open').forEach(b => b.classList.remove('open'));
  }
  document.addEventListener('pointerdown', e => {
    if (activeMenuEl && !activeMenuEl.contains(e.target) && !e.target.closest('.ve-menu-btn') && !e.target.closest('[data-ve-render-btn]')) {
      closeMenus();
    }
  });

  // Base shell
  root.innerHTML = `
    <div class="ve-menubar">
      <button type="button" class="ve-menu-btn" data-menu="file">File</button>
      <button type="button" class="ve-menu-btn" data-menu="views">Views</button>
      <button type="button" class="ve-menu-btn" data-menu="workspace">Workspace</button>
      <span class="ve-menu-sep"></span>
      <button type="button" class="ve-menu-btn" data-quick-import>+ Import Media</button>
      <span class="ve-proj-pill" data-proj-pill>Untitled Project · Timeline 1 (1920×1080 · 30fps)</span>
    </div>
    <div class="ve-main">
      <div class="ve-top-row">
        <div class="ve-dock" data-zone="left"></div>
        <div class="ve-center">
          <div class="ve-stage">
            <canvas data-ve-preview width="1280" height="720"></canvas>
          </div>
          <div class="ve-transport">
            <span class="ve-tc" data-ve-tc>00:00:00:00</span>
            <div class="ve-t-btns">
              <button type="button" class="ve-tbtn" data-tr="start" title="Jump to start">⏮</button>
              <button type="button" class="ve-tbtn" data-tr="stepb" title="Step back 1 frame">◀</button>
              <button type="button" class="ve-tbtn primary" data-tr="play" title="Play / Pause (Space)">▶ Play</button>
              <button type="button" class="ve-tbtn" data-tr="stepf" title="Step forward 1 frame">▶|</button>
              <button type="button" class="ve-tbtn" data-tr="end" title="Jump to end">⏭</button>
              <button type="button" class="ve-tbtn" data-tr="loop" title="Toggle loop">🔁</button>
            </div>
            <span style="font-size:11px;color:var(--muted,#94a3b8)" data-ve-res-badge>1920×1080 · 30fps</span>
          </div>
        </div>
        <div class="ve-dock" data-zone="right"></div>
      </div>
      <div class="ve-bottom-row" data-zone="bottom"></div>
    </div>
    <div class="ve-footer">
      <button type="button" class="ve-render-btn" data-ve-render-btn title="Render and save active timeline">Render &amp; Save ▾</button>
      <span data-ve-status style="font-size:11.5px;color:var(--muted,#94a3b8)">Ready · Right-click any clip in Media Pool to create a timeline from it, or drag onto Video/Audio tracks.</span>
    </div>
    <input type="file" data-ve-file-import accept="video/*,audio/*,image/*" multiple hidden>
    <input type="file" data-ve-proj-open accept=".raveproj,.ravetl,.json" hidden>
  `;

  const previewCanvas = root.querySelector('[data-ve-preview]');
  const previewCtx = previewCanvas.getContext('2d');
  const tcEl = root.querySelector('[data-ve-tc]');
  const statusEl = root.querySelector('[data-ve-status]');
  const projPill = root.querySelector('[data-proj-pill]');
  const resBadge = root.querySelector('[data-ve-res-badge]');
  const fileImportInput = root.querySelector('[data-ve-file-import]');
  const projOpenInput = root.querySelector('[data-ve-proj-open]');

  function setStatus(msg) {
    if (statusEl) statusEl.textContent = msg;
  }

  function updateHeaderBadges() {
    const tl = getTL();
    if (!tl) return;
    projPill.textContent = `${projectName} · ${tl.name} (${tl.width}×${tl.height} · ${tl.fps}fps)`;
    resBadge.textContent = `${tl.width}×${tl.height} · ${tl.fps}fps`;
    tcEl.textContent = fmtTC(playhead, tl.fps);
  }

  // ---------- Load System Recorded Clips from IndexedDB (media-store.js)
  async function syncSystemClips() {
    try {
      const items = await listMediaItems('system_clips');
      const existingIds = new Set(mediaAssets.filter(m => m.source === 'system').map(m => m.id));
      for (const it of items) {
        if (existingIds.has(it.id)) continue;
        const url = URL.createObjectURL(it.blob);
        const asset = {
          id: it.id, source: 'system', name: it.name || 'Recorded Clip',
          kind: 'video', mime: it.mime || 'video/webm',
          width: it.width || 1920, height: it.height || 1080, fps: it.fps || 30,
          duration: Math.max(1, it.duration || 5), url, blob: it.blob, videoEl: null,
        };
        attachMediaElement(asset);
        mediaAssets.unshift(asset);
      }
      renderPanel('media');
    } catch (e) {
      console.warn('Video Editor syncSystemClips:', e);
    }
  }

  function attachMediaElement(asset) {
    if (asset.kind === 'video') {
      const v = document.createElement('video');
      v.src = asset.url;
      v.muted = true;
      v.playsInline = true;
      v.preload = 'auto';
      v.onloadedmetadata = () => {
        if (Number.isFinite(v.duration) && v.duration > 0) asset.duration = Number(v.duration.toFixed(2));
        if (v.videoWidth) asset.width = v.videoWidth;
        if (v.videoHeight) asset.height = v.videoHeight;
        renderPanel('media');
      };
      asset.videoEl = v;
    } else if (asset.kind === 'audio') {
      const a = document.createElement('audio');
      a.src = asset.url;
      a.preload = 'auto';
      a.onloadedmetadata = () => {
        if (Number.isFinite(a.duration) && a.duration > 0) asset.duration = Number(a.duration.toFixed(2));
        renderPanel('media');
      };
      asset.audioEl = a;
    }
  }

  function importFiles(fileList) {
    for (const file of [...fileList]) {
      const url = URL.createObjectURL(file);
      const isAudio = file.type.startsWith('audio/');
      const asset = {
        id: uid('imp'), source: 'import', name: file.name,
        kind: isAudio ? 'audio' : 'video', mime: file.type || 'video/mp4',
        width: 1920, height: 1080, fps: 30, duration: 6, url, blob: file, videoEl: null, audioEl: null,
      };
      attachMediaElement(asset);
      mediaAssets.unshift(asset);
    }
    setStatus(`Imported ${fileList.length} media file(s) into Media Pool.`);
    renderPanel('media');
  }

  // ---------- Create Timeline from Clip (Inherits Settings Automatically — NO Popup!)
  function createTimelineFromClip(asset) {
    const tl = defaultTimeline(`${asset.name.replace(/\.[^.]+$/, '')} Timeline`, {
      width: asset.width || 1920,
      height: asset.height || 1080,
      fps: asset.fps || 30,
    });
    const dur = Math.max(1, asset.duration || 5);
    const clip = {
      id: uid('cl'), mediaId: asset.id, name: asset.name,
      kind: asset.kind === 'audio' ? 'audio' : 'video',
      trackId: asset.kind === 'audio' ? 'A1' : 'V1',
      start: 0, duration: dur, trimIn: 0, speed: 1,
      opacity: 1, posX: 0, posY: 0, scale: 1, rot: 0,
      grade: defaultGrade(), audio: defaultAudioSettings(),
      effects: [], transitionIn: '', transitionOut: '',
    };
    tl.clips.push(clip);
    if (asset.kind === 'video') {
      // DaVinci style linked audio clip on A1
      tl.clips.push({
        id: uid('cl'), mediaId: asset.id, name: `${asset.name} (Audio)`,
        kind: 'audio', trackId: 'A1', linkedTo: clip.id,
        start: 0, duration: dur, trimIn: 0, speed: 1,
        opacity: 1, posX: 0, posY: 0, scale: 1, rot: 0,
        grade: defaultGrade(), audio: defaultAudioSettings(),
        effects: [], transitionIn: '', transitionOut: '',
      });
    }
    timelines.push(tl);
    activeTimelineId = tl.id;
    selectedClipId = clip.id;
    playhead = 0;
    setStatus(`Created timeline "${tl.name}" inheriting ${tl.width}×${tl.height} @ ${tl.fps}fps.`);
    renderAllPanels();
    renderPreviewFrame();
  }

  function addClipToTimeline(asset, trackId = null, startSec = null) {
    const tl = getTL();
    if (!tl) return;
    const isAud = asset.kind === 'audio';
    const targetTrack = trackId || (isAud ? tl.audioTracks[0]?.id || 'A1' : tl.videoTracks[0]?.id || 'V1');
    const existingEnd = tl.clips.filter(c => c.trackId === targetTrack).reduce((m, c) => Math.max(m, c.start + c.duration), 0);
    const start = startSec != null ? Math.max(0, startSec) : existingEnd;
    const dur = Math.max(1, asset.duration || 5);
    const clip = {
      id: uid('cl'), mediaId: asset.id, name: asset.name,
      kind: targetTrack.startsWith('A') ? 'audio' : 'video',
      trackId: targetTrack, start, duration: dur, trimIn: 0, speed: 1,
      opacity: 1, posX: 0, posY: 0, scale: 1, rot: 0,
      grade: defaultGrade(), audio: defaultAudioSettings(),
      effects: [], transitionIn: '', transitionOut: '',
    };
    tl.clips.push(clip);
    if (!isAud && targetTrack.startsWith('V') && linkVA) {
      tl.clips.push({
        id: uid('cl'), mediaId: asset.id, name: `${asset.name} (Audio)`,
        kind: 'audio', trackId: tl.audioTracks[0]?.id || 'A1', linkedTo: clip.id,
        start, duration: dur, trimIn: 0, speed: 1,
        opacity: 1, posX: 0, posY: 0, scale: 1, rot: 0,
        grade: defaultGrade(), audio: defaultAudioSettings(),
        effects: [], transitionIn: '', transitionOut: '',
      });
    }
    selectedClipId = clip.id;
    renderPanel('timeline');
    renderPanel('inspector');
    renderPanel('color');
    renderPanel('audio');
    renderPreviewFrame();
  }

  // ---------- Create New Timeline Popup (ONLY when clicking Create Timeline button)
  function openCreateTimelineModal() {
    const backdrop = document.createElement('div');
    backdrop.className = 'rs-backdrop';
    backdrop.innerHTML = `
      <div class="rs-modal compact" role="dialog" aria-modal="true" aria-label="Create New Timeline">
        <div class="rs-m-hdr">
          <div class="rs-m-title"><span class="rs-dot"></span><span>Create New Timeline</span></div>
          <button type="button" class="rs-icon-btn" data-close>×</button>
        </div>
        <div class="rs-m-body" style="padding:14px;gap:10px">
          <div class="ve-fld"><label>Timeline Name</label><input type="text" data-tl="name" value="Timeline ${timelines.length + 1}"></div>
          <div class="ve-row2">
            <div class="ve-fld"><label>Resolution</label>
              <select data-tl="res">
                <option value="1920x1080" selected>1920 × 1080 (Full HD)</option>
                <option value="2560x1440">2560 × 1440 (QHD)</option>
                <option value="3840x2160">3840 × 2160 (4K UHD)</option>
                <option value="1280x720">1280 × 720 (HD)</option>
                <option value="1080x1920">1080 × 1920 (9:16 Vertical)</option>
              </select>
            </div>
            <div class="ve-fld"><label>Frame Rate</label>
              <select data-tl="fps">
                <option value="24">24 fps (Cinema)</option>
                <option value="30" selected>30 fps</option>
                <option value="60">60 fps (Smooth)</option>
              </select>
            </div>
          </div>
          <div class="ve-fld"><label>Audio Sample Rate</label>
            <select data-tl="sr">
              <option value="48000" selected>48 kHz (Broadcast)</option>
              <option value="44100">44.1 kHz</option>
            </select>
          </div>
          <div style="display:flex;justify-content:flex-end;gap:8px;padding-top:6px">
            <button type="button" class="rs-btn" data-cancel>Cancel</button>
            <button type="button" class="rs-btn primary" data-ok>Create Timeline</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);
    const close = () => backdrop.remove();
    backdrop.querySelector('[data-close]').onclick = close;
    backdrop.querySelector('[data-cancel]').onclick = close;
    backdrop.querySelector('[data-ok]').onclick = () => {
      const name = backdrop.querySelector('[data-tl="name"]').value.trim() || `Timeline ${timelines.length + 1}`;
      const [w, h] = backdrop.querySelector('[data-tl="res"]').value.split('x').map(Number);
      const fps = Number(backdrop.querySelector('[data-tl="fps"]').value) || 30;
      const sampleRate = Number(backdrop.querySelector('[data-tl="sr"]').value) || 48000;
      const tl = defaultTimeline(name, { width: w, height: h, fps, sampleRate });
      timelines.push(tl);
      activeTimelineId = tl.id;
      selectedClipId = null;
      playhead = 0;
      close();
      renderAllPanels();
      renderPreviewFrame();
    };
  }

  // ---------- Non-Blocking Hover Window to Edit Existing Timeline Settings (on Double-Click)
  let activeTlEditWin = null;
  function openEditTimelineHover(tl, anchorRect = null) {
    if (!tl) return;
    if (activeTlEditWin) { activeTlEditWin.remove(); activeTlEditWin = null; }

    const presets = ['1920x1080', '2560x1440', '3840x2160', '1280x720', '1080x1920'];
    const curRes = `${tl.width}x${tl.height}`;
    const isCustom = !presets.includes(curRes);

    const win = document.createElement('div');
    win.className = 'rs-float-win';
    win.setAttribute('role', 'dialog');
    win.setAttribute('aria-modal', 'false');
    win.setAttribute('aria-label', `Edit Timeline Settings · ${tl.name}`);
    win.style.width = '360px';
    win.style.minWidth = '300px';
    win.style.height = 'auto';
    win.style.minHeight = '0';
    const left = anchorRect
      ? Math.max(16, Math.min(window.innerWidth - 380, Math.round(anchorRect.right + 12)))
      : Math.max(16, Math.round((window.innerWidth - 360) * 0.5));
    const top = anchorRect
      ? Math.max(16, Math.min(window.innerHeight - 360, Math.round(anchorRect.top - 10)))
      : Math.max(16, Math.round((window.innerHeight - 340) * 0.4));
    win.style.left = left + 'px';
    win.style.top = top + 'px';

    win.innerHTML = `
      <div class="rs-m-hdr" data-tle-drag style="cursor:grab;touch-action:none">
        <div class="rs-m-title"><span class="rs-dot"></span><span>Timeline Settings</span></div>
        <button type="button" class="rs-icon-btn" data-close title="Close">×</button>
      </div>
      <div class="rs-m-body" style="padding:14px;gap:10px;overflow:visible">
        <div class="ve-fld"><label>Timeline Name</label><input type="text" data-tle="name" value="${tl.name.replace(/"/g, '&quot;')}"></div>
        <div class="ve-row2">
          <div class="ve-fld"><label>Resolution</label>
            <select data-tle="res">
              <option value="1920x1080" ${curRes === '1920x1080' ? 'selected' : ''}>1920 × 1080 (Full HD)</option>
              <option value="2560x1440" ${curRes === '2560x1440' ? 'selected' : ''}>2560 × 1440 (QHD)</option>
              <option value="3840x2160" ${curRes === '3840x2160' ? 'selected' : ''}>3840 × 2160 (4K UHD)</option>
              <option value="1280x720" ${curRes === '1280x720' ? 'selected' : ''}>1280 × 720 (HD)</option>
              <option value="1080x1920" ${curRes === '1080x1920' ? 'selected' : ''}>1080 × 1920 (9:16 Vertical)</option>
              <option value="custom" ${isCustom ? 'selected' : ''}>Custom…</option>
            </select>
          </div>
          <div class="ve-fld"><label>Frame Rate</label>
            <select data-tle="fps">
              <option value="24" ${tl.fps === 24 ? 'selected' : ''}>24 fps (Cinema)</option>
              <option value="25" ${tl.fps === 25 ? 'selected' : ''}>25 fps (PAL)</option>
              <option value="30" ${tl.fps === 30 ? 'selected' : ''}>30 fps</option>
              <option value="50" ${tl.fps === 50 ? 'selected' : ''}>50 fps</option>
              <option value="60" ${tl.fps === 60 ? 'selected' : ''}>60 fps (Smooth)</option>
            </select>
          </div>
        </div>
        <div class="ve-row2" data-tle-custom ${isCustom ? '' : 'hidden'}>
          <div class="ve-fld"><label>Width (px)</label><input type="number" data-tle="w" min="320" max="7680" step="2" value="${tl.width}"></div>
          <div class="ve-fld"><label>Height (px)</label><input type="number" data-tle="h" min="240" max="4320" step="2" value="${tl.height}"></div>
        </div>
        <div class="ve-row2">
          <div class="ve-fld"><label>Timeline Length (sec)</label>
            <div style="display:flex;gap:5px">
              <input type="number" data-tle="dur" min="1" max="3600" step="0.5" value="${Number(getTimelineDuration(tl)).toFixed(1)}" style="flex:1">
              <button type="button" class="rs-btn" data-tle-autofit title="Auto-fit timeline length to clips" style="padding:3px 7px;font-size:10.5px;white-space:nowrap">Auto</button>
            </div>
          </div>
          <div class="ve-fld"><label>Start Timecode</label>
            <input type="text" data-tle="stc" value="${(tl.startTC || '00:00:00:00').replace(/"/g, '&quot;')}" placeholder="00:00:00:00">
          </div>
        </div>
        <div class="ve-row2">
          <div class="ve-fld"><label>Scaling Mode</label>
            <select data-tle="scale">
              <option value="fit" ${(tl.scaleMode || 'fit') === 'fit' ? 'selected' : ''}>Scale to Fit</option>
              <option value="fill" ${tl.scaleMode === 'fill' ? 'selected' : ''}>Fill / Crop</option>
              <option value="center" ${tl.scaleMode === 'center' ? 'selected' : ''}>Center (No Scale)</option>
            </select>
          </div>
          <div class="ve-fld"><label>Background Color</label>
            <input type="color" data-tle="bg" value="${tl.bgColor || '#000000'}" style="width:100%;height:28px;padding:1px;border:1px solid var(--line,#243049);border-radius:6px;background:none;cursor:pointer">
          </div>
        </div>
        <div class="ve-fld"><label>Audio Sample Rate</label>
          <select data-tle="sr">
            <option value="48000" ${(tl.sampleRate || 48000) === 48000 ? 'selected' : ''}>48 kHz (Broadcast)</option>
            <option value="44100" ${tl.sampleRate === 44100 ? 'selected' : ''}>44.1 kHz</option>
          </select>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;padding-top:6px">
          <button type="button" class="rs-btn" data-cancel>Cancel</button>
          <button type="button" class="rs-btn primary" data-apply>Apply Changes</button>
        </div>
      </div>
    `;
    document.body.appendChild(win);
    activeTlEditWin = win;

    // Smooth draggable hover window header
    const hdr = win.querySelector('[data-tle-drag]');
    let dragOff = null;
    const onMove = ev => {
      if (!dragOff) return;
      ev.preventDefault();
      win.style.left = Math.max(8, Math.min(window.innerWidth - win.offsetWidth - 8, ev.clientX - dragOff[0])) + 'px';
      win.style.top = Math.max(8, Math.min(window.innerHeight - win.offsetHeight - 8, ev.clientY - dragOff[1])) + 'px';
    };
    const onUp = () => {
      dragOff = null;
      hdr.style.cursor = 'grab';
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    hdr.addEventListener('pointerdown', ev => {
      if (ev.target.closest('button')) return;
      ev.preventDefault();
      const r = win.getBoundingClientRect();
      dragOff = [ev.clientX - r.left, ev.clientY - r.top];
      hdr.style.cursor = 'grabbing';
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });

    const resSel = win.querySelector('[data-tle="res"]');
    const customBox = win.querySelector('[data-tle-custom]');
    const durInp = win.querySelector('[data-tle="dur"]');
    let useAutoDur = tl.customDuration == null;
    durInp.oninput = () => { useAutoDur = false; };
    win.querySelector('[data-tle-autofit]').onclick = () => {
      useAutoDur = true;
      durInp.value = Number(getAutoClipsDuration(tl)).toFixed(1);
    };
    resSel.onchange = () => {
      const custom = resSel.value === 'custom';
      customBox.hidden = !custom;
      if (!custom) {
        const [pw, ph] = resSel.value.split('x').map(Number);
        win.querySelector('[data-tle="w"]').value = pw;
        win.querySelector('[data-tle="h"]').value = ph;
      }
    };

    const close = () => {
      win.remove();
      if (activeTlEditWin === win) activeTlEditWin = null;
    };
    win.querySelector('[data-close]').onclick = close;
    win.querySelector('[data-cancel]').onclick = close;
    win.querySelector('[data-apply]').onclick = () => {
      tl.name = win.querySelector('[data-tle="name"]').value.trim() || tl.name;
      if (resSel.value === 'custom') {
        tl.width = Math.max(320, Math.min(7680, Number(win.querySelector('[data-tle="w"]').value) || tl.width));
        tl.height = Math.max(240, Math.min(4320, Number(win.querySelector('[data-tle="h"]').value) || tl.height));
      } else {
        const [pw, ph] = resSel.value.split('x').map(Number);
        tl.width = pw || tl.width;
        tl.height = ph || tl.height;
      }
      tl.fps = Number(win.querySelector('[data-tle="fps"]').value) || tl.fps;
      tl.sampleRate = Number(win.querySelector('[data-tle="sr"]').value) || 48000;
      tl.customDuration = useAutoDur ? null : Math.max(1, Math.min(3600, Number(durInp.value) || getAutoClipsDuration(tl)));
      tl.startTC = win.querySelector('[data-tle="stc"]').value.trim() || '00:00:00:00';
      tl.scaleMode = win.querySelector('[data-tle="scale"]').value || 'fit';
      tl.bgColor = win.querySelector('[data-tle="bg"]').value || '#000000';
      close();
      renderAllPanels();
      renderPreviewFrame();
    };
  }

  // ---------- Project (.raveproj) & Standalone Timeline (.ravetl) Save / Load
  async function saveProjectFile() {
    const payload = {
      magic: 'RAVE_PROJECT_V1',
      projectName,
      activeTimelineId,
      timelines,
      savedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const safe = projectName.replace(/[^a-z0-9_-]+/gi, '_');
    await saveBlobToPc(blob, `${safe}.raveproj`, { 'application/json': ['.raveproj'] });
    setStatus(`Saved project as ${safe}.raveproj`);
  }

  async function saveActiveTimelineFile() {
    const tl = getTL();
    if (!tl) return;
    const payload = { magic: 'RAVE_TIMELINE_V1', timeline: tl, savedAt: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const safe = tl.name.replace(/[^a-z0-9_-]+/gi, '_');
    await saveBlobToPc(blob, `${safe}.ravetl`, { 'application/json': ['.ravetl'] });
    setStatus(`Saved timeline as ${safe}.ravetl`);
  }

  projOpenInput.onchange = async e => {
    const file = e.target.files?.[0];
    projOpenInput.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data.magic === 'RAVE_PROJECT_V1' && Array.isArray(data.timelines) && data.timelines.length) {
        projectName = data.projectName || file.name.replace(/\.raveproj$/i, '');
        timelines = data.timelines;
        activeTimelineId = data.activeTimelineId || timelines[0].id;
        selectedClipId = null;
        playhead = 0;
        setStatus(`Loaded project "${projectName}" (${timelines.length} timeline(s)).`);
        renderAllPanels();
        renderPreviewFrame();
      } else if (data.magic === 'RAVE_TIMELINE_V1' && data.timeline) {
        const tl = data.timeline;
        tl.id = uid('tl');
        timelines.push(tl);
        activeTimelineId = tl.id;
        selectedClipId = null;
        playhead = 0;
        setStatus(`Loaded standalone timeline "${tl.name}".`);
        renderAllPanels();
        renderPreviewFrame();
      } else {
        setStatus('Unrecognized file format — only .raveproj and .ravetl files are supported.');
      }
    } catch {
      setStatus('Could not read project/timeline file.');
    }
  };

  // ---------- Render & Export Active Timeline (Loading Screen | Content | Save to PC)
  async function renderAndExportTimeline(mode) {
    const tl = getTL();
    if (!tl) return;
    if (playing) togglePlay();
    const totalDur = Math.max(1, getTimelineDuration(tl));
    const fps = tl.fps || 30;
    const width = Math.min(1920, tl.width || 1920);
    const height = Math.min(1080, tl.height || 1080);

    // Pre-seek all video clips to their starting trimIn and wait for readyState >= 2 so frame 0 is NEVER black
    setStatus(`Preparing "${tl.name}" (${width}×${height} @ ${fps}fps, ${totalDur.toFixed(1)}s)…`);
    const vidClips = tl.clips.filter(c => c.kind === 'video' && !c.muted);
    const prepPromises = [];
    for (const c of vidClips) {
      const asset = mediaAssets.find(m => m.id === c.mediaId);
      const v = asset?.videoEl;
      if (!v) continue;
      v.muted = true;
      v.pause();
      const initT = Math.max(0, c.trimIn || 0);
      prepPromises.push(new Promise(res => {
        const done = () => res();
        const timer = setTimeout(done, 1200);
        const onReady = () => { clearTimeout(timer); res(); };
        if (Math.abs((v.currentTime || 0) - initT) < 0.04 && v.readyState >= 2) {
          clearTimeout(timer); res();
        } else {
          v.addEventListener('seeked', onReady, { once: true });
          try { v.currentTime = initT; } catch { clearTimeout(timer); res(); }
        }
      }));
    }
    await Promise.all(prepPromises);

    const recCanvas = document.createElement('canvas');
    recCanvas.width = width;
    recCanvas.height = height;
    const rctx = recCanvas.getContext('2d');

    // Draw frame 0 immediately before starting MediaRecorder
    drawCompositeAtTime(rctx, width, height, tl, 0, true);

    const stream = recCanvas.captureStream(fps);
    const mimeCandidates = [
      'video/mp4;codecs=avc1.42E01E',
      'video/webm;codecs=h264',
      'video/webm;codecs=vp8',
      'video/webm;codecs=vp9',
      'video/webm',
    ];
    const mime = mimeCandidates.find(m => MediaRecorder.isTypeSupported(m)) || 'video/webm';
    const bps = mode === 'loading' ? 8_000_000 : 18_000_000;
    const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bps });
    const chunks = [];
    recorder.ondataavailable = e => { if (e.data?.size) chunks.push(e.data); };

    const donePromise = new Promise(resolve => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: mime }));
    });

    recorder.start(250);
    setStatus(`Rendering "${tl.name}" (${width}×${height} @ ${fps}fps)… 0%`);

    // Real-time rAF capture loop: plays active HTMLVideoElements smoothly so every frame is crisp & decoded (zero black frames!)
    const activePlayingVids = new Set();
    await new Promise(resolve => {
      const startMs = performance.now();
      let lastPct = -1;
      const tick = now => {
        const elapsedSec = (now - startMs) / 1000;
        const t = Math.min(totalDur, elapsedSec);

        // Start/pause underlying video elements cleanly for clips active at time `t`
        const curActive = new Set();
        for (const c of vidClips) {
          const asset = mediaAssets.find(m => m.id === c.mediaId);
          const v = asset?.videoEl;
          if (!v) continue;
          if (t >= c.start && t < c.start + c.duration) {
            curActive.add(v);
            const expectedT = Math.max(0, (c.trimIn || 0) + (t - c.start) * (c.speed || 1));
            v.playbackRate = c.speed || 1;
            if (!activePlayingVids.has(v)) {
              try {
                if (Math.abs((v.currentTime || 0) - expectedT) > 0.15) v.currentTime = expectedT;
                v.play().catch(() => {});
              } catch {}
              activePlayingVids.add(v);
            }
          }
        }
        for (const v of [...activePlayingVids]) {
          if (!curActive.has(v)) {
            try { v.pause(); } catch {}
            activePlayingVids.delete(v);
          }
        }

        drawCompositeAtTime(rctx, width, height, tl, t, true);

        const pct = Math.min(100, Math.round((t / totalDur) * 100));
        if (pct !== lastPct && pct % 5 === 0) {
          lastPct = pct;
          setStatus(`Rendering "${tl.name}"… ${pct}% (${t.toFixed(1)}s / ${totalDur.toFixed(1)}s)`);
        }

        if (elapsedSec < totalDur) {
          requestAnimationFrame(tick);
        } else {
          for (const v of activePlayingVids) { try { v.pause(); } catch {} }
          activePlayingVids.clear();
          resolve();
        }
      };
      requestAnimationFrame(tick);
    });

    recorder.stop();
    const blob = await donePromise;

    if (mode === 'loading') {
      const rawName = window.prompt('Name for this Loading Screen video:', `${tl.name} Loading`);
      if (rawName === null) { setStatus('Save cancelled.'); return; }
      const label = rawName.trim() || `${tl.name} Loading`;
      const res = await saveMediaItemWithOverwritePrompt({ bucket: 'loading_videos', name: label, mime, width, height, fps, duration: totalDur, blob });
      if (res.cancelled) { setStatus('Save cancelled.'); return; }
      setStatus(`${res.overwritten ? 'Overwrote' : 'Saved'} "${res.item.name}" in Loading Screen Videos (ready in HTML Export!).`);
    } else if (mode === 'content') {
      const rawName = window.prompt('Name for this Content video:', `${tl.name} Content`);
      if (rawName === null) { setStatus('Save cancelled.'); return; }
      const label = rawName.trim() || `${tl.name} Content`;
      const res = await saveMediaItemWithOverwritePrompt({ bucket: 'content_videos', name: label, mime, width, height, fps, duration: totalDur, blob });
      if (res.cancelled) { setStatus('Save cancelled.'); return; }
      setStatus(`${res.overwritten ? 'Overwrote' : 'Saved'} "${res.item.name}" in Content Videos (ready in HTML Export!).`);
    } else {
      const safe = tl.name.replace(/[^a-z0-9_-]+/gi, '_');
      const saved = await saveBlobToPc(blob, `${safe}_${Date.now()}.webm`, { 'video/webm': ['.webm'] });
      setStatus(saved ? `Exported video to PC: ${saved}` : 'Export cancelled.');
    }
  }

  let activeBottomTab = 'edit'; // 'edit' | 'color' | 'audio'

  function pauseAllMediaEls() {
    for (const m of mediaAssets) {
      if (m.videoEl && !m.videoEl.paused) { try { m.videoEl.pause(); } catch {} }
      if (m.audioEl && !m.audioEl.paused) { try { m.audioEl.pause(); } catch {} }
    }
  }

  // ---------- Real-Time Canvas Compositor (Preview & Render)
  function buildCssFilter(clip) {
    const g = clip.grade || defaultGrade();
    const lumaShift = ((g.liftL || 0) * 0.35) + ((g.gammaL || 0) * 0.45) + ((g.gainL || 0) * 0.5) + ((g.offsetL || 0) * 0.5);
    const br = Math.max(0.15, 1 + (g.exposure || 0) + lumaShift + ((g.highlights || 0) * 0.18) + ((g.shadows || 0) * 0.18));
    const ct = Math.max(0.2, (g.contrast ?? 1) + ((g.midtone || 0) * 0.25));
    const sat = Math.max(0, (g.saturation ?? 1) + (g.colorBoost || 0));
    const hue = (g.tint || 0) * 1.2;
    const sepia = g.temp > 0 ? Math.min(0.6, g.temp / 60) : 0;
    let blurPx = 0;
    for (const fx of (clip.effects || [])) {
      if (fx.id === 'fx_blur') blurPx += (fx.amount || 4);
    }
    return `brightness(${br.toFixed(2)}) contrast(${ct.toFixed(2)}) saturate(${sat.toFixed(2)}) hue-rotate(${hue.toFixed(1)}deg) sepia(${sepia.toFixed(2)})${blurPx > 0 ? ` blur(${blurPx}px)` : ''}`;
  }

  function drawCompositeAtTime(ctx, w, h, tl, t, isLivePlay = false) {
    const mutedTrackIds = new Set((tl.videoTracks || []).filter(tr => tr.muted).map(tr => tr.id));
    const activeClips = tl.clips.filter(c => c.kind === 'video' && !c.muted && !mutedTrackIds.has(c.trackId) && t >= c.start && t < c.start + c.duration);
    if (!activeClips.length) {
      ctx.save();
      ctx.fillStyle = tl.bgColor || '#050810';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#475569';
      ctx.font = '600 18px "IBM Plex Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(tl.clips.length ? 'No video clip at playhead' : 'Drag clips from Media Pool or right-click a clip → Create Timeline', w / 2, h / 2);
      ctx.restore();
      return;
    }

    // Only clear canvas when at least one active clip has a decoded frame ready (prevents flashing during seeks!)
    const anyReady = activeClips.some(c => {
      const a = mediaAssets.find(m => m.id === c.mediaId);
      return !a?.videoEl || a.videoEl.readyState >= 2;
    });
    if (!anyReady) return;

    ctx.save();
    ctx.fillStyle = '#050810';
    ctx.fillRect(0, 0, w, h);

    function computeClipSourceTime(clip, t) {
      const spd = clip.speed || 1;
      const rel = Math.max(0, t - clip.start);
      let warpedRel = rel * spd;
      if (clip.speedCurve === 'heroSlowMo' && clip.duration > 0.5) {
        const u = Math.max(0, Math.min(1, rel / clip.duration));
        const wu = u < 0.28 ? 0.38 * (u / 0.28) : u < 0.72 ? 0.38 + 0.24 * ((u - 0.28) / 0.44) : 0.62 + 0.38 * ((u - 0.72) / 0.28);
        warpedRel = wu * clip.duration * spd;
      }
      return Math.max(0, warpedRel + (clip.trimIn || 0));
    }

    for (const clip of activeClips) {
      const trk = tl.videoTracks.find(x => x.id === clip.trackId);
      if (trk?.muted) continue;
      const asset = mediaAssets.find(m => m.id === clip.mediaId);
      const spd = clip.speed || 1;
      const localT = computeClipSourceTime(clip, t);

      let alpha = clip.opacity ?? 1;
      if (clip.transitionIn === 'fx_dissolve' && (t - clip.start) < 0.8) alpha *= Math.max(0, (t - clip.start) / 0.8);
      if (clip.transitionOut === 'fx_dissolve' && (clip.start + clip.duration - t) < 0.8) alpha *= Math.max(0, (clip.start + clip.duration - t) / 0.8);
      if (clip.transitionIn === 'fx_dipblack' && (t - clip.start) < 0.6) alpha *= Math.max(0, (t - clip.start) / 0.6);
      if (clip.transitionOut === 'fx_dipblack' && (clip.start + clip.duration - t) < 0.6) alpha *= Math.max(0, (clip.start + clip.duration - t) / 0.6);

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.filter = buildCssFilter(clip);
      ctx.translate(w / 2 + (clip.posX || 0), h / 2 + (clip.posY || 0));
      ctx.rotate(((clip.rot || 0) * Math.PI) / 180);
      const sc = clip.scale || 1;
      ctx.scale(sc, sc);

      if (asset?.videoEl) {
        const v = asset.videoEl;
        const maxT = Number.isFinite(v.duration) && v.duration > 0 ? Math.max(0, v.duration - 0.03) : localT;
        const targetT = Math.min(maxT, localT);
        if (isLivePlay) {
          if (Math.abs((v.playbackRate || 1) - spd) > 0.02) v.playbackRate = spd;
          // Only seek on large drift (>0.45s) so hardware decoder streams smoothly without flashing!
          if (Math.abs((v.currentTime || 0) - targetT) > 0.45 && !v.seeking) {
            try { v.currentTime = targetT; } catch {}
          }
          if (v.paused) v.play().catch(() => {});
        } else {
          if (!v.paused) { try { v.pause(); } catch {} }
          if (Math.abs((v.currentTime || 0) - targetT) > 0.04 && !v.seeking) {
            try { v.currentTime = targetT; } catch {}
          }
        }
        if (v.readyState >= 2) {
          ctx.drawImage(v, -w / 2, -h / 2, w, h);
        }
      } else {
        const grad = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
        grad.addColorStop(0, '#1e293b');
        grad.addColorStop(1, '#0f172a');
        ctx.fillStyle = grad;
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.fillStyle = '#a5b4fc';
        ctx.font = '600 22px "IBM Plex Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(clip.name, 0, 0);
      }
      ctx.restore();

      // Apply Resolve Color Wheels (Lift / Gamma / Gain / Offset) RGB tint overlay
      const g = clip.grade || defaultGrade();
      const wx = (g.liftX || 0) * 0.35 + (g.gammaX || 0) * 0.45 + (g.gainX || 0) * 0.45 + (g.offsetX || 0) * 0.5;
      const wy = (g.liftY || 0) * 0.35 + (g.gammaY || 0) * 0.45 + (g.gainY || 0) * 0.45 + (g.offsetY || 0) * 0.5;
      const mag = Math.min(1, Math.hypot(wx, wy));
      if (mag > 0.02) {
        const hueDeg = ((Math.atan2(wy, wx) * 180) / Math.PI + 360) % 360;
        ctx.save();
        ctx.globalCompositeOperation = 'soft-light';
        ctx.fillStyle = `hsla(${hueDeg.toFixed(0)}, 85%, 55%, ${(mag * 0.42).toFixed(3)})`;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }
      if ((g.temp || 0) < -2) {
        ctx.save();
        ctx.globalCompositeOperation = 'soft-light';
        ctx.fillStyle = `rgba(56, 189, 248, ${Math.min(0.35, Math.abs(g.temp) / 110).toFixed(3)})`;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }

      // Vignette overlay if enabled
      const vig = (g.vignette || 0) + (clip.effects?.some(e => e.id === 'fx_vignette') ? 0.35 : 0);
      if (vig > 0.01) {
        const rg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.72);
        rg.addColorStop(0, 'rgba(0,0,0,0)');
        rg.addColorStop(1, `rgba(0,0,0,${Math.min(0.85, vig)})`);
        ctx.fillStyle = rg;
        ctx.fillRect(0, 0, w, h);
      }

      // Animated Architectural Lower-Third / Title Overlay
      const titleFx = (clip.effects || []).find(e => e.cat === 'title');
      if (titleFx) {
        const relT = Math.max(0, t - clip.start);
        const inAlpha = Math.min(1, relT / 0.45);
        const outAlpha = Math.min(1, Math.max(0, (clip.duration - relT) / 0.4));
        const tAlpha = Math.max(0, Math.min(1, Math.min(inAlpha, outAlpha)));
        if (tAlpha > 0.01) {
          const slideX = (1 - inAlpha) * -28;
          const scRatio = Math.max(0.65, Math.min(1.6, w / 1280));
          const boxH = Math.round(58 * scRatio);
          const padX = Math.round(32 * scRatio);
          const yPos = Math.round(h - boxH - 36 * scRatio);
          const titleText = String(titleFx.text || 'Architectural Showcase');
          const subText = titleFx.subtitle ? String(titleFx.subtitle) : '';
          ctx.save();
          ctx.globalAlpha = tAlpha;
          ctx.font = `700 ${Math.round(23 * scRatio)}px "IBM Plex Sans", sans-serif`;
          const textW = Math.max(200 * scRatio, ctx.measureText(titleText).width + 44 * scRatio);
          const boxW = Math.min(w - padX * 2, textW);
          ctx.fillStyle = 'rgba(8, 13, 26, 0.78)';
          ctx.fillRect(padX + slideX, yPos, boxW, boxH);
          ctx.fillStyle = '#22d3ee';
          ctx.fillRect(padX + slideX, yPos, Math.round(4 * scRatio), boxH);
          ctx.fillStyle = '#f8fafc';
          ctx.textAlign = 'left';
          ctx.fillText(titleText, padX + slideX + 16 * scRatio, yPos + (subText ? 26 * scRatio : 36 * scRatio));
          if (subText) {
            ctx.fillStyle = '#94a3b8';
            ctx.font = `500 ${Math.round(13 * scRatio)}px "IBM Plex Sans", sans-serif`;
            ctx.fillText(subText, padX + slideX + 16 * scRatio, yPos + 45 * scRatio);
          }
          ctx.restore();
        }
      }
    }
    ctx.restore();
  }

  function updateRgbScope() {
    const scopeCv = root.querySelector('[data-ve-scope]');
    if (!scopeCv) return;
    const sctx = scopeCv.getContext('2d');
    const sw = scopeCv.width, sh = scopeCv.height;
    sctx.fillStyle = '#04070f';
    sctx.fillRect(0, 0, sw, sh);
    try {
      const sample = previewCtx.getImageData(0, 0, previewCanvas.width, previewCanvas.height).data;
      const rB = new Uint32Array(64), gB = new Uint32Array(64), bB = new Uint32Array(64);
      for (let i = 0; i < sample.length; i += 64) {
        rB[sample[i] >> 2]++;
        gB[sample[i + 1] >> 2]++;
        bB[sample[i + 2] >> 2]++;
      }
      const maxV = Math.max(1, ...rB, ...gB, ...bB);
      const drawCh = (bins, col) => {
        sctx.beginPath();
        sctx.strokeStyle = col;
        sctx.lineWidth = 1.6;
        for (let i = 0; i < 64; i++) {
          const x = (i / 63) * sw;
          const y = sh - (bins[i] / maxV) * (sh - 8) - 4;
          if (i === 0) sctx.moveTo(x, y); else sctx.lineTo(x, y);
        }
        sctx.stroke();
      };
      drawCh(rB, 'rgba(248,113,113,0.85)');
      drawCh(gB, 'rgba(52,211,153,0.85)');
      drawCh(bB, 'rgba(96,165,250,0.85)');
    } catch {}
  }

  function updateAudioMeters() {
    const bars = root.querySelectorAll('.ve-vu-v i');
    if (!bars.length) return;
    const clip = getSelClip();
    const vol = (clip?.audio?.volume ?? 100) / 100;
    bars.forEach((b, idx) => {
      const base = playing ? (35 + Math.sin(performance.now() * 0.015 + idx * 1.7) * 28 + Math.random() * 18) : 14;
      b.style.height = `${Math.max(4, Math.min(98, Math.round(base * vol)))}%`;
    });
  }

  function renderPreviewFrame() {
    const tl = getTL();
    if (!tl) return;
    drawCompositeAtTime(previewCtx, previewCanvas.width, previewCanvas.height, tl, playhead, playing);
    updateHeaderBadges();
    const ph = root.querySelector('.ve-tl-playhead');
    if (ph) ph.style.left = `${Math.round(playhead * pxPerSec)}px`;
    if (activeBottomTab === 'color') updateRgbScope();
    if (activeBottomTab === 'audio') updateAudioMeters();
  }

  function togglePlay() {
    playing = !playing;
    const btn = root.querySelector('[data-tr="play"]');
    if (btn) btn.textContent = playing ? '⏸ Pause' : '▶ Play';
    if (playing) {
      lastPlayTs = performance.now();
      const tick = now => {
        if (!playing) return;
        const dt = Math.min(0.1, (now - lastPlayTs) / 1000);
        lastPlayTs = now;
        const dur = getTimelineDuration();
        playhead += dt;
        if (playhead >= dur) {
          if (loopPlay) {
            playhead = 0;
            pauseAllMediaEls();
          } else {
            playhead = dur;
            togglePlay();
            return;
          }
        }
        renderPreviewFrame();
        playRaf = requestAnimationFrame(tick);
      };
      playRaf = requestAnimationFrame(tick);
    } else {
      if (playRaf) { cancelAnimationFrame(playRaf); playRaf = 0; }
      pauseAllMediaEls();
      renderPreviewFrame();
    }
  }

  // ---------- Dynamic Dockable Panel Builder & Drag-to-Rearrange
  function makePanelShell(panelId) {
    const def = PANEL_DEFS.find(p => p.id === panelId);
    const el = document.createElement('div');
    el.className = 've-panel';
    el.dataset.panelId = panelId;
    el.innerHTML = `
      <div class="ve-p-hdr" draggable="true">
        <span>${def.title}</span>
        <button type="button" class="ve-p-close" data-pclose title="Close ${def.title} (reopen in Views)">×</button>
      </div>
      <div class="ve-p-body" data-pbody></div>
    `;
    el.querySelector('[data-pclose]').onclick = e => {
      e.stopPropagation();
      layout.visible[panelId] = false;
      mountWorkspace();
    };
    const hdr = el.querySelector('.ve-p-hdr');
    hdr.addEventListener('dragstart', e => {
      e.dataTransfer.setData('text/ve-panel', panelId);
      e.dataTransfer.effectAllowed = 'move';
    });
    el.addEventListener('dragover', e => {
      if (e.dataTransfer.types.includes('text/ve-panel')) {
        e.preventDefault();
        el.classList.add('drag-over');
      }
    });
    el.addEventListener('dragleave', () => el.classList.remove('drag-over'));
    el.addEventListener('drop', e => {
      el.classList.remove('drag-over');
      const srcId = e.dataTransfer.getData('text/ve-panel');
      if (!srcId || srcId === panelId) return;
      // Swap/move panel into target's zone right before target
      for (const z of ['left', 'right', 'bottom']) {
        layout.order[z] = layout.order[z].filter(id => id !== srcId);
      }
      const targetZone = ['left', 'right', 'bottom'].find(z => layout.order[z].includes(panelId)) || 'left';
      const idx = layout.order[targetZone].indexOf(panelId);
      layout.order[targetZone].splice(Math.max(0, idx), 0, srcId);
      mountWorkspace();
    });
    return el;
  }

  function mountWorkspace() {
    for (const z of ['left', 'right', 'bottom']) {
      const zoneEl = root.querySelector(`[data-zone="${z}"]`);
      if (!zoneEl) continue;
      zoneEl.innerHTML = '';
      for (const pid of layout.order[z]) {
        if (!layout.visible[pid]) continue;
        const pEl = makePanelShell(pid);
        zoneEl.appendChild(pEl);
        renderPanelInto(pid, pEl.querySelector('[data-pbody]'));
      }
    }
    updateHeaderBadges();
  }

  function renderPanel(pid) {
    const pEl = root.querySelector(`.ve-panel[data-panel-id="${pid}"] [data-pbody]`);
    if (pEl) renderPanelInto(pid, pEl);
  }
  function renderAllPanels() {
    for (const def of PANEL_DEFS) renderPanel(def.id);
    updateHeaderBadges();
  }

  // ---------- Context Menu on Media Pool Clips (Right-Click)
  function openClipContextMenu(asset, x, y) {
    closeMenus();
    const menu = document.createElement('div');
    menu.className = 've-dropdown';
    menu.style.left = Math.min(window.innerWidth - 240, x) + 'px';
    menu.style.top = Math.min(window.innerHeight - 190, y) + 'px';
    menu.innerHTML = `
      <button type="button" class="ve-dd-item" data-act="mk-tl"><span>Create Timeline from Selected Clip</span><small>${asset.width}×${asset.height}</small></button>
      <button type="button" class="ve-dd-item" data-act="add-tl"><span>Append to Active Timeline</span></button>
      <div class="ve-dd-div"></div>
      <button type="button" class="ve-dd-item" data-act="rename"><span>Rename Clip…</span></button>
      <button type="button" class="ve-dd-item" data-act="del" style="color:#fca5a5"><span>Remove Clip</span></button>
    `;
    document.body.appendChild(menu);
    activeMenuEl = menu;

    menu.querySelector('[data-act="mk-tl"]').onclick = () => { closeMenus(); createTimelineFromClip(asset); };
    menu.querySelector('[data-act="add-tl"]').onclick = () => { closeMenus(); addClipToTimeline(asset); };
    menu.querySelector('[data-act="rename"]').onclick = () => {
      closeMenus();
      const n = window.prompt('Rename clip:', asset.name);
      if (n && n.trim()) { asset.name = n.trim(); renderPanel('media'); }
    };
    menu.querySelector('[data-act="del"]').onclick = async () => {
      closeMenus();
      mediaAssets = mediaAssets.filter(m => m.id !== asset.id);
      if (asset.source === 'system') await deleteMediaItem(asset.id, 'system_clips');
      renderPanel('media');
    };
  }

  // ---------- Render Individual Panel Contents
  function renderPanelInto(pid, body) {
    if (!body) return;

    if (pid === 'media') {
      body.innerHTML = `
        <button type="button" class="ve-tbtn" data-imp-btn style="width:100%">+ Import Video / Audio</button>
        <div class="ve-clip-list" data-mlist></div>
      `;
      body.querySelector('[data-imp-btn]').onclick = () => fileImportInput.click();
      const list = body.querySelector('[data-mlist]');
      if (!mediaAssets.length) {
        list.innerHTML = `<div style="color:var(--muted,#94a3b8);font-size:11px;padding:6px 2px;line-height:1.45">No clips yet. Record a video in the <b>3D</b> tab (Save to System) or click <b>+ Import Video / Audio</b>.</div>`;
        return;
      }
      for (const asset of mediaAssets) {
        const card = document.createElement('div');
        card.className = 've-clip-card';
        card.draggable = true;
        card.title = 'Drag onto Timeline · Right-click for options (Create Timeline from Selected Clip)';
        card.innerHTML = `
          <div class="ve-clip-thumb">${asset.kind === 'audio' ? '🎵' : '🎬'}</div>
          <div class="ve-clip-meta">
            <div class="ve-clip-name">${asset.name.replace(/</g, '&lt;')}</div>
            <div class="ve-clip-sub">${asset.kind === 'audio' ? 'Audio' : `${asset.width}×${asset.height} · ${asset.fps}fps`} · ${asset.duration.toFixed(1)}s</div>
          </div>
          <span class="ve-tag ${asset.source === 'import' ? 'imp' : ''}">${asset.source === 'system' ? '3D' : 'IMP'}</span>
        `;
        card.addEventListener('dragstart', e => {
          e.dataTransfer.setData('text/ve-media', asset.id);
          e.dataTransfer.effectAllowed = 'copy';
        });
        card.addEventListener('contextmenu', e => {
          e.preventDefault();
          openClipContextMenu(asset, e.clientX, e.clientY);
        });
        card.ondblclick = () => addClipToTimeline(asset);
        list.appendChild(card);
      }
      return;
    }

    if (pid === 'timelines') {
      body.innerHTML = `
        <button type="button" class="ve-tbtn primary" data-new-tl style="width:100%">+ Create Timeline…</button>
        <div class="ve-clip-list" data-tlist></div>
      `;
      body.querySelector('[data-new-tl]').onclick = openCreateTimelineModal;
      const list = body.querySelector('[data-tlist]');
      for (const tl of timelines) {
        const row = document.createElement('div');
        row.className = 've-clip-card';
        if (tl.id === activeTimelineId) row.style.borderColor = '#22d3ee';
        row.innerHTML = `
          <div class="ve-clip-meta">
            <div class="ve-clip-name">${tl.name.replace(/</g, '&lt;')}</div>
            <div class="ve-clip-sub">${tl.width}×${tl.height} · ${tl.fps}fps · ${getTimelineDuration(tl).toFixed(1)}s · ${tl.clips.length} clip(s)</div>
          </div>
          ${timelines.length > 1 ? '<button type="button" class="ve-p-close" data-del-tl title="Delete timeline">×</button>' : ''}
        `;
        row.title = 'Click to switch · Double-click to edit timeline settings';
        row.onclick = e => {
          if (e.target.closest('button')) return;
          if (activeTimelineId === tl.id) return;
          activeTimelineId = tl.id;
          selectedClipId = null;
          playhead = 0;
          renderAllPanels();
          renderPreviewFrame();
        };
        row.ondblclick = e => {
          if (e.target.closest('button')) return;
          e.stopPropagation();
          openEditTimelineHover(tl, row.getBoundingClientRect());
        };
        const delBtn = row.querySelector('[data-del-tl]');
        if (delBtn) delBtn.onclick = e => {
          e.stopPropagation();
          timelines = timelines.filter(t => t.id !== tl.id);
          if (activeTimelineId === tl.id) activeTimelineId = timelines[0].id;
          renderAllPanels();
          renderPreviewFrame();
        };
        list.appendChild(row);
      }
      return;
    }

    if (pid === 'effects') {
      const renderGroup = (title, items) => `
        <div style="font-size:10.5px;font-weight:650;color:var(--muted,#94a3b8);text-transform:uppercase;margin-top:2px">${title}</div>
        ${items.map(fx => `<div class="ve-fx-chip" data-fx="${fx.id}"><span>${fx.name}</span><span style="color:#67e8f9">+ Apply</span></div>`).join('')}
      `;
      body.innerHTML =
        renderGroup('Transitions', EFFECTS_CATALOG.transitions) +
        renderGroup('Video FX & Titles', EFFECTS_CATALOG.video) +
        renderGroup('Audio FX', EFFECTS_CATALOG.audio);

      const allFx = [...EFFECTS_CATALOG.transitions, ...EFFECTS_CATALOG.video, ...EFFECTS_CATALOG.audio];
      body.querySelectorAll('[data-fx]').forEach(chip => {
        chip.onclick = () => {
          const clip = getSelClip();
          if (!clip) { setStatus('Select a clip on the Timeline first to apply an effect.'); return; }
          const fx = allFx.find(x => x.id === chip.dataset.fx);
          if (!fx) return;
          if (fx.cat === 'transition') {
            clip.transitionIn = fx.id;
            clip.transitionOut = fx.id;
          } else {
            clip.effects = clip.effects || [];
            if (!clip.effects.some(e => e.id === fx.id)) clip.effects.push(structuredClone(fx));
          }
          setStatus(`Applied "${fx.name}" to ${clip.name}.`);
          renderPanel('inspector');
          renderPreviewFrame();
        };
      });
      return;
    }

    if (pid === 'editTools') {
      const clip = getSelClip();
      body.innerHTML = `
        <div class="ve-row2">
          <button type="button" class="ve-tbtn ${activeTool === 'select' ? 'active' : ''}" data-tool="select">↖ Select (A)</button>
          <button type="button" class="ve-tbtn ${activeTool === 'blade' ? 'active' : ''}" data-tool="blade">✂ Blade (B)</button>
          <button type="button" class="ve-tbtn ${activeTool === 'trim' ? 'active' : ''}" data-tool="trim">⇿ Trim (T)</button>
          <button type="button" class="ve-tbtn ${activeTool === 'slip' ? 'active' : ''}" data-tool="slip">⇄ Slip (Y)</button>
        </div>
        <div class="ve-row2">
          <button type="button" class="ve-tbtn" data-act="split">✂ Split at Playhead</button>
          <button type="button" class="ve-tbtn" data-act="del" style="color:#fca5a5">⌫ Ripple Delete</button>
        </div>
        <div class="ve-row2">
          <button type="button" class="ve-tbtn ${snapEnabled ? 'active' : ''}" data-tog="snap">🧲 Snap ${snapEnabled ? 'ON' : 'OFF'}</button>
          <button type="button" class="ve-tbtn ${linkVA ? 'active' : ''}" data-tog="link">🔗 Link V/A ${linkVA ? 'ON' : 'OFF'}</button>
        </div>
        <div class="ve-fld">
          <div class="ve-fld-top"><span>Clip Speed</span><b data-val="speed">${clip ? (clip.speed || 1).toFixed(2) : '1.00'}×</b></div>
          <input type="range" min="0.25" max="4" step="0.05" value="${clip ? (clip.speed || 1) : 1}" data-speed ${clip ? '' : 'disabled'}>
        </div>
      `;
      body.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => { activeTool = b.dataset.tool; renderPanel('editTools'); });
      body.querySelector('[data-tog="snap"]').onclick = () => { snapEnabled = !snapEnabled; renderPanel('editTools'); };
      body.querySelector('[data-tog="link"]').onclick = () => { linkVA = !linkVA; renderPanel('editTools'); };
      body.querySelector('[data-act="split"]').onclick = () => splitClipAtPlayhead();
      body.querySelector('[data-act="del"]').onclick = () => deleteSelectedClip();
      body.querySelector('[data-speed]').oninput = e => {
        if (!clip) return;
        clip.speed = Number(e.target.value) || 1;
        body.querySelector('[data-val="speed"]').textContent = `${clip.speed.toFixed(2)}×`;
        renderPreviewFrame();
      };
      return;
    }

    if (pid === 'color') {
      const clip = getSelClip();
      const g = clip?.grade || defaultGrade();
      body.innerHTML = `
        <div class="ve-fld"><label>LUT / Look Preset</label>
          <select data-cg="lut" ${clip ? '' : 'disabled'}>
            ${Object.entries(LUT_PRESETS).map(([k, v]) => `<option value="${k}" ${g.lut === k ? 'selected' : ''}>${v.label}</option>`).join('')}
          </select>
        </div>
        <div class="ve-fld"><div class="ve-fld-top"><span>Exposure</span><b data-cv="exposure">${g.exposure.toFixed(2)}</b></div><input type="range" min="-0.8" max="0.8" step="0.02" value="${g.exposure}" data-cg="exposure" ${clip ? '' : 'disabled'}></div>
        <div class="ve-fld"><div class="ve-fld-top"><span>Contrast</span><b data-cv="contrast">${g.contrast.toFixed(2)}</b></div><input type="range" min="0.4" max="2.0" step="0.02" value="${g.contrast}" data-cg="contrast" ${clip ? '' : 'disabled'}></div>
        <div class="ve-fld"><div class="ve-fld-top"><span>Saturation</span><b data-cv="saturation">${g.saturation.toFixed(2)}</b></div><input type="range" min="0" max="2.2" step="0.02" value="${g.saturation}" data-cg="saturation" ${clip ? '' : 'disabled'}></div>
        <div class="ve-fld"><div class="ve-fld-top"><span>Temperature</span><b data-cv="temp">${g.temp}</b></div><input type="range" min="-40" max="40" step="1" value="${g.temp}" data-cg="temp" ${clip ? '' : 'disabled'}></div>
        <div class="ve-fld"><div class="ve-fld-top"><span>Tint</span><b data-cv="tint">${g.tint}</b></div><input type="range" min="-30" max="30" step="1" value="${g.tint}" data-cg="tint" ${clip ? '' : 'disabled'}></div>
        <div class="ve-fld"><div class="ve-fld-top"><span>Vignette</span><b data-cv="vignette">${g.vignette.toFixed(2)}</b></div><input type="range" min="0" max="0.8" step="0.02" value="${g.vignette}" data-cg="vignette" ${clip ? '' : 'disabled'}></div>
        <div class="ve-row2">
          <button type="button" class="ve-tbtn primary" data-open-color-tab>🎨 Open Color Wheels</button>
          <button type="button" class="ve-tbtn" data-cg-reset ${clip ? '' : 'disabled'}>Reset</button>
        </div>
      `;
      body.querySelector('[data-open-color-tab]').onclick = () => { activeBottomTab = 'color'; renderPanel('timeline'); };
      if (!clip) return;
      body.querySelector('[data-cg="lut"]').onchange = e => {
        const p = LUT_PRESETS[e.target.value];
        if (!p) return;
        clip.grade = { ...clip.grade, lut: e.target.value, exposure: p.exposure, contrast: p.contrast, saturation: p.saturation, temp: p.temp, tint: p.tint, vignette: p.vignette };
        renderPanel('color');
        if (activeBottomTab === 'color') renderPanel('timeline');
        renderPreviewFrame();
      };
      for (const k of ['exposure', 'contrast', 'saturation', 'temp', 'tint', 'vignette']) {
        const inp = body.querySelector(`[data-cg="${k}"]`);
        const lbl = body.querySelector(`[data-cv="${k}"]`);
        if (inp) inp.oninput = e => {
          const val = Number(e.target.value);
          clip.grade[k] = val;
          if (lbl) lbl.textContent = (k === 'temp' || k === 'tint') ? `${val}` : val.toFixed(2);
          renderPreviewFrame();
        };
      }
      body.querySelector('[data-cg-reset]').onclick = () => {
        clip.grade = defaultGrade();
        renderPanel('color');
        if (activeBottomTab === 'color') renderPanel('timeline');
        renderPreviewFrame();
      };
      return;
    }

    if (pid === 'audio') {
      const clip = getSelClip();
      const a = clip?.audio || defaultAudioSettings();
      body.innerHTML = `
        <div class="ve-fld"><div class="ve-fld-top"><span>Volume</span><b data-av="volume">${a.volume}%</b></div><input type="range" min="0" max="200" step="1" value="${a.volume}" data-au="volume" ${clip ? '' : 'disabled'}></div>
        <div class="ve-fld"><div class="ve-fld-top"><span>Pitch Shift</span><b data-av="pitch">${a.pitch || 0} st</b></div><input type="range" min="-12" max="12" step="0.5" value="${a.pitch || 0}" data-au="pitch" ${clip ? '' : 'disabled'}></div>
        <div class="ve-fld"><div class="ve-fld-top"><span>Stereo Pan</span><b data-av="pan">${a.pan === 0 ? 'C' : (a.pan < 0 ? `L${Math.abs(a.pan)}` : `R${a.pan}`)}</b></div><input type="range" min="-100" max="100" step="2" value="${a.pan}" data-au="pan" ${clip ? '' : 'disabled'}></div>
        <div class="ve-row2">
          <div class="ve-fld"><div class="ve-fld-top"><span>Reverb</span><b data-av="reverb">${a.reverb}%</b></div><input type="range" min="0" max="100" step="2" value="${a.reverb}" data-au="reverb" ${clip ? '' : 'disabled'}></div>
          <div class="ve-fld"><div class="ve-fld-top"><span>Comp</span><b data-av="comp">${a.comp}%</b></div><input type="range" min="0" max="100" step="2" value="${a.comp}" data-au="comp" ${clip ? '' : 'disabled'}></div>
        </div>
        <button type="button" class="ve-tbtn primary" data-open-audio-tab>🎵 Open Fairlight Audio Tab</button>
      `;
      body.querySelector('[data-open-audio-tab]').onclick = () => { activeBottomTab = 'audio'; renderPanel('timeline'); };
      if (!clip) return;
      for (const k of ['volume', 'pitch', 'pan', 'reverb', 'comp']) {
        const inp = body.querySelector(`[data-au="${k}"]`);
        const lbl = body.querySelector(`[data-av="${k}"]`);
        if (inp) inp.oninput = e => {
          const v = Number(e.target.value);
          clip.audio[k] = v;
          if (lbl) lbl.textContent = k === 'pan' ? (v === 0 ? 'C' : (v < 0 ? `L${Math.abs(v)}` : `R${v}`)) : (k === 'pitch' ? `${v} st` : `${v}%`);
        };
      }
      return;
    }

    if (pid === 'inspector') {
      const clip = getSelClip();
      if (!clip) {
        body.innerHTML = `<div style="color:var(--muted,#94a3b8);font-size:11px">Click any clip on the Timeline to inspect its Transform, Opacity, and Applied Effects.</div>`;
        return;
      }
      body.innerHTML = `
        <div class="ve-fld"><label>Clip Name</label><input type="text" data-in="name" value="${clip.name.replace(/"/g, '&quot;')}"></div>
        <div class="ve-row2">
          <div class="ve-fld"><div class="ve-fld-top"><span>Pos X</span><b data-iv="posX">${clip.posX}px</b></div><input type="range" min="-400" max="400" step="2" value="${clip.posX}" data-in="posX"></div>
          <div class="ve-fld"><div class="ve-fld-top"><span>Pos Y</span><b data-iv="posY">${clip.posY}px</b></div><input type="range" min="-300" max="300" step="2" value="${clip.posY}" data-in="posY"></div>
        </div>
        <div class="ve-row2">
          <div class="ve-fld"><div class="ve-fld-top"><span>Scale</span><b data-iv="scale">${clip.scale.toFixed(2)}×</b></div><input type="range" min="0.2" max="3" step="0.02" value="${clip.scale}" data-in="scale"></div>
          <div class="ve-fld"><div class="ve-fld-top"><span>Rotation</span><b data-iv="rot">${clip.rot}°</b></div><input type="range" min="-180" max="180" step="1" value="${clip.rot}" data-in="rot"></div>
        </div>
        <div class="ve-fld"><div class="ve-fld-top"><span>Opacity</span><b data-iv="opacity">${Math.round((clip.opacity ?? 1) * 100)}%</b></div><input type="range" min="0" max="1" step="0.02" value="${clip.opacity ?? 1}" data-in="opacity"></div>
        <div style="font-size:10.5px;color:var(--muted,#94a3b8);font-weight:600">Applied Effects (${(clip.effects || []).length})</div>
        <div class="ve-clip-list" data-in-fx></div>
      `;
      body.querySelector('[data-in="name"]').onchange = e => { clip.name = e.target.value; renderPanel('timeline'); };
      for (const k of ['posX', 'posY', 'scale', 'rot', 'opacity']) {
        const inp = body.querySelector(`[data-in="${k}"]`);
        const lbl = body.querySelector(`[data-iv="${k}"]`);
        inp.oninput = e => {
          const v = Number(e.target.value);
          clip[k] = v;
          if (lbl) lbl.textContent = k === 'scale' ? `${v.toFixed(2)}×` : (k === 'rot' ? `${v}°` : (k === 'opacity' ? `${Math.round(v * 100)}%` : `${v}px`));
          renderPreviewFrame();
        };
      }
      const fxList = body.querySelector('[data-in-fx]');
      for (const fx of (clip.effects || [])) {
        const chip = document.createElement('div');
        chip.className = 've-fx-chip';
        chip.innerHTML = `<span>${fx.name}</span><button type="button" class="ve-p-close" title="Remove">×</button>`;
        chip.querySelector('button').onclick = () => {
          clip.effects = clip.effects.filter(x => x.id !== fx.id);
          renderPanel('inspector');
          renderPreviewFrame();
        };
        fxList.appendChild(chip);
      }
      return;
    }

    if (pid === 'timeline') {
      const tl = getTL();
      const btabHtml = `
        <div class="ve-btab-bar">
          <button type="button" class="ve-btab ${activeBottomTab === 'edit' ? 'active' : ''}" data-btab="edit">✂ Edit Timeline</button>
          <button type="button" class="ve-btab ${activeBottomTab === 'color' ? 'active' : ''}" data-btab="color">🎨 Color Correction</button>
          <button type="button" class="ve-btab ${activeBottomTab === 'audio' ? 'active' : ''}" data-btab="audio">🎵 Audio Fairlight</button>
          <span style="margin-left:auto;font-size:11px;color:var(--muted,#94a3b8)">${getSelClip() ? `Selected: ${getSelClip().name.replace(/</g, '&lt;')}` : 'Select a clip on the timeline to grade or mix'}</span>
        </div>
      `;

      // --- BOTTOM TAB 2: DAVINCI RESOLVE COLOR CORRECTION PAGE ---
      if (activeBottomTab === 'color') {
        const clip = getSelClip();
        const g = clip?.grade || defaultGrade();
        const wheelCard = (key, title) => `
          <div class="ve-rwheel-card">
            <b>${title}</b>
            <canvas class="ve-rwheel-cv" width="120" height="120" data-rwheel="${key}" title="Drag to tint ${title} · Double-click to reset"></canvas>
            <input type="range" min="-0.6" max="0.6" step="0.01" value="${g[key + 'L'] || 0}" data-rcg="${key}L" title="${title} Master Luminance" ${clip ? '' : 'disabled'}>
            <span style="font-size:10px;color:var(--muted,#94a3b8)" data-rcv="${key}L">${(g[key + 'L'] || 0).toFixed(2)}</span>
          </div>
        `;
        body.innerHTML = btabHtml + `
          <div class="ve-color-page">
            <div class="ve-wheels-grid">
              ${wheelCard('lift', 'Lift')}
              ${wheelCard('gamma', 'Gamma')}
              ${wheelCard('gain', 'Gain')}
              ${wheelCard('offset', 'Offset')}
            </div>
            <div class="ve-color-sliders">
              <div class="ve-fld" style="grid-column:1/-1"><label>LUT / Look Preset</label>
                <select data-rcg-lut ${clip ? '' : 'disabled'}>
                  ${Object.entries(LUT_PRESETS).map(([k, v]) => `<option value="${k}" ${g.lut === k ? 'selected' : ''}>${v.label}</option>`).join('')}
                </select>
              </div>
              <div class="ve-fld"><div class="ve-fld-top"><span>Exposure</span><b data-rcv="exposure">${g.exposure.toFixed(2)}</b></div><input type="range" min="-0.8" max="0.8" step="0.02" value="${g.exposure}" data-rcg="exposure" ${clip ? '' : 'disabled'}></div>
              <div class="ve-fld"><div class="ve-fld-top"><span>Contrast</span><b data-rcv="contrast">${g.contrast.toFixed(2)}</b></div><input type="range" min="0.4" max="2.0" step="0.02" value="${g.contrast}" data-rcg="contrast" ${clip ? '' : 'disabled'}></div>
              <div class="ve-fld"><div class="ve-fld-top"><span>Pivot</span><b data-rcv="pivot">${(g.pivot ?? 0.5).toFixed(2)}</b></div><input type="range" min="0.1" max="0.9" step="0.02" value="${g.pivot ?? 0.5}" data-rcg="pivot" ${clip ? '' : 'disabled'}></div>
              <div class="ve-fld"><div class="ve-fld-top"><span>Saturation</span><b data-rcv="saturation">${g.saturation.toFixed(2)}</b></div><input type="range" min="0" max="2.2" step="0.02" value="${g.saturation}" data-rcg="saturation" ${clip ? '' : 'disabled'}></div>
              <div class="ve-fld"><div class="ve-fld-top"><span>Color Boost</span><b data-rcv="colorBoost">${(g.colorBoost || 0).toFixed(2)}</b></div><input type="range" min="-0.5" max="0.8" step="0.02" value="${g.colorBoost || 0}" data-rcg="colorBoost" ${clip ? '' : 'disabled'}></div>
              <div class="ve-fld"><div class="ve-fld-top"><span>Temperature</span><b data-rcv="temp">${g.temp}</b></div><input type="range" min="-40" max="40" step="1" value="${g.temp}" data-rcg="temp" ${clip ? '' : 'disabled'}></div>
              <div class="ve-fld"><div class="ve-fld-top"><span>Tint</span><b data-rcv="tint">${g.tint}</b></div><input type="range" min="-30" max="30" step="1" value="${g.tint}" data-rcg="tint" ${clip ? '' : 'disabled'}></div>
              <div class="ve-fld"><div class="ve-fld-top"><span>Highlights</span><b data-rcv="highlights">${(g.highlights || 0).toFixed(2)}</b></div><input type="range" min="-0.6" max="0.6" step="0.02" value="${g.highlights || 0}" data-rcg="highlights" ${clip ? '' : 'disabled'}></div>
              <div class="ve-fld"><div class="ve-fld-top"><span>Shadows</span><b data-rcv="shadows">${(g.shadows || 0).toFixed(2)}</b></div><input type="range" min="-0.6" max="0.6" step="0.02" value="${g.shadows || 0}" data-rcg="shadows" ${clip ? '' : 'disabled'}></div>
              <div class="ve-fld"><div class="ve-fld-top"><span>Midtone Detail</span><b data-rcv="midtone">${(g.midtone || 0).toFixed(2)}</b></div><input type="range" min="-0.5" max="0.8" step="0.02" value="${g.midtone || 0}" data-rcg="midtone" ${clip ? '' : 'disabled'}></div>
              <div class="ve-fld"><div class="ve-fld-top"><span>Vignette</span><b data-rcv="vignette">${g.vignette.toFixed(2)}</b></div><input type="range" min="0" max="0.8" step="0.02" value="${g.vignette}" data-rcg="vignette" ${clip ? '' : 'disabled'}></div>
              <div class="ve-fld"><div class="ve-fld-top"><span>Film Grain</span><b data-rcv="grain">${(g.grain || 0).toFixed(2)}</b></div><input type="range" min="0" max="0.6" step="0.02" value="${g.grain || 0}" data-rcg="grain" ${clip ? '' : 'disabled'}></div>
            </div>
            <div class="ve-scope-box">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <b style="font-size:10.5px;color:var(--blue-ink,#a5b4fc);text-transform:uppercase">RGB Waveform Scope</b>
                <button type="button" class="ve-tbtn" style="height:22px;font-size:10.5px" data-rcg-reset ${clip ? '' : 'disabled'}>Reset All</button>
              </div>
              <canvas data-ve-scope width="240" height="130"></canvas>
            </div>
          </div>
        `;
        body.querySelectorAll('[data-btab]').forEach(b => b.onclick = () => { activeBottomTab = b.dataset.btab; renderPanel('timeline'); });

        // Draw & wire 4 interactive DaVinci Resolve HSV Canvas Color Wheels
        body.querySelectorAll('[data-rwheel]').forEach(cv => {
          const key = cv.dataset.rwheel;
          const wctx = cv.getContext('2d');
          const rad = cv.width / 2 - 4;
          const cx = cv.width / 2, cy = cv.height / 2;

          function drawWheel() {
            wctx.clearRect(0, 0, cv.width, cv.height);
            // Chromatic hue ring + subtle radial saturation gradient
            for (let a = 0; a < 360; a += 2) {
              const r0 = (a * Math.PI) / 180, r1 = ((a + 2.5) * Math.PI) / 180;
              wctx.beginPath();
              wctx.moveTo(cx, cy);
              wctx.arc(cx, cy, rad, r0, r1);
              wctx.closePath();
              const grd = wctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
              grd.addColorStop(0, '#1e293b');
              grd.addColorStop(0.75, `hsla(${a}, 70%, 50%, 0.42)`);
              grd.addColorStop(1, `hsl(${a}, 90%, 55%)`);
              wctx.fillStyle = grd;
              wctx.fill();
            }
            // Crosshair lines
            wctx.strokeStyle = 'rgba(255,255,255,0.18)';
            wctx.lineWidth = 1;
            wctx.beginPath();
            wctx.moveTo(cx - rad, cy); wctx.lineTo(cx + rad, cy);
            wctx.moveTo(cx, cy - rad); wctx.lineTo(cx, cy + rad);
            wctx.stroke();
            // Outer bezel
            wctx.beginPath();
            wctx.arc(cx, cy, rad, 0, Math.PI * 2);
            wctx.strokeStyle = 'rgba(165,180,252,0.5)';
            wctx.lineWidth = 1.5;
            wctx.stroke();
            // Draggable indicator dot
            const px = cx + (g[key + 'X'] || 0) * (rad - 6);
            const py = cy + (g[key + 'Y'] || 0) * (rad - 6);
            wctx.beginPath();
            wctx.arc(px, py, 5.5, 0, Math.PI * 2);
            wctx.fillStyle = '#fff';
            wctx.fill();
            wctx.strokeStyle = '#0b1120';
            wctx.lineWidth = 2;
            wctx.stroke();
          }
          drawWheel();

          if (!clip) return;
          let dragging = false;
          const setFromEvt = e => {
            const r = cv.getBoundingClientRect();
            let nx = ((e.clientX - r.left) / r.width) * 2 - 1;
            let ny = ((e.clientY - r.top) / r.height) * 2 - 1;
            const len = Math.hypot(nx, ny);
            if (len > 1) { nx /= len; ny /= len; }
            clip.grade[key + 'X'] = Number(nx.toFixed(3));
            clip.grade[key + 'Y'] = Number(ny.toFixed(3));
            drawWheel();
            renderPreviewFrame();
          };
          cv.addEventListener('pointerdown', e => { dragging = true; setFromEvt(e); cv.setPointerCapture?.(e.pointerId); });
          cv.addEventListener('pointermove', e => { if (dragging) setFromEvt(e); });
          cv.addEventListener('pointerup', () => { dragging = false; });
          cv.addEventListener('dblclick', () => {
            clip.grade[key + 'X'] = 0; clip.grade[key + 'Y'] = 0;
            drawWheel(); renderPreviewFrame();
          });
        });

        if (clip) {
          body.querySelector('[data-rcg-lut]').onchange = e => {
            const p = LUT_PRESETS[e.target.value];
            if (!p) return;
            clip.grade = { ...clip.grade, lut: e.target.value, exposure: p.exposure, contrast: p.contrast, saturation: p.saturation, temp: p.temp, tint: p.tint, vignette: p.vignette };
            renderPanel('timeline');
            renderPanel('color');
            renderPreviewFrame();
          };
          body.querySelectorAll('[data-rcg]').forEach(inp => {
            const k = inp.dataset.rcg;
            const lbl = body.querySelector(`[data-rcv="${k}"]`);
            inp.oninput = e => {
              const v = Number(e.target.value);
              clip.grade[k] = v;
              if (lbl) lbl.textContent = (k === 'temp' || k === 'tint') ? `${v}` : v.toFixed(2);
              renderPreviewFrame();
            };
          });
          body.querySelector('[data-rcg-reset]').onclick = () => {
            clip.grade = defaultGrade();
            renderPanel('timeline');
            renderPanel('color');
            renderPreviewFrame();
          };
        }
        updateRgbScope();
        return;
      }

      // --- BOTTOM TAB 3: DAVINCI FAIRLIGHT AUDIO PAGE ---
      if (activeBottomTab === 'audio') {
        const clip = getSelClip();
        const a = clip?.audio || defaultAudioSettings();
        const db = a.volume <= 0 ? '-∞ dB' : `${(20 * Math.log10(a.volume / 100)).toFixed(1)} dB`;
        body.innerHTML = btabHtml + `
          <div class="ve-audio-page">
            <div class="ve-aud-card">
              <div class="ve-aud-t">Pitch, Gain &amp; Dynamics</div>
              <div class="ve-row2">
                <div class="ve-fld"><div class="ve-fld-top"><span>Pitch Shift</span><b data-fav="pitch">${a.pitch || 0} st</b></div><input type="range" min="-12" max="12" step="0.5" value="${a.pitch || 0}" data-fa="pitch" ${clip ? '' : 'disabled'}></div>
                <div class="ve-fld"><div class="ve-fld-top"><span>Fine Pitch</span><b data-fav="finePitch">${a.finePitch || 0} ¢</b></div><input type="range" min="-50" max="50" step="1" value="${a.finePitch || 0}" data-fa="finePitch" ${clip ? '' : 'disabled'}></div>
              </div>
              <div class="ve-row2">
                <div class="ve-fld"><div class="ve-fld-top"><span>Volume</span><b data-fav="volume">${a.volume}% (${db})</b></div><input type="range" min="0" max="200" step="1" value="${a.volume}" data-fa="volume" ${clip ? '' : 'disabled'}></div>
                <div class="ve-fld"><div class="ve-fld-top"><span>Stereo Pan</span><b data-fav="pan">${a.pan === 0 ? 'C' : (a.pan < 0 ? `L${Math.abs(a.pan)}` : `R${a.pan}`)}</b></div><input type="range" min="-100" max="100" step="2" value="${a.pan}" data-fa="pan" ${clip ? '' : 'disabled'}></div>
              </div>
              <div class="ve-row2">
                <div class="ve-fld"><div class="ve-fld-top"><span>Fade In</span><b data-fav="fadeIn">${a.fadeIn}s</b></div><input type="range" min="0" max="5" step="0.1" value="${a.fadeIn}" data-fa="fadeIn" ${clip ? '' : 'disabled'}></div>
                <div class="ve-fld"><div class="ve-fld-top"><span>Fade Out</span><b data-fav="fadeOut">${a.fadeOut}s</b></div><input type="range" min="0" max="5" step="0.1" value="${a.fadeOut}" data-fa="fadeOut" ${clip ? '' : 'disabled'}></div>
              </div>
              <div class="ve-row2">
                <div class="ve-fld"><div class="ve-fld-top"><span>Compressor Ratio</span><b data-fav="compRatio">${a.compRatio || 3}:1</b></div><input type="range" min="1" max="12" step="0.5" value="${a.compRatio || 3}" data-fa="compRatio" ${clip ? '' : 'disabled'}></div>
                <div class="ve-fld"><div class="ve-fld-top"><span>Noise Gate</span><b data-fav="noiseGate">${a.noiseGate ?? -60} dB</b></div><input type="range" min="-80" max="0" step="1" value="${a.noiseGate ?? -60}" data-fa="noiseGate" ${clip ? '' : 'disabled'}></div>
              </div>
            </div>

            <div class="ve-aud-card">
              <div class="ve-aud-t">6-Band Parametric EQ &amp; Reverb</div>
              <div class="ve-eq-grid">
                ${[['eq60','60Hz'],['eq180','180Hz'],['eq500','500Hz'],['eq1k5','1.5k'],['eq4k','4k'],['eq12k','12k']].map(([k, lbl]) => `
                  <div class="ve-eq-col">
                    <b data-fav="${k}" style="color:#6ee7b7">${a[k] || 0}</b>
                    <input type="range" min="-12" max="12" step="1" value="${a[k] || 0}" data-fa="${k}" ${clip ? '' : 'disabled'}>
                    <span>${lbl}</span>
                  </div>
                `).join('')}
              </div>
              <div class="ve-row3">
                <div class="ve-fld"><div class="ve-fld-top"><span>Reverb Mix</span><b data-fav="reverb">${a.reverb || 0}%</b></div><input type="range" min="0" max="100" step="2" value="${a.reverb || 0}" data-fa="reverb" ${clip ? '' : 'disabled'}></div>
                <div class="ve-fld"><div class="ve-fld-top"><span>Room Size</span><b data-fav="reverbRoom">${a.reverbRoom ?? 40}%</b></div><input type="range" min="5" max="100" step="5" value="${a.reverbRoom ?? 40}" data-fa="reverbRoom" ${clip ? '' : 'disabled'}></div>
                <div class="ve-fld"><div class="ve-fld-top"><span>Decay</span><b data-fav="reverbDecay">${(a.reverbDecay ?? 1.4).toFixed(1)}s</b></div><input type="range" min="0.2" max="6" step="0.2" value="${a.reverbDecay ?? 1.4}" data-fa="reverbDecay" ${clip ? '' : 'disabled'}></div>
              </div>
              <div class="ve-row2">
                <div class="ve-fld"><div class="ve-fld-top"><span>High-Pass</span><b data-fav="hpFreq">${a.hpFreq ?? 20}Hz</b></div><input type="range" min="20" max="500" step="10" value="${a.hpFreq ?? 20}" data-fa="hpFreq" ${clip ? '' : 'disabled'}></div>
                <div class="ve-fld"><div class="ve-fld-top"><span>Low-Pass</span><b data-fav="lpFreq">${Math.round((a.lpFreq ?? 20000) / 1000)}kHz</b></div><input type="range" min="2000" max="20000" step="500" value="${a.lpFreq ?? 20000}" data-fa="lpFreq" ${clip ? '' : 'disabled'}></div>
              </div>
            </div>

            <div class="ve-aud-card">
              <div class="ve-aud-t">Audio Mixer &amp; Level Bars</div>
              <div class="ve-mixer-row">
                ${[...tl.audioTracks.slice(0, 2), { id: 'M', name: 'Master', volume: a.volume, muted: false }].map(tr => `
                  <div class="ve-strip">
                    <b style="font-size:11px;color:#6ee7b7">${tr.name}</b>
                    <div class="ve-strip-fader">
                      <input type="range" min="0" max="150" value="${tr.volume ?? 100}" data-mix="${tr.id}">
                      <div class="ve-vu-v"><i></i></div>
                      <div class="ve-vu-v"><i></i></div>
                    </div>
                    <span style="font-size:10px;color:var(--muted,#94a3b8)" data-mixv="${tr.id}">${tr.volume ?? 100}%</span>
                  </div>
                `).join('')}
              </div>
            </div>
          </div>
        `;
        body.querySelectorAll('[data-btab]').forEach(b => b.onclick = () => { activeBottomTab = b.dataset.btab; renderPanel('timeline'); });
        if (clip) {
          body.querySelectorAll('[data-fa]').forEach(inp => {
            const k = inp.dataset.fa;
            const lbl = body.querySelector(`[data-fav="${k}"]`);
            inp.oninput = e => {
              const v = Number(e.target.value);
              clip.audio[k] = v;
              if (lbl) {
                if (k === 'volume') lbl.textContent = `${v}% (${v <= 0 ? '-∞ dB' : `${(20 * Math.log10(v / 100)).toFixed(1)} dB`})`;
                else if (k === 'pitch') lbl.textContent = `${v} st`;
                else if (k === 'finePitch') lbl.textContent = `${v} ¢`;
                else if (k === 'pan') lbl.textContent = v === 0 ? 'C' : (v < 0 ? `L${Math.abs(v)}` : `R${v}`);
                else if (k === 'fadeIn' || k === 'fadeOut') lbl.textContent = `${v}s`;
                else if (k === 'compRatio') lbl.textContent = `${v}:1`;
                else if (k === 'noiseGate') lbl.textContent = `${v} dB`;
                else if (k === 'reverb' || k === 'reverbRoom') lbl.textContent = `${v}%`;
                else if (k === 'reverbDecay') lbl.textContent = `${v.toFixed(1)}s`;
                else if (k === 'hpFreq') lbl.textContent = `${v}Hz`;
                else if (k === 'lpFreq') lbl.textContent = `${Math.round(v / 1000)}kHz`;
                else lbl.textContent = `${v}`;
              }
              updateAudioMeters();
            };
          });
        }
        body.querySelectorAll('[data-mix]').forEach(inp => {
          const id = inp.dataset.mix;
          const lbl = body.querySelector(`[data-mixv="${id}"]`);
          inp.oninput = e => {
            const v = Number(e.target.value);
            if (lbl) lbl.textContent = `${v}%`;
            const tr = tl.audioTracks.find(x => x.id === id);
            if (tr) tr.volume = v;
            else if (clip) clip.audio.volume = v;
            updateAudioMeters();
          };
        });
        updateAudioMeters();
        return;
      }

      // --- BOTTOM TAB 1: EDIT TIMELINE (DUAL VIDEO + AUDIO) ---
      const tlDur = getTimelineDuration(tl);
      const totalDur = Math.max(20, tlDur + 8, getAutoClipsDuration(tl) + 6);
      const laneW = Math.round(totalDur * pxPerSec);
      const outX = Math.round(tlDur * pxPerSec);

      body.innerHTML = btabHtml + `
        <div class="ve-tl-bar">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
            <button type="button" class="ve-tbtn" data-add-v>+ Video Track</button>
            <button type="button" class="ve-tbtn" data-add-a>+ Audio Track</button>
            <span style="font-size:11px;color:#fbbf24;background:rgba(245,158,11,.14);border:1px solid rgba(245,158,11,.4);border-radius:6px;padding:2px 8px;font-weight:600" data-tl-len-lbl title="Drag the amber Out-Point bar on the timeline to change timeline length">Length: ${tlDur.toFixed(1)}s</span>
            <button type="button" class="ve-tbtn" data-tl-autofit title="Snap timeline length back to fit clips">Auto Fit</button>
          </div>
          <div style="display:flex;align-items:center;gap:8px;font-size:11px;color:var(--muted,#94a3b8)">
            <span>Zoom</span>
            <input type="range" min="20" max="140" step="4" value="${pxPerSec}" data-tl-zoom style="width:110px;accent-color:var(--blue,#6366f1)">
          </div>
        </div>
        <div class="ve-tl-wrap">
          <div class="ve-tl-headers">
            <div class="ve-tl-ruler-hdr">TIMECODE</div>
            ${tl.videoTracks.map(t => `<div class="ve-tl-trk-hdr v"><span>${t.name}</span><button type="button" class="ve-p-close" data-v-mute="${t.id}" title="Toggle Track Visibility">${t.muted ? '◌' : '👁'}</button></div>`).join('')}
            <div class="ve-tl-split-line">VIDEO ▲ · AUDIO ▼</div>
            ${tl.audioTracks.map(t => `<div class="ve-tl-trk-hdr a"><span>${t.name}</span><button type="button" class="ve-p-close" data-a-mute="${t.id}" title="Mute Audio Track">${t.muted ? '🔇' : '🔊'}</button></div>`).join('')}
          </div>
          <div class="ve-tl-lanes" data-lanes>
            <div class="ve-tl-ruler" style="width:${laneW}px" data-ruler></div>
            ${tl.videoTracks.map(t => `<div class="ve-tl-lane" data-lane="${t.id}" style="width:${laneW}px"></div>`).join('')}
            <div class="ve-tl-split-line" style="width:${laneW}px"></div>
            ${tl.audioTracks.map(t => `<div class="ve-tl-lane" data-lane="${t.id}" style="width:${laneW}px"></div>`).join('')}
            <div class="ve-tl-out-shade" data-out-shade style="left:${outX}px;width:${Math.max(0, laneW - outX)}px"></div>
            <div class="ve-tl-out-handle" data-out-handle style="left:${outX}px" title="Drag left or right to adjust Timeline Length (Out Point)">
              <span class="ve-tl-out-tag" data-out-tag>OUT ${tlDur.toFixed(1)}s</span>
            </div>
            <div class="ve-tl-playhead" style="left:${Math.round(playhead * pxPerSec)}px"></div>
          </div>
        </div>
      `;

      body.querySelectorAll('[data-btab]').forEach(b => b.onclick = () => { activeBottomTab = b.dataset.btab; renderPanel('timeline'); });

      body.querySelector('[data-tl-autofit]').onclick = () => {
        tl.customDuration = null;
        renderPanel('timeline');
        renderPanel('timelines');
      };

      // DaVinci Resolve–style Draggable Timeline Length / Out-Point Handle
      const outHandle = body.querySelector('[data-out-handle]');
      const outShade = body.querySelector('[data-out-shade]');
      const outTag = body.querySelector('[data-out-tag]');
      const lenLbl = body.querySelector('[data-tl-len-lbl]');
      if (outHandle) {
        outHandle.addEventListener('pointerdown', e => {
          e.preventDefault();
          e.stopPropagation();
          const x0 = e.clientX;
          const dur0 = getTimelineDuration(tl);
          outHandle.classList.add('dragging');
          const snapPts = tl.clips.map(c => c.start + c.duration);
          const onMove = ev => {
            ev.preventDefault();
            let nextDur = Math.max(1.0, Math.min(3600, dur0 + (ev.clientX - x0) / pxPerSec));
            if (snapEnabled) {
              for (const sp of snapPts) {
                if (Math.abs(nextDur - sp) < 0.22) { nextDur = sp; break; }
              }
            }
            nextDur = Math.round(nextDur * 10) / 10;
            tl.customDuration = nextDur;
            const nx = Math.round(nextDur * pxPerSec);
            outHandle.style.left = nx + 'px';
            if (outShade) {
              outShade.style.left = nx + 'px';
              outShade.style.width = Math.max(0, laneW - nx) + 'px';
            }
            if (outTag) outTag.textContent = `OUT ${nextDur.toFixed(1)}s`;
            if (lenLbl) lenLbl.textContent = `Length: ${nextDur.toFixed(1)}s`;
          };
          const onUp = () => {
            outHandle.classList.remove('dragging');
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            if (playhead > getTimelineDuration(tl)) playhead = getTimelineDuration(tl);
            renderPanel('timeline');
            renderPanel('timelines');
            renderPreviewFrame();
          };
          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
        });
      }

      body.querySelector('[data-add-v]').onclick = () => {
        const n = tl.videoTracks.length + 1;
        tl.videoTracks.push({ id: `V${n}`, name: `V${n}`, muted: false, locked: false });
        renderPanel('timeline');
      };
      body.querySelector('[data-add-a]').onclick = () => {
        const n = tl.audioTracks.length + 1;
        tl.audioTracks.push({ id: `A${n}`, name: `A${n}`, muted: false, solo: false, locked: false, volume: 100 });
        renderPanel('timeline');
      };
      body.querySelector('[data-tl-zoom]').onchange = e => {
        pxPerSec = Number(e.target.value) || 56;
        renderPanel('timeline');
      };
      body.querySelectorAll('[data-v-mute]').forEach(b => b.onclick = () => {
        const t = tl.videoTracks.find(x => x.id === b.dataset.vMute);
        if (t) { t.muted = !t.muted; renderPanel('timeline'); renderPreviewFrame(); }
      });
      body.querySelectorAll('[data-a-mute]').forEach(b => b.onclick = () => {
        const t = tl.audioTracks.find(x => x.id === b.dataset.aMute);
        if (t) { t.muted = !t.muted; renderPanel('timeline'); }
      });

      // Ruler ticks + click/drag scrub
      const ruler = body.querySelector('[data-ruler]');
      let ticksHtml = '';
      for (let s = 0; s <= totalDur; s += 2) {
        ticksHtml += `<span style="position:absolute;left:${Math.round(s * pxPerSec) + 3}px;top:5px;font-size:10px;color:#64748b;font-family:'IBM Plex Mono',monospace">${s}s</span>`;
      }
      ruler.innerHTML = ticksHtml;
      let scrubbing = false;
      const setPlayheadFromEvent = e => {
        const rect = ruler.getBoundingClientRect();
        playhead = Math.max(0, (e.clientX - rect.left) / pxPerSec);
        renderPreviewFrame();
      };
      ruler.addEventListener('pointerdown', e => { scrubbing = true; setPlayheadFromEvent(e); ruler.setPointerCapture?.(e.pointerId); });
      ruler.addEventListener('pointermove', e => { if (scrubbing) setPlayheadFromEvent(e); });
      ruler.addEventListener('pointerup', () => { scrubbing = false; });

      // Drop targets on lanes (from Media Pool)
      body.querySelectorAll('[data-lane]').forEach(laneEl => {
        const trackId = laneEl.dataset.lane;
        laneEl.addEventListener('dragover', e => {
          if (e.dataTransfer.types.includes('text/ve-media')) {
            e.preventDefault();
            laneEl.classList.add('drop-hi');
          }
        });
        laneEl.addEventListener('dragleave', () => laneEl.classList.remove('drop-hi'));
        laneEl.addEventListener('drop', e => {
          laneEl.classList.remove('drop-hi');
          const mediaId = e.dataTransfer.getData('text/ve-media');
          const asset = mediaAssets.find(m => m.id === mediaId);
          if (!asset) return;
          const rect = laneEl.getBoundingClientRect();
          const dropSec = Math.max(0, (e.clientX - rect.left) / pxPerSec);
          addClipToTimeline(asset, trackId, Number(dropSec.toFixed(2)));
        });
      });

      // Sync vertical scroll between track headers (V1..Vn / A1..An) and lanes
      const hdrsEl = body.querySelector('.ve-tl-headers');
      const lanesWrap = body.querySelector('[data-lanes]');
      if (hdrsEl && lanesWrap) {
        lanesWrap.addEventListener('scroll', () => { hdrsEl.scrollTop = lanesWrap.scrollTop; });
      }

      // Helper: find the linked partner clip (video <-> audio)
      const findLinkedPartner = clip => {
        if (!clip) return null;
        if (clip.linkedTo) return tl.clips.find(c => c.id === clip.linkedTo) || null;
        return tl.clips.find(c => c.linkedTo === clip.id) || null;
      };

      const toggleMuteClips = clipsToToggle => {
        if (!clipsToToggle.length) return;
        const anyUnmuted = clipsToToggle.some(c => c.kind === 'audio' ? !c.audio?.muted : !c.muted);
        for (const c of clipsToToggle) {
          if (c.kind === 'audio') {
            c.audio = c.audio || defaultAudioSettings();
            c.audio.muted = anyUnmuted;
            c.muted = anyUnmuted;
          } else {
            c.muted = anyUnmuted;
          }
        }
        renderPanel('timeline');
        renderPanel('audio');
        renderPanel('inspector');
        renderPreviewFrame();
        setStatus(`${anyUnmuted ? 'Muted' : 'Unmuted'} ${clipsToToggle.length} clip(s).`);
      };

      const openClipContextMenu = (clip, clientX, clientY) => {
        closeMenus();
        const partner = findLinkedPartner(clip);
        const isAudio = clip.kind === 'audio';
        const isMuted = isAudio ? !!(clip.audio?.muted || clip.muted) : !!clip.muted;
        const multiCount = selectedClipIds.size > 1 && selectedClipIds.has(clip.id) ? selectedClipIds.size : 0;

        const menu = document.createElement('div');
        menu.className = 've-dropdown';
        menu.style.left = Math.min(window.innerWidth - 250, clientX) + 'px';
        menu.style.top = Math.min(window.innerHeight - 280, clientY) + 'px';
        menu.innerHTML = `
          <button type="button" class="ve-dd-item" data-cm="mute"><span>${isMuted ? '🔊 Unmute' : '🔇 Mute'} ${isAudio ? 'Audio' : 'Clip'}</span><small>M</small></button>
          <button type="button" class="ve-dd-item" data-cm="split"><span>✂ Split at Playhead</span></button>
          <button type="button" class="ve-dd-item" data-cm="dup"><span>⧉ Duplicate ${isAudio ? 'Audio' : 'Clip'}</span></button>
          ${partner ? `<button type="button" class="ve-dd-item" data-cm="unlink"><span>⛓‍💥 Unlink ${isAudio ? 'from Video' : 'Audio'}</span></button>` : ''}
          <div class="ve-dd-div"></div>
          <button type="button" class="ve-dd-item" data-cm="del-only" style="color:#fca5a5"><span>🗑 Delete ${isAudio ? 'Audio Only' : 'Video Clip Only'}</span><small>Del</small></button>
          ${partner ? `<button type="button" class="ve-dd-item" data-cm="del-both" style="color:#f87171"><span>🗑 Delete ${isAudio ? 'Audio + Linked Video' : 'Clip + Linked Audio'}</span></button>` : ''}
          ${multiCount ? `<div class="ve-dd-div"></div><button type="button" class="ve-dd-item" data-cm="del-multi" style="color:#f87171"><span>🗑 Delete All ${multiCount} Selected</span><small>Del</small></button>` : ''}
        `;
        document.body.appendChild(menu);
        activeMenuEl = menu;

        menu.querySelector('[data-cm="mute"]').onclick = () => {
          closeMenus();
          const list = multiCount ? tl.clips.filter(c => selectedClipIds.has(c.id)) : [clip];
          toggleMuteClips(list);
        };
        menu.querySelector('[data-cm="split"]').onclick = () => {
          closeMenus();
          splitSpecificClip(clip, playhead);
        };
        menu.querySelector('[data-cm="dup"]').onclick = () => {
          closeMenus();
          const copy = structuredClone(clip);
          copy.id = uid('cl');
          copy.linkedTo = null;
          copy.start = Number((clip.start + clip.duration + 0.1).toFixed(2));
          tl.clips.push(copy);
          selectedClipId = copy.id;
          selectedClipIds = new Set([copy.id]);
          renderAllPanels();
          renderPreviewFrame();
        };
        const unlinkBtn = menu.querySelector('[data-cm="unlink"]');
        if (unlinkBtn) unlinkBtn.onclick = () => {
          closeMenus();
          if (clip.linkedTo) clip.linkedTo = null;
          if (partner && partner.linkedTo === clip.id) partner.linkedTo = null;
          setStatus(`Unlinked "${clip.name}".`);
        };
        menu.querySelector('[data-cm="del-only"]').onclick = () => {
          closeMenus();
          pushTimelineUndo(tl);
          if (partner && partner.linkedTo === clip.id) partner.linkedTo = null;
          tl.clips = tl.clips.filter(c => c.id !== clip.id);
          selectedClipIds.delete(clip.id);
          if (selectedClipId === clip.id) selectedClipId = [...selectedClipIds][0] || null;
          renderAllPanels();
          renderPreviewFrame();
          setStatus(`Deleted "${clip.name}" (press Ctrl+Z to undo).`);
        };
        const delBothBtn = menu.querySelector('[data-cm="del-both"]');
        if (delBothBtn) delBothBtn.onclick = () => {
          closeMenus();
          pushTimelineUndo(tl);
          const ids = new Set([clip.id, partner.id]);
          tl.clips = tl.clips.filter(c => !ids.has(c.id));
          ids.forEach(id => selectedClipIds.delete(id));
          if (ids.has(selectedClipId)) selectedClipId = [...selectedClipIds][0] || null;
          renderAllPanels();
          renderPreviewFrame();
          setStatus(`Deleted "${clip.name}" and linked clip (press Ctrl+Z to undo).`);
        };
        const delMultiBtn = menu.querySelector('[data-cm="del-multi"]');
        if (delMultiBtn) delMultiBtn.onclick = () => {
          closeMenus();
          deleteSelectedClip();
        };
      };

      // Marquee drag on empty lane area to multi-select clips (and click empty lane to clear)
      if (lanesWrap) {
        lanesWrap.addEventListener('pointerdown', e => {
          if (e.button !== 0 || e.target.closest('.ve-tl-clip, .ve-tl-ruler, .ve-tl-out-handle')) return;
          const rect = lanesWrap.getBoundingClientRect();
          const sx = e.clientX - rect.left + lanesWrap.scrollLeft;
          const sy = e.clientY - rect.top + lanesWrap.scrollTop;
          const box = document.createElement('div');
          box.className = 've-tl-marquee';
          box.style.left = sx + 'px';
          box.style.top = sy + 'px';
          box.style.width = '0px';
          box.style.height = '0px';
          let dragged = false;

          const onMove = ev => {
            const cx = ev.clientX - rect.left + lanesWrap.scrollLeft;
            const cy = ev.clientY - rect.top + lanesWrap.scrollTop;
            if (!dragged && Math.hypot(cx - sx, cy - sy) > 4) {
              dragged = true;
              lanesWrap.appendChild(box);
            }
            if (!dragged) return;
            const x1 = Math.min(sx, cx), y1 = Math.min(sy, cy);
            const w = Math.abs(cx - sx), h = Math.abs(cy - sy);
            box.style.left = x1 + 'px';
            box.style.top = y1 + 'px';
            box.style.width = w + 'px';
            box.style.height = h + 'px';
          };
          const onUp = ev => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            if (dragged) {
              const bRect = box.getBoundingClientRect();
              box.remove();
              if (!ev.ctrlKey && !ev.metaKey && !ev.shiftKey) selectedClipIds.clear();
              body.querySelectorAll('.ve-tl-clip').forEach(ce => {
                const cr = ce.getBoundingClientRect();
                const hit = !(cr.right < bRect.left || cr.left > bRect.right || cr.bottom < bRect.top || cr.top > bRect.bottom);
                if (hit && ce.dataset.clipId) selectedClipIds.add(ce.dataset.clipId);
              });
              selectedClipId = [...selectedClipIds][selectedClipIds.size - 1] || null;
            } else if (!ev.ctrlKey && !ev.metaKey && !ev.shiftKey) {
              selectedClipIds.clear();
              selectedClipId = null;
            }
            body.querySelectorAll('.ve-tl-clip').forEach(ce => ce.classList.toggle('sel', selectedClipIds.has(ce.dataset.clipId)));
            renderPanel('inspector');
            renderPanel('color');
            renderPanel('audio');
            renderPanel('editTools');
          };
          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
        });
      }

      // Render clips on their tracks (supports vertical cross-layer dragging, multi-select, mute visual, and right-click menu)
      for (const clip of tl.clips) {
        const lane = body.querySelector(`[data-lane="${clip.trackId}"]`);
        if (!lane) continue;
        const isMuted = clip.kind === 'audio' ? !!(clip.audio?.muted || clip.muted) : !!clip.muted;
        const isSel = selectedClipIds.has(clip.id) || clip.id === selectedClipId;
        if (isSel) selectedClipIds.add(clip.id);

        const el = document.createElement('div');
        el.className = `ve-tl-clip ${clip.kind === 'audio' ? 'a' : 'v'}${isSel ? ' sel' : ''}${isMuted ? ' muted' : ''}`;
        el.dataset.clipId = clip.id;
        el.style.left = `${Math.round(clip.start * pxPerSec)}px`;
        el.style.width = `${Math.max(24, Math.round(clip.duration * pxPerSec))}px`;
        el.title = 'Drag left/right to move in time · Drag up/down across V/A tracks · Ctrl+Click for multi-select · Right-click for options · M to mute · Del to delete';
        el.innerHTML = `<span style="overflow:hidden;text-overflow:ellipsis">${isMuted ? '🔇 ' : ''}${clip.name.replace(/</g, '&lt;')}</span><span style="opacity:.75;font-size:9.5px">${clip.duration.toFixed(1)}s</span>`;

        el.oncontextmenu = e => {
          e.preventDefault();
          e.stopPropagation();
          if (!selectedClipIds.has(clip.id)) {
            selectedClipIds = new Set([clip.id]);
            selectedClipId = clip.id;
            body.querySelectorAll('.ve-tl-clip').forEach(x => x.classList.toggle('sel', selectedClipIds.has(x.dataset.clipId)));
          }
          openClipContextMenu(clip, e.clientX, e.clientY);
        };

        // Click select (or Ctrl/Shift multi-select) + Horizontal & Cross-Layer Vertical Drag
        el.addEventListener('pointerdown', e => {
          if (e.button !== 0) return;
          e.stopPropagation();
          if (activeTool === 'blade') {
            selectedClipId = clip.id;
            selectedClipIds = new Set([clip.id]);
            const rect = lane.getBoundingClientRect();
            const splitT = (e.clientX - rect.left) / pxPerSec;
            splitSpecificClip(clip, splitT);
            return;
          }
          if (e.ctrlKey || e.metaKey || e.shiftKey) {
            if (selectedClipIds.has(clip.id) && selectedClipIds.size > 1) {
              selectedClipIds.delete(clip.id);
              selectedClipId = [...selectedClipIds][selectedClipIds.size - 1] || null;
            } else {
              selectedClipIds.add(clip.id);
              selectedClipId = clip.id;
            }
          } else {
            if (!selectedClipIds.has(clip.id)) {
              selectedClipIds = new Set([clip.id]);
            }
            selectedClipId = clip.id;
          }
          body.querySelectorAll('.ve-tl-clip').forEach(x => x.classList.toggle('sel', selectedClipIds.has(x.dataset.clipId)));
          renderPanel('inspector');
          renderPanel('color');
          renderPanel('audio');
          renderPanel('editTools');

          const x0 = e.clientX;
          const movingClips = tl.clips.filter(c => selectedClipIds.has(c.id));
          const initStarts = new Map(movingClips.map(c => [c.id, c.start]));
          const clipEls = new Map();
          body.querySelectorAll('.ve-tl-clip').forEach(node => {
            if (node.dataset.clipId) clipEls.set(node.dataset.clipId, node);
          });
          const sameKindLanes = [...body.querySelectorAll('.ve-tl-lane')].filter(ln => {
            const tid = ln.dataset.lane || '';
            return clip.kind === 'audio' ? tid.startsWith('A') : tid.startsWith('V');
          });

          const onMove = ev => {
            const dxSec = (ev.clientX - x0) / pxPerSec;
            const minBase = Math.min(...movingClips.map(c => initStarts.get(c.id) || 0));
            let clampedDx = Math.max(-minBase, dxSec);
            // Snap primary clip to playhead
            if (snapEnabled) {
              const primaryNext = (initStarts.get(clip.id) || 0) + clampedDx;
              if (Math.abs(primaryNext - playhead) < 0.25) {
                clampedDx = playhead - (initStarts.get(clip.id) || 0);
              }
            }
            for (const mc of movingClips) {
              mc.start = Number(Math.max(0, (initStarts.get(mc.id) || 0) + clampedDx).toFixed(2));
              const node = clipEls.get(mc.id);
              if (node) node.style.left = `${Math.round(mc.start * pxPerSec)}px`;
            }

            // Cross-layer vertical dragging (V1 <-> V2 <-> V3... / A1 <-> A2 <-> A3...)
            for (const ln of sameKindLanes) {
              const lr = ln.getBoundingClientRect();
              if (ev.clientY >= lr.top && ev.clientY <= lr.bottom) {
                const targetTrack = ln.dataset.lane;
                if (targetTrack && clip.trackId !== targetTrack) {
                  clip.trackId = targetTrack;
                  ln.appendChild(el);
                }
                break;
              }
            }
            renderPreviewFrame();
          };
          const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
          };
          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
        });
        lane.appendChild(el);
      }
    }
  }

  function splitSpecificClip(clip, atTime) {
    const tl = getTL();
    if (!tl || atTime <= clip.start + 0.15 || atTime >= clip.start + clip.duration - 0.15) return;
    const leftDur = Number((atTime - clip.start).toFixed(2));
    const rightDur = Number((clip.duration - leftDur).toFixed(2));
    clip.duration = leftDur;
    const right = structuredClone(clip);
    right.id = uid('cl');
    right.linkedTo = null;
    right.start = Number(atTime.toFixed(2));
    right.duration = rightDur;
    right.trimIn = Number(((clip.trimIn || 0) + leftDur).toFixed(2));
    tl.clips.push(right);
    selectedClipId = right.id;
    selectedClipIds = new Set([right.id]);
    renderPanel('timeline');
    renderPreviewFrame();
  }

  function splitClipAtPlayhead() {
    const clip = getSelClip();
    if (!clip) { setStatus('Select a clip on the Timeline to split at playhead.'); return; }
    splitSpecificClip(clip, playhead);
  }

  const veUndoStack = [];
  function pushTimelineUndo(tl) {
    if (!tl) return;
    veUndoStack.push({
      tlId: tl.id,
      clips: structuredClone(tl.clips || []),
      selectedClipId,
      selectedClipIds: [...selectedClipIds],
    });
    if (veUndoStack.length > 50) veUndoStack.shift();
  }
  function undoTimelineAction() {
    const snap = veUndoStack.pop();
    if (!snap) return false;
    const tl = timelines.find(t => t.id === snap.tlId) || getTL();
    if (!tl) return false;
    tl.clips = structuredClone(snap.clips);
    selectedClipId = snap.selectedClipId;
    selectedClipIds = new Set(snap.selectedClipIds || []);
    renderAllPanels();
    renderPreviewFrame();
    setStatus('Undone timeline change.');
    return true;
  }

  function deleteSelectedClip() {
    const tl = getTL();
    if (!tl) return;
    const ids = new Set(selectedClipIds);
    if (selectedClipId) ids.add(selectedClipId);
    if (!ids.size) return;
    pushTimelineUndo(tl);
    // Clear linkedTo pointers on surviving partner clips
    for (const c of tl.clips) {
      if (c.linkedTo && ids.has(c.linkedTo)) c.linkedTo = null;
    }
    tl.clips = tl.clips.filter(c => !ids.has(c.id));
    selectedClipIds.clear();
    selectedClipId = null;
    renderAllPanels();
    renderPreviewFrame();
    setStatus(`Deleted ${ids.size} clip(s) from timeline (press Ctrl+Z to undo).`);
  }

  // ---------- Top Menubar Dropdowns (File, Views, Workspace)
  function openMenubarDropdown(kind, anchorBtn) {
    const wasOpen = anchorBtn.classList.contains('open');
    closeMenus();
    if (wasOpen) return;
    anchorBtn.classList.add('open');

    const r = anchorBtn.getBoundingClientRect();
    const menu = document.createElement('div');
    menu.className = 've-dropdown';
    menu.style.left = r.left + 'px';
    menu.style.top = (r.bottom + 4) + 'px';

    if (kind === 'file') {
      menu.innerHTML = `
        <button type="button" class="ve-dd-item" data-f="new"><span>New Project</span></button>
        <div class="ve-dd-div"></div>
        <button type="button" class="ve-dd-item" data-f="save-proj"><span>Save Project…</span><small>.raveproj</small></button>
        <button type="button" class="ve-dd-item" data-f="load-proj"><span>Load Project…</span><small>.raveproj</small></button>
        <div class="ve-dd-div"></div>
        <button type="button" class="ve-dd-item" data-f="save-tl"><span>Save Active Timeline…</span><small>.ravetl</small></button>
        <button type="button" class="ve-dd-item" data-f="load-tl"><span>Load Timeline…</span><small>.ravetl</small></button>
        <div class="ve-dd-div"></div>
        <button type="button" class="ve-dd-item" data-f="import"><span>Import Media…</span><small>Video / Audio</small></button>
        <div class="ve-dd-div"></div>
        <button type="button" class="ve-dd-item" data-f="del-sys-vids" style="color:#fca5a5"><span>🗑 Delete Saved Videos from System…</span><small>Permanent</small></button>
      `;
      menu.querySelector('[data-f="new"]').onclick = () => {
        closeMenus();
        projectName = 'Untitled Project';
        timelines = [defaultTimeline('Timeline 1')];
        activeTimelineId = timelines[0].id;
        selectedClipId = null;
        playhead = 0;
        renderAllPanels();
        renderPreviewFrame();
      };
      menu.querySelector('[data-f="save-proj"]').onclick = () => { closeMenus(); saveProjectFile(); };
      menu.querySelector('[data-f="load-proj"]').onclick = () => { closeMenus(); projOpenInput.click(); };
      menu.querySelector('[data-f="save-tl"]').onclick = () => { closeMenus(); saveActiveTimelineFile(); };
      menu.querySelector('[data-f="load-tl"]').onclick = () => { closeMenus(); projOpenInput.click(); };
      menu.querySelector('[data-f="import"]').onclick = () => { closeMenus(); fileImportInput.click(); };
      menu.querySelector('[data-f="del-sys-vids"]').onclick = () => { closeMenus(); openDeleteSystemVideosModal(); };
    } else if (kind === 'views') {
      menu.innerHTML = PANEL_DEFS.map(p => `
        <button type="button" class="ve-dd-item" data-vp="${p.id}">
          <span>${layout.visible[p.id] ? '✓ ' : '&nbsp;&nbsp; '}${p.title}</span>
          <small>${p.zone}</small>
        </button>
      `).join('');
      menu.querySelectorAll('[data-vp]').forEach(b => b.onclick = () => {
        const id = b.dataset.vp;
        layout.visible[id] = !layout.visible[id];
        mountWorkspace();
        openMenubarDropdown('views', anchorBtn);
      });
    } else if (kind === 'workspace') {
      menu.innerHTML = `
        <button type="button" class="ve-dd-item" data-ws="save"><span>Save Current Workspace…</span><small>System</small></button>
        <button type="button" class="ve-dd-item" data-ws="load"><span>Load Saved Workspace…</span><small>System</small></button>
        <div class="ve-dd-div"></div>
        <button type="button" class="ve-dd-item" data-ws="preset-edit"><span>Edit Preset</span></button>
        <button type="button" class="ve-dd-item" data-ws="preset-color"><span>Color Grading Preset</span></button>
        <button type="button" class="ve-dd-item" data-ws="preset-audio"><span>Audio Mixing Preset</span></button>
        <div class="ve-dd-div"></div>
        <button type="button" class="ve-dd-item" data-ws="reset"><span>Reset Default Workspace</span></button>
      `;
      menu.querySelector('[data-ws="save"]').onclick = async () => {
        closeMenus();
        const name = window.prompt('Save Workspace Layout name (saved on system):', 'My Custom Workspace');
        if (!name || !name.trim()) return;
        await saveWorkspaceLayout(name.trim(), structuredClone(layout));
        setStatus(`Saved workspace "${name.trim()}" to system.`);
      };
      menu.querySelector('[data-ws="load"]').onclick = async () => {
        closeMenus();
        const saved = await listWorkspaceLayouts();
        if (!saved.length) { setStatus('No saved workspaces yet. Use Workspace → Save Current Workspace.'); return; }
        openWorkspacePickerModal(saved);
      };
      menu.querySelector('[data-ws="preset-edit"]').onclick = () => {
        closeMenus();
        layout.visible = { media: true, timelines: true, effects: true, editTools: true, color: false, audio: false, inspector: true, timeline: true };
        mountWorkspace();
      };
      menu.querySelector('[data-ws="preset-color"]').onclick = () => {
        closeMenus();
        layout.visible = { media: true, timelines: false, effects: false, editTools: false, color: true, audio: false, inspector: true, timeline: true };
        mountWorkspace();
      };
      menu.querySelector('[data-ws="preset-audio"]').onclick = () => {
        closeMenus();
        layout.visible = { media: true, timelines: false, effects: true, editTools: false, color: false, audio: true, inspector: false, timeline: true };
        mountWorkspace();
      };
      menu.querySelector('[data-ws="reset"]').onclick = () => {
        closeMenus();
        layout = {
          visible: Object.fromEntries(PANEL_DEFS.map(p => [p.id, true])),
          order: { left: ['media', 'timelines', 'effects'], right: ['editTools', 'color', 'audio', 'inspector'], bottom: ['timeline'] },
        };
        mountWorkspace();
      };
    }

    document.body.appendChild(menu);
    activeMenuEl = menu;
  }

  function openWorkspacePickerModal(saved) {
    const backdrop = document.createElement('div');
    backdrop.className = 'rs-backdrop';
    backdrop.innerHTML = `
      <div class="rs-modal compact" role="dialog" aria-modal="true" aria-label="Load Workspace">
        <div class="rs-m-hdr">
          <div class="rs-m-title"><span class="rs-dot"></span><span>System Workspaces</span></div>
          <button type="button" class="rs-icon-btn" data-close>×</button>
        </div>
        <div class="rs-m-body" style="padding:14px;gap:8px" data-ws-list></div>
      </div>
    `;
    document.body.appendChild(backdrop);
    const close = () => backdrop.remove();
    backdrop.querySelector('[data-close]').onclick = close;
    const list = backdrop.querySelector('[data-ws-list]');
    for (const item of saved) {
      const row = document.createElement('div');
      row.className = 've-clip-card';
      row.innerHTML = `
        <div class="ve-clip-meta"><div class="ve-clip-name">${item.name.replace(/</g, '&lt;')}</div></div>
        <button type="button" class="ve-tbtn primary" data-load>Load</button>
        <button type="button" class="ve-p-close" data-del title="Delete">×</button>
      `;
      row.querySelector('[data-load]').onclick = () => {
        layout = structuredClone(item.layout);
        mountWorkspace();
        setStatus(`Loaded workspace "${item.name}".`);
        close();
      };
      row.querySelector('[data-del]').onclick = async () => {
        await deleteWorkspaceLayout(item.name);
        row.remove();
      };
      list.appendChild(row);
    }
  }

  async function openDeleteSystemVideosModal() {
    const [loadingVids, contentVids, sysClips] = await Promise.all([
      listMediaItems('loading_videos').catch(() => []),
      listMediaItems('content_videos').catch(() => []),
      listMediaItems('system_clips').catch(() => []),
    ]);
    const allItems = [
      ...loadingVids.map(v => ({ ...v, _cat: 'Loading Screen' })),
      ...contentVids.map(v => ({ ...v, _cat: 'Content Video' })),
      ...sysClips.map(v => ({ ...v, _cat: '3D System Clip' })),
    ];

    const backdrop = document.createElement('div');
    backdrop.className = 'rs-backdrop';
    backdrop.innerHTML = `
      <div class="rs-modal compact" role="dialog" aria-modal="true" aria-label="Delete Saved Videos from System" style="width:min(540px,94vw)">
        <div class="rs-m-hdr">
          <div class="rs-m-title"><span class="rs-dot" style="background:#ef4444"></span><span>Delete Saved Videos from System</span></div>
          <button type="button" class="rs-icon-btn" data-close>×</button>
        </div>
        <div class="rs-m-body" style="padding:14px;gap:10px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
            <span style="font-size:11.5px;color:var(--muted,#94a3b8)">Select the saved videos you want to permanently delete from the system:</span>
            <div style="display:flex;gap:6px">
              <button type="button" class="rs-btn" data-sel-all style="padding:3px 9px;font-size:11px">Select All</button>
              <button type="button" class="rs-btn" data-sel-none style="padding:3px 9px;font-size:11px">Clear</button>
            </div>
          </div>
          <div data-dv-list style="display:flex;flex-direction:column;gap:6px;max-height:300px;overflow-y:auto;padding-right:2px"></div>
          <div style="display:flex;justify-content:flex-end;gap:8px;padding-top:6px;border-top:1px solid var(--line,#243049)">
            <button type="button" class="rs-btn" data-cancel>Cancel</button>
            <button type="button" class="rs-btn primary" data-del-go disabled style="background:linear-gradient(135deg,#dc2626,#b91c1c);border-color:#f87171">Delete Selected Forever</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    const listEl = backdrop.querySelector('[data-dv-list]');
    const delBtn = backdrop.querySelector('[data-del-go]');
    const selectedIds = new Set();

    const syncBtn = () => {
      delBtn.disabled = selectedIds.size === 0;
      delBtn.textContent = selectedIds.size ? `Delete ${selectedIds.size} Video(s) Forever` : 'Delete Selected Forever';
    };

    const renderList = () => {
      listEl.innerHTML = '';
      if (!allItems.length) {
        listEl.innerHTML = `<div style="font-size:12px;color:var(--muted,#94a3b8);padding:12px 4px">No saved videos found in the system.</div>`;
        syncBtn();
        return;
      }
      for (const it of allItems) {
        const mb = ((it.size || it.blob?.size || 0) / (1024 * 1024)).toFixed(2);
        const row = document.createElement('label');
        row.className = 've-clip-card';
        row.style.cursor = 'pointer';
        row.style.margin = '0';
        row.innerHTML = `
          <input type="checkbox" data-dv-chk="${it.id}" ${selectedIds.has(it.id) ? 'checked' : ''} style="accent-color:#ef4444;flex-shrink:0">
          <div class="ve-clip-meta">
            <div class="ve-clip-name">${String(it.name || 'Untitled').replace(/</g, '&lt;')}</div>
            <div class="ve-clip-sub">${it._cat} · ${it.width || 1920}×${it.height || 1080} · ${it.fps || 30}fps · ${mb} MB</div>
          </div>
        `;
        row.querySelector('input').onchange = e => {
          if (e.target.checked) selectedIds.add(it.id);
          else selectedIds.delete(it.id);
          syncBtn();
        };
        listEl.appendChild(row);
      }
      syncBtn();
    };

    const close = () => backdrop.remove();
    backdrop.querySelector('[data-close]').onclick = close;
    backdrop.querySelector('[data-cancel]').onclick = close;
    backdrop.querySelector('[data-sel-all]').onclick = () => { allItems.forEach(it => selectedIds.add(it.id)); renderList(); };
    backdrop.querySelector('[data-sel-none]').onclick = () => { selectedIds.clear(); renderList(); };

    delBtn.onclick = () => {
      if (!selectedIds.size) return;
      const toDel = allItems.filter(it => selectedIds.has(it.id));
      const confirmBack = document.createElement('div');
      confirmBack.className = 'rs-backdrop';
      confirmBack.style.zIndex = '13300';
      confirmBack.innerHTML = `
        <div class="rs-modal compact" role="dialog" aria-modal="true" aria-label="Confirm Permanent Deletion">
          <div class="rs-m-hdr">
            <div class="rs-m-title"><span class="rs-dot" style="background:#ef4444"></span><span>Delete Forever?</span></div>
            <button type="button" class="rs-icon-btn" data-cf="no">×</button>
          </div>
          <div class="rs-m-body" style="padding:14px;gap:12px">
            <div style="font-size:12.5px;line-height:1.5;color:var(--ink,#e2e8f0)">
              Are you sure you want to <b>permanently delete ${toDel.length} selected video(s)</b> from the system?
              <br><span style="color:#fca5a5">This action cannot be undone — they will be deleted forever.</span>
            </div>
            <div style="display:flex;justify-content:flex-end;gap:8px">
              <button type="button" class="rs-btn" data-cf="no">Cancel</button>
              <button type="button" class="rs-btn primary" data-cf="yes" style="background:linear-gradient(135deg,#dc2626,#b91c1c);border-color:#f87171">Yes, Delete Forever</button>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(confirmBack);
      confirmBack.querySelectorAll('[data-cf="no"]').forEach(b => { b.onclick = () => confirmBack.remove(); });
      confirmBack.querySelector('[data-cf="yes"]').onclick = async () => {
        for (const it of toDel) {
          await deleteMediaItem(it.id, it.bucket);
        }
        confirmBack.remove();
        close();
        await syncSystemClips();
        setStatus(`Permanently deleted ${toDel.length} video(s) from the system.`);
      };
    };

    renderList();
  }

  // ---------- Footer Top-Left Render & Save Popover (3 Options)
  root.querySelector('[data-ve-render-btn]').onclick = e => {
    e.stopPropagation();
    if (activeMenuEl && activeMenuEl.dataset.kind === 'render-export') { closeMenus(); return; }
    closeMenus();
    const r = e.currentTarget.getBoundingClientRect();
    const menu = document.createElement('div');
    menu.className = 've-dropdown';
    menu.dataset.kind = 'render-export';
    menu.style.left = r.left + 'px';
    menu.style.bottom = (window.innerHeight - r.top + 6) + 'px';
    menu.innerHTML = `
      <button type="button" class="ve-dd-item" data-re="loading"><span>🎬 Save as Loading Screen</span><small>HTML Loader</small></button>
      <button type="button" class="ve-dd-item" data-re="content"><span>▶ Save as Content</span><small>HTML Button</small></button>
      <div class="ve-dd-div"></div>
      <button type="button" class="ve-dd-item" data-re="pc"><span>💾 Save to My PC…</span><small>Explorer</small></button>
    `;
    document.body.appendChild(menu);
    activeMenuEl = menu;
    menu.querySelector('[data-re="loading"]').onclick = () => { closeMenus(); renderAndExportTimeline('loading'); };
    menu.querySelector('[data-re="content"]').onclick = () => { closeMenus(); renderAndExportTimeline('content'); };
    menu.querySelector('[data-re="pc"]').onclick = () => { closeMenus(); renderAndExportTimeline('pc'); };
  };

  // Wire menubar, import, transport
  root.querySelectorAll('[data-menu]').forEach(btn => {
    btn.onclick = e => { e.stopPropagation(); openMenubarDropdown(btn.dataset.menu, btn); };
  });
  root.querySelector('[data-quick-import]').onclick = () => fileImportInput.click();
  fileImportInput.onchange = e => { if (e.target.files?.length) importFiles(e.target.files); fileImportInput.value = ''; };

  root.querySelector('[data-tr="play"]').onclick = togglePlay;
  root.querySelector('[data-tr="start"]').onclick = () => { playhead = 0; renderPreviewFrame(); };
  root.querySelector('[data-tr="end"]').onclick = () => { playhead = getTimelineDuration(); renderPreviewFrame(); };
  root.querySelector('[data-tr="stepb"]').onclick = () => { playhead = Math.max(0, playhead - 1 / (getTL().fps || 30)); renderPreviewFrame(); };
  root.querySelector('[data-tr="stepf"]').onclick = () => { playhead += 1 / (getTL().fps || 30); renderPreviewFrame(); };
  root.querySelector('[data-tr="loop"]').onclick = e => { loopPlay = !loopPlay; e.currentTarget.classList.toggle('active', loopPlay); };

  window.addEventListener('rta-media-changed', e => {
    if (!e.detail?.bucket || e.detail.bucket === 'system_clips') syncSystemClips();
  });
  window.addEventListener('videoedit-tab', e => {
    if (e.detail) {
      syncSystemClips();
      renderPreviewFrame();
    } else if (playing) {
      togglePlay();
    }
  });

  window.addEventListener('keydown', e => {
    if (root.hidden || root.offsetParent === null) return;
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;

    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
      if (undoTimelineAction()) {
        e.preventDefault();
        e.stopPropagation();
      }
      return;
    }

    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      if (selectedClipIds.size > 0 || selectedClipId) {
        deleteSelectedClip();
      }
    } else if (e.key === 'm' || e.key === 'M') {
      const tl = getTL();
      if (!tl) return;
      const ids = new Set(selectedClipIds);
      if (selectedClipId) ids.add(selectedClipId);
      const targets = tl.clips.filter(c => ids.has(c.id));
      if (!targets.length) return;
      e.preventDefault();
      const anyUnmuted = targets.some(c => c.kind === 'audio' ? !(c.audio?.muted || c.muted) : !c.muted);
      for (const c of targets) {
        if (c.kind === 'audio') {
          c.audio = c.audio || defaultAudioSettings();
          c.audio.muted = anyUnmuted;
          c.muted = anyUnmuted;
        } else {
          c.muted = anyUnmuted;
        }
      }
      renderPanel('timeline');
      renderPanel('audio');
      renderPanel('inspector');
      renderPreviewFrame();
      setStatus(`${anyUnmuted ? 'Muted' : 'Unmuted'} ${targets.length} selected clip(s).`);
    } else if (e.key === ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      togglePlay();
    }
  });

  // ---------- Programmatic Headless Video Editor API (driven by Agent Skills & Workflows)
  function findMediaAsset(idOrName) {
    if (!idOrName) return mediaAssets[0] || null;
    const s = String(idOrName).trim().toLowerCase();
    return mediaAssets.find(m => m.id === idOrName)
      || mediaAssets.find(m => (m.name || '').toLowerCase() === s)
      || mediaAssets.find(m => (m.name || '').toLowerCase().includes(s))
      || null;
  }

  function findClipInTL(idOrNameOrIdx = null, tl = getTL()) {
    if (!tl || !tl.clips.length) return null;
    if (idOrNameOrIdx == null) {
      return getSelClip() || tl.clips.find(c => c.kind === 'video') || tl.clips[0];
    }
    if (typeof idOrNameOrIdx === 'number' && Number.isInteger(idOrNameOrIdx)) {
      const vids = tl.clips.filter(c => c.kind === 'video');
      return vids[idOrNameOrIdx] || tl.clips[idOrNameOrIdx] || null;
    }
    const s = String(idOrNameOrIdx).trim().toLowerCase();
    if (s === 'last' || s === 'latest') {
      const vids = tl.clips.filter(c => c.kind === 'video');
      return vids[vids.length - 1] || tl.clips[tl.clips.length - 1];
    }
    if (s === 'first') {
      const vids = tl.clips.filter(c => c.kind === 'video');
      return vids[0] || tl.clips[0];
    }
    return tl.clips.find(c => c.id === idOrNameOrIdx)
      || tl.clips.find(c => (c.name || '').toLowerCase() === s)
      || tl.clips.find(c => (c.name || '').toLowerCase().includes(s))
      || null;
  }

  async function importMediaBlob({ name = 'Agent Shot', kind = 'video', mime = 'video/webm', width = 1280, height = 720, fps = 30, duration = 5, blob, url = null, source = 'agent' } = {}) {
    if (!blob && !url) throw new Error('importMediaBlob requires a blob or url.');
    const objUrl = url || URL.createObjectURL(blob);
    const asset = {
      id: uid('agm'),
      source,
      name,
      kind,
      mime,
      width: width || 1280,
      height: height || 720,
      fps: fps || 30,
      duration: Math.max(0.5, Number(duration) || 5),
      url: objUrl,
      blob: blob || null,
      videoEl: null,
      audioEl: null,
    };
    attachMediaElement(asset);
    if (asset.videoEl) {
      await new Promise(resolve => {
        const done = () => resolve();
        if (asset.videoEl.readyState >= 1) return done();
        const t = setTimeout(done, 1500);
        asset.videoEl.addEventListener('loadedmetadata', () => { clearTimeout(t); done(); }, { once: true });
        asset.videoEl.addEventListener('error', () => { clearTimeout(t); done(); }, { once: true });
      });
    }
    mediaAssets.unshift(asset);
    renderPanel('media');
    return asset;
  }

  function applyGradePatchToClip(clip, patch = {}) {
    if (!clip) return null;
    clip.grade = clip.grade || defaultGrade();
    const g = clip.grade;
    if (patch.reset) {
      Object.assign(g, defaultGrade());
    }
    if (patch.lut && LUT_PRESETS[patch.lut]) {
      const p = LUT_PRESETS[patch.lut];
      g.lut = patch.lut;
      g.exposure = p.exposure;
      g.contrast = p.contrast;
      g.saturation = p.saturation;
      g.temp = p.temp;
      g.tint = p.tint;
      g.vignette = p.vignette;
    }
    const keys = [
      'exposure', 'contrast', 'pivot', 'saturation', 'colorBoost', 'temp', 'tint',
      'highlights', 'shadows', 'midtone', 'sharpen', 'vignette', 'grain',
      'liftX', 'liftY', 'liftL', 'gammaX', 'gammaY', 'gammaL', 'gainX', 'gainY', 'gainL',
      'offsetX', 'offsetY', 'offsetL',
    ];
    for (const k of keys) {
      if (patch[k] != null && Number.isFinite(Number(patch[k]))) g[k] = Number(patch[k]);
    }
    if (patch.delta && typeof patch.delta === 'object') {
      for (const [k, dv] of Object.entries(patch.delta)) {
        if (k in g && Number.isFinite(Number(dv))) g[k] = Number((Number(g[k] || 0) + Number(dv)).toFixed(3));
      }
    }
    return g;
  }

  function computeWarpedClipTime(clip, t) {
    const spd = clip.speed || 1;
    const rel = Math.max(0, t - clip.start);
    let warpedRel = rel * spd;
    if (clip.speedCurve === 'heroSlowMo' && clip.duration > 0.5) {
      const u = Math.max(0, Math.min(1, rel / clip.duration));
      const wu = u < 0.28 ? 0.38 * (u / 0.28) : u < 0.72 ? 0.38 + 0.24 * ((u - 0.28) / 0.44) : 0.62 + 0.38 * ((u - 0.72) / 0.28);
      warpedRel = wu * clip.duration * spd;
    }
    return Math.max(0, warpedRel + (clip.trimIn || 0));
  }

  async function seekVideoToExact(v, targetSec, timeoutMs = 450) {
    if (!v) return;
    const maxT = Number.isFinite(v.duration) && v.duration > 0 ? Math.max(0, v.duration - 0.03) : targetSec;
    const clamped = Math.max(0, Math.min(maxT, targetSec));
    if (Math.abs((v.currentTime || 0) - clamped) < 0.015 && v.readyState >= 2) return;
    await new Promise(resolve => {
      let done = false;
      const finish = () => { if (!done) { done = true; clearTimeout(timer); resolve(); } };
      const timer = setTimeout(finish, timeoutMs);
      v.addEventListener('seeked', finish, { once: true });
      try {
        if (!v.paused) v.pause();
        v.currentTime = clamped;
      } catch {
        finish();
      }
    });
  }

  async function buildFairlightAudioStream(tl, totalDur) {
    const mutedAudioTracks = new Set((tl.audioTracks || []).filter(tr => tr.muted).map(tr => tr.id));
    const audioClips = tl.clips.filter(c => c.kind === 'audio' && !c.muted && !mutedAudioTracks.has(c.trackId));
    if (!audioClips.length || typeof AudioContext !== 'function') return null;

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const actx = new AudioCtx();
    const dest = actx.createMediaStreamDestination();
    const sources = [];
    const baseTime = actx.currentTime + 0.05;

    for (const c of audioClips) {
      const asset = mediaAssets.find(m => m.id === c.mediaId);
      const rawUrl = asset?.blob ? null : asset?.url;
      if (!asset?.blob && !rawUrl) continue;
      try {
        const ab = asset.blob ? await asset.blob.arrayBuffer() : await fetch(rawUrl).then(r => r.arrayBuffer());
        const decoded = await actx.decodeAudioData(ab.slice(0));
        const src = actx.createBufferSource();
        src.buffer = decoded;
        src.playbackRate.value = Math.max(0.25, Math.min(4, c.speed || 1));

        const a = c.audio || defaultAudio();
        const trk = (tl.audioTracks || []).find(tr => tr.id === c.trackId);
        const vol = Math.max(0, Math.min(2, ((a.volume ?? 100) / 100) * ((trk?.volume ?? 100) / 100)));

        const gainNode = actx.createGain();
        const t0 = baseTime + Math.max(0, c.start || 0);
        const dur = Math.max(0.05, Math.min(totalDur - (c.start || 0), c.duration || decoded.duration));
        const fadeIn = Math.min(dur * 0.45, Math.max(0, Number(a.fadeIn) || 0));
        const fadeOut = Math.min(dur * 0.45, Math.max(0, Number(a.fadeOut) || 0));
        if (fadeIn > 0.01) {
          gainNode.gain.setValueAtTime(0.0001, t0);
          gainNode.gain.linearRampToValueAtTime(vol, t0 + fadeIn);
        } else {
          gainNode.gain.setValueAtTime(vol, t0);
        }
        if (fadeOut > 0.01) {
          gainNode.gain.setValueAtTime(vol, Math.max(t0 + fadeIn, t0 + dur - fadeOut));
          gainNode.gain.linearRampToValueAtTime(0.0001, t0 + dur);
        }

        const lowEq = actx.createBiquadFilter();
        lowEq.type = 'lowshelf'; lowEq.frequency.value = 180; lowEq.gain.value = Number(a.eqLow) || 0;
        const midEq = actx.createBiquadFilter();
        midEq.type = 'peaking'; midEq.frequency.value = 1000; midEq.gain.value = Number(a.eqMid) || 0;
        const highEq = actx.createBiquadFilter();
        highEq.type = 'highshelf'; highEq.frequency.value = 4800; highEq.gain.value = Number(a.eqHigh) || 0;

        let tail = src;
        tail.connect(lowEq); lowEq.connect(midEq); midEq.connect(highEq);
        if (typeof actx.createStereoPanner === 'function') {
          const pan = actx.createStereoPanner();
          pan.pan.value = Math.max(-1, Math.min(1, (Number(a.pan) || 0) / 100));
          highEq.connect(pan);
          pan.connect(gainNode);
        } else {
          highEq.connect(gainNode);
        }
        gainNode.connect(dest);
        const trimIn = Math.max(0, c.trimIn || 0);
        src.start(t0, trimIn, dur * (c.speed || 1));
        sources.push(src);
      } catch {}
    }

    if (!sources.length) {
      try { await actx.close(); } catch {}
      return null;
    }
    return {
      stream: dest.stream,
      cleanup: () => {
        for (const s of sources) { try { s.stop(); } catch {} }
        try { actx.close(); } catch {}
      },
    };
  }

  async function renderTimelineToBlob({ timelineId = null, width = null, height = null, fps = null, bitrate = 14_000_000, onProgress = null, deterministic = true } = {}) {
    const tl = (timelineId ? timelines.find(t => t.id === timelineId || t.name === timelineId) : getTL()) || getTL();
    if (!tl) throw new Error('No active timeline.');
    if (playing) togglePlay();
    const totalDur = Math.max(0.5, getTimelineDuration(tl));
    const outFps = Math.max(12, Math.min(60, Number(fps || tl.fps || 30)));
    const outW = Math.min(3840, Math.max(320, Number(width || tl.width || 1280)));
    const outH = Math.min(2160, Math.max(240, Number(height || tl.height || 720)));
    const totalFrames = Math.max(2, Math.round(totalDur * outFps));

    setStatus(`Preparing timeline "${tl.name}" (${outW}×${outH} @ ${outFps}fps, ${totalDur.toFixed(1)}s)…`);
    const mutedVideoTracks = new Set((tl.videoTracks || []).filter(tr => tr.muted).map(tr => tr.id));
    const vidClips = tl.clips.filter(c => c.kind === 'video' && !c.muted && !mutedVideoTracks.has(c.trackId));
    const prepPromises = [];
    for (const c of vidClips) {
      const asset = mediaAssets.find(m => m.id === c.mediaId);
      const v = asset?.videoEl;
      if (!v) continue;
      v.muted = true;
      v.pause();
      prepPromises.push(seekVideoToExact(v, Math.max(0, c.trimIn || 0), 1200));
    }
    await Promise.all(prepPromises);

    const recCanvas = document.createElement('canvas');
    recCanvas.width = outW;
    recCanvas.height = outH;
    const rctx = recCanvas.getContext('2d');
    drawCompositeAtTime(rctx, outW, outH, tl, 0, false);

    const audioMix = await buildFairlightAudioStream(tl, totalDur);
    const canDeterministic = deterministic && !audioMix && typeof VideoEncoder === 'function' && typeof VideoFrame === 'function';

    let blob = null;
    let mime = 'video/webm';

    if (canDeterministic) {
      let lastPct = -1;
      blob = await recordVideo({
        canvas: recCanvas,
        width: outW,
        height: outH,
        fps: outFps,
        frames: totalFrames,
        bitrate,
        draw: async i => {
          const t = totalFrames > 1 ? (i / outFps) : 0;
          const activeAtT = vidClips.filter(c => t >= c.start && t < c.start + c.duration);
          if (activeAtT.length) {
            await Promise.all(activeAtT.map(c => {
              const asset = mediaAssets.find(m => m.id === c.mediaId);
              return asset?.videoEl ? seekVideoToExact(asset.videoEl, computeWarpedClipTime(c, t), 350) : null;
            }));
          }
          drawCompositeAtTime(rctx, outW, outH, tl, t, false);
        },
        progress: (done, total) => {
          const pct = Math.min(100, Math.round((done / Math.max(1, total)) * 100));
          if (pct !== lastPct) {
            lastPct = pct;
            onProgress?.(pct / 100, (done / outFps), totalDur);
            if (pct % 5 === 0) setStatus(`Rendering "${tl.name}" (Frame-Exact WebCodecs)… ${pct}%`);
          }
        },
      });
    } else {
      const videoStream = recCanvas.captureStream(outFps);
      const tracks = [...videoStream.getVideoTracks()];
      if (audioMix?.stream) tracks.push(...audioMix.stream.getAudioTracks());
      const combinedStream = new MediaStream(tracks);
      const mimeCandidates = audioMix
        ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
        : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4;codecs=avc1.42E01E'];
      mime = mimeCandidates.find(m => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) || 'video/webm';
      const recorder = new MediaRecorder(combinedStream, { mimeType: mime, videoBitsPerSecond: bitrate });
      const chunks = [];
      recorder.ondataavailable = e => { if (e.data?.size) chunks.push(e.data); };
      const donePromise = new Promise(resolve => { recorder.onstop = () => resolve(new Blob(chunks, { type: mime })); });
      recorder.start(250);

      const activePlayingVids = new Set();
      try {
        await new Promise(resolve => {
          const startMs = performance.now();
          let lastPct = -1;
          const tick = now => {
            const elapsedSec = (now - startMs) / 1000;
            const t = Math.min(totalDur, elapsedSec);
            const curActive = new Set();
            for (const c of vidClips) {
              const asset = mediaAssets.find(m => m.id === c.mediaId);
              const v = asset?.videoEl;
              if (!v) continue;
              if (t >= c.start && t < c.start + c.duration) {
                curActive.add(v);
                const expectedT = computeWarpedClipTime(c, t);
                v.playbackRate = Math.max(0.25, Math.min(4, c.speed || 1));
                if (!activePlayingVids.has(v)) {
                  try {
                    if (Math.abs((v.currentTime || 0) - expectedT) > 0.15) v.currentTime = expectedT;
                    v.play().catch(() => {});
                  } catch {}
                  activePlayingVids.add(v);
                }
              }
            }
            for (const v of [...activePlayingVids]) {
              if (!curActive.has(v)) { try { v.pause(); } catch {} activePlayingVids.delete(v); }
            }
            drawCompositeAtTime(rctx, outW, outH, tl, t, true);
            const pct = Math.min(100, Math.round((t / totalDur) * 100));
            if (pct !== lastPct) {
              lastPct = pct;
              onProgress?.(pct / 100, t, totalDur);
              if (pct % 5 === 0) setStatus(`Rendering "${tl.name}"${audioMix ? ' (+Audio Mix)' : ''}… ${pct}%`);
            }
            if (elapsedSec < totalDur) requestAnimationFrame(tick);
            else {
              for (const v of activePlayingVids) { try { v.pause(); } catch {} }
              activePlayingVids.clear();
              resolve();
            }
          };
          requestAnimationFrame(tick);
        });
      } finally {
        audioMix?.cleanup?.();
      }
      recorder.stop();
      blob = await donePromise;
    }

    setStatus(`Rendered "${tl.name}" (${outW}×${outH} @ ${outFps}fps, ${totalDur.toFixed(1)}s${canDeterministic ? ' · WebCodecs' : audioMix ? ' · Fairlight Audio' : ''}) — awaiting user approval to save.`);
    return { blob, mime, width: outW, height: outH, fps: outFps, duration: totalDur, timelineId: tl.id, timelineName: tl.name, deterministic: canDeterministic, hasAudio: !!audioMix };
  }

  async function saveRenderedBlob(mode, blob, meta = {}) {
    if (!blob) throw new Error('No video blob to save.');
    const label = (meta.name || getTL()?.name || 'Edited Video').trim();
    const mime = meta.mime || blob.type || 'video/webm';
    const width = meta.width || 1920;
    const height = meta.height || 1080;
    const fps = meta.fps || 30;
    const duration = meta.duration || 5;
    const heroTargetIds = Array.isArray(meta.heroTargetIds) ? meta.heroTargetIds.map(String).filter(Boolean) : [];
    const heroLabel = typeof meta.heroLabel === 'string' ? meta.heroLabel.trim() : '';
    if (mode === 'loading') {
      const item = await saveMediaItem({ bucket: 'loading_videos', name: label, mime, width, height, fps, duration, blob });
      return { ok: true, mode: 'loading', bucket: 'loading_videos', item };
    }
    if (mode === 'content') {
      const item = await saveMediaItem({ bucket: 'content_videos', name: label, mime, width, height, fps, duration, blob, heroTargetIds, heroLabel });
      return { ok: true, mode: 'content', bucket: 'content_videos', item };
    }
    if (mode === 'system') {
      const item = await saveMediaItem({ bucket: 'system_clips', name: label, mime, width, height, fps, duration, blob, heroTargetIds, heroLabel });
      await syncSystemClips();
      return { ok: true, mode: 'system', bucket: 'system_clips', item };
    }
    const safe = label.replace(/[^a-z0-9_-]+/gi, '_') || 'video';
    const ext = mime.includes('mp4') ? 'mp4' : 'webm';
    const saved = await saveBlobToPc(blob, `${safe}_${Date.now()}.${ext}`, { [mime.split(';')[0] || 'video/webm']: [`.${ext}`] });
    return { ok: !!saved, mode: 'pc', filename: saved || `${safe}.${ext}` };
  }

  window.rtaVideoEditor = {
    LUT_PRESETS,
    EFFECTS_CATALOG,
    listMedia: () => mediaAssets.map(m => ({ id: m.id, name: m.name, kind: m.kind, source: m.source, duration: m.duration, width: m.width, height: m.height, fps: m.fps })),
    findMedia: findMediaAsset,
    importBlob: importMediaBlob,
    syncSystemClips,
    listTimelines: () => timelines.map(t => ({ id: t.id, name: t.name, width: t.width, height: t.height, fps: t.fps, duration: getTimelineDuration(t), clipCount: t.clips.length })),
    getActiveTimeline: () => getTL(),
    createTimeline: ({ name, width = 1920, height = 1080, fps = 30, bgColor = '#000000', scaleMode = 'fit' } = {}) => {
      const tl = defaultTimeline(name || `Timeline ${timelines.length + 1}`, { width, height, fps, bgColor, scaleMode });
      timelines.push(tl);
      activeTimelineId = tl.id;
      selectedClipId = null;
      playhead = 0;
      renderAllPanels();
      renderPreviewFrame();
      return tl;
    },
    selectTimeline: (idOrName) => {
      const s = String(idOrName || '').toLowerCase();
      const tl = timelines.find(t => t.id === idOrName || t.name.toLowerCase() === s || t.name.toLowerCase().includes(s));
      if (!tl) return null;
      activeTimelineId = tl.id;
      selectedClipId = tl.clips[0]?.id || null;
      renderAllPanels();
      renderPreviewFrame();
      return tl;
    },
    updateTimeline: (patch = {}) => {
      const tl = getTL();
      if (!tl) return null;
      if (patch.name != null) tl.name = String(patch.name).trim() || tl.name;
      if (patch.width != null) tl.width = Math.max(320, Number(patch.width) || tl.width);
      if (patch.height != null) tl.height = Math.max(240, Number(patch.height) || tl.height);
      if (patch.fps != null) tl.fps = Math.max(12, Math.min(60, Number(patch.fps) || tl.fps));
      if (patch.scaleMode) tl.scaleMode = patch.scaleMode;
      if (patch.bgColor) tl.bgColor = patch.bgColor;
      if ('customDuration' in patch) tl.customDuration = patch.customDuration;
      renderAllPanels();
      renderPreviewFrame();
      return tl;
    },
    listClips: (tlId = null) => {
      const tl = tlId ? timelines.find(t => t.id === tlId) : getTL();
      return (tl?.clips || []).map(c => ({ ...c }));
    },
    selectClip: (idOrNameOrIdx) => {
      const clip = findClipInTL(idOrNameOrIdx);
      if (!clip) return null;
      selectedClipId = clip.id;
      selectedClipIds = new Set([clip.id]);
      renderAllPanels();
      renderPreviewFrame();
      return clip;
    },
    addClip: ({ mediaId = null, mediaName = null, asset = null, trackId = null, start = null } = {}) => {
      const a = asset || findMediaAsset(mediaId || mediaName);
      if (!a) return null;
      const tl = getTL();
      if (tl) pushTimelineUndo(tl);
      addClipToTimeline(a, trackId, start);
      return getSelClip();
    },
    createTimelineFromMedia: (mediaIdOrName) => {
      const a = typeof mediaIdOrName === 'object' ? mediaIdOrName : findMediaAsset(mediaIdOrName);
      if (!a) return null;
      createTimelineFromClip(a);
      return getTL();
    },
    assembleSequence: ({ name = 'Architectural Showcase', clips = [], transition = 'fx_dissolve', width = 1280, height = 720, fps = 30, lut = null, titleText = null, titleSubtitle = '' } = {}) => {
      const tl = defaultTimeline(name, { width, height, fps });
      timelines.push(tl);
      activeTimelineId = tl.id;
      let cursor = 0;
      const items = clips.length ? clips : mediaAssets.filter(m => m.kind === 'video').slice(0, 4).map(m => ({ mediaId: m.id }));
      items.forEach((item, idx) => {
        const asset = item.asset || findMediaAsset(item.mediaId || item.mediaName);
        if (!asset) return;
        const speed = Math.max(0.25, Math.min(4, Number(item.speed) || 1));
        const trimIn = Math.max(0, Number(item.trimIn) || 0);
        const rawDur = Number(item.duration || asset.duration || 5);
        const dur = Math.max(0.5, Number((rawDur / speed).toFixed(2)));
        const cl = {
          id: uid('cl'), mediaId: asset.id, name: item.name || asset.name,
          kind: 'video', trackId: item.trackId || 'V1',
          start: Number(cursor.toFixed(2)), duration: dur, trimIn, speed,
          opacity: 1, posX: 0, posY: 0, scale: 1, rot: 0,
          grade: defaultGrade(), audio: defaultAudioSettings(),
          effects: Array.isArray(item.effects) ? [...item.effects] : [],
          transitionIn: idx > 0 ? (item.transitionIn || transition || '') : (item.transitionIn || ''),
          transitionOut: item.transitionOut || '',
        };
        if (lut && LUT_PRESETS[lut]) applyGradePatchToClip(cl, { lut });
        if (item.grade) applyGradePatchToClip(cl, item.grade);
        if (idx === 0 && titleText) cl.effects.push({ id: 'fx_title', name: 'Title Overlay', cat: 'title', text: titleText, subtitle: titleSubtitle });
        tl.clips.push(cl);
        cursor += dur;
      });
      selectedClipId = tl.clips[0]?.id || null;
      selectedClipIds = selectedClipId ? new Set([selectedClipId]) : new Set();
      playhead = 0;
      renderAllPanels();
      renderPreviewFrame();
      return tl;
    },
    trimClip: (idOrNameOrIdx, { trimIn = null, duration = null, start = null, trimEndDelta = null } = {}) => {
      const tl = getTL(), clip = findClipInTL(idOrNameOrIdx, tl);
      if (!tl || !clip) return null;
      pushTimelineUndo(tl);
      if (trimIn != null) clip.trimIn = Math.max(0, Number(trimIn));
      if (start != null) clip.start = Math.max(0, Number(start));
      if (duration != null) clip.duration = Math.max(0.25, Number(duration));
      if (trimEndDelta != null) clip.duration = Math.max(0.25, Number((clip.duration + Number(trimEndDelta)).toFixed(2)));
      renderAllPanels();
      renderPreviewFrame();
      return clip;
    },
    splitClip: (idOrNameOrIdx, atTimeSec = null) => {
      const tl = getTL(), clip = findClipInTL(idOrNameOrIdx, tl);
      if (!tl || !clip) return null;
      pushTimelineUndo(tl);
      const t = atTimeSec != null ? Number(atTimeSec) : Number((clip.start + clip.duration * 0.5).toFixed(2));
      splitSpecificClip(clip, t);
      return getSelClip();
    },
    deleteClip: (idOrNameOrIdx, ripple = true) => {
      const tl = getTL(), clip = findClipInTL(idOrNameOrIdx, tl);
      if (!tl || !clip) return false;
      pushTimelineUndo(tl);
      const removedEnd = clip.start + clip.duration;
      const gap = clip.duration;
      const track = clip.trackId;
      tl.clips = tl.clips.filter(c => c.id !== clip.id && c.linkedTo !== clip.id);
      if (ripple) {
        for (const c of tl.clips) {
          if (c.trackId === track && c.start >= removedEnd - 0.05) c.start = Math.max(0, Number((c.start - gap).toFixed(2)));
        }
      }
      selectedClipId = tl.clips[0]?.id || null;
      renderAllPanels();
      renderPreviewFrame();
      return true;
    },
    duplicateClip: (idOrNameOrIdx, atStart = null) => {
      const tl = getTL(), clip = findClipInTL(idOrNameOrIdx, tl);
      if (!tl || !clip) return null;
      pushTimelineUndo(tl);
      const copy = structuredClone(clip);
      copy.id = uid('cl');
      copy.name = `${clip.name} copy`;
      copy.start = atStart != null ? Math.max(0, Number(atStart)) : Number((clip.start + clip.duration).toFixed(2));
      tl.clips.push(copy);
      selectedClipId = copy.id;
      renderAllPanels();
      renderPreviewFrame();
      return copy;
    },
    moveClip: (idOrNameOrIdx, { start = null, trackId = null } = {}) => {
      const tl = getTL(), clip = findClipInTL(idOrNameOrIdx, tl);
      if (!tl || !clip) return null;
      pushTimelineUndo(tl);
      if (start != null) clip.start = Math.max(0, Number(start));
      if (trackId) clip.trackId = trackId;
      renderAllPanels();
      renderPreviewFrame();
      return clip;
    },
    setClipSpeed: (idOrNameOrIdx, speed = 1, curve = null) => {
      const tl = getTL(), clip = findClipInTL(idOrNameOrIdx, tl);
      if (!tl || !clip) return null;
      pushTimelineUndo(tl);
      const sp = Math.max(0.2, Math.min(8, Number(speed) || 1));
      const ratio = (clip.speed || 1) / sp;
      clip.speed = Number(sp.toFixed(2));
      if (curve != null) clip.speedCurve = curve;
      clip.duration = Math.max(0.25, Number((clip.duration * ratio).toFixed(2)));
      renderAllPanels();
      renderPreviewFrame();
      return clip;
    },
    setClipTransform: (idOrNameOrIdx, patch = {}) => {
      const tl = getTL(), clip = findClipInTL(idOrNameOrIdx, tl);
      if (!tl || !clip) return null;
      pushTimelineUndo(tl);
      for (const k of ['posX', 'posY', 'scale', 'rot', 'opacity']) {
        if (patch[k] != null && Number.isFinite(Number(patch[k]))) clip[k] = Number(patch[k]);
      }
      renderAllPanels();
      renderPreviewFrame();
      return clip;
    },
    setClipGrade: (idOrNameOrIdx, patch = {}) => {
      const tl = getTL(), clip = findClipInTL(idOrNameOrIdx, tl);
      if (!tl || !clip) return null;
      pushTimelineUndo(tl);
      const targets = patch.all ? tl.clips.filter(c => c.kind === 'video') : [clip];
      for (const c of targets) applyGradePatchToClip(c, patch);
      renderAllPanels();
      renderPreviewFrame();
      return clip.grade;
    },
    addClipEffect: (idOrNameOrIdx, fxSpec = {}) => {
      const tl = getTL(), clip = findClipInTL(idOrNameOrIdx, tl);
      if (!tl || !clip) return null;
      pushTimelineUndo(tl);
      clip.effects = clip.effects || [];
      const catItem = EFFECTS_CATALOG.video.find(f => f.id === fxSpec.id || f.name.toLowerCase() === String(fxSpec.name || '').toLowerCase());
      const fx = { ...(catItem || { id: fxSpec.id || 'fx_vignette', name: fxSpec.name || 'Effect', cat: 'video' }), ...fxSpec };
      const existing = clip.effects.findIndex(e => e.id === fx.id);
      if (existing >= 0) clip.effects[existing] = fx;
      else clip.effects.push(fx);
      renderAllPanels();
      renderPreviewFrame();
      return clip.effects;
    },
    clearClipEffects: (idOrNameOrIdx, fxId = null) => {
      const tl = getTL(), clip = findClipInTL(idOrNameOrIdx, tl);
      if (!tl || !clip) return null;
      pushTimelineUndo(tl);
      clip.effects = fxId ? (clip.effects || []).filter(e => e.id !== fxId) : [];
      renderAllPanels();
      renderPreviewFrame();
      return clip.effects;
    },
    setClipTransition: (idOrNameOrIdx, { transitionIn = null, transitionOut = null } = {}) => {
      const tl = getTL(), clip = findClipInTL(idOrNameOrIdx, tl);
      if (!tl || !clip) return null;
      pushTimelineUndo(tl);
      if (transitionIn !== null) clip.transitionIn = transitionIn;
      if (transitionOut !== null) clip.transitionOut = transitionOut;
      renderAllPanels();
      renderPreviewFrame();
      return clip;
    },
    setClipAudio: (idOrNameOrIdx, patch = {}) => {
      const tl = getTL(), clip = findClipInTL(idOrNameOrIdx, tl);
      if (!tl || !clip) return null;
      pushTimelineUndo(tl);
      clip.audio = clip.audio || defaultAudioSettings();
      Object.assign(clip.audio, patch);
      if (patch.muted != null) clip.muted = !!patch.muted;
      renderAllPanels();
      renderPreviewFrame();
      return clip.audio;
    },
    setPlayhead: (sec) => {
      playhead = Math.max(0, Number(sec) || 0);
      renderPreviewFrame();
      return playhead;
    },
    undo: undoTimelineAction,
    renderTimelineBlob: renderTimelineToBlob,
    saveRenderedBlob,
  };

  mountWorkspace();
  syncSystemClips();
  renderPreviewFrame();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initVideoEditor);
else initVideoEditor();
