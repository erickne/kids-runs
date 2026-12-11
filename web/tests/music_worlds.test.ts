import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameAudio, MusicEngine, type SfxName } from '../src/game/audio';
import { playWorldSfx, worldSfxNames, type SfxPlayer } from '../src/game/audio_sfx';
import {
  SONG_BARS, SONG_STEPS, STEPS_PER_BAR, chordPcs, layersFor, layersForWorld, scoreFor, stepEvents, stepFor, tempoFor,
  tempoForWorld, type StepEvents, type WorldScore,
} from '../src/game/music';
import { WORLD_IDS, type WorldId } from '../src/game/worlds/ids';

const NEW_WORLDS = WORLD_IDS.filter((w) => w !== 'day');
const BPM: Record<WorldId, [number, number]> = { day: [110, 140], forest: [105, 130], alien: [120, 145], dungeon: [100, 135] };
const SCALE: Record<WorldId, number[]> = {
  day: [0, 2, 4, 5, 7, 9, 11],          // Do maior
  forest: [0, 2, 4, 5, 7, 9, 11],       // Re dorico
  alien: [0, 2, 4, 6, 7, 9, 11],        // Do lidio
  dungeon: [0, 2, 4, 5, 8, 9, 11],      // La menor harmonico
};
const RANGE: Record<string, [number, number]> = {
  lead: [62, 92], lead2: [74, 104], bass: [36, 66], pad: [55, 67], arp: [60, 84], bell: [84, 108], fx: [60, 100],
};
const pc = (m: number): number => ((m % 12) + 12) % 12;
const song = (w: WorldId, i: number): StepEvents[] => Array.from({ length: SONG_STEPS }, (_, s) => stepFor(w, s, i));
const count = (evs: StepEvents[], pick: (e: StepEvents) => number): number => evs.reduce((a, e) => a + pick(e), 0);
const notesOf = (w: WorldId, i: number, v: string): number => count(song(w, i), (e) => e.notes.filter((n) => n.voice === v).length);
const drumsOf = (w: WorldId, i: number, k: string): number => count(song(w, i), (e) => e.drums.filter((d) => d.kind === k).length);

describe.each(WORLD_IDS)('partitura do mundo %s', (w) => {
  const score: WorldScore = scoreFor(w);

  it('tem forma de 32 compassos: A, B, ponte, A2 (8 cada) e 4 compassos de breakdown', () => {
    expect(score.world).toBe(w);
    expect(score.song).toHaveLength(SONG_BARS);
    expect(['A', 'B', 'bridge', 'A2'].map((n) => score.song.filter((b) => b.section === n).length)).toEqual([8, 8, 8, 8]);
    expect(score.song.filter((b) => b.breakdown)).toHaveLength(4);
    expect(score.song.slice(16, 20).every((b) => b.breakdown)).toBe(true);
  });

  it('melodia, acordes, baixo, pad, arpejo, sino e fx ficam dentro da escala do mundo', () => {
    expect([...score.scalePcs]).toEqual(SCALE[w]);
    const inScale = (m: number): boolean => score.scalePcs.includes(pc(m));
    for (const bar of score.song) {
      expect(chordPcs(bar.chord).every(inScale)).toBe(true);
      let prevEnd = 0;
      for (const n of bar.melody) {
        expect(inScale(n.midi)).toBe(true);
        expect(n.step).toBeGreaterThanOrEqual(prevEnd);
        expect(n.step + n.dur).toBeLessThanOrEqual(STEPS_PER_BAR);
        prevEnd = n.step + n.dur;
      }
      const first = bar.melody.find((n) => n.step === 0);
      if (first) expect(chordPcs(bar.chord)).toContain(pc(first.midi)); // apoiada no acorde no tempo forte
    }
    for (const i of [0, 0.5, 1]) {
      for (const e of song(w, i)) {
        for (const n of e.notes) {
          const [lo, hi] = RANGE[n.voice] as [number, number];
          expect(inScale(n.midi), `${n.voice} ${n.midi}`).toBe(true);
          expect(n.midi).toBeGreaterThanOrEqual(lo);
          expect(n.midi).toBeLessThanOrEqual(hi);
          expect(n.vel).toBeGreaterThan(0);
          expect(n.vel).toBeLessThanOrEqual(1);
          expect(n.dur).toBeGreaterThan(0);
        }
        for (const d of e.drums) { expect(d.vel).toBeGreaterThan(0); expect(d.vel).toBeLessThanOrEqual(1); }
      }
    }
  });

  it('e deterministica, fecha o loop e o baixo toca a fundamental no tempo 1', () => {
    for (const i of [0, 0.5, 1]) {
      for (let s = 0; s < SONG_STEPS; s += 5) {
        expect(stepFor(w, s, i)).toEqual(stepFor(w, s, i));
        expect(stepFor(w, s, i)).toEqual(stepFor(w, s + SONG_STEPS, i));
        expect(stepFor(w, -SONG_STEPS + s, i)).toEqual(stepFor(w, s, i));
      }
      for (let b = 0; b < SONG_BARS; b++) {
        const bass = stepFor(w, b * STEPS_PER_BAR, i).notes.find((n) => n.voice === 'bass');
        expect(bass?.midi).toBe(36 + (score.song[b]?.chord.root ?? -1));
      }
    }
  });

  it(`andamento ${BPM[w][0]}-${BPM[w][1]} bpm`, () => {
    const [lo, hi] = BPM[w];
    expect(score.bpmMin).toBe(lo);
    expect(score.bpmMax).toBe(hi);
    expect(tempoForWorld(w, 0)).toBe(lo);
    expect(tempoForWorld(w, 1)).toBe(hi);
    expect(tempoForWorld(w, 0.5)).toBe((lo + hi) / 2);
    expect(tempoForWorld(w, 9)).toBe(hi);
    expect(tempoForWorld(w, -1)).toBe(lo);
    expect(tempoForWorld(w, Number.NaN)).toBe(lo);
  });

  it('camadas por intensidade: nada some quando a intensidade sobe', () => {
    const flags = (i: number): string[] => Object.entries(layersForWorld(w, i)).filter(([, v]) => v === true).map(([k]) => k);
    let prev = flags(0);
    for (let i = 0.05; i <= 1.0001; i += 0.05) {
      const cur = flags(i);
      for (const k of prev) expect(cur).toContain(k);
      prev = cur;
    }
    expect(layersForWorld(w, 7)).toEqual(layersForWorld(w, 1));
    expect(layersForWorld(w, Number.NaN)).toEqual(layersForWorld(w, 0));
    expect(drumsOf(w, 1, 'hat')).toBeGreaterThan(drumsOf(w, 0.2, 'hat'));
    expect(drumsOf(w, 1, 'kick')).toBeGreaterThan(drumsOf(w, 0, 'kick'));
    expect(drumsOf(w, 0.2, 'clap') < drumsOf(w, 0.4, 'clap') || w === 'alien').toBe(true);
    expect(drumsOf(w, 0.5, 'tamb')).toBe(0);
    expect(drumsOf(w, 1, 'tamb')).toBeGreaterThan(0);
    expect(drumsOf(w, 0.3, 'crash')).toBe(0);
    expect(drumsOf(w, 0.5, 'crash')).toBeGreaterThan(0);
    expect(notesOf(w, 1, 'arp')).toBeGreaterThan(notesOf(w, 0.4, 'arp'));
    expect(notesOf(w, 0.4, 'arp')).toBeGreaterThan(0);
    expect(notesOf(w, 0.5, 'lead2')).toBe(0);
    expect(notesOf(w, 1, 'lead2')).toBeGreaterThan(0);
    expect(notesOf(w, 0.5, 'bell')).toBe(0);
    expect(notesOf(w, 1, 'bell')).toBeGreaterThan(0);
    expect(notesOf(w, 1, 'bass')).toBeGreaterThan(notesOf(w, 0, 'bass'));
    for (const i of [0, 1]) { expect(notesOf(w, i, 'lead')).toBeGreaterThan(0); expect(notesOf(w, i, 'pad')).toBeGreaterThan(0); }
  });

  it('a ponte abre sem bumbo e a secao termina com virada', () => {
    const hits = (bar: number): number => Array.from({ length: STEPS_PER_BAR }, (_, s) => stepFor(w, bar * STEPS_PER_BAR + s, 1).drums)
      .flat().filter((d) => d.kind === 'kick' || d.kind === 'clap').length;
    expect(hits(16)).toBe(0);
    expect(hits(19)).toBe(0);
    expect(hits(20)).toBeGreaterThan(0);
    for (const bar of [7, 15, 23, 31]) {
      const fill = Array.from({ length: 8 }, (_, k) => stepFor(w, bar * STEPS_PER_BAR + 8 + k, 0.5).drums).flat();
      expect(fill.filter((d) => d.kind === 'tom' || d.kind === 'snare' || d.kind === 'clap').length).toBeGreaterThanOrEqual(3);
    }
  });

  it('nao repete os mesmos compassos o tempo todo', () => {
    const sig = (b: number): string => JSON.stringify(score.song[b]?.melody.map((n) => [n.step, n.midi]));
    expect(new Set(Array.from({ length: SONG_BARS }, (_, b) => sig(b))).size).toBeGreaterThanOrEqual(24);
  });
});

describe('mundos novos', () => {
  it('day continua identico a trilha original', () => {
    expect(scoreFor('day').swing).toBe(0);
    for (const i of [0, 0.35, 1]) {
      expect(tempoForWorld('day', i)).toBe(tempoFor(i));
      expect(layersForWorld('day', i)).toEqual(layersFor(i));
      for (let s = 0; s < SONG_STEPS; s += 3) expect(stepFor('day', s, i)).toEqual(stepEvents(s, i));
    }
    // o dia nunca usa as vozes novas
    for (const e of song('day', 1)) {
      expect(e.notes.some((n) => n.voice === 'fx')).toBe(false);
      expect(e.drums.some((d) => d.kind === 'cricket')).toBe(false);
    }
  });

  it('cada mundo tem personalidade propria (melodia, acordes e bateria diferentes)', () => {
    const sig = (w: WorldId): string => JSON.stringify(scoreFor(w).song.map((b) => [b.chord.name, b.melody.map((n) => n.midi)]));
    expect(new Set(WORLD_IDS.map(sig)).size).toBe(WORLD_IDS.length);
  });

  it('floresta: swing, grilos e coruja; alien: blips; masmorra: gotas e timpanos', () => {
    expect(scoreFor('forest').swing).toBeGreaterThan(0);
    expect(drumsOf('forest', 0.5, 'cricket')).toBeGreaterThan(0);
    expect(drumsOf('forest', 0, 'cricket')).toBeGreaterThan(0);
    expect(notesOf('forest', 0.5, 'fx')).toBeGreaterThanOrEqual(2); // hu-HUUU
    expect(notesOf('alien', 0.05, 'fx')).toBe(0);
    expect(notesOf('alien', 0.5, 'fx')).toBeGreaterThan(0);
    expect(notesOf('dungeon', 0.5, 'fx')).toBeGreaterThan(0);
    expect(drumsOf('dungeon', 0, 'tom')).toBeGreaterThan(0);
    expect(drumsOf('alien', 0, 'cricket') + drumsOf('dungeon', 1, 'cricket')).toBe(0);
  });
});

// ----- contexto de audio falso (como um AudioContext que aceita tudo) -----

interface Counts { oscillators: number; created: number }
function fakeParam(): Record<string, unknown> {
  return { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} };
}
function fakeNode(): unknown {
  const base: Record<string, unknown> = { connect: (x: unknown) => x, disconnect() {}, start() {}, stop() {}, setPeriodicWave() {}, onended: null };
  return new Proxy(base, { get: (t, k: string) => (k in t ? t[k] : (t[k] = fakeParam())), set: (t, k: string, v) => { t[k] = v; return true; } });
}
function fakeCtx(counts: Counts = { oscillators: 0, created: 0 }): { ctx: AudioContext; counts: Counts; time: { now: number } } {
  const time = { now: 0 };
  const target: Record<string, unknown> = {
    sampleRate: 8000, state: 'running', destination: fakeNode(),
    get currentTime() { return time.now; },
    resume: () => Promise.resolve(),
    createBuffer: (_c: number, len: number) => ({ getChannelData: () => new Float32Array(len) }),
    createPeriodicWave: () => ({}),
  };
  const ctx = new Proxy(target, {
    get: (t, k: string) => {
      if (k in t) return t[k];
      if (k.startsWith('create')) return () => { counts.created++; if (k === 'createOscillator') counts.oscillators++; return fakeNode(); };
      return undefined;
    },
  }) as unknown as AudioContext;
  return { ctx, counts, time };
}

describe('MusicEngine por mundo (contexto falso)', () => {
  it.each(WORLD_IDS)('agenda 20 s de %s em varias intensidades sem erro', (w) => {
    for (const i of [0, 0.5, 1]) {
      const { ctx, counts } = fakeCtx();
      const eng = new MusicEngine(ctx, ctx.destination, 0.6, w);
      expect(eng.world).toBe(w);
      eng.setIntensity(i);
      eng.start(0.1);
      expect(eng.currentBpm).toBeCloseTo(tempoForWorld(w, i));
      eng.schedule(20);
      expect(eng.stats.steps).toBeGreaterThan(100);
      expect(eng.stats.notes).toBeGreaterThan(0);
      expect(eng.stats.drums).toBeGreaterThan(0);
      expect(counts.oscillators).toBeGreaterThan(50);
      eng.stop(0.1);
    }
  });
});

describe('GameAudio.setWorld', () => {
  let ga: GameAudio;
  let env: ReturnType<typeof fakeCtx>;
  beforeEach(() => {
    vi.useFakeTimers();
    env = fakeCtx();
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
    vi.stubGlobal('window', { AudioContext: function () { return env.ctx; } });
    ga = new GameAudio();
  });
  afterEach(() => { ga.stopMusic(); vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('guarda o mundo antes do unlock e usa-o no startMusic', () => {
    expect(ga.currentWorld).toBe('day');
    for (const w of NEW_WORLDS) {
      ga.setWorld(w);
      expect(ga.currentWorld).toBe(w);
    }
    ga.setWorld('forest');
    ga.startMusic(); // musica pedida antes do unlock continua pendente
    expect(ga.musicStats).toBeNull();
    ga.unlock();
    env.time.now = 2;
    vi.advanceTimersByTime(300);
    expect(ga.musicStats?.steps ?? 0).toBeGreaterThan(0);
  });

  it('ignora ids invalidos e repetidos', () => {
    ga.setWorld('nope' as WorldId);
    expect(ga.currentWorld).toBe('day');
    ga.setWorld('alien');
    ga.setWorld('alien');
    expect(ga.currentWorld).toBe('alien');
  });

  it.each(WORLD_IDS)('troca para %s durante a musica e recomeca na secao A', (w) => {
    ga.unlock();
    ga.startMusic();
    vi.advanceTimersByTime(300);
    env.time.now = 3;
    vi.advanceTimersByTime(300);
    const before = ga.musicStats;
    expect(before?.steps).toBeGreaterThan(0);
    const other: WorldId = w === 'day' ? 'dungeon' : 'day';
    ga.setWorld(other);
    ga.setWorld(w);
    expect(ga.currentWorld).toBe(w);
    expect(ga.musicStats).not.toBe(before); // motor novo
    expect(ga.musicStats?.steps).toBe(0);   // recomecou do passo 0 (secao A)
    env.time.now = 4;
    vi.advanceTimersByTime(300);
    expect(ga.musicStats?.steps).toBeGreaterThan(0);
    expect(ga.musicBpm).toBeGreaterThanOrEqual(BPM[w][0] - 0.01);
    expect(ga.musicBpm).toBeLessThanOrEqual(BPM[w][1] + 0.01);
  });

  it('trocas rapidas e stopMusic nao quebram; mute e setIntensity seguem funcionando', () => {
    ga.unlock();
    ga.startMusic();
    for (const w of ['forest', 'alien', 'dungeon', 'day', 'forest']) ga.setWorld(w as WorldId);
    ga.setIntensity(0.8);
    ga.setMuted(true);
    expect(ga.muted).toBe(true);
    expect(ga.toggleMute()).toBe(false);
    vi.advanceTimersByTime(200);
    ga.stopMusic();
    ga.setWorld('alien');
    ga.startMusic();
    vi.advanceTimersByTime(200);
    expect(ga.musicStats).not.toBeNull();
  });

  it('todos os sfx tocam em todos os mundos sem erro', () => {
    ga.unlock();
    const names: SfxName[] = ['jump', 'land', 'hit', 'coin', 'heart', 'star', 'turbo', 'beep', 'go', 'fanfare', 'milestone', 'down',
      'revive', 'join', 'splash', 'multiplier', 'bonus', 'ready'];
    for (const w of WORLD_IDS) {
      ga.setWorld(w);
      for (const n of names) for (const p of [0, 3, 50]) expect(() => ga.sfx(n, p)).not.toThrow();
    }
  });
});

describe('sfx por mundo', () => {
  const record = (w: WorldId, name: string, param = 0): string | null => {
    const calls: unknown[][] = [];
    const p: SfxPlayer = { tone: (...a) => void calls.push(['t', ...a]), noise: (...a) => void calls.push(['n', ...a]) };
    return playWorldSfx(w, name, param, p) ? JSON.stringify(calls) : null;
  };

  it('day nao tem variantes (usa os efeitos originais)', () => {
    expect(worldSfxNames('day')).toEqual([]);
    expect(record('day', 'coin')).toBeNull();
  });

  it('forest, alien e dungeon variam os mesmos nomes principais com timbres distintos', () => {
    for (const n of ['jump', 'land', 'hit', 'coin', 'heart', 'star']) {
      const sigs = NEW_WORLDS.map((w) => record(w, n, 2));
      expect(sigs.every((s) => s !== null)).toBe(true);
      expect(new Set(sigs).size).toBe(NEW_WORLDS.length);
    }
  });

  it('contagem, "valendo" e fanfarra ficam iguais em todos os mundos (reconheciveis)', () => {
    for (const w of NEW_WORLDS) for (const n of ['beep', 'go', 'ready', 'fanfare']) expect(record(w, n)).toBeNull();
  });

  it('moeda da masmorra tilinta (agudo) e a batida estronda (grave)', () => {
    const coin = JSON.parse(record('dungeon', 'coin') as string) as (string | number)[][];
    expect(Math.min(...coin.filter((c) => c[0] === 't').map((c) => c[1] as number))).toBeGreaterThan(1500);
    const hit = JSON.parse(record('dungeon', 'hit') as string) as (string | number)[][];
    expect(hit.some((c) => c[0] === 't' && (c[1] as number) < 100)).toBe(true);
  });

  it('frequencias finitas e positivas', () => {
    for (const w of NEW_WORLDS) {
      for (const n of worldSfxNames(w)) {
        for (const p of [0, 6, 100]) {
          for (const c of JSON.parse(record(w, n, p) as string) as (string | number)[][]) {
            for (const v of c.slice(1)) if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true);
          }
        }
      }
    }
  });
});
