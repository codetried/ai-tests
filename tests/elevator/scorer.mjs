import { Worker } from 'node:worker_threads';
import { checkModuleExport } from '../../lib/sandbox.mjs';
import { maxScore, scenarios, summarize } from './sim.mjs';

export const valid = n => Number.isInteger(n) && n >= 0 && n <= maxScore;
export const format = n => `${n}/${maxScore}`;

export function parse(source) {
  checkModuleExport(source, 'dispatch');
}

export async function simulate(source, onProgress) {
  parse(source);
  const worker = new Worker(new URL('./worker.mjs', import.meta.url), { workerData: source, execArgv: [] });
  const runs = [];
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Elevator Rush worker timed out')), 60000);
      worker.once('exit', () => {
        clearTimeout(timer);
        if (runs.length !== scenarios.length) reject(Error('Elevator Rush worker stopped early'));
        else resolve();
      });
      worker.once('error', reject);
      worker.on('message', run => {
        runs.push(run);
        onProgress?.(`Scenarios done: ${runs.length}/${scenarios.length}`);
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
