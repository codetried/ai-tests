// Deterministic API retry, token bucket, and circuit breaker simulator.
export const maxScore = 10000;
export const scenarioTicks = 60;

function makeScenario(category, number, cfg) {
  const requests = [];
  let id = 1;
  for (const wave of cfg.waves) {
    for (let i = 0; i < wave.count; i++) {
      const arrival = wave.at + (wave.spread ? Math.floor(i / wave.spread) : 0);
      requests.push({
        id: id++,
        arrival,
        deadline: arrival + wave.ttl,
        priority: wave.priority ?? 1,
      });
    }
  }
  return {
    category,
    number,
    ticks: scenarioTicks,
    maxConcurrent: cfg.maxConcurrent ?? 3,
    maxTokens: cfg.maxTokens ?? 4,
    refillEvery: cfg.refillEvery ?? 2,
    refillAmount: cfg.refillAmount ?? 1,
    outages: cfg.outages ?? [], // [{ from, to, status: 429|503, retryAfter }]
    capacityPerTick: cfg.capacityPerTick ?? 2,
    requests,
  };
}

export const scenarios = [
  // Burst 429: sudden spikes trigger rate limits with explicit retry-after hints.
  ...[0, 1, 2, 3, 4, 5].map(i => makeScenario('burst-429', i + 1, {
    maxConcurrent: 3, maxTokens: 5, refillEvery: 2, refillAmount: 2, capacityPerTick: 2,
    waves: [
      { at: 0, count: 6 + i, ttl: 26, priority: 1 },
      { at: 10 + i, count: 5, ttl: 24, priority: 2 },
      { at: 26, count: 6, ttl: 24, priority: 1 },
    ],
    outages: [
      { from: 3, to: 8 + (i % 3), status: 429, retryAfter: 4 + (i % 2) },
      { from: 28, to: 33, status: 429, retryAfter: 3 },
    ],
  })),
  // Flaky 503: sustained upstream failures trip the breaker; hammering extends recovery.
  ...[0, 1, 2, 3, 4, 5].map(i => makeScenario('flaky-503', i + 1, {
    maxConcurrent: 2, maxTokens: 4, refillEvery: 2, refillAmount: 1, capacityPerTick: 2,
    waves: [
      { at: 0, count: 4, ttl: 34, priority: 2 },
      { at: 6 + i, count: 6, ttl: 36, priority: 1 },
      { at: 24, count: 5, ttl: 28, priority: 1 },
    ],
    outages: [
      { from: 2 + (i % 2), to: 11 + (i % 4), status: 503, retryAfter: 3 },
      { from: 27, to: 31 + (i % 3), status: 503, retryAfter: 2 },
    ],
  })),
  // Recovery wave: tight mixed deadlines after a double outage.
  ...[0, 1, 2, 3, 4, 5].map(i => makeScenario('recovery-wave', i + 1, {
    maxConcurrent: 3, maxTokens: 4, refillEvery: 1, refillAmount: 1, capacityPerTick: 2,
    waves: [
      { at: 0, count: 5, ttl: 22, priority: 2 },
      { at: 8, count: 4 + (i % 3), ttl: 20, priority: 1 },
      { at: 18 + i, count: 6, ttl: 24, priority: 2 },
      { at: 32, count: 5, ttl: 22, priority: 1 },
    ],
    outages: [
      { from: 4, to: 9 + (i % 2), status: 429, retryAfter: 3 },
      { from: 20 + (i % 3), to: 26 + (i % 2), status: 503, retryAfter: 3 },
    ],
  })),
];

export function runScenario(scenario, decide) {
  const pending = [];
  const nextReq = [...scenario.requests];
  const inFlight = []; // { req, dueTick }
  const history = [];
  let tokens = scenario.maxTokens;
  let breaker = 'closed'; // closed | open | half-open
  let breakerOpenUntil = 0;
  let probeActive = false;
  let consecutiveFailures = 0;
  let retryAfterUntil = 0;
  let lastStatus = 200;
  let succeeded = 0;
  let expired = 0;
  let violations = 0;
  let retries = 0;
  let rawPoints = 0;
  let maxPossible = 0;
  const frames = [];

  for (const r of scenario.requests) maxPossible += 100 * r.priority + 10;

  function activeOutage(tick) {
    return scenario.outages.find(o => tick >= o.from && tick < o.to) ?? null;
  }

  for (let tick = 0; tick < scenario.ticks; tick++) {
    // 1. Refill token bucket
    if (tick > 0 && tick % scenario.refillEvery === 0) {
      tokens = Math.min(scenario.maxTokens, tokens + scenario.refillAmount);
    }

    // 2. Arrive new requests
    while (nextReq.length && nextReq[0].arrival <= tick) {
      const r = nextReq.shift();
      pending.push({ id: r.id, arrival: r.arrival, deadline: r.deadline, priority: r.priority, attempts: 0, readyAt: tick });
    }

    // 3. Complete in-flight responses due this tick
    const doneNow = [];
    for (let i = inFlight.length - 1; i >= 0; i--) {
      if (inFlight[i].dueTick <= tick) {
        doneNow.push(inFlight.splice(i, 1)[0]);
      }
    }
    doneNow.sort((a, b) => a.req.id - b.req.id);
    for (const item of doneNow) {
      const { req, status, retryAfter } = item;
      lastStatus = status;
      history.push({ tick, id: req.id, status, retryAfter });
      if (history.length > 20) history.shift();
      if (status === 200) {
        consecutiveFailures = 0;
        if (breaker === 'half-open') {
          breaker = 'closed';
          probeActive = false;
        }
        if (tick <= req.deadline) {
          succeeded++;
          const slack = Math.max(0, req.deadline - tick);
          rawPoints += 100 * req.priority + Math.min(10, slack);
        } else {
          expired++;
        }
      } else {
        consecutiveFailures++;
        const backoff = Math.min(8, Math.pow(2, Math.min(3, req.attempts - 1)));
        req.readyAt = Math.max(req.readyAt, tick + Math.max(retryAfter || 0, backoff));
        if (status === 429 && retryAfter > 0) {
          retryAfterUntil = Math.max(retryAfterUntil, tick + retryAfter);
        }
        if (breaker === 'half-open') {
          breaker = 'open';
          breakerOpenUntil = Math.max(breakerOpenUntil, tick + 5);
          probeActive = false;
        } else if (consecutiveFailures >= 3) {
          breaker = 'open';
          breakerOpenUntil = Math.max(breakerOpenUntil, tick + 5);
        }
        if (tick <= req.deadline) pending.push(req);
        else expired++;
      }
    }

    // 4. Transition breaker open -> half-open
    if (breaker === 'open' && tick >= breakerOpenUntil) {
      breaker = 'half-open';
      probeActive = false;
    }

    // 5. Expire overdue pending requests
    for (let i = pending.length - 1; i >= 0; i--) {
      if (tick > pending[i].deadline) {
        pending.splice(i, 1);
        expired++;
      }
    }

    // 6. Ask policy which request IDs to dispatch this tick
    const chosen = decide({
      tick,
      maxConcurrent: scenario.maxConcurrent,
      inFlight: inFlight.length,
      tokens,
      maxTokens: scenario.maxTokens,
      breaker,
      breakerOpenUntil,
      probeActive,
      retryAfterUntil,
      lastStatus,
      consecutiveFailures,
      pending: pending.map(r => ({
        id: r.id, deadline: r.deadline, priority: r.priority, attempts: r.attempts, readyAt: r.readyAt,
      })),
      history: history.map(h => ({ ...h })),
    });

    const ids = Array.isArray(chosen) ? chosen : [];
    const seen = new Set();
    let sentThisTick = 0;
    const outage = activeOutage(tick);
    const tickStatuses = [];

    for (const id of ids) {
      if (!Number.isInteger(id) || seen.has(id)) continue;
      seen.add(id);
      const idx = pending.findIndex(r => r.id === id);
      if (idx < 0) continue;
      if (inFlight.length >= scenario.maxConcurrent) break;

      // Penalize policy violations deterministically instead of trusting self-restraint.
      if (breaker === 'open') {
        violations++;
        rawPoints -= 45;
        breakerOpenUntil = Math.min(scenario.ticks, breakerOpenUntil + 1);
        tickStatuses.push('open-violation');
        continue;
      }
      if (breaker === 'half-open' && probeActive) {
        violations++;
        rawPoints -= 40;
        tickStatuses.push('probe-violation');
        continue;
      }
      if (tokens <= 0) {
        violations++;
        rawPoints -= 30;
        tickStatuses.push('no-token');
        continue;
      }
      if (tick < retryAfterUntil) {
        violations++;
        rawPoints -= 25;
        tickStatuses.push('ignored-retry-after');
      }

      const req = pending.splice(idx, 1)[0];
      if (tick < req.readyAt) {
        violations++;
        rawPoints -= 20;
        tickStatuses.push('early-retry');
      }
      tokens--;
      sentThisTick++;
      req.attempts++;
      if (req.attempts > 1) retries++;
      if (breaker === 'half-open') probeActive = true;

      let status = 200;
      let retryAfter = 0;
      if (outage) {
        status = outage.status;
        retryAfter = outage.retryAfter;
      } else if (sentThisTick > scenario.capacityPerTick) {
        status = 429;
        retryAfter = 3;
      }
      inFlight.push({ req, dueTick: tick + 1, status, retryAfter });
      tickStatuses.push(String(status));
    }

    frames.push({
      tick, breaker, tokens, pending: pending.length, inFlight: inFlight.length,
      succeeded, expired, violations, sent: sentThisTick, outage: outage?.status ?? null,
      statuses: tickStatuses,
    });
  }

  const ratio = maxPossible > 0 ? Math.max(0, rawPoints) / maxPossible : 0;
  const points = Math.max(0, Math.min(10000, Math.round(10000 * ratio)));
  return {
    category: scenario.category, number: scenario.number,
    score: points, succeeded, expired, violations, retries, frames,
  };
}

export function summarize(runs) {
  const avg = runs.length ? Math.round(runs.reduce((s, r) => s + r.score, 0) / runs.length) : 0;
  return {
    score: Math.max(0, Math.min(maxScore, avg)),
    succeeded: runs.reduce((s, r) => s + r.succeeded, 0),
    expired: runs.reduce((s, r) => s + r.expired, 0),
    violations: runs.reduce((s, r) => s + r.violations, 0),
    retries: runs.reduce((s, r) => s + r.retries, 0),
    scenarios: runs,
  };
}
