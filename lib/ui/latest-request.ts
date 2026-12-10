/** Generates monotonically increasing tokens to discard out-of-order responses. */
export function createLatestRequestGuard() {
  let sequence = 0;
  return {
    next: () => ++sequence,
    isCurrent: (candidate: number) => candidate === sequence,
    invalidate: () => { sequence += 1; },
  };
}
