import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const editor=await readFile(new URL('../road_texture/ui/original-slot-editor.js',import.meta.url),'utf8');
const viewer=await readFile(new URL('../road_texture/ui/view3d.js',import.meta.url),'utf8');

test('original material editor shows current and newly selected map images',()=>{
  assert.match(editor,/record\.maps\[channel\]\?\.url\|\|record\.maps\[channel\]\?\.preview/);
  assert.match(editor,/reader\.readAsDataURL\(selected\)/);
  assert.match(editor,/New map preview · not saved yet/);
  assert.match(editor,/function previewOf\(texture\)/);
});

test('tiled original materials use one stochastic UV pattern for all PBR map samples',()=>{
  assert.match(viewer,/function stochasticPatch\(m\)/);
  assert.match(viewer,/m\.userData\.original_slot_tiling/);
  assert.match(viewer,/stochasticPatch\(m\)/);
  for(const channel of ['map','normalMap','roughnessMap','metalnessMap','aoMap','emissiveMap','alphaMap','specularColorMap','bumpMap'])
    assert.ok(viewer.includes(channel),channel+' sampling is covered');
  assert.match(viewer,/a \* \( 1\.0 - f\.x - f\.y \) \+ b \* f\.x \+ c \* f\.y/);
  // samples use the surface UV gradients, so tile borders draw no mip seams
  assert.match(viewer,/textureGrad\( t, p, gx, gy \)/);
  assert.match(viewer,/rtaStochasticSample\( /);
});
