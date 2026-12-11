/**
 * Masmorra: lá menor harmônico (G# sensível, tensão de fantasia medieval), 100-135 bpm.
 * Órgão e cravo, cordas graves, tímpanos e caixa marcial, metais/flauta heroicos, eco de caverna.
 * Épica e brincalhona, tipo "herói pequeno marcha pelo castelo", nada de susto.
 */
import {
  STEPS_PER_BAR, arpTones, bassMidi, bassRoot, buildSong, chord, clamp01, locate, padVoicing, standardLayers, tempoBetween,
  type BassPattern, type BarData, type DrumHit, type SectionDef, type StepEvents, type VoiceNote, type WorldScore,
} from './music_core';

export const DUNGEON_BPM_MIN = 100;
export const DUNGEON_BPM_MAX = 135;
/** Lá menor harmônico: A B C D E F G#. */
export const DUNGEON_SCALE: readonly number[] = [0, 2, 4, 5, 8, 9, 11];

const Am = chord('Am', 9, true), Dm = chord('Dm', 2, true), F = chord('F', 5), E = chord('E', 4);

const A_MELODY = [
  '0:A4:2 2:A4:2 4:C5:2 6:E5:2 8:A5:6 14:G#5:2',
  '0:A5:2 2:G#5:1 3:A5:1 4:B5:2 6:A5:2 8:E5:4 12:C5:4',
  '0:F5:2 2:F5:2 4:A5:2 6:C6:2 8:A5:6 14:F5:2',
  '0:E5:2 2:G#5:2 4:B5:2 6:G#5:2 8:E5:4 12:B4:4',
  '0:A4:2 2:C5:2 4:E5:2 6:A5:2 8:C6:6 14:B5:2',
  '0:D5:2 2:F5:2 4:A5:2 6:D6:2 8:C6:4 12:A5:4',
  '0:E5:2 2:E5:1 3:G#5:1 4:B5:2 6:D6:2 8:B5:6 14:G#5:2',
  '0:B5:4 4:G#5:4 8:E5:4 12:G#5:4',
];

const SECTIONS: readonly SectionDef[] = [
  { name: 'A', chords: [Am, Am, F, E, Am, Dm, E, E], melody: A_MELODY },
  {
    name: 'B', chords: [F, E, Am, Dm, F, E, Dm, E],
    melody: [
      '0:C6:2 2:A5:2 4:C6:2 6:F6:2 8:E6:6 14:C6:2',
      '0:B5:2 2:G#5:2 4:B5:2 6:E6:2 8:D6:4 12:B5:4',
      '0:A5:2 2:C6:2 4:E6:4 8:C6:2 10:A5:2 12:E5:4',
      '0:D6:2 2:A5:2 4:F5:2 6:A5:2 8:D6:6 14:C6:2',
      '0:A5:2 2:C6:2 4:F6:4 8:E6:2 10:C6:2 12:A5:4',
      '0:G#5:2 2:B5:2 4:E6:4 8:D6:2 10:B5:2 12:G#5:4',
      '0:F5:2 2:A5:2 4:D6:4 8:C6:4 12:A5:4',
      '0:B5:2 2:G#5:2 4:E5:2 6:G#5:2 8:B5:4 12:E6:4',
    ],
  },
  {
    // ponte: eco de caverna, notas longas e gotas
    name: 'bridge', chords: [Am, Dm, Am, E, Dm, F, E, E],
    melody: [
      '0:E5:6 8:C5:4 12:A4:4',
      '0:F5:6 8:D5:4 12:A4:4',
      '0:A5:6 8:E5:4 12:C5:4',
      '0:G#5:6 8:B5:4 12:E5:4',
      '0:D5:2 2:F5:2 4:A5:2 6:D6:2 8:F6:4 12:D6:4',
      '0:F5:2 2:A5:2 4:C6:2 6:F6:2 8:C6:2 10:A5:2 12:F5:4',
      '0:E5:2 2:G#5:2 4:B5:2 6:E6:2 8:B5:2 10:G#5:2 12:E5:4',
      '0:B5:2 2:D6:2 4:B5:2 6:G#5:2 8:B5:2 10:E6:2 12:B5:4',
    ],
  },
  {
    name: 'A2', chords: [Am, Am, F, E, Am, Dm, E, Am],
    melody: [...A_MELODY.slice(0, 7), '0:E5:2 2:C6:2 4:A5:4 8:E5:2 10:A5:2 12:A5:4'],
  },
];

export const DUNGEON_SONG: readonly BarData[] = buildSong(SECTIONS);

const KICKS: readonly (readonly number[])[] = [[0, 8], [0, 6, 8, 14], [0, 4, 8, 12]];
// marcha/galope
const BASS: readonly BassPattern[] = [
  [[0, 0, 3], [6, 0, 2], [8, 0, 3], [12, 2, 2]],
  [[0, 0, 2], [2, 0, 1], [3, 0, 1], [6, 0, 2], [8, 2, 2], [10, 0, 1], [11, 0, 1], [12, 0, 2], [14, 1, 2]],
  [[0, 0, 1], [2, 0, 1], [3, 0, 1], [4, 0, 1], [6, 0, 1], [7, 0, 1], [8, 2, 1], [10, 0, 1], [11, 0, 1], [12, 0, 1], [14, 1, 1], [15, 1, 1]],
];
const ARP_SEQ: readonly number[] = [0, 1, 2, 3, 2, 1, 2, 1, 0, 1, 2, 3, 2, 1, 2, 3];

export function dungeonStep(stepIn: number, intensityIn: number): StepEvents {
  const i = clamp01(intensityIn);
  const L = standardLayers(i, 0.2);
  const { barIdx, s } = locate(stepIn);
  const bar = DUNGEON_SONG[barIdx] as BarData;
  const notes: VoiceNote[] = [];
  const drums: DrumHit[] = [];
  const isFill = barIdx % 8 === 7;
  const groove = !bar.breakdown;

  // metais heroicos (+ flauta na oitava)
  for (const n of bar.melody) {
    if (n.step !== s) continue;
    const vel = s % 4 === 0 ? 0.95 : 0.78;
    notes.push({ voice: 'lead', midi: n.midi, dur: n.dur, vel });
    if (L.octave && n.midi + 12 <= 96) notes.push({ voice: 'lead2', midi: n.midi + 12, dur: n.dur, vel: vel * 0.55 });
  }
  // orgao
  if (s === 0) for (const m of padVoicing(bar.chord)) notes.push({ voice: 'pad', midi: m, dur: STEPS_PER_BAR, vel: bar.breakdown ? 0.95 : 0.7 });
  const bassPattern: BassPattern = bar.breakdown ? [[0, 0, 8], [8, 0, 8]] : (BASS[L.bassTier] as BassPattern);
  for (const [st, deg, dur] of bassPattern) {
    if (st === s) notes.push({ voice: 'bass', midi: bassMidi(bassRoot(bar.chord), deg), dur, vel: s % 4 === 0 ? 1 : 0.85 });
  }
  const tones = arpTones(bar.chord);
  // cravo
  if (L.arp16 || (L.arp8 && s % 2 === 0) || (bar.breakdown && s % 2 === 0)) {
    notes.push({ voice: 'arp', midi: tones[ARP_SEQ[s] as number] as number, dur: 2, vel: s % 4 === 0 ? 0.8 : 0.55 });
  }
  // sino de castelo
  if (L.bell && (s === 2 || s === 10)) notes.push({ voice: 'bell', midi: (tones[s === 2 ? 2 : 1] as number) + 24, dur: 4, vel: 0.6 });
  // gotas pingando na caverna
  if (L.fx && ((bar.breakdown && (s === 5 || s === 13)) || (barIdx % 4 === 1 && s === 9))) {
    notes.push({ voice: 'fx', midi: (tones[s === 5 ? 3 : 2] as number) + 12, dur: 1, vel: 0.6 });
  }

  if (groove) {
    if ((KICKS[L.kickTier] as readonly number[]).includes(s)) drums.push({ kind: 'kick', vel: s === 0 ? 1 : 0.85 });
    if (s === 4 || s === 12) {
      drums.push({ kind: 'snare', vel: 0.85 });
      if (L.clap) drums.push({ kind: 'clap', vel: 0.6 });
    }
    if (L.tamb && s % 4 === 2) drums.push({ kind: 'tamb', vel: 0.5 });
  }
  if (L.hats && s % 2 === 0) drums.push({ kind: L.hats16 && (s === 6 || s === 14) ? 'ohat' : 'hat', vel: s % 4 === 0 ? 0.45 : 0.65 });
  if (L.hats16 && s % 2 === 1) drums.push({ kind: 'hat', vel: 0.3 });
  // viradas: rufo marcial de caixa + timpanos (sempre; mais cheio com tomFill)
  if (isFill && s >= 13) drums.push({ kind: 'snare', vel: 0.5 + 0.15 * (s - 13) });
  if (isFill && (s === 12 || s === 14)) drums.push({ kind: 'tom', vel: 0.75, pitch: s === 12 ? 120 : 100 });
  if (isFill && s === 15) drums.push({ kind: 'tom', vel: 0.9, pitch: 85 });
  if (isFill && L.tomFill && (s === 8 || s === 10)) drums.push({ kind: 'tom', vel: 0.75, pitch: s === 8 ? 150 : 135 });
  if (barIdx % 8 === 0 && s === 0 && L.crash) drums.push({ kind: 'crash', vel: 0.8 });
  return { notes, drums };
}

export const DUNGEON_SCORE: WorldScore = {
  world: 'dungeon', bpmMin: DUNGEON_BPM_MIN, bpmMax: DUNGEON_BPM_MAX, scalePcs: DUNGEON_SCALE, swing: 0, song: DUNGEON_SONG,
  tempo: (i) => tempoBetween(DUNGEON_BPM_MIN, DUNGEON_BPM_MAX, i),
  layers: (i) => standardLayers(i, 0.2),
  step: dungeonStep,
};
