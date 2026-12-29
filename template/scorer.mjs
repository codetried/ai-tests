export function parse(source) {
  const weights = JSON.parse(source);
  if (!Array.isArray(weights) || weights.length > 4 || new Set(weights).size !== weights.length ||
      !weights.every(n => [2, 4, 7, 9].includes(n))) throw Error('Expected distinct available weights');
  return weights;
}

export function score(source) {
  const total = parse(source).reduce((a, b) => a + b, 0);
  return total <= 14 ? total : 0;
}

export const valid = n => Number.isInteger(n) && n >= 0 && n <= 14;
export const format = n => n + ' kg';
