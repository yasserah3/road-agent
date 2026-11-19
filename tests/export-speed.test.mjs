// Step 5: the HTML export made faster, the same package.
import test from 'node:test';
import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import {encodeWebState} from '../road_texture/ui/web-state.js';
import {zipWebFiles} from '../road_texture/ui/web-package.js';

test('payload blocks are the standard base64 of the gzip stream, as btoa gave', async () => {
 const state = {format: 'road-agent-web', version: 1, scene: {object: {children: []}}, values: Array.from({length: 60000}, (_, i) => Math.sin(i) * 1e3), text: 'x'.repeat(200000)};
 const {blocks} = await encodeWebState(state);
 assert(blocks.length > 1);
 const bodies = blocks.map(b => b.slice(b.indexOf('>') + 1, b.indexOf('</script>')));
 for (const body of bodies) {
  assert.match(body, /^[A-Za-z0-9+/]*={0,2}$/);                          // nothing a JSON string would escape
  const bytes = Buffer.from(body, 'base64');
  assert.equal(btoa(String.fromCharCode(...bytes)), body);
 }
 const text = gunzipSync(Buffer.concat(bodies.map(b => Buffer.from(b, 'base64')))).toString();
 assert(text.includes('"values"'));
});

test('the archive CRC is the standard CRC-32', async () => {
 const data = new TextEncoder().encode('The quick brown fox jumps over the lazy dog');
 const zip = new Uint8Array(await (await zipWebFiles(new Map([['a.txt', new Blob([data])]]))).arrayBuffer());
 assert.equal(new DataView(zip.buffer).getUint32(14, true), 0x414fa339);
});
