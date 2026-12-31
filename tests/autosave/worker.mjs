import { parentPort } from 'node:worker_threads';
import { DefaultIntrinsics, getQuickJS } from 'quickjs-emscripten';
import { runSchedule, SubmissionError } from './sim.mjs';

const engine = await getQuickJS();

// Evaluated inside QuickJS before the submission. Only the worker holds
// the dispatch and inspect functions. No host callbacks enter the VM.
function bootstrap() {
  'use strict';
  delete globalThis.eval;
  delete globalThis.WeakRef;
  delete globalThis.FinalizationRegistry;
  delete Math.random;
  // QuickJS needs the Eval intrinsic to load modules. Close the guest's
  // dynamic compilation paths, including constructors reached via prototypes.
  const disabled = () => { throw new TypeError('Dynamic code is disabled'); };
  for (const fn of [function* () {}, async function () {}, async function* () {}])
    Object.defineProperty(Object.getPrototypeOf(fn), 'constructor', { value: disabled });
  globalThis.Function = new Proxy(Function, { apply: disabled, construct: disabled });
  Function.prototype.constructor = Function;

  const { parse, stringify } = JSON;
  const integer = Number.isSafeInteger;
  const { create, freeze, defineProperty, getPrototypeOf, setPrototypeOf } = Object;
  const { construct } = Reflect;
  const ApiError = Error;
  const NativePromise = Promise;
  const then = Function.call.bind(NativePromise.prototype.then);
  const handled = new WeakSet();
  const mark = handled.add.bind(handled), seen = handled.has.bind(handled);
  const rejected = new Set();
  const add = rejected.add.bind(rejected), remove = rejected.delete.bind(rejected);

  // Keep the native constructor out of the public prototype chain. Attach
  // one private observer before exposing a new promise. Its own child uses
  // native species and never assimilates the fulfillment value a second time.
  let unhandled = 0;
  const observed = new WeakSet();
  const track = observed.add.bind(observed), tracked = observed.has.bind(observed);
  function observe(promise) {
    track(promise);
    defineProperty(promise, 'constructor', { __proto__: null, value: NativePromise, configurable: true });
    try {
      then(promise, () => {}, () => {
        if (!seen(promise)) {
          add(promise);
          unhandled++;
        }
      });
    } finally { delete promise.constructor; }
    return promise;
  }
  function TrackedPromise(executor) {
    if (!new.target) throw new TypeError('Promise requires new');
    return observe(construct(NativePromise, [executor], new.target));
  }
  Object.defineProperties(TrackedPromise, Object.getOwnPropertyDescriptors(NativePromise));
  TrackedPromise.prototype.constructor = TrackedPromise;
  TrackedPromise.prototype.then = function (success, failure) {
    const child = then(this, success, failure);
    mark(this);
    if (remove(this)) unhandled--;
    // A null species makes the engine allocate a native child directly.
    if (!tracked(child) && getPrototypeOf(child) === NativePromise.prototype) observe(child);
    return child;
  };
  globalThis.Promise = TrackedPromise;

  const pending = create(null), stored = { A: '', B: '' };
  let editor, active = 'A', time = 0, count = 0, effects = '', invalid = false, reading = false;
  function check(valid) {
    if (!valid) {
      invalid = true;
      throw new ApiError('Invalid API use');
    }
  }
  function emit(op, key, text = '') {
    check(!reading && ++count <= 128);
    // Encode primitives only. A guest-defined Array.prototype.toJSON
    // must not be able to replace the list of storage operations.
    effects += (effects ? ',' : '') + '["' + op + '",' + count + ',' + stringify(key) + ',' + stringify(text) + ']';
    return count;
  }
  const api = freeze({
    now: () => time,
    getStored(note = active) {
      check(note === 'A' || note === 'B');
      return stored[note];
    },
    write(note, text) {
      check((note === 'A' || note === 'B') && typeof text === 'string' && text.length <= 256);
      const id = emit('write', note, text);
      return new TrackedPromise((resolve, reject) => { pending[id] = { resolve, reject }; });
    },
    setTimeout(callback, delay) {
      check(typeof callback === 'function' && integer(delay) && delay >= 0 && delay <= 5000);
      const id = emit('timer', delay);
      pending[id] = callback;
      return id;
    },
    clearTimeout(id) {
      if (integer(id) && typeof pending[id] === 'function') {
        delete pending[id];
        emit('cancel', id);
      }
    },
  });
  return {
    dispatch(mod, input) {
      const event = setPrototypeOf(parse(input), null);
      time = event.at ?? 0;
      const { id, note, text } = event;
      const task = pending[id];
      delete pending[id];
      switch (event.type) {
        case 'start':
          editor = (0, mod.createAutosave)(api);
          check(typeof editor.edit === 'function' && typeof editor.switchNote === 'function' &&
            typeof editor.getStatus === 'function');
          break;
        case 'edit': editor.edit(text); break;
        case 'switch': active = note; editor.switchNote(note); break;
        case 'commit': stored[note] = text; task.resolve(); break;
        case 'reject': task.reject(new ApiError('temporary')); break;
        case 'timer': task(); break;
      }
    },
    inspect() {
      reading = true;
      const status = editor.getStatus();
      reading = false;
      if (invalid) return 'invalid API use';
      if (unhandled) return 'unhandled rejection';
      if (status !== 'saved' && status !== 'saving' && status !== 'error') return 'invalid status';
      const output = '{"status":"' + status + '","effects":[' + effects + ']}';
      effects = '';
      return output;
    },
  };
}

parentPort.on('message', ({ code, schedule }) => {
  // The module-level newContext creates and owns a new runtime as well.
  const vm = engine.newContext({ intrinsics: { ...DefaultIntrinsics, Date: false } });
  const rt = vm.runtime;
  rt.setMemoryLimit(16 * 1024 * 1024);
  rt.setMaxStackSize(512 * 1024);
  let checks = 500, dirty = false;
  rt.setInterruptHandler(() => --checks < 0);
  const handles = [];
  const keep = handle => (handles.push(handle), handle);
  function unwrap(result) {
    if (result.error) {
      result.error.dispose();
      throw new SubmissionError(checks < 0 ? 'execution budget' : 'exception or memory limit');
    }
    return result.value;
  }

  let result;
  try {
    const bridge = keep(unwrap(vm.evalCode('(' + bootstrap + ')()')));
    const dispatch = keep(vm.getProp(bridge, 'dispatch'));
    const inspect = keep(vm.getProp(bridge, 'inspect'));
    let mod;
    function turn(event) {
      mod ??= keep(unwrap(vm.evalCode(code, 'autosave.js', { type: 'module' })));
      const input = vm.newString(JSON.stringify(event));
      try {
        unwrap(vm.callFunction(dispatch, vm.undefined, mod, input)).dispose();
      } finally { input.dispose(); }
      unwrap(rt.executePendingJobs(1024));
      if (rt.hasPendingJob() || checks < 0) throw new SubmissionError('execution budget');
      const output = unwrap(vm.callFunction(inspect, vm.undefined));
      let text;
      try { text = vm.getString(output); } finally { output.dispose(); }
      if (checks < 0 || rt.hasPendingJob()) throw new SubmissionError('execution budget');
      if (!text.startsWith('{')) throw new SubmissionError(text || 'invalid response');
      return JSON.parse(text);
    }
    result = runSchedule(schedule, event => {
      try { return turn(event); }
      catch (error) {
        // A guest can exhaust even the space needed to return an exception.
        // Never re-enter a trapped WASM instance, including for disposal.
        if (!(error instanceof WebAssembly.RuntimeError)) throw error;
        dirty = true;
        throw new SubmissionError('VM resource limit');
      }
    });
  } finally {
    if (!dirty) try {
      for (const handle of handles.reverse()) handle.dispose();
      vm.dispose();
    } catch {
      // Resource exhaustion can prevent cleanup. Discard this WASM instance.
      dirty = true;
    }
  }
  parentPort.postMessage({ result, dirty });
});
