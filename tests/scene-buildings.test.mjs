import assert from 'node:assert/strict';
await import('../road_texture/ui/scene-buildings.js');
const {captureSpacing,spacingObject,versions}=globalThis.RoadBuildingIntegration;
const a={id:'bb6600000001',width_m:8,depth_m:6,scale:1.2,turn:1,source_revision:2,content_revision:'old'};
const b={id:'bb6600000002',width_m:5,depth_m:4,scale:1,turn:0};
let count=0;function test(name,run){run();count++;console.log('PASS '+name);}
test('placement captures raw spacing dimensions once without pinning global transforms',()=>{
 const p={object:a.id};assert.equal(captureSpacing(p,[a]),true);const changed={...a,width_m:12,scale:1.5,turn:2};assert.equal(captureSpacing(p,[changed]),false);
 assert.deepEqual(spacingObject(p,changed),{...changed,width_m:8,depth_m:6});
});
test('package placements snapshot every existing slot',()=>{
 const p={package:'pack'};captureSpacing(p,[a,b],[{id:'pack',slots:[{object:a.id},{object:b.id}]}]);assert.deepEqual(Object.keys(p.spacing),[a.id,b.id]);
});
test('island and footprint placements retain their explicit targeting rules',()=>{
 for(const p of [{object:a.id,auto:{}},{layout:{},items:[{object:a.id}]}]){captureSpacing(p,[a]);assert.equal(p.spacing,undefined);}
});
test('explicit reflow renews captured dimensions',()=>{
 const p={object:a.id};captureSpacing(p,[a]);delete p.spacing;captureSpacing(p,[{...a,width_m:14}]);assert.equal(p.spacing[a.id].width_m,14);
});
test('scene version changes for published assets, includes only used objects',()=>{
 const p=[{object:a.id}],before=versions(p,[a,b]);assert.deepEqual(before,versions(p,[a,{...b,content_revision:'unused-change'}]));
 assert.notDeepEqual(before,versions(p,[{...a,content_revision:'new'},b]));assert.deepEqual(before,versions(p,[{...a,source_current_revision:3},b]));
 assert.notDeepEqual(versions(p,[a],[],true),versions(p,[{...a,source_current_revision:3}],[],true));
});
test('invalid stored spacing is replaced before it can produce NaN positions',()=>{
 const p={object:a.id,spacing:{[a.id]:{width_m:-1,depth_m:6}}};captureSpacing(p,[a]);assert.equal(p.spacing[a.id].width_m,8);
});
console.log(`${count} road placement tests passed`);
