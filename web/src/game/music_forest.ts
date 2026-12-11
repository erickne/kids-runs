/**
 * Floresta Noturna: ré dórico (mesmas notas de Dó maior, centro em Ré), 105-130 bpm, balanço leve.
 * Flauta de madeira, pizzicato, baixo balançado, tambores tribais suaves, cordas com reverb longo;
 * grilos e uma coruja aparecem de vez em quando como textura (brincalhão, nada assustador).
 */
import {
  STEPS_PER_BAR, arpTones, bassMidi, bassRoot, buildSong, chord, clamp01, locate, padVoicing, standardLayers, tempoBetween,
  type BassPattern, type BarData, type DrumHit, type SectionDef, type StepEvents, type VoiceNote, type WorldScore,
} from './music_core';

export const FOREST_BPM_MIN = 105;
export const FOREST_BPM_MAX = 130;
/** Ré dórico. */
export const FOREST_SCALE: readonly number[] = [0, 2, 4, 5, 7, 9, 11];

const Dm = chord('Dm', 2, true), Em = chord('Em', 4, true), Am = chord('Am', 9, true);
const F = chord('F', 5), G = chord('G', 7), C = chord('C', 0);

const A_MELODY = [
  '0:D5:2 3:F5:1 4:A5:2 7:G5:1 8:F5:4 12:E5:2 14:D5:2',
  '0:D5:2 3:F5:1 4:A5:2 7:C6:1 8:A5:6 14:G5:2',
  '0:G5:2 3:B5:1 4:D6:2 7:B5:1 8:G5:4 12:A5:2 14:B5:2',
  '0:B5:3 3:A5:1 4:G5:2 6:F5:2 8:D5:4 12:G5:4',
  '0:A5:2 3:C6:1 4:E6:2 7:D6:1 8:C6:4 12:A5:2 14:G5:2',
  '0:A5:2 3:C6:1 4:A5:2 7:F5:1 8:A5:4 12:G5:2 14:F5:2',
  '0:E5:2 3:G5:1 4:C6:2 7:E6:1 8:D6:4 12:C6:2 14:G5:2',
  '0:E5:2 3:G5:1 4:B5:2 7:A5:1 8:G5:2 10:F5:2 12:E5:4',
];

const SECTIONS: readonly SectionDef[] = [
  { name: 'A', chords: [Dm, Dm, G, G, Am, F, C, Em], melody: A_MELODY },
  {
    name: 'B', chords: [F, C, G, Dm, F, C, Em, G],
    melody: [
      '0:C6:2 3:A5:1 4:C6:2 7:D6:1 8:C6:4 12:A5:4',
      '0:E6:2 3:D6:1 4:C6:2 7:G5:1 8:E5:4 12:G5:4',
      '0:D6:2 3:B5:1 4:G5:2 7:B5:1 8:D6:6 14:B5:2',
      '0:A5:2 3:F5:1 4:D5:2 7:F5:1 8:A5:4 12:D6:4',
      '0:C6:2 3:A5:1 4:F5:2 7:A5:1 8:C6:4 12:D6:2 14:E6:2',
      '0:E6:3 3:D6:1 4:C6:2 6:D6:2 8:E6:4 12:G5:4',
      '0:B5:2 3:G5:1 4:E5:2 7:G5:1 8:B5:4 12:A5:2 14:G5:2',
      '0:D6:2 2:B5:2 4:G5:2 6:A5:2 8:B5:4 12:D6:4',
    ],
  },
  {
    // ponte: pouca coisa, notas longas, coruja e grilos
    name: 'bridge', chords: [Am, Em, F, Em, Dm, G, Am, G],
    melody: [
      '0:E5:6 8:C5:4 12:A4:4',
      '0:B5:4 6:G5:2 8:E5:8',
      '0:A5:6 8:C6:4 12:A5:4',
      '0:G5:6 8:B5:4 12:E5:4',
      '0:D5:2 2:F5:2 4:A5:2 6:D6:2 8:C6:2 10:A5:2 12:F5:4',
      '0:G5:2 2:B5:2 4:D6:2 6:B5:2 8:G5:2 10:A5:2 12:B5:4',
      '0:A5:2 2:C6:2 4:E6:2 6:C6:2 8:A5:4 12:E5:4',
      '0:D6:2 2:B5:2 4:G5:2 6:B5:2 8:D6:2 10:E6:2 12:D6:4',
    ],
  },
  {
    name: 'A2', chords: [Dm, Dm, G, G, Am, F, C, Dm],
    melody: [...A_MELODY.slice(0, 7), '0:A5:2 2:F5:2 4:D5:4 8:F5:2 10:A5:2 12:D6:4'],
  },
];

export const FOREST_SONG: readonly BarData[] = buildSong(SECTIONS);

const KICKS: readonly (readonly number[])[] = [[0, 8], [0, 6, 10], [0, 3, 6, 10, 14]];
const BASS: readonly BassPattern[] = [
  [[0, 0, 3], [6, 2, 2], [8, 0, 3], [12, 2, 2]],
  [[0, 0, 2], [3, 0, 1], [6, 1, 2], [8, 2, 2], [11, 0, 1], [12, 0, 2], [14, 2, 2]],
  [[0, 0, 2], [3, 0, 1], [4, 2, 1], [6, 1, 2], [8, 0, 2], [10, 2, 1], [11, 0, 1], [12, 2, 2], [14, 1, 1], [15, 0, 1]],
];
// pizzicato saltitante, -1 = pausa
const ARP_SEQ: readonly number[] = [0, -1, 1, 2, -1, 3, 2, -1, 1, -1, 2, 3, -1, 2, 1, -1];
const OWL_BARS: readonly number[] = [3, 17, 27];

export function forestStep(stepIn: number, intensityIn: number): StepEvents {
  const i = clamp01(intensityIn);
  const L = standardLayers(i, 0);
  const { barIdx, s } = locate(stepIn);
  const bar = FOREST_SONG[barIdx] as BarData;
  const notes: VoiceNote[] = [];
  const drums: DrumHit[] = [];
  const isFill = barIdx % 8 === 7;
  const groove = !bar.breakdown;

  // flauta (+ dobra de harmonico uma oitava acima)
  for (const n of bar.melody) {
    if (n.step !== s) continue;
    const vel = s % 4 === 0 ? 0.9 : 0.72;
    notes.push({ voice: 'lead', midi: n.midi, dur: n.dur, vel });
    if (L.octave && n.midi + 12 <= 96) notes.push({ voice: 'lead2', midi: n.midi + 12, dur: n.dur, vel: vel * 0.5 });
  }
  // cordas
  if (s === 0) for (const m of padVoicing(bar.chord)) notes.push({ voice: 'pad', midi: m, dur: STEPS_PER_BAR, vel: bar.breakdown ? 0.95 : 0.7 });
  // baixo balançado (ponte: so notas longas)
  const bassPattern: BassPattern = bar.breakdown ? [[0, 0, 8], [8, 2, 8]] : (BASS[L.bassTier] as BassPattern);
  for (const [st, deg, dur] of bassPattern) {
    if (st === s) notes.push({ voice: 'bass', midi: bassMidi(bassRoot(bar.chord), deg), dur, vel: s % 4 === 0 ? 1 : 0.82 });
  }
  // pizzicato
  const arpIdx = ARP_SEQ[s] as number;
  const arpOn = arpIdx >= 0 && (L.arp16 || (L.arp8 && s % 2 === 0));
  if (arpOn || (bar.breakdown && s % 4 === 0)) {
    const tones = arpTones(bar.chord);
    notes.push({ voice: 'arp', midi: tones[Math.max(0, arpIdx)] as number, dur: 2, vel: s % 4 === 0 ? 0.8 : 0.55 });
  }
  // sino de madeira (contra-batida)
  if (L.bell && (s === 2 || s === 10)) {
    const t = arpTones(bar.chord);
    notes.push({ voice: 'bell', midi: (t[s === 2 ? 2 : 1] as number) + 24, dur: 4, vel: 0.6 });
  }
  // coruja: "hu-HUUU" em poucos compassos
  if (OWL_BARS.includes(barIdx) && L.fx) {
    if (s === 2) notes.push({ voice: 'fx', midi: 67, dur: 2, vel: 0.7 });
    if (s === 5) notes.push({ voice: 'fx', midi: 64, dur: 4, vel: 0.85 });
  }
  // grilos
  if (L.fx && ((barIdx % 2 === 1 && s === 6) || (barIdx % 4 === 2 && s === 14) || (bar.breakdown && s === 10))) {
    drums.push({ kind: 'cricket', vel: bar.breakdown ? 0.8 : 0.55 });
  }

  // percussao tribal
  if (groove) {
    if ((KICKS[L.kickTier] as readonly number[]).includes(s)) drums.push({ kind: 'kick', vel: s === 0 ? 1 : 0.8 });
    if (s === 4 || s === 12) drums.push({ kind: 'snare', vel: 0.7 });
    if (L.clap && (s === 6 || s === 14)) drums.push({ kind: 'clap', vel: 0.6 });
    if (L.kickTier === 2 && s === 11) drums.push({ kind: 'tom', vel: 0.5, pitch: 150 });
    if (L.tamb && s % 4 === 2) drums.push({ kind: 'tamb', vel: 0.5 });
  }
  if (L.hats && s % 2 === 0) drums.push({ kind: L.hats16 && (s === 6 || s === 14) ? 'ohat' : 'hat', vel: s % 4 === 0 ? 0.5 : 0.7 });
  if (L.hats16 && s % 2 === 1) drums.push({ kind: 'hat', vel: 0.3 });
  // viradas de tom-tom no fim de cada secao (sempre presentes; mais cheias com tomFill)
  if (isFill) {
    if (s === 12) drums.push({ kind: 'tom', vel: 0.7, pitch: 130 });
    if (s === 14) drums.push({ kind: 'tom', vel: 0.8, pitch: 110 });
    if (s === 15) drums.push({ kind: 'tom', vel: 0.9, pitch: 90 });
    if (L.tomFill && (s === 8 || s === 10)) drums.push({ kind: 'tom', vel: 0.7, pitch: s === 8 ? 190 : 160 });
  }
  if (barIdx % 8 === 0 && s === 0 && L.crash) drums.push({ kind: 'crash', vel: 0.6 });
  return { notes, drums };
}

export const FOREST_SCORE: WorldScore = {
  world: 'forest', bpmMin: FOREST_BPM_MIN, bpmMax: FOREST_BPM_MAX, scalePcs: FOREST_SCALE, swing: 0.16, song: FOREST_SONG,
  tempo: (i) => tempoBetween(FOREST_BPM_MIN, FOREST_BPM_MAX, i),
  layers: (i) => standardLayers(i, 0),
  step: forestStep,
};
