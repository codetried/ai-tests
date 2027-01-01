export function decide(state) {
  return state.pending.map(r => r.id);
}
