// The same clock, cache and network drive both the judge and the local replay.
export const ticks = 40, tickMs = 100, visible = 6, budget = 24;
export const limits = Object.freeze({ totalItems: 40, cacheCapacity: 12, maxConcurrent: 2 });

// First visible ID at evenly spaced waypoints. Repeats are deliberate pauses.
const paths = {
  Forward: [
    [0,1,2,3,4,5,6,7,8,9],
    [0,2,4,6,8,10,12,14,16,18],
    [0,1,2,4,6,9,12,15,17,18,19,20],
    [0,2,5,7,9,9,9,11,13,16,19,21],
    [0,3,6,9,12,15,18,21,24,27],
    [0,2,4,6,4,6,8,10,12,14,16,18,20],
    [0,1,2,3,4,6,8,10,12,14,16,18,20,22,24,26],
    [0,3,6,9,12,15,18,21,24,27,30,33,34],
    [0,0,1,2,2,3,4,6,8,10,12,12,13,14,15],
    [0,2,4,8,12,16,20,20,19,21,23,25],
  ],
  Reversal: [
    [0,2,4,6,8,10,12,14,12,10,8,6,4,2],
    [0,1,3,5,7,9,11,11,9,7,5,3,1],
    [0,2,4,6,8,10,12,10,8,6,4,2,0],
    [0,3,6,9,12,15,12,9,6,3],
    [0,2,4,6,8,6,4,6,8,10,8,6],
    [0,2,4,6,8,10,12,14,16,14,12,10,8,6,4,2],
    [0,4,8,12,16,12,8,4,0,0],
    [0,1,2,3,4,5,6,7,8,9,10,9,8,7,6,5,4,3,2,1],
    [0,3,6,9,12,15,15,13,11,9,7,5,3,1],
    [0,2,4,6,4,2,0,3,6,9,12,9,6,3,0],
  ],
  Jump: [
    [0,2,4,6,22,24,26,28,30,32],
    [0,1,2,3,30,31,32,33,34,32,30],
    [0,2,4,24,26,28,6,8,10,12],
    [0,34,32,30,28,26,24,22,20,18],
    [0,3,6,9,12,26,26,26,12,9,6],
    [0,2,4,18,20,22,33,31,29,27,25,23],
    [0,12,24,12,0,12,24,34],
    [0,2,4,6,8,10,12,14,16,0,2,4,6,8],
    [0,29,29,30,31,32,33,34,17,17,16,15,14],
    [0,1,3,5,7,9,28,26,24,22,20,2,4,6,8],
  ],
};

// A connection profile is a repeating sequence indexed by request tick.
const delays = [[2], [1,2,2,3], [2,3,2,2,1], [3], [1,1,2,4,3,2]];
export const journeys = Object.entries(paths).flatMap(([category, group]) =>
  group.map((path, i) => ({ category, number: i + 1, path, delays: delays[i % delays.length] })));
export const maxScore = journeys.length * ticks * visible;

const percent = (score, blank) => 100 * score / (score + blank);

export function runJourney({ category, number, path, delays }, policy) {
  const cache = new Set(Array.from({ length: visible }, (_, i) => i));
  const pending = new Map(), frames = [], scrollHistory = [];
  let downloads = 0, score = 0, blank = 0, maxWaitMs = 0, fullyBlankMs = 0;
  let waits = new Map();
  for (let tick = 0; tick < ticks; tick++) {
    for (const [id, due] of pending) {
      if (due !== tick) continue;
      pending.delete(id);
      if (cache.size === limits.cacheCapacity) cache.delete(cache.values().next().value);
      cache.add(id);
    }
    const start = path[Math.floor(tick * path.length / ticks)];
    scrollHistory.push(start);
    const viewport = Array.from({ length: visible }, (_, i) => start + i);
    const missing = new Map();
    for (const id of viewport) {
      if (cache.delete(id)) {
        cache.add(id); // Touch hits from left to right, oldest first.
        score++;
      } else {
        blank++;
        const wait = (waits.get(id) ?? 0) + tickMs;
        missing.set(id, wait);
        maxWaitMs = Math.max(maxWaitMs, wait);
      }
    }
    waits = missing;
    if (missing.size === visible) fullyBlankMs += tickMs;

    const requests = policy({
      tick, viewport: [...viewport], scrollHistory: [...scrollHistory], loaded: [...cache],
      inFlight: [...pending.keys()], remainingBudget: budget - downloads, ...limits,
    });
    for (const id of requests) {
      if (downloads === budget || pending.size === limits.maxConcurrent) break;
      if (!Number.isInteger(id) || id < 0 || id >= limits.totalItems || cache.has(id) || pending.has(id)) continue;
      pending.set(id, tick + delays[tick % delays.length]);
      downloads++;
    }
    frames.push({ tick, viewport, loaded: [...cache], inFlight: [...pending.keys()], downloads,
      score, blank, maxWaitMs, fullyBlankMs, percentLoaded: percent(score, blank) });
  }
  return { category, number, frames, score, blank, downloads, maxWaitMs, fullyBlankMs,
    percentLoaded: percent(score, blank) };
}

function totals(runs) {
  const sum = key => runs.reduce((n, r) => n + r[key], 0);
  const score = sum('score'), blank = sum('blank');
  return { score, blank, percentLoaded: percent(score, blank), downloads: sum('downloads'),
    maxWaitMs: Math.max(...runs.map(r => r.maxWaitMs)), fullyBlankMs: sum('fullyBlankMs') };
}

export function summarize(runs) {
  const categories = Object.fromEntries(Object.keys(paths).map(category =>
    [category, totals(runs.filter(r => r.category === category))]));
  return { ...totals(runs), categories, journeys: runs };
}
