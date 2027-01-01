export function decide(state) {
  const { tick, maxConcurrent, inFlight, tokens, breaker, probeActive, retryAfterUntil, pending } = state;
  if (breaker === 'open' || tick < retryAfterUntil) return [];
  const slots = Math.min(maxConcurrent - inFlight, tokens);
  if (slots <= 0) return [];
  const ready = pending
    .filter(r => r.readyAt <= tick)
    .sort((a, b) => (a.deadline - b.deadline) || (b.priority - a.priority) || (a.id - b.id));
  if (breaker === 'half-open') {
    return probeActive ? [] : ready.slice(0, 1).map(r => r.id);
  }
  const limit = Math.min(slots, 2);
  return ready.slice(0, limit).map(r => r.id);
}
