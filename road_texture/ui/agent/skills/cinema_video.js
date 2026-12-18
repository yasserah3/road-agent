// Cinema Camera, Cinematography Trajectory, Video Recording, DaVinci Video Editor & Permission-Gated Approval Skills.
// Workflow contract for every generated/edited video:
//   1. Shoot or edit headlessly -> stage as a playable in-chat <video> draft (ctx.memory.own.pendingVideo).
//   2. Present preview + inline Save approval buttons + ask for edits or explicit destination confirmation.
//   3. ONLY save to PC, System Clips, HTML Content, or Loading Screen when user explicitly approves & chooses target.

import {
  CINEMA_SENSORS, CINEMA_ASPECTS, CINEMA_RES, COLOR_GRADE_RECIPES, SHOT_ARCHETYPES, MONTAGE_TEMPLATES,
  focalToFovDeg, fovToFocalMm, resolutionFor, computeDofMetrics,
  extractSceneMetrics, computeFramingPose,
  planOrbitPath, planDollyPath, planCranePath, planSpiralRevealPath,
  planVertigoPath, planFlyoverPath, planWalkthroughPath, planHeroShowcasePath, planStreetDrivePath, planTrailerShots,
  planStoryboardRigs, resolveOccludedWaypoints, extractRoadSamplePoints, rollAtProgress,
  vAdd, vSub, vScale, vNorm, vLen,
} from '../cinematography.js';
import { resolveTargets, matchLayer, SHOT_SKILLS } from '../brain.js';
import { saveMediaItem, listMediaItems, updateMediaMetadata, saveBlobToPc } from '../../media-store.js';

// Session draft store shared with agent/ui.js renderVideoCard
const DRAFT_MAP = (typeof window !== 'undefined'
  ? (window.rtaVideoDrafts = window.rtaVideoDrafts || new Map())
  : new Map());

export function getDraftMap() {
  return DRAFT_MAP;
}

const hasRx = (text, rx) => rx.test(String(text || ''));
const lower = s => String(s || '').toLowerCase();
// the Video Editor's own words: without one of them (or a video just made, the conversation's subject), “add grain”,
// “make the house glow”, “make the view faster”, “remove the vignette” are about the scene, the view or a picture
const VIDEO_WORDS = /\b(videos?|clips?|timeline|footage|reel|movie|montage|trailer|video\s+edit(?:or)?|editor|lut|grade|grading|transitions?|cross[- ]?dissolve|dissolve|crossfade|dip to black|fade to black|slide wipe|zoom cut|title|lower[- ]third|slow[- ]?mo|slow motion|time[- ]?lapse|speed ramp|playback)\b/;
const videoMeant = (frame, ctx) => VIDEO_WORDS.test(lower(frame.text)) || !!ctx?.memory?.own?.pendingVideo || ctx?.memory?.subject?.kind === 'video';
// a control said by its whole name (“press the mute audio track button”, “set the lut / look preset to archviz warm”):
// the settings skill sets that control, as the feature skills let it (features.js controlSaid / yieldsTo)
const CONTROL_ACTS = ['enable', 'disable', 'toggle', 'switch', 'set', 'turn', 'start', 'stop', 'press', 'change', 'apply', 'use', 'make', 'click', 'open', 'close'];
function controlNamed(frame, ctx) {
  const x = ctx?.K?.labelsSaidIn?.(frame.text)?.[0];
  if (!x || !(x.n >= 3 || x.n >= 2 && /\b(button|switch|checkbox|toggle|slider|tab|setting|option|field|box)\b/.test(lower(frame.text)))) return false;
  return CONTROL_ACTS.includes(frame.act) || frame.kind === 'question';
}
const cleanNum = (m, def = null) => (m ? Number(m) : def);

const studioOf = ctx => ctx?.mockStudio || (typeof window !== 'undefined' ? window.rtaRenderStudio : null);
const view3dOf = ctx => ctx?.mockView || (typeof window !== 'undefined' ? window.rta3DView : null);
const editorOf = ctx => ctx?.mockEditor || (typeof window !== 'undefined' ? window.rtaVideoEditor : null);

function ensure3DTab() {
  if (typeof document !== 'undefined' && !window.rta3DView?.renderer) {
    document.querySelector('.tabs .tab[data-tab="view3d"]')?.click();
  }
}
function ensureVideoEditorTab() {
  if (typeof document !== 'undefined') {
    document.querySelector('.tabs .tab[data-tab="videoedit"]')?.click();
  }
}

// Parse common cinematography specifiers from natural language
export function parseSpecifiers(raw) {
  const t = lower(raw).replace(/\b(\d+)\s+(k|p|mm|fps)\b/g, '$1$2');
  const res =
    /\b(4k|uhd|2160p?)\b/.test(t) ? '4k'
      : /\b(2k|1440p?|qhd)\b/.test(t) ? '1440p'
        : /\b(1080p?|fhd|full ?hd)\b/.test(t) ? '1080p'
          : /\b(720p?|hd)\b/.test(t) ? '720p'
            : null;
  const aspect =
    /\b(21\s*[:x]\s*9|cinemascope|ultrawide|ultra ?wide|anamorphic)\b/.test(t) ? '21:9'
      : /\b(9\s*[:x]\s*16|vertical|reel|tiktok|shorts|portrait video)\b/.test(t) ? '9:16'
        : /\b(1\s*[:x]\s*1|square)\b/.test(t) ? '1:1'
          : /\b(4\s*[:x]\s*3|academy|classic)\b/.test(t) ? '4:3'
            : /\b(16\s*[:x]\s*9|widescreen)\b/.test(t) ? '16:9'
              : null;

  const durM = /\b(\d+(?:\.\d+)?)\s*(?:s|sec|secs|second|seconds)\b/.exec(t)
    || /\bfor\s+(\d+(?:\.\d+)?)\s*(?:s|sec|second)/i.exec(t);
  const duration = durM ? Math.max(1, Math.min(60, Number(durM[1]))) : null;

  const fpsM = /\b(\d{2})\s*fps\b/.exec(t);
  const fps = fpsM ? Math.max(12, Math.min(60, Number(fpsM[1]))) : null;

  const focalM = /\b(\d+(?:\.\d+)?)\s*mm\b/.exec(t);
  const focal = focalM ? Math.max(8, Math.min(300, Number(focalM[1]))) : null;

  const fovM = /\b(?:fov|field of view|pov)\s*(?:of|to|=|:)?\s*(\d+(?:\.\d+)?)\b/.exec(t)
    || /\b(\d+(?:\.\d+)?)\s*(?:deg|degrees)\s*(?:fov|field of view)\b/.exec(t);
  const fov = fovM ? Math.max(10, Math.min(130, Number(fovM[1]))) : null;

  const fstopM = /\bf\s*\/?\s*(\d+(?:\.\d+)?)\b/.exec(t)
    || /\baperture\s*(?:of|to|=|:)?\s*(\d+(?:\.\d+)?)\b/.exec(t);
  const fstop = fstopM ? Math.max(1.0, Math.min(22, Number(fstopM[1]))) : null;

  const samplesM = /\b(\d+)\s*samples?\b/.exec(t);
  const isPhotoreal = /\b(photoreal|path[- ]?traced|supersampl\w*|ultra\s+quality)\b/.test(t);
  const isHighQual = /\b(high\s+quality)\b/.test(t);
  const quality = isPhotoreal ? 'photoreal' : isHighQual ? 'high' : 'standard';
  const samplesPerFrame = samplesM
    ? Math.max(1, Math.min(16, Number(samplesM[1])))
    : (isPhotoreal ? 4 : isHighQual ? 2 : 1);

  const rackM = /\bfrom\s+(\d+(?:\.\d+)?)\s*(?:m|meters?)?\s+to\s+(\d+(?:\.\d+)?)\s*(?:m|meters?)?\b/.exec(t);
  const focusDistStart = rackM ? Math.max(0.5, Number(rackM[1])) : null;
  const focusDistEnd = rackM ? Math.max(0.5, Number(rackM[2])) : null;
  const dof = !!(fstop || focusDistStart != null || /\b(bokeh|dof|depth of field|rack[- ]?focus|shallow focus|blurry background)\b/.test(t));

  const sensor =
    /\b(super\s*35|s35)\b/.test(t) ? 'super35'
      : /\b(aps[- ]?c)\b/.test(t) ? 'apsc'
        : /\b(mft|micro\s*4\/3|micro\s*four\s*thirds)\b/.test(t) ? 'mft'
          : /\b(medium format)\b/.test(t) ? 'medium'
            : /\b(imax|65mm)\b/.test(t) ? 'imax'
              : /\b(35mm|full ?frame)\b/.test(t) ? '35mm'
                : null;

  const quoted = /["“”'‘’]([^"“”'‘’]+)["“”'‘’]/.exec(String(raw || ''));
  const named = quoted ? quoted[1].trim() : null;

  const camRefM = /\b(?:camera|cam)\s*(?:#|no\.?|number)?\s*(\d+|[a-z0-9_-]{2,24})\b/i.exec(String(raw || ''));
  const camRef = camRefM ? ( /^\d+$/.test(camRefM[1]) ? `Camera ${camRefM[1]}` : camRefM[1] ) : null;

  return {
    res, aspect, duration, fps, focal, fov, fstop, sensor, named, camRef,
    quality, samplesPerFrame, dof, focusDistStart, focusDistEnd,
  };
}

function parseArchetype(raw) {
  const t = lower(raw);
  if (/\b(establish|wide master|overview|master shot)\b/.test(t)) return 'establishing';
  if (/\b(worm'?s?[- ]?eye|looking up|ground up|monumental)\b/.test(t)) return 'wormEye';
  if (/\b(low[- ]?angle|hero low|dramatic low)\b/.test(t)) return 'lowAngle';
  if (/\b(bird'?s?[- ]?eye|top[- ]?down aerial|overhead)\b/.test(t)) return 'birdEye';
  if (/\b(high[- ]?angle|elevated|aerial)\b/.test(t)) return 'highAngle';
  if (/\b(street[- ]?level|eye[- ]?level|pedestrian|human height)\b/.test(t)) return 'streetLevel';
  if (/\b(detail|close[- ]?up|closeup|portrait|telephoto|bokeh shot)\b/.test(t)) return 'detail';
  if (/\b(symmetric|two[- ]?point|2[- ]?point|straight[- ]?on|frontal)\b/.test(t)) return 'symmetricFront';
  if (/\b(profile|side shot)\b/.test(t)) return 'profile';
  if (/\b(rim[- ]?lit|backlight|silhouette)\b/.test(t)) return 'sunsetSilhouette';
  return 'hero';
}

function parseColorLook(raw) {
  const t = lower(raw);
  if (/\b(teal\s*(?:&|and)?\s*orange|orange\s*(?:&|and)?\s*teal|blockbuster|hollywood)\b/.test(t)) return 'tealOrange';
  if (/\b(golden\s*hour|sunset|warm\s*glow)\b/.test(t)) return 'goldenHour';
  if (/\b(noir|black\s*(?:&|and)?\s*white|b&w|monochrome|greyscale|grayscale)\b/.test(t)) return 'noir';
  if (/\b(kodak|2383|print film|film emulation)\b/.test(t)) return 'kodak2383';
  if (/\b(moody\s*night|blue\s*hour|night\s*look|night\s*grade)\b/.test(t)) return 'moodyNight';
  if (/\b(cinema\s*cold|nordic|icy|thriller|cold\s*look|cool\s*grade)\b/.test(t)) return 'cinemaCold';
  if (/\b(airy|pastel|bright\s*and\s*airy|soft\s*editorial)\b/.test(t)) return 'pastelAiry';
  if (/\b(vintage|70s|retro|faded)\b/.test(t)) return 'vintage70s';
  if (/\b(archviz|architectural|crisp daylight)\b/.test(t)) return 'archviz';
  if (/\b(neutral|rec\.?709|reset grade|reset color|natural)\b/.test(t)) return 'neutral';
  return null;
}

const VIDEO_NOISE_WORDS = new Set(['video', 'clip', 'footage', 'movie', 'film', 'shot', 'cinematic', 'hero', 'showcase', 'scene', 'view', 'orbit', 'dolly', 'crane', 'spiral', 'vertigo', 'flyover', 'walkthrough', 'take', 'make', 'shoot', 'record', 'capture']);

function resolveHeroTargets(frame, ctx) {
  const layers = ctx?.K?.layers?.() || [];
  const candidates = [];
  const considerClause = (cl) => {
    if (!cl) return;
    if (ctx?.targets) {
      const tw = (cl.target?.words || []).filter(w => !VIDEO_NOISE_WORDS.has(lower(w)));
      if (tw.length || cl.target?.selected || cl.target?.pronoun) {
        const res = ctx.targets(cl);
        if (res?.ids?.length) candidates.push({ ids: res.ids, label: res.label || '' });
      }
    }
    if (!candidates.length && ctx?.K && cl.toWords?.length) {
      const ws = cl.toWords.filter(w => !VIDEO_NOISE_WORDS.has(lower(w)));
      if (ws.length) {
        const r = resolveTargets({ words: ws, raw: ws }, cl, ctx);
        if (r?.ids?.length) candidates.push({ ids: r.ids, label: r.label || ws.join(' ') });
      }
    }
  };
  considerClause(frame);
  if (!candidates.length && Array.isArray(ctx?.clauses)) {
    for (const cl of ctx.clauses) {
      if (cl !== frame) considerClause(cl);
    }
  }
  // Scan all non-noise words from all clauses against scene layer names (handles "hero of this video is Sky Tower")
  if (!candidates.length && layers.length) {
    const allText = Array.isArray(ctx?.clauses) && ctx.clauses.length
      ? ctx.clauses.map(c => c.text).join(' ')
      : String(frame?.text || '');
    const cleaned = lower(allText).replace(/[^a-z0-9\s_-]+/g, ' ').split(/\s+/)
      .filter(w => w.length >= 2 && !VIDEO_NOISE_WORDS.has(w) && !/^(the|is|of|this|that|a|an|in|on|at|to|for|with|and|about|around|focus|focused|focusing|where|make|it)$/.test(w));
    if (cleaned.length) {
      let bestIds = [], bestScore = 0, bestLabel = '';
      for (const l of layers) {
        const nameLower = lower(l.name || '');
        if (!nameLower) continue;
        // Exact substring or word match on layer name
        const exactHit = nameLower.length >= 3 && lower(allText).includes(nameLower);
        const s = exactHit ? 2 : matchLayer(l, cleaned);
        if (s > 0.55) {
          if (s > bestScore + 0.05) { bestScore = s; bestIds = [l.id]; bestLabel = l.name; }
          else if (Math.abs(s - bestScore) <= 0.05) { bestIds.push(l.id); }
        }
      }
      if (bestIds.length) candidates.push({ ids: bestIds, label: bestLabel || `${bestIds.length} object(s)` });
    }
  }
  // Fallback to currently selected 3D objects if user mentions "selected" or "this building"
  const wholeText = Array.isArray(ctx?.clauses) && ctx.clauses.length ? ctx.clauses.map(c => c.text).join(' ') : String(frame?.text || '');
  if (!candidates.length && /\b(selected|this)\b/i.test(wholeText)) {
    const sel = (ctx?.K?.sceneAPI?.selectedIds || (typeof window !== 'undefined' ? window.rtaSceneAPI?.selectedIds : []) || []);
    if (sel.length) candidates.push({ ids: [...sel], label: 'selected object' });
  }
  if (!candidates.length) return { ids: [], label: '' };
  const picked = candidates[0];
  if (!picked.label && layers.length) {
    picked.label = picked.ids.slice(0, 2).map(id => layers.find(l => l.id === id)?.name || id).join(', ');
  }
  return picked;
}

function metricsForTargets(ctx, targetIds = []) {
  const v3 = view3dOf(ctx);
  if (ctx?.mockMetrics) {
    return typeof ctx.mockMetrics === 'function' ? ctx.mockMetrics(targetIds) : ctx.mockMetrics;
  }
  if (!ctx?.THREE || !v3?.world) {
    return { empty: false, center: [0, 3, 0], size: [24, 10, 24], radius: 18, minY: 0, maxY: 10, obstacles: [] };
  }
  const nodes = [];
  if (targetIds?.length && ctx?.K?.nodesOf) {
    for (const id of targetIds) nodes.push(...(ctx.K.nodesOf(id) || []));
  }
  return extractSceneMetrics(ctx.THREE, v3.world, nodes);
}

// Stages a generated/edited video blob in memory + imports into Video Editor Media Pool WITHOUT saving to PC/System/Content
export async function stageDraftVideo(ctx, {
  blob,
  label = 'Cinema Draft',
  width = 1280,
  height = 720,
  fps = 30,
  duration = 5,
  mime = 'video/webm',
  source = 'shoot',
  status = 'Awaiting Approval',
  note = '',
  changes = [],
  shootSpec = null,
} = {}) {
  const draftId = `vd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const sizeBytes = blob?.size || 0;
  let url = '';
  try {
    if (blob && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      url = URL.createObjectURL(blob);
    }
  } catch {}

  let editorMediaId = null;
  const ve = editorOf(ctx);
  if (ve?.importBlob && blob) {
    try {
      const asset = await ve.importBlob({ name: label, kind: 'video', mime, width, height, fps, duration, blob, url, source });
      editorMediaId = asset?.id || null;
      if (source !== 'editor' && ve.createTimelineFromMedia && asset) {
        const curTl = ve.getActiveTimeline?.();
        if (!curTl || !curTl.clips?.length || source === 'shoot-replace') {
          ve.createTimelineFromMedia(asset);
        }
      }
    } catch {}
  }

  const prevSpec = ctx?.memory?.own?.pendingVideo?.shootSpec || null;
  const mergedSpec = shootSpec || prevSpec;
  const entry = { draftId, blob, url, label, width, height, fps, duration, mime, sizeBytes, source, status, editorMediaId, shootSpec: mergedSpec, savedTargets: [] };
  DRAFT_MAP.set(draftId, entry);
  if (ctx?.memory?.own) {
    ctx.memory.own.pendingVideo = { draftId, label, width, height, fps, duration, mime, sizeBytes, source, status, editorMediaId, shootSpec: mergedSpec };
    ctx.memory.subject = { kind: 'video', label, draftId };
  }

  const mb = sizeBytes ? `${(sizeBytes / (1024 * 1024)).toFixed(2)} MB` : 'preview ready';
  const msg = `${note ? note + '\n\n' : ''}Review the video above (${width}×${height} @ ${fps}fps, ${Number(duration).toFixed(1)}s, ${mb}).\nNothing has been saved yet — ask for any edits (color grade, speed, trim, title, or re-shoot angle) OR approve to save to PC, System, Content, or Loading Screen.`;

  return {
    text: msg,
    video: { draftId, url, label, width, height, fps, duration, mime, sizeBytes, source, status },
    changes,
    value: { draftId, label, width, height, fps, duration, sizeBytes },
    actions: [
      { label: '✓ Save to PC', chatLabel: 'Approve & save video to PC', skill: 'video.approve.save', args: { destination: 'pc', draftId }, primary: true, title: 'Download approved video to your PC' },
      { label: '✓ Save to System', chatLabel: 'Approve & save video to System Clips', skill: 'video.approve.save', args: { destination: 'system', draftId }, title: 'Save approved video into System Media Pool' },
      { label: '✓ Save as Content', chatLabel: 'Approve & save video as HTML Content', skill: 'video.approve.save', args: { destination: 'content', draftId }, title: 'Save approved video for HTML Export Content' },
      { label: '✓ Save as Loading', chatLabel: 'Approve & save video as Loading Screen', skill: 'video.approve.save', args: { destination: 'loading', draftId }, title: 'Save approved video for HTML Export Loading Screen' },
      { label: '✎ Open in Video Editor', chatLabel: 'Open draft in Video Editor', skill: 'video.editor.open', args: { draftId }, title: 'Switch to Video Editor with this clip loaded' },
    ],
  };
}

// Helper to ensure Video Editor has a timeline & clip for the pending draft
async function ensureEditorLoaded(ctx) {
  const ve = editorOf(ctx);
  if (!ve) throw new Error('Video Editor is not initialized.');
  const pending = ctx?.memory?.own?.pendingVideo;
  const draft = pending?.draftId ? DRAFT_MAP.get(pending.draftId) : null;
  let tl = ve.getActiveTimeline?.();
  if ((!tl || !tl.clips?.length) && draft) {
    let media = draft.editorMediaId ? ve.findMedia?.(draft.editorMediaId) : null;
    if (!media && draft.blob && ve.importBlob) {
      media = await ve.importBlob({ name: draft.label, kind: 'video', mime: draft.mime, width: draft.width, height: draft.height, fps: draft.fps, duration: draft.duration, blob: draft.blob, url: draft.url, source: 'agent' });
      draft.editorMediaId = media?.id || null;
    }
    if (media && ve.createTimelineFromMedia) {
      tl = ve.createTimelineFromMedia(media);
    }
  }
  return { ve, tl, draft };
}

async function renderEditorAndStage(ctx, ve, label, note, changes = [], shootSpec = null) {
  const res = await ve.renderTimelineBlob?.();
  if (!res?.blob) {
    const tl = ve.getActiveTimeline?.();
    return {
      text: `${note} (Updated timeline "${tl?.name || 'Timeline'}" in Video Editor.)`,
      changes,
    };
  }
  return stageDraftVideo(ctx, {
    blob: res.blob,
    label: label || res.timelineName || 'Edited Video',
    width: res.width,
    height: res.height,
    fps: res.fps,
    duration: res.duration,
    mime: res.mime,
    source: 'editor',
    status: 'Edited Draft · Awaiting Approval',
    note,
    changes,
    shootSpec,
  });
}

// Apply atmospheric lighting preset cleanly before shooting if explicitly requested
function applyAtmosphereBeforeShoot(timeOfDay) {
  if (!timeOfDay || typeof window === 'undefined') return null;
  try {
    const btn = typeof document !== 'undefined' ? document.querySelector(`[data-time3d="${timeOfDay}"]`) : null;
    if (btn) btn.click();
    else window.view3dControl?.setTime?.(timeOfDay);
    window.rta3DView?.invalidate?.();
    return timeOfDay;
  } catch {
    return null;
  }
}

// Low-level occlusion-avoidant recorder shared by single shoots and multi-cut trailer beats
async function recordTrajectoryRaw(ctx, {
  label = 'Cinema Shot',
  pathPlan,
  resolution = '720p',
  aspect = '16:9',
  fps = 30,
  camName = null,
  dutchStartDeg = 0,
  dutchEndDeg = 0,
  bankDeg = 0,
  dof = false,
  fstop = 2.8,
  focusDistStart = null,
  focusDistEnd = null,
  samplesPerFrame = 1,
  quality = 'standard',
  heroIds = [],
  progressPrefix = null,
} = {}) {
  const rs = studioOf(ctx);
  const v3 = view3dOf(ctx);
  const { width, height } = resolutionFor(resolution, aspect);
  const effFps = Math.max(12, Math.min(60, Number(fps) || 30));
  const nSamples = Math.max(1, Math.min(16, Math.round(Number(samplesPerFrame) || (quality === 'photoreal' ? 4 : 1))));
  const useDof = !!(dof || (focusDistStart != null && focusDistEnd != null));
  const dofPayload = useDof ? {
    enabled: true,
    fstop: Number(fstop) || 2.8,
    focusDistStart: focusDistStart != null ? Number(focusDistStart) : null,
    focusDistEnd: focusDistEnd != null ? Number(focusDistEnd) : (focusDistStart != null ? Number(focusDistStart) : null),
  } : null;

  const steer = shots => resolveOccludedWaypoints(shots, {
    THREE: ctx?.THREE || null,
    world: v3?.world || null,
    heroIds,
    raycastFn: ctx?.mockRaycast || null,
    minGroundY: 1.0,
  });
  // several shots of one request (video.shoot.sequence): each steered on its own, recorded as one video
  const segs = Array.isArray(pathPlan.segments) && pathPlan.segments.length ? pathPlan.segments.map(sg => ({ ...sg, occ: steer(sg.shots) })) : null;
  const occ = segs
    ? { shots: segs.flatMap(sg => sg.occ.shots), adjustedCount: segs.reduce((n, sg) => n + (sg.occ.adjustedCount || 0), 0) }
    : steer(pathPlan.shots);
  const activeShots = occ.shots;
  const pLabel = progressPrefix || `Shooting ${label}`;
  ctx?.progress?.(`${pLabel} (${width}×${height} @ ${effFps}fps)…`, 0.08);

  let out = null;
  const onProg = (done, total) => {
    const frac = Math.min(1, Math.max(0, Number(done) / Math.max(1, Number(total) || 1)));
    ctx?.progress?.(`${pLabel}… ${Math.round(frac * 100)}%`, frac);
  };
  const onStop = () => Boolean(ctx?.signal?.aborted || (typeof ctx?.stopped === 'function' && ctx.stopped()));
  if (segs && v3?.recordPathBlob) {
    out = await v3.recordPathBlob({
      segments: segs.map(sg => ({
        shots: sg.occ.shots.map(sh => ({ position: sh.position, target: sh.target, fov: sh.fov })),
        seconds: sg.duration,
        rollFn: (u) => rollAtProgress(u, { dutchStartDeg: sg.dutchStartDeg || 0, dutchEndDeg: sg.dutchEndDeg || 0, bankDeg: sg.bankDeg || 0 }),
      })),
      total: true,
      width,
      height,
      fps: effFps,
      samplesPerFrame: nSamples,
      dof: dofPayload,
      progress: onProg,
      stopped: onStop,
    });
  } else if (camName && rs?.recordCameraSequence && rs.getCamera?.(camName)) {
    const cam = rs.getCamera(camName);
    out = await rs.recordCameraSequence({
      camId: cam.id,
      duration: pathPlan.duration,
      fps: effFps,
      resolution,
      aspect,
      width,
      height,
      samplesPerFrame: nSamples,
      quality,
      dof: dofPayload,
      progress: onProg,
      stopped: onStop,
      onFrame: ({ u, camData }) => {
        const idxFloat = u * Math.max(1, activeShots.length - 1);
        const i0 = Math.floor(idxFloat), i1 = Math.min(activeShots.length - 1, i0 + 1);
        const f = idxFloat - i0;
        const s0 = activeShots[i0], s1 = activeShots[i1];
        const pos = [0, 1, 2].map(k => s0.position[k] + (s1.position[k] - s0.position[k]) * f);
        const tgt = [0, 1, 2].map(k => s0.target[k] + (s1.target[k] - s0.target[k]) * f);
        const fov = s0.fov + (s1.fov - s0.fov) * f;
        const roll = (s0.rollDeg || 0) + ((s1.rollDeg || 0) - (s0.rollDeg || 0)) * f + rollAtProgress(u, { dutchStartDeg, dutchEndDeg, bankDeg });
        const focusPatch = useDof
          ? {
            dof: true,
            fstop: Number(fstop) || 2.8,
            ...(focusDistStart != null && focusDistEnd != null
              ? { focusDist: Number((focusDistStart + (focusDistEnd - focusDistStart) * u).toFixed(2)) }
              : {}),
          }
          : {};
        rs.setCameraPose(camData.id, { pos, target: tgt, fov, rollDeg: roll, ...focusPatch });
      },
    });
  } else if (v3?.recordPathBlob) {
    out = await v3.recordPathBlob({
      shots: activeShots.map(s => ({ position: s.position, target: s.target, fov: s.fov })),
      seconds: pathPlan.duration,
      total: true,                 // the planned length is the whole video's, not each keyframe leg's
      width,
      height,
      fps: effFps,
      samplesPerFrame: nSamples,
      dof: dofPayload,
      rollFn: (u) => rollAtProgress(u, { dutchStartDeg, dutchEndDeg, bankDeg }),
      progress: onProg,
      stopped: onStop,
    });
  } else {
    throw new Error('Open a 3D scene first so the camera can record the shot.');
  }

  return { out, occ, width, height, effFps, nSamples, useDof, dofPayload };
}

// Record a trajectory cleanly through Studio Camera or Viewport with ray-traced occlusion avoidance & optional auto-polish
async function shootTrajectory(ctx, {
  label = 'Cinema Shot',
  pathPlan,
  resolution = '720p',
  aspect = '16:9',
  fps = 30,
  camName = null,
  dutchStartDeg = 0,
  dutchEndDeg = 0,
  bankDeg = 0,
  dof = false,
  fstop = 2.8,
  focusDistStart = null,
  focusDistEnd = null,
  samplesPerFrame = 1,
  quality = 'standard',
  heroIds = [],
  timeOfDay = null,
  postPipeline = null,
  shootSpec = null,
  note = '',
} = {}) {
  // planning a shot for one video of several (video.shoot.sequence): hand the shot over, record nothing
  if (typeof ctx?.collectShot === 'function') {
    ctx.collectShot({ label, pathPlan, dutchStartDeg, dutchEndDeg, bankDeg, dof, fstop, samplesPerFrame, quality, heroIds, timeOfDay, postPipeline, resolution, aspect, fps });
    return { ok: true, text: label, collected: true };
  }
  if (timeOfDay) applyAtmosphereBeforeShoot(timeOfDay);

  const { out, occ, width, height, effFps, nSamples, useDof } = await recordTrajectoryRaw(ctx, {
    label, pathPlan, resolution, aspect, fps, camName,
    dutchStartDeg, dutchEndDeg, bankDeg,
    dof, fstop, focusDistStart, focusDistEnd,
    samplesPerFrame, quality, heroIds,
  });

  const occNote = occ.adjustedCount > 0 ? ` Steered ${occ.adjustedCount} blocked waypoint(s) clear of surrounding buildings.` : '';
  const timeNote = timeOfDay ? ` Lighting set to ${timeOfDay}.` : '';
  const dofNote = useDof
    ? (focusDistStart != null && focusDistEnd != null
      ? ` Optical DoF f/${fstop || 2.8} rack focus (${focusDistStart}m → ${focusDistEnd}m).`
      : ` Optical DoF bokeh f/${fstop || 2.8}.`)
    : '';
  const qualNote = nSamples > 1 ? ` Photoreal ${nSamples}× temporal supersampling.` : '';
  const baseNote = (note || `Shot "${label}" (${occ.shots.length} keyframes).`) + occNote + timeNote + dofNote + qualNote;

  // One-shot Auto-Polish Pipeline: if finishing color/FX/title/speed ramp was requested, grade & re-render automatically in Video Editor
  const ve = editorOf(ctx);
  const hasPost = postPipeline && (postPipeline.lut || postPipeline.effects?.length || postPipeline.speed || postPipeline.speedCurve || postPipeline.titleText);
  if (hasPost && ve?.importBlob && ve?.createTimelineFromMedia && ve?.renderTimelineBlob) {
    ctx?.progress?.('Grading & polishing in Video Editor…', 0.88);
    await stageDraftVideo(ctx, {
      blob: out.blob,
      label: `${label} (Raw)`,
      width: out.width || width,
      height: out.height || height,
      fps: out.fps || effFps,
      duration: out.duration || pathPlan.duration,
      mime: out.mime || 'video/webm',
      source: 'shoot-replace',
      status: 'Processing in Editor',
      shootSpec,
    });
    const applied = [];
    if (postPipeline.lut && COLOR_GRADE_RECIPES[postPipeline.lut]) {
      ve.setClipGrade(null, COLOR_GRADE_RECIPES[postPipeline.lut]);
      applied.push(COLOR_GRADE_RECIPES[postPipeline.lut].label);
    }
    if (postPipeline.speed || postPipeline.speedCurve) {
      ve.setClipSpeed(null, postPipeline.speed || 1, postPipeline.speedCurve || null);
      applied.push(postPipeline.speedCurve === 'heroSlowMo' ? 'Hero Speed-Ramp' : `${postPipeline.speed}× Speed`);
    }
    for (const fx of (postPipeline.effects || [])) {
      ve.addClipEffect(null, fx);
      applied.push(fx.name || fx.id);
    }
    if (postPipeline.titleText) {
      ve.addClipEffect(null, { id: 'fx_title', name: 'Title Overlay', cat: 'title', text: postPipeline.titleText, subtitle: postPipeline.subtitle || '' });
      applied.push(`Title "${postPipeline.titleText}"`);
    }
    const changes = [
      { what: 'Shot', from: '—', to: `${label} (${out.width || width}×${out.height || height})` },
      ...(applied.length ? [{ what: 'Editor Polish', from: 'raw', to: applied.join(' · ') }] : []),
    ];
    return renderEditorAndStage(ctx, ve, label, `${baseNote} Auto-polished in Video Editor: ${applied.join(', ')}.`, changes, shootSpec);
  }

  return stageDraftVideo(ctx, {
    blob: out.blob,
    label,
    width: out.width || width,
    height: out.height || height,
    fps: out.fps || effFps,
    duration: out.duration || pathPlan.duration,
    mime: out.mime || 'video/webm',
    source: 'shoot-replace',
    status: 'Draft Preview · Awaiting Approval',
    note: baseNote,
    shootSpec,
    changes: [{ what: 'Shot', from: '—', to: `${label} (${out.width || width}×${out.height || height}, ${(out.duration || pathPlan.duration).toFixed(1)}s${nSamples > 1 ? `, ${nSamples}× photoreal` : ''})` }],
  });
}

async function executeShootSpec(ctx, spec = {}) {
  ensure3DTab();
  const scen = ctx?.memory?.own?.scenarioSpec || {};
  const rprof = ctx?.memory?.own?.renderProfile || {};
  const s = {
    kind: 'hero',
    duration: scen.duration || 9,
    resolution: rprof.resolution || '720p',
    aspect: '16:9',
    fps: rprof.fps || 30,
    focal: null,
    azimuthDeg: 18,
    elevMul: 1,
    distMul: 1,
    sweepDeg: 360,
    camName: null,
    targetIds: Array.isArray(scen.targetIds) ? scen.targetIds : [],
    heroLabel: scen.heroLabel || '',
    timeOfDay: scen.timeOfDay || null,
    postPipeline: null,
    dof: !!rprof.dof,
    fstop: rprof.fstop || 2.8,
    focusDistStart: null,
    focusDistEnd: null,
    samplesPerFrame: rprof.samplesPerFrame || 1,
    quality: rprof.quality || 'standard',
    ...spec,
  };
  if ((!s.targetIds || !s.targetIds.length) && Array.isArray(scen.targetIds) && scen.targetIds.length) s.targetIds = scen.targetIds;
  if (!s.heroLabel && scen.heroLabel) s.heroLabel = scen.heroLabel;
  if (!s.timeOfDay && scen.timeOfDay) s.timeOfDay = scen.timeOfDay;
  if ((!spec.samplesPerFrame || spec.samplesPerFrame <= 1) && rprof.samplesPerFrame > 1) {
    s.samplesPerFrame = rprof.samplesPerFrame;
    s.quality = rprof.quality || 'photoreal';
  }
  const metrics = metricsForTargets(ctx, s.targetIds);
  const aspRatio = (CINEMA_ASPECTS[s.aspect] || CINEMA_ASPECTS['16:9']).ratio;
  const effRadius = Math.max(6, metrics.radius * (s.distMul || 1));
  const fov = s.focal ? focalToFovDeg(s.focal, 36, aspRatio) : 38;
  const v3 = view3dOf(ctx);

  let pathPlan;
  let label = '';
  let note = '';

  if (s.kind === 'streetDrive') {
    const roadPts = ctx?.mockRoadPoints || extractRoadSamplePoints(ctx?.THREE, v3?.world, metrics.center, Math.max(60, effRadius * 4));
    pathPlan = planStreetDrivePath({
      roadPoints: roadPts,
      center: metrics.center,
      size: metrics.size,
      radius: effRadius,
      minY: metrics.minY,
      azimuthDeg: s.azimuthDeg,
      fov,
      duration: Number(s.duration) || 8,
      obstacles: metrics.obstacles,
    });
    label = s.heroLabel ? `Street Drive-By · ${s.heroLabel}` : 'Street Drive-By Shot';
    note = `Shot smooth road-level tracking pass${roadPts.length >= 2 ? ` (${roadPts.length} road waypoints)` : ''}${s.heroLabel ? ` past "${s.heroLabel}"` : ''}.`;
  } else if (s.kind === 'rackFocus') {
    const dist = Math.max(6, effRadius * 1.45);
    const fStart = s.focusDistStart ?? Number((dist * 0.42).toFixed(2));
    const fEnd = s.focusDistEnd ?? Number(dist.toFixed(2));
    s.dof = true;
    s.fstop = s.fstop || 1.8;
    s.focusDistStart = fStart;
    s.focusDistEnd = fEnd;
    pathPlan = planDollyPath({
      center: [metrics.center[0], metrics.minY + Math.max(2, metrics.size[1] * 0.45), metrics.center[2]],
      radius: dist / 1.35,
      minY: metrics.minY,
      move: 'truckRight',
      azimuthDeg: s.azimuthDeg,
      elevationDeg: 10,
      lateralSpanMul: 0.45,
      fov: s.focal ? fov : focalToFovDeg(85, 36, aspRatio),
      duration: Number(s.duration) || 6,
      obstacles: metrics.obstacles,
    });
    label = s.heroLabel ? `Rack Focus ${fStart}m→${fEnd}m · ${s.heroLabel}` : `Rack Focus (${fStart}m → ${fEnd}m)`;
    note = `Shot shallow-depth-of-field f/${s.fstop} optical rack focus sweeping ${fStart}m → ${fEnd}m${s.heroLabel ? ` onto "${s.heroLabel}"` : ''}.`;
  } else if (s.kind === 'orbit') {
    pathPlan = planOrbitPath({
      center: metrics.center,
      radius: effRadius * 1.45,
      minY: metrics.minY,
      startAzimDeg: s.azimuthDeg,
      sweepDeg: s.sweepDeg || 360,
      elevationDeg: Math.max(2, Math.min(72, 18 * (s.elevMul || 1))),
      fov,
      tiltRise: metrics.size[1] * 0.25,
      duration: Number(s.duration) || 8,
      obstacles: metrics.obstacles,
    });
    label = s.heroLabel ? `Orbit ${s.sweepDeg || 360}° · ${s.heroLabel}` : `Orbit ${s.sweepDeg || 360}°`;
  } else {
    pathPlan = planHeroShowcasePath({
      center: metrics.center,
      size: [metrics.size[0], metrics.size[1] * (s.elevMul || 1), metrics.size[2]],
      radius: effRadius,
      minY: metrics.minY,
      startAzimDeg: s.azimuthDeg,
      fov: s.focal ? fov : 36,
      duration: Number(s.duration) || 9,
      obstacles: metrics.obstacles,
    });
    label = s.heroLabel ? `Cinematic Hero · ${s.heroLabel}` : 'Cinematic Hero Showcase';
    note = `Shot 3-beat cinematic showcase (low push-in → ${pathPlan.arcDeg}° sculpted arc → ascending crane reveal)${s.heroLabel ? ` focused on "${s.heroLabel}"` : ''}.`;
  }

  return shootTrajectory(ctx, {
    label,
    pathPlan,
    resolution: s.resolution,
    aspect: s.aspect,
    fps: s.fps,
    camName: s.camName,
    dof: s.dof,
    fstop: s.fstop,
    focusDistStart: s.focusDistStart,
    focusDistEnd: s.focusDistEnd,
    samplesPerFrame: s.samplesPerFrame,
    quality: s.quality,
    heroIds: s.targetIds,
    timeOfDay: s.timeOfDay,
    postPipeline: s.postPipeline,
    shootSpec: s,
    note,
  });
}

const CAM_WORDS_RX = /\b(camera|cameras|cam|cams|rig|rigs|lens|lenses|focal|mm|aperture|fstop|f\/\d|bokeh|dof|depth of field|sensor|super35|full ?frame|imax|anamorphic|frustum|passepartout|tilt[- ]shift|storyboard)\b/i;
const VID_WORDS_RX = /\b(video|videos|clip|clips|footage|movie|film|montage|reel|timelapse|time[- ]lapse|slow[- ]?mo|slow motion|timeline|timelines|editor|lut|teal\s*(?:&|and)?\s*orange|crossfade|cross[- ]?dissolve|dissolve|dip to black|fairlight|vertigo|dolly zoom|corkscrew|flythrough|fly[- ]?through|flyover|walkthrough|orbit video|crane shot|dolly shot)\b/i;

export const cinemaVideoSkills = [
  // =========================================================================
  // 1. CAMERA CREATION, FRAMING, LENS, OPTICS & STORYBOARD DIRECTING
  // =========================================================================
  {
    id: 'camera.create', name: 'Create physical cinema camera', cat: 'camera', anyAct: true,
    acts: ['create', 'add', 'place', 'set', 'make', 'generate'],
    summary: 'Creates a physical Render Studio camera with cinematic lens (14mm–200mm), sensor preset, aspect ratio, aperture/DoF, and intelligent framing around the scene or selection.',
    params: [
      { name: 'name', type: 'text', label: 'Camera name' },
      { name: 'archetype', type: 'choice', options: Object.keys(SHOT_ARCHETYPES), def: 'hero', label: 'Shot style' },
      { name: 'focal', type: 'number', label: 'Focal length (mm)' },
      { name: 'aspect', type: 'choice', options: Object.keys(CINEMA_ASPECTS), def: '16:9', label: 'Aspect ratio' },
      { name: 'sensor', type: 'choice', options: Object.keys(CINEMA_SENSORS), def: '35mm', label: 'Sensor preset' },
      { name: 'fstop', type: 'number', label: 'Aperture f-stop' },
    ],
    match(frame, ctx) {
      const t = lower(frame.text);
      if (!/\b(camera|cam|rig)\b/.test(t)) return null;
      if (/\b(storyboard|multi[- ]?cam|multiple cameras|all cameras|camera set|cameras around)\b/.test(t)) return null;
      if (/\b(shoot|record|film|video|orbit video|take a video)\b/.test(t)) return null;
      const explicitCreate = ['create', 'add', 'generate'].includes(frame.act) || /\b(create|new|spawn|add)\s+(?:a\s+|an\s+)?(?:\w+\s+)*(?:camera|rig)\b/.test(t);
      if (!explicitCreate) return null;
      if (/\b(lens|focal|sensor|dof|aperture|iso|shutter|kelvin)\b/.test(t) && /\b(?:camera|cam)\s*\d+\b/.test(t) && !/\b(create|new|spawn|add)\b/.test(t)) return null;
      const sp = parseSpecifiers(frame.text);
      const archetype = parseArchetype(frame.text);
      const targets = ctx?.targets ? ctx.targets(frame).ids : [];
      return {
        score: 2.05,
        args: { name: sp.named, archetype, focal: sp.focal, fov: sp.fov, aspect: sp.aspect || '16:9', sensor: sp.sensor || '35mm', fstop: sp.fstop, dof: sp.fstop != null && sp.fstop <= 3.5, targetIds: targets },
        sure: true,
        why: `Create a physical ${sp.focal ? sp.focal + 'mm ' : ''}studio camera (${SHOT_ARCHETYPES[archetype]?.label || archetype}).`,
      };
    },
    async run(args, ctx) {
      ensure3DTab();
      const rs = studioOf(ctx);
      if (!rs?.createCamera) return { ok: false, text: 'Render Studio is not ready yet (open the 3D tab once).' };
      const metrics = metricsForTargets(ctx, args.targetIds);
      const sensor = CINEMA_SENSORS[args.sensor || '35mm'] || CINEMA_SENSORS['35mm'];
      const asp = (CINEMA_ASPECTS[args.aspect || '16:9'] || CINEMA_ASPECTS['16:9']).ratio;
      const pose = computeFramingPose({
        ...metrics,
        archetype: args.archetype || 'hero',
        focal: args.focal || null,
        fov: args.fov || null,
        aspect: asp,
        sensorWidth: sensor.width,
      });
      const cam = rs.createCamera({
        name: args.name || `${pose.label} ${Math.round(pose.focal)}mm`,
        pos: pose.pos,
        target: pose.target,
        focal: pose.focal,
        fov: pose.fov,
        sensorPreset: args.sensor || '35mm',
        aspect: args.aspect || '16:9',
        fstop: args.fstop || pose.fstop,
        dof: args.dof != null ? !!args.dof : pose.dof,
        focusDist: pose.focusDist,
        autoVerticalTilt: pose.autoVerticalTilt,
      });
      if (ctx?.memory?.own) ctx.memory.own.activeStudioCameraId = cam.id;
      return {
        text: `Created studio camera "${cam.name}" (${cam.focal}mm, FOV ${cam.fov}°, ${cam.aspect}, focus ${cam.focusDist}m${cam.dof ? `, DoF f/${cam.fstop}` : ''}).`,
        changes: [{ what: 'Studio Camera', from: '—', to: `${cam.name} (${cam.focal}mm)` }],
        value: cam,
        undo: () => rs.deleteCamera?.(cam.id),
      };
    },
  },

  {
    id: 'camera.storyboard', name: 'Create multi-camera storyboard rig set', cat: 'camera', anyAct: true,
    acts: ['create', 'generate', 'set', 'make', 'build', 'add'],
    summary: 'Generates a coordinated set of 3–5 physical studio cameras (Establishing, Hero, Low Angle, Detail 85mm Bokeh, Aerial) framed around the scene or selection.',
    params: [{ name: 'style', type: 'choice', options: ['architectural', 'commercial', 'social'], def: 'architectural', label: 'Storyboard style' }],
    match(frame, ctx) {
      const t = lower(frame.text);
      if (/\b(video|shoot|record|film|tour|reel|montage|sequence)\b/.test(t)) return null;
      if (!/\b(storyboard|multi[- ]?cam|multiple cameras|camera set|shot list|camera setup|cameras around|coverage cameras)\b/.test(t)) return null;
      const style = /\b(social|vertical|reel|9:16)\b/.test(t) ? 'social' : /\b(commercial|ad|promo)\b/.test(t) ? 'commercial' : 'architectural';
      const targets = ctx?.targets ? ctx.targets(frame).ids : [];
      return { score: 2.15, args: { style, targetIds: targets }, sure: true, why: `Generate a ${style} multi-camera storyboard around the scene.` };
    },
    async run(args, ctx) {
      ensure3DTab();
      const rs = studioOf(ctx);
      if (!rs?.createCamera) return { ok: false, text: 'Render Studio is not ready yet (open the 3D tab once).' };
      const metrics = metricsForTargets(ctx, args.targetIds);
      const specs = planStoryboardRigs(metrics, args.style || 'architectural');
      const created = [];
      for (const sp of specs) {
        const cam = rs.createCamera(sp);
        if (cam) created.push(cam);
      }
      return {
        text: `Set up ${created.length} ${args.style || 'architectural'} storyboard cameras:\n` + created.map(c => `• ${c.name} (${c.focal}mm, ${c.aspect}${c.dof ? `, f/${c.fstop}` : ''})`).join('\n'),
        changes: [{ what: 'Storyboard Rigs', from: '—', to: `${created.length} studio cameras` }],
        value: created.map(c => c.id),
        undo: () => { for (const c of created) rs.deleteCamera?.(c.id); },
      };
    },
  },

  {
    id: 'camera.duplicate', name: 'Duplicate studio camera', cat: 'camera', anyAct: true,
    acts: ['duplicate', 'create', 'make'],
    summary: 'Duplicates an existing Render Studio camera rig so you can build alternate angles cleanly.',
    params: [{ name: 'camera', type: 'text', label: 'Camera' }],
    match(frame) {
      const t = lower(frame.text);
      if (!/\b(camera|cam)\b/.test(t) || !['duplicate', 'copy', 'clone'].includes(frame.act) && !/\b(duplicate|clone|copy)\b/.test(t)) return null;
      const sp = parseSpecifiers(frame.text);
      return { score: 1.95, args: { camera: sp.camRef || sp.named }, sure: true };
    },
    async run(args, ctx) {
      const rs = studioOf(ctx);
      if (!rs?.duplicateCamera) return { ok: false, text: 'Render Studio is not ready yet.' };
      const cam = rs.duplicateCamera(args.camera);
      if (!cam) return { ok: false, text: 'No studio camera found to duplicate. Create one first.' };
      return {
        text: `Duplicated camera as "${cam.name}".`,
        changes: [{ what: 'Camera Copy', from: args.camera || 'Active camera', to: cam.name }],
        undo: () => rs.deleteCamera?.(cam.id),
      };
    },
  },

  {
    id: 'camera.aim', name: 'Aim / target camera', cat: 'camera', anyAct: true,
    acts: ['aim', 'look', 'rotate', 'frame', 'set'],
    summary: 'Aims a studio camera or the active 3D viewport camera directly at a named object, selection, or world point.',
    params: [{ name: 'camera', type: 'text', label: 'Camera' }],
    match(frame, ctx) {
      const t = lower(frame.text);
      if (!/\b(aim|point|target|look)\b/.test(t) || !/\b(camera|cam)\b/.test(t)) return null;
      const sp = parseSpecifiers(frame.text);
      const targets = ctx?.targets ? ctx.targets(frame).ids : [];
      return { score: 1.9, args: { camera: sp.camRef, targetIds: targets }, sure: true };
    },
    async run(args, ctx) {
      const rs = studioOf(ctx), v3 = view3dOf(ctx);
      const metrics = metricsForTargets(ctx, args.targetIds);
      const targetPt = metrics.center;
      const cam = rs?.getCamera?.(args.camera);
      if (cam && rs?.setCameraPose) {
        const prevQuat = [...cam.quat];
        rs.setCameraPose(cam.id, { target: targetPt });
        return {
          text: `Aimed "${cam.name}" at [${targetPt.map(n => n.toFixed(1)).join(', ')}].`,
          changes: [{ what: `${cam.name} target`, from: 'previous', to: `[${targetPt.map(n => n.toFixed(1)).join(', ')}]` }],
          undo: () => rs.setCameraPose(cam.id, { quat: prevQuat }),
        };
      }
      if (v3?.setPose && v3?.camera && v3?.controls) {
        const p0 = v3.camera.position.toArray(), t0 = v3.controls.target.toArray();
        v3.setPose(p0, targetPt);
        return { text: `Aimed viewport camera at [${targetPt.map(n => n.toFixed(1)).join(', ')}].`, undo: () => v3.setPose(p0, t0) };
      }
      return { ok: false, text: 'No active camera available to aim.' };
    },
  },

  {
    id: 'camera.move', name: 'Cinematic camera rig move (dolly/truck/pedestal/pan/tilt/roll)', cat: 'camera', anyAct: true,
    acts: ['move', 'dolly', 'crane', 'rotate', 'turn', 'raise', 'lower', 'adjust', 'change'],
    summary: 'Moves a studio or viewport camera with real cinema rig axes: dolly push/pull, lateral truck left/right, vertical pedestal/boom up/down, pan, tilt, or Dutch roll.',
    params: [
      { name: 'move', type: 'choice', options: ['dollyIn', 'dollyOut', 'truckLeft', 'truckRight', 'pedestalUp', 'pedestalDown', 'panLeft', 'panRight', 'tiltUp', 'tiltDown', 'roll'], label: 'Rig move' },
      { name: 'amount', type: 'number', label: 'Distance (m) or Angle (°)', def: 4 },
      { name: 'camera', type: 'text', label: 'Camera' },
    ],
    match(frame) {
      const t = lower(frame.text);
      if (/\b(video|shoot|record|film|clip|footage)\b/.test(t)) return null;
      const hasMoveWord = /\b(dolly|push in|pull out|truck|pedestal|boom|crane|pan|tilt|dutch roll|roll camera)\b/.test(t);
      if (!hasMoveWord) return null;
      if (!/\b(camera|cam|view|shot|lens)\b/.test(t) && !/\b(dolly|truck|pedestal|pan|dutch roll)\b/.test(t)) return null;
      const sp = parseSpecifiers(frame.text);
      const val = frame.values?.find(v => !v.unit || v.unit === 'm' || v.unit === 'angle')?.num ?? 4;
      let move = 'dollyIn';
      if (/\b(pull out|dolly out|back)\b/.test(t)) move = 'dollyOut';
      else if (/\btruck\b.*\bleft\b|\bleft\b.*\btruck\b/.test(t)) move = 'truckLeft';
      else if (/\btruck\b/.test(t)) move = 'truckRight';
      else if (/\b(pedestal|boom|crane)\b.*\bdown\b/.test(t)) move = 'pedestalDown';
      else if (/\b(pedestal|boom|crane)\b/.test(t)) move = 'pedestalUp';
      else if (/\bpan\b.*\bleft\b/.test(t)) move = 'panLeft';
      else if (/\bpan\b/.test(t)) move = 'panRight';
      else if (/\btilt\b.*\bdown\b/.test(t)) move = 'tiltDown';
      else if (/\btilt\b/.test(t)) move = 'tiltUp';
      else if (/\b(dutch|roll)\b/.test(t)) move = 'roll';
      return { score: 1.9, args: { move, amount: val, camera: sp.camRef }, sure: true };
    },
    async run(args, ctx) {
      const rs = studioOf(ctx), v3 = view3dOf(ctx), THREE = ctx?.THREE;
      const camData = args.camera ? rs?.getCamera?.(args.camera) : null;
      const amt = Number(args.amount) || 4;

      if (camData && rs?.setCameraPose && THREE) {
        const prevPos = [...camData.pos], prevQuat = [...camData.quat];
        const q = new THREE.Quaternion(...camData.quat).normalize();
        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
        const up = new THREE.Vector3(0, 1, 0);
        const pos = new THREE.Vector3(...camData.pos);
        if (args.move === 'dollyIn') pos.addScaledVector(fwd, amt);
        else if (args.move === 'dollyOut') pos.addScaledVector(fwd, -amt);
        else if (args.move === 'truckRight') pos.addScaledVector(right, amt);
        else if (args.move === 'truckLeft') pos.addScaledVector(right, -amt);
        else if (args.move === 'pedestalUp') pos.addScaledVector(up, amt);
        else if (args.move === 'pedestalDown') pos.addScaledVector(up, -amt);
        else if (args.move === 'panLeft' || args.move === 'panRight') {
          const deg = (args.move === 'panLeft' ? 1 : -1) * amt;
          q.premultiply(new THREE.Quaternion().setFromAxisAngle(up, THREE.MathUtils.degToRad(deg)));
        } else if (args.move === 'tiltUp' || args.move === 'tiltDown') {
          const deg = (args.move === 'tiltUp' ? 1 : -1) * amt;
          q.premultiply(new THREE.Quaternion().setFromAxisAngle(right, THREE.MathUtils.degToRad(deg)));
        } else if (args.move === 'roll') {
          q.premultiply(new THREE.Quaternion().setFromAxisAngle(fwd, THREE.MathUtils.degToRad(amt)));
        }
        rs.setCameraPose(camData.id, { pos: pos.toArray(), quat: q.toArray() });
        return {
          text: `Executed ${args.move} (${amt}) on "${camData.name}".`,
          changes: [{ what: camData.name, from: prevPos.map(n => n.toFixed(1)).join(','), to: pos.toArray().map(n => n.toFixed(1)).join(',') }],
          undo: () => rs.setCameraPose(camData.id, { pos: prevPos, quat: prevQuat }),
        };
      }

      if (v3?.camera && v3?.controls && THREE) {
        const p0 = v3.camera.position.toArray(), t0 = v3.controls.target.toArray();
        const pos = new THREE.Vector3(...p0), tgt = new THREE.Vector3(...t0);
        const fwd = tgt.clone().sub(pos).normalize();
        const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
        if (args.move === 'dollyIn') pos.addScaledVector(fwd, amt);
        else if (args.move === 'dollyOut') pos.addScaledVector(fwd, -amt);
        else if (args.move === 'truckRight') { pos.addScaledVector(right, amt); tgt.addScaledVector(right, amt); }
        else if (args.move === 'truckLeft') { pos.addScaledVector(right, -amt); tgt.addScaledVector(right, -amt); }
        else if (args.move === 'pedestalUp') { pos.y += amt; tgt.y += amt; }
        else if (args.move === 'pedestalDown') { pos.y -= amt; tgt.y -= amt; }
        else if (args.move === 'panLeft' || args.move === 'panRight') {
          const deg = (args.move === 'panLeft' ? 1 : -1) * amt;
          const rel = tgt.clone().sub(pos).applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(deg));
          tgt.copy(pos).add(rel);
        } else if (args.move === 'tiltUp' || args.move === 'tiltDown') {
          const deg = (args.move === 'tiltUp' ? 1 : -1) * amt;
          const rel = tgt.clone().sub(pos).applyAxisAngle(right, THREE.MathUtils.degToRad(deg));
          tgt.copy(pos).add(rel);
        }
        v3.setPose?.(pos.toArray(), tgt.toArray(), v3.camera.fov, args.move === 'roll' ? amt : 0);
        return { text: `Moved camera (${args.move}, ${amt}).`, undo: () => v3.setPose?.(p0, t0) };
      }
      return { ok: false, text: 'Open the 3D view first to move the camera.' };
    },
  },

  {
    id: 'camera.lens', name: 'Set cinema lens, sensor & aspect', cat: 'camera', anyAct: true,
    acts: ['set', 'change', 'make', 'adjust', 'switch', 'use', 'enable', 'disable'],
    summary: 'Configures focal length (mm), FOV, cinema sensor (35mm/Super35/IMAX), aspect ratio (16:9, 21:9, 9:16), 2-point vertical tilt shift, or orthographic mode on a studio camera.',
    params: [
      { name: 'camera', type: 'text', label: 'Camera' },
      { name: 'focal', type: 'number', label: 'Focal (mm)' },
      { name: 'sensor', type: 'choice', options: Object.keys(CINEMA_SENSORS), label: 'Sensor' },
      { name: 'aspect', type: 'choice', options: Object.keys(CINEMA_ASPECTS), label: 'Aspect' },
      { name: 'shiftY', type: 'number', label: 'Vertical lens shift (%)' },
    ],
    match(frame) {
      const t = lower(frame.text);
      if (/\b(video|clip|timeline|render|shoot|record)\b/.test(t)) return null;
      const sp = parseSpecifiers(frame.text);
      const hasVertical = /\b(vertical tilt|tilt[- ]?shift|2[- ]?point|lens shift)\b/.test(t);
      if (!sp.focal && !sp.sensor && !hasVertical && !(sp.aspect && /\bcamera\b/.test(t))) return null;
      return {
        score: 1.95,
        args: {
          camera: sp.camRef,
          focal: sp.focal,
          fov: sp.fov,
          sensor: sp.sensor,
          aspect: sp.aspect,
          autoVerticalTilt: /\b(vertical tilt|2[- ]?point)\b/.test(t) ? !(frame.act === 'disable' || frame.onoff === false) : undefined,
        },
        sure: true,
      };
    },
    async run(args, ctx) {
      const rs = studioOf(ctx);
      if (!rs?.getCamera) {
        const v3 = view3dOf(ctx);
        if (v3?.camera && args.focal) {
          const prevFov = v3.camera.fov;
          const nextFov = focalToFovDeg(args.focal, 36, v3.camera.aspect || 16 / 9);
          v3.camera.fov = nextFov; v3.camera.updateProjectionMatrix(); v3.invalidate?.();
          return { text: `Set viewport lens to ${args.focal}mm (${nextFov.toFixed(1)}° FOV).`, undo: () => { v3.camera.fov = prevFov; v3.camera.updateProjectionMatrix(); } };
        }
        return { ok: false, text: 'No studio camera found.' };
      }
      let cam = rs.getCamera(args.camera)
        || (ctx?.memory?.own?.activeStudioCameraId ? rs.getCamera(ctx.memory.own.activeStudioCameraId) : null)
        || rs.getCameras?.()[0]
        || rs.createCamera({});
      const prev = { focal: cam.focal, fov: cam.fov, sensorPreset: cam.sensorPreset, aspect: cam.aspect, autoVerticalTilt: cam.autoVerticalTilt };
      const patch = {};
      if (args.focal != null) patch.focal = args.focal;
      if (args.fov != null) patch.fov = args.fov;
      if (args.sensor) patch.sensorPreset = args.sensor;
      if (args.aspect) patch.aspect = args.aspect;
      if (args.autoVerticalTilt !== undefined) patch.autoVerticalTilt = args.autoVerticalTilt;
      const updated = rs.updateCamera(cam.id, patch);
      return {
        text: `Updated "${updated.name}": ${updated.focal}mm (${updated.fov}° FOV), sensor ${updated.sensorPreset}, aspect ${updated.aspect}${updated.autoVerticalTilt ? ', 2-point tilt lock ON' : ''}.`,
        changes: [{ what: updated.name, from: `${prev.focal}mm · ${prev.aspect}`, to: `${updated.focal}mm · ${updated.aspect}` }],
        undo: () => rs.updateCamera(cam.id, prev),
      };
    },
  },

  {
    id: 'camera.dof', name: 'Depth of Field & Bokeh control', cat: 'camera', anyAct: true,
    acts: ['set', 'change', 'make', 'enable', 'disable', 'adjust'],
    summary: 'Sets cinema aperture f-stop (f/1.4–f/16), focus distance (or focuses on selected objects), bokeh blade count, and computes hyperfocal/near/far focus bounds.',
    params: [{ name: 'camera', type: 'text', label: 'Camera' }, { name: 'fstop', type: 'number', label: 'f-stop' }, { name: 'focusDist', type: 'number', label: 'Focus distance (m)' }, { name: 'dof', type: 'bool', label: 'Enable DoF', def: true }],
    match(frame, ctx) {
      const t = lower(frame.text);
      if (!/\b(dof|depth of field|bokeh|aperture|f\/?\d|shallow focus|deep focus|rack focus|focus distance|blades)\b/.test(t)) return null;
      const sp = parseSpecifiers(frame.text);
      const distM = /\b(?:at|distance|focus)\s*(\d+(?:\.\d+)?)\s*m\b/.exec(t);
      const fstop = sp.fstop || (/\bshallow\b/.test(t) ? 1.8 : /\bdeep\b/.test(t) ? 11 : 2.8);
      const off = frame.act === 'disable' || frame.onoff === false || /\boff\b/.test(t);
      const targets = ctx?.targets ? ctx.targets(frame).ids : [];
      return { score: 2.0, args: { camera: sp.camRef, fstop, focusDist: distM ? Number(distM[1]) : null, dof: !off, targetIds: targets }, sure: true };
    },
    async run(args, ctx) {
      const rs = studioOf(ctx);
      if (!rs?.getCamera) return { ok: false, text: 'Open the 3D tab first to configure camera Depth of Field.' };
      let cam = rs.getCamera(args.camera);
      if (!cam) cam = rs.createCamera({});
      let focusDist = args.focusDist;
      if (!focusDist && args.targetIds?.length) {
        const m = metricsForTargets(ctx, args.targetIds);
        focusDist = Number(vLen(vSub(cam.pos, m.center)).toFixed(2));
      }
      const prev = { dof: cam.dof, fstop: cam.fstop, focusDist: cam.focusDist };
      const updated = rs.updateCamera(cam.id, { dof: args.dof !== false, fstop: args.fstop || cam.fstop, ...(focusDist ? { focusDist } : {}) });
      const metrics = computeDofMetrics({ focalMm: updated.focal, fstop: updated.fstop, focusDistM: updated.focusDist, sensorKey: updated.sensorPreset });
      return {
        text: updated.dof
          ? `DoF enabled on "${updated.name}": f/${updated.fstop} focused at ${updated.focusDist}m (sharp zone ${metrics.nearM}m – ${metrics.farM === Infinity ? '∞' : metrics.farM + 'm'}, hyperfocal ${metrics.hyperfocalM}m).`
          : `Depth of Field turned off on "${updated.name}".`,
        changes: [{ what: `${updated.name} DoF`, from: prev.dof ? `f/${prev.fstop}` : 'off', to: updated.dof ? `f/${updated.fstop} @ ${updated.focusDist}m` : 'off' }],
        undo: () => rs.updateCamera(cam.id, prev),
      };
    },
  },

  {
    id: 'camera.exposure', name: 'Camera exposure, ISO, white balance & shutter', cat: 'camera', anyAct: true,
    acts: ['set', 'change', 'increase', 'decrease', 'adjust', 'enable', 'disable'],
    summary: 'Tunes physical exposure (EV), ISO, Kelvin white balance (2500K–10000K), shutter angle/speed, and optical vignetting on a studio camera.',
    match(frame) {
      const t = lower(frame.text);
      if (/\b(video|clip|timeline|render)\b/.test(t) || !/\b(camera|cam|iso|shutter|kelvin|ev)\b/.test(t)) return null;
      if (!/\b(exposure|iso|white balance|kelvin|shutter|vignette)\b/.test(t)) return null;
      const sp = parseSpecifiers(frame.text);
      const isoM = /\biso\s*(\d{2,5})\b/.exec(t);
      const wbM = /\b(\d{4,5})\s*k\b/.exec(t);
      const evM = /\b([+-]?\d+(?:\.\d+)?)\s*ev\b/.exec(t);
      const shM = /\b(1\/\d+)\b/.exec(t);
      return {
        score: 1.85,
        args: { camera: sp.camRef, iso: isoM ? Number(isoM[1]) : null, whiteBalance: wbM ? Number(wbM[1]) : null, exposure: evM ? Number(evM[1]) : null, shutter: shM ? shM[1] : null },
        sure: true,
      };
    },
    async run(args, ctx) {
      const rs = studioOf(ctx);
      if (!rs?.getCamera) return { ok: false, text: 'Open the 3D tab first.' };
      const cam = rs.getCamera(args.camera) || rs.createCamera({});
      const prev = { exposure: cam.exposure, iso: cam.iso, whiteBalance: cam.whiteBalance, shutter: cam.shutter };
      const patch = {};
      if (args.iso != null) patch.iso = args.iso;
      if (args.whiteBalance != null) patch.whiteBalance = args.whiteBalance;
      if (args.exposure != null) patch.exposure = args.exposure;
      if (args.shutter != null) patch.shutter = args.shutter;
      const updated = rs.updateCamera(cam.id, patch);
      return {
        text: `Updated "${updated.name}" exposure: ${updated.exposure} EV, ISO ${updated.iso}, ${updated.whiteBalance}K, shutter ${updated.shutter}.`,
        undo: () => rs.updateCamera(cam.id, prev),
      };
    },
  },

  {
    id: 'camera.lookthrough', name: 'Look through / exit studio camera', cat: 'camera', anyAct: true,
    acts: ['enter', 'switch', 'look', 'go', 'view', 'open', 'stop', 'close', 'exit'],
    summary: 'Switches the 3D viewport to look through any named Render Studio camera, or exits back to free viewport navigation.',
    params: [{ name: 'camera', type: 'text', label: 'Camera name or exit' }],
    match(frame) {
      const t = lower(frame.text);
      if (!/\b(camera|cam)\b/.test(t)) return null;
      if (!['enter', 'switch', 'stop', 'close', 'exit'].includes(frame.act) && !/\b(look through|switch to|enter|view through|exit)\b/.test(t)) return null;
      const exit = /\b(exit|leave|free camera|viewport)\b/.test(t) || frame.act === 'stop' || frame.act === 'exit';
      const sp = parseSpecifiers(frame.text);
      return { score: 2.0, args: { camera: exit ? 'exit' : sp.camRef || sp.named }, sure: true };
    },
    async run(args, ctx) {
      ensure3DTab();
      const rs = studioOf(ctx);
      if (!rs?.enterCameraView) return { ok: false, text: 'Render Studio is not active.' };
      if (args.camera === 'exit') {
        rs.exitCameraView?.();
        return { text: 'Exited studio camera view — back to free viewport.' };
      }
      const cam = rs.enterCameraView(args.camera);
      if (!cam) return { ok: false, text: 'Could not find that studio camera. Say "list cameras" to see available cameras.' };
      return { text: `Now looking through "${cam.name}" (${cam.focal}mm, ${cam.aspect}).`, undo: () => rs.exitCameraView?.() };
    },
  },

  {
    id: 'camera.rig.presets', name: 'Frame shot with cinematic camera preset', cat: 'camera', anyAct: true,
    acts: ['frame', 'set', 'make', 'look', 'go', 'create'],
    summary: 'Frames the current camera or studio camera using classic film shot archetypes: establishing wide, hero 3/4, low-angle, worm\'s-eye, street-level, telephoto detail, or symmetric 2-point architectural front.',
    match(frame, ctx) {
      const t = lower(frame.text);
      if (/\b(video|shoot|record|clip)\b/.test(t)) return null;
      if (!/\b(establish|worm'?s?[- ]?eye|low[- ]?angle|street[- ]?level|eye[- ]?level|detail shot|hero angle|symmetric|two[- ]?point)\b/.test(t)) return null;
      const archetype = parseArchetype(frame.text);
      const sp = parseSpecifiers(frame.text);
      const targets = ctx?.targets ? ctx.targets(frame).ids : [];
      return { score: 1.85, args: { archetype, focal: sp.focal, camera: sp.camRef, targetIds: targets }, sure: true };
    },
    async run(args, ctx) {
      ensure3DTab();
      const rs = studioOf(ctx), v3 = view3dOf(ctx);
      const metrics = metricsForTargets(ctx, args.targetIds);
      const pose = computeFramingPose({ ...metrics, archetype: args.archetype, focal: args.focal });
      const cam = args.camera && rs?.getCamera?.(args.camera);
      if (cam && rs?.updateCamera) {
        const prev = { pos: [...cam.pos], quat: [...cam.quat], focal: cam.focal, fov: cam.fov };
        rs.updateCamera(cam.id, { pos: pose.pos, target: pose.target, focal: pose.focal, fstop: pose.fstop, dof: pose.dof, autoVerticalTilt: pose.autoVerticalTilt });
        return { text: `Framed "${cam.name}" as ${pose.label} (${pose.focal}mm).`, undo: () => rs.updateCamera(cam.id, prev) };
      }
      if (v3?.setPose && v3?.camera && v3?.controls) {
        const p0 = v3.camera.position.toArray(), t0 = v3.controls.target.toArray(), f0 = v3.camera.fov;
        v3.setPose(pose.pos, pose.target, pose.fov);
        return { text: `Framed viewport as ${pose.label} (${pose.focal}mm, ${pose.fov}° FOV).`, undo: () => v3.setPose(p0, t0, f0) };
      }
      return { ok: false, text: 'Open the 3D view first.' };
    },
  },

  {
    id: 'camera.view.save', name: 'Save or list studio cameras & views', cat: 'camera', anyAct: true,
    acts: ['save', 'store', 'create', 'list', 'show'],
    summary: 'Saves the current camera angle as a named Camera View preset or lists all studio cameras and saved views.',
    match(frame) {
      const t = lower(frame.text);
      if (!/\b(camera|cameras|views?|shot)\b/.test(t) || /\b(video|render|scene|project|content|pc)\b/.test(t)) return null;
      if (['list', 'show'].includes(frame.act) && /\b(cameras|views)\b/.test(t)) return { score: 1.9, args: { mode: 'list' }, sure: true };
      if (/\b(save|store)\b.*\b(camera view|view|shot|angle)\b/.test(t)) {
        const sp = parseSpecifiers(frame.text);
        return { score: 1.85, args: { mode: 'save', name: sp.named }, sure: true };
      }
      return null;
    },
    async run(args, ctx) {
      const rs = studioOf(ctx), v3 = view3dOf(ctx), sp = v3?.shotsPanel;
      if (args.mode === 'list') {
        const cams = rs?.getCameras?.() || [];
        const views = sp?.list?.() || [];
        const lines = [];
        if (cams.length) lines.push(`Studio Cameras (${cams.length}):\n` + cams.map(c => `• ${c.name} — ${c.focal}mm (${c.aspect}${c.dof ? `, f/${c.fstop}` : ''})`).join('\n'));
        if (views.length) lines.push(`Saved Views (${views.length}):\n` + views.map((v, i) => `• ${v.name || `View ${i + 1}`} (${Math.round(v.fov || 45)}°)`).join('\n'));
        return { text: lines.join('\n\n') || 'No studio cameras or saved views yet. Say "create a 35mm camera" or "create storyboard cameras".', answer: true };
      }
      if (sp?.addCurrentView) {
        const view = sp.addCurrentView(args.name || undefined);
        return { text: `Saved current camera angle as "${view?.name || args.name || 'Saved View'}".` };
      }
      return { ok: false, text: 'Open the 3D tab first to save camera views.' };
    },
  },

  // =========================================================================
  // 2. CHOREOGRAPHED VIDEO SHOOTING (STAGES IN CHAT FOR REVIEW -> APPROVAL)
  // =========================================================================
  {
    id: 'video.shoot.orbit', name: 'Shoot 360° / arc orbit video', cat: 'video', anyAct: true,
    acts: ['record', 'capture', 'create', 'make', 'orbit', 'run', 'take'],
    summary: 'Shoots a smooth orbital video (360°, 180°, or arc) around the scene or selection and presents it in chat for review before saving.',
    params: [
      { name: 'sweepDeg', type: 'number', label: 'Orbit angle (°)', def: 360 },
      { name: 'duration', type: 'number', label: 'Duration (sec)', def: 8 },
      { name: 'elevationDeg', type: 'number', label: 'Elevation (°)', def: 18 },
      { name: 'resolution', type: 'choice', options: ['720p', '1080p', '1440p', '4k'], def: '720p', label: 'Resolution' },
    ],
    match(frame, ctx) {
      const t = lower(frame.text);
      const wantsVideo = /\b(video|clip|footage|film|record|shoot|movie|reel)\b/.test(t) || ['record', 'capture'].includes(frame.act);
      if (!wantsVideo || !/\b(orbit(?:s|ing|ed)?|turntable|around|360|180|circle|arc)\b/.test(t)) return null;
      const sp = parseSpecifiers(frame.text);
      const sweep = /\b180\b/.test(t) ? 180 : /\b90\b/.test(t) ? 90 : /\barc\b/.test(t) ? 120 : 360;
      const hero = resolveHeroTargets(frame, ctx);
      return {
        score: 2.15,
        args: { sweepDeg: sweep, duration: sp.duration || 8, resolution: sp.res || '720p', aspect: sp.aspect || '16:9', fps: sp.fps || 30, camera: sp.camRef, focal: sp.focal, targetIds: hero.ids, heroLabel: hero.label },
        sure: true,
        why: `Shoot a ${sweep}° cinematic orbit video${hero.label ? ` around ${hero.label}` : ''} (${sp.res || '720p'}) for chat review.`,
      };
    },
    async run(args, ctx) {
      ensure3DTab();
      const metrics = metricsForTargets(ctx, args.targetIds);
      const fov = args.focal ? focalToFovDeg(args.focal, 36, 16 / 9) : 40;
      const pathPlan = planOrbitPath({
        center: metrics.center,
        radius: Math.max(8, metrics.radius * 1.45),
        minY: metrics.minY,
        sweepDeg: Number(args.sweepDeg) || 360,
        elevationDeg: Number(args.elevationDeg) || 18,
        fov,
        tiltRise: metrics.size[1] * 0.25,
        duration: Number(args.duration) || 8,
        obstacles: metrics.obstacles,
      });
      return shootTrajectory(ctx, {
        label: args.heroLabel ? `Orbit ${args.sweepDeg || 360}° · ${args.heroLabel}` : `Orbit ${args.sweepDeg || 360}°`,
        pathPlan,
        resolution: args.resolution || '720p',
        aspect: args.aspect || '16:9',
        fps: args.fps || 30,
        camName: args.camera,
      });
    },
  },

  {
    id: 'video.shoot.dolly', name: 'Shoot dolly / truck / pedestal video', cat: 'video', anyAct: true,
    acts: ['record', 'capture', 'dolly', 'create', 'make', 'take'],
    summary: 'Shoots a stabilized dolly push-in, pull-out, lateral truck pass, or pedestal rise/descent video and stages it in chat for approval.',
    match(frame, ctx) {
      const t = lower(frame.text);
      const wantsVideo = /\b(video|clip|footage|shot|film|record|shoot|movie)\b/.test(t) || ['record', 'dolly'].includes(frame.act);
      if (!wantsVideo) return null;
      if (/\b(dolly zoom|vertigo)\b/.test(t)) return null;
      if (!/\b(dolly|push[- ]?in|pull[- ]?out|truck|pedestal|tracking shot|slider)\b/.test(t)) return null;
      const sp = parseSpecifiers(frame.text);
      let move = 'pushIn';
      if (/\bpull[- ]?out\b|\bback\b/.test(t)) move = 'pullOut';
      else if (/\btruck\b.*\bleft\b/.test(t)) move = 'truckLeft';
      else if (/\btruck\b|\bslider\b|\btracking\b/.test(t)) move = 'truckRight';
      else if (/\bpedestal\b.*\bdown\b/.test(t)) move = 'pedestalDown';
      else if (/\bpedestal\b/.test(t)) move = 'pedestalUp';
      const hero = resolveHeroTargets(frame, ctx);
      return { score: 2.1, args: { move, duration: sp.duration || 6, resolution: sp.res || '720p', aspect: sp.aspect || '16:9', fps: sp.fps || 30, camera: sp.camRef, focal: sp.focal, targetIds: hero.ids, heroLabel: hero.label }, sure: true };
    },
    async run(args, ctx) {
      ensure3DTab();
      const metrics = metricsForTargets(ctx, args.targetIds);
      const fov = args.focal ? focalToFovDeg(args.focal, 36, 16 / 9) : 38;
      const pathPlan = planDollyPath({
        center: metrics.center,
        radius: Math.max(8, metrics.radius),
        minY: metrics.minY,
        move: args.move || 'pushIn',
        fov,
        duration: Number(args.duration) || 6,
        obstacles: metrics.obstacles,
      });
      return shootTrajectory(ctx, { label: args.heroLabel ? `Dolly (${args.move || 'pushIn'}) · ${args.heroLabel}` : `Dolly (${args.move || 'pushIn'})`, pathPlan, resolution: args.resolution || '720p', aspect: args.aspect || '16:9', fps: args.fps || 30, camName: args.camera });
    },
  },

  {
    id: 'video.shoot.crane', name: 'Shoot crane / jib reveal video', cat: 'video', anyAct: true,
    acts: ['record', 'capture', 'crane', 'create', 'make', 'take'],
    summary: 'Shoots a dramatic cinema crane / jib boom reveal rising from street-level up to an elevated architectural vista.',
    match(frame, ctx) {
      const t = lower(frame.text);
      if (!/\b(crane|jib|boom)\b/.test(t)) return null;
      if (!/\b(video|clip|shot|film|record|shoot|reveal|sweep)\b/.test(t) && frame.act !== 'crane') return null;
      const sp = parseSpecifiers(frame.text);
      const direction = /\bdown|descend|drop\b/.test(t) ? 'down' : 'up';
      const hero = resolveHeroTargets(frame, ctx);
      return { score: 2.1, args: { direction, duration: sp.duration || 7, resolution: sp.res || '720p', aspect: sp.aspect || '16:9', fps: sp.fps || 30, camera: sp.camRef, targetIds: hero.ids, heroLabel: hero.label }, sure: true };
    },
    async run(args, ctx) {
      ensure3DTab();
      const metrics = metricsForTargets(ctx, args.targetIds);
      const pathPlan = planCranePath({
        center: metrics.center,
        radius: Math.max(8, metrics.radius),
        minY: metrics.minY,
        direction: args.direction || 'up',
        duration: Number(args.duration) || 7,
        obstacles: metrics.obstacles,
      });
      return shootTrajectory(ctx, { label: `Crane ${args.direction === 'down' ? 'Descent' : 'Reveal'}${args.heroLabel ? ` · ${args.heroLabel}` : ''}`, pathPlan, resolution: args.resolution || '720p', aspect: args.aspect || '16:9', fps: args.fps || 30, camName: args.camera });
    },
  },

  {
    id: 'video.shoot.spiral', name: 'Shoot spiral / corkscrew reveal video', cat: 'video', anyAct: true,
    acts: ['record', 'capture', 'create', 'make', 'take'],
    summary: 'Shoots a rising helical corkscrew reveal orbiting while ascending around the scene or hero structure.',
    match(frame, ctx) {
      const t = lower(frame.text);
      if (!/\b(spiral|corkscrew|helix|helical)\b/.test(t)) return null;
      const sp = parseSpecifiers(frame.text);
      const hero = resolveHeroTargets(frame, ctx);
      return { score: 2.1, args: { duration: sp.duration || 8, resolution: sp.res || '720p', aspect: sp.aspect || '16:9', fps: sp.fps || 30, targetIds: hero.ids, heroLabel: hero.label }, sure: true };
    },
    async run(args, ctx) {
      ensure3DTab();
      const metrics = metricsForTargets(ctx, args.targetIds);
      const pathPlan = planSpiralRevealPath({
        center: metrics.center,
        radius: Math.max(8, metrics.radius),
        minY: metrics.minY,
        duration: Number(args.duration) || 8,
        obstacles: metrics.obstacles,
      });
      return shootTrajectory(ctx, { label: args.heroLabel ? `Spiral Reveal · ${args.heroLabel}` : 'Spiral Reveal', pathPlan, resolution: args.resolution || '720p', aspect: args.aspect || '16:9', fps: args.fps || 30 });
    },
  },

  {
    id: 'video.shoot.vertigo', name: 'Shoot Hitchcock Dolly Zoom (Vertigo) video', cat: 'video', anyAct: true,
    acts: ['record', 'capture', 'create', 'make', 'take'],
    summary: 'Shoots a mathematical Hitchcock Dolly Zoom (Vertigo effect) keeping subject height locked in frame while compressing or expanding the background.',
    match(frame, ctx) {
      const t = lower(frame.text);
      if (!/\b(vertigo|dolly[- ]?zoom|hitchcock|zolly)\b/.test(t)) return null;
      const sp = parseSpecifiers(frame.text);
      const direction = /\bpush|wide\b/.test(t) ? 'pushInFocalWide' : 'pullOutFocalZoom';
      const hero = resolveHeroTargets(frame, ctx);
      return { score: 2.25, args: { direction, duration: sp.duration || 5, resolution: sp.res || '720p', aspect: sp.aspect || '16:9', fps: sp.fps || 30, targetIds: hero.ids, heroLabel: hero.label }, sure: true };
    },
    async run(args, ctx) {
      ensure3DTab();
      const metrics = metricsForTargets(ctx, args.targetIds);
      const pathPlan = planVertigoPath({
        center: metrics.center,
        radius: Math.max(8, metrics.radius),
        minY: metrics.minY,
        direction: args.direction || 'pullOutFocalZoom',
        duration: Number(args.duration) || 5,
        obstacles: metrics.obstacles,
      });
      return shootTrajectory(ctx, { label: args.heroLabel ? `Dolly Zoom · ${args.heroLabel}` : 'Hitchcock Dolly Zoom', pathPlan, resolution: args.resolution || '720p', aspect: args.aspect || '16:9', fps: args.fps || 30, note: `Focal shift ${pathPlan.fovStart}° → ${pathPlan.fovEnd}° synchronized with inverse dolly distance.` });
    },
  },

  {
    id: 'video.shoot.hero', name: 'Shoot cinematic hero video focused on a building/object', cat: 'video', anyAct: true,
    acts: ['record', 'capture', 'create', 'make', 'take', 'shoot'],
    summary: 'Full Director + Colorist + Editor hero showcase: shoots a 3-beat cinematic sequence (low push-in → sculpted 115° arc → crane reveal) focused on a building with optional lighting, raycast sightline avoidance, DoF bokeh, photoreal supersampling, color LUT, speed ramp, and lower-third title.',
    processGroup: 'shooting',
    params: [
      { name: 'targetIds', type: 'objects', label: 'Hero building' },
      { name: 'duration', type: 'number', label: 'Duration (sec)', def: 9, min: 2, max: 60 },
      { name: 'resolution', type: 'choice', options: ['720p', '1080p', '1440p', '4k'], def: '720p', label: 'Resolution' },
      { name: 'aspect', type: 'choice', options: ['16:9', '21:9', '9:16', '4:3', '1:1'], def: '16:9', label: 'Aspect' },
      { name: 'fps', type: 'number', label: 'FPS', def: 30, min: 12, max: 60 },
      { name: 'focal', type: 'number', label: 'Lens (mm)', def: 36, min: 12, max: 200 },
      { name: 'samplesPerFrame', type: 'number', label: 'Samples/Frame', def: 1, min: 1, max: 16 },
      { name: 'lut', type: 'choice', options: ['', ...Object.keys(COLOR_GRADE_RECIPES)], def: 'tealOrange', label: 'Color LUT' },
    ],
    match(frame, ctx) {
      const t = lower(frame.text);
      const whole = Array.isArray(ctx?.clauses) && ctx.clauses.length ? lower(ctx.clauses.map(c => c.text).join(' ')) : t;
      const wantsVideo = /\b(video|clip|footage|film|record|shoot|movie|reel|showcase)\b/.test(t)
        || ['record', 'capture'].includes(frame.act) && /\b(video|cinema|cinematic|hero|showcase)\b/.test(t);
      if (!wantsVideo) return null;
      if (/\b(reshoot|re-shoot|orbit(?:s|ing|ed)?|360|180|dolly|vertigo|crane|spiral|corkscrew|flyover|drone|walkthrough|steadicam|street drive|road chase|drive[- ]?by|multicam|views|storyboard|trailer|commercial|promo|hero montage|rack[- ]?focus|focus pull)\b/.test(t)) return null;
      const isCinemaOrHero = /\b(cinematic|hero|showcase|feature|featuring|focus on|focusing on|about|highlight|main building|star of)\b/.test(whole)
        || /\b(?:take|shoot|record|make|create)\s+(?:a|an)\s+(?:\w+\s+)*video\b/.test(t);
      if (!isCinemaOrHero) return null;

      const sp = parseSpecifiers(whole);
      const hero = resolveHeroTargets(frame, ctx);
      const explicitLut = parseColorLook(whole);
      const wantsAutoPolish = !!(explicitLut || /\b(vignette|grain|glow|title|lower[- ]?third|slow[- ]?mo|speed ramp)\b/.test(whole));
      const lut = explicitLut || (/\bcinematic\b/.test(whole) ? 'tealOrange' : null);
      const timeOfDay = /\b(golden\s*hour|sunset|dusk)\b/.test(whole) ? 'golden'
        : /\b(night|midnight|blue hour)\b/.test(whole) ? 'night'
          : /\b(dawn|sunrise)\b/.test(whole) ? 'dawn'
            : /\b(daytime|midday|noon)\b/.test(whole) ? 'day'
              : null;
      const azim = /\bnorth\b/.test(whole) ? 0 : /\beast\b/.test(whole) ? 90 : /\bsouth\b/.test(whole) ? 180 : /\bwest\b/.test(whole) ? 270 : 18;
      const effects = [];
      if (/\bvignette\b/.test(whole)) effects.push({ id: 'fx_vignette', name: 'Cinema Vignette' });
      if (/\bgrain\b/.test(whole)) effects.push({ id: 'fx_grain', name: 'Film Grain' });
      if (/\bglow\b/.test(whole)) effects.push({ id: 'fx_glow', name: 'Soft Glow' });
      const titleText = /\btitle\b/.test(whole) ? (sp.named || hero.label || 'Architectural Showcase') : null;
      const speedCurve = /\b(speed ramp|slow[- ]?mo(?:tion)?)\b/.test(whole) ? 'heroSlowMo' : null;

      return {
        score: hero.ids.length || /\bhero\b/.test(whole) ? 2.22 : 2.05,
        args: {
          duration: sp.duration || 9,
          resolution: sp.res || '720p',
          aspect: sp.aspect || '16:9',
          fps: sp.fps || 30,
          camera: sp.camRef,
          focal: sp.focal,
          azimuthDeg: azim,
          targetIds: hero.ids,
          heroLabel: hero.label,
          timeOfDay,
          lut,
          effects,
          titleText,
          speedCurve,
          autoPolish: wantsAutoPolish,
          dof: sp.dof,
          fstop: sp.fstop || 2.8,
          focusDistStart: sp.focusDistStart,
          focusDistEnd: sp.focusDistEnd,
          samplesPerFrame: sp.samplesPerFrame || 1,
          quality: sp.quality || 'standard',
        },
        sure: true,
        why: `Shoot a 3-beat cinematic hero video${hero.label ? ` starring ${hero.label}` : ''}${sp.samplesPerFrame > 1 ? ` (${sp.samplesPerFrame}× photoreal)` : ''}${wantsAutoPolish ? ' + Video Editor polish' : ''}.`,
      };
    },
    absorb(frame, args, ctx) {
      const t = lower(frame.text);
      if (!/\b(hero|star|subject|focus|focused|focusing|feature|building|tower|house|villa|plaza|vignette|grain|glow|title|grade|lut|teal|golden|night|slow|speed|photoreal|samples|bokeh|dof)\b/.test(t)) return null;
      const hero = resolveHeroTargets(frame, ctx);
      const sp = parseSpecifiers(frame.text);
      const lut = parseColorLook(frame.text) || args.lut;
      const effects = [...(args.effects || [])];
      if (/\bvignette\b/.test(t) && !effects.some(e => e.id === 'fx_vignette')) effects.push({ id: 'fx_vignette', name: 'Cinema Vignette' });
      if (/\bgrain\b/.test(t) && !effects.some(e => e.id === 'fx_grain')) effects.push({ id: 'fx_grain', name: 'Film Grain' });
      if (/\bglow\b/.test(t) && !effects.some(e => e.id === 'fx_glow')) effects.push({ id: 'fx_glow', name: 'Soft Glow' });
      const titleText = /\btitle\b/.test(t) ? (sp.named || args.heroLabel || hero.label || 'Architectural Showcase') : args.titleText;
      const speedCurve = /\b(speed ramp|slow[- ]?mo(?:tion)?)\b/.test(t) ? 'heroSlowMo' : args.speedCurve;
      const autoPolish = !!(args.autoPolish || lut || effects.length || titleText || speedCurve);
      return {
        args: {
          ...args,
          ...(hero.ids.length ? { targetIds: hero.ids, heroLabel: hero.label } : {}),
          lut, effects, titleText, speedCurve, autoPolish,
          ...(sp.samplesPerFrame > 1 ? { samplesPerFrame: sp.samplesPerFrame, quality: sp.quality } : {}),
          ...(sp.dof ? { dof: true, fstop: sp.fstop || args.fstop || 2.8 } : {}),
        },
        why: hero.label ? `Hero focus: ${hero.label}` : 'Updated hero polish spec.',
      };
    },
    async run(args, ctx) {
      return executeShootSpec(ctx, {
        kind: 'hero',
        duration: Number(args.duration) || 9,
        resolution: args.resolution || '720p',
        aspect: args.aspect || '16:9',
        fps: args.fps || 30,
        focal: args.focal || null,
        azimuthDeg: args.azimuthDeg ?? 18,
        elevMul: 1,
        distMul: 1,
        camName: args.camera || null,
        targetIds: args.targetIds || [],
        heroLabel: args.heroLabel || '',
        timeOfDay: args.timeOfDay || null,
        dof: !!args.dof,
        fstop: args.fstop || 2.8,
        focusDistStart: args.focusDistStart ?? null,
        focusDistEnd: args.focusDistEnd ?? null,
        samplesPerFrame: args.samplesPerFrame || 1,
        quality: args.quality || 'standard',
        postPipeline: args.autoPolish ? {
          lut: args.lut,
          effects: args.effects || [],
          titleText: args.titleText || null,
          subtitle: args.heroLabel ? 'Cinematic Hero Showcase' : '',
          speedCurve: args.speedCurve || null,
        } : null,
      });
    },
  },

  {
    id: 'video.shoot.trailer', name: 'Shoot & edit multi-cut commercial trailer', cat: 'video', anyAct: true,
    processGroup: 'shooting',
    acts: ['record', 'capture', 'create', 'make', 'take', 'shoot', 'edit', 'produce'],
    summary: 'Full Director + Cinematographer + Editor pipeline: shoots 4 contrasting camera cuts around the hero building (Wide Aerial 24mm, Low Push-In 35mm, Telephoto 85mm Bokeh f/1.8 Rack Focus, Ascending Crane 28mm), assembles them in Video Editor with dissolves, color LUT, vignette & lower-third title, renders deterministically, and stages ONE finished trailer in chat for approval.',
    params: [
      { name: 'targetIds', type: 'objects', label: 'Hero building' },
      { name: 'duration', type: 'number', label: 'Total duration (s)', def: 12, min: 4, max: 60 },
      { name: 'resolution', type: 'choice', options: ['720p', '1080p', '1440p', '4k'], def: '720p', label: 'Resolution' },
      { name: 'aspect', type: 'choice', options: ['16:9', '21:9', '9:16', '4:3', '1:1'], def: '16:9', label: 'Aspect' },
      { name: 'fps', type: 'number', label: 'FPS', def: 30, min: 12, max: 60 },
      { name: 'fstop', type: 'number', label: 'Aperture f-stop', def: 1.8, min: 1.0, max: 16, step: 0.1 },
      { name: 'lut', type: 'choice', options: Object.keys(COLOR_GRADE_RECIPES), def: 'tealOrange', label: 'Trailer LUT' },
      { name: 'titleText', type: 'text', label: 'Lower-third title', def: '' },
      { name: 'samplesPerFrame', type: 'number', label: 'Samples/Frame', def: 1, min: 1, max: 16 },
    ],
    match(frame, ctx) {
      const t = lower(frame.text);
      const whole = Array.isArray(ctx?.clauses) && ctx.clauses.length ? lower(ctx.clauses.map(c => c.text).join(' ')) : t;
      if (!/\b(trailer|commercial|promo|promotional|hero montage|multi[- ]?cut|reel)\b/.test(t)) return null;
      if (/\b(video|clip|reel|trailer|commercial|promo|montage|shoot|make|create|record|produce|cut)\b/.test(whole) === false) return null;
      const sp = parseSpecifiers(whole);
      const hero = resolveHeroTargets(frame, ctx);
      const lut = parseColorLook(whole) || 'tealOrange';
      const azim = /\bnorth\b/.test(whole) ? 0 : /\beast\b/.test(whole) ? 90 : /\bsouth\b/.test(whole) ? 180 : /\bwest\b/.test(whole) ? 270 : 20;
      const timeOfDay = /\b(golden\s*hour|sunset|dusk)\b/.test(whole) ? 'golden'
        : /\b(night|midnight)\b/.test(whole) ? 'night'
          : /\b(dawn|sunrise)\b/.test(whole) ? 'dawn'
            : /\bday\b/.test(whole) ? 'day'
              : null;
      return {
        score: 2.34,
        args: {
          duration: sp.duration || 12,
          resolution: sp.res || '720p',
          aspect: sp.aspect || '16:9',
          fps: sp.fps || 30,
          fstop: sp.fstop || 1.8,
          azimuthDeg: azim,
          targetIds: hero.ids,
          heroLabel: hero.label,
          lut,
          timeOfDay,
          titleText: sp.named || hero.label || 'Architectural Showcase',
          samplesPerFrame: sp.samplesPerFrame || 1,
          quality: sp.quality || 'standard',
        },
        sure: true,
        why: `Shoot & edit 4-cut commercial trailer${hero.label ? ` for ${hero.label}` : ''}.`,
      };
    },
    async run(args, ctx) {
      ensure3DTab();
      const ve = editorOf(ctx);
      if (!ve?.assembleSequence || !ve?.renderTimelineBlob || !ve?.importBlob) {
        return { ok: false, text: 'Video Editor is not ready for multi-cut trailer assembly.' };
      }
      const scen = ctx?.memory?.own?.scenarioSpec || {};
      const rprof = ctx?.memory?.own?.renderProfile || {};
      const effIds = (args.targetIds?.length ? args.targetIds : scen.targetIds) || [];
      const effLabel = args.heroLabel || scen.heroLabel || '';
      const effTime = args.timeOfDay || scen.timeOfDay || null;
      const effRes = args.resolution || rprof.resolution || '720p';
      const effSamples = Math.max(1, Number(args.samplesPerFrame) || Number(rprof.samplesPerFrame) || 1);
      const effQuality = effSamples > 1 ? 'photoreal' : (args.quality || rprof.quality || 'standard');
      const effFpsVal = Number(args.fps) || Number(rprof.fps) || 30;
      const effDur = Number(args.duration) || Number(scen.duration) || 12;

      if (effTime) applyAtmosphereBeforeShoot(effTime);
      const metrics = metricsForTargets(ctx, effIds);
      const aspRatio = (CINEMA_ASPECTS[args.aspect || '16:9'] || CINEMA_ASPECTS['16:9']).ratio;
      const beats = planTrailerShots(metrics, {
        totalDuration: effDur,
        azimuthDeg: args.azimuthDeg ?? 20,
        aspect: aspRatio,
        fstop: args.fstop || rprof.fstop || 1.8,
        heroLabel: effLabel,
      });

      const recordedAssets = [];
      let totalAdjusted = 0;
      const { width, height } = resolutionFor(effRes, args.aspect || '16:9');
      const effFps = Math.max(12, Math.min(60, effFpsVal));

      for (let i = 0; i < beats.length; i++) {
        const beat = beats[i];
        const { out, occ } = await recordTrajectoryRaw(ctx, {
          label: beat.name,
          pathPlan: beat.pathPlan,
          resolution: effRes,
          aspect: args.aspect || '16:9',
          fps: effFps,
          dof: !!beat.dof,
          fstop: beat.fstop || 1.8,
          focusDistStart: beat.focusDistStart ?? null,
          focusDistEnd: beat.focusDistEnd ?? null,
          samplesPerFrame: effSamples,
          quality: effQuality,
          heroIds: effIds,
          progressPrefix: `Cut ${i + 1}/${beats.length}: ${beat.name}`,
        });
        totalAdjusted += occ.adjustedCount || 0;
        const asset = await ve.importBlob({
          name: `${effLabel ? effLabel + ' · ' : ''}${beat.name}`,
          kind: 'video',
          mime: out.mime || 'video/webm',
          width: out.width || width,
          height: out.height || height,
          fps: out.fps || effFps,
          duration: out.duration || beat.duration,
          blob: out.blob,
          source: 'trailer-cut',
        });
        recordedAssets.push({
          asset,
          beat,
          duration: out.duration || beat.duration,
        });
      }

      const tlName = effLabel ? `${effLabel} Trailer` : 'Commercial Trailer';
      ve.assembleSequence({
        name: tlName,
        width,
        height,
        fps: effFps,
        lut: args.lut || 'tealOrange',
        titleText: args.titleText || effLabel || scen.title || 'Architectural Showcase',
        titleSubtitle: '4-Cut Commercial Showcase',
        clips: recordedAssets.map((r, idx) => ({
          mediaId: r.asset?.id,
          asset: r.asset,
          name: r.beat.name,
          duration: r.duration,
          transitionIn: r.beat.transitionIn,
          transitionOut: r.beat.transitionOut,
          effects: idx === recordedAssets.length - 1 ? [{ id: 'fx_vignette', name: 'Cinema Vignette' }] : [],
        })),
      });

      const shootSpec = {
        kind: 'trailer',
        duration: effDur,
        resolution: effRes,
        aspect: args.aspect || '16:9',
        fps: effFps,
        targetIds: effIds,
        heroLabel: effLabel,
        lut: args.lut || 'tealOrange',
        timeOfDay: effTime,
        samplesPerFrame: effSamples,
        quality: effQuality,
      };

      const gradeLabel = COLOR_GRADE_RECIPES[args.lut]?.label || args.lut || 'Teal & Orange';
      const changes = [
        ...beats.map((b, idx) => ({ what: `Cut ${idx + 1}`, from: '—', to: `${b.name} (${b.duration.toFixed(1)}s)` })),
        { what: 'Edit & Grade', from: '4 raw cuts', to: `${gradeLabel} LUT · Cross Dissolve & Dip-to-Black · Title "${shootSpec.heroLabel || 'Showcase'}"` },
      ];
      const note = `Assembled 4-cut commercial trailer${effLabel ? ` starring "${effLabel}"` : ''}${totalAdjusted > 0 ? ` (${totalAdjusted} occluded waypoints steered clear)` : ''}.`;
      return renderEditorAndStage(ctx, ve, tlName, note, changes, shootSpec);
    },
  },

  {
    id: 'video.shoot.rackfocus', name: 'Shoot optical depth-of-field rack focus video', cat: 'video', anyAct: true,
    processGroup: 'shooting',
    acts: ['record', 'capture', 'create', 'make', 'take', 'shoot'],
    summary: 'Shoots a telephoto shallow-depth-of-field (bokeh) video with smooth frame-by-frame rack focus pull from foreground to hero building.',
    params: [
      { name: 'targetIds', type: 'objects', label: 'Hero building' },
      { name: 'focusDistStart', type: 'number', label: 'Focus start (m)', def: 6, min: 0.5, max: 300 },
      { name: 'focusDistEnd', type: 'number', label: 'Focus end (m)', def: 28, min: 0.5, max: 300 },
      { name: 'fstop', type: 'number', label: 'Aperture f-stop', def: 1.8, min: 1.0, max: 16, step: 0.1 },
      { name: 'focal', type: 'number', label: 'Telephoto lens (mm)', def: 85, min: 24, max: 200 },
      { name: 'duration', type: 'number', label: 'Duration (s)', def: 6, min: 2, max: 30 },
      { name: 'resolution', type: 'choice', options: ['720p', '1080p', '1440p', '4k'], def: '720p', label: 'Resolution' },
      { name: 'samplesPerFrame', type: 'number', label: 'Samples/Frame', def: 1, min: 1, max: 16 },
    ],
    match(frame, ctx) {
      const t = lower(frame.text);
      const whole = Array.isArray(ctx?.clauses) && ctx.clauses.length ? lower(ctx.clauses.map(c => c.text).join(' ')) : t;
      if (!/\b(rack[- ]?focus|focus pull|pull focus|bokeh video|bokeh shot|shallow focus|shallow dof)\b/.test(t)) return null;
      const sp = parseSpecifiers(whole);
      const hero = resolveHeroTargets(frame, ctx);
      const azim = /\bnorth\b/.test(whole) ? 0 : /\beast\b/.test(whole) ? 90 : /\bsouth\b/.test(whole) ? 180 : /\bwest\b/.test(whole) ? 270 : 18;
      return {
        score: 2.32,
        args: {
          duration: sp.duration || 6,
          resolution: sp.res || '720p',
          aspect: sp.aspect || '16:9',
          fps: sp.fps || 30,
          focal: sp.focal || 85,
          fstop: sp.fstop || 1.8,
          focusDistStart: sp.focusDistStart,
          focusDistEnd: sp.focusDistEnd,
          azimuthDeg: azim,
          camera: sp.camRef,
          targetIds: hero.ids,
          heroLabel: hero.label,
          samplesPerFrame: sp.samplesPerFrame || 1,
          quality: sp.quality || 'standard',
        },
        sure: true,
        why: `Shoot shallow DoF f/${sp.fstop || 1.8} rack focus${sp.focusDistStart != null ? ` (${sp.focusDistStart}m → ${sp.focusDistEnd}m)` : ''}.`,
      };
    },
    async run(args, ctx) {
      return executeShootSpec(ctx, {
        kind: 'rackFocus',
        duration: Number(args.duration) || 6,
        resolution: args.resolution || '720p',
        aspect: args.aspect || '16:9',
        fps: args.fps || 30,
        focal: args.focal || 85,
        dof: true,
        fstop: args.fstop || 1.8,
        focusDistStart: args.focusDistStart ?? null,
        focusDistEnd: args.focusDistEnd ?? null,
        azimuthDeg: args.azimuthDeg ?? 18,
        camName: args.camera || null,
        targetIds: args.targetIds || [],
        heroLabel: args.heroLabel || '',
        samplesPerFrame: args.samplesPerFrame || 1,
        quality: args.quality || 'standard',
      });
    },
  },

  {
    id: 'video.bind.building', name: 'Bind showcase video to a building for HTML Export', cat: 'video', anyAct: true,
    processGroup: 'output',
    acts: ['bind', 'attach', 'link', 'assign', 'connect', 'set'],
    summary: 'Binds a saved Content Video (or current draft video) to a specific 3D building so clicking that building in exported HTML reveals its Watch Video button.',
    params: [
      { name: 'targetIds', type: 'objects', label: 'Hero building' },
      { name: 'heroLabel', type: 'text', label: 'Button label', def: '' },
      { name: 'videoName', type: 'text', label: 'Content video name', def: '' },
    ],
    match(frame, ctx) {
      const t = lower(frame.text);
      if (!/\b(bind|attach|link|connect|assign)\b/.test(t)) return null;
      if (!/\b(video|clip|trailer|showcase|reel)\b/.test(t)) return null;
      const hero = resolveHeroTargets(frame, ctx);
      if (!hero.ids.length && !hero.label) return null;
      const sp = parseSpecifiers(frame.text);
      return {
        score: 2.26,
        args: { targetIds: hero.ids, heroLabel: hero.label, videoName: sp.named || null },
        sure: true,
        why: `Bind video to "${hero.label || hero.ids[0]}" for interactive HTML export.`,
      };
    },
    async run(args, ctx) {
      const items = ctx?.mockListMedia ? await ctx.mockListMedia('content_videos') : await listMediaItems('content_videos').catch(() => []);
      const nameNeedle = lower(args.videoName || '');
      const matched = (nameNeedle && items.find(i => lower(i.name).includes(nameNeedle)))
        || items[0]
        || null;

      const pending = ctx?.memory?.own?.pendingVideo;
      if (pending?.draftId && DRAFT_MAP.has(pending.draftId)) {
        const d = DRAFT_MAP.get(pending.draftId);
        d.shootSpec = { ...(d.shootSpec || {}), targetIds: args.targetIds, heroLabel: args.heroLabel };
        pending.shootSpec = d.shootSpec;
      }

      if (matched) {
        const updater = ctx?.mockUpdateMediaMetadata || updateMediaMetadata;
        await updater(matched.id, { heroTargetIds: args.targetIds, heroLabel: args.heroLabel });
        return {
          text: `Bound Content Video "${matched.name}" to building "${args.heroLabel || args.targetIds[0]}". Clicking that building in HTML Export will now show "▶ Watch ${args.heroLabel || matched.name} Video".`,
          changes: [{ what: 'HTML Video Binding', from: matched.heroLabel || 'Unbound', to: `${matched.name} → ${args.heroLabel || args.targetIds[0]}` }],
          value: { mediaId: matched.id, heroTargetIds: args.targetIds, heroLabel: args.heroLabel },
        };
      }

      if (pending?.draftId) {
        return {
          text: `Tagged your current draft "${pending.label}" for "${args.heroLabel || args.targetIds[0]}". Approve it as Content ("save as content") to store it permanently with this building binding for HTML Export.`,
          changes: [{ what: 'Draft Binding', from: '—', to: `${pending.label} → ${args.heroLabel || args.targetIds[0]}` }],
        };
      }
      return { ok: false, text: 'No saved Content Video or active draft video found yet. Shoot or save a video as Content first, then bind it to a building.' };
    },
  },

  {
    id: 'video.shoot.street', name: 'Shoot road-aware street drive-by video', cat: 'video', anyAct: true,
    acts: ['record', 'capture', 'create', 'make', 'take', 'shoot'],
    summary: 'Follows nearby OSM/generated streets past the hero building at eye/car height for authentic boulevard tracking shots.',
    match(frame, ctx) {
      const t = lower(frame.text);
      if (!/\b(street drive|drive[- ]?by|road chase|road drive|boulevard shot|car shot|street tracking)\b/.test(t)) return null;
      const sp = parseSpecifiers(frame.text);
      const hero = resolveHeroTargets(frame, ctx);
      return {
        score: 2.2,
        args: { duration: sp.duration || 8, resolution: sp.res || '720p', aspect: sp.aspect || '16:9', fps: sp.fps || 30, focal: sp.focal, targetIds: hero.ids, heroLabel: hero.label },
        sure: true,
      };
    },
    async run(args, ctx) {
      return executeShootSpec(ctx, {
        kind: 'streetDrive',
        duration: Number(args.duration) || 8,
        resolution: args.resolution || '720p',
        aspect: args.aspect || '16:9',
        fps: args.fps || 30,
        focal: args.focal || null,
        targetIds: args.targetIds || [],
        heroLabel: args.heroLabel || '',
      });
    },
  },

  {
    id: 'video.shoot.reshoot', name: 'Re-shoot video with tweaked angle, distance, lens or lighting', cat: 'video', anyAct: true,
    acts: ['record', 'capture', 'create', 'make', 'take', 'try', 'adjust', 'change', 'move'],
    summary: 'Iteratively re-shoots the current draft video keeping the same hero building while changing angle (east/opposite/lower/higher), distance (closer/wider), lens focal length, duration, resolution, or time of day.',
    match(frame, ctx) {
      const spec = ctx?.memory?.own?.pendingVideo?.shootSpec;
      if (!spec) return null;
      const t = lower(frame.text);
      const explicitReshoot = /\b(re-?shoot|shoot again|take again|try again|redo shot)\b/.test(t);
      if (!explicitReshoot && /\b(orbit|360|180|dolly|vertigo|crane|spiral|corkscrew|flyover|drone|walkthrough|steadicam|street drive|drive[- ]?by|multicam|views|storyboard|trailer|commercial|promo|rack[- ]?focus|focus pull|bind|attach)\b/.test(t)) return null;
      if (!explicitReshoot) {
        const nextHero = resolveHeroTargets(frame, ctx);
        if (nextHero.ids.length && spec.targetIds?.length && nextHero.ids[0] !== spec.targetIds[0]) return null;
      }
      if (/\b(save|export|download|approve|content|loading|system clips?|grade|lut|teal|vignette|grain|trim|split|speed up|slow[- ]?mo)\b/.test(t) && !/\b(re-?shoot|shoot again|try again|from the|angle|closer|farther|further|opposite|east|west|north|south|4k|1080p|photoreal|samples|sunset|golden|night|dawn|lower|higher)\b/.test(t)) return null;
      const wantsReshoot = explicitReshoot
        || (/\b(shoot|camera|angle|side|closer|farther|further|lower|higher|opposite|east|west|north|south|wider|tighter|photoreal|samples)\b/.test(t) && !/\b(create|storyboard|list|delete)\b/.test(t));
      if (!wantsReshoot) return null;

      const sp = parseSpecifiers(frame.text);
      const patch = {};
      if (/\bnorth\b/.test(t)) patch.azimuthDeg = 0;
      else if (/\beast\b/.test(t)) patch.azimuthDeg = 90;
      else if (/\bsouth\b/.test(t)) patch.azimuthDeg = 180;
      else if (/\bwest\b/.test(t)) patch.azimuthDeg = 270;
      else if (/\b(opposite|other side|behind|back side)\b/.test(t)) patch.azimuthDeg = ((spec.azimuthDeg ?? 18) + 180) % 360;
      else if (/\bleft\b/.test(t)) patch.azimuthDeg = ((spec.azimuthDeg ?? 18) - 45 + 360) % 360;
      else if (/\bright\b/.test(t)) patch.azimuthDeg = ((spec.azimuthDeg ?? 18) + 45) % 360;

      if (/\bcloser|tighter|nearer\b/.test(t)) patch.distMul = Math.max(0.55, (spec.distMul || 1) * 0.72);
      if (/\bfarther|further|pull back|wider view\b/.test(t)) patch.distMul = Math.min(2.2, (spec.distMul || 1) * 1.35);
      if (/\blower\b/.test(t)) patch.elevMul = Math.max(0.45, (spec.elevMul || 1) * 0.6);
      if (/\bhigher|aerial|higher angle\b/.test(t)) patch.elevMul = Math.min(2.4, (spec.elevMul || 1) * 1.55);

      if (sp.focal) patch.focal = sp.focal;
      else if (/\bwider\b/.test(t)) patch.focal = Math.max(16, (spec.focal || 36) - 10);
      if (sp.duration) patch.duration = sp.duration;
      if (sp.res) patch.resolution = sp.res;
      if (sp.aspect) patch.aspect = sp.aspect;
      if (sp.fps) patch.fps = sp.fps;
      if (sp.samplesPerFrame > 1) { patch.samplesPerFrame = sp.samplesPerFrame; patch.quality = sp.quality; }
      if (sp.dof) { patch.dof = true; if (sp.fstop) patch.fstop = sp.fstop; }
      if (sp.focusDistStart != null && sp.focusDistEnd != null) { patch.focusDistStart = sp.focusDistStart; patch.focusDistEnd = sp.focusDistEnd; }
      if (/\b(golden|sunset)\b/.test(t)) patch.timeOfDay = 'golden';
      else if (/\bnight\b/.test(t)) patch.timeOfDay = 'night';
      else if (/\bdawn|sunrise\b/.test(t)) patch.timeOfDay = 'dawn';
      else if (/\bday\b/.test(t)) patch.timeOfDay = 'day';

      if (!explicitReshoot && !Object.keys(patch).length) return null;

      return { score: 2.28, args: { patch }, sure: true, why: `Re-shoot "${spec.heroLabel || spec.kind}" with adjusted camera parameters.` };
    },
    async run(args, ctx) {
      const prev = ctx?.memory?.own?.pendingVideo?.shootSpec;
      if (!prev) return { ok: false, text: 'No previous shot recipe found to re-shoot. Shoot a video first!' };
      return executeShootSpec(ctx, { ...prev, ...args.patch });
    },
  },

  {
    // made by the brain (joinShots in brain.js) when one request asks for one video with several
    // shots (“a video orbiting the tower and some aerial shots”): each shot is planned by its own
    // skill (collectShot, nothing recorded), then all are recorded in one pass with a cut between them
    id: 'video.shoot.sequence', name: 'Shoot one video of several shots', cat: 'video', anyAct: true,
    acts: ['record', 'capture', 'create', 'make', 'take', 'shoot'],
    summary: 'One video from the several shots asked in one request (an orbit, shots from above, an aerial pass …), recorded in one pass with a cut between each shot.',
    params: [
      { name: 'duration', type: 'number', label: 'Each shot (sec)', def: 5, min: 2, max: 30 },
    ],
    match() { return null; },
    async run(args, ctx) {
      ensure3DTab();
      const parts = (args.shots || []).filter(p => SHOT_SKILLS.has(p.skill));
      const found = [];
      for (const p of parts) {
        const sk = cinemaVideoSkills.find(x => x.id === p.skill);
        if (!sk) continue;
        const sub = Object.create(ctx || null);
        sub.collectShot = shot => found.push({ ...shot, from: p.skill });
        await sk.run({ ...(p.args || {}) }, sub);
      }
      if (args.fromAbove) {
        const metrics = metricsForTargets(ctx, args.targetIds || []);
        found.push({
          from: 'above',
          label: args.heroLabel ? `From above · ${args.heroLabel}` : 'From above',
          pathPlan: planOrbitPath({ center: metrics.center, radius: Math.max(8, metrics.radius * 1.6), minY: metrics.minY, sweepDeg: 70, elevationDeg: 68, fov: 42, duration: 5, obstacles: metrics.obstacles }),
          heroIds: args.targetIds || [],
        });
      }
      if (!found.length) return { ok: false, text: 'I could not plan those shots.' };
      const each = Number(args.duration) > 0 ? Number(args.duration) : null;
      const segments = found.map(f => ({
        shots: f.pathPlan.shots,
        duration: each || Math.min(Number(f.pathPlan.duration) || 5, 6),
        bankDeg: f.bankDeg || 0, dutchStartDeg: f.dutchStartDeg || 0, dutchEndDeg: f.dutchEndDeg || 0,
      }));
      const first = found[0];
      const label = (args.heroLabel ? args.heroLabel + ' · ' : '') + found.map(f => f.label.replace(/\s*·.*$/, '')).join(' + ');
      return shootTrajectory(ctx, {
        label,
        pathPlan: { duration: segments.reduce((n, sg) => n + sg.duration, 0), shots: segments.flatMap(sg => sg.shots), segments },
        resolution: args.resolution || first.resolution || '720p',
        aspect: args.aspect || first.aspect || '16:9',
        fps: args.fps || first.fps || 30,
        samplesPerFrame: Math.max(1, ...found.map(f => Number(f.samplesPerFrame) || 1)),
        quality: found.some(f => f.quality === 'photoreal') ? 'photoreal' : 'standard',
        heroIds: args.targetIds || first.heroIds || [],
        timeOfDay: found.find(f => f.timeOfDay)?.timeOfDay || null,
        postPipeline: found.find(f => f.postPipeline)?.postPipeline || null,
        shootSpec: { kind: 'sequence', targetIds: args.targetIds || [], heroLabel: args.heroLabel || '', resolution: args.resolution || '720p' },
        note: `One video of ${segments.length} shots (${found.map(f => f.label).join(' → ')}), ${segments.reduce((n, sg) => n + sg.duration, 0).toFixed(0)} s, recorded in one pass.`,
      });
    },
  },

  {
    id: 'video.shoot.flyover', name: 'Shoot drone aerial flyover video', cat: 'video', anyAct: true,
    acts: ['record', 'capture', 'create', 'make', 'go', 'take'],
    summary: 'Shoots an aerial drone flyover / flythrough pass with gentle banking across the project.',
    match(frame, ctx) {
      const t = lower(frame.text);
      const wantsVideo = /\b(video|clip|footage|shot|film|record|shoot|movie|flyover|flythrough)\b/.test(t) || ['record', 'capture'].includes(frame.act);
      if (!wantsVideo) return null;
      if (!/\b(flyover|fly[- ]?over|flythrough|fly[- ]?through|drone|aerial|bird'?s?[- ]?eye)\b/.test(t)) return null;
      const sp = parseSpecifiers(frame.text);
      const hero = resolveHeroTargets(frame, ctx);
      return { score: 2.1, args: { duration: sp.duration || 8, resolution: sp.res || '720p', aspect: sp.aspect || '16:9', fps: sp.fps || 30, bankDeg: /\bdrone|bank\b/.test(t) ? 5 : 2, targetIds: hero.ids, heroLabel: hero.label }, sure: true };
    },
    async run(args, ctx) {
      ensure3DTab();
      const metrics = metricsForTargets(ctx, args.targetIds);
      const pathPlan = planFlyoverPath({
        center: metrics.center,
        radius: Math.max(10, metrics.radius),
        minY: metrics.minY,
        maxY: metrics.maxY,
        bankDeg: args.bankDeg || 3,
        duration: Number(args.duration) || 8,
        obstacles: metrics.obstacles,
      });
      return shootTrajectory(ctx, { label: args.heroLabel ? `Aerial Flyover · ${args.heroLabel}` : 'Aerial Drone Flyover', pathPlan, resolution: args.resolution || '720p', aspect: args.aspect || '16:9', fps: args.fps || 30, bankDeg: args.bankDeg || 3 });
    },
  },

  {
    id: 'video.shoot.walkthrough', name: 'Shoot Steadicam street/interior walkthrough video', cat: 'video', anyAct: true,
    acts: ['record', 'capture', 'walk', 'create', 'make', 'take'],
    summary: 'Shoots an eye-level stabilized Steadicam walkthrough moving along street level through the scene.',
    match(frame, ctx) {
      const t = lower(frame.text);
      if (!/\b(video|clip|shoot|record|film|steadicam)\b/.test(t)) return null;
      if (!/\b(walkthrough|walk[- ]?through|street level|steadicam)\b/.test(t)) return null;
      const sp = parseSpecifiers(frame.text);
      const hero = resolveHeroTargets(frame, ctx);
      return { score: 2.1, args: { duration: sp.duration || 8, resolution: sp.res || '720p', aspect: sp.aspect || '16:9', fps: sp.fps || 30, targetIds: hero.ids, heroLabel: hero.label }, sure: true };
    },
    async run(args, ctx) {
      ensure3DTab();
      const metrics = metricsForTargets(ctx, args.targetIds);
      const pathPlan = planWalkthroughPath({
        center: metrics.center,
        radius: Math.max(8, metrics.radius),
        minY: metrics.minY,
        duration: Number(args.duration) || 8,
        obstacles: metrics.obstacles,
      });
      return shootTrajectory(ctx, { label: args.heroLabel ? `Walkthrough · ${args.heroLabel}` : 'Steadicam Walkthrough', pathPlan, resolution: args.resolution || '720p', aspect: args.aspect || '16:9', fps: args.fps || 30 });
    },
  },

  {
    id: 'video.shoot.multicam', name: 'Shoot saved Views or multi-camera sequence', cat: 'video', anyAct: true,
    acts: ['record', 'capture', 'create', 'make', 'assemble', 'take'],
    summary: 'Shoots a continuous cinematic tour through saved Camera Views or records from all Studio Cameras and stitches them with transitions in the Video Editor.',
    match(frame, ctx) {
      const t = lower(frame.text);
      if (!/\b(views|cameras|multicam|multi[- ]?cam|storyboard)\b/.test(t)) return null;
      if (!/\b(video|shoot|record|film|tour|reel|montage|sequence)\b/.test(t)) return null;
      const sp = parseSpecifiers(frame.text);
      const useCams = /\b(cameras|multicam|multi[- ]?cam|storyboard)\b/.test(t);
      const hero = resolveHeroTargets(frame, ctx);
      return { score: 2.15, args: { source: useCams ? 'cameras' : 'views', duration: sp.duration || 8, resolution: sp.res || '720p', aspect: sp.aspect || '16:9', fps: sp.fps || 30, targetIds: hero.ids, heroLabel: hero.label }, sure: true };
    },
    async run(args, ctx) {
      ensure3DTab();
      const rs = studioOf(ctx), v3 = view3dOf(ctx), ve = editorOf(ctx);
      if (args.source === 'views' && v3?.shotsPanel?.list?.().length >= 2 && v3?.recordPathBlob) {
        const shots = v3.shotsPanel.list().map(s => ({ position: s.position, target: s.target, fov: s.fov || 45 }));
        const pathPlan = { duration: Number(args.duration) || Math.max(4, shots.length * 2.5), shots };
        return shootTrajectory(ctx, { label: `Views Tour (${shots.length} stops)`, pathPlan, resolution: args.resolution || '720p', aspect: args.aspect || '16:9', fps: args.fps || 30 });
      }
      const cams = rs?.getCameras?.() || [];
      if (cams.length && rs?.recordCameraSequence && ve?.assembleSequence) {
        const perCamDur = Math.max(2, Number((args.duration || 9) / Math.min(4, cams.length)));
        const recorded = [];
        for (const c of cams.slice(0, 4)) {
          ctx?.progress?.(`Recording "${c.name}"…`, recorded.length / Math.min(4, cams.length));
          const r = await rs.recordCameraSequence({
            camId: c.id, duration: perCamDur, fps: args.fps || 30, resolution: args.resolution || '720p', aspect: args.aspect || c.aspect || '16:9',
          });
          const asset = await ve.importBlob({ name: c.name, kind: 'video', mime: r.mime, width: r.width, height: r.height, fps: r.fps, duration: r.duration, blob: r.blob, source: 'multicam' });
          recorded.push({ mediaId: asset.id, name: c.name, duration: r.duration });
        }
        const { width, height } = resolutionFor(args.resolution || '720p', args.aspect || '16:9');
        ve.assembleSequence({ name: 'Multi-Cam Cut', clips: recorded, transition: 'fx_dissolve', width, height, fps: args.fps || 30, lut: 'archviz' });
        return renderEditorAndStage(ctx, ve, `Multi-Cam Edit (${recorded.length} cameras)`, `Recorded ${recorded.length} studio cameras and assembled them with Cross Dissolve transitions in Video Editor.`);
      }
      // Fallback: generate storyboard waypoints automatically and shoot smooth continuous sequence
      const metrics = metricsForTargets(ctx, args.targetIds);
      const rigs = planStoryboardRigs(metrics, 'architectural');
      const shots = rigs.map(r => ({ position: r.pos, target: r.target, fov: r.fov }));
      return shootTrajectory(ctx, { label: args.heroLabel ? `Multi-Angle · ${args.heroLabel}` : 'Multi-Angle Showcase', pathPlan: { duration: Number(args.duration) || 10, shots }, resolution: args.resolution || '720p', aspect: args.aspect || '16:9', fps: args.fps || 30 });
    },
  },

  // =========================================================================
  // 3. VIDEO EDITOR NLE, CUTTING, SPEED, COLOR GRADING, VFX & AUDIO
  // =========================================================================
  {
    id: 'video.editor.open', name: 'Open Video Editor with draft', cat: 'video', anyAct: true,
    acts: ['open', 'show', 'go', 'switch'],
    summary: 'Opens the DaVinci-style Video Editor tab and ensures the current draft video is loaded onto an active timeline.',
    match(frame) {
      const t = lower(frame.text);
      if (!/\bvideo editor\b/.test(t) && !(/\beditor\b/.test(t) && /\b(draft|clip|timeline|video)\b/.test(t))) return null;
      return { score: 2.05, args: {}, sure: true };
    },
    async run(args, ctx) {
      ensureVideoEditorTab();
      const ve = editorOf(ctx);
      if (ve) {
        try { await ensureEditorLoaded(ctx); } catch {}
      }
      const tl = ve?.getActiveTimeline?.();
      return { text: `Opened the Video Editor${tl ? ` with timeline "${tl.name}" (${tl.width}×${tl.height} @ ${tl.fps}fps, ${tl.clips?.length || 0} clips)` : ''}.` };
    },
  },

  {
    id: 'video.editor.assemble', name: 'Assemble multi-clip showcase in Video Editor', cat: 'video', anyAct: true,
    processGroup: 'editing',
    acts: ['assemble', 'create', 'make', 'compile', 'stitch', 'edit'],
    summary: 'Auto-assembles clips from the Video Editor Media Pool into a polished timeline with transitions, LUT grade, optional title overlay, and renders a chat preview.',
    params: [
      { name: 'template', type: 'choice', options: Object.keys(MONTAGE_TEMPLATES), def: 'commercial15', label: 'Montage preset' },
      { name: 'lut', type: 'choice', options: Object.keys(COLOR_GRADE_RECIPES), def: 'tealOrange', label: 'Base LUT' },
      { name: 'aspect', type: 'choice', options: ['16:9', '21:9', '9:16', '4:3', '1:1'], def: '16:9', label: 'Aspect' },
      { name: 'res', type: 'choice', options: ['720p', '1080p', '1440p', '4k'], def: '720p', label: 'Resolution' },
      { name: 'fps', type: 'number', label: 'FPS', def: 30, min: 12, max: 60 },
      { name: 'titleText', type: 'text', label: 'Opening title', def: '' },
    ],
    match(frame) {
      const t = lower(frame.text);
      if (!/\b(assemble|compile|stitch|combine|montage|reel|showcase edit)\b/.test(t) || !/\b(video|clip|clips|timeline|edit|reel|montage|footage)\b/.test(t)) return null;
      const sp = parseSpecifiers(frame.text);
      const tplKey = /\bvertical|9:16|reel\b/.test(t) ? 'reelVertical' : /\btrailer|fast|dynamic\b/.test(t) ? 'dynamicTrailer' : /\bmoody\b/.test(t) ? 'moodyCinema' : /\bslow|21:9|cinemascope\b/.test(t) ? 'architecturalSlow' : 'commercial15';
      const lut = parseColorLook(frame.text) || MONTAGE_TEMPLATES[tplKey].lut;
      return { score: 2.1, args: { template: tplKey, aspect: sp.aspect || MONTAGE_TEMPLATES[tplKey].aspect, res: sp.res || '720p', fps: sp.fps || MONTAGE_TEMPLATES[tplKey].fps, lut, titleText: sp.named }, sure: true };
    },
    async run(args, ctx) {
      const ve = editorOf(ctx);
      if (!ve?.assembleSequence) return { ok: false, text: 'Video Editor is not initialized.' };
      const tpl = MONTAGE_TEMPLATES[args.template] || MONTAGE_TEMPLATES.commercial15;
      const { width, height } = resolutionFor(args.res || '720p', args.aspect || tpl.aspect);
      const tl = ve.assembleSequence({
        name: tpl.label,
        transition: tpl.transition,
        width,
        height,
        fps: args.fps || tpl.fps,
        lut: args.lut || tpl.lut,
        titleText: args.titleText || null,
      });
      if (!tl?.clips?.length) return { ok: false, text: 'There are no video clips in the Video Editor Media Pool yet. Shoot a video first!' };
      return renderEditorAndStage(ctx, ve, tl.name, `Assembled ${tl.clips.length} clip(s) into "${tl.name}" (${width}×${height} @ ${tl.fps}fps, ${tpl.transition}).`, [{ what: 'Timeline', from: '—', to: `${tl.clips.length} clips · ${tpl.label}` }]);
    },
  },

  {
    id: 'video.editor.cut_trim', name: 'Trim, split, delete or duplicate timeline clip', cat: 'video', anyAct: true,
    processGroup: 'editing',
    acts: ['trim', 'split', 'delete', 'duplicate', 'decrease', 'edit', 'cut'],
    summary: 'Trims clip in/out points, splits a clip at a timestamp, ripple-deletes a clip, or duplicates a clip on the Video Editor timeline and re-renders preview.',
    params: [
      { name: 'op', type: 'choice', options: ['trim', 'split', 'duplicate', 'delete'], def: 'trim', label: 'Edit operation' },
      { name: 'seconds', type: 'number', label: 'Seconds / Cut point', def: 2, min: 0.5, max: 60 },
      { name: 'trimStart', type: 'bool', def: false, label: 'Trim start (in-point)' },
    ],
    match(frame) {
      const t = lower(frame.text);
      if (/\bcamera\b/.test(t)) return null;
      const hasEditWord = /\b(trim|split|splice|cut|shorten|ripple delete|duplicate clip|delete clip|remove clip|first \d|last \d)\b/.test(t);
      const hasVideoWord = /\b(clip|clips|video|timeline|footage|second|seconds|half|intro|outro)\b/.test(t);
      if (!hasEditWord || !hasVideoWord) return null;
      const nums = [...t.matchAll(/\b(\d+(?:\.\d+)?)\s*(?:s|sec|secs|seconds?)?\b/g)].map(m => Number(m[1]));
      let op = 'trim';
      if (/\b(split|splice|cut in half)\b/.test(t)) op = 'split';
      else if (/\b(delete|remove)\b/.test(t) && !/\b(first|start|beginning|end|outro|effect)\b/.test(t)) op = 'delete';
      else if (/\b(duplicate|clone|copy)\b/.test(t)) op = 'duplicate';
      const secM = /\b(?:at|to|by)\s+(\d+(?:\.\d+)?)\s*(?:s|sec|seconds?)?\b/.exec(t);
      const trimStart = /\b(start|beginning|first|intro)\b/.test(t);
      const clipIdx = /\bfirst\b/.test(t) ? 'first' : /\b(?:last|latest)\b/.test(t) ? 'last' : /\b(?:second|2nd)\b/.test(t) ? 1 : null;
      return { score: 2.05, args: { op, seconds: secM ? Number(secM[1]) : nums[0] || 2, trimStart, clipIdx }, sure: true };
    },
    async run(args, ctx) {
      const { ve } = await ensureEditorLoaded(ctx);
      let note = '';
      if (args.op === 'split') {
        const res = ve.splitClip(args.clipIdx, args.seconds || null);
        if (!res) return { ok: false, text: 'Could not split the clip at that timestamp.' };
        note = `Split clip at ${res.start}s.`;
      } else if (args.op === 'delete') {
        const ok = ve.deleteClip(args.clipIdx, true);
        if (!ok) return { ok: false, text: 'No matching clip found on timeline to delete.' };
        note = `Deleted clip and closed timeline gap.`;
      } else if (args.op === 'duplicate') {
        const res = ve.duplicateClip(args.clipIdx);
        if (!res) return { ok: false, text: 'No clip to duplicate on the timeline.' };
        note = `Duplicated "${res.name}" onto timeline.`;
      } else {
        const clip = ve.selectClip(args.clipIdx);
        if (!clip) return { ok: false, text: 'No clip on the timeline to trim.' };
        const sec = Math.max(0.5, Number(args.seconds) || 1);
        const patch = args.trimStart
          ? { trimIn: (clip.trimIn || 0) + sec, duration: Math.max(0.5, clip.duration - sec) }
          : (/\bto\s+\d/.test(lower(ctx?.lastUserText || '')) || sec >= 2 && clip.duration > sec ? { duration: sec } : { trimEndDelta: -sec });
        const updated = ve.trimClip(clip.id, patch);
        note = `Trimmed "${updated.name}" (in=${updated.trimIn}s, duration=${updated.duration}s).`;
      }
      return renderEditorAndStage(ctx, ve, `Edited Clip`, note, [{ what: 'Timeline Cut', from: 'previous', to: note }]);
    },
  },

  {
    id: 'video.editor.speed', name: 'Change video playback speed / slow-mo / timelapse', cat: 'video', anyAct: true,
    processGroup: 'editing',
    acts: ['speed', 'increase', 'decrease', 'change', 'make', 'set'],
    summary: 'Speeds up (timelapse 1.5x–4x) or slows down (slow motion 0.25x–0.75x) or applies a heroSlowMo speed ramp curve in Video Editor.',
    params: [
      { name: 'speed', type: 'number', label: 'Speed multiplier', def: 1.5, min: 0.2, max: 8, step: 0.1 },
      { name: 'speedCurve', type: 'choice', options: ['', 'heroSlowMo'], def: '', label: 'Speed curve' },
    ],
    match(frame, ctx) {
      const t = lower(frame.text);
      if (!/\b(speed|slow[- ]?mo|slow motion|timelapse|time[- ]?lapse|faster|slower|playback rate|speed ramp)\b/.test(t)) return null;
      if (/\b(viewport|walk|fps|3d view)\b/.test(t) && !/\b(video|clip|timeline|playback|it)\b/.test(t)) return null;
      if (!videoMeant(frame, ctx) || controlNamed(frame, ctx)) return null;
      const multM = /\b(\d+(?:\.\d+)?)\s*x\b/.exec(t) || /\bto\s+(\d+(?:\.\d+)?)\b/.exec(t);
      let speed = multM ? Number(multM[1]) : null;
      if (!speed) speed = /\b(slow[- ]?mo|slow motion|slower|half)\b/.test(t) ? 0.5 : /\b(timelapse|2x)\b/.test(t) ? 2.0 : 1.5;
      const speedCurve = /\bspeed ramp\b/.test(t) ? 'heroSlowMo' : '';
      return { score: 2.05, args: { speed: Math.max(0.2, Math.min(8, speed)), speedCurve }, sure: true };
    },
    async run(args, ctx) {
      const { ve } = await ensureEditorLoaded(ctx);
      const clip = ve.setClipSpeed(null, args.speed || 1.5, args.speedCurve || null);
      if (!clip) return { ok: false, text: 'No clip on the timeline to adjust speed.' };
      return renderEditorAndStage(ctx, ve, `Speed ${clip.speed}×`, `Adjusted "${clip.name}" playback speed to ${clip.speed}×${args.speedCurve ? ` (${args.speedCurve})` : ''} (new duration ${clip.duration}s).`, [{ what: 'Clip Speed', from: '1.0×', to: `${clip.speed}×` }]);
    },
  },

  {
    id: 'video.editor.grade', name: 'DaVinci color grade & LUTs in Video Editor', cat: 'color', anyAct: true,
    processGroup: 'colorist',
    acts: ['grade', 'apply', 'set', 'change', 'make', 'warm', 'cool', 'brighten', 'darken', 'increase', 'decrease', 'reset'],
    summary: 'Applies DaVinci Resolve LUT looks (Teal & Orange, Golden Hour, ArchViz Warm, Kodak 2383, Film Noir, Moody Night, Cinema Cold) or exposure/contrast/saturation/temp/lift-gamma-gain adjustments to Video Editor clips.',
    params: [
      { name: 'lut', type: 'choice', options: Object.keys(COLOR_GRADE_RECIPES), def: 'tealOrange', label: 'Color LUT' },
      { name: 'exposure', type: 'number', label: 'Exposure', def: 0, min: -1, max: 1, step: 0.02 },
      { name: 'contrast', type: 'number', label: 'Contrast', def: 1.0, min: 0.5, max: 2, step: 0.05 },
      { name: 'saturation', type: 'number', label: 'Saturation', def: 1.0, min: 0, max: 2, step: 0.05 },
      { name: 'temp', type: 'number', label: 'Temperature', def: 0, min: -50, max: 50, step: 2 },
      { name: 'all', type: 'bool', def: true, label: 'Apply to all clips' },
    ],
    match(frame, ctx) {
      const t = lower(frame.text);
      if (/\b(render|photo|screenshot|still|image)\b/.test(t)) return null;
      const hasPendingVideo = !!ctx?.memory?.own?.pendingVideo || ctx?.memory?.subject?.kind === 'video';
      const mentionsVideoOrGrade = /\b(video|clip|timeline|footage|lut|grade|grading|lift|gamma|gain|teal\s*(?:&|and)?\s*orange|kodak)\b/.test(t);
      if (!mentionsVideoOrGrade && !hasPendingVideo) return null;
      if (controlNamed(frame, ctx)) return null;
      const lut = parseColorLook(frame.text);
      const delta = {};
      if (/\b(warmer|warm up)\b/.test(t) && !lut) delta.temp = 12;
      if (/\b(cooler|cool down)\b/.test(t) && !lut) delta.temp = -12;
      if (/\b(brighter|brighten)\b/.test(t)) delta.exposure = 0.14;
      if (/\b(darker|darken)\b/.test(t)) delta.exposure = -0.14;
      if (/\b(more contrast|contrasty)\b/.test(t)) delta.contrast = 0.18;
      if (/\b(less contrast|softer contrast)\b/.test(t)) delta.contrast = -0.15;
      if (/\b(more saturation|more vivid|vibrant)\b/.test(t)) delta.saturation = 0.25;
      if (/\b(desaturate|less saturation|muted)\b/.test(t)) delta.saturation = -0.25;
      if (!lut && !Object.keys(delta).length) return null;
      return { score: mentionsVideoOrGrade ? 2.1 : 1.75, args: { lut, delta, all: /\ball\b/.test(t) }, sure: true };
    },
    async run(args, ctx) {
      const { ve } = await ensureEditorLoaded(ctx);
      const patch = { all: !!args.all };
      if (args.lut && COLOR_GRADE_RECIPES[args.lut]) {
        Object.assign(patch, COLOR_GRADE_RECIPES[args.lut]);
      }
      if (args.exposure != null && args.exposure !== 0) patch.exposure = Number(args.exposure);
      if (args.contrast != null && args.contrast !== 1) patch.contrast = Number(args.contrast);
      if (args.saturation != null && args.saturation !== 1) patch.saturation = Number(args.saturation);
      if (args.temp != null && args.temp !== 0) patch.temp = Number(args.temp);
      if (args.delta && Object.keys(args.delta).length) patch.delta = args.delta;
      const grade = ve.setClipGrade(null, patch);
      if (!grade) return { ok: false, text: 'No clip on the timeline to color grade.' };
      const label = args.lut ? COLOR_GRADE_RECIPES[args.lut]?.label : 'Custom Grade';
      return renderEditorAndStage(ctx, ve, label, `Applied DaVinci Color Grade (${label}).`, [{ what: 'Color Grade', from: 'previous', to: label }]);
    },
  },

  {
    id: 'video.editor.effects', name: 'Add video VFX, titles & transitions', cat: 'video', anyAct: true,
    processGroup: 'editing',
    acts: ['add', 'apply', 'enable', 'set', 'remove', 'clear'],
    summary: 'Adds or removes Video Editor VFX (vignette, film grain, soft glow, sharpen, blur, title overlay) or transitions (Cross Dissolve, Dip to Black, Slide Wipe, Zoom Cut).',
    params: [
      { name: 'vignette', type: 'bool', def: true, label: 'Cinema vignette' },
      { name: 'grain', type: 'bool', def: false, label: 'Film grain' },
      { name: 'glow', type: 'bool', def: false, label: 'Soft glow' },
      { name: 'titleText', type: 'text', def: '', label: 'Lower-third title' },
      { name: 'subtitle', type: 'text', def: 'Architectural Showcase', label: 'Subtitle' },
      { name: 'transition', type: 'choice', options: ['', 'fx_dissolve', 'fx_dipblack', 'fx_slide', 'fx_zoom'], def: 'fx_dissolve', label: 'Transition' },
    ],
    match(frame, ctx) {
      const t = lower(frame.text);
      if (/\b(render|photo|screenshot|still|image)\b/.test(t)) return null;
      if (!videoMeant(frame, ctx) || controlNamed(frame, ctx)) return null;
      const fxHits = [];
      if (/\bvignette\b/.test(t)) fxHits.push({ id: 'fx_vignette', name: 'Cinema Vignette' });
      if (/\bgrain\b/.test(t)) fxHits.push({ id: 'fx_grain', name: 'Film Grain' });
      if (/\bglow\b/.test(t)) fxHits.push({ id: 'fx_glow', name: 'Soft Glow' });
      if (/\bsharpen\b/.test(t)) fxHits.push({ id: 'fx_sharpen', name: 'Sharpen' });
      if (/\bblur\b/.test(t)) fxHits.push({ id: 'fx_blur', name: 'Gaussian Blur' });
      const sp = parseSpecifiers(frame.text);
      if (/\btitle\b/.test(t)) fxHits.push({ id: 'fx_title', name: 'Title Overlay', cat: 'title', text: sp.named || 'Road Agent Showcase' });
      const trans = /\b(cross[- ]?dissolve|dissolve|crossfade)\b/.test(t) ? 'fx_dissolve'
        : /\bdip to black|fade to black\b/.test(t) ? 'fx_dipblack'
          : /\bslide wipe|wipe\b/.test(t) ? 'fx_slide'
            : /\bzoom cut\b/.test(t) ? 'fx_zoom'
              : null;
      const remove = ['remove', 'clear', 'delete', 'disable'].includes(frame.act) || /\bremove|clear|no\b/.test(t);
      if (!fxHits.length && !trans && !(remove && /\b(effects?|fx|title|vignette|grain)\b/.test(t))) return null;
      return { score: 2.0, args: { effects: fxHits, transition: trans, remove }, sure: true };
    },
    async run(args, ctx) {
      const { ve } = await ensureEditorLoaded(ctx);
      if (args.remove) {
        const res = ve.clearClipEffects(null, args.effects?.[0]?.id || null);
        if (!res) return { ok: false, text: 'No active clip found.' };
        return renderEditorAndStage(ctx, ve, 'Cleaned Effects', 'Removed video effects from clip.');
      }
      const fxList = [...(args.effects || [])];
      if (!fxList.length) {
        if (args.vignette) fxList.push({ id: 'fx_vignette', name: 'Cinema Vignette' });
        if (args.grain) fxList.push({ id: 'fx_grain', name: 'Film Grain' });
        if (args.glow) fxList.push({ id: 'fx_glow', name: 'Soft Glow' });
        if (args.titleText) fxList.push({ id: 'fx_title', name: 'Title Overlay', cat: 'title', text: args.titleText, subtitle: args.subtitle || '' });
      }
      const names = [];
      for (const fx of fxList) {
        ve.addClipEffect(null, fx);
        names.push(fx.text ? `Title "${fx.text}"` : fx.name);
      }
      if (args.transition) {
        ve.setClipTransition(null, { transitionIn: args.transition, transitionOut: args.transition });
        names.push(`Transition ${args.transition}`);
      }
      return renderEditorAndStage(ctx, ve, names.join(' + ') || 'VFX Edit', `Applied ${names.join(', ') || 'clip polish'} in Video Editor.`, [{ what: 'Effects', from: '—', to: names.join(', ') || 'Updated' }]);
    },
  },

  {
    id: 'video.editor.transform', name: 'Transform video aspect, resolution, crop & zoom', cat: 'video', anyAct: true,
    processGroup: 'editing',
    acts: ['set', 'change', 'make', 'scale', 'rotate', 'crop', 'adjust'],
    summary: 'Updates timeline aspect/resolution (16:9, 9:16 vertical, 21:9, 4K, 1080p) or clip transform (scale/zoom, rotation, X/Y offset, opacity) in Video Editor.',
    params: [
      { name: 'aspect', type: 'choice', options: ['16:9', '21:9', '9:16', '4:3', '1:1'], def: '16:9', label: 'Aspect ratio' },
      { name: 'res', type: 'choice', options: ['720p', '1080p', '1440p', '4k'], def: '1080p', label: 'Resolution' },
      { name: 'scale', type: 'number', label: 'Zoom scale', def: 1.0, min: 0.2, max: 4, step: 0.05 },
      { name: 'rot', type: 'number', label: 'Rotation (°)', def: 0, min: -180, max: 180 },
    ],
    match(frame) {
      const t = lower(frame.text);
      if (/\bcamera\b/.test(t)) return null;
      if (!/\b(video|clip|timeline|reel|aspect|21:9|9:16|crop|scale video|opacity)\b/.test(t)) return null;
      const sp = parseSpecifiers(frame.text);
      const scaleM = /\b(?:scale|zoom)\s*(?:to|by)?\s*(\d+(?:\.\d+)?)\b/.exec(t);
      const rotM = /\b(?:rotate|tilt)\s*(?:by|to)?\s*([+-]?\d+(?:\.\d+)?)\b/.exec(t);
      if (!sp.aspect && !sp.res && !scaleM && !rotM) return null;
      return { score: 1.9, args: { aspect: sp.aspect, res: sp.res, scale: scaleM ? Number(scaleM[1]) : null, rot: rotM ? Number(rotM[1]) : null }, sure: true };
    },
    async run(args, ctx) {
      const { ve } = await ensureEditorLoaded(ctx);
      if (args.res || args.aspect) {
        const { width, height } = resolutionFor(args.res || '1080p', args.aspect || '16:9');
        ve.updateTimeline({ width, height });
      }
      if (args.scale != null || args.rot != null) {
        ve.setClipTransform(null, { ...(args.scale != null ? { scale: args.scale } : {}), ...(args.rot != null ? { rot: args.rot } : {}) });
      }
      return renderEditorAndStage(ctx, ve, 'Transformed Video', `Updated timeline format/transform in Video Editor.`);
    },
  },

  {
    id: 'video.editor.audio', name: 'Fairlight audio mix, fade, EQ & mute', cat: 'video', anyAct: true,
    processGroup: 'editing',
    acts: ['mute', 'unmute', 'set', 'adjust', 'fade', 'increase', 'decrease', 'apply'],
    summary: 'Adjusts Fairlight clip audio volume, mute/unmute, audio fade-in/fade-out, broadcast EQ, or hall reverb in the Video Editor.',
    params: [
      { name: 'volume', type: 'number', label: 'Volume (%)', def: 100, min: 0, max: 200 },
      { name: 'fadeIn', type: 'number', label: 'Fade in (s)', def: 0.5, min: 0, max: 5, step: 0.1 },
      { name: 'fadeOut', type: 'number', label: 'Fade out (s)', def: 0.5, min: 0, max: 5, step: 0.1 },
      { name: 'muted', type: 'bool', def: false, label: 'Mute' },
      { name: 'eq', type: 'bool', def: false, label: 'Broadcast EQ' },
    ],
    match(frame, ctx) {
      const t = lower(frame.text);
      if (!/\b(audio|sound|volume|mute|unmute|eq|reverb|fade in|fade out|fairlight)\b/.test(t)) return null;
      if (controlNamed(frame, ctx)) return null;
      const volM = /\b(\d{1,3})\s*%?\b/.exec(t);
      const muted = /\bunmute\b/.test(t) || frame.act === 'unmute' ? false : (/\bmute\b/.test(t) || frame.act === 'mute' ? true : undefined);
      const fade = /\bfade\b/.test(t) ? 0.8 : undefined;
      return { score: 1.95, args: { volume: volM ? Math.min(200, Number(volM[1])) : undefined, muted, fadeIn: fade, fadeOut: fade, eq: /\beq|broadcast\b/.test(t), reverb: /\breverb\b/.test(t) }, sure: true };
    },
    async run(args, ctx) {
      const { ve } = await ensureEditorLoaded(ctx);
      const patch = {};
      if (args.volume != null) patch.volume = args.volume;
      if (args.muted !== undefined) patch.muted = args.muted;
      if (args.fadeIn != null) { patch.fadeIn = args.fadeIn; patch.fadeOut = args.fadeOut ?? args.fadeIn; }
      if (args.eq) { patch.eqLow = 2; patch.eqHigh = 2; patch.eq60 = 3; patch.eq12k = 2; }
      if (args.reverb) patch.reverb = 0.25;
      const res = ve.setClipAudio(null, patch);
      if (!res) return { ok: false, text: 'No clip on the timeline to adjust audio.' };
      return { text: `Updated Fairlight audio (${res.muted ? 'MUTED' : `volume ${res.volume}%`}${res.fadeIn ? `, fade ${res.fadeIn}s` : ''}).` };
    },
  },

  {
    id: 'video.editor.render_preview', name: 'Render timeline preview for chat review', cat: 'video', anyAct: true,
    processGroup: 'render',
    acts: ['render', 'export', 'preview', 'play', 'show'],
    summary: 'Renders the current Video Editor timeline directly into the chat for your review before saving.',
    match(frame) {
      const t = lower(frame.text);
      if (!/\b(timeline|video editor|edit)\b/.test(t) || !/\b(render|export|preview|show)\b/.test(t)) return null;
      return { score: 2.0, args: {}, sure: true };
    },
    async run(args, ctx) {
      const { ve } = await ensureEditorLoaded(ctx);
      return renderEditorAndStage(ctx, ve, 'Timeline Preview', 'Rendered your current Video Editor timeline.');
    },
  },

  // =========================================================================
  // 4. PERMISSION-GATED APPROVAL & DESTINATION SAVE
  // =========================================================================
  {
    id: 'video.approve.save', name: 'Approve and save video to PC, System, Content, or Loading', cat: 'video', anyAct: true,
    acts: ['save', 'export', 'download', 'approve', 'store', 'yes', 'confirm'],
    summary: 'Permission-gated video saver: saves the previewed chat video ONLY after you approve and choose PC, System Clips, HTML Content, Loading Screen, or All.',
    params: [
      { name: 'destination', type: 'choice', options: ['pc', 'system', 'content', 'loading', 'all'], label: 'Save destination' },
      { name: 'draftId', type: 'text', label: 'Draft ID' },
    ],
    match(frame, ctx) {
      const t = lower(frame.text);
      const hasPending = !!(ctx?.memory?.own?.pendingVideo?.draftId || DRAFT_MAP.size);
      const mentionsVideo = /\b(video|clip|edit|recording|footage|draft)\b/.test(t) || ctx?.memory?.subject?.kind === 'video';
      const hasDest = /\b(to\s+(?:my\s+)?pc|to\s+computer|download|to\s+system|system clips?|as\s+content|to\s+content|content videos?|loading screen|loading video|everywhere)\b/.test(t);
      const wantsSaveOrApprove = ['save', 'export', 'download', 'approve', 'store'].includes(frame.act)
        || /\b(save|export|download|approve|confirm|looks good|ok|yes|great|perfect|fine)\b/.test(t);
      if (!hasPending) return null;
      if (!wantsSaveOrApprove) return null;
      if (!mentionsVideo && !hasDest && !/\b(yes|ok|approved?|looks good|save it|keep it|export it)\b/.test(t)) return null;

      const dests = [];
      if (/\b(pc|computer|disk|file|download|local)\b/.test(t)) dests.push('pc');
      if (/\b(system)\b/.test(t)) dests.push('system');
      if (/\b(content|html content)\b/.test(t)) dests.push('content');
      if (/\b(loading|loading screen)\b/.test(t)) dests.push('loading');
      if (/\b(all|everywhere|both)\b/.test(t) && dests.length <= 1) {
        if (dests.length === 0) dests.push('pc', 'system', 'content');
      }

      if (!dests.length) {
        const laterHasDest = Array.isArray(ctx?.clauses) && ctx.clauses.slice((ctx.frameIndex ?? 0) + 1)
          .some(c => /\b(pc|computer|disk|file|download|system|content|loading|everywhere|all)\b/i.test(c.text));
        if (laterHasDest) {
          return { score: 2.15, args: { acknowledgeOnly: true }, sure: true, why: 'Approval preamble followed by destination clause.' };
        }
        return {
          score: 2.15,
          args: { draftId: ctx?.memory?.own?.pendingVideo?.draftId },
          ask: {
            question: 'The video draft is ready. Where would you like me to save it?',
            options: [
              { label: 'Save to PC (.webm)', value: 'pc' },
              { label: 'Save to System Clips', value: 'system' },
              { label: 'Save as HTML Content', value: 'content' },
              { label: 'Save as Loading Screen', value: 'loading' },
              { label: 'Save to System + Content + PC', value: 'all' },
            ],
            slot: 'destination',
          },
          why: 'Waiting for your chosen save destination before saving.',
        };
      }
      return {
        score: 2.3,
        args: { destination: dests[0], destinations: dests, draftId: ctx?.memory?.own?.pendingVideo?.draftId },
        sure: true,
        why: `User approved saving video draft to ${dests.join(' + ')}.`,
      };
    },
    async run(args, ctx) {
      if (args.acknowledgeOnly) return { text: 'Approved — saving to your chosen destination.' };
      const targetId = args.draftId || ctx?.memory?.own?.pendingVideo?.draftId;
      let draft = targetId ? DRAFT_MAP.get(targetId) : null;
      if (!draft && DRAFT_MAP.size) {
        const all = [...DRAFT_MAP.values()];
        draft = all[all.length - 1];
      }
      if (!draft?.blob && !ctx?.mockSave) {
        return { ok: false, text: 'There is no video draft waiting for approval right now. Ask me to shoot or edit a video first.' };
      }

      let dests = Array.isArray(args.destinations) && args.destinations.length
        ? args.destinations
        : (args.destination === 'all' ? ['system', 'content', 'pc'] : [args.destination || 'pc']);
      dests = [...new Set(dests)];

      const ve = editorOf(ctx);
      const savedLabels = [];
      const heroTargetIds = Array.isArray(draft.shootSpec?.targetIds) ? draft.shootSpec.targetIds.map(String).filter(Boolean) : [];
      const heroLabel = typeof draft.shootSpec?.heroLabel === 'string' ? draft.shootSpec.heroLabel.trim() : '';
      for (const dest of dests) {
        if (ctx?.mockSave) {
          await ctx.mockSave(dest, draft, { heroTargetIds, heroLabel });
          savedLabels.push(dest.toUpperCase());
          continue;
        }
        if (ve?.saveRenderedBlob) {
          await ve.saveRenderedBlob(dest, draft.blob, {
            name: draft.label,
            mime: draft.mime,
            width: draft.width,
            height: draft.height,
            fps: draft.fps,
            duration: draft.duration,
            heroTargetIds,
            heroLabel,
          });
        } else if (dest === 'pc') {
          const safe = (draft.label || 'video').replace(/[^a-z0-9_-]+/gi, '_');
          await saveBlobToPc(draft.blob, `${safe}_${Date.now()}.webm`, { 'video/webm': ['.webm'] });
        } else {
          const bucket = dest === 'loading' ? 'loading_videos' : dest === 'content' ? 'content_videos' : 'system_clips';
          await saveMediaItem({
            bucket,
            name: draft.label,
            mime: draft.mime || 'video/webm',
            width: draft.width || 1280,
            height: draft.height || 720,
            fps: draft.fps || 30,
            duration: draft.duration || 5,
            blob: draft.blob,
            heroTargetIds,
            heroLabel,
          });
        }
        if (!draft.savedTargets.includes(dest)) draft.savedTargets.push(dest);
        savedLabels.push(dest === 'pc' ? 'My PC' : dest === 'system' ? 'System Clips' : dest === 'content' ? 'HTML Content' : 'Loading Screen');
      }

      draft.status = `Saved (${savedLabels.join(', ')})`;
      if (ctx?.memory?.own?.pendingVideo) ctx.memory.own.pendingVideo.status = draft.status;
      const bindNote = dests.includes('content') && (heroTargetIds.length || heroLabel)
        ? ` Bound to building "${heroLabel || heroTargetIds[0]}" for HTML Export.`
        : '';

      return {
        text: `Approved & saved "${draft.label}" to: ${savedLabels.join(' + ')}.${bindNote}`,
        changes: [{ what: 'Saved Video', from: 'Awaiting Approval', to: savedLabels.join(' + ') }],
        value: { draftId: draft.draftId, savedTo: dests, heroTargetIds, heroLabel },
      };
    },
  },
];
