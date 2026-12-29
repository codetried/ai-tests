import {Worker} from 'node:worker_threads';
import {readFileSync, statSync} from 'node:fs';
import {availableParallelism} from 'node:os';
import {config as c} from './config.mjs';

export function readEntry(file) {
  const info = statSync(file);
  if (!info.isFile()) throw Error('Expected a submission file: ' + file);
  if (info.size > c.sourceBytes) return null;
  try { return new TextDecoder('utf-8', {fatal: true}).decode(readFileSync(file)); }
  catch { return null; }
}

// Flies every mission in its own fresh VM, several missions at a time. The budget inside the VM counts
// instructions, so the load of the computer does not change a result. The wall-clock limits only abort the
// whole evaluation as an infrastructure failure; they never score a crash.
export async function evaluate(source, missions, {record = false, watchdogMs = 180000, totalMs = 1200000,
  workers = Math.max(1, Math.min(4, availableParallelism())), onFlight} = {}) {
  if (typeof source !== 'string' || Buffer.byteLength(source) > c.sourceBytes)
    return missions.map(() => ({caught: false, reason: 'not a UTF-8 module of at most 64 KiB', time: 0, fuel: 0, samples: []}));
  const results = Array(missions.length);
  const deadline = Date.now() + totalMs;
  let next = 0, completed = 0, stopped = false;
  const lane = async () => {
    let worker;
    try {
      while (!stopped && next < missions.length) {
        const i = next++;
        const wait = () => receive(worker, Math.min(watchdogMs, Math.max(0, deadline - Date.now())));
        if (!worker) {
          worker = new Worker(new URL('./worker.mjs', import.meta.url), {execArgv: []});
          await wait();
        }
        worker.postMessage({source, mission: missions[i], record});
        const {result, failure, dirty} = await wait();
        if (failure !== undefined) throw Error('Infrastructure failure: ' + failure);
        results[i] = result;
        onFlight?.(++completed, missions.length);
        if (dirty || /memory|stack/i.test(result.reason)) {
          await worker.terminate();
          worker = null;
        }
      }
    } catch (error) {
      stopped = true;
      throw error;
    } finally { await worker?.terminate(); }
  };
  const lanes = await Promise.allSettled(Array.from({length: Math.min(workers, missions.length)}, lane));
  const failed = lanes.find(l => l.status === 'rejected');
  if (failed) throw failed.reason;
  return results;
}

function receive(worker, ms) {
  return new Promise((resolve, reject) => {
    const events = {
      message: message => done(resolve, message),
      error: error => done(reject, Error('Infrastructure failure: ' + error.message)),
      exit: code => done(reject, Error('Infrastructure failure: worker exit ' + code)),
    };
    const timer = setTimeout(() => done(reject, Error('Infrastructure failure: watchdog')), ms);
    const done = (settle, value) => {
      clearTimeout(timer);
      for (const [name, listener] of Object.entries(events)) worker.off(name, listener);
      settle(value);
    };
    for (const [name, listener] of Object.entries(events)) worker.on(name, listener);
  });
}
