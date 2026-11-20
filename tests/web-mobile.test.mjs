// The phone and tablet version of the HTML export.
import test from 'node:test';
import assert from 'node:assert/strict';
import {MOBILE_CSS, MOBILE_QUALITY, mobileQuality, pinchDelta, stickKeys, nextPixelRatio} from '../road_texture/ui/web-mobile.js';
import {buildWebHTML, buildWebHTMLBlob, mobileWebHTML, loadWebLibraries} from '../road_texture/ui/web-export.js';
import {buildWebPackage} from '../road_texture/ui/web-package.js';

const basic = () => ({format: 'road-agent-web', version: 1, scene: {object: {children: []}}});

test('the mobile page is the desktop page with the flag, the phone layout and a fixed viewport', () => {
 const desktop = buildWebHTML(basic(), {}), phone = mobileWebHTML(desktop);
 assert(phone.includes('window.__roadMobile=true'));
 assert(phone.indexOf('window.__roadMobile=true') < phone.indexOf('<script id="road-scene"'));   // set before the viewer runs
 assert(phone.includes('user-scalable=no') && phone.includes('viewport-fit=cover'));
 assert(phone.includes('<style id="rta-mobile-css">'));
 assert(!MOBILE_CSS.includes('</style>'));
 // everything else is the desktop page
 assert.equal(phone.replace(/<style id="rta-mobile-css">[\s\S]*?<\/style>/, '').replace('<body class="rta-mobile"><script>window.__roadMobile=true;</script>', '<body>')
   .replace(/<meta name="viewport"[^>]*><meta name="mobile-web-app-capable"[^>]*><meta name="apple-mobile-web-app-capable"[^>]*><meta name="theme-color"[^>]*>/, '<meta name="viewport" content="width=device-width,initial-scale=1">')
   .replace('Web scene (mobile)', 'Web scene'), desktop);
 assert.throws(() => mobileWebHTML('<html></html>'), /mobile version/);
});

test('a single-file export can make both pages from one encoding', async () => {
 const blob = await buildWebHTMLBlob(basic(), {}, () => {}, {mobile: true});
 const desktop = await blob.text(), phone = await blob.mobile.text();
 assert(phone.includes('window.__roadMobile=true') && !desktop.includes('window.__roadMobile=true'));
 const payload = html => [...html.matchAll(/<script id="road-payload-\d+"[^>]*>([^<]*)<\/script>/g)].map(m => m[1]).join('');
 assert.equal(payload(phone), payload(desktop));
 assert(!(await buildWebHTMLBlob(basic(), {})).mobile);
});

test('the folder export puts the mobile page beside the desktop one, on the same files', async () => {
 const zip = new Uint8Array(await (await buildWebPackage(basic(), {}, () => {}, {mobile: true})).arrayBuffer());
 const text = new TextDecoder('latin1').decode(zip);
 assert(text.includes('road-scene-mobile.html') && text.includes('road-scene.html'));
 assert(text.includes('python -m http.server'));
 const plain = new TextDecoder('latin1').decode(new Uint8Array(await (await buildWebPackage(basic(), {})).arrayBuffer()));
 const count = (t, w) => t.split(w).length - 1;
 assert(count(text, 'road-scene-mobile.html') - count(plain, 'road-scene-mobile.html') >= 3);   // its two ZIP entries and the README
 assert(text.includes('app.netlify.com/drop') && text.includes('Single portable HTML'));     // ways that work from another network
 assert(!plain.includes('python -m http.server'));
});

test('the viewer libraries include the mobile module', async () => {
 const fs = await import('node:fs/promises');
 globalThis.fetch = async url => ({ok: true, text: async () => fs.readFile(new URL(url), 'utf8')});
 const libs = await loadWebLibraries();
 assert(libs.mobile.includes('export function setupMobileViewer'));
 assert(!/^import\s/m.test(libs.mobile));                     // embedded on its own: no imports
});

test('quality: asked in the address, else remembered, else guessed from the device', () => {
 const store = v => ({getItem: () => v});
 assert.equal(mobileQuality({}, store(null), '?quality=high'), 'high');
 assert.equal(mobileQuality({}, store('low'), ''), 'low');
 assert.equal(mobileQuality({deviceMemory: 2, hardwareConcurrency: 8}, store(null), ''), 'low');
 assert.equal(mobileQuality({deviceMemory: 8, hardwareConcurrency: 8}, store(null), ''), 'high');
 assert.equal(mobileQuality({deviceMemory: 6, hardwareConcurrency: 6}, store(null), ''), 'medium');
 assert.equal(mobileQuality({}, {getItem: () => { throw new Error('private mode'); }}, ''), 'medium');
 for (const q of Object.values(MOBILE_QUALITY)) assert(q.minDpr <= q.dpr && q.dpr <= 1.5);
 assert.equal(MOBILE_QUALITY.low.shadows, 0);
});

test('pinch zooms as the wheel does: spreading the fingers zooms in, by the distance ratio', () => {
 assert(pinchDelta(100, 200) < 0);                            // wheel up: closer
 assert(pinchDelta(200, 100) > 0);
 assert.equal(pinchDelta(100, 100), 0);
 const notches = -pinchDelta(100, 200) / 100;
 assert(Math.abs(Math.pow(0.82, notches) - 0.5) < 1e-12);     // twice as far apart: half the distance
 assert.equal(pinchDelta(0, 10), 0);
});

test('the joystick presses the walking keys', () => {
 assert.deepEqual([...stickKeys(0, -1)], ['w']);
 assert.deepEqual([...stickKeys(0.8, 0.8)].sort(), ['d', 's']);
 assert.equal(stickKeys(0.1, -0.2).size, 0);
});

test('the resolution follows the frame rate within its limits', () => {
 assert.equal(nextPixelRatio(1, 40, {min: 0.6, max: 1.5}), 0.85);
 assert.equal(nextPixelRatio(0.6, 40, {min: 0.6, max: 1.5}), 0.6);
 assert.equal(nextPixelRatio(1, 12, {min: 0.6, max: 1.5}), 1.1);
 assert.equal(nextPixelRatio(1.5, 12, {min: 0.6, max: 1.5}), 1.5);
 assert.equal(nextPixelRatio(1, 22, {min: 0.6, max: 1.5}), 1);
});
