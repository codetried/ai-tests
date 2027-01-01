import { parentPort, workerData } from 'node:worker_threads';
import { SandboxError, withSandboxModule } from '../../lib/sandbox.mjs';
import { runScenario, scenarios } from './sim.mjs';

for (const scenario of scenarios) {
  try {
    const run = await withSandboxModule(workerData, 'policy.js', 'decide', call =>
      runScenario(scenario, state => {
        const res = call(state);
        return Array.isArray(res) ? res : [];
      })
    );
    parentPort.postMessage(run);
  } catch (error) {
    if (!(error instanceof SandboxError)) throw error;
    parentPort.postMessage({
      category: scenario.category, number: scenario.number,
      failure: error.message, score: 0, succeeded: 0,
      expired: scenario.requests.length, violations: 0, retries: 0, frames: [],
    });
  }
}
