export function dispatch(state) {
  const { carCapacity, cars, waiting } = state;
  const claimed = new Set();
  return cars.map(car => {
    if (car.stalledTicks > 0) return 0;
    if (car.passengers.length > 0) {
      let best = car.passengers[0];
      let bestScore = -1;
      for (const p of car.passengers) {
        const dist = Math.abs(p.dest - car.floor);
        const s = (p.vip ? 2.5 : 1) / (dist + 0.5);
        if (s > bestScore) { bestScore = s; best = p; }
      }
      return best.dest > car.floor ? 1 : best.dest < car.floor ? -1 : 0;
    }
    if (car.passengers.length >= carCapacity || waiting.length === 0) return 0;
    let pick = null;
    let pickScore = -Infinity;
    for (const w of waiting) {
      const dist = Math.abs(w.from - car.floor);
      const taken = claimed.has(w.id) ? 0.25 : 1;
      const urgency = (w.vip ? 2.2 : 1) * (1 + w.waited * 0.08) * taken / (dist + 1);
      if (urgency > pickScore) { pickScore = urgency; pick = w; }
    }
    if (!pick) return 0;
    claimed.add(pick.id);
    return pick.from > car.floor ? 1 : pick.from < car.floor ? -1 : 0;
  });
}
