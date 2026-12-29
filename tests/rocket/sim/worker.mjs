import {parentPort} from 'node:worker_threads';
import {getQuickJS} from 'quickjs-emscripten';
import {config as c} from './config.mjs';
import {fly, publicConstants, Crash} from './physics.mjs';

const engine = await getQuickJS();

// Runs inside the VM before the entry. Only strings cross the boundary.
const bootstrap = `
delete globalThis.Date;
delete globalThis.performance;
delete Math.random;
(() => {
  const parse = JSON.parse, stringify = JSON.stringify, finite = Number.isFinite;
  let step;
  return {
    create(mod, mission) {
      if (typeof mod.createPilot !== 'function') return 'no createPilot export';
      step = (0, mod.createPilot)(parse(mission));
      return typeof step === 'function' ? '' : 'createPilot did not return a function';
    },
    step(obs) {
      const r = step(parse(obs));
      if (r === null || typeof r !== 'object') return 'invalid command';
      const {throttle, gimbal, ignite} = r;
      if (!finite(throttle) || !finite(gimbal)) return 'non-finite command';
      if (ignite !== undefined && typeof ignite !== 'boolean') return 'invalid command';
      return stringify([throttle, gimbal, ignite === true]);
    }
  };
})()`;

const clean = text => String(text).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ');

let dirty = false;

function flyInVm(source, mission, record) {
  const vm = engine.newContext();
  const rt = vm.runtime;
  rt.setMemoryLimit(c.memoryBytes);
  rt.setMaxStackSize(c.stackBytes);
  let left = 0;
  rt.setInterruptHandler(() => --left < 0);
  const handles = [];
  const keep = h => (handles.push(h), h);

  // Runs one guest call under its budget and turns any failure into a crash reason.
  function guarded(budget, call) {
    left = budget;
    const result = call();
    if (result.error) {
      let message = 'exception';
      if (left < 0) message = 'over the execution budget';
      else {
        // Read the message under a fresh small budget: a guest getter may loop.
        left = 20;
        try {
          const prop = vm.getProp(result.error, 'message');
          try {
            if (vm.typeof(prop) === 'string') message = 'exception: ' + vm.getString(prop).slice(0, 120);
          } finally { prop.dispose(); }
        } catch {}
      }
      result.error.dispose();
      throw new Crash(message);
    }
    return result.value;
  }

  try {
    const host = keep(guarded(1000, () => vm.evalCode(bootstrap)));
    let pilot;
    try {
      const mod = keep(guarded(c.budget.load, () => vm.evalCode(source, 'entry.mjs', {type: 'module'})));
      const create = keep(vm.getProp(host, 'create'));
      const arg = keep(vm.newString(JSON.stringify(publicConstants())));
      const made = keep(guarded(c.budget.create, () => vm.callFunction(create, vm.undefined, mod, arg)));
      const reason = vm.getString(made);
      if (reason) throw new Crash(reason);
      const step = keep(vm.getProp(host, 'step'));
      pilot = obs => {
        let input;
        try { input = vm.newString(JSON.stringify(obs)); } catch { dirty = true; throw new Crash('out of memory'); }
        let out;
        try {
          out = guarded(c.budget.step, () => vm.callFunction(step, vm.undefined, input));
        } finally {
          input.dispose();
        }
        const text = vm.typeof(out) === 'string' ? vm.getString(out) : '';
        out.dispose();
        if (!text.startsWith('[')) throw new Crash(text.slice(0, 120) || 'invalid command');
        let parsed;
        try { parsed = JSON.parse(text); } catch { throw new Crash('invalid command'); }
        const [throttle, gimbal, ignite] = parsed;
        if (!Number.isFinite(throttle) || !Number.isFinite(gimbal)) throw new Crash('invalid command');
        return {throttle, gimbal, ignite: ignite === true};
      };
    } catch (e) {
      if (!(e instanceof Crash)) throw e;
      const failure = e;
      pilot = () => { throw failure; };
    }
    return fly(mission, pilot, {record});
  } finally {
    // A guest that ran out of memory can leave QuickJS unable to free; the worker is replaced then.
    try {
      for (const h of handles.reverse()) h.dispose();
      vm.dispose();
    } catch {
      dirty = true;
    }
  }
}

parentPort.on('message', ({source, mission, record}) => {
  try {
    const result = flyInVm(source, mission, record);
    result.reason = clean(result.reason);
    parentPort.postMessage({result, dirty});
  } catch (e) {
    parentPort.postMessage({failure: clean(e?.message || e)});
  }
});
parentPort.postMessage('ready');
