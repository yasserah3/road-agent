import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const loader = await readFile(new URL('../road_texture/ui/vendor/three/addons/loaders/GLTFLoader.js', import.meta.url), 'utf8');

test('GLTF import treats an omitted metallic factor as dielectric without overriding authored metal', () => {
  assert.match(loader, /const isBlenderAsset = \/Blender\/i\.test\( json\.asset\?\.generator \|\| '' \);/);\n  assert.match(loader, /materialParams\.metalness = metallicRoughness\.metallicFactor !== undefined \? metallicRoughness\.metallicFactor : \( isBlenderAsset \? 0\.0 : 1\.0 \);/);
  assert.match(loader, /assignTexture\( materialParams, 'metalnessMap', metallicRoughness\.metallicRoughnessTexture \)/);
  assert.match(loader, /materialParams\.roughness = metallicRoughness\.roughnessFactor !== undefined \? metallicRoughness\.roughnessFactor : 1\.0;/);
});
