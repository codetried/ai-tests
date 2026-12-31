import { parentPort, workerData } from 'node:worker_threads';
import { readFileSync } from 'node:fs';
import { newQuickJSWASMModule, newVariant, RELEASE_SYNC } from 'quickjs-emscripten';
import { journeys, runJourney, ticks, visible } from './sim.mjs';

// Also cap linear memory. QuickJS's malloc counter alone can miss ArrayBuffer storage.
const variant = newVariant(RELEASE_SYNC, {
  wasmModule: await WebAssembly.compile(readFileSync(new URL(import.meta.resolve('@jitl/quickjs-wasmfile-release-sync/wasm')))),
  wasmMemory: () => new WebAssembly.Memory({ initial: 256, maximum: 256 }),
});

// Capture built-ins before loading the guest. Keep getters, proxies and coercions
// inside the interrupt budget. Only a short string of integer IDs can come back.
const bootstrap = `
delete globalThis.Date;
delete globalThis.performance;
delete Math.random;
(() => {
  const parse = JSON.parse, array = Array.isArray, integer = Number.isInteger;
  return (mod, input) => {
    const state = parse(input);
    const ids = (0, mod.policy)(state);
    if (!array(ids)) return null;
    let result = '';
    for (let i = 0; i < 40 && i < ids.length; i++) {
      const id = ids[i];
      if (integer(id) && id >= 0 && id < 40) result += ',' + id;
    }
    return result;
  };
})()`;

class PolicyError extends Error {}

async function evaluate(journey) {
  const engine = await newQuickJSWASMModule(variant);
  const vm = engine.newContext();
  const rt = vm.runtime;
  rt.setMemoryLimit(16 * 1024 * 1024);
  rt.setMaxStackSize(512 * 1024);
  let left;
  rt.setInterruptHandler(() => --left < 0);

  function checked(result) {
    if (!result.error) return result.value;
    result.error.dispose();
    throw new PolicyError(left < 0 ? 'execution budget' : 'exception or memory limit');
  }

  let invoke, mod;
  try {
    left = 200;
    invoke = checked(vm.evalCode(bootstrap));
    left = 200;
    mod = checked(vm.evalCode(workerData, 'policy.js', { type: 'module' }));
    return runJourney(journey, state => {
      left = 50;
      const input = vm.newString(JSON.stringify(state));
      let output;
      try {
        output = checked(vm.callFunction(invoke, vm.undefined, mod, input));
        if (vm.typeof(output) !== 'string') throw new PolicyError('expected an array');
        return vm.getString(output).split(',').slice(1).map(Number);
      } finally {
        output?.dispose();
        input.dispose();
      }
    });
  } catch (error) {
    if (!(error instanceof PolicyError)) throw error;
    return { category: journey.category, number: journey.number, failure: error.message,
      score: 0, blank: ticks * visible, percentLoaded: 0, downloads: 0, maxWaitMs: 0, fullyBlankMs: 0, frames: [] };
  } finally {
    mod?.dispose();
    invoke?.dispose();
    vm.dispose();
  }
}

for (const journey of journeys) parentPort.postMessage(await evaluate(journey));
