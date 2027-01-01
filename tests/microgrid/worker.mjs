import { parentPort, workerData } from 'node:worker_threads';
import { SandboxError, withSandboxModule } from '../../lib/sandbox.mjs';
import { runScenario, scenarios } from './sim.mjs';

for (const scenario of scenarios) {
  try {
    const run = await withSandboxModule(workerData, 'control.js', 'control', call =>
      runScenario(scenario, state => call(state))
    );
    parentPort.postMessage(run);
  } catch (error) {
    if (!(error instanceof SandboxError)) throw error;
    parentPort.postMessage({
      category: scenario.category, number: scenario.number,
      failure: error.message, score: 0, totalCost: 0,
      unmetEv: scenario.evNeededKwh, blackout: true, maxGridSeen: 0, frames: [],
    });
  }
}
