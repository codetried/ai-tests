import { score as cross } from './physics.mjs';
import { validate } from './validate.mjs';

export const format = n => n + ' t';
export const valid = n => n % 5 === 0;
export function parse(source) {
  validate(JSON.parse(source));
}
export function score(source, progress) {
  return cross(JSON.parse(source), (count, load) => progress?.(`Loads tried: ${count} (last ${load} t)`)).heaviestTonnes;
}
