import { parentPort, workerData } from 'node:worker_threads';
import { SandboxError, withSandboxModule } from '../../lib/sandbox.mjs';
import { maxRepeatValue, runTrace, traces } from './sim.mjs';

for (const trace of traces) {
  try {
    const run = await withSandboxModule(workerData, 'policy.js', 'choose', call =>
      runTrace(trace, state => call(state))
    );
    parentPort.postMessage(run);
  } catch (error) {
    if (!(error instanceof SandboxError)) throw error;
    parentPort.postMessage({
      category: trace.category, number: trace.number,
      failure: error.message, hits: 0, misses: trace.seq.length,
      weightedHits: 0, maxValue: maxRepeatValue(trace), evictions: 0, invalidActions: 1, score: 0, frames: [],
    });
  }
}
