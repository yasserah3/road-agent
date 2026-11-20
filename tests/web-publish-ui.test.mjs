// The project name and the Mobile version section's network folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import {projectFileName, setupWebPublishPanel} from '../road_texture/ui/web-publish-ui.js';

test('the project name becomes a file name, or a clear reason why not', () => {
 assert.equal(projectFileName('  Building  A '), 'Building A');
 assert.equal(projectFileName('building.html'), 'building');
 assert.equal(projectFileName('Villa (2)'), 'Villa (2)');
 assert.equal(projectFileName('مبنى 1'), 'مبنى 1');
 assert.throws(() => projectFileName(''), /Enter a project name/);
 assert.throws(() => projectFileName('a/b'), /letters, digits/);
 assert.throws(() => projectFileName('..\\x'), /letters, digits/);
 assert.throws(() => projectFileName('CON'), /Windows/);
 assert.throws(() => projectFileName('x'.repeat(81)), /too long/);
});

function page() {
 const els = {}, el = id => els[id] ??= {id, value: '', textContent: '', hidden: false, open: false, listeners: {}, addEventListener(t, f) { (this.listeners[t] ??= []).push(f); }, focus() {}};
 for (const id of ['webProjectName', 'mobileExportUrl', 'mobileNetworkSettings', 'mobileNetFolder', 'mobileNetUrlBase', 'mobileNetNote', 'mobileExportResult', 'mobileUrl', 'mobilePath', 'mobileNetSave', 'mobileCopyUrl', 'mobileCopyPath']) el(id);
 els.mobileExportUrl.value = 'no';
 return {els, doc: {getElementById: id => els[id] || null, activeElement: null}};
}

test('a URL export asks for a reachable network folder, then shows the URL and the path', async () => {
 const {els, doc} = page(), calls = [];
 let settings = {folder: '', url_base: '', exists: false};
 const fetcher = async (url, init = {}) => {
  calls.push([url, init.method || 'GET']);
  if (url === '/api/web-publish/settings') return {ok: true, json: async () => settings};
  return {ok: true, json: async () => ({url: 'file://server/share/file/building.html', path: 'S:\\network\\file\\building.html'})};
 };
 const panel = setupWebPublishPanel({doc, fetcher, storage: null});
 assert.equal(els.mobileNetworkSettings.hidden, true);                       // only with URL: Yes
 els.mobileExportUrl.value = 'yes'; els.mobileExportUrl.listeners.change[0]();
 assert.equal(els.mobileNetworkSettings.hidden, false);
 assert.match(await panel.ready(), /Set the network folder first/);
 settings = {folder: 'S:\\network\\file', url_base: '', exists: false};
 assert.match(await panel.ready(), /cannot be reached/);
 settings = {folder: 'S:\\network\\file', url_base: '', exists: true};
 assert.equal(await panel.ready(), '');
 els.webProjectName.value = 'building';
 assert.equal(panel.name(), 'building');
 await panel.publish(new Blob(['<html></html>']), 'building');
 assert.deepEqual(calls.at(-1), ['/api/web-publish?name=building', 'POST']);
 assert.equal(els.mobileUrl.textContent, 'file://server/share/file/building.html');
 assert.equal(els.mobilePath.textContent, 'S:\\network\\file\\building.html');
 assert.equal(els.mobileExportResult.hidden, false);
});
