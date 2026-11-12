import assert from 'node:assert/strict';
import test from 'node:test';
import {createBuilding,createStorey} from '../road_texture/ui/building-model.js';
import {setRectangleRoom,geometryError} from '../road_texture/ui/room-geometry.js';
import {nativeItems,editNative} from '../road_texture/ui/construction-editing.js';
test('normal room wall edges retain closed room identities and floor geometry',()=>{const b=createBuilding('Room','room'),s=createStorey();b.storeys=[s];setRectangleRoom(s,{x:0,z:0,w:8,l:6});const item=structuredClone(nativeItems(s)[0]);item.points=item.points.map(p=>({...p,z:p.z-1}));const edited=editNative(b,0,item);assert.equal(geometryError(edited),null);assert.deepEqual(edited.storeys[0].rooms,s.rooms);assert.equal(edited.storeys[0].footprint.rect.l,7);assert.equal(s.footprint.rect.l,6);});
test('normal column edge edits keep their semantic material and height relationship',()=>{const b=createBuilding('Room','room'),s=createStorey();b.storeys=[s];setRectangleRoom(s,{x:0,z:0,w:8,l:6});s.features=[{id:'column_test',name:'Interior',kind:'column',x:0,z:0,width_m:.4,depth_m:.4,offset_m:0,base_m:0,height_m:null,thickness_m:.06,railing:false,railing_height_m:1,material_id:'sandstone'}];const item=structuredClone(nativeItems(s).find(i=>i.native==='column'));item.points[1].x+=.2;item.points[2].x+=.2;const edited=editNative(b,0,item);assert.ok(Math.abs(edited.storeys[0].features[0].width_m-.6)<1e-6);assert.equal(edited.storeys[0].features[0].material_id,'sandstone');assert.equal(edited.storeys[0].features[0].height_m,null);});

import {createUnitBuilding} from '../road_texture/ui/unit-preset.js';
test('shared apartment junctions use tolerant grid coordinates',()=>{const b=createUnitBuilding(),it=structuredClone(nativeItems(b.storeys[0])[0]);it.points=it.points.map(p=>({...p,z:p.z-.4}));const edited=editNative(b,0,it);assert.equal(geometryError(edited),null);assert.equal(edited.properties.units.length,6);});
