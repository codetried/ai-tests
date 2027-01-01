export function choose(state) {
  const { tick, capacityBytes, usedBytes, incoming, entries } = state;
  const need = usedBytes + incoming.bytes - capacityBytes;
  const score = e => {
    const age = Math.max(1, tick - e.lastHitAt);
    const freq = e.hits;
    return (e.value * (1 + freq * 2)) / (e.bytes * Math.sqrt(age));
  };
  const incomingEst = (incoming.value * 2.0) / incoming.bytes;
  const ranked = [...entries].sort((a, b) => score(a) - score(b));
  const evict = [];
  let freed = 0;
  let sacrificed = 0;
  for (const e of ranked) {
    if (freed >= need) break;
    evict.push(e.key);
    freed += e.bytes;
    sacrificed += score(e);
  }
  if (freed < need) return { admit: false, evict: [] };
  if (incomingEst < sacrificed * 0.45) return { admit: false, evict: [] };
  return { admit: true, evict };
}
