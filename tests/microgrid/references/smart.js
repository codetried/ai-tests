export function control(state) {
  const {
    loadKw, solarKw, socKwh, capacityKwh, maxRateKw, maxGridKw,
    pricePerKwh, futurePrices, evConnected, evRemainingKwh, evHoursLeft, evMaxKw,
  } = state;
  const eff = 0.9;
  const baseNet = loadKw - solarKw;
  const headroom = Math.max(0, maxGridKw - baseNet - 0.1);
  const avgFuture = futurePrices.reduce((a, b) => a + b, 0) / Math.max(1, futurePrices.length);

  // Pace EV safely while meeting departure deadline.
  let evKw = 0;
  if (evConnected && evRemainingKwh > 0) {
    const neededNow = evHoursLeft <= 1 ? evRemainingKwh : evRemainingKwh / Math.max(1, evHoursLeft - 1);
    const desired = pricePerKwh <= avgFuture * 0.9 ? evMaxKw : neededNow;
    evKw = Math.min(evMaxKw, evRemainingKwh, desired, Math.max(0, headroom));
  }

  // Reserve battery discharge for peak hours or to prevent grid cap blackout.
  let batteryKw = 0;
  const netWithEv = baseNet + evKw;
  const maxDis = Math.min(maxRateKw, socKwh * eff);
  const maxChg = Math.min(maxRateKw, (capacityKwh - socKwh) / eff);

  if (netWithEv > maxGridKw - 0.2) {
    const neededDis = netWithEv - (maxGridKw - 0.5);
    batteryKw = -Math.min(maxDis, neededDis);
  } else if (pricePerKwh >= avgFuture * 1.15 && netWithEv > 0) {
    batteryKw = -Math.min(maxDis, netWithEv);
  } else if (solarKw > loadKw + evKw) {
    batteryKw = Math.min(maxChg, solarKw - loadKw - evKw);
  } else if (pricePerKwh <= avgFuture * 0.8) {
    const spare = Math.max(0, maxGridKw - 0.5 - netWithEv);
    batteryKw = Math.min(maxChg, spare);
  }

  // Guarantee EV deadline by discharging battery if needed within grid cap.
  if (evConnected && evRemainingKwh > 0 && evHoursLeft <= Math.ceil(evRemainingKwh / evMaxKw)) {
    const minEv = Math.min(evMaxKw, evRemainingKwh);
    if (evKw < minEv) {
      const extraEv = minEv - evKw;
      const canCover = Math.min(maxDis, Math.max(0, baseNet + evKw + extraEv - (maxGridKw - 0.3)));
      if (baseNet + evKw + extraEv - canCover <= maxGridKw - 0.1) {
        evKw += extraEv;
        if (canCover > 0) batteryKw = -canCover;
      }
    }
  }

  return { batteryKw, evKw };
}
