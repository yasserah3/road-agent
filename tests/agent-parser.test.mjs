import test from 'node:test';
import assert from 'node:assert/strict';
import { parse, stripPoliteLead } from '../road_texture/ui/agent/parser.js';
import { splitCondition, readStatement } from '../road_texture/ui/agent/conditions.js';
import { baseVocabulary } from '../road_texture/ui/agent/vocab.js';

const vocab = baseVocabulary();
const parseMsg = text => parse(text, { vocab });

test('Stage 1 stripPoliteLead normalizes framing while preserving tell-me conditional checks', () => {
  assert.equal(stripPoliteLead('please if it is night, turn the lights on'), 'if it is night, turn the lights on');
  assert.equal(stripPoliteLead('go ahead and select the tower'), 'select the tower');
  assert.equal(stripPoliteLead('could you set time to half past five'), 'set time to half past five');
  assert.equal(stripPoliteLead('can you tell me if the house is red?'), 'can you tell me if the house is red?');
});

test('Stage 2 splitCondition parses if/when/unless/otherwise and pre-steps cleanly', () => {
  const c1 = splitCondition('if it is night, turn the lights on otherwise turn them off');
  assert.equal(c1.cond.text, 'it is night');
  assert.equal(c1.cond.negate, false);
  assert.equal(c1.then, 'turn the lights on');
  assert.equal(c1.else, 'turn them off');

  const c2 = splitCondition('hide the bench unless it is selected');
  assert.equal(c2.cond.text, 'it is selected');
  assert.equal(c2.cond.negate, true);
  assert.equal(c2.then, 'hide the bench');

  const c3 = splitCondition('tell me if the house is red?');
  assert.equal(c3.rewriteQuestion, 'is the house red?');

  assert.equal(splitCondition('when does sun rise?'), null);
});

test('Clock words convert accurately in plainEnglish', () => {
  const p1 = parseMsg('set time to half past five');
  assert.ok(['set', 'time'].includes(p1.clauses[0].act));
  assert.ok(Math.abs((p1.clauses[0].hour ?? NaN) - 17.5) < 0.01);

  const p2 = parseMsg('set time to quarter to seven am');
  assert.ok(Math.abs((p2.clauses[0].hour ?? NaN) - 6.75) < 0.01);
});

test('Negated commands stay commands and do not become yes/no questions', () => {
  const p1 = parseMsg("don't delete the house");
  assert.equal(p1.clauses[0].kind, 'command');
  assert.equal(p1.clauses[0].negated, true);

  const p2 = parseMsg('do not turn on the lights');
  assert.equal(p2.clauses[0].kind, 'command');
  assert.equal(p2.clauses[0].negated, true);
});

test('Distance questions and polite queries parse as questions', () => {
  const q1 = parseMsg('distance between the tower and the house?');
  assert.equal(q1.clauses[0].kind, 'question');

  const q2 = parseMsg('please is it night?');
  assert.equal(q2.clauses[0].kind, 'question');
  assert.equal(q2.clauses[0].qword, 'yesno');
});

test('Ordinals, counts, every N-th, except, within N m, and near/next to parse properly', () => {
  const f1 = parseMsg('select the first two objects').clauses[0];
  assert.equal(f1.target.ordinal, 1);
  assert.equal(f1.target.count, 2);

  const f2 = parseMsg('select every second object').clauses[0];
  assert.equal(f2.target.every, 2);

  const f3 = parseMsg('select everything except the first one').clauses[0];
  assert.equal(f3.target.all, true);
  assert.equal(f3.target.except.ordinal, 1);

  const f4 = parseMsg('select objects within 10 m of the house').clauses[0];
  assert.equal(f4.target.near.dist, 10);
  assert.ok(f4.target.near.np.words.includes('house'));

  const f5 = parseMsg('select objects next to the house').clauses[0];
  assert.equal(f5.target.near.rel, 'beside');
});

test('Dark before a colour keeps paint target and does not become darkness', () => {
  const p = parseMsg('paint the house dark red');
  assert.equal(p.clauses[0].act, 'paint');
  assert.ok(p.clauses[0].color);
});

test('readStatement handles polite framing normalization', () => {
  const st = readStatement('please is it golden hour?', {});
  assert.equal(st.kind, 'time');
  assert.deepEqual(st.expected, ['golden']);
});
