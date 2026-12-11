/**
 * Planeta Alien: dó lídio (F# no lugar do Fá), saltos de pentatônica, 120-145 bpm.
 * Arpejos de pulso/serra com filtro e eco, baixo sub, blips sci-fi, pad etéreo, bateria 808/clap,
 * melodia de "theremin" com vibrato. Alegre e esquisito, nada sinistro.
 */
import {
  STEPS_PER_BAR, arpTones, bassMidi, bassRoot, buildSong, chord, clamp01, locate, padVoicing, standardLayers, tempoBetween,
  type BassPattern, type BarData, type DrumHit, type SectionDef, type StepEvents, type VoiceNote, type WorldScore,
} from './music_core';

export const ALIEN_BPM_MIN = 120;
export const ALIEN_BPM_MAX = 145;
/** Dó lídio. */
export const ALIEN_SCALE: readonly number[] = [0, 2, 4, 6, 7, 9, 11];

const C = chord('C', 0), D = chord('D', 2), G = chord('G', 7);
const Em = chord('Em', 4, true), Bm = chord('Bm', 11, true), Am = chord('Am', 9, true);

const A_MELODY = [
  '0:C5:2 2:G5:2 4:E6:4 8:D6:2 10:B5:2 12:G5:4',
  '0:D5:2 2:A5:2 4:F#6:4 8:E6:2 10:D6:2 12:A5:4',
  '0:E5:2 2:G5:2 4:C6:2 6:E6:2 8:G6:4 12:E6:2 14:C6:2',
  '0:F#5:2 2:A5:2 4:D6:2 6:F#6:2 8:A5:4 12:F#5:2 14:A5:2',
  '0:E5:2 2:B5:2 4:G5:2 6:E6:2 8:B5:6 14:G5:2',
  '0:A5:2 2:F#5:2 4:D6:4 8:A5:2 10:F#6:2 12:D6:4',
  '0:A5:2 2:E6:2 4:C6:2 6:A5:2 8:E5:4 12:A5:2 14:C6:2',
  '0:A5:3 3:F#6:1 4:D6:2 6:A5:2 8:D6:4 12:F#6:4',
];

const SECTIONS: readonly SectionDef[] = [
  { name: 'A', chords: [C, D, C, D, Em, D, Am, D], melody: A_MELODY },
  {
    name: 'B', chords: [G, D, Em, C, G, D, C, D],
    melody: [
      '0:G5:3 3:B5:1 4:D6:2 6:G6:2 8:F#6:4 12:D6:4',
      '0:A5:3 3:D6:1 4:F#6:2 6:A5:2 8:D6:6 14:F#6:2',
      '0:B5:2 2:E6:2 4:G6:4 8:E6:2 10:B5:2 12:G5:4',
      '0:G5:2 2:C6:2 4:E6:2 6:G6:2 8:E6:4 12:C6:4',
      '0:D6:2 2:G6:2 4:B5:2 6:D6:2 8:G5:4 12:B5:4',
      '0:F#6:3 3:E6:1 4:D6:2 6:A5:2 8:F#5:4 12:A5:4',
      '0:E6:4 4:G6:2 6:E6:2 8:C6:2 10:E6:2 12:G5:4',
      '0:A5:2 2:D6:2 4:F#6:4 8:F#6:2 10:D6:2 12:A5:4',
    ],
  },
  {
    name: 'bridge', chords: [Am, Em, C, D, Em, Bm, G, D],
    melody: [
      '0:E5:6 8:A5:4 12:C6:4',
      '0:G5:6 8:B5:8',
      '0:E6:6 8:G5:4 12:C6:4',
      '0:F#5:6 8:A5:4 12:D6:4',
      '0:E5:2 2:G5:2 4:B5:4 8:E6:2 10:B5:2 12:G5:4',
      '0:B5:2 2:D6:2 4:F#6:4 8:D6:2 10:B5:2 12:F#5:4',
      '0:G5:2 2:B5:2 4:D6:4 8:G6:2 10:D6:2 12:B5:4',
      '0:D6:2 2:F#6:2 4:A5:2 6:D6:2 8:F#6:2 10:A5:2 12:D6:4',
    ],
  },
  {
    name: 'A2', chords: [C, D, C, D, Em, D, G, C],
    melody: [...A_MELODY.slice(0, 6), '0:G5:2 2:B5:2 4:D6:2 6:G6:2 8:D6:4 12:B5:4', '0:E6:2 2:C6:2 4:G5:2 6:E5:2 8:C6:4 12:G5:4'],
  },
];

export const ALIEN_SONG: readonly BarData[] = buildSong(SECTIONS);

const KICKS: readonly (readonly number[])[] = [[0, 10], [0, 6, 10], [0, 4, 8, 12]];
const BASS: readonly BassPattern[] = [
  [[0, 0, 4], [6, 0, 2], [8, 0, 4], [14, 2, 2]],
  [[0, 0, 3], [3, 0, 1], [6, 1, 2], [8, 0, 3], [11, 2, 1], [12, 0, 2], [14, 1, 2]],
  [[0, 0, 2], [2, 1, 1], [3, 0, 1], [6, 0, 1], [7, 1, 1], [8, 0, 2], [10, 2, 1], [11, 0, 1], [12, 0, 2], [14, 2, 1], [15, 1, 1]],
];
const ARP_SEQ: readonly number[] = [0, 1, 2, 3, 2, 1, 3, 2, 0, 1, 2, 3, 1, 2, 3, 1];

export function alienStep(stepIn: number, intensityIn: number): StepEvents {
  const i = clamp01(intensityIn);
  const L = standardLayers(i, 0.2);
  const { barIdx, s } = locate(stepIn);
  const bar = ALIEN_SONG[barIdx] as BarData;
  const notes: VoiceNote[] = [];
  const drums: DrumHit[] = [];
  const isFill = barIdx % 8 === 7;
  const groove = !bar.breakdown;

  // theremin (+ dobra cristalina na oitava)
  for (const n of bar.melody) {
    if (n.step !== s) continue;
    const vel = s % 4 === 0 ? 0.95 : 0.78;
    notes.push({ voice: 'lead', midi: n.midi, dur: n.dur, vel });
    if (L.octave && n.midi + 12 <= 96) notes.push({ voice: 'lead2', midi: n.midi + 12, dur: n.dur, vel: vel * 0.5 });
  }
  if (s === 0) for (const m of padVoicing(bar.chord)) notes.push({ voice: 'pad', midi: m, dur: STEPS_PER_BAR, vel: bar.breakdown ? 0.95 : 0.7 });
  const bassPattern: BassPattern = bar.breakdown ? [[0, 0, 8], [8, 0, 8]] : (BASS[L.bassTier] as BassPattern);
  for (const [st, deg, dur] of bassPattern) {
    if (st === s) notes.push({ voice: 'bass', midi: bassMidi(bassRoot(bar.chord), deg), dur, vel: s % 4 === 0 ? 1 : 0.85 });
  }
  const tones = arpTones(bar.chord);
  if (L.arp16 || (L.arp8 && s % 2 === 0) || (bar.breakdown && s % 4 === 0)) {
    notes.push({ voice: 'arp', midi: tones[ARP_SEQ[s] as number] as number, dur: 2, vel: s % 4 === 0 ? 0.8 : 0.55 });
  }
  if (L.bell && (s === 2 || s === 10)) notes.push({ voice: 'bell', midi: (tones[s === 2 ? 2 : 1] as number) + 24, dur: 4, vel: 0.6 });
  // blips sci-fi ("bip-boop") em compassos alternados; na ponte flutuam no vazio
  if (L.fx) {
    if (groove && barIdx % 2 === 0 && (s === 3 || s === 11)) notes.push({ voice: 'fx', midi: (tones[s === 3 ? 3 : 2] as number) + 12, dur: 1, vel: 0.7 });
    if (bar.breakdown && (s === 6 || s === 14)) notes.push({ voice: 'fx', midi: (tones[s === 6 ? 2 : 3] as number) + 12, dur: 1, vel: 0.6 });
  }

  if (groove) {
    if ((KICKS[L.kickTier] as readonly number[]).includes(s)) drums.push({ kind: 'kick', vel: s === 0 ? 1 : 0.85 });
    if (L.kickTier === 2 && barIdx % 2 === 1 && s === 14) drums.push({ kind: 'kick', vel: 0.6 });
    if (s === 4 || s === 12) {
      drums.push({ kind: 'snare', vel: 0.8 });
      if (L.clap) drums.push({ kind: 'clap', vel: 0.75 });
    }
    if (L.tamb && s % 4 === 2) drums.push({ kind: 'tamb', vel: 0.5 });
  }
  if (L.hats && s % 2 === 0) drums.push({ kind: L.hats16 && (s === 6 || s === 14) ? 'ohat' : 'hat', vel: s % 4 === 0 ? 0.5 : 0.7 });
  if (L.hats16 && s % 2 === 1) drums.push({ kind: 'hat', vel: 0.3 });
  // viradas: rufo de palmas eletronicas (+ toms 808 nas intensidades altas)
  if (isFill && s >= 13) drums.push({ kind: 'clap', vel: 0.5 + 0.15 * (s - 13) });
  if (isFill && L.tomFill && (s === 8 || s === 10)) drums.push({ kind: 'tom', vel: 0.8, pitch: s === 8 ? 180 : 140 });
  if (isFill && s === 15 && L.tomFill) drums.push({ kind: 'tom', vel: 0.9, pitch: 100 });
  if (barIdx % 8 === 0 && s === 0 && L.crash) drums.push({ kind: 'crash', vel: 0.7 });
  return { notes, drums };
}

export const ALIEN_SCORE: WorldScore = {
  world: 'alien', bpmMin: ALIEN_BPM_MIN, bpmMax: ALIEN_BPM_MAX, scalePcs: ALIEN_SCALE, swing: 0, song: ALIEN_SONG,
  tempo: (i) => tempoBetween(ALIEN_BPM_MIN, ALIEN_BPM_MAX, i),
  layers: (i) => standardLayers(i, 0.2),
  step: alienStep,
};
