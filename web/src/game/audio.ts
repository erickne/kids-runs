import type { SimEvent } from '../core/sim';
import { STEPS_PER_BAR, midiToHz, scoreFor, type DrumHit, type VoiceNote, type WorldScore } from './music';
import { SynthKit, mulberry32, pulseWave, type WorldVoices } from './audio_kit';
import { ForestVoices } from './audio_forest';
import { AlienVoices } from './audio_alien';
import { DungeonVoices } from './audio_dungeon';
import { playWorldSfx } from './audio_sfx';
import { DEFAULT_WORLD, isWorldId, type WorldId } from './worlds/ids';

export { midiToHz };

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
    case 'bossStart': return { name: 'milestone', param: 75 };
    case 'bossFight': return { name: 'go' };
    case 'bossHit': return { name: 'coin', param: Math.min(6, 2 + e.step) };
    case 'bossPlayerDone': return { name: 'bonus' };
    case 'bossDefeated': return e.tired ? { name: 'revive' } : { name: 'fanfare' };
    default: return null;
  }
}

// =====================================================================================
// Sintetizador da trilha (aceita qualquer BaseAudioContext: AudioContext ou Offline)
// =====================================================================================

const LOOKAHEAD = 0.25;      // s agendados a frente
const TICK_MS = 30;          // periodo do agendador
const TEMPO_TAU = 1.5;       // s: suavizacao da mudanca de andamento
const MUSIC_LEVEL = 0.62;    // ganho do bus da musica (abaixo dos SFX)

const impulseCache = new WeakMap<BaseAudioContext, Map<number, AudioBuffer>>();
/** Reverb curto e "de sala": ruido decrescente e cada vez mais escuro. */
export function makeImpulse(ctx: BaseAudioContext, seconds = 1.2): AudioBuffer {
  const perCtx = impulseCache.get(ctx) ?? new Map<number, AudioBuffer>();
  impulseCache.set(ctx, perCtx);
  const cached = perCtx.get(seconds);
  if (cached) return cached;
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const rnd = mulberry32(1234 + ch * 77);
    const d = buf.getChannelData(ch);
    let y = 0;
    for (let i = 0; i < len; i++) {
      const p = i / len;
      y += (0.65 - 0.5 * p) * ((rnd() * 2 - 1) - y);
      d[i] = y * (1 - p) ** 2.6 * (i < 200 ? i / 200 : 1);
    }
  }
  perCtx.set(seconds, buf);
  return buf;
}

export interface MusicStats { steps: number; notes: number; drums: number; skipped: number }

type BusLevels = readonly [dry: number, delaySend: number, verbSend: number];
interface WorldMix {
  readonly buses: Readonly<Record<'lead' | 'bass' | 'pad' | 'arp' | 'drum', BusLevels>>;
  readonly delayFb: number; readonly delayLp: number; readonly delayRet: number;
  readonly verbSeconds: number; readonly verbRet: number;
  /** ajuste fino de volume do mundo (medido offline, ver relatorio) */
  readonly trim: number;
}

/** Mixagem por mundo. `day` mantem exatamente os valores originais. */
const WORLD_MIX: Readonly<Record<WorldId, WorldMix>> = {
  day: {
    buses: { lead: [0.95, 0.3, 0.18], bass: [1.0, 0, 0], pad: [0.8, 0, 0.35], arp: [0.8, 0.25, 0.22], drum: [0.95, 0, 0] },
    delayFb: 0.3, delayLp: 2400, delayRet: 0.34, verbSeconds: 1.2, verbRet: 0.5, trim: 1,
  },
  // cordas com reverb longo, eco curto e escuro
  forest: {
    buses: { lead: [0.95, 0.2, 0.3], bass: [1.0, 0, 0], pad: [0.8, 0, 0.75], arp: [0.8, 0.15, 0.4], drum: [0.95, 0, 0.12] },
    delayFb: 0.22, delayLp: 1800, delayRet: 0.22, verbSeconds: 3, verbRet: 0.7, trim: 1,
  },
  // eco longo e brilhante
  alien: {
    buses: { lead: [0.9, 0.35, 0.2], bass: [1.0, 0, 0], pad: [0.8, 0.2, 0.5], arp: [0.8, 0.45, 0.25], drum: [0.95, 0, 0.08] },
    delayFb: 0.42, delayLp: 3200, delayRet: 0.42, verbSeconds: 1.8, verbRet: 0.45, trim: 1,
  },
  // eco de caverna
  dungeon: {
    buses: { lead: [0.9, 0.2, 0.35], bass: [1.0, 0, 0], pad: [0.8, 0, 0.6], arp: [0.8, 0.2, 0.4], drum: [0.95, 0, 0.2] },
    delayFb: 0.28, delayLp: 2000, delayRet: 0.3, verbSeconds: 3.6, verbRet: 0.8, trim: 1,
  },
};

export class MusicEngine {
  readonly stats: MusicStats = { steps: 0, notes: 0, drums: 0, skipped: 0 };
  /** Saida do bus da musica (ligada ao `out` recebido). */
  readonly bus: GainNode;
  private readonly mix: GainNode;
  private readonly buses: Record<'lead' | 'bass' | 'pad' | 'arp' | 'drum', GainNode>;
  private readonly score: WorldScore;
  private readonly voices: WorldVoices | null;
  private readonly delay: DelayNode;
  private readonly noiseBuf: AudioBuffer;
  private readonly pulse25: PeriodicWave;
  private readonly nodes: AudioNode[] = [];
  private verbDrumSend!: GainNode;
  private step = 0;
  private nextTime = 0;
  private bpm: number;
  private intensity = 0;
  private panFlip = 1;
  private readonly kit: SynthKit;
  private stopped = false;

  constructor(private readonly ctx: BaseAudioContext, out: AudioNode, level = MUSIC_LEVEL, readonly world: WorldId = DEFAULT_WORLD) {
    const mixDef = WORLD_MIX[world] ?? WORLD_MIX.day;
    this.score = scoreFor(world);
    this.bpm = this.score.bpmMin;
    const mk = <T extends AudioNode>(n: T): T => { this.nodes.push(n); return n; };
    this.bus = mk(ctx.createGain());
    this.bus.gain.value = level * mixDef.trim;
    this.bus.connect(out);
    // "cola" do bus: compressor suave para a mix nunca estourar
    const comp = mk(ctx.createDynamicsCompressor());
    comp.threshold.value = -20; comp.knee.value = 12; comp.ratio.value = 3.5; comp.attack.value = 0.006; comp.release.value = 0.16;
    this.mix = mk(ctx.createGain());
    this.mix.connect(comp).connect(this.bus);

    // efeitos: eco com feedback curto + reverb leve
    this.delay = mk(ctx.createDelay(1));
    this.delay.delayTime.value = 60 / this.score.bpmMin / 4 * 3;
    const fb = mk(ctx.createGain()); fb.gain.value = mixDef.delayFb;
    const fbLp = mk(ctx.createBiquadFilter()); fbLp.type = 'lowpass'; fbLp.frequency.value = mixDef.delayLp;
    this.delay.connect(fbLp).connect(fb).connect(this.delay);
    const delayRet = mk(ctx.createGain()); delayRet.gain.value = mixDef.delayRet;
    this.delay.connect(delayRet).connect(this.mix);
    const verb = mk(ctx.createConvolver()); verb.buffer = makeImpulse(ctx, mixDef.verbSeconds);
    const verbRet = mk(ctx.createGain()); verbRet.gain.value = mixDef.verbRet;
    verb.connect(verbRet).connect(this.mix);

    const bus = (dry: number, dl: number, vb: number): GainNode => {
      const g = mk(ctx.createGain()); g.gain.value = dry;
      g.connect(this.mix);
      if (dl > 0) { const s = mk(ctx.createGain()); s.gain.value = dl; g.connect(s).connect(this.delay); }
      if (vb > 0) { const s = mk(ctx.createGain()); s.gain.value = vb; g.connect(s).connect(verb); }
      return g;
    };
    const lv = mixDef.buses;
    this.buses = {
      lead: bus(...lv.lead), bass: bus(...lv.bass), pad: bus(...lv.pad), arp: bus(...lv.arp), drum: bus(...lv.drum),
    };
    this.verbDrumSend = mk(ctx.createGain()); this.verbDrumSend.gain.value = 0.9;
    this.verbDrumSend.connect(verb);

    // ruido branco compartilhado (2 s)
    const len = Math.floor(ctx.sampleRate * 2);
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const rnd = mulberry32(99);
    const nd = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) nd[i] = rnd() * 2 - 1;
    this.pulse25 = pulseWave(ctx, 0.25);
    this.kit = new SynthKit(ctx, this.buses, this.verbDrumSend, this.noiseBuf);
    this.voices = world === 'forest' ? new ForestVoices(this.kit)
      : world === 'alien' ? new AlienVoices(this.kit)
      : world === 'dungeon' ? new DungeonVoices(this.kit) : null;
  }

  setIntensity(v: number): void { this.intensity = Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0)); }
  get currentBpm(): number { return this.bpm; }
  get currentStep(): number { return this.step; }
  get isStopped(): boolean { return this.stopped; }

  /** Comeca a trilha em `at` (stinger de ~0.45 s e depois o groove). */
  start(at: number, withStinger = true): void {
    this.step = 0;
    this.bpm = this.score.tempo(this.intensity);
    this.nextTime = at;
    if (withStinger && this.voices) {
      this.voices.stinger(at);
      this.nextTime = at + 0.45;
    } else if (withStinger) {
      [72, 76, 79, 84].forEach((m, i) => this.arp(at + i * 0.085, m, i === 3 ? 0.95 : 0.7, 0.4));
      this.crash(at + 0.255, 0.5);
      this.nextTime = at + 0.45;
    }
  }

  /** Agenda todos os passos ate `upTo` (relogio do ctx). Passos ja atrasados sao pulados (aba em segundo plano). */
  schedule(upTo: number): void {
    if (this.stopped) return;
    const now = this.ctx.currentTime;
    while (this.nextTime < upTo) {
      const stepDur = 60 / this.bpm / 4;
      if (this.nextTime >= now - 0.03) this.playStep(this.nextTime, stepDur);
      else this.stats.skipped++;
      this.nextTime += stepDur;
      this.step++;
      this.bpm += (this.score.tempo(this.intensity) - this.bpm) * (1 - Math.exp(-stepDur / TEMPO_TAU));
    }
  }

  /** Fade-out e desmonta o grafo depois que as caudas de eco/reverb acabam. */
  stop(fade = 0.5): void {
    if (this.stopped) return;
    this.stopped = true;
    const t = this.ctx.currentTime;
    this.bus.gain.cancelScheduledValues(t);
    this.bus.gain.setTargetAtTime(0, t, fade / 3);
    setTimeout(() => { for (const n of this.nodes) { try { n.disconnect(); } catch { /* ja desconectado */ } } }, (fade + 2.5) * 1000);
  }

  // ----- passo -----
  private playStep(t: number, stepDur: number): void {
    const ev = this.score.step(this.step, this.intensity);
    this.stats.steps++;
    if (this.step % STEPS_PER_BAR === 0) this.delay.delayTime.setTargetAtTime(stepDur * 3, t, 0.5);
    // balanco: os passos impares chegam um pouco depois (0 = reto, como no dia)
    const at = this.step % 2 === 1 ? t + this.score.swing * stepDur : t;
    for (const n of ev.notes) this.voices ? this.voices.note(at, stepDur, n) : this.playNote(at, stepDur, n);
    for (const d of ev.drums) this.voices ? this.voices.drum(at, d) : this.playDrum(at, d);
    this.stats.notes += ev.notes.length;
    this.stats.drums += ev.drums.length;
  }

  private playNote(t: number, stepDur: number, n: VoiceNote): void {
    const dur = n.dur * stepDur;
    switch (n.voice) {
      case 'lead': this.lead(t, n.midi, dur * 0.94, n.vel); break;
      case 'lead2': this.sparkle(t, n.midi, dur, n.vel); break;
      case 'bass': this.bass(t, n.midi, dur * 0.92, n.vel); break;
      case 'pad': this.pad(t, n.midi, dur, n.vel); break;
      case 'arp': this.arp(t, n.midi, n.vel, 0.22); break;
      case 'bell': this.bell(t, n.midi, n.vel); break;
    }
  }

  private playDrum(t: number, d: DrumHit): void {
    switch (d.kind) {
      case 'kick': this.kick(t, d.vel); break;
      case 'snare': this.snare(t, d.vel); break;
      case 'clap': this.clap(t, d.vel); break;
      case 'hat': this.hat(t, d.vel, 0.035); break;
      case 'ohat': this.hat(t, d.vel, 0.16); break;
      case 'tamb': this.tamb(t, d.vel); break;
      case 'tom': this.tom(t, d.vel, d.pitch ?? 150); break;
      case 'crash': this.crash(t, d.vel); break;
    }
  }

  // ----- helpers de sintese -----
  // helpers: delegam ao kit compartilhado com os bancos de vozes dos outros mundos
  private adsr(g: AudioParam, t: number, dur: number, peak: number, a: number, d: number, s: number, r: number): number {
    return this.kit.adsr(g, t, dur, peak, a, d, s, r);
  }
  private osc(type: OscillatorType | PeriodicWave, f: number, t0: number, t1: number, detune = 0): OscillatorNode {
    return this.kit.osc(type, f, t0, t1, detune);
  }
  private reap(src: AudioScheduledSourceNode, ...nodes: AudioNode[]): void { this.kit.reap(src, ...nodes); }
  private pan(v: number): StereoPannerNode { return this.kit.pan(v); }
  private noiseSrc(t: number, dur: number): AudioBufferSourceNode { return this.kit.noiseSrc(t, dur); }

  // ----- vozes melodicas -----
  /** Lead "toy piano/chiptune": dois pulsos 25% levemente desafinados + triangulo + clique. */
  private lead(t: number, midi: number, dur: number, vel: number): void {
    const f = midiToHz(midi);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.Q.value = 1.2;
    lp.frequency.setValueAtTime(5200, t);
    lp.frequency.setTargetAtTime(1900, t, 0.07);
    const g = this.ctx.createGain();
    const end = this.adsr(g.gain, t, dur, 0.21 * vel, 0.008, 0.14, 0.55, 0.12);
    const o1 = this.osc(this.pulse25, f, t, end + 0.02, -7);
    const o2 = this.osc(this.pulse25, f, t, end + 0.02, 7);
    const tri = this.osc('triangle', f, t, end + 0.02);
    const triG = this.ctx.createGain(); triG.gain.value = 0.7;
    const click = this.osc('sine', f * 3, t, t + 0.09);
    const clickG = this.ctx.createGain();
    clickG.gain.setValueAtTime(0.2, t); clickG.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
    o1.connect(lp); o2.connect(lp); tri.connect(triG).connect(lp); click.connect(clickG).connect(lp);
    lp.connect(g).connect(this.buses.lead);
    this.reap(o1, lp, g, triG, clickG);
  }

  /** Dobra aguda (oitava) brilhante e curta. */
  private sparkle(t: number, midi: number, dur: number, vel: number): void {
    const f = midiToHz(midi);
    const g = this.ctx.createGain();
    const end = this.adsr(g.gain, t, Math.min(dur, 0.25), 0.1 * vel, 0.006, 0.12, 0.3, 0.1);
    const o = this.osc('triangle', f, t, end + 0.02);
    const p = this.pan(0.35 * (this.panFlip = -this.panFlip));
    o.connect(g).connect(p).connect(this.buses.arp);
    this.reap(o, g, p);
  }

  private bass(t: number, midi: number, dur: number, vel: number): void {
    const f = midiToHz(midi);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.Q.value = 3.5;
    lp.frequency.setValueAtTime(1100, t);
    lp.frequency.exponentialRampToValueAtTime(260, t + 0.11);
    const g = this.ctx.createGain();
    const end = this.adsr(g.gain, t, dur, 0.27 * vel, 0.004, 0.1, 0.75, 0.07);
    const saw = this.osc('sawtooth', f, t, end + 0.02);
    const sub = this.osc('sine', f, t, end + 0.02);
    const sawG = this.ctx.createGain(); sawG.gain.value = 0.55;
    saw.connect(sawG).connect(lp);
    const subG = this.ctx.createGain(); subG.gain.value = 0.7;
    sub.connect(subG).connect(g);
    lp.connect(g).connect(this.buses.bass);
    this.reap(saw, lp, g, sawG, subG);
  }

  /** Pad: dois serrotes desafinados por nota, passa-baixa, ataque/solta lentos. */
  private pad(t: number, midi: number, dur: number, vel: number): void {
    const f = midiToHz(midi);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.Q.value = 0.5;
    lp.frequency.setValueAtTime(700, t);
    lp.frequency.linearRampToValueAtTime(1350, t + dur * 0.5);
    const g = this.ctx.createGain();
    const end = this.adsr(g.gain, t, dur, 0.06 * vel, 0.18, 0.3, 0.8, 0.45);
    const a = this.osc('sawtooth', f, t, end + 0.02, -9);
    const b = this.osc('sawtooth', f, t, end + 0.02, 9);
    a.connect(lp); b.connect(lp);
    lp.connect(g).connect(this.buses.pad);
    this.reap(a, lp, g);
  }

  /** Marimba: fundamental + parcial agudo que morre rapido. */
  private arp(t: number, midi: number, vel: number, len: number): void {
    const f = midiToHz(midi);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.25 * vel, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    const o = this.osc('sine', f, t, t + len + 0.02);
    const h = this.osc('sine', f * 3.93, t, t + 0.1);
    const hg = this.ctx.createGain();
    hg.gain.setValueAtTime(0.35, t); hg.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
    const p = this.pan(0.3 * (this.panFlip = -this.panFlip));
    o.connect(g); h.connect(hg).connect(g);
    g.connect(p).connect(this.buses.arp);
    this.reap(o, g, hg, p);
  }

  private bell(t: number, midi: number, vel: number): void {
    const f = midiToHz(midi);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.1 * vel, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    const o = this.osc('sine', f, t, t + 0.62);
    const h = this.osc('sine', f * 2.76, t, t + 0.3);
    const hg = this.ctx.createGain();
    hg.gain.setValueAtTime(0.3, t); hg.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    const p = this.pan(0.5 * (this.panFlip = -this.panFlip));
    o.connect(g); h.connect(hg).connect(g);
    g.connect(p).connect(this.buses.arp);
    this.reap(o, g, hg, p);
  }

  // ----- bateria -----
  private kick(t: number, vel: number): void {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.68 * vel, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(165, t);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.12);
    o.start(t); o.stop(t + 0.32);
    o.connect(g).connect(this.buses.drum);
    this.reap(o, g);
    // clique do ataque
    const c = this.noiseSrc(t, 0.012);
    const hp = this.ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2500;
    const cg = this.ctx.createGain(); cg.gain.value = 0.12 * vel;
    c.connect(hp).connect(cg).connect(this.buses.drum);
    this.reap(c, hp, cg);
  }

  private snare(t: number, vel: number): void {
    const n = this.noiseSrc(t, 0.2);
    const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1900; bp.Q.value = 0.7;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.5 * vel, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
    n.connect(bp).connect(g).connect(this.buses.drum);
    g.connect(this.verbDrumSend);
    const o = this.ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(215, t); o.frequency.exponentialRampToValueAtTime(130, t + 0.07);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.32 * vel, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    o.start(t); o.stop(t + 0.12);
    o.connect(og).connect(this.buses.drum);
    this.reap(n, bp, g);
    this.reap(o, og);
  }

  private clap(t: number, vel: number): void {
    const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 1.1;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    for (let k = 0; k < 3; k++) {
      g.gain.setValueAtTime(0.3 * vel, t + k * 0.011);
      g.gain.exponentialRampToValueAtTime(0.02, t + k * 0.011 + 0.009);
    }
    g.gain.setValueAtTime(0.3 * vel, t + 0.033);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
    const n = this.noiseSrc(t, 0.2);
    n.connect(bp).connect(g).connect(this.buses.drum);
    g.connect(this.verbDrumSend);
    this.reap(n, bp, g);
  }

  private hat(t: number, vel: number, dur: number): void {
    const n = this.noiseSrc(t, dur + 0.02);
    const hp = this.ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7200;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.2 * vel, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(hp).connect(g).connect(this.buses.drum);
    this.reap(n, hp, g);
  }

  private tamb(t: number, vel: number): void {
    const n = this.noiseSrc(t, 0.12);
    const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 6200; bp.Q.value = 2.5;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.16 * vel, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    const p = this.pan(0.4);
    n.connect(bp).connect(g).connect(p).connect(this.buses.drum);
    this.reap(n, bp, g, p);
  }

  private tom(t: number, vel: number, pitch: number): void {
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(pitch * 1.5, t); o.frequency.exponentialRampToValueAtTime(pitch * 0.7, t + 0.2);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.5 * vel, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    o.start(t); o.stop(t + 0.27);
    o.connect(g).connect(this.buses.drum);
    this.reap(o, g);
  }

  private crash(t: number, vel: number): void {
    const n = this.noiseSrc(t, 1.5);
    const hp = this.ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 4800;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.17 * vel, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.3);
    n.connect(hp).connect(g).connect(this.buses.drum);
    g.connect(this.verbDrumSend);
    this.reap(n, hp, g);
  }
}

// =====================================================================================
// GameAudio: contexto real, buses (SFX / musica), mute e SFX
// =====================================================================================

export class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private engine: MusicEngine | null = null;
  private musicTimer: ReturnType<typeof setInterval> | undefined;
  private intensity = 0;
  private playing = false;
  private musicWanted = false; // a rodada pediu musica antes do audio ser liberado
  private world: WorldId = DEFAULT_WORLD;
  muted: boolean;

  constructor() {
    this.muted = localStorage.getItem('kidsrun.muted') === '1';
  }

  get currentWorld(): WorldId { return this.world; }

  get unlocked(): boolean { return this.ctx?.state === 'running'; }

  /** Diagnostico (window.__kidsrun.audio.musicStats). */
  get musicStats(): MusicStats | null { return this.engine?.stats ?? null; }
  get musicBpm(): number | null { return this.engine?.currentBpm ?? null; }

  /** Precisa ser chamado a partir de um gesto do usuario (clique/tecla). */
  unlock(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      // SFX e musica -> master -> limitador -> saida. A musica fica num bus proprio, abaixo dos SFX.
      const limiter = this.ctx.createDynamicsCompressor();
      limiter.threshold.value = -4; limiter.knee.value = 0; limiter.ratio.value = 20;
      limiter.attack.value = 0.002; limiter.release.value = 0.12;
      limiter.connect(this.ctx.destination);
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(limiter);
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = 1.35;
      this.sfxBus.connect(this.master);
      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = 0.6; // musica ~4 dB abaixo do nivel de referencia do engine
      this.musicBus.connect(this.master);
    }
    void this.ctx.resume();
    if (this.musicWanted) this.beginMusic(); // som liberado no meio da rodada: a musica entra agora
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
    if (!this.ctx || !this.sfxBus) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.sfxBus);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol = 0.3, lowpass = 800, when = 0): void {
    if (!this.ctx || !this.sfxBus) return;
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
    src.connect(f).connect(g).connect(this.sfxBus);
    src.start(t);
  }

  sfx(name: SfxName, param = 0): void {
    if (!this.unlocked) return;
    if (this.world !== 'day' && playWorldSfx(this.world, name, param, {
      tone: (f, d, ty, v, w, sl) => this.tone(f, d, ty, v, w, sl),
      noise: (d, v, lp, w) => this.noise(d, v, lp, w),
    })) return;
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
  setIntensity(v: number): void {
    this.intensity = Math.min(1, Math.max(0, v));
    this.engine?.setIntensity(this.intensity);
  }

  /**
   * Muda o mundo (trilha e timbre dos efeitos). Com musica tocando, troca com fade curto e recomeca na
   * secao A; senao so guarda o mundo para o proximo startMusic. Ids desconhecidos sao ignorados.
   */
  setWorld(id: WorldId): void {
    if (!isWorldId(id) || id === this.world) return;
    this.world = id;
    if (!this.playing || !this.ctx || !this.musicBus) return;
    this.engine?.stop(0.35);
    const engine = new MusicEngine(this.ctx, this.musicBus, MUSIC_LEVEL, id);
    engine.setIntensity(this.intensity);
    engine.start(this.ctx.currentTime + 0.3);
    this.engine = engine;
  }

  startMusic(): void {
    this.musicWanted = true;
    this.beginMusic();
  }

  private beginMusic(): void {
    if (this.playing || !this.ctx || !this.musicBus) return;
    this.playing = true;
    const engine = new MusicEngine(this.ctx, this.musicBus, MUSIC_LEVEL, this.world);
    engine.setIntensity(this.intensity);
    engine.start(this.ctx.currentTime + 0.08);
    this.engine = engine;
    this.musicTimer = setInterval(() => this.scheduleMusic(), TICK_MS);
  }

  stopMusic(): void {
    this.musicWanted = false;
    this.playing = false;
    clearInterval(this.musicTimer);
    this.engine?.stop(0.6);
    this.engine = null;
  }

  private scheduleMusic(): void {
    if (!this.ctx || !this.playing || !this.engine) return;
    this.engine.schedule(this.ctx.currentTime + LOOKAHEAD);
  }
}
