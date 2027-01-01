import { parentPort, workerData } from 'node:worker_threads';
import { SandboxError, withSandboxModule } from '../../lib/sandbox.mjs';
import { normalizeOutput, referenceMerge, schedules } from './sim.mjs';

for (const [idx, schedule] of schedules.entries()) {
  const expected = referenceMerge(schedule.base, schedule.ops);
  try {
    const gotRaw = await withSandboxModule(workerData, 'merge.js', 'merge', call =>
      call(schedule.base, schedule.ops)
    );
    const got = normalizeOutput(gotRaw);
    const passed = got !== null && JSON.stringify(got) === JSON.stringify(expected);
    parentPort.postMessage({
      number: idx + 1, category: schedule.category, passed, expected, got,
    });
  } catch (error) {
    if (!(error instanceof SandboxError)) throw error;
    parentPort.postMessage({
      number: idx + 1, category: schedule.category, passed: false,
      failure: error.message, expected, got: null,
    });
  }
}
