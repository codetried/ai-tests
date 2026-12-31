import { spawnSync } from 'node:child_process';
import { Worker } from 'node:worker_threads';
import { journeys, maxScore, summarize } from './sim.mjs';

export const valid = n => Number.isInteger(n) && n >= 0 && n <= maxScore;
export const format = n => n + '/' + maxScore;

// Like Rocket, check syntax in a subprocess without executing the answer in Node.
export function parse(source) {
  if (typeof source !== 'string' || !source.isWellFormed() || Buffer.byteLength(source) > 65536)
    throw Error('Expected a UTF-8 module of at most 64 KiB');
  const trivia = /\s+|\/\/[^\n\r]*|\/\*[\s\S]*?\*\//y;
  let start = 0;
  while (trivia.test(source)) start = trivia.lastIndex;
  if (!/^export\s+function\s+policy\s*\(/.test(source.slice(start)))
    throw Error('Expected export function policy(state)');
  const check = spawnSync(process.execPath, ['--input-type=module', '--check'], {
    input: source, timeout: 5000, env: {}, stdio: ['pipe', 'ignore', 'ignore'],
  });
  if (check.error) throw check.error;
  if (check.status !== 0) throw Error('Invalid policy syntax');
}

export async function simulate(source, onProgress) {
  parse(source);
  const worker = new Worker(new URL('./worker.mjs', import.meta.url), { workerData: source, execArgv: [] });
  const runs = [];
  try {
    await new Promise((resolve, reject) => {
      // Only the deterministic QuickJS counter affects scores. A stuck worker aborts the run.
      const timer = setTimeout(() => reject(Error('Six Tiles worker timed out')), 60000);
      worker.once('exit', () => {
        clearTimeout(timer);
        if (runs.length !== journeys.length) reject(Error('Six Tiles worker stopped early'));
        else resolve();
      });
      worker.once('error', reject);
      worker.on('message', run => {
        runs.push(run);
        try { onProgress?.(`Journeys done: ${runs.length}/${journeys.length}`); }
        catch (error) { reject(error); }
      });
    });
    return summarize(runs);
  } finally {
    await worker.terminate();
  }
}

export async function score(source, onProgress) {
  return (await simulate(source, onProgress)).score;
}
