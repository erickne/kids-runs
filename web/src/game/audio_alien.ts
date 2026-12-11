/** Timbres do Planeta Alien: theremin, sub synth, pad etereo, arpejo de pulso/serra, cristais, blips, 808. */
import { midiToHz, type DrumHit, type VoiceNote } from './music_core';
import { pulseWave, type SynthKit, type WorldVoices } from './audio_kit';

export class AlienVoices implements WorldVoices {
  private readonly pulse12: PeriodicWave;
  constructor(private readonly k: SynthKit) {
    this.pulse12 = pulseWave(k.ctx, 0.125);
  }

  note(t: number, stepDur: number, n: VoiceNote): void {
    const dur = n.dur * stepDur;
    switch (n.voice) {
      case 'lead': this.theremin(t, n.midi, dur * 0.96, n.vel); break;
      case 'lead2': this.glass(t, n.midi, Math.min(dur, 0.25), n.vel); break;
      case 'bass': this.sub(t, n.midi, dur * 0.92, n.vel); break;
      case 'pad': this.ether(t, n.midi, dur, n.vel); break;
      case 'arp': this.pulseArp(t, n.midi, n.vel); break;
      case 'bell': this.crystal(t, n.midi, n.vel); break;
      case 'fx': this.blip(t, n.midi, n.vel); break;
    }
  }

  drum(t: number, d: DrumHit): void {
    switch (d.kind) {
      case 'kick': this.kick808(t, d.vel); break;
      case 'snare': this.snap(t, d.vel); break;
      case 'clap': this.clap(t, d.vel); break;
      case 'hat': this.hat(t, d.vel, 0.035); break;
      case 'ohat': this.hat(t, d.vel, 0.17); break;
      case 'tamb': this.cowbell(t, d.vel); break;
      case 'tom': this.tom808(t, d.vel, d.pitch ?? 150); break;
      case 'crash': this.zap(t, d.vel); break;
      case 'cricket': break;
    }
  }

  stinger(at: number): void {
    [60, 67, 74, 78].forEach((m, i) => this.pulseArp(at + i * 0.085, m + 12, i === 3 ? 0.95 : 0.7));
    this.zap(at + 0.2, 0.5);
  }

  /** Theremin: seno com portamento de entrada e vibrato fundo e lento. */
  private theremin(t: number, midi: number, dur: number, vel: number): void {
    const { k } = this;
    const f = midiToHz(midi);
    const g = k.ctx.createGain();
    const end = k.adsr(g.gain, t, dur, 0.17 * vel, 0.045, 0.1, 0.78, 0.15);
    const lp = k.filter('lowpass', 4200, 0.6);
    const o = k.osc('sine', f, t, end + 0.02);
    o.frequency.setValueAtTime(f * 0.94, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.07);
    const h = k.osc('triangle', f, t, end + 0.02, 4);
    const hg = k.gain(0.28);
    o.connect(lp); h.connect(hg).connect(lp);
    k.vibrato(o, t, end + 0.02, 5.8, 22, 0.1);
    lp.connect(g).connect(k.buses.lead);
    k.reap(o, lp, g, hg);
  }

  private glass(t: number, midi: number, dur: number, vel: number): void {
    const { k } = this;
    const f = midiToHz(midi);
    const g = k.ctx.createGain();
    const end = k.adsr(g.gain, t, dur, 0.07 * vel, 0.006, 0.1, 0.3, 0.1);
    const o = k.osc('triangle', f, t, end + 0.02);
    const p = k.flipPan(0.4);
    o.connect(g).connect(p).connect(k.buses.arp);
    k.reap(o, g, p);
  }

  /** Sub synth: seno com "chute" de afinacao no ataque + serra filtrada para dar corpo. */
  private sub(t: number, midi: number, dur: number, vel: number): void {
    const { k } = this;
    const f = midiToHz(midi);
    const g = k.ctx.createGain();
    const end = k.adsr(g.gain, t, dur, 0.3 * vel, 0.004, 0.09, 0.85, 0.07);
    const o = k.osc('sine', f, t, end + 0.02);
    o.frequency.setValueAtTime(f * 1.6, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.03);
    const saw = k.osc('sawtooth', f, t, end + 0.02);
    const lp = k.filter('lowpass', 420, 2);
    lp.frequency.setValueAtTime(900, t); lp.frequency.exponentialRampToValueAtTime(240, t + 0.12);
    const sg = k.gain(0.28);
    o.connect(g); saw.connect(sg).connect(lp).connect(g);
    g.connect(k.buses.bass);
    k.reap(o, g, lp, sg);
  }

  /** Pad etereo: triangulos desafinados + brilho de seno uma oitava acima, entrada lenta. */
  private ether(t: number, midi: number, dur: number, vel: number): void {
    const { k } = this;
    const f = midiToHz(midi);
    const lp = k.filter('lowpass', 2200, 0.4);
    const g = k.ctx.createGain();
    const end = k.adsr(g.gain, t, dur, 0.06 * vel, 0.35, 0.3, 0.85, 0.9);
    const a = k.osc('triangle', f, t, end + 0.02, -8);
    const b = k.osc('triangle', f, t, end + 0.02, 8);
    const c = k.osc('sine', f * 2, t, end + 0.02);
    const cg = k.gain(0.35);
    a.connect(lp); b.connect(lp); c.connect(cg).connect(lp);
    k.vibrato(c, t, end + 0.02, 0.35, 18, 0.2);
    lp.connect(g).connect(k.buses.pad);
    k.reap(a, lp, g, cg);
  }

  /** Arpejo retro: pulso 12,5% + serra, filtro que fecha rapido, pan alternado e eco do bus. */
  private pulseArp(t: number, midi: number, vel: number): void {
    const { k } = this;
    const f = midiToHz(midi);
    const lp = k.filter('lowpass', 4200, 3);
    lp.frequency.setValueAtTime(4200, t); lp.frequency.exponentialRampToValueAtTime(900, t + 0.13);
    const g = k.ctx.createGain();
    k.pluck(g.gain, t, 0.15 * vel, 0.003, 0.21);
    const a = k.osc(this.pulse12, f, t, t + 0.23, -6);
    const b = k.osc('sawtooth', f, t, t + 0.23, 6);
    const bg = k.gain(0.5);
    const p = k.flipPan(0.35);
    a.connect(lp); b.connect(bg).connect(lp);
    lp.connect(g).connect(p).connect(k.buses.arp);
    k.reap(a, lp, g, bg, p);
  }

  private crystal(t: number, midi: number, vel: number): void {
    const { k } = this;
    const f = midiToHz(midi);
    const g = k.ctx.createGain();
    k.pluck(g.gain, t, 0.09 * vel, 0.003, 0.9);
    const o = k.osc('sine', f, t, t + 0.92);
    const h = k.osc('sine', f * 3.01, t, t + 0.4);
    const h2 = k.osc('sine', f * 5.2, t, t + 0.2);
    const hg = k.gain(0.3), h2g = k.gain(0.12);
    const p = k.flipPan(0.5);
    o.connect(g); h.connect(hg).connect(g); h2.connect(h2g).connect(g);
    g.connect(p).connect(k.buses.arp);
    k.reap(o, g, hg, h2g, p);
  }

  /** "Bip/bup" de ficcao cientifica: seno com varredura de afinacao curta (sobe ou desce). */
  private blip(t: number, midi: number, vel: number): void {
    const { k } = this;
    const f = midiToHz(midi);
    const up = midi % 2 === 0;
    const o = k.osc('square', f, t, t + 0.12);
    o.frequency.setValueAtTime(up ? f * 0.66 : f * 1.5, t);
    o.frequency.exponentialRampToValueAtTime(up ? f * 1.5 : f * 0.66, t + 0.07);
    const lp = k.filter('lowpass', 3000, 1);
    const g = k.ctx.createGain();
    k.pluck(g.gain, t, 0.08 * vel, 0.004, 0.1);
    const p = k.flipPan(0.5);
    o.connect(lp).connect(g).connect(p).connect(k.buses.arp);
    k.reap(o, lp, g, p);
  }

  // ----- bateria eletronica -----
  private kick808(t: number, vel: number): void {
    const { k } = this;
    const g = k.ctx.createGain();
    g.gain.setValueAtTime(0.66 * vel, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    const o = k.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(44, t + 0.16);
    o.start(t); o.stop(t + 0.42);
    o.connect(g).connect(k.buses.drum);
    k.reap(o, g);
    const c = k.noiseSrc(t, 0.01);
    const hp = k.filter('highpass', 2800);
    const cg = k.gain(0.1 * vel);
    c.connect(hp).connect(cg).connect(k.buses.drum);
    k.reap(c, hp, cg);
  }

  private snap(t: number, vel: number): void {
    const { k } = this;
    const n = k.noiseSrc(t, 0.15);
    const bp = k.filter('bandpass', 2300, 0.9);
    const g = k.ctx.createGain();
    k.pluck(g.gain, t, 0.38 * vel, 0.001, 0.12);
    n.connect(bp).connect(g).connect(k.buses.drum);
    g.connect(k.verbDrumSend);
    k.reap(n, bp, g);
    const o = k.osc('triangle', 300, t, t + 0.09);
    o.frequency.exponentialRampToValueAtTime(170, t + 0.07);
    const og = k.ctx.createGain();
    k.pluck(og.gain, t, 0.25 * vel, 0.001, 0.08);
    o.connect(og).connect(k.buses.drum);
    k.reap(o, og);
  }

  private clap(t: number, vel: number): void {
    const { k } = this;
    const bp = k.filter('bandpass', 1300, 1.1);
    const g = k.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    for (let j = 0; j < 3; j++) { g.gain.setValueAtTime(0.3 * vel, t + j * 0.011); g.gain.exponentialRampToValueAtTime(0.02, t + j * 0.011 + 0.009); }
    g.gain.setValueAtTime(0.3 * vel, t + 0.033);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    const n = k.noiseSrc(t, 0.2);
    n.connect(bp).connect(g).connect(k.buses.drum);
    g.connect(k.verbDrumSend);
    k.reap(n, bp, g);
  }

  private hat(t: number, vel: number, dur: number): void {
    const { k } = this;
    const n = k.noiseSrc(t, dur + 0.02);
    const hp = k.filter('highpass', 8000);
    const g = k.ctx.createGain();
    g.gain.setValueAtTime(0.18 * vel, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(hp).connect(g).connect(k.buses.drum);
    k.reap(n, hp, g);
  }

  private cowbell(t: number, vel: number): void {
    const { k } = this;
    const bp = k.filter('bandpass', 760, 1.5);
    const g = k.ctx.createGain();
    k.pluck(g.gain, t, 0.1 * vel, 0.002, 0.13);
    const a = k.osc('square', 540, t, t + 0.15);
    const b = k.osc('square', 810, t, t + 0.15);
    const p = k.pan(0.4);
    a.connect(bp); b.connect(bp);
    bp.connect(g).connect(p).connect(k.buses.drum);
    k.reap(a, bp, g, p);
  }

  private tom808(t: number, vel: number, pitch: number): void {
    const { k } = this;
    const o = k.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(pitch * 1.9, t); o.frequency.exponentialRampToValueAtTime(pitch * 0.6, t + 0.14);
    const g = k.ctx.createGain();
    k.pluck(g.gain, t, 0.45 * vel, 0.002, 0.3);
    o.start(t); o.stop(t + 0.32);
    o.connect(g).connect(k.buses.drum);
    k.reap(o, g);
  }

  /** "Laser": serra que despenca + ruido de prato. */
  private zap(t: number, vel: number): void {
    const { k } = this;
    const o = k.osc('sawtooth', 2400, t, t + 0.65);
    o.frequency.exponentialRampToValueAtTime(180, t + 0.6);
    const lp = k.filter('lowpass', 3200, 2);
    const g = k.ctx.createGain();
    k.pluck(g.gain, t, 0.07 * vel, 0.005, 0.6);
    o.connect(lp).connect(g).connect(k.buses.drum);
    g.connect(k.verbDrumSend);
    k.reap(o, lp, g);
    const n = k.noiseSrc(t, 1.1);
    const hp = k.filter('highpass', 5000);
    const ng = k.ctx.createGain();
    ng.gain.setValueAtTime(0.0001, t); ng.gain.linearRampToValueAtTime(0.1 * vel, t + 0.008); ng.gain.exponentialRampToValueAtTime(0.0001, t + 1.0);
    n.connect(hp).connect(ng).connect(k.buses.drum);
    ng.connect(k.verbDrumSend);
    k.reap(n, hp, ng);
  }
}
