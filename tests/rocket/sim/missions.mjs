import {config as c} from './config.mjs';

// The generator is Mulberry32, public domain.
export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Tier 1: calm. Tier 2: steady wind and gusts. Tier 3: gusts, noise and a loss of thrust.
export function makeMission(rand, tier) {
  const r = c.ranges;
  const u = ([a, b]) => a + (b - a) * rand();
  const start = {x: u(r.x), y: u(r.y), vx: u(r.vx), vy: u(r.vy), angle: u(r.angle), omega: u(r.omega), fuel: u(r.fuel)};
  const wind = {steady: 0, gusts: []};
  if (tier > 1) {
    wind.steady = u(r.windSpeed) * (rand() < 0.5 ? -1 : 1);
    for (let i = 0; i < r.gustCount; i++)
      wind.gusts.push({amplitude: u(r.gustAmplitude), period: u(r.gustPeriod), phase: u([0, 2 * Math.PI])});
  }
  const mission = {tier, start, wind};
  if (tier === 3) {
    mission.noiseSeed = Math.floor(rand() * 4294967296);
    mission.loss = {afterBurn: u(r.lossAfterBurn), duration: u(r.lossDuration)};
  }
  return mission;
}

export function makeSet(seed, perTier) {
  const rand = random(seed);
  return [1, 2, 3].flatMap(tier => Array.from({length: perTier}, () => makeMission(rand, tier)));
}
