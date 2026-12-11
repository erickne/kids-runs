/**
 * Composicao da trilha do Kids Run (pura e deterministica; nenhuma sintese aqui).
 *
 * Tom de Do maior, grade de semicolcheias (16 passos por compasso, 4/4).
 * Forma de 32 compassos: A (8) - B (8) - Ponte (8, com "breakdown") - A' (8) e volta ao A.
 * `stepEvents(passo, intensidade)` diz o que toca em cada semicolcheia; o GameAudio so sintetiza.
 */

export const STEPS_PER_BAR = 16;
export const SONG_BARS = 32;
export const SONG_STEPS = SONG_BARS * STEPS_PER_BAR;
export const BPM_MIN = 110;
export const BPM_MAX = 140;

export const midiToHz = (m: number): number => 440 * 2 ** ((m - 69) / 12);

/** Do maior (classes de altura). */
export const C_MAJOR_PCS: readonly number[] = [0, 2, 4, 5, 7, 9, 11];

const PC: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** 'E5' -> 76 (C5 = 72). */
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
const chord = (name: string, root: number, minor = false): Chord => ({ name, root, minor });
const C = chord('C', 0), D_m = chord('Dm', 2, true), E_m = chord('Em', 4, true);
const F = chord('F', 5), G = chord('G', 7), A_m = chord('Am', 9, true);

/** Notas do acorde: fundamental, terca, quinta (classes de altura). */
export const chordPcs = (c: Chord): [number, number, number] => [c.root, (c.root + (c.minor ? 3 : 4)) % 12, (c.root + 7) % 12];

export type SectionName = 'A' | 'B' | 'bridge' | 'A2';

interface SectionDef { readonly name: SectionName; readonly chords: readonly Chord[]; readonly melody: readonly string[] }

// Motivo do A: "ta-ta-TAA-ta, TAA ta-ta" (E G A G E . C D) - cantarolavel, sobe e volta.
const A_MELODY = [
  '0:E5:2 2:G5:2 4:A5:2 6:G5:2 8:E5:4 12:C5:2 14:D5:2',
  '0:D5:2 2:E5:2 4:D5:2 6:B4:2 8:G4:4 12:B4:2 14:D5:2',
  '0:E5:2 2:A5:2 4:C6:2 6:A5:2 8:G5:4 12:E5:4',
  '0:A5:2 2:G5:2 4:F5:2 6:E5:2 8:F5:4 12:G5:2 14:A5:2',
  '0:E5:2 2:G5:2 4:A5:2 6:G5:2 8:C6:4 12:A5:2 14:G5:2',
  '0:B5:2 2:A5:2 4:G5:2 6:E5:2 8:D5:4 12:G5:4',
  '0:A5:3 3:G5:1 4:F5:2 6:A5:2 8:C6:4 12:A5:2 14:F5:2',
  '0:G5:2 2:A5:2 4:B5:2 6:D6:2 8:D6:6 14:B5:2',
];

const SECTIONS: readonly SectionDef[] = [
  { name: 'A', chords: [C, G, A_m, F, C, G, F, G], melody: A_MELODY },
  {
    // B: mais agudo e sincopado, o "refrao" da corrida
    name: 'B',
    chords: [F, G, E_m, A_m, F, G, C, C],
    melody: [
      '0:C6:3 3:A5:1 4:C6:2 6:A5:2 8:F5:4 12:A5:4',
      '0:B5:3 3:G5:1 4:B5:2 6:G5:2 8:D5:4 12:G5:4',
      '0:G5:2 2:E5:2 4:G5:2 6:B5:2 8:B5:6 14:A5:2',
      '0:C6:3 3:B5:1 4:A5:2 6:E5:2 8:A5:4 12:E5:4',
      '0:C6:3 3:A5:1 4:C6:2 6:D6:2 8:C6:4 12:A5:4',
      '0:B5:3 3:D6:1 4:B5:2 6:G5:2 8:B5:4 12:D6:4',
      '0:E6:4 4:D6:2 6:C6:2 8:G5:2 10:E5:2 12:G5:4',
      '0:E5:2 2:G5:2 4:C6:4 8:E6:4 12:G5:2 14:C6:2',
    ],
  },
  {
    // Ponte: notas longas e respiro (4 primeiros compassos sem bateria), depois sobe de volta
    name: 'bridge',
    chords: [A_m, E_m, F, C, D_m, A_m, G, G],
    melody: [
      '0:E5:6 6:C5:2 8:E5:4 12:A5:4',
      '0:G5:6 6:E5:2 8:B5:8',
      '0:A5:6 6:C6:2 8:A5:4 12:F5:4',
      '0:G5:6 6:E5:2 8:C5:8',
      '0:F5:2 2:A5:2 4:D6:4 8:C6:2 10:A5:2 12:F5:4',
      '0:E5:2 2:A5:2 4:C6:4 8:B5:2 10:A5:2 12:E5:4',
      '0:D5:2 2:G5:2 4:B5:4 8:A5:2 10:B5:2 12:D6:4',
      '0:D6:2 2:B5:2 4:G5:2 6:B5:2 8:D6:2 10:E6:2 12:D6:4',
    ],
  },
  {
    // A': volta do tema, termina resolvendo em Do para o loop fechar redondo
    name: 'A2',
    chords: [C, G, A_m, F, C, G, F, C],
    melody: [...A_MELODY.slice(0, 7), '0:G5:2 2:E5:2 4:C5:4 8:E5:2 10:G5:2 12:C6:4'],
  },
];

export interface BarData {
  readonly section: SectionName;
  readonly indexInSection: number;
  readonly chord: Chord;
  readonly melody: readonly MusicNote[];
  /** compassos de respiro da ponte (sem kick/snare) */
  readonly breakdown: boolean;
}

export const SONG: readonly BarData[] = SECTIONS.flatMap((s) =>
  s.chords.map((ch, i): BarData => ({
    section: s.name,
    indexInSection: i,
    chord: ch,
    melody: parseBar(s.melody[i] as string),
    breakdown: s.name === 'bridge' && i < 4,
  })),
);

export const barAt = (bar: number): BarData => SONG[((bar % SONG_BARS) + SONG_BARS) % SONG_BARS] as BarData;

// ----- intensidade -----

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

/** Andamento em bpm: 110 -> 140 conforme a corrida avanca. */
export const tempoFor = (intensity: number): number => BPM_MIN + (BPM_MAX - BPM_MIN) * clamp01(intensity);

export interface Layers {
  readonly hats: boolean;       // chimbal fechado em colcheias
  readonly hats16: boolean;     // semicolcheias + chimbal aberto
  readonly clap: boolean;       // palma junto da caixa
  readonly arp8: boolean;       // arpejo marimba em colcheias
  readonly arp16: boolean;      // arpejo em semicolcheias
  readonly crash: boolean;      // prato no inicio de cada secao
  readonly tamb: boolean;       // pandeiro na contra-batida
  readonly octave: boolean;     // melodia dobrada na oitava
  readonly bell: boolean;       // sino agudo sincopado
  readonly tomFill: boolean;    // viradas de tom
  readonly bassTier: 0 | 1 | 2; // 0 simples, 1 sincopado, 2 oitavas
  readonly kickTier: 0 | 1 | 2; // 0 beats 1 e 3, 1 sincopado, 2 "four on the floor"
}

export function layersFor(intensityIn: number): Layers {
  const i = clamp01(intensityIn);
  const tier = (i < 0.3 ? 0 : i < 0.65 ? 1 : 2) as 0 | 1 | 2;
  return {
    hats: i >= 0.1, hats16: i >= 0.5, clap: i >= 0.3, arp8: i >= 0.28, arp16: i >= 0.6,
    crash: i >= 0.4, tamb: i >= 0.7, octave: i >= 0.7, bell: i >= 0.85, tomFill: i >= 0.6,
    bassTier: tier, kickTier: tier,
  };
}

// ----- eventos por passo -----

export type VoiceName = 'lead' | 'lead2' | 'bass' | 'pad' | 'arp' | 'bell';
export interface VoiceNote { readonly voice: VoiceName; readonly midi: number; readonly dur: number; readonly vel: number }
export type DrumKind = 'kick' | 'snare' | 'clap' | 'hat' | 'ohat' | 'tamb' | 'tom' | 'crash';
export interface DrumHit { readonly kind: DrumKind; readonly vel: number; readonly pitch?: number }
export interface StepEvents { readonly notes: VoiceNote[]; readonly drums: DrumHit[] }

const KICKS: readonly (readonly number[])[] = [[0, 8], [0, 6, 8, 10], [0, 4, 8, 12]];
// [passo, grau (0 fund., 1 oitava, 2 quinta), duracao]
const BASS: readonly (readonly (readonly [number, number, number])[])[] = [
  [[0, 0, 3], [6, 0, 2], [8, 2, 2], [12, 0, 3]],
  [[0, 0, 2], [3, 0, 1], [6, 1, 2], [8, 2, 2], [11, 0, 1], [12, 0, 2], [14, 1, 2]],
  [[0, 0, 2], [2, 1, 1], [3, 0, 1], [6, 0, 1], [7, 1, 1], [8, 2, 2], [10, 0, 1], [11, 1, 1], [12, 0, 2], [14, 2, 1], [15, 1, 1]],
];
const ARP_SEQ: readonly number[] = [0, 1, 2, 3, 2, 1, 2, 1, 0, 1, 2, 3, 2, 3, 2, 1];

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

export function stepEvents(step: number, intensityIn: number): StepEvents {
  const i = clamp01(intensityIn);
  const L = layersFor(i);
  const total = ((Math.floor(step) % SONG_STEPS) + SONG_STEPS) % SONG_STEPS;
  const barIdx = Math.floor(total / STEPS_PER_BAR);
  const s = total % STEPS_PER_BAR;
  const bar = SONG[barIdx] as BarData;
  const notes: VoiceNote[] = [];
  const drums: DrumHit[] = [];
  const isFill = barIdx % 8 === 7;
  const isSectionStart = barIdx % 8 === 0;
  const grooveOn = !bar.breakdown;

  // melodia (+ dobra em oitava)
  for (const n of bar.melody) {
    if (n.step !== s) continue;
    const vel = s % 4 === 0 ? 0.95 : 0.78;
    notes.push({ voice: 'lead', midi: n.midi, dur: n.dur, vel });
    if (L.octave && n.midi + 12 <= 88) notes.push({ voice: 'lead2', midi: n.midi + 12, dur: n.dur, vel: vel * 0.55 });
  }

  // pad
  if (s === 0) {
    const padVel = bar.breakdown ? 0.95 : 0.7;
    for (const m of padVoicing(bar.chord)) notes.push({ voice: 'pad', midi: m, dur: STEPS_PER_BAR, vel: padVel });
  }

  // baixo (ponte: so fundamental longa)
  const bassPattern = bar.breakdown ? ([[0, 0, 8], [8, 0, 8]] as const) : (BASS[L.bassTier] as (typeof BASS)[number]);
  const root = bassRoot(bar.chord);
  for (const [st, deg, dur] of bassPattern) {
    if (st !== s) continue;
    notes.push({ voice: 'bass', midi: root + (deg === 1 ? 12 : deg === 2 ? 7 : 0), dur, vel: s % 4 === 0 ? 1 : 0.85 });
  }

  // arpejo marimba
  const arpOn = L.arp16 || (L.arp8 && s % 2 === 0) || (bar.breakdown && s % 2 === 0);
  if (arpOn) {
    const tones = arpTones(bar.chord);
    notes.push({ voice: 'arp', midi: tones[ARP_SEQ[s] as number] as number, dur: 2, vel: s % 4 === 0 ? 0.8 : 0.55 });
  }
  // sino agudo (contra-batida)
  if (L.bell && (s === 2 || s === 10)) {
    const t = arpTones(bar.chord);
    notes.push({ voice: 'bell', midi: (t[s === 2 ? 2 : 1] as number) + 24, dur: 4, vel: 0.6 });
  }

  // bateria
  if (grooveOn) {
    const kicks = KICKS[L.kickTier] as readonly number[];
    if (kicks.includes(s)) drums.push({ kind: 'kick', vel: s === 0 ? 1 : 0.85 });
    if (L.kickTier === 2 && barIdx % 2 === 1 && s === 14) drums.push({ kind: 'kick', vel: 0.6 });
    if (s === 4 || s === 12) {
      drums.push({ kind: 'snare', vel: 0.9 });
      if (L.clap) drums.push({ kind: 'clap', vel: 0.7 });
    }
  }
  if (L.hats && s % 2 === 0) drums.push({ kind: L.hats16 && (s === 6 || s === 14) ? 'ohat' : 'hat', vel: s % 4 === 0 ? 0.5 : 0.7 });
  if (L.hats16 && s % 2 === 1) drums.push({ kind: 'hat', vel: 0.3 });
  if (L.tamb && s % 4 === 2 && grooveOn) drums.push({ kind: 'tamb', vel: 0.55 });

  // viradas no fim de cada secao (rufo de caixa crescente; toms nas intensidades altas)
  if ((isFill || barIdx === 19) && s >= 13) drums.push({ kind: 'snare', vel: 0.5 + 0.15 * (s - 13) });
  if (isFill && L.tomFill && (s === 8 || s === 10)) drums.push({ kind: 'tom', vel: 0.8, pitch: s === 8 ? 170 : 130 });
  if (isFill && s === 15 && L.tomFill) drums.push({ kind: 'tom', vel: 0.9, pitch: 100 });
  if (barIdx % 4 === 3 && !isFill && s === 15 && L.hats) drums.push({ kind: 'ohat', vel: 0.6 });

  // prato no inicio de cada secao
  if (isSectionStart && s === 0 && L.crash) drums.push({ kind: 'crash', vel: 0.8 });

  return { notes, drums };
}
