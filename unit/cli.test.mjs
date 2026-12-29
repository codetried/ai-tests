import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile, spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { safe } from '../lib/io.mjs';

test('ask diagnoses failures without printing secrets, headers or piped progress', async t => {
  const key = 'fake-secret';
  const server = createServer(async (req, res) => {
    assert.equal(req.headers.authorization, undefined);
    let body = '';
    for await (const chunk of req) body += chunk;
    const { model } = JSON.parse(body);
    res.setHeader('X-Private', 'hidden-value');
    if (model === 'missing') return res.writeHead(404).end(key);
    if (model === 'busy') return res.writeHead(503).end(key);
    if (model === 'broken') return res.end('bad json');
    const content = model === 'ok' ? '{"nodes":[],"beams":[]}' : 'no answer';
    res.end(JSON.stringify({ choices: [{ message: { content } }] }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const url = 'http://127.0.0.1:' + server.address().port;
  async function check(model, expected, endpoint = url) {
    const { code, output } = await new Promise(resolve => {
      execFile(process.execPath, ['run.mjs', 'ask', 'bridge', '--model', model, '--base-url', endpoint],
        { env: { ...process.env, OPENAI_API_KEY: endpoint.startsWith('https') ? '' : key } },
        (error, stdout, stderr) => resolve({ code: error?.code ?? 0, output: stdout + stderr }));
    });
    const saved = output.match(/^Saved  (runs\/bridge-[a-zA-Z0-9]+)$/m);
    if (saved) rmSync(safe(saved[1], true), { recursive: true });
    assert.equal(code, model === 'ok' ? 0 : 1, output);
    assert.doesNotMatch(output, /fake-secret|hidden-value|Waiting for|Loads tried|\x1b/);
    assert.match(output, expected);
  }
  await check('missing', /404.*Model/);
  await check('busy', /HTTP 503/);
  await check('broken', /Invalid response/);
  await check('bad', /unparseable[\s\S]*Saved/);
  await check('ok', /0 t[\s\S]*Saved/);
  await check('secure', /OPENAI_API_KEY/, url.replace('http:', 'https:'));
  await new Promise(resolve => server.close(resolve));
  await check('offline', /Start it/);
});

test('a file that is not JSON cannot send control characters to the terminal', t => {
  mkdirSync('runs', { recursive: true });
  const file = 'runs/escape-' + process.pid + '.json';
  writeFileSync(file, '\x1b]52;c;aGVsbG8=\x07');
  t.after(() => rmSync(file));
  const { status, stderr } = spawnSync(process.execPath, ['run.mjs', 'score', 'bridge', file], { encoding: 'utf8' });
  assert.equal(status, 1);
  assert.match(stderr, /^Error: /);
  assert.doesNotMatch(stderr, /[\x07\x1b]/);
});
