// A placement with a set number of copies: random spots in its box, never overlapping, editable by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import {random, boundsOf, inside, overlap, free, scatter, refit, moveTo, turnBy} from '../road_texture/ui/free-placement.js';

const box = [-10, -5, 10, 5];                                   // 20 × 10 m
const size = () => [2, 1];                                       // every copy 2 × 1 m
const noOverlap = (items, sizeOf) => items.every((a, i) => items.every((b, j) => i >= j || !overlap(a, sizeOf(a), b, sizeOf(b))));

test('the box of a placement in its own frame, in metres', () => {
 const outer = [[90, 95], [110, 95], [110, 105], [90, 105]];     // mask pixels round (100, 100)
 assert.deepEqual(boundsOf(outer, 100, 100, 0, 0.5), [-5, -2.5, 5, 2.5]);
 const b = boundsOf(outer.map(([x, y]) => [100 - (y - 100), 100 + (x - 100)]), 100, 100, Math.PI / 2, 1);     // turned 90°
 b.forEach((v, i) => assert.ok(Math.abs(v - [-10, -5, 10, 5][i]) < 1e-9));
});

test('footprints: inside the box, and overlapping only when they really do', () => {
 assert.ok(inside({x: 0, y: 0, a: 0}, [2, 1], box));
 assert.ok(!inside({x: 9.5, y: 0, a: 0}, [2, 1], box));
 assert.ok(inside({x: 9.4, y: 0, a: 90}, [2, 1], box));          // turned: only 0.5 m wide along X
 assert.ok(overlap({x: 0, y: 0}, [2, 1], {x: 1.5, y: 0}, [2, 1]));
 assert.ok(!overlap({x: 0, y: 0}, [2, 1], {x: 2, y: 0}, [2, 1]));          // touching
 assert.ok(!overlap({x: 0, y: 0}, [2, 1], {x: 1.6, y: 1.6, a: 45}, [2, 1])); // corners clear
 assert.ok(overlap({x: 0, y: 0}, [2, 1], {x: 1.2, y: 0.9, a: 45}, [2, 1]));
});

test('a number of copies at random spots: all inside, none overlapping, the same for the same seed', () => {
 const r = scatter(3, box, size, {seed: 7});
 assert.equal(r.placed, 3);
 assert.deepEqual(r.items.map(i => i.id), ['f1', 'f2', 'f3']);
 assert.ok(r.items.every(i => inside(i, size(i), box)) && noOverlap(r.items, size));
 assert.deepEqual(scatter(3, box, size, {seed: 7}).items, r.items);
 assert.notDeepEqual(scatter(3, box, size, {seed: 8}).items, r.items);
 const many = scatter(40, box, size, {seed: 3, turn: [0, 360], scale: [0.8, 1.2]});
 assert.equal(many.placed, 40);
 assert.ok(many.items.every(i => inside(i, size(i), box)) && noOverlap(many.items, size));
 assert.ok(many.items.some(i => i.a > 1) && many.items.every(i => i.s >= 0.8 && i.s <= 1.2));
});

test('more than fit: as many as fit, never an overlap', () => {
 const r = scatter(500, box, size, {seed: 1});
 assert.ok(r.placed < 500 && r.placed > 20);
 assert.ok(noOverlap(r.items, size));
});

test('a package: each copy its own object, sized by it', () => {
 const sizes = {a: [2, 1], b: [4, 3]}, sizeOf = it => sizes[it.object];
 const r = scatter(10, [-20, -20, 20, 20], sizeOf, {seed: 2, pick: rnd => rnd() < 0.5 ? 'a' : 'b'});
 assert.equal(r.placed, 10);
 assert.deepEqual(new Set(r.items.map(i => i.object)), new Set(['a', 'b']));
 assert.ok(noOverlap(r.items, sizeOf));
});

test('moving: inside the box and clear of the others; sliding along an edge; turning only when it fits', () => {
 const items = [{id: 'f1', x: -5, y: 0, a: 0}, {id: 'f2', x: 5, y: 0, a: 0}];
 assert.ok(moveTo(items, 'f1', -2, 3, size, box));
 assert.deepEqual([items[0].x, items[0].y], [-2, 3]);
 moveTo(items, 'f1', 5, 3.2, size, box);                           // above the other: free, so it goes there
 assert.deepEqual([items[0].x, items[0].y], [5, 3.2]);
 moveTo(items, 'f1', 5, 0.4, size, box);                           // onto the other: refused, stays clear of it
 assert.ok(!overlap(items[0], [2, 1], items[1], [2, 1]));
 assert.deepEqual([items[0].x, items[0].y], [5, 3.2]);
 moveTo(items, 'f1', -2, 3, size, box);
 assert.ok(moveTo(items, 'f1', -4, 30, size, box));                // out past the edge: slides along X only
 assert.deepEqual([items[0].x, items[0].y], [-4, 3]);
 assert.ok(turnBy(items, 'f2', 90, size, box));
 assert.equal(items[1].a, 90);
 const tight = [{id: 'f1', x: 0, y: 4.5, a: 0}];
 assert.ok(!turnBy(tight, 'f1', 90, size, box));                   // would reach out of the box
 assert.equal(tight[0].a, 0);
});

test('a resized box keeps the copies where they were in it; those that no longer fit move or go', () => {
 const r = scatter(6, box, size, {seed: 4});
 const bigger = refit(r.items, box, [-20, -10, 20, 10], size);
 assert.equal(bigger.length, 6);
 bigger.forEach((it, k) => { const was = r.items.find(i => i.id === it.id); assert.ok(Math.abs(it.x - was.x * 2) < 1e-9 && Math.abs(it.y - was.y * 2) < 1e-9, 'scaled with the box ' + k); });
 const small = refit(r.items, box, [-2, -1, 2, 1], size);
 assert.ok(small.length <= 2 && small.length >= 1);                 // a 4 × 2 m box holds two 2 × 1 m copies side by side
 assert.ok(small.every(i => free(i, small, size, [-2, -1, 2, 1])));
});

test('the random generator is seeded', () => {
 const a = random(5), b = random(5);
 assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
});
