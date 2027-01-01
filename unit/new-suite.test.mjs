import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { ids, load } from '../lib/core.mjs';
import { view } from '../lib/view.mjs';

const ref = (id, name) => readFileSync(new URL(`../tests/${id}/references/${name}.js`, import.meta.url), 'utf8');

test('ai-tests now exposes 10 unique discoverable tests', () => {
  const list = ids();
  assert.equal(list.length, 10);
  for (const id of [
    'autosave', 'bridge', 'domino-cats', 'rocket', 'six-tiles',
    'retry-storm', 'sync-board', 'hot-cache', 'elevator', 'microgrid',
  ]) {
    assert.ok(list.includes(id), `missing test ${id}`);
  }
});

test('retry-storm separates smart backoff/breaker from naive flood deterministically', async () => {
  const t = await load('retry-storm');
  const smart = await t.scorer.simulate(ref('retry-storm', 'smart'));
  const naive = await t.scorer.simulate(ref('retry-storm', 'naive'));
  console.log('retry-storm:', { smart: smart.score, naive: naive.score, smartViolations: smart.violations, naiveViolations: naive.violations });
  assert.ok(t.scorer.valid(smart.score) && t.scorer.valid(naive.score));
  assert.ok(smart.score > naive.score, `expected smart (${smart.score}) > naive (${naive.score})`);
  assert.equal(smart.violations, 0);
  assert.ok(naive.violations > 0);
  assert.equal(await t.scorer.score(ref('retry-storm', 'smart')), smart.score);
  assert.throws(() => t.scorer.parse('export function wrong() { return []; }'));
  assert.equal(await t.scorer.score('export function decide() { while (true) {} }'), 0);
});

test('sync-board scores causal CRDT merge 30/30 and rejects naive LWW', async () => {
  const t = await load('sync-board');
  const causal = await t.scorer.simulate(ref('sync-board', 'causal'));
  const naive = await t.scorer.simulate(ref('sync-board', 'naive'));
  console.log('sync-board:', { causal: causal.score, naive: naive.score });
  assert.equal(causal.score, 30);
  assert.ok(naive.score < causal.score, `expected naive (${naive.score}) < causal (30)`);
  assert.ok(t.scorer.valid(causal.score) && t.scorer.valid(naive.score));
  assert.throws(() => t.scorer.parse('export function wrong() {}'));
  assert.equal(await t.scorer.score('export function merge() { while (true) {} }'), 0);
});

test('hot-cache separates scan-resistant value-aware policy from FIFO', async () => {
  const t = await load('hot-cache');
  const smart = await t.scorer.simulate(ref('hot-cache', 'smart'));
  const fifo = await t.scorer.simulate(ref('hot-cache', 'fifo'));
  console.log('hot-cache:', { smart: smart.score, fifo: fifo.score });
  assert.ok(t.scorer.valid(smart.score) && t.scorer.valid(fifo.score));
  assert.ok(smart.score > fifo.score, `expected smart (${smart.score}) > fifo (${fifo.score})`);
  assert.equal(smart.invalidActions, 0);
  assert.throws(() => t.scorer.parse('export function wrong() {}'));
  assert.equal(await t.scorer.score('export function choose() { while (true) {} }'), 0);
});

test('hot-cache never rewards a policy for crashing on a trace', async () => {
  const t = await load('hot-cache');
  const bypass = 'export function choose() { return { admit: false, evict: [] }; }';
  const greedy = ref('hot-cache', 'smart').replace('export function choose', 'function inner');
  const crashing = `${greedy}
export function choose(state) {
  if ([state.incoming, ...state.entries].every(e => e.bytes === 4)) throw Error('hard trace');
  return inner(state);
}`;
  const honest = await t.scorer.simulate(ref('hot-cache', 'smart'));
  const crashed = await t.scorer.simulate(crashing);
  assert.ok(crashed.traces.some(r => r.failure));
  assert.equal(crashed.maxValue, honest.maxValue);
  assert.equal((await t.scorer.simulate(bypass)).maxValue, honest.maxValue);
  assert.ok(crashed.score < honest.score);
});

test('export check reads regex literals, comments and strings like a parser', async () => {
  const { parse } = (await load('hot-cache')).scorer;
  const body = 'choose(s) { return { admit: true, evict: [] }; }';
  for (const good of [
    `const trim = s => s.replace(/\\/*$/, '');\nexport function ${body}`,
    `const url = /https?:\\/\\//;\nexport async function ${body}`,
    `/* note */ export /* x */ function ${body}`,
    `function a() {} export function ${body}`,
  ]) assert.doesNotThrow(() => parse(good), good);
  for (const bad of [
    `// export function ${body}`,
    `/*\nexport function ${body}\n*/`,
    'const text = `\n;export function choose() {}`;',
    'export const choose = () => ({});',
    'export function choose( {',
  ]) assert.throws(() => parse(bad), bad);
});

test('elevator separates smart multi-car dispatcher from idle cars', async () => {
  const t = await load('elevator');
  const smart = await t.scorer.simulate(ref('elevator', 'smart'));
  const idle = await t.scorer.simulate(ref('elevator', 'idle'));
  console.log('elevator:', { smart: smart.score, idle: idle.score, served: smart.served, unserved: smart.unserved });
  assert.ok(t.scorer.valid(smart.score) && t.scorer.valid(idle.score));
  assert.ok(smart.score > idle.score, `expected smart (${smart.score}) > idle (${idle.score})`);
  assert.throws(() => t.scorer.parse('export function wrong() {}'));
  assert.equal(await t.scorer.score('export function dispatch() { while (true) {} }'), 0);
});

test('microgrid separates TOU + EV + grid-cap controller from greedy EV charging', async () => {
  const t = await load('microgrid');
  const smart = await t.scorer.simulate(ref('microgrid', 'smart'));
  const greedy = await t.scorer.simulate(ref('microgrid', 'greedy'));
  console.log('microgrid:', { smart: smart.score, greedy: greedy.score, smartBlackouts: smart.blackouts, greedyBlackouts: greedy.blackouts, smartUnmetEv: smart.unmetEv });
  assert.ok(t.scorer.valid(smart.score) && t.scorer.valid(greedy.score));
  assert.equal(smart.blackouts, 0, `expected zero blackouts for smart, got ${smart.blackouts}`);
  assert.ok(smart.score > greedy.score, `expected smart (${smart.score}) > greedy (${greedy.score})`);
  assert.throws(() => t.scorer.parse('export function wrong() {}'));
  assert.equal(await t.scorer.score('export function control() { while (true) {} }'), 0);
});

test('view isolates new test replay servers and blocks references/scorer', async () => {
  for (const id of ['retry-storm', 'sync-board', 'hot-cache', 'elevator', 'microgrid']) {
    const t = await load(id);
    const { server, url } = await view(t, 0);
    try {
      const origin = new URL(url).origin;
      assert.equal((await fetch(url)).status, 200, id);
      assert.equal((await fetch(`${origin}/tests/${id}/replay.json`)).status, 200, id);
      assert.equal((await fetch(`${origin}/tests/${id}/scorer.mjs`)).status, 404, id);
    } finally {
      server.close();
    }
  }
});
