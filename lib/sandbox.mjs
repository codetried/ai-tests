import { readFileSync } from 'node:fs';
import { buildSync } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { newQuickJSWASMModule, newVariant, RELEASE_SYNC } from 'quickjs-emscripten';

// Shared strict QuickJS variant with capped WASM linear memory (256 * 64 KiB = 16 MiB).
let cachedVariantPromise;
export function getSandboxedVariant() {
  if (!cachedVariantPromise) {
    cachedVariantPromise = newVariant(RELEASE_SYNC, {
      wasmModule: WebAssembly.compile(
        readFileSync(new URL(import.meta.resolve('@jitl/quickjs-wasmfile-release-sync/wasm')))
      ),
      wasmMemory: () => new WebAssembly.Memory({ initial: 256, maximum: 256 }),
    });
  }
  return cachedVariantPromise;
}

// Validate UTF-8 size, expected export name, and ES module syntax without executing code.
export function checkModuleExport(source, exportName) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(exportName)) {
    throw new Error(`Invalid exportName: ${exportName}`);
  }
  if (typeof source !== 'string' || !source.isWellFormed() || Buffer.byteLength(source) > 65536) {
    throw Error('Expected a UTF-8 module of at most 64 KiB');
  }
  const check = spawnSync(process.execPath, ['--input-type=module', '--check'], {
    input: source, timeout: 5000, env: {}, stdio: ['pipe', 'ignore', 'ignore'],
  });
  if (check.error) throw check.error;
  if (check.status !== 0) throw Error('Invalid JavaScript module syntax');
  // A parser tells regex literals, strings and comments apart. It prints declarations apart from the export list.
  let code, exported;
  try {
    const result = buildSync({
      stdin: { contents: source }, format: 'esm', target: 'esnext', tsconfigRaw: {}, write: false, metafile: true,
      logLevel: 'silent', legalComments: 'none', minifyWhitespace: true,
    });
    code = result.outputFiles[0].text;
    exported = Object.values(result.metafile.outputs)[0].exports.includes(exportName);
  } catch {
    throw Error('Invalid JavaScript module syntax');
  }
  if (!exported || !new RegExp(`(?:^|[;}])(?:async )?function ${exportName}\\(`, 'm').test(code)) {
    throw Error(`Expected export function ${exportName}(...)`);
  }
}

export class SandboxError extends Error {}

// Create a fresh QuickJS VM per scenario with stripped clocks/randomness, memory/stack caps,
// and an interrupt budget. The caller passes a bootstrap script returning (mod, jsonInput) => jsonString.
export async function withSandboxModule(source, filename, exportName, fn, { memBytes = 16 * 1024 * 1024, stackBytes = 512 * 1024, initBudget = 300, callBudget = 120 } = {}) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(exportName)) {
    throw new Error(`Invalid exportName: ${exportName}`);
  }
  const variant = await getSandboxedVariant();
  const engine = await newQuickJSWASMModule(variant);
  const vm = engine.newContext();
  const rt = vm.runtime;
  rt.setMemoryLimit(memBytes);
  rt.setMaxStackSize(stackBytes);
  let left = initBudget;
  rt.setInterruptHandler(() => --left < 0);

  function checked(result) {
    if (!result.error) return result.value;
    result.error.dispose();
    throw new SandboxError(left < 0 ? 'execution budget' : 'exception or memory limit');
  }

  const bootstrap = `
delete globalThis.Date;
delete globalThis.performance;
delete Math.random;
(() => {
  const parse = JSON.parse, stringify = JSON.stringify;
  return (mod, input) => {
    const args = parse(input);
    const out = (0, mod.${exportName})(...args);
    const json = stringify(out);
    if (typeof json !== 'string' || json.length > 131072) return null;
    return json;
  };
})()`;

  let invoke, mod;
  let dirty = false;
  try {
    left = initBudget;
    invoke = checked(vm.evalCode(bootstrap));
    left = initBudget;
    mod = checked(vm.evalCode(source, filename, { type: 'module' }));
    const call = (...args) => {
      left = callBudget;
      const input = vm.newString(JSON.stringify(args));
      let output;
      try {
        output = checked(vm.callFunction(invoke, vm.undefined, mod, input));
        if (vm.typeof(output) !== 'string') throw new SandboxError('invalid return value');
        return JSON.parse(vm.getString(output));
      } catch (err) {
        if (err instanceof WebAssembly.RuntimeError) {
          dirty = true;
          throw new SandboxError('VM resource limit');
        }
        throw err;
      } finally {
        output?.dispose();
        input.dispose();
      }
    };
    return await fn(call);
  } finally {
    if (!dirty) {
      try {
        mod?.dispose();
        invoke?.dispose();
        vm.dispose();
      } catch {
        // Ignore cleanup failure after resource exhaustion.
      }
    }
  }
}
