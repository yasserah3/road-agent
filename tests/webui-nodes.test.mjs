import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WEBUI_CATEGORIES,
  WEBUI_NODE_TYPES,
  WEBUI_PRESETS,
  createNode,
  createWebUITemplate,
  autoLayoutGraph,
  compileWebUI,
  analyzeWebUI,
} from '../road_texture/ui/webui-nodes.js';

test('node catalog exposes 7 categories and 40+ categorized node types', () => {
  assert.equal(WEBUI_CATEGORIES.length, 7);
  assert.ok(WEBUI_NODE_TYPES.length >= 40, `expected >=40 nodes, got ${WEBUI_NODE_TYPES.length}`);
  const catIds = new Set(WEBUI_CATEGORIES.map(c => c.id));
  for (const nt of WEBUI_NODE_TYPES) {
    assert.ok(catIds.has(nt.category), `invalid category on ${nt.type}: ${nt.category}`);
    assert.ok(nt.label && nt.desc && nt.defaults, `missing metadata on ${nt.type}`);
  }
});

test('all starter presets (including empty and styled themes) compile cleanly with zero errors', () => {
  assert.ok(WEBUI_PRESETS.length >= 8, `expected >=8 presets, got ${WEBUI_PRESETS.length}`);
  assert.ok(WEBUI_PRESETS.some(p => p.id === 'empty' && p.isEmpty), 'empty preset must exist');
  for (const preset of WEBUI_PRESETS) {
    const proj = createWebUITemplate(preset.id);
    if (preset.isEmpty) {
      assert.equal(proj.nodes.length, 0, 'empty preset must start with 0 nodes');
    } else {
      assert.ok(proj.nodes.length >= 5, `${preset.id} preset should include starter nodes`);
    }
    const out = compileWebUI(proj);
    assert.ok(out.html.includes('href="./styles.css"') && out.html.includes('src="./app.js"'), `${preset.id} HTML must reference separate CSS & JS`);
    assert.ok(out.css.includes('--wu-accent:') && out.css.includes('.wu-header'), `${preset.id} CSS missing theme rules`);
    assert.ok(out.js.includes('goToPage') && out.js.includes('showToast'), `${preset.id} JS missing router/toast`);
    assert.ok(out.previewHtml.includes('<style>') && out.previewHtml.includes('<script>'), `${preset.id} previewHtml must inline assets`);
    const errs = analyzeWebUI(proj).filter(i => i.severity === 'error');
    assert.equal(errs.length, 0, `${preset.id} should have 0 Smart Debug errors, got: ${errs.map(e => e.code).join(', ')}`);
  }
});

test('autoLayoutGraph keeps Header above Pages and Footer at the bottom vertically', () => {
  const proj = {
    id: 'order_test',
    name: 'Order Test',
    nodes: [
      createNode('footer_group', { title: 'Footer' }, null, 'f1'),
      createNode('page_group', { title: 'Contact', slug: 'contact', isHome: false }, null, 'p2'),
      createNode('page_group', { title: 'Home', slug: 'home', isHome: true }, null, 'p1'),
      createNode('header_group', { title: 'Header' }, null, 'h1'),
    ],
  };
  const laid = autoLayoutGraph(proj);
  const top = laid.nodes.filter(n => !n.parentId).sort((a, b) => a.order - b.order);
  assert.deepEqual(top.map(n => n.id), ['h1', 'p1', 'p2', 'f1']);
  assert.ok(top[0].y < top[1].y && top[1].y < top[2].y && top[2].y < top[3].y);
});

test('Smart Debug detects and auto-fixes orphan, broken link, client_html, and missing home errors', () => {
  let proj = {
    id: 'buggy',
    name: 'Buggy Site',
    nodes: [
      createNode('button', { text: 'Go', target: 'nonexistent' }, null, 'btn_orphan'),
      createNode('client_html', { src: './client-3d.html', title: '3D' }, null, 'client_loose'),
      createNode('page_group', { title: 'About', slug: 'about', isHome: false }, null, 'pg_about'),
    ],
  };
  const before = analyzeWebUI(proj);
  const codes = new Set(before.map(i => i.code));
  assert.ok(codes.has('missing_home_page'));
  assert.ok(codes.has('orphan_element'));
  assert.ok(codes.has('client_html_no_page'));
  assert.ok(codes.has('broken_link'));

  for (let i = 0; i < 10; i++) {
    const issues = analyzeWebUI(proj);
    if (!issues.length) break;
    proj = issues[0].fix(proj);
  }
  const after = analyzeWebUI(proj);
  assert.equal(after.length, 0, `expected 0 issues after Smart Debug fixes, got: ${after.map(i => i.code).join(', ')}`);
});

test('compileWebUI tags group nodes with data-wu-node and isolates preview selection bridge', () => {
  const proj = createWebUITemplate('showcase');
  const out = compileWebUI(proj);
  assert.ok(out.html.includes('data-wu-node="'), 'exported HTML should tag group nodes with data-wu-node');
  assert.ok(!out.html.includes('wuSelOverlay'), 'exported HTML must not contain preview selection overlay');
  assert.ok(!out.css.includes('wuSelOverlay'), 'exported CSS must not contain preview selection overlay');
  assert.ok(!out.js.includes('wu-pick-mode'), 'exported JS must not contain preview pick-mode bridge');
  assert.ok(out.previewHtml.includes('wuSelOverlay'), 'previewHtml must inject selection overlay');
  assert.ok(out.previewHtml.includes('wu-pick-mode'), 'previewHtml must inject live-select pick-mode bridge');
  assert.ok(out.previewHtml.includes('wu-highlight'), 'previewHtml must handle highlight messages');
});
