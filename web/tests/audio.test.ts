import { describe, expect, it } from 'vitest';
import { eventToSfx, midiToHz, musicStep } from '../src/game/audio';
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
  it('music loops every 32 steps and stays in range', () => {
    for (let i = 0; i < 32; i++) {
      expect(musicStep(i, 0.3)).toEqual(musicStep(i + 32, 0.3));
      const m = musicStep(i, 1);
      if (m.melody !== null) expect(m.melody).toBeGreaterThan(55);
      if (m.bass !== null) expect(m.bass).toBeLessThan(55);
    }
  });
  it('higher intensity plays at least as many notes', () => {
    const n = (v: number) => Array.from({ length: 32 }, (_, i) => musicStep(i, v)).filter((s) => s.melody !== null).length;
    expect(n(1)).toBeGreaterThanOrEqual(n(0));
  });
});
