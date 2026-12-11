/** Ferramentas de sintese compartilhadas pelos bancos de vozes de cada mundo (ADSR, osciladores, ruido, pan). */
import type { DrumHit, VoiceNote } from './music_core';

export type BusName = 'lead' | 'bass' | 'pad' | 'arp' | 'drum';

/** Um banco de timbres: traduz notas/batidas da partitura em audio. */
export interface WorldVoices {
  note(t: number, stepDur: number, n: VoiceNote): void;
  drum(t: number, d: DrumHit): void;
  /** frase curta de abertura (~0.45 s) */
  stinger(at: number): void;
}

/** PRNG deterministico (renders offline repetiveis). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Onda de pulso com ciclo de trabalho `duty` (PeriodicWave). */
export function pulseWave(ctx: BaseAudioContext, duty: number): PeriodicWave {
  const N = 48;
  const real = new Float32Array(N + 1);
  const imag = new Float32Array(N + 1);
  for (let n = 1; n <= N; n++) {
    real[n] = (2 * Math.sin(2 * Math.PI * n * duty)) / (Math.PI * n);
    imag[n] = (2 * (1 - Math.cos(2 * Math.PI * n * duty))) / (Math.PI * n);
  }
  return ctx.createPeriodicWave(real, imag);
}

export class SynthKit {
  private panFlip = 1;
  constructor(
    readonly ctx: BaseAudioContext,
    readonly buses: Readonly<Record<BusName, GainNode>>,
    readonly verbDrumSend: GainNode,
    readonly noiseBuf: AudioBuffer,
  ) {}

  /** ADSR exponencial; devolve o instante em que o som termina. */
  adsr(g: AudioParam, t: number, dur: number, peak: number, a: number, d: number, s: number, r: number): number {
    const hold = Math.max(dur, a + d + 0.01);
    g.setValueAtTime(0.0001, t);
    g.linearRampToValueAtTime(peak, t + a);
    g.exponentialRampToValueAtTime(Math.max(peak * s, 0.0001), t + a + d);
    g.setValueAtTime(Math.max(peak * s, 0.0001), t + hold);
    g.exponentialRampToValueAtTime(0.0001, t + hold + r);
    return t + hold + r;
  }

  osc(type: OscillatorType | PeriodicWave, f: number, t0: number, t1: number, detune = 0): OscillatorNode {
    const o = this.ctx.createOscillator();
    if (typeof type === 'string') o.type = type as Exclude<OscillatorType, 'custom'>; else o.setPeriodicWave(type);
    o.frequency.value = f;
    o.detune.value = detune;
    o.start(t0);
    o.stop(t1);
    return o;
  }

  /** Desconecta o final do ramo quando o oscilador de referencia termina. */
  reap(src: AudioScheduledSourceNode, ...nodes: AudioNode[]): void {
    src.onended = () => { for (const n of nodes) n.disconnect(); };
  }

  pan(v: number): StereoPannerNode {
    const p = this.ctx.createStereoPanner();
    p.pan.value = v;
    return p;
  }

  /** Pan que alterna esquerda/direita a cada chamada. */
  flipPan(amount: number): StereoPannerNode {
    this.panFlip = -this.panFlip;
    return this.pan(amount * this.panFlip);
  }

  noiseSrc(t: number, dur: number): AudioBufferSourceNode {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    s.start(t, (t * 7.31) % 1.4);
    s.stop(t + dur);
    return s;
  }

  gain(v: number): GainNode {
    const g = this.ctx.createGain();
    g.gain.value = v;
    return g;
  }

  filter(type: BiquadFilterType, freq: number, q = 1): BiquadFilterNode {
    const f = this.ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    return f;
  }

  /** Envelope percussivo: ataque linear curto e queda exponencial. */
  pluck(g: AudioParam, t: number, peak: number, attack: number, len: number): void {
    g.setValueAtTime(0.0001, t);
    g.linearRampToValueAtTime(peak, t + attack);
    g.exponentialRampToValueAtTime(0.0001, t + len);
  }

  /** Vibrato: LFO senoidal ligado ao detune (cents) de `target`, com entrada gradual. */
  vibrato(target: OscillatorNode, t: number, end: number, hz: number, cents: number, delay: number): void {
    const lfo = this.osc('sine', hz, t, end);
    const depth = this.ctx.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(cents, t + delay + 0.15);
    lfo.connect(depth).connect(target.detune);
    this.reap(lfo, depth);
  }
}
