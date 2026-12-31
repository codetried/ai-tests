import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { relative } from 'node:path';
import { check, displayName, ids, load, records } from './lib/core.mjs';
import { read, root } from './lib/io.mjs';
import { ask, AskError } from './lib/ask.mjs';
import { view } from './lib/view.mjs';

const [command = 'help', ...args] = process.argv.slice(2);
const terminal = process.stdout.isTTY && process.stderr.isTTY;
const bold = s => terminal && !('NO_COLOR' in process.env) ? '\x1b[1m' + s + '\x1b[0m' : s;
const progress = terminal ? line => process.stderr.write('\r' + line.padEnd(36)) : undefined;
const label = model => displayName(model).replaceAll('`', '');

function help() {
  console.log(`${bold('AI tests')}   node run.mjs COMMAND

  list              Show jobs, scoring and best recorded results
  prompt TEST       Print the exact prompt
  ask TEST          Send it once with --model ID [--base-url URL] [--effort LEVEL]
  score TEST FILE   Score a repository-relative file
  view TEST         Start the local bridge, autosave or six-tiles viewer
  check             Validate entries and preview table changes
  table             Write result tables

  node run.mjs score bridge tests/bridge/entries/astra/bridge.json
  node run.mjs ask bridge --model MODEL

Default server  http://127.0.0.1:11434/v1
HTTPS requires OPENAI_API_KEY.`);
}

async function list() {
  for (const id of ids()) {
    const test = await load(id);
    const entries = records(test).filter(r => r.score !== null);
    const best = Math.max(...entries.map(r => r.score));
    const leaders = entries.filter(r => r.score === best).map(r => label(r.model));
    console.log(bold(id.padEnd(14)) + test.job + ' / ' + test.scoring);
    console.log('              Best  ' + (leaders.length ? test.scorer.format(best) + '  ' + leaders.join(', ') : 'No scores'));
  }
}

function card(test, result, path, next, model, entries = records(test)) {
  if (progress) progress('');
  const others = entries.filter(r => label(r.model).toLowerCase() !== model?.toLowerCase())
    .map(r => [label(r.model), r.score === null ? r.status : test.scorer.format(r.score)]);
  const rows = [[model ?? 'This file', result], ...others];
  const width = Math.max(...rows.map(([name]) => name.length)) + 3;
  console.log((terminal ? '\r' : '') + bold(test.title) + (test.scorer.reported ? ' (self-reported)' : '') + '\n');
  rows.forEach(([name, score], i) => {
    const line = '  ' + name.padEnd(width) + score;
    console.log(i ? line : bold(line));
  });
  console.log('\n' + path + '\nNext   ' + next);
}

async function run() {
  if (['help', '--help'].includes(command) && !args.length) return help();
  if (command === 'list' && !args.length) return list();
  if (command === 'table' && !args.length) return check(true);
  if (command === 'check') {
    if (!args.length) return check(false);
    if (args.length === 1 && args[0] === '--changed')
      return check(false, readFileSync(0, 'utf8').split('\0'));
  }
  if (command === 'prompt' && args.length === 1)
    return process.stdout.write((await load(args[0])).prompt);
  if (command === 'score' && args.length === 2) {
    const test = await load(args[0]);
    const file = args[1].replaceAll('\\', '/').replace(/^\.\//, '');
    const source = read(file);
    const entries = records(test);
    const known = entries.find(r => file === r.dir + '/' + test.file);
    progress?.('Scoring ' + test.title);
    const n = await test.scorer.score(source, progress);
    const next = ['autosave', 'six-tiles'].includes(test.id) || (test.id === 'bridge' && known)
      ? 'node run.mjs view ' + test.id : 'See ' + test.dir + '/README.md';
    return card(test, test.scorer.format(n), 'File   ' + file, next, known && label(known.model), entries);
  }
  if (command === 'view' && args.length === 1)
    return console.log((await view(await load(args[0]))).url + '\nCtrl+C stops it.');
  if (command === 'ask') {
    let parsed;
    try {
      parsed = parseArgs({ args, allowPositionals: true, options: {
        'base-url': { type: 'string', default: 'http://127.0.0.1:11434/v1' }, model: { type: 'string' }, effort: { type: 'string' },
      } });
    } catch { throw new AskError('Invalid options. Run node run.mjs help.'); }
    const { values, positionals } = parsed;
    if (positionals.length !== 1 || !ids().includes(positionals[0])) throw new AskError('Unknown test. Run node run.mjs list.');
    const test = await load(positionals[0]);
    const { dir, record } = await ask(test, values, progress);
    const path = relative(root, dir).replaceAll('\\', '/');
    const result = record.score === null ? record.status : test.scorer.format(record.score);
    const next = record.status === 'pending' ? 'Review ' + test.file + ' in isolation, then node run.mjs score ' + test.id + ' ' + path + '/' + test.file
      : record.status === 'unparseable' ? 'Compare raw.txt with ' + test.dir + '/prompt.txt. Keep it unchanged.'
      : 'Check for secrets and follow CONTRIBUTING.md to submit.';
    card(test, result, 'Saved  ' + path, next, label(record.model));
    if (record.status === 'unparseable') process.exitCode = 1;
    return;
  }
  throw Error('Invalid command or arguments. Run node run.mjs help.');
}

run().catch(error => {
  const message = command === 'ask' && !(error instanceof AskError)
    ? 'Ask failed. Check the reply format, file limits and runs/ for saved files.' : error.message;
  const key = process.env.OPENAI_API_KEY;
  if (progress) progress('');
  // A parser quotes the file it could not read: no control characters of a stranger's file reach the terminal.
  const shown = (key ? message.replaceAll(key, '[redacted]') : message).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ');
  console.error((terminal ? '\r' : '') + 'Error: ' + shown);
  process.exitCode = 1;
});
