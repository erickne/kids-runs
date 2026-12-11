import type { SimEvent } from '../core/sim';

export type SfxName =
  | 'jump' | 'land' | 'hit' | 'coin' | 'heart' | 'star' | 'turbo' | 'beep' | 'go'
  | 'fanfare' | 'milestone' | 'down' | 'revive' | 'join' | 'splash' | 'multiplier' | 'bonus' | 'ready';

export interface SfxCall { readonly name: SfxName; readonly param?: number }

/** Traduz eventos do jogo em efeitos sonoros (puro, testavel). */
export function eventToSfx(e: SimEvent): SfxCall | null {
  switch (e.type) {
    case 'jump': return { name: 'jump' };
    case 'land': return { name: 'land' };
    case 'hit': return { name: 'hit' };
    case 'splash': return { name: 'splash' };
    case 'coin': return { name: 'coin', param: Math.min(6, Math.max(0, Math.round(Math.log2(Math.max(1, e.points / 10))))) };
    case 'heart': return { name: 'heart' };
    case 'star': return { name: 'star' };
    case 'turbo': return { name: 'turbo' };
    case 'countdown': return { name: 'beep', param: e.value };
    case 'start': return { name: 'go' };
    case 'finish': return { name: 'fanfare' };
    case 'milestone': return { name: 'milestone', param: e.percent };
    case 'down': return { name: 'down' };
    case 'revive': return { name: 'revive' };
    case 'joined': return { name: 'join' };
    case 'multiplier': return { name: 'multiplier', param: e.value };
    case 'teamBonus': return { name: 'bonus' };
    default: return null;
  }
}

const A_PENTATONIC = [0, 2, 4, 7, 9]; // intervalos de uma pentatonica maior
export const midiToHz = (m: number): number => 440 * 2 ** ((m - 69) / 12);

export interface MusicStep { readonly melody: number | null; readonly bass: number | null }

/** Passo `step` (colcheias) de uma musiquinha em loop de 32 passos; `intensity` 0..1 deixa mais cheia. */
export function musicStep(step: number, intensity: number): MusicStep {
  const s = step % 32;
  const bar = Math.floor(s / 8);
  const roots = [60, 57, 53, 55]; // C - Am - F - G
  const root = roots[bar] as number;
  const bass = s % 4 === 0 ? root - 24 : intensity > 0.5 && s % 4 === 2 ? root - 12 : null;
  const pattern = [0, 2, 1, 3, 4, 3, 2, 1];
  const idx = pattern[s % 8] as number;
  const play = s % 2 === 0 || intensity > 0.4;
  const melody = play ? root + 12 + (A_PENTATONIC[idx % 5] as number) : null;
  return { melody, bass };
}

export class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicTimer: ReturnType<typeof setInterval> | undefined;
  private nextStepTime = 0;
  private step = 0;
  private intensity = 0;
  private playing = false;
  muted: boolean;

  constructor() {
    this.muted = localStorage.getItem('kidsrun.muted') === '1';
  }

  get unlocked(): boolean { return this.ctx?.state === 'running'; }

  /** Precisa ser chamado a partir de um gesto do usuario (clique/tecla). */
  unlock(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);
    }
    void this.ctx.resume();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    localStorage.setItem('kidsrun.muted', m ? '1' : '0');
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.03);
  }

  toggleMute(): boolean { this.setMuted(!this.muted); return this.muted; }

  handle(e: SimEvent): void {
    const s = eventToSfx(e);
    if (s) this.sfx(s.name, s.param);
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol = 0.25, when = 0, slideTo?: number): void {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol = 0.3, lowpass = 800, when = 0): void {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime + when;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = lowpass;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
  }

  sfx(name: SfxName, param = 0): void {
    if (!this.unlocked) return;
    switch (name) {
      case 'jump': this.tone(300, 0.18, 'square', 0.15, 0, 700); break;
      case 'land': this.noise(0.08, 0.25, 500); break;
      case 'hit': this.noise(0.25, 0.5, 1200); this.tone(180, 0.25, 'sawtooth', 0.25, 0, 60); break;
      case 'splash': this.noise(0.2, 0.3, 2500); break;
      case 'coin': this.tone(midiToHz(84 + param), 0.09, 'square', 0.18); this.tone(midiToHz(91 + param), 0.16, 'square', 0.18, 0.07); break;
      case 'heart': [72, 76, 79, 84].forEach((m, i) => this.tone(midiToHz(m), 0.18, 'triangle', 0.25, i * 0.07)); break;
      case 'star': [84, 88, 91, 96, 100].forEach((m, i) => this.tone(midiToHz(m), 0.14, 'sine', 0.2, i * 0.05)); break;
      case 'turbo': this.tone(200, 0.6, 'sawtooth', 0.18, 0, 1200); break;
      case 'beep': this.tone(660, 0.18, 'square', 0.2); break;
      case 'go': this.tone(990, 0.5, 'square', 0.25); this.tone(1320, 0.5, 'triangle', 0.2, 0.05); break;
      case 'ready': this.tone(520, 0.12, 'triangle', 0.2); break;
      case 'milestone': this.tone(midiToHz(72 + param / 25), 0.2, 'triangle', 0.25); this.tone(midiToHz(79 + param / 25), 0.35, 'triangle', 0.25, 0.15); break;
      case 'down': [72, 67, 62, 55].forEach((m, i) => this.tone(midiToHz(m), 0.2, 'sawtooth', 0.18, i * 0.12)); break;
      case 'revive': [60, 67, 72].forEach((m, i) => this.tone(midiToHz(m), 0.15, 'triangle', 0.22, i * 0.08)); break;
      case 'join': this.tone(midiToHz(76), 0.1, 'square', 0.18); this.tone(midiToHz(83), 0.2, 'square', 0.18, 0.09); break;
      case 'multiplier': [0, 4, 7].forEach((o, i) => this.tone(midiToHz(72 + o + param * 2), 0.12, 'square', 0.15, i * 0.05)); break;
      case 'bonus': [76, 79, 83, 88, 91].forEach((m, i) => this.tone(midiToHz(m), 0.18, 'triangle', 0.25, i * 0.06)); break;
      case 'fanfare':
        [[72, 0], [72, 0.15], [72, 0.3], [76, 0.45], [72, 0.7], [76, 0.85], [79, 1.1]].forEach(([m, w]) => this.tone(midiToHz(m as number), 0.3, 'square', 0.2, w as number));
        [60, 64, 67, 72].forEach((m, i) => this.tone(midiToHz(m), 0.9, 'triangle', 0.2, 1.1 + i * 0.02));
        break;
    }
  }

  // ----- musica -----
  setIntensity(v: number): void { this.intensity = Math.min(1, Math.max(0, v)); }

  startMusic(): void {
    if (this.playing || !this.ctx) return;
    this.playing = true;
    this.step = 0;
    this.nextStepTime = this.ctx.currentTime + 0.1;
    this.musicTimer = setInterval(() => this.scheduleMusic(), 80);
  }

  stopMusic(): void {
    this.playing = false;
    clearInterval(this.musicTimer);
  }

  private scheduleMusic(): void {
    if (!this.ctx || !this.playing) return;
    const stepDur = 60 / (112 + 28 * this.intensity) / 2; // colcheia
    while (this.nextStepTime < this.ctx.currentTime + 0.3) {
      const { melody, bass } = musicStep(this.step, this.intensity);
      const wait = Math.max(0, this.nextStepTime - this.ctx.currentTime);
      if (melody !== null) this.tone(midiToHz(melody), stepDur * 0.9, 'triangle', 0.09, wait);
      if (bass !== null) this.tone(midiToHz(bass), stepDur * 1.8, 'sine', 0.16, wait);
      this.nextStepTime += stepDur;
      this.step += 1;
    }
  }
}
