/**
 * Efeitos sonoros com timbre por mundo (puro: so chama `tone`/`noise` do GameAudio).
 * `day` nao esta aqui: usa os efeitos originais. Nomes nao listados voltam para o efeito original
 * (contagem, "valendo", fanfarra e afins ficam iguais em todos os mundos para serem reconhecidos).
 */
import { midiToHz } from './music_core';
import type { WorldId } from './worlds/ids';

export interface SfxPlayer {
  tone(freq: number, dur: number, type: OscillatorType, vol?: number, when?: number, slideTo?: number): void;
  noise(dur: number, vol?: number, lowpass?: number, when?: number): void;
}

type Sfx = (p: SfxPlayer, param: number) => void;
const hz = midiToHz;
const seq = (p: SfxPlayer, notes: readonly number[], step: number, dur: number, type: OscillatorType, vol: number, base = 0): void =>
  notes.forEach((m, i) => p.tone(hz(m), dur, type, vol, base + i * step));

/** Floresta: madeira, bambu e sinos. */
const FOREST: Readonly<Partial<Record<string, Sfx>>> = {
  jump: (p) => { p.tone(420, 0.16, 'triangle', 0.2, 0, 640); p.tone(1260, 0.05, 'sine', 0.05); },
  land: (p) => { p.noise(0.05, 0.18, 350); p.tone(130, 0.08, 'sine', 0.22, 0, 80); },
  hit: (p) => { p.noise(0.2, 0.4, 700); p.tone(120, 0.22, 'triangle', 0.3, 0, 55); p.tone(900, 0.04, 'triangle', 0.15); },
  splash: (p) => p.noise(0.22, 0.25, 1800),
  coin: (p, n) => { // marimba: fundamental + parcial seco, duas notas
    p.tone(hz(79 + n), 0.14, 'sine', 0.24); p.tone(hz(79 + n) * 3.9, 0.04, 'sine', 0.08);
    p.tone(hz(86 + n), 0.2, 'sine', 0.22, 0.07); p.tone(hz(86 + n) * 3.9, 0.04, 'sine', 0.07, 0.07);
  },
  heart: (p) => seq(p, [74, 77, 81, 86], 0.08, 0.3, 'sine', 0.22),
  star: (p) => seq(p, [86, 90, 93, 98, 102], 0.05, 0.22, 'sine', 0.16),
  join: (p) => { p.tone(hz(74), 0.1, 'triangle', 0.2); p.tone(hz(81), 0.22, 'triangle', 0.2, 0.09); },
  revive: (p) => seq(p, [62, 69, 74], 0.09, 0.18, 'triangle', 0.22),
  bonus: (p) => seq(p, [81, 84, 88, 93, 96], 0.06, 0.24, 'sine', 0.2),
  milestone: (p, n) => { p.tone(hz(74 + n / 25), 0.22, 'sine', 0.24); p.tone(hz(81 + n / 25), 0.4, 'sine', 0.22, 0.15); },
  multiplier: (p, n) => [0, 3, 7].forEach((o, i) => p.tone(hz(74 + o + n * 2), 0.14, 'triangle', 0.18, i * 0.05)),
  down: (p) => seq(p, [74, 69, 65, 62], 0.13, 0.24, 'triangle', 0.2),
  turbo: (p) => { p.noise(0.5, 0.15, 1500); p.tone(240, 0.5, 'triangle', 0.16, 0, 900); },
};

/** Alien: blips, lasers e sintes retro. */
const ALIEN: Readonly<Partial<Record<string, Sfx>>> = {
  jump: (p) => p.tone(200, 0.2, 'sawtooth', 0.12, 0, 900),
  land: (p) => { p.tone(170, 0.1, 'square', 0.12, 0, 70); p.noise(0.05, 0.12, 900); },
  hit: (p) => { p.noise(0.25, 0.32, 3000); p.tone(520, 0.3, 'sawtooth', 0.2, 0, 70); p.tone(90, 0.25, 'square', 0.15, 0, 45); },
  splash: (p) => { p.noise(0.18, 0.22, 3500); p.tone(900, 0.12, 'sine', 0.1, 0, 300); },
  coin: (p, n) => { p.tone(hz(88 + n), 0.07, 'square', 0.14); p.tone(hz(95 + n), 0.14, 'square', 0.14, 0.055); p.tone(hz(100 + n), 0.06, 'sine', 0.08, 0.12); },
  heart: (p) => seq(p, [72, 76, 79, 83], 0.07, 0.2, 'sine', 0.24),
  star: (p) => { seq(p, [84, 88, 91, 96, 100], 0.05, 0.14, 'square', 0.1); p.tone(2400, 0.3, 'sine', 0.08, 0.05, 4800); },
  join: (p) => { p.tone(hz(79), 0.08, 'square', 0.16, 0, hz(83)); p.tone(hz(86), 0.18, 'square', 0.16, 0.08); },
  revive: (p) => p.tone(180, 0.4, 'sawtooth', 0.14, 0, 1100),
  bonus: (p) => { seq(p, [76, 79, 83, 88, 91], 0.06, 0.16, 'square', 0.12); p.tone(1800, 0.3, 'sine', 0.07, 0.3, 3600); },
  milestone: (p, n) => { p.tone(hz(72 + n / 25), 0.12, 'square', 0.18, 0, hz(79 + n / 25)); p.tone(hz(84 + n / 25), 0.3, 'triangle', 0.2, 0.12); },
  multiplier: (p, n) => [0, 4, 7].forEach((o, i) => p.tone(hz(72 + o + n * 2), 0.1, 'square', 0.12, i * 0.045, hz(79 + o + n * 2))),
  down: (p) => { p.tone(700, 0.6, 'sawtooth', 0.14, 0, 90); p.tone(350, 0.6, 'square', 0.08, 0.05, 45); },
  turbo: (p) => { p.tone(150, 0.6, 'sawtooth', 0.14, 0, 1800); p.tone(75, 0.6, 'sine', 0.2, 0, 400); },
};

/** Masmorra: ouro tilintando, pedra e metal. */
const DUNGEON: Readonly<Partial<Record<string, Sfx>>> = {
  jump: (p) => { p.tone(300, 0.12, 'triangle', 0.2, 0, 520); p.tone(1900, 0.05, 'square', 0.04); },
  land: (p) => { p.noise(0.07, 0.25, 300); p.tone(95, 0.1, 'sine', 0.28, 0, 55); },
  hit: (p) => { p.noise(0.34, 0.5, 450); p.tone(70, 0.38, 'sine', 0.42, 0, 36); p.tone(1100, 0.1, 'square', 0.06, 0.02, 700); },
  splash: (p) => { p.noise(0.2, 0.2, 1500); p.tone(1500, 0.05, 'sine', 0.1, 0.06, 900); },
  coin: (p, n) => { // tilintar de ouro: tres ping agudos com parciais metalicos
    [0, 0.05, 0.1].forEach((w, i) => {
      const f = hz(96 + n + [0, 4, 7][i]!);
      p.tone(f, 0.18, 'triangle', 0.14, w); p.tone(f * 2.4, 0.07, 'sine', 0.05, w);
    });
  },
  heart: (p) => seq(p, [57, 60, 64, 69, 72], 0.07, 0.3, 'triangle', 0.2), // harpa
  star: (p) => { seq(p, [88, 92, 95, 100], 0.06, 0.4, 'sine', 0.14); p.tone(hz(76), 0.8, 'sine', 0.1); },
  join: (p) => { p.tone(hz(69), 0.1, 'sawtooth', 0.12); p.tone(hz(76), 0.25, 'sawtooth', 0.12, 0.09); },
  revive: (p) => seq(p, [57, 64, 69, 76], 0.08, 0.2, 'triangle', 0.22),
  bonus: (p) => { seq(p, [69, 72, 76, 81, 84], 0.06, 0.2, 'sawtooth', 0.12); p.tone(hz(93), 0.5, 'sine', 0.1, 0.3); },
  milestone: (p, n) => { p.tone(hz(69 + n / 25), 0.2, 'sawtooth', 0.14); p.tone(hz(76 + n / 25), 0.4, 'sawtooth', 0.14, 0.15); },
  multiplier: (p, n) => [0, 3, 7].forEach((o, i) => p.tone(hz(69 + o + n * 2), 0.13, 'sawtooth', 0.12, i * 0.05)),
  down: (p) => { seq(p, [69, 65, 62, 57], 0.14, 0.26, 'sawtooth', 0.14); p.tone(60, 0.5, 'sine', 0.3, 0.45, 40); },
  turbo: (p) => { p.noise(0.5, 0.2, 900); p.tone(110, 0.5, 'sawtooth', 0.16, 0, 520); },
};

const TABLES: Readonly<Partial<Record<WorldId, Readonly<Partial<Record<string, Sfx>>>>>> = { forest: FOREST, alien: ALIEN, dungeon: DUNGEON };

/** Toca o efeito `name` com o timbre do mundo; devolve false se o mundo nao tem variante (usar o original). */
export function playWorldSfx(world: WorldId, name: string, param: number, p: SfxPlayer): boolean {
  const fx = TABLES[world]?.[name];
  if (!fx) return false;
  fx(p, param);
  return true;
}

/** Nomes com variante propria no mundo (para testes e documentacao). */
export const worldSfxNames = (world: WorldId): string[] => Object.keys(TABLES[world] ?? {});
