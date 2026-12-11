/** Timbres da Floresta Noturna: flauta de madeira, pizzicato, baixo de madeira, cordas, tambores tribais, grilos, coruja. */
import { midiToHz, type DrumHit, type VoiceNote } from './music_core';
import type { SynthKit, WorldVoices } from './audio_kit';

export class ForestVoices implements WorldVoices {
  constructor(private readonly k: SynthKit) {}

  note(t: number, stepDur: number, n: VoiceNote): void {
    const dur = n.dur * stepDur;
    switch (n.voice) {
      case 'lead': this.flute(t, n.midi, dur * 0.94, n.vel); break;
      case 'lead2': this.fluteHigh(t, n.midi, Math.min(dur, 0.3), n.vel); break;
      case 'bass': this.bass(t, n.midi, dur * 0.9, n.vel); break;
      case 'pad': this.strings(t, n.midi, dur, n.vel); break;
      case 'arp': this.pizz(t, n.midi, n.vel); break;
      case 'bell': this.chime(t, n.midi, n.vel); break;
      case 'fx': this.owl(t, n.midi, dur, n.vel); break;
    }
  }

  drum(t: number, d: DrumHit): void {
    switch (d.kind) {
      case 'kick': this.frameDrum(t, d.vel); break;
      case 'snare': this.stick(t, d.vel); break;
      case 'clap': this.clave(t, d.vel); break;
      case 'hat': this.shaker(t, d.vel, 0.05); break;
      case 'ohat': this.shaker(t, d.vel, 0.13); break;
      case 'tamb': this.rattle(t, d.vel); break;
      case 'tom': this.tomtom(t, d.vel, d.pitch ?? 140); break;
      case 'crash': this.gong(t, d.vel); break;
      case 'cricket': this.cricket(t, d.vel); break;
    }
  }

  stinger(at: number): void {
    [62, 65, 69, 74].forEach((m, i) => this.pizz(at + i * 0.09, m, i === 3 ? 0.95 : 0.7));
    this.chime(at + 0.27, 98, 0.6);
    this.tomtom(at + 0.27, 0.6, 130);
  }

  /** Flauta de madeira: seno + harmonicos fracos, respiracao e vibrato tardio. */
  private flute(t: number, midi: number, dur: number, vel: number): void {
    const { k } = this;
    const f = midiToHz(midi);
    const g = k.ctx.createGain();
    const end = k.adsr(g.gain, t, dur, 0.2 * vel, 0.035, 0.09, 0.8, 0.1);
    const lp = k.filter('lowpass', 3600, 0.5);
    const o = k.osc('sine', f, t, end + 0.02);
    const h2 = k.osc('sine', f * 2, t, end + 0.02);
    const h3 = k.osc('triangle', f * 3, t, end + 0.02);
    const h2g = k.gain(0.2), h3g = k.gain(0.06);
    o.connect(lp); h2.connect(h2g).connect(lp); h3.connect(h3g).connect(lp);
    k.vibrato(o, t, end + 0.02, 5.3, 9, 0.12);
    // sopro
    const br = k.noiseSrc(t, 0.12);
    const bp = k.filter('bandpass', Math.min(f * 3, 6000), 1.2);
    const bg = k.ctx.createGain();
    bg.gain.setValueAtTime(0.0001, t); bg.gain.linearRampToValueAtTime(0.05 * vel, t + 0.02); bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    br.connect(bp).connect(bg).connect(k.buses.lead);
    lp.connect(g).connect(k.buses.lead);
    k.reap(o, lp, g, h2g, h3g);
    k.reap(br, bp, bg);
  }

  private fluteHigh(t: number, midi: number, dur: number, vel: number): void {
    const { k } = this;
    const g = k.ctx.createGain();
    const end = k.adsr(g.gain, t, dur, 0.07 * vel, 0.02, 0.1, 0.4, 0.1);
    const o = k.osc('sine', midiToHz(midi), t, end + 0.02);
    const p = k.flipPan(0.35);
    o.connect(g).connect(p).connect(k.buses.arp);
    k.reap(o, g, p);
  }

  /** Baixo de madeira "balançado": seno + triangulo, ataque de dedo e queda rapida. */
  private bass(t: number, midi: number, dur: number, vel: number): void {
    const { k } = this;
    const f = midiToHz(midi);
    const lp = k.filter('lowpass', 900, 1);
    lp.frequency.setValueAtTime(1400, t); lp.frequency.exponentialRampToValueAtTime(300, t + 0.14);
    const g = k.ctx.createGain();
    const end = k.adsr(g.gain, t, dur, 0.3 * vel, 0.006, 0.16, 0.55, 0.08);
    const sub = k.osc('sine', f, t, end + 0.02);
    const tri = k.osc('triangle', f, t, end + 0.02);
    const triG = k.gain(0.6);
    sub.connect(g); tri.connect(triG).connect(lp);
    lp.connect(g).connect(k.buses.bass);
    k.reap(sub, lp, g, triG);
  }

  /** Cordas: tres serrotes suaves por nota, ataque lento, solta longa (o reverb longo faz o resto). */
  private strings(t: number, midi: number, dur: number, vel: number): void {
    const { k } = this;
    const f = midiToHz(midi);
    const lp = k.filter('lowpass', 1100, 0.4);
    lp.frequency.setValueAtTime(600, t); lp.frequency.linearRampToValueAtTime(1300, t + dur * 0.6);
    const g = k.ctx.createGain();
    const end = k.adsr(g.gain, t, dur, 0.05 * vel, 0.45, 0.3, 0.85, 0.8);
    const oscs = [-12, 0, 12].map((c) => k.osc('sawtooth', f, t, end + 0.02, c));
    for (const o of oscs) o.connect(lp);
    k.vibrato(oscs[1] as OscillatorNode, t, end + 0.02, 5, 6, 0.4);
    lp.connect(g).connect(k.buses.pad);
    k.reap(oscs[1] as OscillatorNode, lp, g);
  }

  /** Pizzicato: triangulo + parcial, pluck curto com filtro que fecha. */
  private pizz(t: number, midi: number, vel: number): void {
    const { k } = this;
    const f = midiToHz(midi);
    const g = k.ctx.createGain();
    k.pluck(g.gain, t, 0.26 * vel, 0.003, 0.2);
    const lp = k.filter('lowpass', 3500, 0.7);
    lp.frequency.setValueAtTime(3500, t); lp.frequency.exponentialRampToValueAtTime(800, t + 0.14);
    const o = k.osc('triangle', f, t, t + 0.22);
    const h = k.osc('sine', f * 2.01, t, t + 0.1);
    const hg = k.gain(0.25);
    const p = k.flipPan(0.3);
    o.connect(lp); h.connect(hg).connect(lp);
    lp.connect(g).connect(p).connect(k.buses.arp);
    k.reap(o, lp, g, hg, p);
  }

  /** Sino de madeira/bambu: parciais inarmonicos curtos. */
  private chime(t: number, midi: number, vel: number): void {
    const { k } = this;
    const f = midiToHz(midi);
    const g = k.ctx.createGain();
    k.pluck(g.gain, t, 0.09 * vel, 0.004, 0.8);
    const o = k.osc('sine', f, t, t + 0.82);
    const h = k.osc('sine', f * 2.76, t, t + 0.3);
    const hg = k.ctx.createGain();
    k.pluck(hg.gain, t, 0.3, 0.003, 0.25);
    const p = k.flipPan(0.5);
    o.connect(g); h.connect(hg).connect(g);
    g.connect(p).connect(k.buses.arp);
    k.reap(o, g, hg, p);
  }

  /** Coruja: "huu" suave de seno com leve queda de afinacao (fofa, nada de susto). */
  private owl(t: number, midi: number, dur: number, vel: number): void {
    const { k } = this;
    const f = midiToHz(midi);
    const g = k.ctx.createGain();
    const end = k.adsr(g.gain, t, Math.max(dur, 0.18), 0.17 * vel, 0.05, 0.1, 0.7, 0.14);
    const lp = k.filter('lowpass', 900, 0.5);
    const o = k.osc('sine', f, t, end + 0.02);
    o.frequency.setValueAtTime(f * 1.04, t); o.frequency.exponentialRampToValueAtTime(f * 0.97, t + Math.max(dur, 0.18));
    const h = k.osc('sine', f * 2, t, end + 0.02);
    const hg = k.gain(0.18);
    o.connect(lp); h.connect(hg).connect(lp);
    lp.connect(g).connect(k.buses.pad);
    k.reap(o, lp, g, hg);
  }

  // ----- percussao -----
  private frameDrum(t: number, vel: number): void {
    const { k } = this;
    const g = k.ctx.createGain();
    k.pluck(g.gain, t, 0.55 * vel, 0.002, 0.28);
    const o = k.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(125, t); o.frequency.exponentialRampToValueAtTime(58, t + 0.13);
    o.start(t); o.stop(t + 0.3);
    o.connect(g).connect(k.buses.drum);
    k.reap(o, g);
    const n = k.noiseSrc(t, 0.03);
    const bp = k.filter('bandpass', 450, 0.8);
    const ng = k.gain(0.12 * vel);
    n.connect(bp).connect(ng).connect(k.buses.drum);
    k.reap(n, bp, ng);
  }

  /** "Snare" da floresta: estalo de graveto/madeira. */
  private stick(t: number, vel: number): void {
    const { k } = this;
    const o = k.osc('triangle', 900, t, t + 0.07);
    o.frequency.exponentialRampToValueAtTime(520, t + 0.05);
    const g = k.ctx.createGain();
    k.pluck(g.gain, t, 0.22 * vel, 0.001, 0.06);
    o.connect(g).connect(k.buses.drum);
    k.reap(o, g);
    const n = k.noiseSrc(t, 0.06);
    const bp = k.filter('bandpass', 2600, 1);
    const ng = k.ctx.createGain();
    k.pluck(ng.gain, t, 0.2 * vel, 0.001, 0.05);
    n.connect(bp).connect(ng).connect(k.buses.drum);
    ng.connect(k.verbDrumSend);
    k.reap(n, bp, ng);
  }

  private clave(t: number, vel: number): void {
    const { k } = this;
    const g = k.ctx.createGain();
    k.pluck(g.gain, t, 0.16 * vel, 0.001, 0.07);
    const a = k.osc('sine', 1900, t, t + 0.08);
    const b = k.osc('sine', 2530, t, t + 0.08);
    const p = k.flipPan(0.4);
    a.connect(g); b.connect(g);
    g.connect(p).connect(k.buses.drum);
    k.reap(a, g, p);
  }

  private shaker(t: number, vel: number, dur: number): void {
    const { k } = this;
    const n = k.noiseSrc(t, dur + 0.03);
    const hp = k.filter('highpass', 5200);
    const g = k.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.11 * vel, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(hp).connect(g).connect(k.buses.drum);
    k.reap(n, hp, g);
  }

  private rattle(t: number, vel: number): void {
    const { k } = this;
    const n = k.noiseSrc(t, 0.14);
    const bp = k.filter('bandpass', 7200, 2);
    const g = k.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    for (let j = 0; j < 3; j++) { g.gain.setValueAtTime(0.13 * vel, t + j * 0.028); g.gain.exponentialRampToValueAtTime(0.01, t + j * 0.028 + 0.024); }
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    const p = k.pan(0.4);
    n.connect(bp).connect(g).connect(p).connect(k.buses.drum);
    k.reap(n, bp, g, p);
  }

  private tomtom(t: number, vel: number, pitch: number): void {
    const { k } = this;
    const o = k.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(pitch * 1.35, t); o.frequency.exponentialRampToValueAtTime(pitch * 0.8, t + 0.18);
    const g = k.ctx.createGain();
    k.pluck(g.gain, t, 0.45 * vel, 0.002, 0.3);
    o.start(t); o.stop(t + 0.32);
    const p = k.pan(Math.max(-0.5, Math.min(0.5, (pitch - 130) / 120)));
    o.connect(g).connect(p).connect(k.buses.drum);
    g.connect(k.verbDrumSend);
    k.reap(o, g, p);
    const n = k.noiseSrc(t, 0.02);
    const bp = k.filter('bandpass', 700, 1);
    const ng = k.gain(0.1 * vel);
    n.connect(bp).connect(ng).connect(k.buses.drum);
    k.reap(n, bp, ng);
  }

  /** Gongo suave de abertura de secao. */
  private gong(t: number, vel: number): void {
    const { k } = this;
    const g = k.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.1 * vel, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
    const parts = [1, 2.32, 3.9].map((m, j) => {
      const o = k.osc('sine', 190 * m, t, t + 1.85);
      const pg = k.gain(j === 0 ? 1 : 0.4 / j);
      o.connect(pg).connect(g);
      k.reap(o, pg);
      return o;
    });
    g.connect(k.buses.drum);
    g.connect(k.verbDrumSend);
    k.reap(parts[0] as OscillatorNode, g);
    const n = k.noiseSrc(t, 1.2);
    const hp = k.filter('highpass', 4000);
    const ng = k.ctx.createGain();
    ng.gain.setValueAtTime(0.0001, t); ng.gain.linearRampToValueAtTime(0.05 * vel, t + 0.05); ng.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    n.connect(hp).connect(ng).connect(k.buses.drum);
    k.reap(n, hp, ng);
  }

  /** Grilo: tres "cri-cri" de seno agudo com pulsos rapidos. */
  private cricket(t: number, vel: number): void {
    const { k } = this;
    const o = k.osc('sine', 4300, t, t + 0.3);
    const g = k.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    for (let c = 0; c < 3; c++) {
      const s = t + c * 0.095;
      for (let j = 0; j < 3; j++) {
        g.gain.setValueAtTime(0.05 * vel, s + j * 0.014);
        g.gain.linearRampToValueAtTime(0.0001, s + j * 0.014 + 0.011);
      }
    }
    const p = k.flipPan(0.6);
    o.connect(g).connect(p).connect(k.buses.arp);
    k.reap(o, g, p);
  }
}
