export function policy(state) {
  const { viewport, scrollHistory } = state;
  const start = viewport[0];
  const previous = scrollHistory.findLast(id => id !== start);
  const direction = previous > start ? -1 : 1;
  const edge = direction > 0 ? viewport.at(-1) : start;
  const requests = [...viewport];
  for (let i = 1; i <= 6; i++) requests.push(edge + i * direction);
  return requests;
}
