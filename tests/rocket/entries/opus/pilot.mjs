export function createPilot(mission) {
  const G = mission.g, TM = mission.thrustMax, VE = mission.isp * mission.g0, DRY = mission.dryMass;
  const K2 = mission.gyration2, KA = mission.dragAxial, KN = mission.dragLateral, PC = mission.pressureAbove;
  const DA = mission.angularDamping, LE = mission.engineBelow, PIN = mission.pinAbove, ARM = mission.armHeight;
  const GM = mission.gimbalMax, GR = mission.gimbalRate, TR = mission.throttleRate, TMIN = mission.throttleMin;
  const DT = mission.dt, SD = mission.dt * mission.controlEvery;
  const TAU = 1.5, EW = Math.exp(-SD / TAU);
  const AF = 5.5, VF = 1.8, SMIN = 0.8, AU = 8, AH = 8, KH = 1.2, D0 = AH / (KH * KH);
  const AR = 460, NMAX = 120;
  const abs = Math.abs, sqrt = Math.sqrt, sin = Math.sin, cos = Math.cos, exp = Math.exp;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  // ---------- estimator ----------
  const uT = [0, 0, 0], uD = [0, 0, 0], uM = [1, 1, 1];
  const RN = [mission.noise.x, mission.noise.y, mission.noise.vx, mission.noise.vy, mission.noise.angle, mission.noise.omega]
    .map((v) => v * v);
  const EPS = [0, 0, 0.1, 0.1, 0.002, 0.002, 1.5];

  function makeFilter(z, sg) {
    const P = new Float64Array(64);
    for (let i = 0; i < 6; i++) P[i * 9] = RN[i];
    P[54] = 14; P[55] = 9; P[62] = 9; P[63] = 9;
    return { s: [z[0], z[1], z[2], z[3], z[4], z[5], sg * 13, sg * 13], P: P, L: 0 };
  }

  function prop(s) {
    let x = s[0], y = s[1], vx = s[2], vy = s[3], th = s[4], om = s[5];
    const w = s[6], ws = s[7];
    for (let i = 0; i < 3; i++) {
      const sn = sin(th), cs = cos(th), rx = vx - w;
      const al = rx * sn + vy * cs, ac = rx * cs - vy * sn + PC * om;
      const dA = -KA * al * abs(al), dC = -KN * ac * abs(ac);
      const T = uT[i], d = uD[i], m = uM[i];
      const ax = (T * sin(th + d) + dA * sn + dC * cs) / m;
      const ay = (T * cos(th + d) + dA * cs - dC * sn) / m - G;
      const aa = (-T * LE * sin(d) + PC * dC - DA * om) / (m * K2);
      x += vx * DT + ax * DT * DT / 2;
      y += vy * DT + ay * DT * DT / 2;
      th += om * DT + aa * DT * DT / 2;
      vx += ax * DT; vy += ay * DT; om += aa * DT;
    }
    return [x, y, vx, vy, th, om, ws + (w - ws) * EW, ws];
  }

  const Fm = new Float64Array(64), FP = new Float64Array(64);
  function ekf(f, z) {
    const base = prop(f.s);
    Fm.fill(0);
    Fm[0] = 1; Fm[9] = 1;
    for (let j = 2; j < 7; j++) {
      const a = f.s.slice(), b = f.s.slice();
      a[j] += EPS[j]; b[j] -= EPS[j];
      const pa = prop(a), pb = prop(b);
      for (let i = 0; i < 8; i++) Fm[i * 8 + j] = (pa[i] - pb[i]) / (2 * EPS[j]);
    }
    Fm[55] = 1 - EW; Fm[63] = 1;
    const P = f.P;
    for (let i = 0; i < 8; i++) {
      for (let j = 0; j < 8; j++) {
        let q = 0;
        for (let k = 0; k < 8; k++) q += Fm[i * 8 + k] * P[k * 8 + j];
        FP[i * 8 + j] = q;
      }
    }
    for (let i = 0; i < 8; i++) {
      for (let j = i; j < 8; j++) {
        let q = 0;
        for (let k = 0; k < 8; k++) q += FP[i * 8 + k] * Fm[j * 8 + k];
        P[i * 8 + j] = q; P[j * 8 + i] = q;
      }
    }
    const sg = clamp(0.16 * abs(base[7]), 1.2, 3);
    P[0] += 1e-6; P[9] += 1e-6; P[18] += 1e-5; P[27] += 1e-5; P[36] += 1e-8; P[45] += 1e-7;
    P[54] += sg * sg * (1 - EW * EW); P[63] += 1e-4;
    f.s = base;
    update(f, z);
  }

  function update(f, z) {
    const P = f.P, s = f.s, K = [0, 0, 0, 0, 0, 0, 0, 0], row = [0, 0, 0, 0, 0, 0, 0, 0];
    for (let c = 0; c < 6; c++) {
      const S = P[c * 9] + RN[c], nu = z[c] - s[c];
      for (let i = 0; i < 8; i++) { row[i] = P[c * 8 + i]; K[i] = row[i] / S; }
      for (let i = 0; i < 8; i++) {
        s[i] += K[i] * nu;
        for (let j = 0; j < 8; j++) P[i * 8 + j] -= K[i] * row[j];
      }
      f.L += -0.5 * (nu * nu / S + Math.log(S));
    }
  }

  // ---------- current situation ----------
  let E = null, now = 0, cThr = 0, cGim = 0, cLit = false, cFuel = 0, tOn = 0;
  let lossSeen = false, lossActive = false, lossTime = 0, lossRem = 0;

  // ---------- vertical law ----------
  let rS = 0, rA = 0, vSp = 0;
  function ref(h, post, hold) {
    if (post) {
      const q = VF * VF + 2 * AF * h;
      if (q > SMIN * SMIN) { rS = sqrt(q); rA = AF; } else { rS = SMIN; rA = 0; }
    } else {
      const u = AU * (-0.7 + sqrt(Math.max(0, 0.49 + 2 * (h + 2.4) / AU)));
      const v = u - 6.9;
      if (v < -1) { rS = -1; rA = 0; } else { rS = v; rA = v / (0.7 + Math.max(0, u) / AU); }
    }
    if (hold > 0) {
      const d = h - hold;
      let s, a;
      if (d < D0) { s = Math.max(-2, KH * d); a = KH * s; } else { s = sqrt(2 * AH * (d - D0 / 2)); a = AH; }
      if (s < rS) { rS = s; rA = a; }
    }
  }

  function vert(h, vy, cg, m, Tn, FyA, post, hold) {
    const s = -vy, aNow = (Tn * cg + FyA) / m - G, tl = 0.15;
    const sp = s - aNow * tl, hp = h - 0.5 * (s + sp) * tl;
    ref(hp, post, hold);
    vSp = sp;
    const a = rA + 2 * (sp - rS);
    return clamp((m * (a + G) - FyA) / (cg * TM), TMIN, 1);
  }

  // ---------- vertical prediction ----------
  const vT = new Float64Array(AR), vV = new Float64Array(AR), vM = new Float64Array(AR);
  let vn = 0;
  function vsim(mem, hold, tMax) {
    let y = E[1], vy = E[3], m = DRY + cFuel, thr = cThr, li = cLit, on = tOn, lr = lossRem;
    const off = (now - mem.t0) / SD;
    const nMax = Math.min(AR - 1, Math.ceil(tMax / SD));
    vn = 0;
    for (let n = 0; n < nMax; n++) {
      let th = 0, c = E[2] - E[6];
      if (mem.n > 0) {
        const j = clamp(Math.round(n + off), 0, mem.n - 1);
        th = mem.th[j]; c = mem.c[j];
      }
      const sn = sin(th), cs = cos(th), al = vy * cs;
      const FyA = -KA * al * abs(al) * cs + KN * c * abs(c) * sn;
      const h = y + PIN * cs - ARM;
      const post = lossSeen || (n > 0 && on > Math.max(6.5, tOn + 1));
      const tgt = vert(h, vy, cs, m, li && lr <= 0 ? thr * TM : 0, FyA, post, hold);
      if (!li && vSp >= rS - 3) { li = true; thr = TMIN; }
      let T = 0;
      if (li) {
        thr += clamp(tgt - thr, -TR * SD, TR * SD);
        T = lr > 0 ? 0 : thr * TM;
        on += SD;
        if (lr > 0) lr -= SD;
      }
      vT[n] = T; vV[n] = vy; vM[n] = m; vn = n + 1;
      const ay = (T * cs + FyA) / m - G;
      const yn = y + vy * SD + ay * SD * SD / 2;
      const hn = yn + PIN * cs - ARM;
      if (hn <= 0) {
        if (h <= 0) return n * SD;
        return (n + h / (h - hn)) * SD;
      }
      y = yn; vy += ay * SD; m = Math.max(DRY, m - T / VE * SD);
    }
    return nMax * SD;
  }

  // ---------- lateral LQ plan ----------
  const KG = new Float64Array(NMAX * 6);
  let N = 3, hp = 0.1;
  const P = new Float64Array(25), A = new Float64Array(25), PA = new Float64Array(25);
  const pv = new Float64Array(5), B = new Float64Array(5), dv = new Float64Array(5);
  const BPA = new Float64Array(5), Pd = new Float64Array(5);
  function lq(mem, Tf, hold) {
    N = clamp(Math.ceil(Tf / 0.1), 3, NMAX);
    hp = Tf / N;
    const off = (now - mem.t0) / SD, ws = E[7], dw = E[6] - E[7];
    const wind = KN * abs(ws) * ws;
    let arm, thRef;
    if (hold > 0) {
      arm = 8;
      thRef = clamp(-1.25 * wind / ((DRY + cFuel) * G), -0.2, 0.2);
    } else {
      arm = PIN;
      thRef = clamp(-0.5 * wind / Math.max(300000, vT[vn - 1]), -0.02, 0.02);
    }
    const w1 = 1 / 0.64, wv = 1 / 0.16, wt = 1 / (0.025 * 0.025), wo = 1 / (0.02 * 0.02);
    P.fill(0); pv.fill(0);
    P[0] = w1; P[2] = w1 * arm; P[10] = w1 * arm; P[12] = w1 * arm * arm + wt;
    P[6] = wv; P[18] = wo;
    pv[2] = -wt * thRef;
    const h = hp, q = h * h / 2, c3 = h * h * h / 6;
    const qt = 2.8 * h, qo = 2.8 * h, qd = 11 * h, r = 2 * h;
    A[0] = 1; A[24] = 1;
    for (let k = N - 1; k >= 0; k--) {
      const tm = (k + 0.5) * h;
      const i0 = Math.min(vn - 1, Math.floor(tm / SD));
      const T = vT[i0], vy = vV[i0], m = vM[i0], I = m * K2;
      const w = ws + dw * exp(-tm / TAU);
      const cn = mem.n > 0 ? mem.c[clamp(Math.round(tm / SD + off), 0, mem.n - 1)] : E[2] - w;
      const g2 = 2 * KN * abs(cn);
      const f11 = -g2 / m, f12 = (T + KA * vy * vy + g2 * vy) / m, f13 = -PC * g2 / m, f14 = T / m;
      const f31 = -PC * g2 / I, f32 = PC * g2 * vy / I, f33 = -(PC * PC * g2 + DA) / I, f34 = -LE * T / I;
      const e = g2 * w + KN * abs(cn) * cn;
      const g1 = e / m, g3 = PC * e / I;
      A[1] = h + q * f11; A[2] = q * f12; A[3] = q * f13; A[4] = q * f14;
      A[6] = 1 + h * f11 + q * (f11 * f11 + f13 * f31);
      A[7] = h * f12 + q * (f11 * f12 + f13 * f32);
      A[8] = h * f13 + q * (f11 * f13 + f12 + f13 * f33);
      A[9] = h * f14 + q * (f11 * f14 + f13 * f34);
      A[11] = q * f31; A[12] = 1 + q * f32; A[13] = h + q * f33; A[14] = q * f34;
      A[16] = h * f31 + q * (f31 * f11 + f33 * f31);
      A[17] = h * f32 + q * (f31 * f12 + f33 * f32);
      A[18] = 1 + h * f33 + q * (f31 * f13 + f32 + f33 * f33);
      A[19] = h * f34 + q * (f31 * f14 + f33 * f34);
      B[0] = c3 * f14; B[1] = q * f14; B[2] = c3 * f34; B[3] = q * f34; B[4] = h;
      dv[0] = q * g1; dv[1] = h * g1 + q * (f11 * g1 + f13 * g3);
      dv[2] = q * g3; dv[3] = h * g3 + q * (f31 * g1 + f33 * g3);
      let S = r, bd = 0;
      for (let i = 0; i < 5; i++) {
        const o = i * 5, p0 = P[o], p1 = P[o + 1], p2 = P[o + 2], p3 = P[o + 3], p4 = P[o + 4];
        for (let j = 0; j < 5; j++) {
          PA[o + j] = p0 * A[j] + p1 * A[5 + j] + p2 * A[10 + j] + p3 * A[15 + j] + p4 * A[20 + j];
        }
        Pd[i] = p0 * dv[0] + p1 * dv[1] + p2 * dv[2] + p3 * dv[3] + pv[i];
        S += B[i] * (p0 * B[0] + p1 * B[1] + p2 * B[2] + p3 * B[3] + p4 * B[4]);
        bd += B[i] * Pd[i];
      }
      const kb = k * 6;
      for (let j = 0; j < 5; j++) {
        BPA[j] = B[0] * PA[j] + B[1] * PA[5 + j] + B[2] * PA[10 + j] + B[3] * PA[15 + j] + B[4] * PA[20 + j];
        KG[kb + j] = BPA[j] / S;
      }
      KG[kb + 5] = bd / S;
      for (let i = 0; i < 5; i++) {
        const a0 = A[i], a1 = A[5 + i], a2 = A[10 + i], a3 = A[15 + i], a4 = A[20 + i];
        for (let j = i; j < 5; j++) {
          const v = a0 * PA[j] + a1 * PA[5 + j] + a2 * PA[10 + j] + a3 * PA[15 + j] + a4 * PA[20 + j] - BPA[i] * BPA[j] / S;
          P[i * 5 + j] = v; P[j * 5 + i] = v;
        }
        pv[i] = a0 * Pd[0] + a1 * Pd[1] + a2 * Pd[2] + a3 * Pd[3] + a4 * Pd[4] - BPA[i] * bd / S;
      }
      P[12] += qt; P[18] += qo; P[24] += qd;
    }
  }

  // ---------- full nonlinear prediction; its first step is the command ----------
  let oThr = 0.4, oGim = 0, oIgn = false, okTight = false, okLoose = false;
  function roll(mem, Tf, hold) {
    let x = E[0], y = E[1], vx = E[2], vy = E[3], th = E[4], om = E[5];
    let m = DRY + cFuel, thr = cThr, gim = cGim, li = cLit, on = tOn, lr = lossRem;
    const ws = E[7], dw = E[6] - E[7];
    const nMax = Math.min(AR - 1, Math.ceil((Tf + (hold > 0 ? 0 : 2)) / SD) + 1);
    okTight = false; okLoose = false;
    let cnt = 0;
    for (let n = 0; n < nMax; n++) {
      const t = n * SD, w = ws + dw * exp(-t / TAU);
      const sn = sin(th), cs = cos(th), rx = vx - w;
      const al = rx * sn + vy * cs, ac = rx * cs - vy * sn + PC * om;
      const dA = -KA * al * abs(al), dC = -KN * ac * abs(ac);
      mem.th[n] = th; mem.c[n] = ac; cnt = n + 1;
      const h = y + PIN * cs - ARM, I = m * K2;
      const post = lossSeen || (n > 0 && on > Math.max(6.5, tOn + 1));
      const FyA = dA * cs - dC * sn;
      const tgt = vert(h, vy, cos(th + gim), m, li && lr <= 0 ? thr * TM : 0, FyA, post, hold);
      let ign = false;
      if (!li && vSp >= rS - 3) { li = true; thr = TMIN; ign = true; }
      let T = 0;
      if (li) {
        thr += clamp(tgt - thr, -TR * SD, TR * SD);
        T = lr > 0 ? 0 : thr * TM;
        on += SD;
        if (lr > 0) lr -= SD;
      }
      const kb = Math.min(N - 1, Math.floor((t + 1e-9) / hp)) * 6;
      const u = clamp(-(KG[kb] * x + KG[kb + 1] * vx + KG[kb + 2] * th + KG[kb + 3] * om + KG[kb + 4] * gim + KG[kb + 5]), -GR, GR);
      let gt = gim + u * SD;
      if (T > 0) {
        const lim = clamp(0.22 + 0.0009 * h, 0.2, 0.35);
        const b = I / (LE * T), bs = PC * dC / (LE * T);
        const lo = bs - b * (4 * (lim - th) - 3.2 * om);
        const hi = bs - b * (4 * (-lim - th) - 3.2 * om);
        gt = Math.max(lo, Math.min(hi, gt));
      }
      gt = clamp(gt, -GM, GM);
      if (n === 0) { oThr = tgt; oGim = gt; oIgn = ign; }
      gim += clamp(gt - gim, -GR * SD, GR * SD);
      const ax = (T * sin(th + gim) + dA * sn + dC * cs) / m;
      const ay = (T * cos(th + gim) + FyA) / m - G;
      const aa = (-T * LE * sin(gim) + PC * dC - DA * om) / I;
      x += vx * SD + ax * SD * SD / 2;
      y += vy * SD + ay * SD * SD / 2;
      th += om * SD + aa * SD * SD / 2;
      vx += ax * SD; vy += ay * SD; om += aa * SD;
      m = Math.max(DRY, m - T / VE * SD);
      const hn = y + PIN * cos(th) - ARM;
      if (hn <= 0) {
        const back = h > 0 ? (1 - h / (h - hn)) * SD : 0;
        const thc = th - om * back, vxc = vx - ax * back, omc = om - aa * back;
        const xp = abs(x - vx * back + PIN * sin(thc));
        const sc = -(vy - ay * back);
        okTight = xp <= 1.7 && abs(vxc) <= 0.9 && abs(thc) <= 0.05 && abs(omc) <= 0.045 && sc <= 2.8;
        okLoose = xp <= 2.5 && abs(vxc) <= 1.25 && abs(thc) <= 0.062 && abs(omc) <= 0.06;
        break;
      }
    }
    mem.n = cnt; mem.t0 = now;
  }

  function newMem() { return { n: 0, t0: 0, th: new Float64Array(AR), c: new Float64Array(AR) }; }
  const memR = newMem(), memH = newMem();

  function plan(mem, hold) {
    const reps = mem.n === 0 ? 3 : 1;
    for (let i = 0; i < reps; i++) {
      let Tf;
      if (hold > 0) Tf = vsim(mem, hold, clamp(2 * sqrt(abs(E[0]) / 1.2), 5, 13));
      else Tf = vsim(mem, 0, 20);
      Tf = Math.max(0.1, Tf);
      lq(mem, Tf, hold);
      roll(mem, Tf, hold);
    }
  }

  // ---------- main ----------
  let fa = null, fb = null, prev = null;
  let holding = false, holdAlt = 0, bad = 0, good = 0;

  function observe(obs) {
    const z = [obs.x, obs.y, obs.vx, obs.vy, obs.angle, obs.omega];
    if (prev) {
      let thr = prev.thr, gim = prev.gim, fuel = prev.fuel, used = 0;
      for (let i = 0; i < 3; i++) {
        gim += clamp(prev.cg - gim, -GR * DT, GR * DT);
        if (prev.lit) thr += clamp(prev.ct - thr, -TR * DT, TR * DT);
        uD[i] = gim;
        uT[i] = prev.lit ? thr * TM : 0;
        uM[i] = DRY + fuel;
        const df = uT[i] / VE * DT;
        used += df; fuel -= df;
      }
      if (prev.lit && used > 0) {
        const ratio = clamp((prev.fuel - obs.fuel) / used, 0, 1.2);
        for (let i = 0; i < 3; i++) uT[i] *= ratio;
        tOn += SD;
        if (ratio < 0.97) {
          lossSeen = true;
          lossTime += (1 - ratio) * SD;
          lossActive = !(lossActive && ratio > 0.02);
        } else {
          lossActive = false;
        }
      }
      if (fa) ekf(fa, z);
      if (fb) ekf(fb, z);
    } else {
      fa = makeFilter(z, 1);
      fb = makeFilter(z, -1);
    }
    lossRem = lossActive ? Math.max(0.05, 0.5 - lossTime) : 0;
    if (fa && fb) {
      const d = fa.L - fb.L;
      if (d > 15) fb = null;
      else if (d < -15) fa = null;
      if (fa && fb) {
        const p = 1 / (1 + exp(-d));
        E = fa.s.map((v, i) => p * v + (1 - p) * fb.s[i]);
      }
    }
    if (!fb) E = fa.s.slice();
    else if (!fa) E = fb.s.slice();
  }

  function decide() {
    plan(memR, 0);
    const allow = now < 42 && cFuel > 900;
    if (!holding) {
      if (!okLoose && allow && now > 0.6 && lossRem <= 0) bad++;
      else bad = 0;
      if (bad >= 4) {
        const h = E[1] + PIN * cos(E[4]) - ARM, s = Math.max(0, -E[3]);
        const sd = s <= AH / KH ? s / KH : s * s / (2 * AH) + D0 / 2;
        const alt = Math.min(20, h - sd - 0.5);
        if (alt >= 2) {
          holding = true; holdAlt = alt; good = 0; memH.n = 0;
        }
        bad = 0;
      }
    } else {
      if (okTight) good++;
      else good = 0;
      if (good >= 3 || !allow) { holding = false; bad = 0; }
    }
    if (holding) plan(memH, holdAlt);
  }

  return function step(obs) {
    now = obs.t; cThr = obs.throttle; cGim = obs.gimbal; cLit = obs.lit; cFuel = obs.fuel;
    let thr, gim, ign;
    try {
      observe(obs);
      decide();
      thr = oThr; gim = oGim; ign = oIgn && !obs.lit;
    } catch (e) {
      thr = NaN;
    }
    if (!Number.isFinite(thr) || !Number.isFinite(gim)) {
      // simple fallback law
      const h = obs.y + PIN - ARM, m = DRY + obs.fuel;
      ref(h, lossSeen, 0);
      thr = clamp(m * (G + rA + 2 * (-obs.vy - rS)) / TM, TMIN, 1);
      if (!Number.isFinite(thr)) thr = 0.6;
      const thd = clamp(-(0.012 * obs.x + 0.06 * obs.vx), -0.2, 0.2);
      gim = clamp(1.8 * (obs.angle - thd) + 1.5 * obs.omega, -GM, GM);
      ign = !obs.lit && -obs.vy >= rS - 4;
      memR.n = 0; memH.n = 0;
    }
    prev = {
      thr: obs.lit ? obs.throttle : (ign ? TMIN : 0),
      gim: obs.gimbal, fuel: obs.fuel, lit: obs.lit || ign, ct: thr, cg: gim
    };
    return { throttle: thr, gimbal: gim, ignite: ign };
  };
}
