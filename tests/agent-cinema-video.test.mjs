import test from 'node:test';
import assert from 'node:assert/strict';

import * as Cine from '../road_texture/ui/agent/cinematography.js';
import { Brain, Memory } from '../road_texture/ui/agent/brain.js';
import { Skills } from '../road_texture/ui/agent/skills/registry.js';
import { cinemaVideoSkills, getDraftMap } from '../road_texture/ui/agent/skills/cinema_video.js';
import { systemSkills } from '../road_texture/ui/agent/skills/system.js';
import { conversationSkills } from '../road_texture/ui/agent/skills/conversation.js';
import { templateSkills } from '../road_texture/ui/agent/skills/template.js';
import { nodeTypeMap, buildCinemaPipelineGraph, groupGraphByProcess, PROCESS_GROUPS } from '../road_texture/ui/agent/nodes.js';
import { baseVocabulary } from '../road_texture/ui/agent/vocab.js';
import { applyHtmlExportCustomizations } from '../road_texture/ui/html-export-modal.js';

function createMockKnowledge() {
  const vocab = baseVocabulary();
  vocab.addText('tower building plaza sky villa camera video clip timeline grade lut teal orange vignette trailer commercial rack focus photoreal samples bind scenario directing shooting editing colorist pipeline template nodes group', 3, 'domain');
  const layers = [
    { id: 'layer_tower', name: 'Sky Tower', role: 'building', _agWords: ['sky', 'tower', 'building'] },
    { id: 'layer_villa', name: 'Villa 2', role: 'building', _agWords: ['villa', '2', 'house', 'building'] },
  ];
  return {
    known: w => vocab.has(w),
    vocab,
    vocabulary: vocab,
    sceneWords: new Set(['tower', 'plaza', 'building', 'sky', 'villa']),
    layers: () => layers,
    nodesOf: () => [],
    isName: w => ['tower', 'plaza', 'building', 'sky', 'villa'].includes(String(w || '').toLowerCase()),
    controlsFor: () => [],
    commandsFor: () => [],
    labelsSaidIn: () => [],
    scanControls: () => [],
    scanObjects: () => [],
    displayValue: () => '',
    where: () => '',
    skillsFor: () => [],
    manualFor: () => [],
    explain: () => null,
    describeScene: () => '',
  };
}

function createHarness() {
  const K = createMockKnowledge();
  const skills = new Skills().add(...cinemaVideoSkills, ...templateSkills, ...conversationSkills, ...systemSkills);
  const brain = new Brain({ K, skills });

  const studioCameras = [];
  let camSeq = 1;
  const mockStudio = {
    createCamera(opts = {}) {
      const c = {
        id: `cam_${camSeq}`,
        name: opts.name || `Camera ${camSeq}`,
        pos: opts.pos || [10, 5, 16],
        quat: opts.quat || [0, 0, 0, 1],
        focal: opts.focal || 35,
        fov: opts.fov || 40,
        sensorPreset: opts.sensorPreset || '35mm',
        aspect: opts.aspect || '16:9',
        dof: !!opts.dof,
        fstop: opts.fstop || 4.0,
        focusDist: opts.focusDist || 15,
        exposure: opts.exposure || 0,
        iso: opts.iso || 100,
        whiteBalance: opts.whiteBalance || 6500,
        shutter: opts.shutter || '1/125',
      };
      camSeq++;
      studioCameras.push(c);
      return c;
    },
    duplicateCamera(idOrName) {
      const src = mockStudio.getCamera(idOrName) || studioCameras[0];
      if (!src) return null;
      return mockStudio.createCamera({ ...src, name: `${src.name} copy` });
    },
    deleteCamera(id) {
      const idx = studioCameras.findIndex(c => c.id === id);
      if (idx >= 0) studioCameras.splice(idx, 1);
    },
    getCamera(idOrName) {
      if (!idOrName) return studioCameras[0] || null;
      const s = String(idOrName).toLowerCase();
      const hit = studioCameras.find(c => c.id === idOrName || c.name.toLowerCase() === s || c.name.toLowerCase().includes(s));
      if (hit) return hit;
      const ord = /^cam(?:era)?\s*(\d+)$/i.exec(s);
      if (ord) return studioCameras[Number(ord[1]) - 1] || null;
      return null;
    },
    getCameras: () => studioCameras,
    updateCamera(idOrName, patch = {}) {
      const c = mockStudio.getCamera(idOrName);
      if (!c) return null;
      Object.assign(c, patch);
      return c;
    },
    setCameraPose(idOrName, patch = {}) {
      return mockStudio.updateCamera(idOrName, patch);
    },
    enterCameraView(idOrName) {
      return mockStudio.getCamera(idOrName);
    },
    exitCameraView() {},
    async recordCameraSequence({ duration = 4, fps = 30, width = 1280, height = 720, samplesPerFrame = 1, dof = null, onFrame }) {
      const c = studioCameras[0] || mockStudio.createCamera();
      mockStudio.lastRecordedCamSeq = { duration, fps, width, height, samplesPerFrame, dof };
      if (onFrame) onFrame({ index: 0, frames: 2, u: 0.5, elapsedSec: 1, duration, camData: c });
      return { blob: new Blob(['mock-cam-webm'], { type: 'video/webm' }), mime: 'video/webm', width, height, fps, duration };
    },
  };

  const savedViews = [{ name: 'Front Hero', position: [0, 6, 22], target: [0, 3, 0], fov: 45 }];
  const mockView = {
    camera: { position: { toArray: () => [0, 6, 22] }, fov: 45, aspect: 16 / 9, updateProjectionMatrix() {} },
    controls: { target: { toArray: () => [0, 2, 0] } },
    recordedPaths: [],
    shotsPanel: {
      list: () => savedViews,
      addCurrentView: (name) => {
        const v = { name: name || `View ${savedViews.length + 1}`, position: [0, 6, 22], target: [0, 2, 0], fov: 45 };
        savedViews.push(v);
        return v;
      },
    },
    setPose(pos, target, fov) {
      mockView.lastPose = { pos, target, fov };
      return true;
    },
    async recordPathBlob({ shots, seconds = 6, width = 1280, height = 720, fps = 30, samplesPerFrame = 1, dof = null }) {
      mockView.lastRecordedPath = { shots, seconds, width, height, fps, samplesPerFrame, dof };
      mockView.recordedPaths.push(mockView.lastRecordedPath);
      return { blob: new Blob([`mock-path-${shots.length}`], { type: 'video/webm' }), mime: 'video/webm', width, height, fps, duration: seconds };
    },
  };

  const editorCalls = [];
  const editorMedia = [];
  let editorTl = null;
  const mockEditor = {
    async importBlob(spec) {
      const asset = { id: `med_${editorMedia.length + 1}`, ...spec };
      editorMedia.unshift(asset);
      editorCalls.push({ fn: 'importBlob', asset });
      return asset;
    },
    findMedia: (id) => editorMedia.find(m => m.id === id) || editorMedia[0] || null,
    getActiveTimeline: () => editorTl,
    createTimelineFromMedia(asset) {
      editorTl = {
        id: 'tl_1', name: `${asset.name} Timeline`, width: asset.width, height: asset.height, fps: asset.fps,
        clips: [{
          id: 'cl_1', mediaId: asset.id, name: asset.name, kind: 'video', trackId: 'V1',
          start: 0, duration: asset.duration || 6, trimIn: 0, speed: 1, opacity: 1, posX: 0, posY: 0, scale: 1, rot: 0,
          grade: { ...Cine.COLOR_GRADE_RECIPES.neutral }, audio: { volume: 100, muted: false }, effects: [],
          transitionIn: '', transitionOut: '',
        }],
      };
      editorCalls.push({ fn: 'createTimelineFromMedia', tl: editorTl });
      return editorTl;
    },
    assembleSequence(opts) {
      editorTl = {
        id: `tl_${Date.now()}`, name: opts.name, width: opts.width, height: opts.height, fps: opts.fps,
        clips: (editorMedia.length ? editorMedia : [{ id: 'med_fallback', name: 'Clip 1', duration: 4 }]).map((m, i) => ({
          id: `cl_${i + 1}`, mediaId: m.id, name: m.name, kind: 'video', trackId: 'V1',
          start: i * 4, duration: 4, trimIn: 0, speed: 1, scale: 1, rot: 0, opacity: 1,
          grade: { ...Cine.COLOR_GRADE_RECIPES[opts.lut || 'neutral'] }, audio: { volume: 100, muted: false }, effects: [],
        })),
      };
      editorCalls.push({ fn: 'assembleSequence', opts });
      return editorTl;
    },
    selectClip: () => editorTl?.clips[0] || null,
    trimClip(id, patch) {
      const c = editorTl?.clips[0];
      if (!c) return null;
      if (patch.trimIn != null) c.trimIn = patch.trimIn;
      if (patch.duration != null) c.duration = patch.duration;
      if (patch.trimEndDelta != null) c.duration = Math.max(0.5, c.duration + patch.trimEndDelta);
      editorCalls.push({ fn: 'trimClip', patch });
      return c;
    },
    splitClip(id, atTime) {
      const c = editorTl?.clips[0];
      if (!c) return null;
      const right = { ...c, id: `cl_split_${editorTl.clips.length + 1}`, start: atTime || c.duration / 2, duration: c.duration / 2 };
      c.duration = right.start - c.start;
      editorTl.clips.push(right);
      editorCalls.push({ fn: 'splitClip', atTime });
      return right;
    },
    deleteClip() { editorCalls.push({ fn: 'deleteClip' }); return true; },
    duplicateClip() { editorCalls.push({ fn: 'duplicateClip' }); return editorTl?.clips[0]; },
    setClipSpeed(id, sp) {
      const c = editorTl?.clips[0];
      if (!c) return null;
      c.speed = sp;
      c.duration = Number((c.duration / sp).toFixed(2));
      editorCalls.push({ fn: 'setClipSpeed', sp });
      return c;
    },
    setClipGrade(id, patch) {
      const c = editorTl?.clips[0];
      if (!c) return null;
      Object.assign(c.grade, patch);
      editorCalls.push({ fn: 'setClipGrade', patch });
      return c.grade;
    },
    addClipEffect(id, fx) {
      const c = editorTl?.clips[0];
      if (!c) return null;
      c.effects.push(fx);
      editorCalls.push({ fn: 'addClipEffect', fx });
      return c.effects;
    },
    clearClipEffects() { editorCalls.push({ fn: 'clearClipEffects' }); return []; },
    setClipTransition(id, tr) { editorCalls.push({ fn: 'setClipTransition', tr }); return tr; },
    updateTimeline(patch) { Object.assign(editorTl, patch); editorCalls.push({ fn: 'updateTimeline', patch }); return editorTl; },
    setClipTransform(id, patch) { Object.assign(editorTl.clips[0], patch); editorCalls.push({ fn: 'setClipTransform', patch }); return editorTl.clips[0]; },
    setClipAudio(id, patch) { Object.assign(editorTl.clips[0].audio, patch); editorCalls.push({ fn: 'setClipAudio', patch }); return editorTl.clips[0].audio; },
    async renderTimelineBlob() {
      editorCalls.push({ fn: 'renderTimelineBlob', tl: editorTl?.name });
      return {
        blob: new Blob([`edited-${editorCalls.length}`], { type: 'video/webm' }),
        mime: 'video/webm',
        width: editorTl?.width || 1280,
        height: editorTl?.height || 720,
        fps: editorTl?.fps || 30,
        duration: editorTl?.clips?.[0]?.duration || 5,
        timelineName: editorTl?.name || 'Edited Timeline',
      };
    },
  };

  const saves = [];
  const memory = new Memory();
  const ctx = {
    K,
    skills,
    memory,
    mockStudio,
    mockView,
    mockEditor,
    mockMetrics: { empty: false, center: [0, 4, 0], size: [26, 12, 22], radius: 18, minY: 0, maxY: 12, obstacles: [] },
    async mockSave(dest, draft, extra = {}) {
      saves.push({
        dest,
        draftId: draft.draftId,
        label: draft.label,
        heroTargetIds: extra.heroTargetIds || draft.shootSpec?.targetIds || [],
        heroLabel: extra.heroLabel || draft.shootSpec?.heroLabel || '',
      });
    },
    pushUndo: (fn, name) => `undo_${name || 'step'}`,
    say: () => {},
  };

  return { K, skills, brain, memory, ctx, studioCameras, editorCalls, saves };
}

test('cinematography optical math & DoF solver are exact', () => {
  const fov35 = Cine.focalToFovDeg(35, 36, 16 / 9);
  const backMm = Cine.fovToFocalMm(fov35, 36, 16 / 9);
  assert.ok(Math.abs(backMm - 35) < 0.1, `Expected 35mm roundtrip, got ${backMm}`);

  const shallow = Cine.computeDofMetrics({ focalMm: 85, fstop: 1.4, focusDistM: 12 });
  const deep = Cine.computeDofMetrics({ focalMm: 85, fstop: 16, focusDistM: 12 });
  assert.ok(shallow.farM < deep.farM, 'f/1.4 must have shallower DoF than f/16');
  assert.ok(shallow.nearM > 11 && shallow.farM < 13);

  const r916 = Cine.resolutionFor('1080p', '9:16');
  assert.ok(r916.height > r916.width && r916.height === 1920);
});

test('cinematography obstacle avoidance & Hitchcock Vertigo math invariant', () => {
  const box = { min: [-2, 0, 8], max: [2, 10, 12] };
  const safe = Cine.enforceSightlineSafety([0, 3, 10], [0, 3, 0], [box], { minGroundY: 1, clearance: 1.5 });
  const inside = safe[0] >= box.min[0] && safe[0] <= box.max[0] && safe[1] <= box.max[1] && safe[2] >= box.min[2] && safe[2] <= box.max[2];
  assert.equal(inside, false, 'Safe camera position must steer out of obstacle box');

  const v = Cine.planVertigoPath({ center: [0, 4, 0], radius: 15, referenceFov: 45, duration: 5, samples: 16 });
  const products = v.shots.map(s => {
    const d = Cine.vLen(Cine.vSub(s.position, [0, 4, 0]));
    return d * Math.tan((s.fov * Math.PI / 180) * 0.5);
  });
  for (let i = 1; i < products.length; i++) {
    assert.ok(Math.abs(products[i] - products[0]) < 0.05, `Vertigo apparent height invariant broken at step ${i}`);
  }
});

test('camera creation, storyboard rigs, lens, DoF & rig moves work via natural English', async () => {
  const h = createHarness();

  const rCreate = await h.brain.respond('create an 85mm f/1.8 portrait detail camera in 21:9', h.ctx);
  assert.equal(rCreate.steps[0].skill.id, 'camera.create');
  assert.equal(h.studioCameras.length, 1);
  assert.equal(h.studioCameras[0].focal, 85);
  assert.equal(h.studioCameras[0].aspect, '21:9');
  assert.equal(h.studioCameras[0].dof, true);

  const rLens = await h.brain.respond('set Camera 1 lens to 50mm super35', h.ctx);
  assert.equal(rLens.steps[0].skill.id, 'camera.lens');
  assert.equal(h.studioCameras[0].focal, 50);
  assert.equal(h.studioCameras[0].sensorPreset, 'super35');

  const rDof = await h.brain.respond('enable shallow depth of field f/1.4 at 14m', h.ctx);
  assert.equal(rDof.steps[0].skill.id, 'camera.dof');
  assert.equal(h.studioCameras[0].fstop, 1.4);
  assert.equal(h.studioCameras[0].focusDist, 14);

  const rStory = await h.brain.respond('create architectural storyboard cameras around the scene', h.ctx);
  assert.equal(rStory.steps[0].skill.id, 'camera.storyboard');
  assert.equal(h.studioCameras.length, 6); // 1 original + 5 storyboard rigs
});

test('shooting video stages draft in chat for review and NEVER saves without user permission', async () => {
  getDraftMap().clear();
  const h = createHarness();

  const shootPrompts = [
    ['shoot a 360 orbit video 1080p for 6s', 'video.shoot.orbit'],
    ['record a dolly push-in shot video', 'video.shoot.dolly'],
    ['shoot a crane reveal video', 'video.shoot.crane'],
    ['shoot a corkscrew spiral reveal video', 'video.shoot.spiral'],
    ['shoot a vertigo dolly zoom video', 'video.shoot.vertigo'],
    ['shoot an aerial drone flyover video', 'video.shoot.flyover'],
    ['shoot a steadicam walkthrough video', 'video.shoot.walkthrough'],
  ];

  for (const [prompt, expectedSkill] of shootPrompts) {
    const res = await h.brain.respond(prompt, h.ctx);
    assert.equal(res.steps[0].skill.id, expectedSkill, `Expected ${expectedSkill} for "${prompt}"`);
    const out = res.results[0];
    assert.ok(out.video && out.video.draftId, `Expected playable video card for "${prompt}"`);
    assert.equal(out.video.status, 'Draft Preview · Awaiting Approval');
    assert.equal(out.actions.length, 5, 'Should show Save PC, System, Content, Loading, and Open Video Editor actions');
  }

  // Strictly zero saves have happened before explicit user permission!
  assert.equal(h.saves.length, 0);
  assert.ok(h.ctx.memory.own.pendingVideo?.draftId);
});

test('Video Editor editing workflow re-renders preview into chat and waits for approval', async () => {
  getDraftMap().clear();
  const h = createHarness();

  await h.brain.respond('shoot a 360 orbit video', h.ctx);
  assert.equal(h.saves.length, 0);

  const rGrade = await h.brain.respond('apply teal and orange color grade to the video', h.ctx);
  assert.equal(rGrade.steps[0].skill.id, 'video.editor.grade');
  assert.ok(rGrade.results[0].video.draftId);
  assert.match(rGrade.results[0].video.status, /Edited Draft/);

  const rSpeed = await h.brain.respond('speed up the video 1.5x', h.ctx);
  assert.equal(rSpeed.steps[0].skill.id, 'video.editor.speed');

  const rTrim = await h.brain.respond('trim first 1.5 seconds of the clip', h.ctx);
  assert.equal(rTrim.steps[0].skill.id, 'video.editor.cut_trim');

  const rFx = await h.brain.respond('add cinema vignette and title "Grand Plaza" with cross dissolve', h.ctx);
  assert.equal(rFx.steps[0].skill.id, 'video.editor.effects');

  const rAud = await h.brain.respond('mute video audio', h.ctx);
  assert.equal(rAud.steps[0].skill.id, 'video.editor.audio');

  // Still zero auto-saves before user grants approval!
  assert.equal(h.saves.length, 0);

  // Vague approval without destination must ask the user where to save
  const rAsk = await h.brain.respond('yes looks good save it', h.ctx);
  assert.ok(rAsk.ask, 'Vague approval must ask destination (PC / System / Content / Loading)');
  assert.equal(h.saves.length, 0);

  // Explicit approval to Content + PC saves cleanly!
  const rSaveContent = await h.brain.respond('ok save it as content and to my pc', h.ctx);
  assert.equal(rSaveContent.steps[0].skill.id, 'video.approve.save');
  assert.deepEqual(h.saves.map(s => s.dest).sort(), ['content', 'pc']);
  assert.match(h.ctx.memory.own.pendingVideo.status, /Saved/);
});

test('multi-camera assembly, camera navigation, aspect/slow-mo edits, and system/loading saves work end to end', async () => {
  getDraftMap().clear();
  const h = createHarness();

  await h.brain.respond('create storyboard cameras', h.ctx);
  assert.ok(h.studioCameras.length >= 4);

  const rList = await h.brain.respond('list studio cameras', h.ctx);
  assert.equal(rList.steps[0].skill.id, 'camera.view.save');
  assert.match(rList.results[0].text, /Studio Cameras/);

  const rLook = await h.brain.respond('look through Camera 1', h.ctx);
  assert.equal(rLook.steps[0].skill.id, 'camera.lookthrough');

  const rMulti = await h.brain.respond('shoot a multi-cam showcase video', h.ctx);
  assert.equal(rMulti.steps[0].skill.id, 'video.shoot.multicam');
  assert.ok(rMulti.results[0].video.draftId);
  assert.equal(h.saves.length, 0);

  const rTrans = await h.brain.respond('change video aspect to 21:9 4k', h.ctx);
  assert.equal(rTrans.steps[0].skill.id, 'video.editor.transform');

  const rSlow = await h.brain.respond('make the video slow motion 0.5x', h.ctx);
  assert.equal(rSlow.steps[0].skill.id, 'video.editor.speed');

  const rSys = await h.brain.respond('approve and save video to system', h.ctx);
  assert.equal(rSys.steps[0].skill.id, 'video.approve.save');
  assert.equal(h.saves[0].dest, 'system');

  const rLoad = await h.brain.respond('save video as loading screen', h.ctx);
  assert.equal(rLoad.steps[0].skill.id, 'video.approve.save');
  assert.equal(h.saves[1].dest, 'loading');
});

test('cinematic hero video targets a specific named or selected building across clauses', async () => {
  getDraftMap().clear();
  const h = createHarness();
  let lastTargetIds = null;
  h.ctx.mockMetrics = (targetIds) => {
    lastTargetIds = targetIds;
    return targetIds?.includes('layer_tower')
      ? { empty: false, center: [42, 18, -15], size: [14, 36, 14], radius: 22, minY: 0, maxY: 36, obstacles: [] }
      : { empty: false, center: [0, 4, 0], size: [50, 12, 50], radius: 30, minY: 0, maxY: 12, obstacles: [] };
  };

  const res = await h.brain.respond('take a cinematic video and the hero of this video is Sky Tower', h.ctx);
  assert.equal(res.steps.length, 1, 'Two-clause hero request should absorb cleanly into a single video shoot step');
  assert.equal(res.steps[0].skill.id, 'video.shoot.hero');
  assert.deepEqual(lastTargetIds, ['layer_tower']);
  assert.match(res.results[0].video.label, /Sky Tower/);
  // Camera path must stay aimed closely around Sky Tower's bounds, not world origin
  const firstShot = h.ctx.mockView.lastRecordedPath.shots[0];
  assert.ok(Math.abs(firstShot.target[0] - 42) < 1 && Math.abs(firstShot.target[2] + 15) < 1);
  assert.equal(h.saves.length, 0);

  const resVilla = await h.brain.respond('shoot a 360 orbit video around Villa 2', h.ctx);
  assert.equal(resVilla.steps[0].skill.id, 'video.shoot.orbit');
  assert.deepEqual(lastTargetIds, ['layer_villa']);
  assert.match(resVilla.results[0].video.label, /Villa 2/);
});

test('ray-traced occlusion avoidance clears blocked sightlines smoothly', () => {
  const shots = [
    { position: [0, 3, 20], target: [0, 3, 0], fov: 40 },
    { position: [5, 3, 20], target: [0, 3, 0], fov: 40 },
    { position: [10, 3, 20], target: [0, 3, 0], fov: 40 },
  ];
  // Simulate an obstructing building blocking low-altitude rays (y < 9) around x in [3..7]
  const mockRaycast = (origin, dir, maxDist) => {
    if (origin[1] < 9 && origin[0] >= 3 && origin[0] <= 7) {
      return { distance: Math.min(maxDist, 6), point: [origin[0], origin[1], 14] };
    }
    return null;
  };
  const res = Cine.resolveOccludedWaypoints(shots, { raycastFn: mockRaycast, minGroundY: 1 });
  assert.equal(res.adjustedCount, 1);
  assert.ok(res.shots[1].position[1] >= 9, 'Blocked middle waypoint should lift cleanly above obstruction');
});

test('one-shot Director+Editor pipeline, road drive-by, and conversational re-shoot work seamlessly', async () => {
  getDraftMap().clear();
  const h = createHarness();
  h.ctx.mockMetrics = (targetIds) => ({
    empty: false,
    center: targetIds?.includes('layer_tower') ? [42, 18, -15] : [0, 4, 0],
    size: [14, 36, 14],
    radius: 22,
    minY: 0,
    maxY: 36,
    obstacles: [],
  });

  // One-shot prompt: hero focus + LUT grade + vignette + slow motion curve + animated lower-third title
  const rPro = await h.brain.respond(
    'take a golden hour cinematic hero video of Sky Tower with teal and orange grade, vignette, slow motion, and title',
    h.ctx,
  );
  assert.equal(rPro.steps[0].skill.id, 'video.shoot.hero');
  assert.ok(h.editorCalls.some(c => c.fn === 'setClipGrade' && c.patch?.lut === 'tealOrange'));
  assert.ok(h.editorCalls.some(c => c.fn === 'setClipSpeed' && c.sp === 1));
  assert.ok(h.editorCalls.some(c => c.fn === 'addClipEffect' && c.fx?.id === 'fx_vignette'));
  assert.ok(h.editorCalls.some(c => c.fn === 'addClipEffect' && c.fx?.id === 'fx_title' && c.fx?.text === 'Sky Tower'));
  assert.ok(h.editorCalls.some(c => c.fn === 'renderTimelineBlob'));
  assert.equal(h.saves.length, 0, 'Auto-polish pipeline must NOT save until user approves');

  // Conversational re-shoot preserving Sky Tower while altering angle, distance, and resolution
  const rReshoot = await h.brain.respond('re-shoot from the east closer in 4k', h.ctx);
  assert.equal(rReshoot.steps[0].skill.id, 'video.shoot.reshoot');
  assert.equal(h.ctx.memory.own.pendingVideo.shootSpec.heroLabel, 'Sky Tower');
  assert.equal(h.ctx.memory.own.pendingVideo.shootSpec.azimuthDeg, 90);
  assert.equal(h.ctx.memory.own.pendingVideo.shootSpec.resolution, '4k');
  assert.ok(h.ctx.memory.own.pendingVideo.shootSpec.distMul < 1);
  assert.equal(h.saves.length, 0);

  // Road-aware boulevard drive-by tracking Sky Tower
  h.ctx.mockRoadPoints = [
    { p: [20, 0, 5], max: [25, 0.2, 8] },
    { p: [65, 0, 5], max: [70, 0.2, 8] },
  ];
  const rStreet = await h.brain.respond('shoot a street drive-by video of Sky Tower', h.ctx);
  assert.equal(rStreet.steps[0].skill.id, 'video.shoot.street');
  assert.match(rStreet.results[0].video.label, /Sky Tower/);
  assert.equal(h.saves.length, 0);
});

test('planTrailerShots builds 4 contrasting cinematic cuts with rack focus DoF', () => {
  const beats = Cine.planTrailerShots({ center: [0, 5, 0], size: [22, 14, 22], radius: 20, minY: 0 }, { totalDuration: 12, heroLabel: 'Sky Tower' });
  assert.equal(beats.length, 4);
  assert.equal(beats[0].focal, 24);
  assert.equal(beats[1].focal, 35);
  assert.equal(beats[2].focal, 85);
  assert.equal(beats[2].dof, true);
  assert.equal(beats[2].fstop, 1.8);
  assert.ok(beats[2].focusDistEnd > beats[2].focusDistStart, 'Rack focus should sweep near-to-hero');
  assert.equal(beats[3].focal, 28);
});

test('video.shoot.trailer assembles 4 cuts into ONE edited video in chat without saving until approved', async () => {
  const h = createHarness();
  const r = await h.brain.respond('make a cinematic commercial trailer of Sky Tower', h.ctx);
  assert.equal(r.steps[0].skill.id, 'video.shoot.trailer');
  assert.equal(h.ctx.mockView.recordedPaths.length, 4, 'Should shoot 4 separate camera cuts');
  assert.ok(h.ctx.mockView.recordedPaths[2].dof?.enabled, 'Cut 3 should enable real-time DoF bokeh');
  const asm = h.editorCalls.find(c => c.fn === 'assembleSequence');
  assert.ok(asm, 'Should assemble all 4 cuts in Video Editor');
  assert.equal(asm.opts.clips.length, 4);
  assert.equal(asm.opts.lut, 'tealOrange');
  assert.equal(asm.opts.titleText, 'Sky Tower');
  assert.ok(h.editorCalls.some(c => c.fn === 'renderTimelineBlob'));
  assert.ok(r.results[0].video?.draftId);
  assert.equal(h.saves.length, 0, 'Trailer must wait for explicit approval before saving');
});

test('video.shoot.rackfocus + photoreal mode passes DoF focus sweep and samplesPerFrame', async () => {
  const h = createHarness();
  const r = await h.brain.respond('shoot a rack focus video of Sky Tower from 6m to 28m in photoreal quality', h.ctx);
  assert.equal(r.steps[0].skill.id, 'video.shoot.rackfocus');
  const rec = h.ctx.mockView.lastRecordedPath;
  assert.equal(rec.samplesPerFrame, 4);
  assert.equal(rec.dof.enabled, true);
  assert.equal(rec.dof.fstop, 1.8);
  assert.equal(rec.dof.focusDistStart, 6);
  assert.equal(rec.dof.focusDistEnd, 28);
  assert.equal(h.saves.length, 0);
});

test('video.approve.save + video.bind.building + HTML export inject interactive building-bound video player', async () => {
  const h = createHarness();
  const metadataUpdates = [];
  const storedItems = [{ id: 'med_sky_1', name: 'Sky Tower Showcase', bucket: 'content_videos' }];
  h.ctx.mockListMedia = async () => storedItems;
  h.ctx.mockUpdateMediaMetadata = async (id, patch) => {
    metadataUpdates.push({ id, patch });
    const row = storedItems.find(x => x.id === id);
    if (row) Object.assign(row, patch);
    return row;
  };

  // 1. Shoot hero showcase -> approve for HTML content -> verify heroTargetIds propagated
  await h.brain.respond('take a cinematic hero video of Sky Tower', h.ctx);
  const rSave = await h.brain.respond('ok approve and save it as content', h.ctx);
  assert.equal(rSave.steps[0].skill.id, 'video.approve.save');
  assert.equal(h.saves.length, 1);
  assert.equal(h.saves[0].dest, 'content');
  assert.deepEqual(h.saves[0].heroTargetIds, ['layer_tower']);
  assert.equal(h.saves[0].heroLabel, 'Sky Tower');

  // 2. Conversational re-binding skill updates media-store metadata
  const rBind = await h.brain.respond('bind this video to Sky Tower', h.ctx);
  assert.equal(rBind.steps[0].skill.id, 'video.bind.building');
  assert.equal(metadataUpdates.length, 1);
  assert.deepEqual(metadataUpdates[0].patch.heroTargetIds, ['layer_tower']);
  assert.equal(metadataUpdates[0].patch.heroLabel, 'Sky Tower');

  // 3. Exported HTML injects building selection listener & watch button
  const exported = await applyHtmlExportCustomizations('<html><head></head><body><div>Scene</div></body></html>', {
    themeKey: 'glassDark',
    includeHeroVideos: true,
    heroVideos: [{
      id: 'med_sky_1',
      name: 'Sky Tower Commercial',
      heroTargetIds: ['layer_tower'],
      heroLabel: 'Sky Tower',
      dataUrl: 'data:video/webm;base64,AAAA',
    }],
  });
  assert.ok(exported.includes('window.__RTA_HERO_VIDEOS__='), 'Should pack hero videos into HTML');
  assert.ok(exported.includes('road-building-selected'), 'Should bind building click/selection event');
  assert.ok(exported.includes('rtaHeroVidBtn'), 'Should inject floating building Watch Video button');
  assert.ok(exported.includes('rtaHeroVidModal'), 'Should inject fullscreen hero video player modal');
});

test('nodeTypeMap exposes nodes for Scenario, Directing, Shooting, Rendering, Editing, Colorist & single Video Output', () => {
  const h = createHarness();
  const types = nodeTypeMap(h.skills);

  for (const id of [
    'scenario', 'cinema.sightline', 'cinema.render.photoreal', 'cinema.render.webcodecs',
    'cinema.color.wheels', 'out.video',
    'skill:camera.create', 'skill:camera.dof', 'skill:video.shoot.hero',
    'skill:video.shoot.trailer', 'skill:video.shoot.rackfocus',
    'skill:video.editor.effects', 'skill:video.editor.speed', 'skill:video.editor.audio',
    'skill:video.editor.grade', 'skill:video.bind.building', 'skill:video.approve.save',
  ]) {
    assert.ok(types.has(id), `Expected node type ${id} in nodeTypeMap`);
  }

  assert.equal(types.get('scenario').cat, 'scenario');
  assert.equal(types.get('skill:camera.create').cat, 'directing');
  assert.equal(types.get('skill:video.shoot.trailer').cat, 'shooting');
  assert.equal(types.get('skill:video.editor.effects').cat, 'editing');
  assert.equal(types.get('skill:video.editor.grade').cat, 'colorist');
  assert.equal(types.get('cinema.render.webcodecs').cat, 'render');
  assert.equal(types.get('out.video').cat, 'output');
  assert.ok(types.get('skill:video.shoot.trailer').outputs.some(p => p.type === 'video'));
  assert.ok(types.get('cinema.color.wheels').inputs.some(p => p.type === 'video'));
});

test('buildCinemaPipelineGraph & groupGraphByProcess organize 7 process groups wired to ONE Video Output node', () => {
  const h = createHarness();
  const types = nodeTypeMap(h.skills);
  const g = buildCinemaPipelineGraph(types, { heroName: 'Sky Tower' });

  // All 7 distinct process groups present
  const roles = new Set(g.groups.map(grp => grp.role));
  for (const r of Object.keys(PROCESS_GROUPS)) {
    assert.ok(roles.has(r), `Missing process group "${r}"`);
  }

  // Non-overlapping horizontal process columns in order
  const sortedGroups = [...g.groups].sort((a, b) => a.x - b.x);
  for (let i = 1; i < sortedGroups.length; i++) {
    assert.ok(sortedGroups[i].x > sortedGroups[i - 1].x, 'Process group columns should not overlap horizontally');
  }

  // Single unified out.video node at the end receiving rendered video
  const videoOuts = g.nodes.filter(n => n.type === 'out.video');
  assert.equal(videoOuts.length, 1, 'Pipeline must end in ONE out.video node');
  const outId = videoOuts[0].id;
  assert.ok(g.wires.some(w => w.to[0] === outId && w.to[1] === 'video'), 'Final out.video node must have wired video input');

  // Arbitrary ungrouped nodes get grouped and connected to ONE single out.video node
  const rawGraph = {
    nodes: [
      { id: 'n1', type: 'scenario', x: 0, y: 0, values: { title: 'Test' } },
      { id: 'n2', type: 'skill:camera.create', x: 0, y: 0, values: {} },
      { id: 'n3', type: 'skill:video.shoot.hero', x: 0, y: 0, values: {} },
      { id: 'n4', type: 'skill:video.editor.grade', x: 0, y: 0, values: {} },
    ],
    wires: [],
    groups: [],
  };
  const grouped = groupGraphByProcess(rawGraph, types, { arrange: true, singleVideoOutput: true });
  assert.equal(grouped.length, 5, 'Should group scenario, directing, shooting, colorist + output');
  assert.equal(rawGraph.nodes.filter(n => n.type === 'out.video').length, 1);
  assert.ok(rawGraph.wires.length >= 4, 'Should wire stages end-to-end');
});

test('Agent template.cinemaWorkflow & template.groupByProcess view grouped cinema workflow in Template tab', async () => {
  const h = createHarness();
  const types = nodeTypeMap(h.skills);
  let shown = false;
  let currentGraph = { nodes: [], wires: [], groups: [], view: { x: 40, y: 40, k: 1 } };

  const mockEditor = {
    get graph() { return currentGraph; },
    cinemaPipeline(opts) {
      currentGraph = buildCinemaPipelineGraph(types, opts);
      return currentGraph;
    },
    autoGroupByProcess(opts) {
      groupGraphByProcess(currentGraph, types, opts);
      return currentGraph.groups;
    },
    fromSteps() { return 0; },
    load(snap) { currentGraph = snap; },
    render() {},
    fit() {},
  };

  h.ctx.template = {
    types: () => types,
    graph: () => currentGraph,
    editor: () => mockEditor,
    snapshot: () => JSON.parse(JSON.stringify(currentGraph)),
    restore(s) { currentGraph = s; },
    touched() {},
    show() { shown = true; },
    shown: () => shown,
  };

  const r1 = await h.brain.respond('view the cinema workflow in node template for Sky Tower', h.ctx);
  assert.equal(r1.steps[0].skill.id, 'template.cinemaWorkflow');
  assert.equal(shown, true, 'Should open the Template node view');
  assert.equal(currentGraph.groups.length, 7);
  assert.equal(currentGraph.nodes.filter(n => n.type === 'out.video').length, 1);

  const r2 = await h.brain.respond('group everything inside the template node by process', h.ctx);
  assert.equal(r2.steps[0].skill.id, 'template.groupByProcess');
  assert.ok(currentGraph.groups.length >= 6);
});

test('14. Regression: recordVideo with null stopped/progress callbacks does not throw "stopped is not a function"', async () => {
  const { recordVideo } = await import('../road_texture/ui/web-video.js');
  const prevEnc = globalThis.VideoEncoder;
  const prevFrame = globalThis.VideoFrame;
  try {
    globalThis.VideoFrame = class FakeVideoFrame {
      close() {}
    };
    globalThis.VideoEncoder = class FakeVideoEncoder {
      static async isConfigSupported() { return { supported: true }; }
      constructor({ output }) { this._out = output; this.encodeQueueSize = 0; }
      configure() {}
      encode(_frame, { keyFrame }) {
        const buf = new Uint8Array([1, 2, 3, 4]);
        this._out({ byteLength: buf.length, timestamp: 0, type: keyFrame ? 'key' : 'delta', copyTo: dst => dst.set(buf) });
      }
      async flush() {}
      close() {}
    };
    const blob = await recordVideo({
      canvas: {},
      width: 320,
      height: 180,
      fps: 30,
      frames: 3,
      draw: () => {},
      progress: null,
      stopped: null,
    });
    assert.ok(blob instanceof Blob);
    assert.ok(blob.size > 0);
  } finally {
    globalThis.VideoEncoder = prevEnc;
    globalThis.VideoFrame = prevFrame;
  }
});
