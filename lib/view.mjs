import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { read, requireThat, safe } from './io.mjs';

const types = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.json': 'application/json' };

const REPLAY_REFS = {
  autosave: ['serial', 'starter'],
  'six-tiles': ['lookahead-2', 'lookahead-6', 'demand'],
  'retry-storm': ['smart', 'naive'],
  'sync-board': ['causal', 'naive'],
  'hot-cache': ['smart', 'fifo'],
  elevator: ['smart', 'idle'],
  microgrid: ['smart', 'greedy'],
};

// Generate fixed reference replays once. Never serve submitted JavaScript.
async function replays(test) {
  const names = REPLAY_REFS[test.id];
  if (!names) return null;
  const traces = {};
  for (const name of names)
    traces[name] = await test.scorer.simulate(read(test.dir + '/references/' + name + '.js'));
  return JSON.stringify(traces);
}

export async function view(test, port = 8000) {
  const page = test.dir + '/index.html';
  safe(page);
  const replay = await replays(test);
  const allowed = [test.dir + '/'];
  if (test.id === 'bridge') allowed.push('node_modules/three/build/');
  const extraStatic = test.id === 'six-tiles' ? new Set([test.dir + '/art.mjs']) : new Set();
  const server = createServer((req, res) => {
    try {
      const host = 'http://127.0.0.1:' + server.address().port;
      requireThat(req.headers.host === host.slice(7), 'Unknown host');
      let path = new URL(req.url, host).pathname.slice(1);
      if (path.endsWith('/')) path += 'index.html';
      const type = types[extname(path)];
      requireThat(type && allowed.some(dir => path.startsWith(dir)), 'Not served');
      const data = replay && path === test.dir + '/replay.json';
      requireThat(!replay || path === page || data || extraStatic.has(path), 'Not served');
      const body = data ? replay : readFileSync(safe(path, false, 4 * 1024 * 1024));
      res.writeHead(200, { 'content-type': type + '; charset=utf-8', 'x-content-type-options': 'nosniff' }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((resolve, reject) => server.on('error', reject).listen(port, '127.0.0.1', resolve));
  return { server, url: 'http://127.0.0.1:' + server.address().port + '/' + test.dir + '/' };
}
