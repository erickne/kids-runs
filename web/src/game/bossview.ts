import * as THREE from 'three';
import type { BossKind, BossSpec } from '../core/boss';
import { BOSS_STOP_GAP_M } from '../core/boss';
import type { GameSim } from '../core/sim';
import type { Particles, Pulses } from './effects';
import { Parts, disposeRig, type Rig } from './bossview_parts';
import { alienMid, deerMid, golemFinal, golemMid, owlFinal, ufoFinal, type CharBuilder } from './bossview_chars';
import { dragonFinal, skeletonMid } from './bossview_chars2';
import type { WorldId } from './worlds/ids';
import type { WorldKit } from './worlds/helpers';

/** Efeitos compartilhados da cena usados pelo chefe. */
export interface BossFx { readonly particles: Particles; readonly glow: Particles; readonly pulses: Pulses }

const BUILDERS: Readonly<Record<WorldId, Readonly<Record<BossKind, CharBuilder>>>> = {
  day: { mid: golemMid, final: golemFinal },
  forest: { mid: deerMid, final: owlFinal },
  alien: { mid: alienMid, final: ufoFinal },
  dungeon: { mid: skeletonMid, final: dragonFinal },
};

/** Constroi o chefe do mundo/variante (sem GPU: so geometria e materiais). */
export function buildBossRig(kit: WorldKit, world: WorldId, kind: BossKind): Rig {
  const p = new Parts(kit);
  BUILDERS[world][kind](p);
  const rig = p.rig;
  // sombra redonda no chao
  const blobMat = new THREE.MeshBasicMaterial({ color: '#1a0f2e', transparent: true, opacity: 0.32, depthWrite: false });
  const blob = new THREE.Mesh(kit.geo('boss_blob', () => new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2)), blobMat);
  blob.position.y = 0.05;
  blob.scale.set(2.8, 1, 2.8);
  blob.renderOrder = 1;
  rig.root.add(blob);
  rig.own.push(blobMat);
  return rig;
}

const VIEW_AHEAD = 175;
const POF_SEC = 0.45;
const FACE = Math.PI;                 // o modelo olha para +z; a turma esta em -z
const WHITE = new THREE.Color('#ffffff');
const smooth01 = (x: number): number => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

/** Um chefe na pista: modelo 3D, animacao e efeitos. Tudo preallocado; update() nao aloca. */
export class BossView {
  readonly id: number;
  readonly rig: Rig;
  private readonly baseScale: number;
  private readonly tmp = new THREE.Vector3();
  private appear = 0;
  private agit = 0;
  private hitT = 0;
  private lastFlash = 0;
  private hp = 1;
  private seen = false;
  private goneT = -1;
  private tired = false;
  private sparkT = 0;
  private spin = 0;

  constructor(kit: WorldKit, readonly world: WorldId, readonly spec: BossSpec) {
    this.id = spec.id;
    this.rig = buildBossRig(kit, world, spec.kind);
    this.baseScale = this.rig.root.scale.x;
    this.rig.root.position.set(0, 0, spec.z);
    this.rig.root.rotation.y = FACE;
    this.rig.root.visible = false;
  }

  get object(): THREE.Object3D { return this.rig.root; }
  get visible(): boolean { return this.rig.root.visible; }

  /** Centro aproximado do corpo (coordenadas do mundo), em `out`. */
  private center(out: THREE.Vector3, frac: number): THREE.Vector3 {
    const r = this.rig.root;
    return out.set(r.position.x, r.position.y + this.rig.height * frac * (r.scale.y / this.baseScale), this.spec.z);
  }

  onFight(fx: BossFx): void {
    this.center(this.tmp, 0.6);
    fx.pulses.ring(this.tmp, this.rig.spark, 7, 0.6);
    fx.glow.emit(this.tmp, this.rig.spark, { count: 14, speed: 4, up: 2, size: 0.6, life: 0.9, shape: 'star', sphere: true, jitter: 1 });
  }

  /** Golpe simbolico: pisca branco, chacoalha e solta estrelas. */
  onHit(fx: BossFx): void {
    this.hitT = 1;
    this.center(this.tmp, 0.55);
    fx.glow.emit(this.tmp, '#ffffff', { count: 8, speed: 5, up: 2, size: 0.55, life: 0.6, shape: 'star', sphere: true, jitter: 1.4 });
    fx.glow.emit(this.tmp, this.rig.spark, { count: 10, speed: 4, up: 3, size: 0.5, life: 0.8, shape: 'star', sphere: true, jitter: 1.4 });
    fx.pulses.ring(this.tmp, '#ffffff', 5, 0.4);
  }

  onDefeated(fx: BossFx, tired: boolean): void {
    this.tired = tired;
    this.center(this.tmp, 0.5);
    if (tired) {
      fx.glow.emit(this.tmp, '#b8b0d6', { count: 12, speed: 1.6, up: 2, size: 0.7, life: 1.4, shape: 'glow', jitter: 2 });
      return;
    }
    fx.particles.confetti(this.tmp.set(0, 0, this.spec.z - 2), 160);
    this.center(this.tmp, 0.55);
    fx.glow.emit(this.tmp, '#ffe14d', { count: 30, speed: 7, up: 4, size: 0.7, life: 1.3, shape: 'star', sphere: true, jitter: 1.5 });
    fx.pulses.ring(this.tmp, '#ffe14d', 9, 0.8);
    fx.pulses.flash(this.tmp, '#fff2a8', 8, 0.4);
  }

  private pof(fx: BossFx): void {
    this.center(this.tmp, 0.5);
    const cols = ['#ffd84d', '#ff6f9a', '#6df0ff', '#9be564'];
    for (let i = 0; i < cols.length; i++) fx.glow.emit(this.tmp, cols[i] as string, { count: 12, speed: 6, up: 2, size: 0.9, life: 0.9, shape: 'glow', sphere: true, jitter: 2 });
    fx.pulses.flash(this.tmp, '#ffffff', 10, 0.35);
    fx.pulses.ring(this.tmp, '#ffffff', 11, 0.5);
  }

  update(sim: GameSim, time: number, dt: number, fx: BossFx): void {
    const { rig, spec } = this;
    const enc = sim.boss && sim.boss.spec.id === spec.id ? sim.boss : null;
    const near = sim.dist > spec.z - VIEW_AHEAD;

    if (enc) { this.seen = true; this.goneT = -1; }
    else if (this.seen && this.goneT < 0) { this.goneT = 0; this.pof(fx); }
    if (!enc && this.seen && sim.dist < spec.z - BOSS_STOP_GAP_M - 45) { this.seen = false; this.goneT = -1; this.tired = false; this.hitT = 0; }

    const root = rig.root;
    this.appear += ((near ? 1 : 0) - this.appear) * Math.min(1, dt * 2.5);
    let vanish = 1;
    if (this.goneT >= 0) {
      this.goneT += dt;
      const u = this.goneT / POF_SEC;
      vanish = u >= 1 ? 0 : u < 0.25 ? 1 + u * 1.2 : ((1 - u) / 0.75) * 1.3;
    }
    const show = this.appear > 0.01 && vanish > 0.001;
    root.visible = show;
    if (!show) return;

    // agitacao, vida e golpe
    const phase = enc?.phase ?? 'approach';
    const agitT = phase === 'fight' ? 1 : phase === 'defeated' ? 0.5 : 0;
    this.agit += (agitT - this.agit) * Math.min(1, dt * 3);
    this.hp += ((enc ? enc.hp : 0) - this.hp) * Math.min(1, dt * 4);
    const hit = this.hitT;
    this.hitT = Math.max(0, this.hitT - dt * 2.8);
    const a = this.agit;
    const defeatT = enc && phase === 'defeated' ? enc.defeatT : 0;

    // escala: encolhe com a vida; amassa ao levar golpe
    const base = this.baseScale * smooth01(this.appear) * vanish * (0.78 + 0.22 * this.hp);
    const droop = this.tired && phase === 'defeated' ? 0.12 * smooth01(defeatT) : 0;
    root.scale.set(base * (1 + 0.08 * hit + droop * 0.5), base * (1 - 0.12 * hit - droop), base * (1 + 0.08 * hit + droop * 0.5));

    // posicao / giro
    let x = Math.sin(time * 70) * 0.2 * hit;
    let y = rig.hover + Math.sin(time * (1.4 + a)) * (rig.hover > 0 ? 0.35 + 0.25 * a : 0);
    let ry = FACE + Math.sin(time * 1.3) * 0.18 * a;
    if (phase === 'defeated') {
      if (this.tired) x += smooth01((defeatT - 0.6) / 1.8) * 7;
      else {
        this.spin += dt * (2 + defeatT * 7);
        ry = FACE + this.spin;
        y += Math.abs(Math.sin(defeatT * 6)) * 0.9 * Math.max(0, 1 - defeatT / 2.6);
      }
    } else this.spin = 0;
    root.position.set(x, y, spec.z);
    root.rotation.y = ry;

    // corpo: respira em repouso, pula e se agita na luta
    const f = 1.6 + 2.6 * a;
    const { body, head, armL, armR } = rig;
    const slump = this.tired && phase === 'defeated' ? smooth01(defeatT / 0.8) : 0;
    body.position.y = (Math.sin(time * f) * 0.5 + 0.5) * (0.06 + 0.4 * a) * (1 - slump);
    body.scale.y = 1 + 0.03 * Math.sin(time * 1.9);
    body.rotation.z = Math.sin(time * 1.7) * 0.07 * a;
    body.rotation.x = 0.06 * a * Math.sin(time * 3.1) + slump * 0.3;
    head.rotation.z = Math.sin(time * 2.3 + 1) * (0.05 + 0.14 * a);
    head.rotation.y = Math.sin(time * 1.3) * 0.18 * a;
    head.rotation.x = slump * 0.55 + Math.sin(time * 2.1) * 0.04;
    const lift = (0.5 + 0.5 * Math.sin(time * 3.6)) * rig.armRange * a * (1 - slump);
    const lift2 = (0.5 + 0.5 * Math.sin(time * 3.6 + Math.PI)) * rig.armRange * a * (1 - slump);
    const idle = Math.sin(time * 1.4) * 0.06;
    armR.rotation.z = rig.armRest + lift + idle;
    armL.rotation.z = -(rig.armRest + lift2 - idle);
    armR.rotation.x = armL.rotation.x = Math.sin(time * 2.2) * 0.12 * a;
    for (const w of rig.wigs) {
      if (w.spin) w.o.rotation[w.axis] += dt * w.freq * (1 + a);
      else w.o.rotation[w.axis] = w.base + Math.sin(time * w.freq * (1 + a * 0.8) + w.ph) * w.amp * (0.5 + 0.8 * a);
    }

    // piscar branco
    if (hit > 0 || this.lastFlash > 0) {
      for (const bm of rig.mats) {
        bm.m.emissive.copy(bm.baseE).lerp(WHITE, hit * 0.6);
      }
      this.lastFlash = hit;
    }

    // faiscas de ameaca leve na luta; confete/estrelas na comemoracao; zzz no cansaco
    this.sparkT -= dt;
    if (this.sparkT <= 0) {
      if (phase === 'fight') {
        this.sparkT = 0.32;
        this.center(this.tmp, rig.headY / rig.height);
        fx.glow.emit(this.tmp, rig.spark, { count: 2, speed: 1.6, up: 2.4, size: 0.55, life: 0.8, shape: 'star', gravity: 1.5, jitter: 3 });
      } else if (phase === 'defeated' && defeatT < 1.9) {
        this.sparkT = this.tired ? 0.45 : 0.1;
        this.center(this.tmp, 0.9);
        if (this.tired) fx.glow.emit(this.tmp, '#cfc8ee', { count: 1, speed: 0.6, up: 1.8, size: 0.8, life: 1.4, shape: 'glow', gravity: -0.4, jitter: 1.5 });
        else {
          fx.glow.emit(this.tmp, '#ffe14d', { count: 2, speed: 4, up: 3, size: 0.5, life: 1.0, shape: 'star', gravity: 5, sphere: true, jitter: 2 });
          fx.particles.confetti(this.tmp.set(0, 0, spec.z - 2), 4);
        }
      }
    }
  }

  dispose(): void { disposeRig(this.rig); }
}
