import assert from 'node:assert/strict';
import {createStairVisibility} from '../road_texture/ui/stair-visibility.js';
let count=0;function test(name,run){run();count++;console.log('PASS '+name);}
test('placement can restore the camera and isolate a floor without losing Finish restoration',()=>{
 const s={storeyVisibility:'all',hiddenStoreys:new Set()},v=createStairVisibility(()=>s);v.capture();s.storeyVisibility='active';v.restore();assert.equal(s.storeyVisibility,'all');v.isolate('upper');assert.equal(s.storeyVisibility,'active');assert(v.active());v.capture();s.storeyVisibility='active';v.restore();assert.equal(s.storeyVisibility,'all');assert(!v.active());
});
test('Top, Free and upper-opening views retain original manually hidden floors',()=>{
 const s={storeyVisibility:'below',hiddenStoreys:new Set(['first','roof'])},v=createStairVisibility(()=>s);v.isolate('first');v.capture();v.connection(['ground','first']);s.hiddenStoreys.add('second');v.capture();v.restore();assert.equal(s.storeyVisibility,'below');assert.deepEqual([...s.hiddenStoreys],['first','roof']);
});
test('Finish and tool switches restore once and leave later visibility changes intact',()=>{
 const s={storeyVisibility:'active',hiddenStoreys:new Set(['roof'])},v=createStairVisibility(()=>s);assert(!v.restore());v.isolate('ground');v.restore();assert.equal(s.storeyVisibility,'active');s.storeyVisibility='all';assert(!v.restore());assert.equal(s.storeyVisibility,'all');v.connection(['roof']);v.restore();assert.deepEqual([...s.hiddenStoreys],['roof']);
});
console.log(`${count} stair visibility tests passed`);
