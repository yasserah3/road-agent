// Brain · the vocabulary the spelling corrector reads against: everyday English, every word of the
// lexicon, then (added by knowledge.js) the program's own labels, commands, manual and scene names, and
// (phase 2) the words learned from the daily training text.
import { Vocabulary } from './language.js';
import { COMMON_ENGLISH } from './english.js';
import * as L from './lexicon.js';
import { DOMAIN_VOCAB } from './domain.js';

export function baseVocabulary() {
  const V = new Vocabulary();
  for (const w of COMMON_ENGLISH) V.add(w, 2, 'english');
  const keys = obj => Object.keys(obj).forEach(k => V.addText(k.replace(/_/g, ' '), 3, 'lexicon'));
  [L.VERBS, L.PHRASAL, L.IRREGULAR, L.NUM_WORDS, L.NUM_SCALE, L.ORDINALS, L.FACTORS, L.UNITS, L.DIRECTIONS, L.AXES, L.SPIN, L.RELATIONS,
   L.SUPERLATIVES, L.COMPARATIVES, L.AMOUNTS, L.COLORS, L.COLOR_MODS, L.KELVIN, L.TIMES, L.PRONOUNS, L.VISIBLE_WORDS, L.TYPE_WORDS, L.CONCEPTS, L.OBJECT_WORDS].forEach(keys);
  Object.values(L.IRREGULAR).forEach(w => V.add(w, 2, 'lexicon'));
  for (const set of [L.STOP, L.ON_WORDS, L.OFF_WORDS, L.YES, L.NO, L.GREETINGS, L.THANKS, L.QUESTION_WORDS, L.ALL_WORDS, L.SELECTED_WORDS]) for (const w of set) V.addText(w, 2, 'lexicon');
  for (const ws of Object.values(L.OBJECT_WORDS)) ws.forEach(w => V.addText(w, 3, 'objects'));
  for (const ws of Object.values(L.CONCEPTS)) ws.forEach(w => V.addText(w, 3, 'concepts'));
  for (const ws of Object.values(L.TYPE_WORDS)) ws.forEach(w => V.addText(w, 3, 'types'));
  L.FRAMING.forEach(w => V.addText(w, 1, 'lexicon'));
  DOMAIN_VOCAB.forEach(w => V.addText(w, 3, 'domain'));
  ['context', 'memory', 'memories', 'remember', 'remembered', 'recall', 'forget', 'meaning', 'meanings', 'phrase', 'phrases', 'semantic', 'learned', 'teach', 'confidence', 'guess', 'guesses', 'globally', 'everywhere', 'system', 'project', 'projects', 'snapshot', 'snapshots', 'history', 'topic', 'topics', 'limit', 'capacity', 'token', 'tokens', 'actions', 'recent', 'recently'].forEach(w => V.add(w, 3, 'domain'));
  ['cinema', 'cinematic', 'cinematography', 'hero', 'showcase', 'trailer', 'commercial', 'promo', 'reshoot', 'boulevard', 'chase', 'studio', 'scenario', 'directing', 'shooting', 'editing', 'colorist', 'pipeline', 'workflow', 'sightline', 'camera', 'cameras', 'cam', 'rig', 'rigs', 'lens', 'lenses', 'focal', 'fov', 'sensor', 'fullframe', 'super35', 'apsc', 'mft', 'imax', 'anamorphic', 'bokeh', 'dof', 'rack', 'focuspull', 'aperture', 'fstop', 'hyperfocal', 'photoreal', 'supersample', 'supersampling', 'samples', 'webcodecs', 'bind', 'attach', 'standalone', 'iso', 'shutter', 'kelvin', 'exposure', 'frustum', 'passepartout', 'orthographic', 'tilt', 'shift', 'dutch', 'roll', 'pan', 'dolly', 'crane', 'boom', 'jib', 'truck', 'pedestal', 'orbit', 'arc', 'vertigo', 'corkscrew', 'spiral', 'flyover', 'flythrough', 'walkthrough', 'steadicam', 'establishing', 'storyboard', 'multicam', 'montage', 'timeline', 'timelines', 'clip', 'clips', 'trim', 'split', 'splice', 'ripple', 'slip', 'speed', 'slowmo', 'timelapse', 'fps', 'bitrate', 'codec', 'webm', 'mp4', 'lut', 'luts', 'lift', 'gamma', 'gain', 'offset', 'teal', 'orange', 'archviz', 'kodak', 'noir', 'vignette', 'vignetting', 'grain', 'sharpen', 'glow', 'blur', 'crossfade', 'dissolve', 'wipe', 'fade', 'fairlight', 'audio', 'volume', 'mute', 'unmute', 'eq', 'reverb', 'compressor', 'approve', 'approved', 'confirm', 'content', 'loading', 'draft', 'preview'].forEach(w => V.add(w.toLowerCase(), 3, 'domain'));
  // drawn pictures and textures (skills/media_paint.js): words the spelling corrector must keep
  'skyline skylines cityscape cityscapes seascape seascapes landscape landscapes scenery vista vistas synthwave vaporwave retro wooden plank planks intro outro countdown counter watercolour watercolor watercolours aurora lighthouse lighthouses windmill windmills sailboat sailboats dune dunes cactus cacti palm palms terrazzo cobble cobbles cobblestone cobblestones camo camouflage marble tiles tile seamless tileable palette palettes swatch swatches kinetic typography starry misty foggy snowy rainy stormy sunrise sunset dusk dawn twilight balloons balloon illustrate illustration illustrations doodle meadow meadows canyon canyons glacier glaciers waterfall waterfalls tundra leather rust rusty asphalt concrete brick bricks checker checkered chequered stripes striped polka dots gradient poster postcard wallpaper sketch sketches painting paintings artwork seagulls birds northern lights rainbow volcano harbour harbor cottage cabin village prairie farmland countryside photorealistic photoreal realistic lifelike hyperrealistic comfyui automatic1111 a1111 forge stability openai dalle sdxl controlnet img2img txt2img checkpoint checkpoints prompt prompts negative seed denoise denoising diffusion generative restyle'.split(' ').forEach(w => V.add(w, 3, 'domain'));
  return V;
}
