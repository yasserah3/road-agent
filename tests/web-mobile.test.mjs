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

test('the folder export names its pages after the project and puts the mobile page beside the desktop one', async () => {
 const zip = new TextDecoder('latin1').decode(new Uint8Array(await (await buildWebPackage(basic(), {}, () => {}, {mobile: true, name: 'building'})).arrayBuffer()));
 assert(zip.includes('building.html') && zip.includes('building-mobile.html') && !zip.includes('road-scene.html'));
 assert(zip.includes('Mobile version section'));                            // the README points phones to the single file
 const plain = new TextDecoder('latin1').decode(new Uint8Array(await (await buildWebPackage(basic(), {})).arrayBuffer()));
 assert(plain.includes('road-scene.html') && !plain.includes('PHONES AND TABLETS') && !plain.includes('road-scene-mobile.htmlPK'));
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
 assert.equal(mobileQuality({}, store(null), '', '#quality=medium'), 'medium');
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


test('Apply changes mobile quality in-place and never reloads the Android content URL', async () => {
 const fs = await import('node:fs/promises');
 const source = await fs.readFile(new URL('../road_texture/ui/web-mobile.js', import.meta.url), 'utf8');
 const apply = source.slice(source.indexOf("$('rtaQualityApply').onclick"), source.indexOf('// ---- graphics memory ran out'));
 assert.match(apply, /await onQualityChange\(chosen, MOBILE_QUALITY\[chosen\]\)/);
 assert.doesNotMatch(apply, /location\.reload|location\.hash|history\.replaceState|reloadAt/);
 assert.match(apply, /store\(\)\?\.setItem\(KEY, chosen\)/);
});


test('mobile HTML colour grading avoids a multisampled HDR intermediate', async () => {
 const fs = await import('node:fs/promises');
 const look = await fs.readFile(new URL('../road_texture/ui/web-look.js', import.meta.url), 'utf8');
 const viewer = await fs.readFile(new URL('../road_texture/ui/web-export.js', import.meta.url), 'utf8');
 // phones (and depth of field) use no multisampling in the HDR intermediate
 assert.match(look, /samples: mobile( \|\| dofEnabled)? \? 0 : 4/);
 assert.match(viewer, /createWebLook\(THREE, renderer, look( \|\| \{settings:\{\}\})?, \{mobile: !!mobileQ/);
});

test('mobile UI avoids backdrop-filter layers over the animated WebGL canvas', () => {
 assert.match(MOBILE_CSS, /\.glass\{[^}]*-webkit-backdrop-filter:none!important;backdrop-filter:none!important/);
 assert.match(MOBILE_CSS, /#rtaStick\{[^}]*-webkit-backdrop-filter:none!important;backdrop-filter:none!important/);
});

test('mobile cascaded shadows are throttled instead of redrawn every animation frame', async () => {
 const fs = await import('node:fs/promises');
 const lighting = await fs.readFile(new URL('../road_texture/ui/web-lighting.js', import.meta.url), 'utf8');
 const viewer = await fs.readFile(new URL('../road_texture/ui/web-export.js', import.meta.url), 'utf8');
 assert.match(lighting, /dynamicInterval=Math\.max\(0,Number\(options\.dynamicInterval\)\|\|0\)/);
 assert.match(lighting, /now-lastDynamicDraw>=dynamicInterval/);
 // phones: shadow cascades are refitted at most every updateInterval ms and redrawn for moving
 // objects at most every dynamicInterval ms, never on every animation frame
 const phone=viewer.match(/mapSize: mobileQ\.mapSize, dynamicInterval: (\d+), updateInterval: (\d+)/);
 assert(phone,'phone shadow intervals');assert(+phone[1]>=50&&+phone[2]>=16,`intervals ${phone[1]} / ${phone[2]} ms`);
});
