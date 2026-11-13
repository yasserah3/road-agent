import test from 'node:test';
import assert from 'node:assert/strict';
import {previewViewport} from '../road_texture/ui/preview-viewport.js';
test('Toolkit renders the full page viewport independently of available preview space',()=>{
 const page={width:1920,height:1080},host={width:1000,height:700};
 const v=previewViewport('window',page,{},host);
 assert.equal(v.width,1920);assert.equal(v.height,1080);assert.equal(v.scale,1000/1920);
 assert.equal(v.left,0);assert.equal(v.top,(700-1080*v.scale)/2);
 const smaller=previewViewport('window',page,{}, {width:600,height:500});
 assert.equal(smaller.width,v.width);assert.equal(smaller.height,v.height);
 // A right-anchored control has the same page gap in either preview size.
 const gap=270,control=500,x=page.width-gap-control;
 assert.ok(Math.abs((host.width-(x+control)*v.scale)/v.scale-gap)<1e-8);
});
test('fullscreen and device presets select actual CSS viewport dimensions',()=>{
 const page={width:1500,height:800},display={width:2560,height:1440},host={width:1000,height:700};
 assert.equal(previewViewport('screen',page,display,host).width,2560);
 const mobile=previewViewport('390x844',page,display,host);assert.equal(mobile.width,390);assert.equal(mobile.height,844);assert.ok(mobile.scale<=1);
});
