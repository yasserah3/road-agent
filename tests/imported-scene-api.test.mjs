import assert from 'node:assert/strict';
import test from 'node:test';
import {sceneRequest} from '../road_texture/ui/imported-scene-api.js';

test('an old backend reports how to recover instead of Method Not Allowed',async()=>{
 for(const status of [404,405]){
  const fetcher=async()=>new Response(JSON.stringify({detail:status===405?'Method Not Allowed':'Not Found'}),{status});
  await assert.rejects(sceneRequest('/api/imported-scenes',{method:'POST'},fetcher),/Restart that Road Texture Agent server.*workspace will be kept/);
 }
});

test('import errors remain readable when the server returns a non-JSON error',async()=>{
 await assert.rejects(sceneRequest('/api/imported-scenes/scene/imports',{method:'POST'},async()=>new Response('Method Not Allowed',{status:405})),/has not loaded the imported-scene tools/);
 await assert.rejects(sceneRequest('/api/imported-scenes',undefined,async()=>new Response('<html>Bad gateway</html>',{status:502})),/HTTP 502/);
});

test('normal scene responses and geometry validation errors are preserved',async()=>{
 assert.deepEqual(await sceneRequest('/api/imported-scenes',undefined,async()=>Response.json({scenes:[]})),{scenes:[]});
 await assert.rejects(sceneRequest('/api/imported-scenes/scene/imports',{},async()=>Response.json({detail:'Use a file with geometry.'},{status:400})),/Use a file with geometry/);
});
