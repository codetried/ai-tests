export function choose(state) {
  const { capacityBytes, usedBytes, incoming, entries } = state;
  const need = usedBytes + incoming.bytes - capacityBytes;
  const sorted = [...entries].sort((a, b) => a.insertedAt - b.insertedAt);
  const evict = [];
  let freed = 0;
  for (const e of sorted) {
    if (freed >= need) break;
    evict.push(e.key);
    freed += e.bytes;
  }
  return { admit: freed >= need, evict };
}
