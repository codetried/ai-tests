import test from 'node:test';
import assert from 'node:assert/strict';
import { extract, load } from '../lib/core.mjs';
import { read } from '../lib/io.mjs';
import { view } from '../lib/view.mjs';
import { format, parse, score, simulate, valid } from '../tests/autosave/scorer.mjs';
import { schedules } from '../tests/autosave/sim.mjs';

const autosave = await load('autosave');
const reference = name => read('tests/autosave/references/' + name + '.js');
const serial = reference('serial'), perNote = reference('per-note'), starter = reference('starter');
const groups = ['ordinary', 'rapid', 'reversed', 'recovery', 'switch'];
const failures = runs => groups.map(category => runs.filter(r => r.category === category && !r.passed).length);

test('autosave accepts one named JS export without running submission code during extraction', () => {
  assert.ok(autosave.prompt.includes(starter.trim()));
  assert.equal(extract(autosave, '```js\n' + serial.trim() + '\n```'), serial.trim() + '\n');
  parse('while(true) {} const make = () => {}; export {make as createAutosave}');
  parse('const text = "import(x)";' + serial);
  for (const bad of [null, '', 'not JavaScript!', 'export function createAutosave({',
    'function createAutosave() {}', 'export default function createAutosave() {}',
    'export const x = "export function createAutosave() {}";', 'export * from "./file.js"',
    'import "node:fs";' + serial, 'import("node:fs");' + serial, 'import /* computed */ (x);' + serial,
    'await 0;' + serial, serial + ' '.repeat(65536)]) {
    assert.throws(() => parse(bad));
  }
  for (const n of [-1, 0.1, 31, '3', null, NaN, Infinity]) assert.equal(valid(n), false);
  for (let n = 0; n <= 30; n++) {
    assert.equal(valid(n), true);
    assert.equal(format(n), n + '/30');
  }
});

test('six schedules per family respect the published bounds', () => {
  assert.deepEqual(schedules.map(s => s.category), groups.flatMap(name => Array(6).fill(name)));
  for (const { inputs, delays, failures, deadline } of schedules) {
    assert.equal(deadline, inputs.at(-1).at + 5000);
    assert.ok(inputs.filter(e => e.type === 'edit').length <= 5);
    assert.ok(delays.every(ms => ms >= 30 && ms <= 600));
    assert.ok(failures.length <= 2 && failures.every(id => id >= 1 && id <= 4));
  }
});

test('a coalescing writer and independent FIFO queues both pass every schedule', async () => {
  for (const source of [serial, perNote]) {
    const progress = [];
    const runs = await simulate(source, line => progress.push(line));
    assert.deepEqual(runs, await simulate(source));
    assert.equal(runs.length, 30);
    runs.forEach(({ passed, latest, stored, events, deadline }, index) => {
      assert.equal(passed, true);
      assert.deepEqual(stored, latest);
      assert.equal(events.at(-1).at, schedules[index].deadline);
      assert.equal(events.at(-1).type, 'reload');
      assert.ok(events.every(e => e.at <= deadline && (e.type !== 'reload' || e.match)));
    });
    assert.equal(progress.length, 30);
    assert.equal(progress.at(-1), 'Schedules done: 30/30');
  }
});

test('handling a temporary rejection without retrying misses recovery', async () => {
  const runs = await simulate(perNote.replace('() => send(note)', '() => {}'));
  assert.deepEqual(failures(runs), [0, 0, 0, 6, 0]);
  assert.ok(runs.slice(18, 24).every(run => run.reason === 'deadline'));
});

test('starter loses even transient false Saved states and edits to inactive notes', async () => {
  const runs = await simulate(starter);
  assert.deepEqual(failures(runs), [0, 6, 6, 6, 3]);
  assert.deepEqual(runs[6].latest, runs[6].stored);
  assert.equal(runs[6].reason, 'false saved');
  assert.equal(runs.at(-1).reason, 'lost edit');
  assert.deepEqual(runs[12].events.filter(e => e.type === 'reload').map(e => [e.at, e.text, e.match]), [
    [0, '', true], [270, 'SHIP MONDAY', true], [600, 'SHIP FRIDAY', false], [5160, 'SHIP FRIDAY', false],
  ]);
  for (const { events } of runs) {
    events.forEach((e, i) => {
      if (e.status === 'saved') assert.equal(events[i + 1].type, 'reload');
    });
  }
});

test('ignoring stale responses fixes the badge during rapid typing but cannot undo stale commits', async () => {
  const runs = await simulate(`
    export function createAutosave({ write }) {
      let active = 'A';
      const version = { A: 0, B: 0 }, saved = { A: 0, B: 0 };
      async function save(note, text, id) {
        while (id === version[note]) {
          try { await write(note, text); } catch { continue; }
          if (id === version[note]) saved[note] = id;
          break;
        }
      }
      return {
        edit(text) { save(active, text, ++version[active]); },
        switchNote(note) { active = note; },
        getStatus() { return saved[active] === version[active] ? 'saved' : 'saving'; }
      };
    }`);
  assert.deepEqual(failures(runs), [0, 0, 6, 1, 2]);
  assert.equal(runs[12].stored.A, 'SHIP FRIDAY');
  assert.equal(runs[12].reason, 'false saved');
});

test('a debounced callback that reads the active ID too late fails only note switches', async () => {
  const runs = await simulate(`
    export function createAutosave({ write, setTimeout, clearTimeout }) {
      let active = 'A', timer;
      const pending = new Map();
      async function save(note, text) {
        try { await write(note, text); } catch { return save(note, text); }
        pending.delete(note);
      }
      return {
        edit(text) {
          pending.set(active, text);
          clearTimeout(timer);
          timer = setTimeout(() => save(active, text), 700);
        },
        switchNote(note) { active = note; },
        getStatus() { return pending.has(active) ? 'saving' : 'saved'; }
      };
    }`);
  assert.deepEqual(failures(runs), [0, 0, 0, 0, 6]);
});

test('clock, committed reads, microtasks and inclusive deadline agree with the prompt', async () => {
  const source = `
    export function createAutosave({ now, getStored, setTimeout, clearTimeout, write }) {
      let active = 'A', timer, pending = 0;
      return {
        edit(text) {
          const note = active, start = now();
          clearTimeout(timer);
          timer = setTimeout(() => { if (now() !== start + 5000) throw Error(); }, 5000);
          pending++;
          const save = () => write(note, text).then(() => {
            if (getStored(note) !== text || (note === active && getStored() !== text)) throw Error();
            pending--;
          }, save);
          Promise.resolve().then(save);
        },
        switchNote(note) { active = note; },
        getStatus() { return pending ? 'saving' : 'saved'; }
      };
    }`;
  const runs = await simulate(source);
  assert.ok(runs[0].passed && runs[24].passed);
  assert.deepEqual(runs[0].events.filter(e => e.type === 'timer').map(e => e.at), [5250]);
  const late = await simulate(source.replace('Promise.resolve().then(save);', 'setTimeout(save, 5000);'));
  assert.ok(late.every(r => !r.passed && r.reason === 'deadline'));
  const stalled = await simulate(serial.replace("busy ? 'saving' : 'saved'", "'saving'"));
  assert.ok(stalled.every(r => !r.passed && r.reason === 'deadline'));
});

test('QuickJS contains runaway work, exceptions and rejected promises', { timeout: 60000 }, async () => {
  for (const [body, reason] of [
    ['while (true) {}', 'execution budget'],
    ['setTimeout(async () => { await 0; while (true) {} }, 0)', 'execution budget'],
    ['new ArrayBuffer(64 * 1024 * 1024)', 'exception or memory limit'],
    ['Promise.resolve().then(() => new ArrayBuffer(64 * 1024 * 1024))', 'unhandled rejection'],
    ['function spin() { Promise.resolve().then(spin); } spin()', 'execution budget'],
    ['(async () => { throw Error(); })()', 'unhandled rejection'],
    ['Promise.resolve().then(() => { throw Error(); })', 'unhandled rejection'],
    ['const p = Promise.resolve(); p.constructor = undefined; p.then(() => { throw Error(); })', 'unhandled rejection'],
    ['throw Error()', 'exception or memory limit'],
    ['setTimeout(() => { throw Error(); }, 0)', 'exception or memory limit'],
  ]) {
    const runs = await simulate(serial.replace('pending.set(active, text);', body + '; $&'));
    assert.equal(runs.length, 30);
    assert.ok(runs.every(r => !r.passed && r.reason === reason), body + ' -> ' + runs[0].reason);
  }
  const isolated = `
    if (['process','require','fetch','XMLHttpRequest','console','Date','performance','setTimeout',
      'eval','WeakRef','FinalizationRegistry'].some(k => k in globalThis) || Math.random) throw Error();
    if (Object.getPrototypeOf(Promise).reject || Object.getPrototypeOf(Promise.prototype).constructor.reject)
      throw Error();
    for (const compile of [Function, (() => {}).constructor, (function* () {}).constructor]) {
      let blocked = false;
      try { compile('return 42'); } catch { blocked = true; }
      if (!blocked) throw Error();
    }`;
  assert.equal(await score(isolated + serial), 30);
});

test('guest mutations cannot leak, change event fields or forge storage effects', async () => {
  const poison = `
    if (globalThis.visited || Object.prototype.id) throw Error();
    globalThis.visited = true;
    Object.prototype.id = 1;
    Object.prototype.at = 999;
    Array.prototype.toJSON = () => [];
    JSON.parse = JSON.stringify = Object.setPrototypeOf = () => { throw Error(); };
  `;
  const source = serial.replace('{ write, setTimeout }', '{ write, setTimeout, getStored, now }')
    .replace('let active', `
      if (now() !== 0 || getStored('A') !== '' || getStored('B') !== '') throw Error();
      let reads = 0;
      Promise.resolve({get then() { if (++reads > 1) write(null, ''); }});
      let active`);
  assert.deepEqual(await simulate(poison + source), await simulate(serial));
});

test('only primitive statuses count and status reads cannot schedule work', async () => {
  for (const [body, reason] of [
    ["return 'idle'", 'invalid status'],
    ["return new Proxy(new String('saved'), { get() { while (true) {} } })", 'invalid status'],
    ["try { setTimeout(() => {}, 1); } catch {} return 'saved'", 'invalid API use'],
    ["Promise.resolve().then(() => {}); return 'saved'", 'execution budget'],
  ]) {
    const runs = await simulate(serial.replace("return busy ? 'saving' : 'saved';", body));
    assert.ok(runs.every(r => !r.passed && r.reason === reason), body);
  }
});

test('invalid writes, mutable note IDs and operation overruns stay invalid when caught', async () => {
  for (const body of [
    "write('C', 'bad')", "write('A', 'x'.repeat(257))", "write('A', new String('mutable'))",
    "const id = { value: 'A', toString() { return this.value; } }; write(id, text); id.value = 'B'",
    'for (let i = 0; i < 129; i++) setTimeout(() => {}, 1)',
  ]) {
    const runs = await simulate(serial.replace('pending.set(active, text);', `try { ${body}; } catch {} $&`));
    assert.ok(runs.every(r => !r.passed && r.reason === 'invalid API use'), body);
  }
});

test('view autosave serves only the page and deterministic replay data', async t => {
  const { server, url } = await view(autosave, 0);
  t.after(() => server.close());
  const page = await fetch(url);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /What came back after Saved/);
  assert.doesNotMatch(html, /innerHTML|insertAdjacentHTML|https?:\/\//i);
  assert.match(html, /aria-label="Replay time"/);
  const data = await (await fetch(url + 'replay.json')).json();
  assert.deepEqual(data.starter, await simulate(starter));
  assert.deepEqual(data.serial, await simulate(serial));
  for (const path of ['../bridge/', '../../package.json', '%2e%2e/%2e%2e/package.json',
    '..%2f..%2fpackage.json', 'references/starter.js', 'worker.mjs', 'manifest.json',
    '/node_modules/three/build/three.module.js']) {
    assert.equal((await fetch(new URL(path, url))).status, 404, path);
  }
});
