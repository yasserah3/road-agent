// Draws the program's own seamless textures (ui/agent/paint/pattern.js) outside the browser.
// usage: node make.mjs <phrases.json> <out dir>      env MODEL_AGENT_TOOLS = folder holding node_modules
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(process.env.MODEL_AGENT_TOOLS + '/package.json');
const { createCanvas, ImageData } = require('@napi-rs/canvas');
globalThis.document = { createElement: () => createCanvas(1, 1) };
globalThis.ImageData = ImageData;
const { describeTexture, makeTexture } = await import('./agent/paint/pattern.js');
const phrases = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const out = process.argv[3];
fs.mkdirSync(out, { recursive: true });
const report = {};
for (const [key, text] of Object.entries(phrases)) {
  const spec = describeTexture(text, { seed: 7 });
  spec.size = 512;
  const tex = makeTexture(spec);
  for (const ch of ['color', 'normal', 'rough']) fs.writeFileSync(`${out}/${key}_${ch}.png`, tex[ch].toBuffer('image/png'));
  report[key] = { phrase: text, kind: spec.kind, metal: tex.metal || 0 };
}
console.log(JSON.stringify(report));
