import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { affected, entry, extract, load, modelName, update, verify } from '../lib/core.mjs';
import { hash, limit, read, root, slug } from '../lib/io.mjs';
import { ask, authorization } from '../lib/ask.mjs';
import { view } from '../lib/view.mjs';

const bridge = await load('bridge');
const design = '{"nodes":[],"beams":[]}';
const block = 'Here\n```json\n' + design + '\n```\n';

function scratch(t) {
  const dir = mkdtempSync(join(root, '.scratch-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return relative(root, dir);
}

test('extracts one complete answer and preserves its bytes', async () => {
  assert.equal(extract(bridge, design), design);
  assert.equal(extract(bridge, block), design + '\n');
  assert.equal(extract(bridge, block + block), null);
  assert.equal(extract(bridge, '{"beams":[]}'), null);
  const rocket = await load('rocket');
  const js = 'export function createPilot() {}';
  assert.equal(extract(rocket, js), js);
  assert.equal(extract(rocket, js + '{'), null);
  const cats = await load('domino-cats');
  assert.equal(extract(cats, 'I built a cat'), null);
  const start = Date.now();
  assert.equal(extract(bridge, '```a\n'.repeat(200000)), null);
  assert.ok(Date.now() - start < 2000);
  const html = '<html><script>window.domino={}</script></html>';
  assert.equal(extract(cats, html), html);
});

test('rejects traversal, reserved names, table injection and oversized inputs', t => {
  for (const bad of ['..', '../rocket', 'd:/x', 'a\\b', 'con', '/tmp']) {
    assert.throws(() => slug(bad));
  }
  for (const bad of ['../package.json', 'tests/../package.json', 'C:\\bad', '/bad'])
    assert.throws(() => read(bad), /Unsafe/);
  for (const bad of ['a|b', 'a\nb', 'a`b', 'a<img>']) assert.throws(() => modelName(bad));
  const file = scratch(t) + '/large';
  writeFileSync(file, Buffer.alloc(limit + 1));
  assert.throws(() => read(file), /oversized/);
});

test('rejects linked directories', t => {
  const path = scratch(t) + '/link';
  symlinkSync(join(root, 'tests'), path, 'junction');
  assert.throws(() => read(path + '/rocket/prompt.txt'), /Unsafe/);
});

test('tables change only when written', t => {
  const file = scratch(t) + '/README.md';
  writeFileSync(file, '<!-- results -->\nstale\n<!-- /results -->');
  assert.equal(update(file, ['fresh'], false), true);
  assert.match(read(file), /stale/);
  assert.equal(update(file, ['fresh'], true), true);
  assert.match(read(file), /fresh/);
  assert.equal(update(file, ['fresh'], false), false);
});

test('an entry is scored again when its answer or its scorer changed', () => {
  const record = { dir: 'tests/bridge/entries/astra' };
  for (const path of ['tests/bridge/entries/astra/entry.json', 'tests/bridge/physics.mjs', 'lib/core.mjs', 'package-lock.json'])
    assert.ok(affected(bridge, record, [path]), path);
  for (const path of ['', 'README.md', 'tests/bridge/README.md', 'tests/rocket/scorer.mjs', 'tests/bridge/entries/astra-2/entry.json'])
    assert.ok(!affected(bridge, record, [path]), path);
});

test('re-scoring catches a plausible lie in entry.json', async t => {
  const dir = scratch(t);
  mkdirSync(dir + '/entries/test', { recursive: true });
  const record = JSON.parse(read('tests/bridge/entries/astra/entry.json'));
  record.score = 50;
  const file = dir + '/entries/test/';
  writeFileSync(file + 'entry.json', JSON.stringify(record));
  writeFileSync(file + bridge.file, read('tests/bridge/entries/astra/bridge.json'));
  const fixture = { ...bridge, dir };
  await assert.rejects(verify(fixture, entry(fixture, 'test')), /score mismatch/);
  writeFileSync(file + bridge.file, design);
  assert.throws(() => entry(fixture, 'test'), /invalid sha256/);
});

test('ask sends one request, keeps raw text, records parse failure and never retries', async t => {
  const requests = [];
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    requests.push({ path: req.url, auth: req.headers.authorization, ...JSON.parse(body) });
    if (requests.length > 2) return res.writeHead(503).end();
    const content = requests.length === 1 ? block : 'no design';
    res.end(JSON.stringify({ choices: [{ message: { content } }] }));
  });
  const old = process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  t.after(() => {
    if (old === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = old;
    server.close();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const options = { 'base-url': 'http://127.0.0.1:' + server.address().port + '/v1/',
    model: 'local/model:tag', effort: 'high' };
  const submit = async () => {
    const { dir } = await ask(bridge, options);
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    return name => readFileSync(join(dir, name), 'utf8');
  };
  const file = await submit();
  assert.deepEqual(requests, [{ path: '/v1/chat/completions', auth: undefined,
    messages: [{ role: 'user', content: bridge.prompt }], model: options.model, reasoning_effort: 'high' }]);
  assert.equal(file('raw.txt'), block);
  assert.equal(file(bridge.file), design + '\n');
  assert.equal(JSON.parse(file('entry.json')).rawSha256, hash(block));
  process.env.OPENAI_API_KEY = 'test-secret';
  const failed = await submit();
  assert.equal(requests[1].auth, undefined);
  assert.equal(JSON.parse(failed('entry.json')).status, 'unparseable');
  assert.equal(failed('raw.txt'), 'no design');
  assert.ok(!failed('entry.json').includes('test-secret'));
  await assert.rejects(ask(bridge, options), /Request failed/);
  assert.equal(requests.length, 3);
});

test('the key goes to https endpoints only', () => {
  assert.deepEqual(authorization(new URL('https://api.example/v1'), 'k'), { authorization: 'Bearer k' });
  assert.deepEqual(authorization(new URL('http://127.0.0.1:11434/v1'), 'k'), {});
  assert.deepEqual(authorization(new URL('https://api.example/v1'), undefined), {});
});

test('view serves the page of the test and nothing else', async t => {
  const { server, url } = await view(bridge, 0);
  t.after(() => server.close());
  const get = async path => (await fetch(new URL(path, url))).status;
  for (const path of ['./', 'scene.mjs', 'entries/astra/bridge.json', '/node_modules/three/build/three.module.js'])
    assert.equal(await get(path), 200, path);
  for (const path of ['/package.json', '/tests/rocket/scorer.mjs', 'README.md', '/tests/bridge/%2e%2e/%2e%2e/package.json'])
    assert.equal(await get(path), 404, path);
});
