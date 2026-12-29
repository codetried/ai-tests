import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { decode, hash, limit, requireThat, root, safe } from './io.mjs';
import { extract, modelName } from './core.mjs';

// The key goes out over https only, so a local server never sees it.
export const authorization = (url, key) =>
  (key && url.protocol === 'https:' ? { authorization: 'Bearer ' + key } : {});

export async function ask(test, options) {
  const { model, effort } = options;
  modelName(model);
  requireThat(effort === undefined || /^[a-z0-9_-]{1,32}$/.test(effort), 'Invalid effort');
  const url = new URL(options['base-url'].replace(/\/+$/, '') + '/chat/completions');
  const key = process.env.OPENAI_API_KEY;
  requireThat(!url.username && !url.password && !url.search && !url.hash &&
    /^https?:$/.test(url.protocol), 'Invalid endpoint');
  const settings = effort ? { effort } : {};
  const request = JSON.stringify({ model, messages: [{ role: 'user', content: test.prompt }],
    ...(effort && { reasoning_effort: effort }) });
  requireThat(!key || !request.includes(key), 'Key in request body');
  if (!existsSync(join(root, 'runs'))) mkdirSync(join(root, 'runs'));
  const parent = safe('runs', true);
  const date = new Date().toISOString();
  const response = await fetch(url, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(900000),
    headers: { 'content-type': 'application/json', ...authorization(url, key) },
    body: request,
  });
  requireThat(response.ok, 'Request failed');
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    requireThat(size <= limit * 6 + 65536, 'Response too large');
    chunks.push(chunk);
  }
  const raw = JSON.parse(decode(Buffer.concat(chunks))).choices[0].message.content;
  requireThat(typeof raw === 'string' && raw.isWellFormed() && Buffer.byteLength(raw) <= limit &&
    (!key || !raw.includes(key)), 'Invalid reply');
  const dir = mkdtempSync(join(parent, test.id + '-'));
  const save = (name, data) => writeFileSync(join(dir, name), data, { flag: 'wx' });
  save('raw.txt', raw);
  const source = extract(test, raw);
  const record = { model, date, settings, promptSha256: test.promptSha256,
    sha256: source === null ? null : hash(source), rawSha256: hash(raw),
    status: source === null ? 'unparseable' : 'pending', score: null };
  if (source !== null) save(test.file, source);
  const metadata = () => JSON.stringify(record, null, 2) + '\n';
  save('entry.json', metadata());
  if (source !== null && !test.scorer.reported) {
    record.score = await test.scorer.score(source);
    record.status = 'scored';
    writeFileSync(join(dir, 'entry.json'), metadata());
  }
  return { dir, record };
}
