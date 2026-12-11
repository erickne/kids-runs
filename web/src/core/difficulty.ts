import type { BossPlan } from './boss';
import type { SimConfig } from './sim';
import type { TrackConfig } from './track';

/** Niveis de dificuldade. `normal` e o jogo original; os outros deixam a corrida mais gentil para criancas. */
export const DIFFICULTY_IDS = ['kids', 'easy', 'normal'] as const;
export type DifficultyId = (typeof DIFFICULTY_IDS)[number];

export const DEFAULT_DIFFICULTY: DifficultyId = 'easy';

export interface DifficultyLabel {
  readonly name: string;
  readonly emoji: string;
  readonly tagline: string;
}

export const DIFFICULTY_LABELS: Readonly<Record<DifficultyId, DifficultyLabel>> = {
  kids: { name: 'Pequenos', emoji: '🐣', tagline: 'Bem devagar, muitas vidas' },
  easy: { name: 'Fácil', emoji: '🙂', tagline: 'Mais calmo e mais corações' },
  normal: { name: 'Normal', emoji: '🏃', tagline: 'O desafio de sempre' },
};

type DifficultyPatch = Partial<Omit<SimConfig, 'track'>> & { readonly track: Partial<TrackConfig> };

/** Ajustes sobre DEFAULT_SIM. `normal` nao muda nada (mantem a pista e a fisica originais). */
export const DIFFICULTY: Readonly<Record<DifficultyId, DifficultyPatch>> = {
  kids: {
    baseSpeed: 6.5, maxSpeed: 9, lives: 6, maxLives: 8, invulnSec: 2.5, downSec: 1.5, reviveInvulnSec: 3,
    playerRadius: 0.02, starSec: 7, jumpVelocity: 10.5, gravity: 20, // pulo mais alto e mais longo
    track: {
      length: 700, leadIn: 60, leadOut: 50, gapStart: 58, gapEnd: 42, fenceGapBonus: 0.14,
      weights: { rock: 1, log: 1, branch: 0.35, fence: 0, mud: 0.6 },
      heartEvery: 80, starEvery: 170, coinChance: 0.85,
    },
  },
  easy: {
    baseSpeed: 8.5, maxSpeed: 12, lives: 5, maxLives: 7, invulnSec: 2, downSec: 2, reviveInvulnSec: 2.5,
    playerRadius: 0.028, starSec: 6, jumpVelocity: 10, gravity: 21, // pulo mais alto e mais longo
    track: {
      length: 1000, leadIn: 65, leadOut: 55, gapStart: 46, gapEnd: 32, fenceGapBonus: 0.08,
      weights: { rock: 1, log: 1, branch: 0.6, fence: 0.45, mud: 0.8 },
      heartEvery: 140, starEvery: 270, coinChance: 0.7,
    },
  },
  normal: { track: {} },
};

/** Encontros com chefes por nivel: no meio e no fim da pista; mais passos e combinacoes nos niveis mais dificeis. */
export const BOSS_PLANS: Readonly<Record<DifficultyId, BossPlan>> = {
  kids: { mid: true, final: true, midSteps: 1, finalSteps: 2, pool: ['armL', 'armR'], combosFrom: 'never', holdSec: 0.3, timeoutSec: 20 },
  easy: { mid: true, final: true, midSteps: 2, finalSteps: 3, pool: ['armL', 'armR', 'legL', 'legR'], combosFrom: 'final', holdSec: 0.4, timeoutSec: 24 },
  normal: { mid: true, final: true, midSteps: 3, finalSteps: 4, pool: ['armL', 'armR', 'legL', 'legR'], combosFrom: 'final', holdSec: 0.5, timeoutSec: 30 },
};

/** Configuracao de simulacao (parcial) de um nivel; `bosses: false` desliga os encontros com chefes. */
export function simConfigFor(id: DifficultyId, opts: { bosses?: boolean } = {}): Partial<SimConfig> {
  const patch = DIFFICULTY[id];
  return { ...patch, track: { ...patch.track, bossPlan: opts.bosses === false ? null : BOSS_PLANS[id] } };
}

export const BOSSES_STORAGE_KEY = 'kidsrun.bosses';

/** Interpreta 0/1, on/off, sim/nao, true/false; null se nao reconhecido. */
export function parseFlag(v: unknown): boolean | null {
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase();
  if (['1', 'on', 'true', 'sim', 's', 'yes'].includes(s)) return true;
  if (['0', 'off', 'false', 'nao', 'n', 'no'].includes(s)) return false;
  return null;
}

/** Encontros com chefes ligados? URL (`?chefes=0`, `?bosses=1`) > localStorage > ligado. Nunca lanca. */
export function resolveBossesEnabled(search: string, storage: DifficultyStorage | null | undefined): boolean {
  try {
    const q = new URLSearchParams(search);
    const fromUrl = parseFlag(q.get('bosses') ?? q.get('chefes'));
    if (fromUrl !== null) return fromUrl;
  } catch { /* url invalida: ignora */ }
  try { return parseFlag(storage?.getItem(BOSSES_STORAGE_KEY)) ?? true; } catch { return true; }
}

export function storeBosses(storage: DifficultyStorage | null | undefined, on: boolean): boolean {
  if (!storage) return false;
  try { storage.setItem(BOSSES_STORAGE_KEY, on ? '1' : '0'); return true; } catch { return false; }
}

export const DIFFICULTY_STORAGE_KEY = 'kidsrun.difficulty';

export interface DifficultyStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function isDifficultyId(v: unknown): v is DifficultyId {
  return typeof v === 'string' && (DIFFICULTY_IDS as readonly string[]).includes(v);
}

/** Aceita ids e apelidos em portugues ('facil', 'pequenos'); null se invalido. */
export function parseDifficulty(v: unknown): DifficultyId | null {
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const alias: Record<string, DifficultyId> = { pequenos: 'kids', facil: 'easy' };
  const id = alias[s] ?? s;
  return isDifficultyId(id) ? id : null;
}

export function difficultyFromUrl(search: string): DifficultyId | null {
  try {
    const q = new URLSearchParams(search);
    return parseDifficulty(q.get('difficulty') ?? q.get('dificuldade'));
  } catch { return null; }
}

export function readStoredDifficulty(storage: DifficultyStorage | null | undefined): DifficultyId | null {
  if (!storage) return null;
  try { return parseDifficulty(storage.getItem(DIFFICULTY_STORAGE_KEY)); } catch { return null; }
}

export function storeDifficulty(storage: DifficultyStorage | null | undefined, id: DifficultyId): boolean {
  if (!storage) return false;
  try { storage.setItem(DIFFICULTY_STORAGE_KEY, id); return true; } catch { return false; }
}

/** Nivel inicial: URL > localStorage > padrao (facil). Nunca lanca. */
export function resolveInitialDifficulty(search: string, storage: DifficultyStorage | null | undefined): DifficultyId {
  return difficultyFromUrl(search) ?? readStoredDifficulty(storage) ?? DEFAULT_DIFFICULTY;
}

export function nextDifficulty(id: DifficultyId): DifficultyId {
  return DIFFICULTY_IDS[(DIFFICULTY_IDS.indexOf(id) + 1) % DIFFICULTY_IDS.length] as DifficultyId;
}

/** Como no mundo: so da para trocar no lobby. Devolve o novo nivel ou null se a troca deve ser ignorada. */
export function cycleDifficulty(current: DifficultyId, phase: string): DifficultyId | null {
  return phase === 'lobby' ? nextDifficulty(current) : null;
}

export function pickDifficulty(current: DifficultyId, requested: unknown, phase: string): DifficultyId | null {
  if (phase !== 'lobby') return null;
  const id = parseDifficulty(requested);
  return id && id !== current ? id : null;
}
