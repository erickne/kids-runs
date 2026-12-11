import { describe, expect, it } from 'vitest';
import { eventToSfx, midiToHz } from '../src/game/audio';
import {
  C_MAJOR_PCS, SONG, SONG_BARS, SONG_STEPS, STEPS_PER_BAR, arpTones, barAt, chordPcs, layersFor, noteToMidi,
  padVoicing, stepEvents, tempoFor, type StepEvents,
} from '../src/game/music';
import type { SimEvent } from '../src/core/sim';

describe('audio mapping', () => {
  it('maps events to sfx', () => {
    const ev = (e: unknown) => eventToSfx(e as SimEvent);
    expect(ev({ type: 'jump', slot: 0 })?.name).toBe('jump');
    expect(ev({ type: 'hit', slot: 0 })?.name).toBe('hit');
    expect(ev({ type: 'finish' })?.name).toBe('fanfare');
    expect(ev({ type: 'countdown', value: 3 })).toEqual({ name: 'beep', param: 3 });
    expect(ev({ type: 'coin', slot: 0, points: 10 })?.param).toBe(0);
    expect(ev({ type: 'coin', slot: 0, points: 10000 })?.param).toBe(6);
    expect(ev({ type: 'nada' })).toBeNull();
  });
  it('midi to hz', () => {
    expect(midiToHz(69)).toBeCloseTo(440);
    expect(midiToHz(81)).toBeCloseTo(880);
  });
});

const inScale = (m: number): boolean => C_MAJOR_PCS.includes(((m % 12) + 12) % 12);
const song = (i: number): StepEvents[] => Array.from({ length: SONG_STEPS }, (_, s) => stepEvents(s, i));
const count = (evs: StepEvents[], pick: (e: StepEvents) => number): number => evs.reduce((a, e) => a + pick(e), 0);

describe('music composition', () => {
  it('parses note names', () => {
    expect(noteToMidi('C5')).toBe(72);
    expect(noteToMidi('A4')).toBe(69);
    expect(noteToMidi('F#3')).toBe(54);
    expect(() => noteToMidi('H2')).toThrow();
  });

  it('has a 32-bar form: A, B, bridge, A2 (8 bars each)', () => {
    expect(SONG).toHaveLength(SONG_BARS);
    expect(['A', 'B', 'bridge', 'A2'].map((n) => SONG.filter((b) => b.section === n).length)).toEqual([8, 8, 8, 8]);
    expect(SONG.map((b) => b.section).filter((s, i, a) => a.indexOf(s) === i)).toEqual(['A', 'B', 'bridge', 'A2']);
    expect(SONG.filter((b) => b.breakdown)).toHaveLength(4);
  });

  it('every bar has a valid melody inside the scale and the bar', () => {
    for (const bar of SONG) {
      expect(bar.melody.length).toBeGreaterThan(0);
      let prevEnd = 0;
      for (const n of bar.melody) {
        expect(Number.isInteger(n.step) && n.step >= 0 && n.step < STEPS_PER_BAR).toBe(true);
        expect(n.dur).toBeGreaterThan(0);
        expect(n.step + n.dur).toBeLessThanOrEqual(STEPS_PER_BAR); // cabe no compasso
        expect(n.step).toBeGreaterThanOrEqual(prevEnd);           // sem sobreposicao
        prevEnd = n.step + n.dur;
        expect(inScale(n.midi)).toBe(true);
        expect(n.midi).toBeGreaterThanOrEqual(67);
        expect(n.midi).toBeLessThanOrEqual(90);
      }
    }
  });

  it('chords are diatonic triads; the melody is anchored on chord tones on strong beats', () => {
    for (const bar of SONG) {
      const pcs = chordPcs(bar.chord);
      expect(pcs.every(inScale)).toBe(true);
      const first = bar.melody.find((n) => n.step === 0);
      if (first) expect(pcs.includes(first.midi % 12)).toBe(true);
      for (const m of padVoicing(bar.chord)) { expect(m).toBeGreaterThanOrEqual(55); expect(m).toBeLessThan(67); expect(inScale(m)).toBe(true); }
      for (const m of arpTones(bar.chord)) expect(inScale(m)).toBe(true);
    }
  });

  it('is deterministic and loops after the whole song', () => {
    for (const i of [0, 0.5, 1]) {
      for (let s = 0; s < SONG_STEPS; s += 7) {
        expect(stepEvents(s, i)).toEqual(stepEvents(s, i));
        expect(stepEvents(s, i)).toEqual(stepEvents(s + SONG_STEPS, i));
      }
    }
    expect(barAt(32)).toBe(barAt(0));
  });

  it('keeps every voice inside a sane range', () => {
    const range: Record<string, [number, number]> = { lead: [67, 90], lead2: [79, 100], bass: [36, 62], pad: [55, 67], arp: [60, 82], bell: [84, 106] };
    for (const i of [0, 0.5, 1]) {
      for (const e of song(i)) {
        for (const n of e.notes) {
          const [lo, hi] = range[n.voice] as [number, number];
          expect(n.midi).toBeGreaterThanOrEqual(lo);
          expect(n.midi).toBeLessThanOrEqual(hi);
          expect(n.vel).toBeGreaterThan(0);
          expect(n.vel).toBeLessThanOrEqual(1);
          expect(inScale(n.midi)).toBe(true);
        }
        for (const d of e.drums) { expect(d.vel).toBeGreaterThan(0); expect(d.vel).toBeLessThanOrEqual(1); }
      }
    }
  });

  it('bass plays chord roots/fifths on strong beats', () => {
    for (const i of [0, 0.5, 1]) {
      for (let b = 0; b < SONG_BARS; b++) {
        const bass = stepEvents(b * STEPS_PER_BAR, i).notes.find((n) => n.voice === 'bass');
        expect(bass?.midi).toBe(36 + (barAt(b).chord.root));
      }
    }
  });

  it('layers: intensity adds hats, arpeggio, percussion, octave doubling and bells', () => {
    const notes = (i: number, v: string) => count(song(i), (e) => e.notes.filter((n) => n.voice === v).length);
    const drums = (i: number, k: string) => count(song(i), (e) => e.drums.filter((d) => d.kind === k).length);
    expect(drums(0, 'hat') + drums(0, 'ohat')).toBe(0);
    expect(drums(0.2, 'hat')).toBeGreaterThan(0);
    expect(drums(1, 'hat')).toBeGreaterThan(drums(0.2, 'hat'));
    expect(drums(0.2, 'clap')).toBe(0);
    expect(drums(0.4, 'clap')).toBeGreaterThan(0);
    expect(drums(0.5, 'tamb')).toBe(0);
    expect(drums(1, 'tamb')).toBeGreaterThan(0);
    expect(drums(0.3, 'crash')).toBe(0);
    expect(drums(0.5, 'crash')).toBeGreaterThan(0);
    expect(drums(0.5, 'tom')).toBe(0);
    expect(drums(1, 'tom')).toBeGreaterThan(0);
    expect(drums(1, 'kick')).toBeGreaterThan(drums(0, 'kick'));
    // fora do breakdown da ponte (compassos 16-19) nao ha arpejo na intensidade baixa
    const arpOutsideBreakdown = (i: number) => song(i).slice(0, 16 * STEPS_PER_BAR).concat(song(i).slice(20 * STEPS_PER_BAR)).reduce((a, e) => a + e.notes.filter((n) => n.voice === 'arp').length, 0);
    expect(arpOutsideBreakdown(0.1)).toBe(0);
    expect(notes(0.1, 'arp')).toBeGreaterThan(0); // mas a ponte respira com marimba
    expect(notes(0.4, 'arp')).toBeGreaterThan(0);
    expect(notes(1, 'arp')).toBeGreaterThan(notes(0.4, 'arp'));
    expect(notes(0.5, 'lead2')).toBe(0);
    expect(notes(1, 'lead2')).toBeGreaterThan(0);
    expect(notes(0.5, 'bell')).toBe(0);
    expect(notes(1, 'bell')).toBeGreaterThan(0);
    expect(notes(1, 'bass')).toBeGreaterThan(notes(0, 'bass'));
    // a melodia e o pad estao sempre la
    for (const i of [0, 1]) { expect(notes(i, 'lead')).toBeGreaterThan(0); expect(notes(i, 'pad')).toBeGreaterThan(0); }
  });

  it('layers are monotonic (never remove a layer as intensity grows)', () => {
    const flags = (i: number) => Object.entries(layersFor(i)).filter(([, v]) => v === true).map(([k]) => k);
    let prev = flags(0);
    for (let i = 0.05; i <= 1.0001; i += 0.05) {
      const cur = flags(i);
      for (const k of prev) expect(cur).toContain(k);
      prev = cur;
    }
    expect(layersFor(-3)).toEqual(layersFor(0));
    expect(layersFor(7)).toEqual(layersFor(1));
    expect(layersFor(Number.NaN)).toEqual(layersFor(0));
  });

  it('tempo goes 110 -> 140 bpm', () => {
    expect(tempoFor(0)).toBe(110);
    expect(tempoFor(1)).toBe(140);
    expect(tempoFor(0.5)).toBe(125);
    expect(tempoFor(9)).toBe(140);
    expect(tempoFor(-1)).toBe(110);
  });

  it('bridge opens with a drumless breakdown, ends each section with a snare fill', () => {
    const grooveHits = (bar: number) => Array.from({ length: STEPS_PER_BAR }, (_, s) => stepEvents(bar * STEPS_PER_BAR + s, 1).drums)
      .flat().filter((d) => d.kind === 'kick' || d.kind === 'clap').length;
    expect(grooveHits(16)).toBe(0);
    expect(grooveHits(19)).toBe(0);
    expect(grooveHits(20)).toBeGreaterThan(0);
    for (const bar of [7, 15, 23, 31]) {
      const snares = Array.from({ length: 4 }, (_, k) => stepEvents(bar * STEPS_PER_BAR + 12 + k, 0.5).drums.filter((d) => d.kind === 'snare').length);
      expect(snares.every((n) => n >= 1)).toBe(true);
    }
  });

  it('the song never repeats the same two bars forever (A2 reprises the theme, the rest differs)', () => {
    const sig = (b: number) => JSON.stringify(SONG[b]?.melody.map((n) => [n.step, n.midi]));
    const uniq = new Set(Array.from({ length: SONG_BARS }, (_, b) => sig(b)));
    expect(uniq.size).toBeGreaterThanOrEqual(24);
  });
});
