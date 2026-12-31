import { Worker } from 'node:worker_threads';
import { buildSync } from 'esbuild';
import { schedules } from './sim.mjs';

export const valid = n => Number.isInteger(n) && n >= 0 && n <= schedules.length;
export const format = n => n + '/30';

// No bundling or file resolution. Lower async functions so their promises
// also go through the rejection tracker installed inside QuickJS.
export function parse(source) {
  if (typeof source !== 'string' || !source.isWellFormed() || Buffer.byteLength(source) > 65536)
    throw Error('Expected a UTF-8 module of at most 64 KiB');
  const options = {
    stdin: { contents: source }, format: 'esm', target: 'es2016', tsconfigRaw: {},
    write: false, metafile: true, logLevel: 'silent', legalComments: 'none',
  };
  let code, output, computedImport = false;
  try {
    const result = buildSync(options);
    [output] = Object.values(result.metafile.outputs);
    code = result.outputFiles[0].text;
    // Computed import expressions aren't listed in the metafile. Ask the
    // parser to lower them, so literals like "import(x)" remain harmless.
    if (code.includes('import(') && !output.imports.length) {
      const lowered = buildSync({ ...options, supported: { 'dynamic-import': false } });
      computedImport = lowered.outputFiles[0].text !== code;
    }
  } catch {
    throw Error('Expected a JavaScript module');
  }
  if (computedImport || output.imports.length || !output.exports.includes('createAutosave'))
    throw Error('Expected a createAutosave export and no imports');
  return code;
}

// Count QuickJS interrupts for grading. A stuck engine is an infrastructure
// error, never a score that depends on the speed of the machine.
export async function simulate(source, onProgress) {
  const code = parse(source);
  const results = [];
  let worker;
  try {
    for (const schedule of schedules) {
      worker ??= new Worker(new URL('./worker.mjs', import.meta.url), { execArgv: [] });
      const { result, dirty } = await run(worker, code, schedule);
      results.push(result);
      onProgress?.(`Schedules done: ${results.length}/${schedules.length}`);
      if (dirty) {
        await worker.terminate();
        worker = undefined;
      }
    }
    return results;
  } finally {
    await worker?.terminate();
  }
}

function run(worker, code, schedule) {
  return new Promise((resolve, reject) => {
    const done = (settle, value) => {
      clearTimeout(timer);
      for (const [event, listener] of Object.entries(listeners)) worker.off(event, listener);
      settle(value);
    };
    const listeners = {
      message: value => done(resolve, value),
      error: error => done(reject, error),
      exit: () => done(reject, Error('Autosave worker exited')),
    };
    const timer = setTimeout(() => done(reject, Error('Autosave watchdog expired')), 10000);
    for (const [event, listener] of Object.entries(listeners)) worker.on(event, listener);
    worker.postMessage({ code, schedule });
  });
}

export async function score(source, onProgress) {
  return (await simulate(source, onProgress)).filter(r => r.passed).length;
}
