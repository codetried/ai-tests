import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { relative } from 'node:path';
import { check, ids, load } from './lib/core.mjs';
import { read, root } from './lib/io.mjs';
import { ask } from './lib/ask.mjs';
import { view } from './lib/view.mjs';

const [command, ...args] = process.argv.slice(2);
async function run() {
  if (command === 'list' && !args.length) return console.log(ids().join('\n'));
  if (command === 'table' && !args.length) return check(true);
  if (command === 'check') {
    if (!args.length) return check(false);
    if (args.length === 1 && args[0] === '--changed')
      return check(false, readFileSync(0, 'utf8').split('\0'));
  }
  if (command === 'prompt' && args.length === 1)
    return process.stdout.write((await load(args[0])).prompt);
  if (command === 'score' && args.length === 2) {
    const { scorer } = await load(args[0]);
    const n = await scorer.score(read(args[1]));
    return console.log((scorer.reported ? 'Self-reported ' : '') + scorer.format(n));
  }
  if (command === 'view' && args.length === 1)
    return console.log((await view(await load(args[0]))).url + '\nCtrl+C stops it.');
  if (command === 'ask') {
    const test = await load(args.shift());
    const { values } = parseArgs({ args, options: {
      'base-url': { type: 'string', default: 'http://127.0.0.1:11434/v1' }, model: { type: 'string' }, effort: { type: 'string' },
    } });
    const { dir, record } = await ask(test, values);
    const result = record.score === null ? record.status : test.scorer.format(record.score);
    console.log(relative(root, dir), result);
    return;
  }
  throw Error('Usage: node run.mjs list | prompt TEST | ask TEST --model ID [--base-url URL] [--effort LEVEL] | score TEST FILE | view TEST | check | table');
}

run().catch(error => {
  console.error(command === 'ask' ? 'Ask failed. Check options, endpoint and runs/ for saved files.' : error.message);
  process.exitCode = 1;
});
