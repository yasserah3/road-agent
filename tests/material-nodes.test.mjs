import test from 'node:test';
import assert from 'node:assert/strict';
import {materialGraph} from '../road_texture/ui/material-nodes.js';

const linked = (g, from, to) => g.links.some(([a, , b, input]) => a === from && `${b}.${input}` === to);
test('the node graph wires every map of a material into the Principled BSDF and the output', () => {
  const full = materialGraph({id: 'abcdef123456', name: 'Steel', kind: 'udim', tiles: [1001, 1002], channels: ['base_color', 'metallic_roughness', 'normal', 'height', 'specular', 'ambient_occlusion'], input_channels: ['glossiness'], metallic: true, has_alpha: true});
  for (const [from, to] of [['base', 'bsdf.Base Color'], ['base', 'bsdf.Alpha'], ['mr', 'sep.Color'], ['sep', 'bsdf.Roughness'], ['sep', 'bsdf.Metallic'], ['normal', 'nmap.Color'], ['nmap', 'bump.Normal'], ['height', 'bump.Height'], ['bump', 'bsdf.Normal'], ['spec', 'bsdf.Specular Tint'], ['ao', 'bsdf.Ambient Occlusion'], ['bsdf', 'out.Surface']])
    assert.ok(linked(full, from, to), from + ' → ' + to);
  assert.match(full.nodes.find(n => n.id === 'mr').notes.join(' '), /inverted from glossiness/);
  assert.match(full.nodes.find(n => n.id === 'base').notes[0], /UDIM atlas · 2 tiles/);
  assert.equal(full.nodes.find(n => n.id === 'height').image, '/api/object-materials/abcdef123456/height');
  const plain = materialGraph({id: 'abcdef123456', name: 'Paint', kind: 'standard', channels: ['base_color', 'metallic_roughness'], input_channels: ['base_color'], metallic: false});
  assert.ok(!plain.nodes.some(n => ['nmap', 'bump', 'height'].includes(n.id)));
  assert.ok(!linked(plain, 'sep', 'bsdf.Metallic'));
  assert.equal(plain.nodes.find(n => n.id === 'bsdf').inputs.find(i => i[0] === 'Metallic')[2], '0.000', 'unconnected inputs show their value');
  const ids = plain.nodes.map(n => n.id + ':' + n.x + ',' + n.y);
  assert.equal(new Set(ids).size, ids.length, 'nodes do not share a position');
});
