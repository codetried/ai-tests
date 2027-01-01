// Deterministic 24-hour microgrid (solar + battery + EV + TOU prices) simulator (15 scenarios).
export const maxScore = 10000;
export const capacityKwh = 40;
export const maxRateKw = 10;
export const maxGridKw = 15;
export const efficiency = 0.9;
export const evMaxKw = 11;

const BASE_PRICES = [
  0.09, 0.08, 0.08, 0.08, 0.09, 0.12,
  0.16, 0.22, 0.26, 0.24, 0.20, 0.18,
  0.18, 0.20, 0.24, 0.30, 0.38, 0.44,
  0.42, 0.36, 0.28, 0.20, 0.14, 0.10,
];

function baseSolar(h, scale) {
  if (h < 6 || h > 19) return 0;
  return Math.max(0, Math.sin(((h - 6) / 13) * Math.PI)) * scale;
}

function baseLoad(h, bump = 0) {
  const morning = h >= 7 && h <= 9 ? 2.5 : 0;
  const evening = h >= 17 && h <= 21 ? 4.5 + bump : 0;
  return 2.2 + morning + evening + (h >= 10 && h <= 16 ? 1.5 : 0);
}

function buildScenarios() {
  const list = [];
  // 5 sunny-tou: high solar midday, steep evening peak prices.
  for (let i = 0; i < 5; i++) {
    const solar = Array.from({ length: 24 }, (_, h) => Number(baseSolar(h, 8.5 + i * 0.4).toFixed(2)));
    const load = Array.from({ length: 24 }, (_, h) => Number(baseLoad(h, i * 0.3).toFixed(2)));
    const prices = BASE_PRICES.map(p => Number((p * (1 + i * 0.04)).toFixed(3)));
    list.push({
      category: 'sunny-tou', number: i + 1, initialSoc: 16,
      solar, load, prices,
      evStart: 17, evDeadline: 23, evNeededKwh: 20 + i * 2,
    });
  }
  // 5 cloudy-surprise: midday solar drops sharply, evening spikes near grid cap.
  for (let i = 0; i < 5; i++) {
    const solar = Array.from({ length: 24 }, (_, h) => {
      const dip = h >= 11 && h <= 15 ? 0.25 : 0.7;
      return Number((baseSolar(h, 7.0) * dip).toFixed(2));
    });
    const load = Array.from({ length: 24 }, (_, h) => {
      const spike = h >= 18 && h <= 20 ? 3.0 + i * 0.4 : 0;
      return Number((baseLoad(h, 0.8) + spike).toFixed(2));
    });
    const prices = BASE_PRICES.map((p, h) => Number((p * (h >= 17 && h <= 20 ? 1.25 : 1.0)).toFixed(3)));
    list.push({
      category: 'cloudy-surprise', number: i + 1, initialSoc: 14,
      solar, load, prices,
      evStart: 16, evDeadline: 23, evNeededKwh: 22 + i * 2,
    });
  }
  // 5 ev-crunch: large EV energy requirement arriving during peak hours.
  for (let i = 0; i < 5; i++) {
    const solar = Array.from({ length: 24 }, (_, h) => Number(baseSolar(h, 6.5 + i * 0.3).toFixed(2)));
    const load = Array.from({ length: 24 }, (_, h) => Number((baseLoad(h, 1.5) + (h === 18 ? 2.5 : 0)).toFixed(2)));
    const prices = BASE_PRICES.map(p => Number((p * 1.1).toFixed(3)));
    list.push({
      category: 'ev-crunch', number: i + 1, initialSoc: 20,
      solar, load, prices,
      evStart: 15, evDeadline: 22, evNeededKwh: 32 + i * 2,
    });
  }
  return list;
}

export const scenarios = buildScenarios();

export function runScenario(scenario, control) {
  let soc = scenario.initialSoc;
  let evRemaining = scenario.evNeededKwh;
  let totalCost = 0;
  let blackout = false;
  let maxGridSeen = 0;
  const frames = [];

  for (let hour = 0; hour < 24; hour++) {
    const solarKw = scenario.solar[hour];
    const loadKw = scenario.load[hour];
    const price = scenario.prices[hour];
    const evConnected = hour >= scenario.evStart && hour < scenario.evDeadline && evRemaining > 0;
    const evHoursLeft = evConnected ? scenario.evDeadline - hour : 0;

    const raw = control({
      hour,
      loadKw,
      solarKw,
      socKwh: soc,
      capacityKwh,
      maxRateKw,
      maxGridKw,
      pricePerKwh: price,
      futurePrices: scenario.prices.slice(hour),
      evConnected,
      evRemainingKwh: evConnected ? evRemaining : 0,
      evHoursLeft,
      evMaxKw,
    });

    const bCmd = raw?.batteryKw;
    const eCmd = raw?.evKw;
    if (typeof bCmd !== 'number' || typeof eCmd !== 'number' || !Number.isFinite(bCmd) || !Number.isFinite(eCmd)) {
      blackout = true;
      frames.push({ hour, blackout: true, reason: 'invalid output' });
      break;
    }

    // Clamp EV charging to physical limits
    const evKw = evConnected ? Math.max(0, Math.min(evMaxKw, evRemaining, eCmd)) : 0;
    evRemaining = Math.max(0, evRemaining - evKw);

    // Clamp battery charge (>0) / discharge (<0) with round-trip efficiency
    let batteryGridKw = 0;
    if (bCmd > 0) {
      const chargeReq = Math.min(maxRateKw, bCmd);
      const maxRoom = (capacityKwh - soc) / efficiency;
      batteryGridKw = Math.min(chargeReq, maxRoom);
      soc = Math.min(capacityKwh, soc + batteryGridKw * efficiency);
    } else if (bCmd < 0) {
      const disReq = Math.min(maxRateKw, -bCmd);
      const maxOut = soc * efficiency;
      const delivered = Math.min(disReq, maxOut);
      soc = Math.max(0, soc - delivered / efficiency);
      batteryGridKw = -delivered;
    }

    const netGridKw = loadKw + evKw + batteryGridKw - solarKw;
    if (netGridKw > maxGridSeen) maxGridSeen = netGridKw;
    if (netGridKw > maxGridKw + 1e-6) {
      blackout = true;
    }
    const importKw = Math.max(0, netGridKw);
    const exportKw = Math.max(0, -netGridKw);
    const hourCost = importKw * price - exportKw * (price * 0.25);
    totalCost += hourCost;

    frames.push({
      hour, loadKw, solarKw, price, evKw: Number(evKw.toFixed(2)),
      batteryKw: Number(batteryGridKw.toFixed(2)), soc: Number(soc.toFixed(2)),
      netGridKw: Number(netGridKw.toFixed(2)), blackout: netGridKw > maxGridKw + 1e-6,
    });
  }

  // Heavy penalty for unmet EV energy at departure
  const unmetEv = Math.max(0, evRemaining);
  totalCost += unmetEv * 2.0;

  // Baseline ceiling: naive cost without battery optimization
  const ceiling = scenario.load.reduce((s, l, h) => s + Math.max(0, l - scenario.solar[h]) * scenario.prices[h], 0)
    + scenario.evNeededKwh * 0.45 + 15;
  const eff = blackout ? 0 : Math.max(0, 1 - totalCost / ceiling);
  const score = blackout ? 0 : Math.min(maxScore, Math.round(maxScore * eff));

  return {
    category: scenario.category, number: scenario.number,
    score, totalCost: Number(totalCost.toFixed(2)),
    unmetEv: Number(unmetEv.toFixed(2)), blackout,
    maxGridSeen: Number(maxGridSeen.toFixed(2)), frames,
  };
}

export function summarize(runs) {
  const avg = runs.length ? Math.round(runs.reduce((s, r) => s + r.score, 0) / runs.length) : 0;
  return {
    score: Math.max(0, Math.min(maxScore, avg)),
    totalCost: Number(runs.reduce((s, r) => s + r.totalCost, 0).toFixed(2)),
    blackouts: runs.filter(r => r.blackout).length,
    unmetEv: Number(runs.reduce((s, r) => s + r.unmetEv, 0).toFixed(2)),
    scenarios: runs,
  };
}
