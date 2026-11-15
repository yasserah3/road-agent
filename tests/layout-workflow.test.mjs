import test from 'node:test';
import assert from 'node:assert/strict';
import {createLayoutWorkflow,layoutInputsReady} from '../road_texture/ui/layout-workflow.js';
test('generated inputs are buildable but only a finished surface is selected for placement',async()=>{
 assert.equal(layoutInputsReady({shape:{id:'shape'},maps:{id:'maps'}}),true);assert.equal(layoutInputsReady({shape:{id:'shape'}}),false);
 let builds=0;const workflow=createLayoutWorkflow(async()=>{builds++;return {id:'surface',url:'surface.glb'};});
 assert.equal(workflow.selected,null);const item=await workflow.ensure();assert.equal(item.url,'surface.glb');assert.equal(await workflow.ensure(),item);assert.equal(builds,1);
 workflow.invalidate();assert.equal(workflow.selected,null);await workflow.ensure();assert.equal(builds,2);
});
test('repeat Add waits for one build, failed builds can retry, and changed inputs cannot place stale output',async()=>{
 let release,builds=0;const workflow=createLayoutWorkflow(()=>{builds++;return new Promise(r=>release=r);});
 const first=workflow.ensure(),second=workflow.ensure();release({id:'ready'});assert.equal((await first).id,'ready');assert.equal((await second).id,'ready');assert.equal(builds,1);
 workflow.invalidate();const stale=workflow.ensure();workflow.invalidate();release({id:'stale'});await assert.rejects(stale,/inputs changed/);assert.equal(workflow.selected,null);
 let tries=0;const retry=createLayoutWorkflow(async()=>{if(++tries===1)throw new Error('network');return {id:'ready'};});await assert.rejects(retry.ensure(),/network/);assert.equal((await retry.ensure()).id,'ready');
});


test('layout parallax joins real Three shader chunks on valid preprocessor lines',async()=>{
 const {ShaderChunk}=await import('../road_texture/ui/vendor/three/three.module.min.js');
 const {applySurfaceRelief}=await import('../road_texture/ui/surface-relief.js');
 const material={map:{}},height={};applySurfaceRelief({ShaderChunk},material,height,.02);
 const shader={uniforms:{},fragmentShader:'#include <map_fragment>\n#include <normal_fragment_maps>\n#include <roughnessmap_fragment>'};material.onBeforeCompile(shader);
 assert.equal(shader.uniforms.layoutHeight.value,height);
 assert.match(shader.fragmentShader,/texture2D\( map, layoutUv \)/);
 for(const line of shader.fragmentShader.split('\n'))if(line.includes('#'))assert.match(line,/^\s*#/,'preprocessor directive must start its own line: '+line);
});
