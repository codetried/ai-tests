// Deterministic 4-car elevator dispatcher simulator (12 scenarios, 10 floors, 120 ticks).
export const maxScore = 10000;
export const floors = 10;
export const carCount = 4;
export const carCapacity = 6;
export const totalTicks = 120;

function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function buildScenarios() {
  const list = [];

  // 4 morning-rush: heavy lobby-to-upper traffic with occasional mid-floor returns.
  for (let i = 0; i < 4; i++) {
    const rand = lcg(500 + i * 29);
    const arrivals = [];
    let id = 1;
    for (let t = 0; t < 80; t += 2) {
      const up = rand() < 0.78;
      const from = up ? 0 : 1 + Math.floor(rand() * (floors - 1));
      const dest = up ? 1 + Math.floor(rand() * (floors - 1)) : 0;
      arrivals.push({ id: id++, at: t, from, dest, vip: rand() < 0.1 });
      if (t % 8 === 0) {
        arrivals.push({ id: id++, at: t, from: 0, dest: 3 + Math.floor(rand() * (floors - 3)), vip: false });
      }
    }
    list.push({ category: 'morning-rush', number: i + 1, stalls: [], arrivals });
  }

  // 4 stalled-door: one car stalls for 18 ticks while demand surges.
  for (let i = 0; i < 4; i++) {
    const rand = lcg(600 + i * 43);
    const arrivals = [];
    let id = 1;
    for (let t = 0; t < 84; t += 2) {
      const from = rand() < 0.5 ? 0 : Math.floor(rand() * floors);
      let dest = Math.floor(rand() * floors);
      if (dest === from) dest = (from + 4) % floors;
      arrivals.push({ id: id++, at: t, from, dest, vip: rand() < 0.15 });
    }
    list.push({
      category: 'stalled-door', number: i + 1,
      stalls: [{ car: i % carCount, from: 12 + i * 4, duration: 18 }],
      arrivals,
    });
  }

  // 4 vip-burst: mixed upper-floor VIPs (2x wait penalty) and lobby crowds.
  for (let i = 0; i < 4; i++) {
    const rand = lcg(700 + i * 61);
    const arrivals = [];
    let id = 1;
    for (let t = 0; t < 84; t += 2) {
      const vip = t % 6 === 0;
      const from = vip ? 5 + Math.floor(rand() * (floors - 5)) : Math.floor(rand() * floors);
      let dest = vip ? 0 : Math.floor(rand() * floors);
      if (dest === from) dest = (from + 3) % floors;
      arrivals.push({ id: id++, at: t, from, dest, vip });
    }
    list.push({ category: 'vip-burst', number: i + 1, stalls: [], arrivals });
  }

  return list;
}

export const scenarios = buildScenarios();

export function runScenario(scenario, dispatch) {
  const cars = Array.from({ length: carCount }, (_, id) => ({
    id, floor: id * 2, passengers: [], stalledTicks: 0,
  }));
  const waiting = [];
  const nextArrivals = [...scenario.arrivals].sort((a, b) => a.at - b.at);
  let weightedWait = 0;
  let served = 0;
  let maxWait = 0;
  const frames = [];

  for (let tick = 0; tick < totalTicks; tick++) {
    // Update stalls
    for (const s of scenario.stalls) {
      if (tick === s.from) cars[s.car].stalledTicks = s.duration;
    }

    // Add newly arrived passengers
    while (nextArrivals.length && nextArrivals[0].at <= tick) {
      const p = nextArrivals.shift();
      waiting.push({ ...p, waited: 0 });
    }

    // Query controller for one move per car: -1 down, 0 hold/serve, 1 up
    const rawMoves = dispatch({
      tick,
      floors,
      carCapacity,
      cars: cars.map(c => ({
        id: c.id, floor: c.floor, stalledTicks: c.stalledTicks,
        passengers: c.passengers.map(p => ({ id: p.id, dest: p.dest, vip: p.vip })),
      })),
      waiting: waiting.map(p => ({ id: p.id, from: p.from, dest: p.dest, waited: p.waited, vip: p.vip })),
    });
    const moves = Array.isArray(rawMoves) ? rawMoves : [];

    const stalledSnapshot = cars.map(c => c.stalledTicks > 0);
    for (let i = 0; i < carCount; i++) {
      const car = cars[i];
      if (car.stalledTicks > 0) {
        car.stalledTicks--;
        continue;
      }
      const m = moves[i];
      const validMove = m === -1 || m === 0 || m === 1;
      if (!validMove) continue;
      if (m !== 0) {
        car.floor = Math.max(0, Math.min(floors - 1, car.floor + m));
      }

      // Alight anyone at destination
      for (let j = car.passengers.length - 1; j >= 0; j--) {
        if (car.passengers[j].dest === car.floor) {
          car.passengers.splice(j, 1);
          served++;
        }
      }

      // Board waiting passengers on this floor (VIP first, then longest waited)
      if (car.passengers.length < carCapacity) {
        const atFloor = waiting
          .filter(p => p.from === car.floor)
          .sort((a, b) => (b.vip ? 1 : 0) - (a.vip ? 1 : 0) || b.waited - a.waited);
        for (const p of atFloor) {
          if (car.passengers.length >= carCapacity) break;
          const idx = waiting.indexOf(p);
          if (idx >= 0) {
            waiting.splice(idx, 1);
            car.passengers.push({ id: p.id, dest: p.dest, waited: p.waited, vip: p.vip });
          }
        }
      }
    }

    // Charge wait ticks for waiting and riding passengers
    for (const p of waiting) {
      p.waited++;
      weightedWait += p.vip ? 2 : 1;
      if (p.waited > maxWait) maxWait = p.waited;
    }
    for (const car of cars) {
      for (const p of car.passengers) {
        p.waited++;
        weightedWait += p.vip ? 2 : 1;
        if (p.waited > maxWait) maxWait = p.waited;
      }
    }

    frames.push({
      tick,
      cars: cars.map((c, i) => ({ floor: c.floor, load: c.passengers.length, stalled: stalledSnapshot[i] })),
      waiting: waiting.length,
      served,
      weightedWait,
    });
  }

  // Penalty for passengers left unserved at end of horizon
  const unserved = waiting.length + cars.reduce((s, c) => s + c.passengers.length, 0);
  const totalPenalty = weightedWait + unserved * 80;
  const ceiling = scenario.arrivals.reduce((s, p) => s + (p.vip ? 2 : 1) * 100, 0);
  const score = ceiling > 0 ? Math.max(0, Math.min(maxScore, Math.round(maxScore * (1 - totalPenalty / ceiling)))) : 0;
  return {
    category: scenario.category, number: scenario.number,
    score, served, unserved, weightedWait, maxWait, frames,
  };
}

export function summarize(runs) {
  const avg = runs.length ? Math.round(runs.reduce((s, r) => s + r.score, 0) / runs.length) : 0;
  return {
    score: Math.max(0, Math.min(maxScore, avg)),
    served: runs.reduce((s, r) => s + r.served, 0),
    unserved: runs.reduce((s, r) => s + r.unserved, 0),
    weightedWait: runs.reduce((s, r) => s + r.weightedWait, 0),
    maxWait: Math.max(0, ...runs.map(r => r.maxWait)),
    scenarios: runs,
  };
}
