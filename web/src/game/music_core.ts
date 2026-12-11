/**
 * Base compartilhada da composicao (pura, sem sintese): tipos, notacao, acordes, forma de 32 compassos.
 * `music.ts` (dia) e `music_forest/alien/dungeon.ts` constroem partituras (`WorldScore`) em cima disto.
 */
import type { WorldId } from './worlds/ids';

export const STEPS_PER_BAR = 16;
export const SONG_BARS = 32;
export const SONG_STEPS = SONG_BARS * STEPS_PER_BAR;

export const midiToHz = (m: number): number => 440 * 2 ** ((m - 69) / 12);
export const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

const PC: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** 'E5' -> 76 (C5 = 72); aceita sustenido (#) e bemol (b). */
export function noteToMidi(name: string): number {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) throw new Error(`nota invalida: ${name}`);
  const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  return (Number(m[3]) + 1) * 12 + (PC[m[1] as string] as number) + acc;
}

export interface MusicNote { readonly step: number; readonly midi: number; readonly dur: number }

/** "0:E5:2 2:G5:2" -> notas (passo:nota:duracao em semicolcheias). */
export function parseBar(src: string): MusicNote[] {
  return src.trim().split(/\s+/).map((tok) => {
    const [s, n, d] = tok.split(':');
    return { step: Number(s), midi: noteToMidi(n as string), dur: Number(d) };
  });
}

export interface Chord { readonly name: string; readonly root: number; readonly minor: boolean }
export const chord = (name: string, root: number, minor = false): Chord => ({ name, root, minor });

/** Notas do acorde: fundamental, terca, quinta (classes de altura). */
export const chordPcs = (c: Chord): [number, number, number] => [c.root, (c.root + (c.minor ? 3 : 4)) % 12, (c.root + 7) % 12];

export type SectionName = 'A' | 'B' | 'bridge' | 'A2';
export interface SectionDef { readonly name: SectionName; readonly chords: readonly Chord[]; readonly melody: readonly string[] }

export interface BarData {
  readonly section: SectionName;
  readonly indexInSection: number;
  readonly chord: Chord;
  readonly melody: readonly MusicNote[];
  /** compassos de respiro da ponte (sem kick/snare) */
  readonly breakdown: boolean;
}

/** A (8) - B (8) - ponte (8, os 4 primeiros em "breakdown") - A' (8). */
export function buildSong(sections: readonly SectionDef[]): readonly BarData[] {
  return sections.flatMap((s) =>
    s.chords.map((ch, i): BarData => ({
      section: s.name,
      indexInSection: i,
      chord: ch,
      melody: parseBar(s.melody[i] as string),
      breakdown: s.name === 'bridge' && i < 4,
    })),
  );
}

/** Posicao no loop: compasso e passo dentro do compasso. */
export function locate(step: number): { barIdx: number; s: number } {
  const total = ((Math.floor(step) % SONG_STEPS) + SONG_STEPS) % SONG_STEPS;
  return { barIdx: Math.floor(total / STEPS_PER_BAR), s: total % STEPS_PER_BAR };
}

export interface Layers {
  readonly hats: boolean;       // chimbal / shaker em colcheias
  readonly hats16: boolean;     // semicolcheias + aberto
  readonly clap: boolean;       // palma / madeira / clank junto da caixa
  readonly arp8: boolean;       // arpejo em colcheias
  readonly arp16: boolean;      // arpejo em semicolcheias
  readonly crash: boolean;      // prato / gongo no inicio de cada secao
  readonly tamb: boolean;       // pandeiro / chocalho / cowbell
  readonly octave: boolean;     // melodia dobrada na oitava
  readonly bell: boolean;       // sino / cristal agudo sincopado
  readonly tomFill: boolean;    // viradas de tom
  readonly fx: boolean;         // texturas do mundo (blips, corujas, gotas)
  readonly bassTier: 0 | 1 | 2;
  readonly kickTier: 0 | 1 | 2;
}

/** Degraus de intensidade compartilhados pelos mundos novos. */
export function standardLayers(intensityIn: number, fxFrom = 0.2): Layers {
  const i = clamp01(intensityIn);
  const tier = (i < 0.3 ? 0 : i < 0.65 ? 1 : 2) as 0 | 1 | 2;
  return {
    hats: i >= 0.1, hats16: i >= 0.5, clap: i >= 0.3, arp8: i >= 0.28, arp16: i >= 0.6,
    crash: i >= 0.4, tamb: i >= 0.7, octave: i >= 0.7, bell: i >= 0.85, tomFill: i >= 0.6,
    fx: i >= fxFrom, bassTier: tier, kickTier: tier,
  };
}

export type VoiceName = 'lead' | 'lead2' | 'bass' | 'pad' | 'arp' | 'bell' | 'fx';
export interface VoiceNote { readonly voice: VoiceName; readonly midi: number; readonly dur: number; readonly vel: number }
export type DrumKind = 'kick' | 'snare' | 'clap' | 'hat' | 'ohat' | 'tamb' | 'tom' | 'crash' | 'cricket';
export interface DrumHit { readonly kind: DrumKind; readonly vel: number; readonly pitch?: number }
export interface StepEvents { readonly notes: VoiceNote[]; readonly drums: DrumHit[] }

/** Fundamental do baixo (C2..B2). */
export const bassRoot = (c: Chord): number => 36 + c.root;
/** Acorde fechado do pad em 55..66. */
export function padVoicing(c: Chord): number[] {
  return chordPcs(c).map((pc) => 55 + ((pc - 55) % 12 + 12) % 12).sort((a, b) => a - b);
}
/** Tons do arpejo (fundamental, terca, quinta, oitava) a partir de C4. */
export const arpTones = (c: Chord): number[] => {
  const base = 60 + c.root;
  return [base, base + (c.minor ? 3 : 4), base + 7, base + 12];
};

/** [passo, grau (0 fund., 1 oitava, 2 quinta), duracao] */
export type BassPattern = readonly (readonly [number, number, number])[];
export const bassMidi = (root: number, deg: number): number => root + (deg === 1 ? 12 : deg === 2 ? 7 : 0);

/** Uma partitura completa de um mundo: forma, escala, andamento e funcao de eventos por passo. */
export interface WorldScore {
  readonly world: WorldId;
  readonly bpmMin: number;
  readonly bpmMax: number;
  /** classes de altura permitidas (melodia, acordes, baixo, arpejos) */
  readonly scalePcs: readonly number[];
  /** atraso (fracao de semicolcheia) dos passos impares; 0 = reto */
  readonly swing: number;
  readonly song: readonly BarData[];
  tempo(intensity: number): number;
  layers(intensity: number): Layers;
  step(step: number, intensity: number): StepEvents;
}

export const tempoBetween = (min: number, max: number, intensity: number): number => min + (max - min) * clamp01(intensity);
