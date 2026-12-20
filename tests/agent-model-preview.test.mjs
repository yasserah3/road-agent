import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const ui = await readFile(new URL('../road_texture/ui/agent/ui.js', import.meta.url), 'utf8');
const skill = await readFile(new URL('../road_texture/ui/agent/skills/model3d.js', import.meta.url), 'utf8');

test('generated 3D model preview survives chat result persistence', () => {
  assert.match(skill, /modelPreview:\s*\{\s*id:\s*r\.id[\s\S]*?glb_url:\s*r\.glb_url/);
  assert.match(ui, /if \(r\.modelPreview\?\.id && r\.modelPreview\?\.glb_url\) o\.modelPreview = \{/);
  for (const field of ['id:', 'name:', 'glb_url:', 'source:', 'provider_name:', 'size:']) {
    assert.ok(ui.includes(field), `Expected persisted model preview field ${field}`);
  }
});

test('chat result renderer mounts the interactive preview from the persisted model reference', () => {
  assert.match(ui, /if \(r\.modelPreview\) \{[\s\S]*?mountModelPreview\(preview, r\.modelPreview\)/);
  assert.match(ui, /if \(r\.modelPreview && !faded\)[\s\S]*?Approve & add to scene/);
});
