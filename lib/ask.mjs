import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { decode, hash, limit, requireThat, root, safe } from './io.mjs';
import { extract, modelName } from './core.mjs';

// The key goes out over https only, so a local server never sees it.
export const authorization = (url, key) =>
  (key && url.protocol === 'https:' ? { authorization: 'Bearer ' + key } : {});

// Only these messages can cross the CLI boundary. Fetch errors can include headers.
export class AskError extends Error {}

export async function ask(test, options, progress) {
  const { model, effort } = options;
  try { modelName(model); } catch { throw new AskError('Use --model with an exact model ID.'); }
  if (effort !== undefined && !/^[a-z0-9_-]{1,32}$/.test(effort))
    throw new AskError('Invalid --effort. Use a supported level such as high.');
  const url = URL.parse(options['base-url'].replace(/\/+$/, '') + '/chat/completions');
  const key = process.env.OPENAI_API_KEY;
  if (!url || url.username || url.password || url.search || url.hash || !/^https?:$/.test(url.protocol))
    throw new AskError('Use an HTTP or HTTPS --base-url without credentials, query or fragment.');
  if (url.protocol === 'https:' && !key)
    throw new AskError('Missing key. Set OPENAI_API_KEY for the trusted HTTPS endpoint.');
  const settings = effort ? { effort } : {};
  const request = JSON.stringify({ model, messages: [{ role: 'user', content: test.prompt }],
    ...(effort && { reasoning_effort: effort }) });
  requireThat(!key || !request.includes(key), 'Key in request body');
  mkdirSync(join(root, 'runs'), { recursive: true });
  const parent = safe('runs', true);
  const date = new Date().toISOString();
  progress?.('Waiting for the model');
  const response = await fetch(url, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(900000),
    headers: { 'content-type': 'application/json', ...authorization(url, key) },
    body: request,
  }).catch(() => { throw new AskError('Cannot reach the server. Start it and check --base-url.'); });
  if (!response.ok) {
    await response.body?.cancel();
    const hint = response.status === 404 ? 'Model not found or wrong endpoint. Check --model and --base-url.'
      : response.status === 400 ? 'Check the exact --model ID and supported options.'
      : [401, 403].includes(response.status) ? 'Check OPENAI_API_KEY and model access.'
      : 'Check the endpoint and server logs.';
    throw new AskError('Request failed (HTTP ' + response.status + '). ' + hint);
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.length;
    if (size > limit * 6 + 65536) throw new AskError('Response too large. Check the server output limit.');
    chunks.push(chunk);
  }
  let raw;
  try { raw = JSON.parse(decode(Buffer.concat(chunks))).choices[0].message.content; }
  catch { throw new AskError('Invalid response. Check that the server supports chat completions.'); }
  if (typeof raw !== 'string' || !raw.isWellFormed() || Buffer.byteLength(raw) > limit)
    throw new AskError('Invalid reply. Use a chat endpoint returning text up to 1 MiB.');
  requireThat(!key || !raw.includes(key), 'Key in reply');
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
    record.score = await test.scorer.score(source, progress);
    record.status = 'scored';
    writeFileSync(join(dir, 'entry.json'), metadata());
  }
  return { dir, record };
}
