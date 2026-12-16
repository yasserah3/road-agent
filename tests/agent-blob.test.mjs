import test from 'node:test';
import assert from 'node:assert/strict';

function installDomStubs() {
  const mkNode = (tag) => {
    const children = [];
    const attrs = {};
    const listeners = {};
    const node = {
      tagName: String(tag).toUpperCase(),
      children,
      style: {},
      dataset: {},
      className: '',
      hidden: false,
      textContent: '',
      clientWidth: 640,
      setAttribute(k, v) { attrs[k] = String(v); },
      getAttribute(k) { return attrs[k]; },
      append(...items) {
        for (const it of items) {
          children.push(it);
          it.parentNode = node;
        }
      },
      replaceChildren(...items) { children.length = 0; node.append(...items); },
      remove() {
        if (node.parentNode) {
          const i = node.parentNode.children.indexOf(node);
          if (i >= 0) node.parentNode.children.splice(i, 1);
        }
      },
      addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
      removeEventListener(type, fn) {
        if (listeners[type]) listeners[type] = listeners[type].filter(f => f !== fn);
      },
      dispatchEvent(e) {
        for (const fn of listeners[e.type] || []) fn(e);
      },
      getBoundingClientRect() { return { left: 0, top: 0, width: 640, height: 112 }; },
      setPointerCapture() {},
      closest() { return null; },
      contains() { return false; },
      set innerHTML(v) { node._html = v; },
      get innerHTML() { return node._html || ''; },
    };
    return node;
  };

  globalThis.document = {
    hidden: false,
    createElement: (tag) => mkNode(tag),
    createElementNS: (_ns, tag) => mkNode(tag),
    addEventListener() {},
    removeEventListener() {},
  };
  globalThis.ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
  globalThis.matchMedia = () => ({ matches: false });
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
  return mkNode('div');
}

test('blob exposes expanded reactions, moods, dialogues, and interactive methods cleanly', async () => {
  const host = installDomStubs();
  const { createBlob, blobAvatar, REACTIONS, MOODS, DIALOGUES } = await import('../road_texture/ui/agent/blob.js');

  assert.ok(REACTIONS.length >= 15);
  assert.ok(MOODS.length >= 16);
  assert.ok(DIALOGUES.idleTips.length >= 6);
  assert.ok(DIALOGUES.pet.length >= 4);

  const reacted = [];
  const blob = createBlob(host, { onReact: k => reacted.push(k) });
  assert.equal(blob.reactionCount, REACTIONS.length);

  for (const r of REACTIONS) {
    const out = blob.react(r);
    assert.equal(out, r);
  }
  assert.deepEqual(reacted, REACTIONS);

  // Combos and interactions
  assert.equal(blob.react('rainbow_turbo'), 'rainbow_turbo');
  assert.equal(blob.react('dizzy_collapse'), 'dizzy_collapse');
  blob.pet();
  assert.equal(blob.mood, 'love');
  blob.sleep();
  assert.equal(blob.mood, 'sleep');
  assert.equal(blob.wake(), true);
  assert.equal(blob.mood, 'happy');
  blob.showMenu();
  blob.hideMenu();

  const ava = blobAvatar(200, 'happy');
  assert.equal(ava.tagName, 'SVG');

  blob.destroy();
});
