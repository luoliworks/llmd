function mulberry32(seed) {
  let a = seed >>> 0;
  return function nextRandom() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Create a random number generator.
 * Deterministic Mulberry32 is enabled only when debugMode is true and seed is provided.
 */
export function createRng({ debugMode = false, seed = null } = {}) {
  const useSeed = Boolean(debugMode && seed !== null && seed !== undefined);
  const numericSeed = useSeed ? Number(seed) : null;
  const prng = useSeed && Number.isFinite(numericSeed) ? mulberry32(numericSeed) : null;
  const trace = [];

  function next(label = "float") {
    const val = prng ? prng() : Math.random();
    if (debugMode) {
      trace.push({ label, value: Number(val.toFixed(6)) });
    }
    return val;
  }

  function int(min, max, label = "int") {
    const lo = Math.ceil(min);
    const hi = Math.floor(max);
    const val = Math.floor(next(label) * (hi - lo + 1)) + lo;
    return val;
  }

  function d20(label = "d20") {
    return int(1, 20, label);
  }

  function range(min, max, label = "range") {
    return min + next(label) * (max - min);
  }

  function getTrace() {
    return trace.slice();
  }

  return {
    seeded: Boolean(prng),
    seed: prng ? numericSeed : null,
    next,
    int,
    d20,
    range,
    getTrace,
  };
}
