export function control(state) {
  const evKw = state.evConnected ? Math.min(state.evMaxKw, state.evRemainingKwh) : 0;
  return { batteryKw: 0, evKw };
}
