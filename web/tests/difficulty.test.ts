import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DIFFICULTY, DIFFICULTY, DIFFICULTY_IDS, cycleDifficulty, nextDifficulty, parseDifficulty, pickDifficulty,
  resolveInitialDifficulty, simConfigFor,
} from '../src/core/difficulty';
import { DEFAULT_SIM, GameSim } from '../src/core/sim';
import { generateTrack } from '../src/core/track';

const count = (t: ReturnType<typeof generateTrack>, k: string) => new Set(t.entities.filter((e) => e.kind === k).map((e) => e.group)).size;

describe('difficulty', () => {
  it('o padrao e facil e normal nao altera nada', () => {
    expect(DEFAULT_DIFFICULTY).toBe('easy');
    expect(DIFFICULTY.normal).toEqual({ track: {} });
  });

  it('niveis mais faceis tem mais vidas, pulo mais alto e mais espaco entre obstaculos', () => {
    const h = (v: number, g: number) => (v * v) / (2 * g);
    const hNormal = h(DEFAULT_SIM.jumpVelocity, DEFAULT_SIM.gravity);
    let prev = { lives: DEFAULT_SIM.lives, jump: hNormal, gap: 30 };
    for (const id of ['easy', 'kids'] as const) {
      const c = simConfigFor(id);
      const jump = h(c.jumpVelocity ?? 0, c.gravity ?? 1);
      expect(c.lives ?? 0).toBeGreaterThan(prev.lives);
      expect(jump).toBeGreaterThan(prev.jump);
      expect(c.track?.gapStart ?? 0).toBeGreaterThan(prev.gap);
      prev = { lives: c.lives ?? 0, jump, gap: c.track?.gapStart ?? 0 };
    }
  });

  it('onde ha cercas (altura 2,5 m) o pulo nao passa por cima delas', () => {
    for (const id of DIFFICULTY_IDS) {
      const c = simConfigFor(id);
      if ((c.track?.weights?.fence ?? 1) === 0) continue; // sem cercas (pequenos): pode pular mais alto
      const v = c.jumpVelocity ?? DEFAULT_SIM.jumpVelocity;
      expect((v * v) / (2 * (c.gravity ?? DEFAULT_SIM.gravity))).toBeLessThan(2.5);
    }
  });

  it('pistas faceis tem menos obstaculos e mais coracoes', () => {
    const n = generateTrack({ seed: 7 });
    const e = generateTrack({ ...simConfigFor('easy').track, seed: 7 });
    const k = generateTrack({ ...simConfigFor('kids').track, seed: 7 });
    const obst = (t: typeof n) => t.entities.filter((x) => ['rock', 'log', 'branch', 'fence'].includes(x.kind)).length;
    const perKm = (t: typeof n, f: number) => f / (t.config.length / 1000);
    expect(perKm(e, obst(e))).toBeLessThan(perKm(n, obst(n)));
    expect(perKm(k, obst(k))).toBeLessThan(perKm(e, obst(e)));
    expect(count(k, 'fence')).toBe(0);
    const hearts = (t: typeof n) => t.entities.filter((x) => x.kind === 'heart').length / (t.config.length / 1000);
    expect(hearts(k)).toBeGreaterThan(hearts(n));
  });

  it('a pista normal continua identica a original (mesma semente)', () => {
    const a = generateTrack({ seed: 3 });
    const b = generateTrack({ ...simConfigFor('normal', { bosses: false }).track, seed: 3 });
    expect(b.entities).toEqual(a.entities);
  });

  it('applyDifficulty so vale no lobby e devolve as vidas do nivel', () => {
    const sim = new GameSim({}, 1);
    expect(sim.applyDifficulty(simConfigFor('kids'))).toBe(true);
    expect(sim.cfg.lives).toBe(simConfigFor('kids').lives);
    expect(sim.players.every((p) => p.lives === sim.cfg.lives)).toBe(true);
    expect(sim.track.config.length).toBe(700);
    sim.phase = 'running';
    expect(sim.applyDifficulty(simConfigFor('normal'))).toBe(false);
    expect(sim.cfg.lives).toBe(simConfigFor('kids').lives);
  });

  it('selecao: aceita apelidos, ignora lixo, cicla so no lobby', () => {
    expect(parseDifficulty('Fácil')).toBe('easy');
    expect(parseDifficulty(' pequenos ')).toBe('kids');
    expect(parseDifficulty('xyz')).toBeNull();
    expect(resolveInitialDifficulty('?dificuldade=normal', null)).toBe('normal');
    expect(resolveInitialDifficulty('?difficulty=zzz', { getItem: () => 'kids', setItem: () => undefined })).toBe('kids');
    expect(resolveInitialDifficulty('', { getItem: () => { throw new Error('x'); }, setItem: () => undefined })).toBe('easy');
    expect(cycleDifficulty('easy', 'running')).toBeNull();
    expect(pickDifficulty('easy', 'kids', 'countdown')).toBeNull();
    expect(pickDifficulty('easy', 'easy', 'lobby')).toBeNull();
    let id = DEFAULT_DIFFICULTY;
    const seen = new Set([id]);
    for (let i = 0; i < DIFFICULTY_IDS.length; i++) { id = nextDifficulty(id); seen.add(id); }
    expect(seen.size).toBe(DIFFICULTY_IDS.length);
  });
});
