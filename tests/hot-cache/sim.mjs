// Deterministic byte-bounded cache eviction simulator (18 traces).
export const maxScore = 10000;
export const capacityBytes = 32;

function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeItem(key, bytes, value) {
  return { key, bytes, value };
}

function hashTag(tag, salt) {
  let h = (2166136261 ^ salt) >>> 0;
  for (let i = 0; i < tag.length; i++) {
    h ^= tag.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(36).padStart(6, '0').slice(0, 6);
}

function buildTraces() {
  const traces = [];

  // 6 zipf-scan: hot small objects punctuated by large one-time sequential scans (opaque keys).
  for (let i = 0; i < 6; i++) {
    const rand = lcg(100 + i * 37);
    const items = new Map();
    const keyFor = tag => `k${i}_${hashTag(tag, i * 31 + 7)}`;
    for (let k = 0; k < 10; k++) {
      const size = k < 5 ? 2 : k < 8 ? 4 : 6;
      const key = keyFor(`h${k}`);
      items.set(`h${k}`, makeItem(key, size, k < 4 ? 12 : 6));
    }
    const seq = [];
    for (let t = 0; t < 80; t++) {
      if (t >= 18 && t < 36) {
        const key = keyFor(`s${t}`);
        items.set(`s${t}`, makeItem(key, 6 + (t % 3) * 2, 2));
        seq.push(items.get(`s${t}`));
      } else if (t >= 54 && t < 66) {
        const key = keyFor(`c${t}`);
        items.set(`c${t}`, makeItem(key, 8, 1));
        seq.push(items.get(`c${t}`));
      } else {
        const r = rand();
        const k = r < 0.35 ? 0 : r < 0.6 ? 1 : r < 0.78 ? 2 : r < 0.9 ? 3 : 4 + Math.floor(rand() * 6);
        seq.push(items.get(`h${k}`));
      }
    }
    traces.push({ category: 'zipf-scan', number: i + 1, capacityBytes, seq });
  }

  // 6 burst-shift: working set exceeds capacity and shifts before returning.
  for (let i = 0; i < 6; i++) {
    const rand = lcg(200 + i * 53);
    const keyFor = tag => `k${i}_${hashTag(tag, i * 59 + 13)}`;
    const setA = Array.from({ length: 10 }, (_, k) => makeItem(keyFor(`a${k}`), 4, k < 4 ? 10 : 5));
    const setB = Array.from({ length: 10 }, (_, k) => makeItem(keyFor(`b${k}`), 4, k < 4 ? 10 : 5));
    const seq = [];
    for (let t = 0; t < 80; t++) {
      const active = t < 28 + i * 2 ? setA : t < 58 ? setB : setA;
      const r = rand();
      const idx = r < 0.25 ? 0 : r < 0.45 ? 1 : r < 0.65 ? 2 : r < 0.8 ? 3 : 4 + Math.floor(rand() * 6);
      seq.push(active[idx]);
    }
    traces.push({ category: 'burst-shift', number: i + 1, capacityBytes, seq });
  }

  // 6 mixed-sizes: small high-value metadata competes with giant low-hit blobs (opaque keys).
  for (let i = 0; i < 6; i++) {
    const rand = lcg(300 + i * 71);
    const keyFor = tag => `k${i}_${hashTag(tag, i * 97 + 19)}`;
    const small = Array.from({ length: 8 }, (_, k) => makeItem(keyFor(`sm${k}`), 2, 8 + (k % 3) * 2));
    const big = Array.from({ length: 4 }, (_, k) => makeItem(keyFor(`bg${k}`), 14, 4));
    const huge = makeItem(keyFor('ov'), 36, 100); // oversized (> capacityBytes), never admissible
    const seq = [];
    for (let t = 0; t < 80; t++) {
      if (t === 15 || t === 45) {
        seq.push(huge);
      } else if (t % 7 === 0) {
        seq.push(big[Math.floor(rand() * big.length)]);
      } else {
        seq.push(small[Math.floor(rand() * small.length)]);
      }
    }
    traces.push({ category: 'mixed-sizes', number: i + 1, capacityBytes, seq });
  }

  return traces;
}

export const traces = buildTraces();

export function maxRepeatValue(trace) {
  const seen = new Set();
  let total = 0;
  for (const item of trace.seq) {
    if (item.bytes > trace.capacityBytes) continue;
    if (seen.has(item.key)) total += item.value;
    else seen.add(item.key);
  }
  return total;
}

export function runTrace(trace, choose) {
  const cache = new Map(); // key -> { key, bytes, value, hits, insertedAt, lastHitAt }
  let usedBytes = 0;
  let hits = 0;
  let misses = 0;
  let weightedHits = 0;
  let invalidActions = 0;
  let evictions = 0;
  const maxValue = maxRepeatValue(trace);
  const frames = [];

  for (let tick = 0; tick < trace.seq.length; tick++) {
    const item = trace.seq[tick];
    let outcome = 'miss';

    if (cache.has(item.key)) {
      const entry = cache.get(item.key);
      entry.hits++;
      entry.lastHitAt = tick;
      hits++;
      weightedHits += item.value;
      outcome = 'hit';
    } else if (item.bytes > trace.capacityBytes) {
      misses++;
      outcome = 'oversized';
    } else {
      misses++;
      if (usedBytes + item.bytes <= trace.capacityBytes) {
        cache.set(item.key, {
          key: item.key, bytes: item.bytes, value: item.value,
          hits: 0, insertedAt: tick, lastHitAt: tick,
        });
        usedBytes += item.bytes;
        outcome = 'admit';
      } else {
        const decision = choose({
          tick,
          capacityBytes: trace.capacityBytes,
          usedBytes,
          incoming: { key: item.key, bytes: item.bytes, value: item.value },
          entries: [...cache.values()].map(e => ({ ...e })),
        });
        const admit = Boolean(decision && typeof decision === 'object' && decision.admit === true);
        const evict = Array.isArray(decision?.evict) ? decision.evict : [];
        if (admit) {
          const toDrop = [];
          const seenKeys = new Set();
          let valid = true;
          let freed = 0;
          for (const k of evict) {
            if (typeof k !== 'string' || seenKeys.has(k) || !cache.has(k)) {
              valid = false;
              break;
            }
            seenKeys.add(k);
            toDrop.push(k);
            freed += cache.get(k).bytes;
          }
          if (!valid || usedBytes - freed + item.bytes > trace.capacityBytes) {
            invalidActions++;
            outcome = 'invalid-reject';
          } else {
            for (const k of toDrop) {
              usedBytes -= cache.get(k).bytes;
              cache.delete(k);
              evictions++;
            }
            cache.set(item.key, {
              key: item.key, bytes: item.bytes, value: item.value,
              hits: 0, insertedAt: tick, lastHitAt: tick,
            });
            usedBytes += item.bytes;
            outcome = 'evict-admit';
          }
        } else {
          outcome = 'bypass';
        }
      }
    }

    frames.push({
      tick, incoming: item, outcome, usedBytes, weightedHits,
      maxValue, entries: [...cache.values()].map(e => ({ key: e.key, bytes: e.bytes, value: e.value, hits: e.hits })),
    });
  }

  return {
    category: trace.category, number: trace.number,
    hits, misses, weightedHits, maxValue, evictions, invalidActions,
    score: maxValue > 0 ? Math.min(10000, Math.floor((10000 * weightedHits) / maxValue)) : 0,
    frames,
  };
}

export function summarize(runs) {
  const totalWeighted = runs.reduce((s, r) => s + r.weightedHits, 0);
  const totalMax = runs.reduce((s, r) => s + r.maxValue, 0);
  return {
    score: totalMax > 0 ? Math.min(maxScore, Math.floor((maxScore * totalWeighted) / totalMax)) : 0,
    weightedHits: totalWeighted,
    maxValue: totalMax,
    hits: runs.reduce((s, r) => s + r.hits, 0),
    misses: runs.reduce((s, r) => s + r.misses, 0),
    evictions: runs.reduce((s, r) => s + r.evictions, 0),
    invalidActions: runs.reduce((s, r) => s + r.invalidActions, 0),
    traces: runs,
  };
}
