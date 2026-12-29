import test from 'node:test';
import assert from 'node:assert/strict';
import { read } from '../lib/io.mjs';
import { evaluate } from '../tests/rocket/sim/sandbox.mjs';
import { parse, score } from '../tests/bridge/scorer.mjs';

test('QuickJS interrupts a pilot that loops forever', { timeout: 15000 }, async () => {
  const { missions } = JSON.parse(read('tests/rocket/sim/flights.json', 16 * 1024 * 1024));
  const pilot = 'export function createPilot() { return () => { while (true) {} } }';
  const [flight] = await evaluate(pilot, missions.slice(0, 1), { watchdogMs: 10000 });
  assert.equal(flight.caught, false);
  assert.match(flight.reason, /execution budget/);
});

test('a pilot that eats its memory loses the flight and does not stop the evaluation', { timeout: 60000 }, async () => {
  const { missions } = JSON.parse(read('tests/rocket/sim/flights.json', 16 * 1024 * 1024));
  const pilot = `export function createPilot() {
    const junk = []; let done = false;
    return () => {
      if (!done) { done = true;
        for (let s = 1 << 20; s >= 16; s >>= 1) { try { while (true) junk.push(new ArrayBuffer(s)); } catch {} } }
      return { throttle: 0, gimbal: 0, ignite: false };
    };
  }`;
  const progress = [];
  const flights = await evaluate(pilot, missions.slice(0, 2), {
    onFlight: (done, total) => progress.push([done, total]),
  });
  assert.deepEqual(progress, [[1, 2], [2, 2]]);
  assert.deepEqual(flights.map(f => f.caught), [false, false]);
});

test('bridge rejects invalid materials and oversized designs before simulation', () => {
  const design = JSON.parse(read('tests/bridge/designs/timber.json'));
  design.beams[0].material = '__proto__';
  assert.throws(() => parse(JSON.stringify(design)), /unknown material/);
  design.nodes = Array(65).fill({ x: 0, y: 0 });
  assert.throws(() => parse(JSON.stringify(design)), /at most 64/);
  const progress = [];
  assert.equal(score('{"nodes":[],"beams":[]}', line => progress.push(line)), 0);
  assert.deepEqual(progress, ['Loads tried: 1 (last 5 t)']);
});
