import test from 'node:test';
import assert from 'node:assert/strict';
import {materialGraph, editState, deletion, materialSources} from '../road_texture/ui/material-nodes.js';

const linked = (g, from, to) => g.links.some(([a, , b, input]) => a === from && `${b}.${input}` === to);
const steel = {id: 'abcdef123456', name: 'Steel', kind: 'udim', tiles: [1001, 1002], revision: 'r1', sources: ['base_color', 'roughness', 'metallic', 'normal', 'height', 'specular', 'ambient_occlusion'], unlinked: [], metallic: true, has_alpha: true};

test('the node graph wires every map of a material into the Principled BSDF and the output', () => {
  const full = materialGraph(steel);
  for (const [from, to] of [['base_color', 'bsdf.Base Color'], ['base_color', 'bsdf.Alpha'], ['roughness', 'bsdf.Roughness'], ['metallic', 'bsdf.Metallic'], ['normal', 'nmap.Color'], ['nmap', 'bump.Normal'], ['height', 'bump.Height'], ['bump', 'bsdf.Normal'], ['specular', 'bsdf.Specular Tint'], ['ambient_occlusion', 'bsdf.Ambient Occlusion'], ['bsdf', 'out.Surface']])
    assert.ok(linked(full, from, to), from + ' → ' + to);
  assert.match(full.nodes.find(n => n.id === 'base_color').notes[0], /UDIM atlas · 2 tiles/);
  assert.equal(full.nodes.find(n => n.id === 'height').image, '/api/object-materials/abcdef123456/source/height?v=r1');
  const ids = full.nodes.map(n => n.x + ',' + n.y);
  assert.equal(new Set(ids).size, ids.length, 'nodes do not share a position');
});

test('older materials list their maps from the render channels', () => {
  assert.deepEqual(materialSources({channels: ['base_color', 'metallic_roughness', 'normal'], metallic: false}), ['base_color', 'roughness', 'normal']);
  const plain = materialGraph({id: 'abcdef123456', name: 'Paint', kind: 'standard', channels: ['base_color', 'metallic_roughness'], metallic: false});
  assert.ok(!plain.nodes.some(n => ['nmap', 'bump', 'metallic'].includes(n.id)));
  assert.equal(plain.nodes.find(n => n.id === 'bsdf').inputs.find(i => i[0] === 'Metallic')[2], '0.000', 'unconnected inputs show their value');
});

test('deleting a wire disconnects its map, deleting a node removes it, and edits replay for undo', () => {
  const graph = materialGraph(steel);
  const wire = graph.links.find(l => l[0] === 'roughness');
  assert.deepEqual(deletion({wire}), {op: 'unlink', channel: 'roughness'});
  assert.ok(deletion({wire: graph.links.find(l => l[0] === 'bsdf')}).error, 'the output wire stays');
  assert.deepEqual(deletion({node: graph.nodes.find(n => n.id === 'height')}), {op: 'remove', channel: 'height'});
  assert.deepEqual(deletion({node: graph.nodes.find(n => n.id === 'nmap')}), {op: 'unlink', channel: 'normal'});
  assert.ok(deletion({node: graph.nodes.find(n => n.id === 'bsdf')}).error);
  const ops = [{op: 'unlink', channel: 'roughness'}, {op: 'remove', channel: 'height'}, {op: 'unlink', channel: 'normal'}, {op: 'replace', channel: 'base_color', preview: 'blob:new'}];
  const edited = materialGraph(steel, editState(steel, ops));
  assert.ok(edited.nodes.some(n => n.id === 'roughness' && !n.linked), 'a disconnected map keeps its node');
  assert.ok(!linked(edited, 'roughness', 'bsdf.Roughness'));
  assert.equal(edited.nodes.find(n => n.id === 'bsdf').inputs.find(i => i[0] === 'Roughness')[2], '0.500');
  assert.ok(!edited.nodes.some(n => n.id === 'height' || n.id === 'bump' || n.id === 'nmap'));
  assert.equal(edited.nodes.find(n => n.id === 'base_color').image, 'blob:new');
  const undone = materialGraph(steel, editState(steel, ops.slice(0, 1)));
  assert.ok(undone.nodes.some(n => n.id === 'height'), 'undo replays the remaining edits');
  const relinked = materialGraph(steel, editState(steel, [...ops, {op: 'link', channel: 'roughness'}]));
  assert.ok(linked(relinked, 'roughness', 'bsdf.Roughness'));
});

test('the Alpha wire is its own connection: deleting it keeps Base Color', () => {
  const meta = {id: 'abcdef123456', name: 'Atlas', kind: 'udim', tiles: [1001], sources: ['base_color'], unlinked: [], has_alpha: true, source_alpha: true};
  const graph = materialGraph(meta), wire = graph.links.find(l => l[3] === 'Alpha');
  assert.ok(wire, 'an alpha wire'); assert.deepEqual(deletion({wire}), {op: 'unlink', channel: 'alpha'});
  const after = materialGraph(meta, editState(meta, [{op: 'unlink', channel: 'alpha'}]));
  assert.ok(after.links.some(l => l[3] === 'Base Color'), 'base colour stays connected');
  assert.ok(!after.links.some(l => l[3] === 'Alpha'), 'alpha is disconnected');
  assert.equal(after.nodes.find(n => n.id === 'bsdf').inputs.find(i => i[0] === 'Alpha')[2], '1.000');
  // Saved without alpha: has_alpha is false, but the image still has it, so the wire can come back.
  const saved = {...meta, has_alpha: false, unlinked: ['alpha']};
  assert.ok(!materialGraph(saved).links.some(l => l[3] === 'Alpha'));
  assert.ok(materialGraph(saved, editState(saved, [{op: 'link', channel: 'alpha'}])).links.some(l => l[3] === 'Alpha'));
});
