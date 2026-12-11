/** PRNG deterministico (mulberry32): a mesma semente gera a mesma pista para todos. */
export class Rng {
  private s: number;
  constructor(seed: number) { this.s = seed >>> 0; }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(lo: number, hi: number): number { return lo + (hi - lo) * this.next(); }
  int(lo: number, hiInclusive: number): number { return Math.floor(this.range(lo, hiInclusive + 1)); }
  pick<T>(items: readonly T[]): T { return items[this.int(0, items.length - 1)] as T; }
  chance(p: number): boolean { return this.next() < p; }
}
