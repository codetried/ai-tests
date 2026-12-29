import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { evaluate } from './sim/sandbox.mjs';

const { missions } = JSON.parse(readFileSync(new URL('./sim/flights.json', import.meta.url)));
export const format = n => n + '/30';
export const valid = n => n <= missions.length;

// Check syntax without executing the pilot in Node.
export function parse(source) {
  const check = spawnSync(process.execPath, ['--input-type=module', '--check'], {
    input: source, timeout: 5000, env: {},
  });
  if (check.error) throw check.error;
  if (check.status !== 0 || !/\bcreatePilot\b/.test(source)) throw Error('Expected pilot module');
}

export async function score(source, progress) {
  const flights = await evaluate(source, missions, {
    onFlight: (done, total) => progress?.(`Flights done: ${done}/${total}`),
  });
  return flights.filter(flight => flight.caught).length;
}
