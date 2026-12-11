import { planBosses, type BossPlan, type BossSpec } from './boss';
import { Rng } from './rng';

export type EntityKind = 'rock' | 'log' | 'branch' | 'fence' | 'mud' | 'coin' | 'heart' | 'star' | 'turbo';
export const HAZARDS: ReadonlySet<EntityKind> = new Set(['rock', 'log', 'branch', 'fence']);
export const SOFT_HAZARDS: ReadonlySet<EntityKind> = new Set(['mud']);
export const PICKUPS: ReadonlySet<EntityKind> = new Set(['coin', 'heart', 'star']);

export interface Entity {
  readonly id: number;
  readonly group: number;   // pecas do mesmo obstaculo (ex.: duas metades de cerca) contam como um
  readonly kind: EntityKind;
  readonly z: number;       // distancia na pista (m)
  readonly x0: number;      // extensao lateral 0..1
  readonly x1: number;
  readonly yMin: number;    // altura (m) acima do chao
  readonly yMax: number;
  readonly depth: number;   // profundidade (m)
}

export interface TrackConfig {
  readonly length: number;
  readonly seed: number;
  readonly leadIn: number;      // distancia livre no inicio
  readonly leadOut: number;     // distancia livre antes do castelo
  readonly gapStart: number;    // espacamento entre padroes no inicio (m)
  readonly gapEnd: number;      // ... e no fim
  readonly fenceGapBonus: number;   // largura extra (0..1 da pista) da passagem das cercas
  readonly weights: Readonly<Record<'rock' | 'log' | 'branch' | 'fence' | 'mud', number>>; // multiplicadores de frequencia
  readonly heartEvery: number;  // distancia minima entre coracoes (m)
  readonly starEvery: number;   // ... entre estrelas
  readonly coinChance: number;  // chance de uma fileira de moedas entre dois obstaculos
  readonly bossPlan: BossPlan | null; // encontros com chefes (null = sem chefes)
}

export const DEFAULT_TRACK: TrackConfig = {
  length: 1300, seed: 1, leadIn: 70, leadOut: 60, gapStart: 30, gapEnd: 17, fenceGapBonus: 0,
  weights: { rock: 1, log: 1, branch: 1, fence: 1, mud: 1 }, heartEvery: 330, starEvery: 420, coinChance: 0.55, bossPlan: null,
};

export interface Track {
  readonly entities: readonly Entity[];   // ordenadas por z
  readonly groupEnd: ReadonlyMap<number, number>; // z em que o grupo ja passou
  readonly config: TrackConfig;
  readonly bosses: readonly BossSpec[];  // encontros, em ordem de z
}

type Builder = { push: (e: Omit<Entity, 'id' | 'group'>, group?: number) => number; newGroup: () => number };

const DIM = {
  rock: { yMin: 0, yMax: 0.7, depth: 1.2, w: 0.1 },
  log: { yMin: 0, yMax: 0.55, depth: 1.0 },
  branch: { yMin: 0.85, yMax: 2.4, depth: 1.0 },
  fence: { yMin: 0, yMax: 2.5, depth: 0.8 },
  mud: { yMin: 0, yMax: 0.1, depth: 3.0 },
};

export function generateTrack(partial: Partial<TrackConfig> = {}): Track {
  const config = { ...DEFAULT_TRACK, ...partial };
  const rng = new Rng(config.seed);
  // chefes usam um gerador proprio: a pista sem chefes continua identica a original
  const bosses = config.bossPlan ? planBosses(config.length, config.leadOut, config.bossPlan, new Rng(config.seed + 7919)) : [];
  const inBossZone = (zz: number) => bosses.some((bs) => zz > bs.z - 78 && zz < bs.z + 22);
  const entities: Entity[] = [];
  const groupEnd = new Map<number, number>();
  let nextId = 0;
  let nextGroup = 0;

  const b: Builder = {
    newGroup: () => nextGroup++,
    push: (e, group) => {
      const g = group ?? nextGroup++;
      const ent: Entity = { ...e, id: nextId++, group: g };
      entities.push(ent);
      groupEnd.set(g, Math.max(groupEnd.get(g) ?? -Infinity, ent.z + ent.depth / 2));
      return g;
    },
  };

  const lane = (w: number) => rng.range(w / 2 + 0.04, 1 - w / 2 - 0.04);
  const span = (center: number, w: number) => ({ x0: center - w / 2, x1: center + w / 2 });

  const coinLine = (z: number, x: number, n: number, air: boolean) => {
    for (let i = 0; i < n; i++) {
      const wiggle = Math.sin(i * 0.9) * 0.05;
      const cx = Math.min(0.95, Math.max(0.05, x + wiggle));
      b.push({ kind: 'coin', z: z + i * 2.4, ...span(cx, 0.06), yMin: air ? 1.3 : 0.3, yMax: air ? 2.0 : 1.0, depth: 0.8 });
    }
  };

  const patterns = {
    rock(z: number, p: number) {
      const w = DIM.rock.w;
      const n = rng.chance(0.25 + 0.35 * p) ? 2 : 1;
      const g = b.newGroup();
      const first = lane(w);
      b.push({ kind: 'rock', z, ...span(first, w), ...pick(DIM.rock) }, g);
      if (n === 2) {
        // segunda pedra em outro ponto, deixando um corredor livre de pelo menos 0.2
        const minSep = 0.3;
        const lo = 0.09;
        const hi = 0.91;
        const canLeft = first - minSep >= lo;
        const canRight = first + minSep <= hi;
        const goLeft = canLeft && (!canRight || rng.chance(0.5));
        const second = goLeft ? rng.range(lo, first - minSep) : rng.range(first + minSep, hi);
        b.push({ kind: 'rock', z, ...span(second, w), ...pick(DIM.rock) }, g);
      }
    },
    log(z: number) {
      const w = rng.range(0.4, 0.6);
      b.push({ kind: 'log', z, ...span(lane(w), w), ...pick(DIM.log) });
    },
    branch(z: number) {
      const w = rng.range(0.45, 0.6);
      b.push({ kind: 'branch', z, ...span(lane(w), w), ...pick(DIM.branch) });
    },
    fence(z: number, p: number) {
      const gapW = Math.max(0.22, 0.34 - 0.1 * p) + config.fenceGapBonus;
      const gapC = lane(gapW);
      const g = b.newGroup();
      const lo = gapC - gapW / 2;
      const hi = gapC + gapW / 2;
      if (lo > 0.02) b.push({ kind: 'fence', z, x0: 0, x1: lo, ...pick(DIM.fence) }, g);
      if (hi < 0.98) b.push({ kind: 'fence', z, x0: hi, x1: 1, ...pick(DIM.fence) }, g);
    },
    mud(z: number) {
      const w = rng.range(0.3, 0.45);
      b.push({ kind: 'mud', z, ...span(lane(w), w), ...pick(DIM.mud) });
    },
  };

  let z = config.leadIn;
  let sinceHeart = 0;
  let sinceStar = 0;
  let sinceTurbo = 0;
  const end = config.length - config.leadOut;

  while (z < end) {
    const p = Math.min(1, z / config.length);
    const gap = config.gapStart + (config.gapEnd - config.gapStart) * p + rng.range(0, 6);
    if (inBossZone(z)) { z += gap; continue; } // area livre para o encontro

    const weights: [keyof typeof patterns, number][] = [
      ['rock', 3], ['log', 3 + 2 * p], ['branch', 1.5 + 2.5 * p], ['fence', p < 0.15 ? 0 : 1 + 2 * p], ['mud', 1.5],
    ].map(([k, w]) => [k, (w as number) * config.weights[k as keyof typeof config.weights]]) as [keyof typeof patterns, number][];
    const total = weights.reduce((a, [, w]) => a + w, 0);
    let r = rng.range(0, total);
    let chosen: keyof typeof patterns = 'rock';
    for (const [k, w] of weights) { r -= w; if (r <= 0) { chosen = k; break; } }
    patterns[chosen](z, p);

    // recompensas entre obstaculos
    const mid = z + gap / 2;
    if (rng.chance(config.coinChance)) coinLine(mid - 4, rng.range(0.15, 0.85), Math.min(rng.int(4, 7), Math.floor(gap / 4.8) + 1), rng.chance(0.3));
    sinceHeart += gap; sinceStar += gap; sinceTurbo += gap;
    if (p > 0.15 && sinceHeart > config.heartEvery && rng.chance(0.5)) {
      b.push({ kind: 'heart', z: mid, ...span(rng.range(0.15, 0.85), 0.07), yMin: 0.3, yMax: 1.1, depth: 0.8 });
      sinceHeart = 0;
    } else if (p > 0.25 && sinceStar > config.starEvery && rng.chance(0.5)) {
      b.push({ kind: 'star', z: mid, ...span(rng.range(0.15, 0.85), 0.07), yMin: 0.3, yMax: 1.1, depth: 0.8 });
      sinceStar = 0;
    } else if (sinceTurbo > 260 && rng.chance(0.5)) {
      b.push({ kind: 'turbo', z: mid, ...span(rng.range(0.25, 0.75), 0.22), yMin: 0, yMax: 0.15, depth: 2.2 });
      sinceTurbo = 0;
    }
    z += gap;
  }

  entities.sort((a, c) => a.z - c.z || a.id - c.id);
  return { entities, groupEnd, config, bosses };
}

function pick<T extends { yMin: number; yMax: number; depth: number }>(d: T) {
  return { yMin: d.yMin, yMax: d.yMax, depth: d.depth };
}

/** Monta uma pista a partir de entidades explicitas (testes, editor de fases). */
export function makeTrack(entities: readonly Entity[], length: number, seed = 0): Track {
  const sorted = [...entities].sort((a, b) => a.z - b.z || a.id - b.id);
  const groupEnd = new Map<number, number>();
  for (const e of sorted) groupEnd.set(e.group, Math.max(groupEnd.get(e.group) ?? -Infinity, e.z + e.depth / 2));
  return { entities: sorted, groupEnd, config: { ...DEFAULT_TRACK, length, seed }, bosses: [] };
}
