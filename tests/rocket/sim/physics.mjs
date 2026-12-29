import {config as c} from './config.mjs';
import {random} from './missions.mjs';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const toward = (v, target, max) => v + clamp(target - v, -max, max);

export function initState(mission) {
  return {...mission.start, t: 0, lit: false, throttle: 0, gimbal: 0, throttleCommand: 0, gimbalCommand: 0,
    ignitions: 0, burnTime: 0, lossLeft: null, thrust: 0};
}

export function windAt(mission, t) {
  let w = mission.wind.steady;
  for (const g of mission.wind.gusts) w += g.amplitude * Math.sin(2 * Math.PI * t / g.period + g.phase);
  return w;
}

// Applied once, at the moment step() returns.
export function applyCommand(s, cmd) {
  s.gimbalCommand = clamp(cmd.gimbal, -c.gimbalMax, c.gimbalMax);
  const throttle = cmd.throttle > 0 ? clamp(cmd.throttle, c.throttleMin, 1) : 0;
  if (!s.lit) {
    if (cmd.ignite && s.ignitions < c.maxIgnitions && s.fuel > 0) {
      s.lit = true;
      s.ignitions++;
      s.throttle = c.throttleMin;
      s.throttleCommand = throttle || c.throttleMin;
    }
  } else if (throttle === 0) {
    s.lit = false;
    s.throttle = 0;
    s.throttleCommand = 0;
  } else s.throttleCommand = throttle;
}

// One fixed step. Accelerations are evaluated at the start of the step and held over it.
export function stepPhysics(s, wind, loss, options = {}) {
  const dt = c.dt;
  s.gimbal = toward(s.gimbal, s.gimbalCommand, c.gimbalRate * dt);
  if (s.lit) s.throttle = toward(s.throttle, s.throttleCommand, c.throttleRate * dt);

  let lost = false;
  if (s.lit && loss) {
    if (s.lossLeft === null && s.burnTime >= loss.afterBurn) s.lossLeft = loss.duration;
    if (s.lossLeft > 0) {
      lost = true;
      s.lossLeft -= dt;
    }
    s.burnTime += dt;
  }
  const thrust = s.lit && !lost ? s.throttle * c.thrustMax : 0;
  s.thrust = thrust;

  const mass = c.dryMass + s.fuel;
  const sin = Math.sin(s.angle), cos = Math.cos(s.angle);
  // Air velocity of the body in body axes: along (sin, cos) and across (cos, -sin).
  const rx = s.vx - wind, ry = s.vy;
  const along = rx * sin + ry * cos;
  const across = rx * cos - ry * sin + c.pressureAbove * s.omega;
  const dragAlong = -c.dragAxial * along * Math.abs(along);
  const dragAcross = -c.dragLateral * across * Math.abs(across);

  const fx = thrust * Math.sin(s.angle + s.gimbal) + dragAlong * sin + dragAcross * cos;
  const fy = thrust * Math.cos(s.angle + s.gimbal) + dragAlong * cos - dragAcross * sin;
  const torque = -thrust * c.engineBelow * Math.sin(s.gimbal) + c.pressureAbove * dragAcross
    - c.angularDamping * s.omega;

  const ax = fx / mass, ay = fy / mass - (options.noGravity ? 0 : c.g);
  const alpha = torque / (mass * c.gyration2);
  s.x += s.vx * dt + 0.5 * ax * dt * dt;
  s.y += s.vy * dt + 0.5 * ay * dt * dt;
  s.angle += s.omega * dt + 0.5 * alpha * dt * dt;
  s.vx += ax * dt;
  s.vy += ay * dt;
  s.omega += alpha * dt;

  if (thrust > 0) {
    s.fuel = Math.max(0, s.fuel - thrust / (c.isp * c.g0) * dt);
    if (s.fuel === 0) {
      s.lit = false;
      s.throttle = 0;
      s.throttleCommand = 0;
    }
  }
  s.t += dt;
}

export function pinHeight(p) {
  return p.y + c.pinAbove * Math.cos(p.angle);
}

export function pinTips(p) {
  const sin = Math.sin(p.angle), cos = Math.cos(p.angle);
  return [-1, 1].map(side => ({
    x: p.x + c.pinAbove * sin + side * c.pinHalf * cos,
    y: p.y + c.pinAbove * cos - side * c.pinHalf * sin
  }));
}

export function bodyCorners(p) {
  const sin = Math.sin(p.angle), cos = Math.cos(p.angle);
  return [[-c.radius, -c.engineBelow], [c.radius, -c.engineBelow], [c.radius, c.topAbove], [-c.radius, c.topAbove]]
    .map(([u, v]) => ({x: p.x + u * cos + v * sin, y: p.y - u * sin + v * cos}));
}

// Separating axes between the body rectangle and the tower rectangle. Touching counts.
function hitsTower(corners, angle) {
  const t = c.tower;
  const box = [{x: t.x0, y: 0}, {x: t.x1, y: 0}, {x: t.x1, y: t.height}, {x: t.x0, y: t.height}];
  const sin = Math.sin(angle), cos = Math.cos(angle);
  for (const [ax, ay] of [[1, 0], [0, 1], [cos, -sin], [sin, cos]]) {
    const a = corners.map(p => p.x * ax + p.y * ay), b = box.map(p => p.x * ax + p.y * ay);
    if (Math.max(...a) < Math.min(...b) || Math.max(...b) < Math.min(...a)) return false;
  }
  return true;
}

export function contact(p) {
  const corners = bodyCorners(p), pins = pinTips(p);
  if (corners.some(q => q.y <= 0) || pins.some(q => q.y <= 0)) return 'hit the ground';
  if (hitsTower(corners, p.angle)) return 'hit the tower';
  if (pins.some(q => q.x >= c.tower.x0 && q.x <= c.tower.x1 && q.y <= c.tower.height)) return 'hit the tower';
  return null;
}

const keys = ['x', 'y', 'vx', 'vy', 'angle', 'omega'];
const blend = (a, b, f) => Object.fromEntries(keys.map(k => [k, a[k] + (b[k] - a[k]) * f]));

export function judgeCrossing(p) {
  if (pinTips(p).some(q => Math.abs(q.x) > c.armHalfOpening)) return 'missed the arms';
  const l = c.limits, broken = [];
  if (-p.vy > l.down) broken.push('falling too fast');
  if (Math.abs(p.vx) > l.sideways) broken.push('sideways too fast');
  if (Math.abs(p.angle - 2 * Math.PI * Math.round(p.angle / (2 * Math.PI))) > l.angle) broken.push('tilted');
  if (Math.abs(p.omega) > l.rate) broken.push('rotating');
  return broken.join(', ') || null;
}

// Swept check of the motion from a to b. Returns null or {caught, reason, fraction, state}.
export function findEvent(a, b, parts = 4) {
  let prev = a, prevF = 0;
  for (let i = 1; i <= parts; i++) {
    const f = i / parts, next = blend(a, b, f);
    const h0 = pinHeight(prev), h1 = pinHeight(next);
    const crosses = h0 > c.armHeight && h1 <= c.armHeight;
    const g = crosses ? prevF + (f - prevF) * (h0 - c.armHeight) / (h0 - h1) : f;
    const at = crosses ? blend(a, b, g) : next;
    const solid = contact(at);
    if (solid) return {caught: false, reason: solid, fraction: g, state: at};
    if (crosses) {
      const reason = judgeCrossing(at);
      return {caught: !reason, reason: reason || 'caught', fraction: g, state: at};
    }
    prev = next;
    prevF = f;
  }
  return null;
}

function normal(rand) {
  return Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
}

export function makeObserver(mission) {
  const rand = mission.noiseSeed === undefined ? null : random(mission.noiseSeed);
  return s => {
    const obs = {t: s.t, x: s.x, y: s.y, vx: s.vx, vy: s.vy, angle: s.angle, omega: s.omega,
      fuel: s.fuel, lit: s.lit, throttle: s.throttle, gimbal: s.gimbal,
      ignitionsLeft: c.maxIgnitions - s.ignitions};
    if (rand) for (const k of keys) obs[k] += c.noise[k] * normal(rand);
    return obs;
  };
}

// The constants handed to createPilot(mission). The same for every mission.
export function publicConstants() {
  const {budget, memoryBytes, stackBytes, sourceBytes, ranges, ...rest} = c;
  return structuredClone(rest);
}

class Crash extends Error {}
export {Crash};

// Flies one mission. pilot(obs) returns a command or throws Crash(reason).
export function fly(mission, pilot, {record = false} = {}) {
  const s = initState(mission), observe = makeObserver(mission), samples = [];
  const steps = Math.round(c.timeLimit / c.dt);
  const sample = p => samples.push([p.t, p.x, p.y, p.angle, p.thrust / c.thrustMax, p.gimbal,
    windAt(mission, p.t), p.fuel, p.vx, p.vy].map(v => Math.round(v * 10000) / 10000));
  const end = (caught, reason, state) => {
    const out = {caught, reason, time: state.t, fuel: state.fuel};
    if (record) out.samples = samples;
    return out;
  };
  if (record) sample(s);
  for (let i = 0; i < steps; i++) {
    if (i % c.controlEvery === 0) {
      try {
        applyCommand(s, pilot(observe(s)));
      } catch (e) {
        if (e instanceof Crash) return end(false, e.message, s);
        throw e;
      }
    }
    const before = {...s};
    stepPhysics(s, windAt(mission, s.t), mission.loss);
    const event = findEvent(before, s);
    if (event) {
      const final = {...s, ...event.state, t: before.t + event.fraction * c.dt,
        fuel: before.fuel + (s.fuel - before.fuel) * event.fraction};
      if (record) sample(final);
      return end(event.caught, event.reason, final);
    }
    if (record) sample(s);
  }
  return end(false, 'time limit', s);
}
