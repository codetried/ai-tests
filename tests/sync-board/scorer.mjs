import { Worker } from 'node:worker_threads';
import { checkModuleExport } from '../../lib/sandbox.mjs';
import { maxScore, schedules } from './sim.mjs';

export const valid = n => Number.isInteger(n) && n >= 0 && n <= maxScore;
export const format = n => `${n}/${maxScore}`;

export function parse(source) {
  checkModuleExport(source, 'merge');
}

export async function simulate(source, onProgress) {
  parse(source);
  const worker = new Worker(new URL('./worker.mjs', import.meta.url), { workerData: source, execArgv: [] });
  const results = [];
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Sync Board worker timed out')), 60000);
      worker.once('exit', () => {
        clearTimeout(timer);
        if (results.length !== schedules.length) reject(Error('Sync Board worker stopped early'));
        else resolve();
      });
      worker.once('error', reject);
      worker.on('message', r => {
        results.push(r);
        onProgress?.(`Schedules done: ${results.length}/${schedules.length}`);
      });
    });
    const passed = results.filter(r => r.passed).length;
    return { score: passed, total: schedules.length, schedules: results };
  } finally {
    await worker.terminate();
  }
}

export async function score(source, onProgress) {
  return (await simulate(source, onProgress)).score;
}
