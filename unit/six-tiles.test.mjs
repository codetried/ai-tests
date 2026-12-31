import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { load } from '../lib/core.mjs';
import { view } from '../lib/view.mjs';
import { format, parse, score, simulate, valid } from '../tests/six-tiles/scorer.mjs';
import { budget, limits, maxScore } from '../tests/six-tiles/sim.mjs';

const ref = name => readFileSync(new URL(`../tests/six-tiles/references/${name}.js`, import.meta.url), 'utf8');

test('six-tiles separates smart prefetch, demand-only, and over-prefetch deterministically', async () => {
  const smart = await simulate(ref('lookahead-2'));
  const demand = await simulate(ref('demand'));
  const over = await simulate(ref('lookahead-6'));

  assert.equal(smart.score, 6056);
  assert.equal(demand.score, 5295);
  assert.equal(over.score, 5235);
  assert.ok(smart.score > demand.score && demand.score > over.score);
  assert.equal(smart.score + smart.blank, maxScore);
  assert.equal(valid(smart.score), true);
  assert.equal(valid(-1), false);
  assert.equal(valid(maxScore + 1), false);
  assert.equal(format(smart.score), '6056/7200');

  // Re-run smart policy to confirm determinism
  assert.equal(await score(ref('lookahead-2')), smart.score);
});

test('six-tiles enforces budget, concurrency, and LRU cache limits against greedy policies', async () => {
  const greedy = `export function policy(state) {
    return Array.from({ length: 40 }, (_, i) => i);
  }`;
  const res = await simulate(greedy);
  assert.equal(res.journeys.length, 30);
  for (const j of res.journeys) {
    assert.ok(j.downloads <= budget, `downloads ${j.downloads} exceeded ${budget}`);
    for (const f of j.frames) {
      assert.ok(f.inFlight.length <= limits.maxConcurrent);
      assert.ok(f.loaded.length <= limits.cacheCapacity);
      assert.ok(f.downloads <= budget);
    }
  }
});

test('six-tiles QuickJS interrupts infinite loops and contains memory exhaustion', async () => {
  const loop = `export function policy() { while (true) {} }`;
  const loopScore = await score(loop);
  assert.equal(loopScore, 0);

  const mem = `export function policy() {
    const a = [];
    for (let i = 0; i < 1e7; i++) a.push(new ArrayBuffer(1024 * 1024));
    return [];
  }`;
  const memScore = await score(mem);
  assert.equal(memScore, 0);

  const badReturn = `export function policy() { return "not-an-array"; }`;
  assert.equal(await score(badReturn), 0);
});

test('six-tiles parse rejects malformed, oversized, and non-matching modules', () => {
  assert.throws(() => parse('function policy() { return []; }'));
  assert.throws(() => parse('export function wrong() { return []; }'));
  assert.throws(() => parse('export function policy( {'));
  assert.throws(() => parse('export function policy() { return []; }\n' + ' '.repeat(70000)));
  assert.doesNotThrow(() => parse('/* ok */\nexport function policy(s) { return s.viewport; }'));
});

test('six-tiles view serves index.html, art.mjs, and replay.json while blocking references and traversal', async () => {
  const t = await load('six-tiles');
  const { server, url } = await view(t, 0);
  try {
    const origin = new URL(url).origin;
    const html = await fetch(url);
    assert.equal(html.status, 200);
    assert.match(await html.text(), /Same scroll\. Same 24-download limit\./);

    const art = await fetch(origin + '/tests/six-tiles/art.mjs');
    assert.equal(art.status, 200);

    const replay = await fetch(origin + '/tests/six-tiles/replay.json');
    assert.equal(replay.status, 200);
    const data = await replay.json();
    assert.equal(data['lookahead-2'].score, 6056);
    assert.equal(data['lookahead-6'].score, 5235);
    assert.equal(data['demand'].score, 5295);

    // Must block references, scorer, and traversal
    assert.equal((await fetch(origin + '/tests/six-tiles/references/demand.js')).status, 404);
    assert.equal((await fetch(origin + '/tests/six-tiles/scorer.mjs')).status, 404);
    assert.equal((await fetch(origin + '/tests/six-tiles/../../run.mjs')).status, 404);
  } finally {
    server.close();
  }
});
