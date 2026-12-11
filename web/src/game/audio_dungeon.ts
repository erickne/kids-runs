/** Timbres da Masmorra: metais, orgao, cravo, cordas graves, timpanos, caixa marcial, gotas e eco de caverna. */
import { midiToHz, type DrumHit, type VoiceNote } from './music_core';
import { pulseWave, type SynthKit, type WorldVoices } from './audio_kit';

export class DungeonVoices implements WorldVoices {
  private readonly pulse25: PeriodicWave;
  constructor(private readonly k: SynthKit) { this.pulse25 = pulseWave(k.ctx, 0.25); }

  note(t: number, stepDur: number, n: VoiceNote): void {
    const dur = n.dur * stepDur;
    switch (n.voice) {
      case 'lead': this.brass(t, n.midi, dur * 0.94, n.vel); break;
      case 'lead2': this.flute(t, n.midi, Math.min(dur, 0.35), n.vel); break;
      case 'bass': this.cello(t, n.midi, dur * 0.9, n.vel); break;
      case 'pad': this.organ(t, n.midi, dur, n.vel); break;
      case 'arp': this.harpsichord(t, n.midi, n.vel); break;
      case 'bell': this.castleBell(t, n.midi, n.vel); break;
      case 'fx': this.drip(t, n.midi, n.vel); break;
    }
  }

  drum(t: number, d: DrumHit): void {
    switch (d.kind) {
      case 'kick': this.timpani(t, d.vel, 92); break;
      case 'snare': this.sideDrum(t, d.vel); break;
      case 'clap': this.clank(t, d.vel); break;
      case 'hat': this.tick(t, d.vel, 0.04); break;
      case 'ohat': this.tick(t, d.vel, 0.16); break;
      case 'tamb': this.jingle(t, d.vel); break;
      case 'tom': this.timpani(t, d.vel, d.pitch ?? 110); break;
      case 'crash': this.gong(t, d.vel); break;
      case 'cricket': break;
    }
  }

  stinger(at: number): void {
    [57, 60, 64, 69].forEach((m, i) => this.harpsichord(at + i * 0.09, m + 12, i === 3 ? 0.95 : 0.7));
    this.timpani(at + 0.27, 0.8, 90);
    this.castleBell(at + 0.27, 93, 0.6);
  }

  /** Metal heroico: serras desafinadas com filtro que abre no ataque ("blat" de trompete) e vibrato tardio. */
  private brass(t: number, midi: number, dur: number, vel: number): void {
    const { k } = this;
    const f = midiToHz(midi);
    const lp = k.filter('lowpass', 2600, 1);
    lp.frequency.setValueAtTime(500, t); lp.frequency.exponentialRampToValueAtTime(2600, t + 0.07);
    lp.frequency.setTargetAtTime(1500, t + 0.12, 0.2);
    const g = k.ctx.createGain();
    const end = k.adsr(g.gain, t, dur, 0.14 * vel, 0.03, 0.1, 0.75, 0.1);
    const a = k.osc('sawtooth', f, t, end + 0.02, -5);
    const b = k.osc('sawtooth', f, t, end + 0.02, 5);
    const sq = k.osc('square', f, t, end + 0.02);
    const sqg = k.gain(0.35);
    a.connect(lp); b.connect(lp); sq.connect(sqg).connect(lp);
    k.vibrato(a, t, end + 0.02, 5.2, 7, 0.25);
    lp.connect(g).connect(k.buses.lead);
    k.reap(a, lp, g, sqg);
  }

  private flute(t: number, midi: number, dur: number, vel: number): void {
    const { k } = this;
    const g = k.ctx.createGain();
    const end = k.adsr(g.gain, t, dur, 0.07 * vel, 0.03, 0.1, 0.5, 0.1);
    const o = k.osc('sine', midiToHz(midi), t, end + 0.02);
    const p = k.flipPan(0.35);
    o.connect(g).connect(p).connect(k.buses.arp);
    k.reap(o, g, p);
  }

  /** Cordas graves (violoncelo): serra filtrada, arco com ataque suave e vibrato, mais um seno sub. */
  private cello(t: number, midi: number, dur: number, vel: number): void {
    const { k } = this;
    const f = midiToHz(midi);
    const lp = k.filter('lowpass', 700, 1.2);
    lp.frequency.setValueAtTime(400, t); lp.frequency.linearRampToValueAtTime(800, t + 0.1);
    const g = k.ctx.createGain();
    const end = k.adsr(g.gain, t, dur, 0.26 * vel, 0.03, 0.12, 0.75, 0.09);
    const saw = k.osc('sawtooth', f, t, end + 0.02);
    const sub = k.osc('sine', f, t, end + 0.02);
    const sg = k.gain(0.55);
    saw.connect(lp).connect(g); sub.connect(sg).connect(g);
    k.vibrato(saw, t, end + 0.02, 5, 8, 0.2);
    g.connect(k.buses.bass);
    k.reap(saw, lp, g, sg);
  }

  /** Orgao: barras de harmonicos (1,2,3,4) com chorus e solta longa na catedral. */
  private organ(t: number, midi: number, dur: number, vel: number): void {
    const { k } = this;
    const f = midiToHz(midi);
    const g = k.ctx.createGain();
    const end = k.adsr(g.gain, t, dur, 0.05 * vel, 0.08, 0.2, 0.85, 0.35);
    const lp = k.filter('lowpass', 3000, 0.3);
    const mk = (mult: number, amp: number, cents: number): OscillatorNode => {
      const o = k.osc('sine', f * mult, t, end + 0.02, cents);
      const og = k.gain(amp);
      o.connect(og).connect(lp);
      k.reap(o, og);
      return o;
    };
    const first = mk(1, 1, 0);
    mk(1, 0.5, 7); mk(2, 0.5, 0); mk(3, 0.25, 0); mk(4, 0.14, 0);
    lp.connect(g).connect(k.buses.pad);
    k.reap(first, lp, g);
  }

  /** Cravo: pulso 25% + serra, pluck bem curto e brilhante. */
  private harpsichord(t: number, midi: number, vel: number): void {
    const { k } = this;
    const f = midiToHz(midi);
    const lp = k.filter('lowpass', 5200, 0.8);
    lp.frequency.setValueAtTime(5200, t); lp.frequency.exponentialRampToValueAtTime(1600, t + 0.1);
    const g = k.ctx.createGain();
    k.pluck(g.gain, t, 0.17 * vel, 0.002, 0.24);
    const a = k.osc(this.pulse25, f, t, t + 0.26);
    const b = k.osc('triangle', f * 2, t, t + 0.16);
    const bg = k.gain(0.35);
    const p = k.flipPan(0.3);
    a.connect(lp); b.connect(bg).connect(lp);
    lp.connect(g).connect(p).connect(k.buses.arp);
    k.reap(a, lp, g, bg, p);
  }

  /** Sino de castelo: parciais inarmonicos graves-medios, cauda longa. */
  private castleBell(t: number, midi: number, vel: number): void {
    const { k } = this;
    const f = midiToHz(midi);
    const g = k.ctx.createGain();
    k.pluck(g.gain, t, 0.09 * vel, 0.004, 1.3);
    const o = k.osc('sine', f, t, t + 1.32);
    const h = k.osc('sine', f * 2.4, t, t + 0.6);
    const h2 = k.osc('sine', f * 4.1, t, t + 0.3);
    const hg = k.gain(0.3), h2g = k.gain(0.12);
    const p = k.flipPan(0.5);
    o.connect(g); h.connect(hg).connect(g); h2.connect(h2g).connect(g);
    g.connect(p).connect(k.buses.arp);
    k.reap(o, g, hg, h2g, p);
  }

  /** Gota d'agua: seno curto que cai de afinacao; o eco do bus faz a caverna. */
  private drip(t: number, midi: number, vel: number): void {
    const { k } = this;
    const f = midiToHz(midi);
    const o = k.osc('sine', f, t, t + 0.2);
    o.frequency.setValueAtTime(f * 1.35, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.04);
    const g = k.ctx.createGain();
    k.pluck(g.gain, t, 0.1 * vel, 0.002, 0.18);
    const p = k.flipPan(0.6);
    o.connect(g).connect(p).connect(k.buses.arp);
    k.reap(o, g, p);
  }

  // ----- percussao marcial -----
  private timpani(t: number, vel: number, pitch: number): void {
    const { k } = this;
    const o = k.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(pitch * 1.25, t); o.frequency.exponentialRampToValueAtTime(pitch * 0.92, t + 0.25);
    const g = k.ctx.createGain();
    k.pluck(g.gain, t, 0.55 * vel, 0.003, 0.5);
    o.start(t); o.stop(t + 0.52);
    const p = k.pan(Math.max(-0.4, Math.min(0.4, (pitch - 110) / 120)));
    o.connect(g).connect(p).connect(k.buses.drum);
    g.connect(k.verbDrumSend);
    k.reap(o, g, p);
    const n = k.noiseSrc(t, 0.03);
    const bp = k.filter('bandpass', 600, 0.8);
    const ng = k.gain(0.12 * vel);
    n.connect(bp).connect(ng).connect(k.buses.drum);
    k.reap(n, bp, ng);
  }

  /** Caixa marcial: ruido com "esteira" + corpo de triangulo. */
  private sideDrum(t: number, vel: number): void {
    const { k } = this;
    const n = k.noiseSrc(t, 0.16);
    const hp = k.filter('highpass', 1500);
    const g = k.ctx.createGain();
    k.pluck(g.gain, t, 0.36 * vel, 0.001, 0.13);
    n.connect(hp).connect(g).connect(k.buses.drum);
    g.connect(k.verbDrumSend);
    k.reap(n, hp, g);
    const o = k.osc('triangle', 210, t, t + 0.1);
    o.frequency.exponentialRampToValueAtTime(150, t + 0.08);
    const og = k.ctx.createGain();
    k.pluck(og.gain, t, 0.26 * vel, 0.001, 0.09);
    o.connect(og).connect(k.buses.drum);
    k.reap(o, og);
  }

  /** "Clank" de escudo/armadura: metal curto. */
  private clank(t: number, vel: number): void {
    const { k } = this;
    const g = k.ctx.createGain();
    k.pluck(g.gain, t, 0.12 * vel, 0.001, 0.16);
    const a = k.osc('square', 820, t, t + 0.18);
    const b = k.osc('square', 1240, t, t + 0.18);
    const bp = k.filter('bandpass', 1800, 1.5);
    a.connect(bp); b.connect(bp);
    bp.connect(g).connect(k.buses.drum);
    k.reap(a, bp, g);
  }

  private tick(t: number, vel: number, dur: number): void {
    const { k } = this;
    const n = k.noiseSrc(t, dur + 0.02);
    const hp = k.filter('highpass', 6800);
    const g = k.ctx.createGain();
    g.gain.setValueAtTime(0.16 * vel, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(hp).connect(g).connect(k.buses.drum);
    k.reap(n, hp, g);
  }

  private jingle(t: number, vel: number): void {
    const { k } = this;
    const n = k.noiseSrc(t, 0.12);
    const bp = k.filter('bandpass', 6200, 2.5);
    const g = k.ctx.createGain();
    k.pluck(g.gain, t, 0.15 * vel, 0.004, 0.1);
    const p = k.pan(0.4);
    n.connect(bp).connect(g).connect(p).connect(k.buses.drum);
    k.reap(n, bp, g, p);
  }

  private gong(t: number, vel: number): void {
    const { k } = this;
    const g = k.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.13 * vel, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
    const first = [1, 2.3, 3.7].map((m, j) => {
      const o = k.osc('sine', 150 * m, t, t + 2.25);
      const pg = k.gain(j === 0 ? 1 : 0.45 / j);
      o.connect(pg).connect(g);
      k.reap(o, pg);
      return o;
    })[0] as OscillatorNode;
    g.connect(k.buses.drum);
    g.connect(k.verbDrumSend);
    k.reap(first, g);
    const n = k.noiseSrc(t, 1.4);
    const hp = k.filter('highpass', 3800);
    const ng = k.ctx.createGain();
    ng.gain.setValueAtTime(0.0001, t); ng.gain.linearRampToValueAtTime(0.08 * vel, t + 0.01); ng.gain.exponentialRampToValueAtTime(0.0001, t + 1.3);
    n.connect(hp).connect(ng).connect(k.buses.drum);
    k.reap(n, hp, ng);
  }
}
