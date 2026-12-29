import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { requireThat, safe } from './io.mjs';

const types = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.json': 'application/json' };

// Serves the page of one test and three.js to this computer only.
export async function view(test, port = 8000) {
  const page = test.dir + '/index.html';
  safe(page);
  const allowed = [test.dir + '/', 'node_modules/three/build/'];
  const server = createServer((req, res) => {
    try {
      const host = 'http://127.0.0.1:' + server.address().port;
      requireThat(req.headers.host === host.slice(7), 'Unknown host');
      let path = new URL(req.url, host).pathname.slice(1);
      if (path.endsWith('/')) path += 'index.html';
      const type = types[extname(path)];
      requireThat(type && allowed.some(dir => path.startsWith(dir)), 'Not served');
      res.writeHead(200, { 'content-type': type + '; charset=utf-8' }).end(readFileSync(safe(path, false, 4 * 1024 * 1024)));
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((resolve, reject) => server.on('error', reject).listen(port, '127.0.0.1', resolve));
  return { server, url: 'http://127.0.0.1:' + server.address().port + '/' + test.dir + '/' };
}
