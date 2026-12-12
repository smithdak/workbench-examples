export interface SeededRng {
  readonly seed: number
  nextFloat(): number
  int(min: number, max: number): number
  bool(probability?: number): boolean
  pick<T>(items: readonly T[]): T
  array<T>(gen: () => T, minLen: number, maxLen: number): T[]
}

/**
 * Deterministic Mulberry32 PRNG so fuzzed histories are 100% reproducible by seed.
 */
export function createRng(seed: number): SeededRng {
  let state = seed >>> 0 || 1

  function nextFloat(): number {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  function int(min: number, max: number): number {
    if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) {
      throw new Error(`Invalid integer bounds: [${min}, ${max}]`)
    }
    return min + Math.floor(nextFloat() * (max - min + 1))
  }

  function bool(probability = 0.5): boolean {
    return nextFloat() < probability
  }

  function pick<T>(items: readonly T[]): T {
    if (items.length === 0) {
      throw new Error('Cannot pick from an empty array')
    }
    return items[int(0, items.length - 1)] as T
  }

  function array<T>(gen: () => T, minLen: number, maxLen: number): T[] {
    const len = int(minLen, maxLen)
    const out: T[] = []
    for (let i = 0; i < len; i += 1) {
      out.push(gen())
    }
    return out
  }

  return {
    seed: seed >>> 0,
    nextFloat,
    int,
    bool,
    pick,
    array,
  }
}
