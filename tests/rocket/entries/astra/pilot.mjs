export function createPilot(mission) {
  const G = mission.g;
  const FMAX = mission.thrustMax;
  const DRY = mission.dryMass;
  const FLOW = FMAX / (mission.isp * mission.g0);
  const DMAX = mission.gimbalMax;
  const DRATE = mission.gimbalRate / DMAX;
  const DT = mission.dt;
  const CONTROL = DT * mission.controlEvery;
  const HEIGHT = mission.armHeight - mission.pinAbove;
  const MIN = mission.throttleMin;

  const abs = Math.abs;
  const sin = Math.sin;
  const cos = Math.cos;
  const sqrt = Math.sqrt;
  const max = Math.max;
  const min = Math.min;

  function clip(x, a, b) {
    return max(a, min(b, x));
  }

  function move(x, y, d) {
    return x + clip(y - x, -d, d);
  }

  function zeros(n) {
    return new Float64Array(n);
  }

  function matrix(n, m) {
    const a = new Array(n);
    for (let i = 0; i < n; ++i) a[i] = zeros(m);
    return a;
  }

  // Accelerations and their analytic Jacobian.
  // Columns are vx, vy, angle, omega, mass, thrust fraction,
  // normalized gimbal angle, and wind.
  function field(v, u, a, r, m, q, b, w, windFloor) {
    const s = sin(a);
    const c = cos(a);
    const d = b * DMAX;
    const sd = sin(d);
    const cd = cos(d);
    const st = s * cd + c * sd;
    const ct = c * cd - s * sd;
    const rx = v - w;
    const L = rx * s + u * c;
    const E = rx * c - u * s;
    const N = E + 4 * r;
    const da = -6 * L * abs(L) / m;
    const dn = -90 * N * abs(N) / m;
    const ka = -12 * abs(L) / m;
    const kn = -180 * abs(N) / m;
    const f = FMAX / m;
    const t = f * q;

    const ax = t * st + da * s + dn * c;
    const ay = t * ct + da * c - dn * s - G;
    const ar = (-16 * t * sd + 4 * dn - 150000 * r / m) / 135;

    const jx = [
      ka * s * s + kn * c * c,
      (ka - kn) * s * c,
      t * ct + da * c + ka * E * s - dn * s - kn * L * c,
      4 * kn * c,
      -ax / m,
      f * st,
      t * ct * DMAX,
      0
    ];

    const jy = [
      (ka - kn) * s * c,
      ka * c * c + kn * s * s,
      -t * st - da * s + ka * E * c - dn * c + kn * L * s,
      -4 * kn * s,
      -(ay + G) / m,
      f * ct,
      -t * st * DMAX,
      0
    ];

    const jr = [
      4 * kn * c / 135,
      -4 * kn * s / 135,
      -4 * kn * L / 135,
      (16 * kn - 150000 / m) / 135,
      -ar / m,
      -16 * f * sd / 135,
      -16 * t * cd * DMAX / 135,
      0
    ];

    const kw = windFloor
      ? -180 * max(abs(N), windFloor) / m
      : kn;

    jx[7] = -ka * s * s - kw * c * c;
    jy[7] = (kw - ka) * s * c;
    jr[7] = -4 * kw * c / 135;

    return [ax, ay, ar, jx, jy, jr];
  }

  // State estimator. The last three states represent instantaneous
  // wind, its derivative, and the slowly varying background wind.
  let state = null;
  let covariance = null;
  let previous = null;
  let previousCommand = null;
  let outage = 0;
  let lostTime = 0;
  let plan = null;

  const variance = [
    0.09, 0.09, 0.04, 0.04,
    mission.noise.angle * mission.noise.angle,
    mission.noise.omega * mission.noise.omega
  ];

  function initialize(o) {
    state = [
      o.x, o.y - HEIGHT, o.vx, o.vy,
      o.angle, o.omega, 0, 0, 0
    ];

    covariance = matrix(9, 9);
    for (let i = 0; i < 6; ++i) {
      covariance[i][i] = variance[i];
    }

    covariance[6][6] = 204;
    covariance[7][7] = 13;
    covariance[8][8] = 195;
    covariance[6][8] = covariance[8][6] = 195;
  }

  function propagateCovariance(f) {
    const h = CONTROL;
    const hh = 0.5 * h * h;
    const A = matrix(9, 9);

    for (let i = 0; i < 9; ++i) A[i][i] = 1;

    A[0][2] = h;
    A[1][3] = h;
    A[4][5] = h;

    const cols = [2, 3, 4, 5, 6];
    const derivatives = [0, 1, 2, 3, 7];

    for (let k = 0; k < 5; ++k) {
      const j = cols[k];
      const p = derivatives[k];
      A[0][j] += hh * f[3][p];
      A[1][j] += hh * f[4][p];
      A[2][j] += h * f[3][p];
      A[3][j] += h * f[4][p];
      A[4][j] += hh * f[5][p];
      A[5][j] += h * f[5][p];
    }

    A[6][6] -= 1.3025 * hh;
    A[6][7] = h - 1.1 * hh;
    A[6][8] = 1.3025 * hh;
    A[7][6] = -1.3025 * h;
    A[7][7] = 1 - 1.1 * h;
    A[7][8] = 1.3025 * h;

    const AP = matrix(9, 9);
    const P = matrix(9, 9);

    for (let i = 0; i < 9; ++i) {
      for (let k = 0; k < 9; ++k) {
        const a = A[i][k];
        if (a === 0) continue;
        for (let j = 0; j < 9; ++j) {
          AP[i][j] += a * covariance[k][j];
        }
      }
    }

    for (let i = 0; i < 9; ++i) {
      for (let j = 0; j <= i; ++j) {
        let v = 0;
        for (let k = 0; k < 9; ++k) {
          v += AP[i][k] * A[j][k];
        }
        P[i][j] = P[j][i] = v;
      }
    }

    const ws = clip(abs(state[8]), 8, 19);
    const intensity = 0.082 * ws * ws + 1.8;

    P[0][0] += 0.0000001;
    P[1][1] += 0.0000001;
    P[2][2] += 0.000012;
    P[3][3] += 0.000008;
    P[4][4] += 0.0000000007;
    P[5][5] += 0.000000025;
    P[6][6] += intensity * h * h * h / 3 + 0.007;
    P[7][7] += intensity * h;
    P[6][7] += intensity * hh;
    P[7][6] += intensity * hh;
    P[8][8] += 0.0008;

    covariance = P;
  }

  function estimate(o) {
    if (state === null) {
      initialize(o);
      return;
    }

    let q = previous.lit ? previous.throttle : MIN;
    let d = previous.gimbal;
    const qtarget = clip(previousCommand.throttle, MIN, 1);
    const dtarget = clip(previousCommand.gimbal, -DMAX, DMAX);
    const qs = [];
    const ds = [];
    let sum = 0;

    for (let i = 0; i < 3; ++i) {
      q = move(q, qtarget, DT);
      d = move(d, dtarget, mission.gimbalRate * DT);
      qs.push(q);
      ds.push(d / DMAX);
      sum += q;
    }

    // Fuel is exact, so a failed thrust interval is observable
    // without differentiating noisy velocity measurements.
    const actual = (previous.fuel - o.fuel) / (FLOW * DT);
    const missing = clip(Math.round(3 * (1 - actual / sum)), 0, 3);
    const wasOut = outage === 1;

    if (missing > 0) {
      lostTime += missing * DT;
      if (outage === 0) outage = 1;
    }

    if (wasOut && missing < 3) outage = 2;

    let mass = DRY + previous.fuel;
    let middle = null;
    const wf = 0.60 * sqrt(max(0, covariance[6][6]));

    for (let i = 0; i < 3; ++i) {
      const failed = wasOut ? i < missing : i >= 3 - missing;
      const power = failed ? 0 : qs[i];
      const f = field(
        state[2], state[3], state[4], state[5],
        mass, power, ds[i], state[6], wf
      );

      if (i === 1) middle = f;

      const h2 = 0.5 * DT * DT;
      state[0] += state[2] * DT + h2 * f[0];
      state[1] += state[3] * DT + h2 * f[1];
      state[4] += state[5] * DT + h2 * f[2];
      state[2] += DT * f[0];
      state[3] += DT * f[1];
      state[5] += DT * f[2];

      const wa = -1.3025 * (state[6] - state[8]) - 1.1 * state[7];
      state[6] += state[7] * DT + h2 * wa;
      state[7] += DT * wa;
      mass -= FLOW * power * DT;
    }

    propagateCovariance(middle);

    const measurement = [
      o.x, o.y - HEIGHT, o.vx, o.vy, o.angle, o.omega
    ];

    for (let k = 0; k < 6; ++k) {
      const col = zeros(9);
      for (let i = 0; i < 9; ++i) col[i] = covariance[i][k];

      const inverse = 1 / (col[k] + variance[k]);
      const innovation = measurement[k] - state[k];

      for (let i = 0; i < 9; ++i) {
        state[i] += col[i] * inverse * innovation;
      }

      for (let i = 0; i < 9; ++i) {
        const a = col[i] * inverse;
        for (let j = 0; j <= i; ++j) {
          const v = covariance[i][j] - a * col[j];
          covariance[i][j] = covariance[j][i] = v;
        }
      }
    }

    state[6] = clip(state[6], -32, 32);
    state[7] = clip(state[7], -14, 14);
    state[8] = clip(state[8], -21, 21);
  }

  function forecast(t) {
    const base = state[8];
    const a = state[6] - base;
    const b = state[7] + 0.55 * a;
    const e = Math.exp(-0.55 * t);
    const c = cos(t);
    const s = sin(t);
    const x = e * (a * c + b * s);

    return [
      base + x,
      e * (-a * s + b * c) - 0.55 * x
    ];
  }

  // Convex quadratic subproblem with linear inequalities.
  // Each constraint is c + A*z >= 0. A positive compliance allows
  // a soft constraint with a quadratic violation cost.
  function solveQP(H, rhs, rows, n) {
    const z = zeros(n);
    const count = rows.length;

    for (let k = 0; k < count; ++k) {
      const r = rows[k];
      r.s = max(0.035, r.c);
      r.l = 0.004 / r.s;
    }

    const A = matrix(n, n);
    const b = zeros(n);
    const candidate = zeros(n);

    for (let iteration = 0; iteration < 8; ++iteration) {
      let gap = 0;

      for (let k = 0; k < count; ++k) {
        gap += rows[k].s * rows[k].l;
      }

      const mu = max(0.0000004, min(0.04, 0.115 * gap / count));

      for (let i = 0; i < n; ++i) {
        b[i] = rhs[i];
        for (let j = 0; j <= i; ++j) A[i][j] = H[i][j];
      }

      for (let k = 0; k < count; ++k) {
        const row = rows[k];
        const den = row.s + row.soft * row.l;
        const w = row.l / den;
        const v = (row.s * row.l + mu) / den;
        row.w = w;
        row.v = v;

        const g = v - w * row.c;
        const ix = row.ix;
        const a = row.a;

        for (let p = 0; p < ix.length; ++p) {
          const i = ix[p];
          const ai = a[i];
          b[i] += g * ai;
          const wi = w * ai;
          for (let q = 0; q <= p; ++q) {
            const j = ix[q];
            A[i][j] += wi * a[j];
          }
        }
      }

      // Cholesky factorization and triangular solves.
      for (let i = 0; i < n; ++i) {
        const ai = A[i];

        for (let j = 0; j < i; ++j) {
          const aj = A[j];
          let s = ai[j];

          for (let k = 0; k < j; ++k) {
            s -= ai[k] * aj[k];
          }

          ai[j] = s / aj[j];
        }

        let d = ai[i];
        let f = b[i];

        for (let j = 0; j < i; ++j) {
          d -= ai[j] * ai[j];
          f -= ai[j] * candidate[j];
        }

        ai[i] = sqrt(max(d, 1e-10));
        candidate[i] = f / ai[i];
      }

      for (let i = n - 1; i >= 0; --i) {
        let s = candidate[i];
        for (let j = i + 1; j < n; ++j) {
          s -= A[j][i] * candidate[j];
        }
        candidate[i] = s / A[i][i];
      }

      let primal = 1;
      let dual = 1;

      for (let k = 0; k < count; ++k) {
        const row = rows[k];
        let c = row.c;

        for (let p = 0; p < row.ix.length; ++p) {
          const i = row.ix[p];
          c += row.a[i] * candidate[i];
        }

        const lam = row.v - row.w * c;
        row.dl = lam - row.l;
        row.ds = c + row.soft * lam - row.s;

        if (row.ds < 0) {
          primal = min(primal, -0.995 * row.s / row.ds);
        }
        if (row.dl < 0) {
          dual = min(dual, -0.995 * row.l / row.dl);
        }
      }

      for (let i = 0; i < n; ++i) {
        z[i] += primal * (candidate[i] - z[i]);
      }

      for (let k = 0; k < count; ++k) {
        const row = rows[k];
        row.s = max(1e-12, row.s + primal * row.ds);
        row.l = max(1e-12, row.l + dual * row.dl);
      }
    }

    return z;
  }

  function dotForce(j, v, u, a, r, m, q, b, w) {
    return j[0] * v + j[1] * u + j[2] * a + j[3] * r +
           j[4] * m + j[5] * q + j[6] * b + j[7] * w;
  }

  function grid(N) {
    const f = zeros(N + 1);
    let sum = 0;

    for (let i = 1; i <= N; ++i) {
      let weight = 1;
      if (i === 1) weight = 0.31;
      else if (i === 2) weight = 0.61;
      else if (i === 3 && N >= 8) weight = 0.85;

      if (i === N) weight = 0.48;
      else if (i === N - 1 && N >= 7) weight = 0.78;

      sum += weight;
      f[i] = sum;
    }

    for (let i = 1; i <= N; ++i) f[i] /= sum;
    return f;
  }

  function initialPlan(o, start) {
    const x = start[0];
    const h = start[1];
    const vx = start[2];
    const vy = start[3];
    const angle = start[4];

    let T;

    if (plan) {
      T = max(0.14, plan.T - CONTROL);
    } else {
      T = clip(
        9.65 + 0.0105 * (h - 380) +
        0.023 * (x - 55) + 0.080 * vx + 2.5 * angle,
        9.4, 14.0
      );
    }

    let N = 14;
    if (T < 8) N = 12;
    if (T < 5) N = 10;
    if (T < 3.2) N = 8;
    if (T < 1.7) N = 6;
    if (T < 0.8) N = 4;

    const f = grid(N);
    const U = zeros(N + 1);
    const B = zeros(N + 1);
    const R = new Array(N + 1);

    U[0] = o.lit ? o.throttle : MIN;
    B[0] = o.gimbal / DMAX;
    R[0] = start.slice();

    const average = clip(
      (-vy - 1.8 + G * T) /
      ((FMAX / start[6]) * max(0.5, T - 0.75)),
      0.48, 0.98
    );

    let oldIndex = 1;

    for (let i = 1; i <= N; ++i) {
      const z = f[i];
      const t = z * T;
      const dt = (f[i] - f[i - 1]) * T;

      let q;
      let b;
      const s = zeros(7);

      if (plan) {
        const oldTime = min(plan.T, t + CONTROL);
        const M = plan.U.length - 1;

        while (oldIndex < M &&
               plan.f[oldIndex] * plan.T < oldTime) {
          ++oldIndex;
        }

        const j = oldIndex;
        const ta = plan.f[j - 1] * plan.T;
        const tb = plan.f[j] * plan.T;
        const p = clip((oldTime - ta) / max(1e-8, tb - ta), 0, 1);

        q = plan.U[j - 1] * (1 - p) + plan.U[j] * p;
        b = plan.B[j - 1] * (1 - p) + plan.B[j] * p;

        for (let k = 0; k < 7; ++k) {
          s[k] = plan.R[j - 1][k] * (1 - p) + plan.R[j][k] * p;
        }
      } else {
        const z2 = z * z;
        const z3 = z2 * z;
        const h00 = 2 * z3 - 3 * z2 + 1;
        const h10 = z3 - 2 * z2 + z;
        const h11 = z3 - z2;
        const d00 = 6 * z2 - 6 * z;
        const d10 = 3 * z2 - 4 * z + 1;
        const d11 = 3 * z2 - 2 * z;

        s[0] = h00 * x + h10 * T * vx;
        s[1] = h00 * h + h10 * T * vy - 1.8 * h11 * T;
        s[2] = d00 * x / T + d10 * vx;
        s[3] = d00 * h / T + d10 * vy - 1.8 * d11;

        const ax = (12 * z - 6) * x / (T * T) +
                   (6 * z - 4) * vx / T;

        s[4] = angle * Math.exp(-1.35 * t) +
               clip(ax / 16, -0.45, 0.45) *
               (1 - Math.exp(-1.5 * t)) *
               min(1, (T - t) / 1.2);

        s[5] = start[5] * Math.exp(-t);
        s[6] = start[6] - FLOW * average * t;

        q = average + 0.12 * (z - 0.5);
        if (i === N) q = 0.57;

        b = clip(
          (2.7 * angle + 1.1 * start[5] + 0.16) *
          Math.exp(-0.8 * t),
          -0.8, 0.8
        );
      }

      U[i] = move(U[i - 1], clip(q, MIN, 1), dt);
      B[i] = move(B[i - 1], clip(b, -1, 1), DRATE * dt);
      s[6] = clip(s[6], DRY, start[6]);
      R[i] = s;
    }

    return { T, f, U, B, R };
  }

  // Sequential quadratic programming over throttle, gimbal and
  // arrival time. Dynamics are linearized about the saved trajectory
  // at each knot to avoid unstable open-loop shooting.
  function improve(p, o, start) {
    const T = p.T;
    const f = p.f;
    const U = p.U;
    const B = p.B;
    const R = p.R;
    const N = U.length - 1;
    const n = 2 * N + 1;
    const H = matrix(n, n);
    const rhs = zeros(n);
    const rows = [];

    function vector(value) {
      const a = zeros(n + 1);
      a[n] = value;
      return a;
    }

    function cost(a, target, weight) {
      const residual = a[n] - target;

      for (let i = 0; i < n; ++i) {
        if (a[i] === 0) continue;
        const w = weight * a[i];
        rhs[i] -= w * residual;

        for (let j = 0; j <= i; ++j) {
          H[i][j] += w * a[j];
        }
      }
    }

    function bound(a, soft) {
      const ix = [];
      for (let i = 0; i < n; ++i) {
        if (a[i] !== 0) ix.push(i);
      }
      rows.push({ a, ix, c: a[n], soft: soft || 0 });
    }

    function box(index, value, low, high) {
      const lower = vector(value - low);
      const upper = vector(high - value);
      lower[index] = 1;
      upper[index] = -1;
      bound(lower);
      bound(upper);
    }

    function actuator(index, value, last, rate, dt, frac, first) {
      const delta = value - last;

      for (let sign = -1; sign <= 1; sign += 2) {
        const a = vector(rate * dt - sign * delta);
        a[0] = rate * frac;
        a[index] = -sign;
        if (!first) a[index - 2] = sign;
        bound(a);
      }
    }

    function difference(index, delta, first) {
      const a = vector(delta);
      a[index] = 1;
      if (!first) a[index - 2] = -1;
      return a;
    }

    H[0][0] = 0.27 + min(45, 10 / (T * T * T));
    rhs[0] = -1;

    let lossStart = 0;
    let lossDuration = 0;
    let minimumTime = 0.12;

    if (outage === 0) {
      lossStart = max(0.39, 2 - o.t);
      lossDuration = o.t < 1.5 ? 0.75 : 0.81;
      minimumTime = max(2.25, 9.25 - o.t);
    } else if (outage === 1) {
      lossDuration = max(
        0, min(0.7, 0.605 + 0.20 * lostTime) - lostTime
      );
      minimumTime = lossDuration + 0.65;
    }

    const timeTrust = min(1.9, max(0.065, 0.22 * T));
    const lowerTime = min(
      T + timeTrust * 0.9,
      max(minimumTime, T - timeTrust)
    );
    const upperTime = max(lowerTime + 0.01, min(29, T + timeTrust));

    box(0, T, lowerTime, upperTime);

    // Penalize control effort and fast changes while respecting the
    // physical actuator limits as hard inequalities.
    for (let i = 1; i <= N; ++i) {
      const qi = 2 * i - 1;
      const bi = qi + 1;
      const frac = f[i] - f[i - 1];
      const dt = frac * T;
      const first = i === 1;

      box(qi, U[i], MIN, 1);
      box(bi, B[i], -1, 1);

      actuator(qi, U[i], U[i - 1], 1, dt, frac, first);
      actuator(bi, B[i], B[i - 1], DRATE, dt, frac, first);

      const aq = vector(U[i]);
      const ab = vector(B[i]);
      aq[qi] = 1;
      ab[bi] = 1;

      cost(aq, 0.58, 2.35 * dt);
      cost(ab, 0, 0.52 * dt);

      const dq = difference(qi, U[i] - U[i - 1], first);
      const db = difference(bi, B[i] - B[i - 1], first);

      dq[0] = -0.5 * dq[n] / T;
      db[0] = -0.5 * db[n] / T;

      cost(dq, 0, 0.115 / dt);
      cost(db, 0, 0.021 / dt);

      H[qi][qi] += 0.14 * dt + 0.002;
      H[bi][bi] += 0.055 * dt + 0.001;

      if (i === N) {
        cost(aq, 0.565, 11);
        cost(ab, 0, 0.08);
      }
    }

    const X = new Array(7);
    for (let k = 0; k < 7; ++k) X[k] = vector(start[k]);

    const trajectory = new Array(N + 1);
    trajectory[0] = X.map(a => a.slice());

    const lossEnd = lossStart + lossDuration;

    function consumedLoss(t) {
      return clip(t - lossStart, 0, lossDuration);
    }

    function lossMask(t) {
      return t > lossStart && t < lossEnd ? 1 : 0;
    }

    for (let i = 1; i <= N; ++i) {
      const left = f[i - 1] * T;
      const duration = (f[i] - f[i - 1]) * T;
      const steps = max(1, Math.ceil(duration / 0.165));
      const h = duration / steps;
      const half = 0.5 * h;
      const hh = 0.5 * h * h;
      const qi = 2 * i - 1;
      const bi = qi + 1;

      let v = R[i - 1][2];
      let u = R[i - 1][3];
      let a = R[i - 1][4];
      let r = R[i - 1][5];
      let m = R[i - 1][6];

      for (let k = 0; k < steps; ++k) {
        const ta = left + k * h;
        const tb = ta + h;
        const tm = ta + half;
        const z = (k + 0.5) / steps;
        const iz = 1 - z;

        const throttle = U[i - 1] * iz + U[i] * z;
        const gimbal = B[i - 1] * iz + B[i] * z;

        const lost = consumedLoss(tb) - consumedLoss(ta);
        const active = clip(1 - lost / h, 0, 1);
        const dActive = lossDuration > 0
          ? (lost - tb * lossMask(tb) + ta * lossMask(ta)) / (h * T)
          : 0;

        const power = throttle * active;
        const wind = forecast(tm);
        const w = wind[0];
        const dwTime = wind[1] * tm / T;

        const F0 = field(v, u, a, r, m, power, gimbal, w, 0);

        const vm = v + half * F0[0];
        const um = u + half * F0[1];
        const am = a + half * r + 0.125 * h * h * F0[2];
        const rm = r + half * F0[2];
        const mm = m - FLOW * power * half;

        const F = field(vm, um, am, rm, mm, power, gimbal, w, 0);

        const Xx = X[0];
        const Xy = X[1];
        const Xv = X[2];
        const Xu = X[3];
        const Xa = X[4];
        const Xr = X[5];
        const Xm = X[6];

        for (let j = 0; j <= n; ++j) {
          const constant = j === n;
          const time = j === 0;
          const dh = time ? h / T : 0;

          const ev = Xv[j] - (constant ? v : 0);
          const eu = Xu[j] - (constant ? u : 0);
          const ea = Xa[j] - (constant ? a : 0);
          const er = Xr[j] - (constant ? r : 0);
          const em = Xm[j] - (constant ? m : 0);

          let dq = 0;
          let db = 0;

          if (j === qi) dq = z;
          else if (i > 1 && j === qi - 2) dq = iz;

          if (j === bi) db = z;
          else if (i > 1 && j === bi - 2) db = iz;

          const dp = active * dq + (time ? throttle * dActive : 0);
          const dw = time ? dwTime : 0;

          const ex0 = dotForce(F0[3], ev, eu, ea, er, em, dp, db, dw);
          const ey0 = dotForce(F0[4], ev, eu, ea, er, em, dp, db, dw);
          const et0 = dotForce(F0[5], ev, eu, ea, er, em, dp, db, dw);

          const evm = ev + half * ex0 + 0.5 * dh * F0[0];
          const eum = eu + half * ey0 + 0.5 * dh * F0[1];
          const eam = ea + half * er + 0.5 * dh * r +
                      0.125 * h * h * et0 + 0.25 * h * dh * F0[2];
          const erm = er + half * et0 + 0.5 * dh * F0[2];
          const emm = em - 0.5 * FLOW * (h * dp + dh * power);

          const ex = dotForce(F[3], evm, eum, eam, erm, emm, dp, db, dw) +
                     (constant ? F[0] : 0);

          const ey = dotForce(F[4], evm, eum, eam, erm, emm, dp, db, dw) +
                     (constant ? F[1] : 0);

          const et = dotForce(F[5], evm, eum, eam, erm, emm, dp, db, dw) +
                     (constant ? F[2] : 0);

          Xx[j] += h * Xv[j] + hh * ex + dh * (v + h * F[0]);
          Xy[j] += h * Xu[j] + hh * ey + dh * (u + h * F[1]);
          Xa[j] += h * Xr[j] + hh * et + dh * (r + h * F[2]);

          Xv[j] += h * ex + dh * F[0];
          Xu[j] += h * ey + dh * F[1];
          Xr[j] += h * et + dh * F[2];

          Xm[j] -= FLOW * (h * (dp + (constant ? power : 0)) +
                            dh * power);
        }

        a += h * r + hh * F[2];
        v += h * F[0];
        u += h * F[1];
        r += h * F[2];
        m -= FLOW * h * power;
      }

      trajectory[i] = X.map(row => row.slice());

      cost(X[4], 0, 2.65 * duration);
      cost(X[5], 0, 0.46 * duration);

      const remaining = T * (1 - f[i]);

      // Preserve room for the final descent and avoid an earlier
      // downward crossing while finishing the lateral maneuver.
      if (i < N && i >= 0.30 * N &&
          ((N - i) % 2 === 1 || i === N - 1)) {
        const clearance = X[1].slice();
        const floor = 1.48 * remaining + 0.115 * remaining * remaining;

        clearance[n] -= floor;
        clearance[0] -= (1.48 + 0.23 * remaining) * (1 - f[i]);

        bound(clearance, 0.42);
      }

      // Conservative linearized clearance of the two ends of the
      // body from the right face of the tower.
      if (i < N && R[i][1] < 85 && R[i][0] < 13 &&
          (i % 2 === 0 || i === N - 1)) {
        const refAngle = R[i][4];
        const ca = cos(refAngle);
        const sa = sin(refAngle);

        for (let end = 0; end < 2; ++end) {
          const length = end === 0 ? -16 : 24;
          const clearance = X[0].slice();

          for (let j = 0; j <= n; ++j) {
            clearance[j] += length * ca * X[4][j];
          }

          clearance[n] += 10 + length * (sa - ca * refAngle);
          bound(clearance, 0.16);
        }
      }
    }

    // Terminal residuals are scaled by the accuracy needed at catch.
    const pin = X[0].slice();
    const refAngle = R[N][4];
    const ca = cos(refAngle);
    const sa = sin(refAngle);

    for (let j = 0; j <= n; ++j) {
      pin[j] += 17 * ca * X[4][j];
    }
    pin[n] += 17 * (sa - ca * refAngle);

    const pinHeight = X[1].slice();
    for (let j = 0; j <= n; ++j) {
      pinHeight[j] -= 17 * sa * X[4][j];
    }
    pinHeight[n] += 17 * (ca - 1 + sa * refAngle);

    cost(pin, 0, 1.9);
    cost(pinHeight, 0, 115);
    cost(X[2], 0, 13.7);
    cost(X[3], -1.82, 45);
    cost(X[4], 0, 5900);
    cost(X[5], 0, 6000);

    const change = solveQP(H, rhs, rows, n);

    const newT = clip(T + change[0], lowerTime, upperTime);
    const newU = zeros(N + 1);
    const newB = zeros(N + 1);
    const newR = new Array(N + 1);

    newU[0] = U[0];
    newB[0] = B[0];
    newR[0] = start.slice();

    for (let i = 1; i <= N; ++i) {
      const dt = (f[i] - f[i - 1]) * newT;
      const qi = 2 * i - 1;

      newU[i] = move(
        newU[i - 1], clip(U[i] + change[qi], MIN, 1), dt
      );

      newB[i] = move(
        newB[i - 1], clip(B[i] + change[qi + 1], -1, 1), DRATE * dt
      );

      const s = zeros(7);
      const tr = trajectory[i];

      for (let k = 0; k < 7; ++k) {
        let value = tr[k][n];

        for (let j = 0; j < n; ++j) {
          value += tr[k][j] * change[j];
        }

        s[k] = value;
      }

      s[2] = clip(s[2], -95, 95);
      s[3] = clip(s[3], -150, 100);
      s[4] = clip(s[4], -1.15, 1.15);
      s[5] = clip(s[5], -0.95, 0.95);
      s[6] = clip(s[6], DRY, start[6]);

      newR[i] = s;
    }

    return { T: newT, f, U: newU, B: newB, R: newR };
  }

  function terminalCommand(o, start, height) {
    const v = start[2];
    const u = start[3];
    const a = start[4];
    const r = start[5];
    const mass = start[6];
    const b = o.gimbal / DMAX;

    const coast = field(v, u, a, r, mass, 0, b, state[6], 0);
    const down = max(0, -u);
    const goal = 1.82;

    const desiredAcceleration = clip(
      (down * down - goal * goal) / (2 * max(height, 0.045)),
      -1.6, 11
    );

    const thrustFactor = FMAX / mass;
    const throttle = clip(
      (desiredAcceleration - coast[1]) /
      (thrustFactor * max(0.75, cos(a + o.gimbal))),
      MIN, 1
    );

    const time = clip(height / max(1, down), 0.055, 0.45);
    const angularAcceleration = clip(
      -0.85 * r / time - 0.40 * a,
      -0.27, 0.27
    );

    const available = 16 * thrustFactor *
                      max(MIN, o.throttle) / 135;

    const gimbal = Math.asin(clip(
      (coast[2] - angularAcceleration) / available,
      -sin(DMAX), sin(DMAX)
    ));

    return { throttle, gimbal, ignite: !o.lit };
  }

  return function step(obs) {
    estimate(obs);

    const start = [
      state[0], state[1], state[2], state[3],
      state[4], state[5], DRY + obs.fuel
    ];

    const height = start[1] + 17 * (cos(start[4]) - 1);
    let command;

    if (height < 0.43 && start[3] < -0.65) {
      command = terminalCommand(obs, start, height);
    } else {
      let p = initialPlan(obs, start);

      p = improve(p, obs, start);
      p = improve(p, obs, start);

      plan = p;

      // Sample the optimized actuator trajectory one control period
      // ahead, including the initial ignition throttle jump.
      const targetTime = min(CONTROL, p.T);
      let i = 1;
      const N = p.U.length - 1;

      while (i < N && p.f[i] * p.T < targetTime) ++i;

      const t0 = p.f[i - 1] * p.T;
      const t1 = p.f[i] * p.T;
      const fraction = clip(
        (targetTime - t0) / max(1e-8, t1 - t0), 0, 1
      );

      const throttle = p.U[i - 1] +
                       fraction * (p.U[i] - p.U[i - 1]);

      const gimbal = DMAX * (
        p.B[i - 1] + fraction * (p.B[i] - p.B[i - 1])
      );

      command = {
        throttle: clip(throttle, MIN, 1),
        gimbal: clip(gimbal, -DMAX, DMAX),
        ignite: !obs.lit
      };
    }

    previous = {
      fuel: obs.fuel,
      lit: obs.lit,
      throttle: obs.throttle,
      gimbal: obs.gimbal
    };

    previousCommand = command;
    return command;
  };
}
