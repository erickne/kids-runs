import * as THREE from 'three';
import type { WorldKit } from './worlds/helpers';

/** Material proprio do chefe (pisca em branco ao levar um golpe). */
export interface BossMat { readonly m: THREE.MeshStandardMaterial; readonly baseE: THREE.Color; readonly baseI: number }

/** Parte que balanca/gira sozinha (orelhas, antenas, asas, cauda, anel do OVNI...). */
export interface Wig { readonly o: THREE.Object3D; readonly axis: 'x' | 'y' | 'z'; readonly amp: number; readonly freq: number; readonly ph: number; readonly spin: boolean; readonly base: number }

/** Esqueleto animavel de um chefe. Frente do modelo = +z local; pes em y = 0. */
export interface Rig {
  readonly root: THREE.Group;
  readonly body: THREE.Group;
  readonly head: THREE.Group;
  readonly armL: THREE.Group;
  readonly armR: THREE.Group;
  readonly wigs: Wig[];
  readonly mats: BossMat[];
  readonly own: THREE.Material[];
  /** altura do modelo (m) e distancia do chao em que ele flutua (OVNI) */
  height: number;
  hover: number;
  /** cor das faiscas de ameaca leve e altura da cabeca */
  spark: string;
  headY: number;
  /** postura de repouso dos bracos (rad) */
  armRest: number;
  /** amplitude (rad) do braco levantado na luta */
  armRange: number;
}

type V3 = readonly [number, number, number];
const ONE: V3 = [1, 1, 1];

/** Construtor de pecas: geometrias unitarias compartilhadas (cache do WorldKit) + materiais proprios do chefe. */
export class Parts {
  readonly rig: Rig;
  private readonly cache = new Map<string, THREE.MeshStandardMaterial>();
  private readonly sph: THREE.BufferGeometry;
  private readonly box: THREE.BufferGeometry;
  private readonly cone: THREE.BufferGeometry;
  private readonly cyl: THREE.BufferGeometry;

  constructor(private readonly kit: WorldKit) {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    this.rig = { root, body, head: new THREE.Group(), armL: new THREE.Group(), armR: new THREE.Group(), wigs: [], mats: [], own: [], height: 6, hover: 0, spark: '#ffe14d', headY: 5, armRest: 0.25, armRange: 1.9 };
    this.sph = kit.geo('boss_sph', () => new THREE.SphereGeometry(1, 14, 10));
    this.box = kit.geo('boss_box', () => new THREE.BoxGeometry(1, 1, 1));
    this.cone = kit.geo('boss_cone', () => new THREE.ConeGeometry(1, 1, 8));
    this.cyl = kit.geo('boss_cyl', () => new THREE.CylinderGeometry(1, 1, 1, 10));
  }

  /** Material (deduplicado por chefe). `ei` > 0 com `emissive` faz brilhar. */
  mat(color: string, emissive?: string, ei = 1, opts: { opacity?: number; rough?: number; metal?: number } = {}): THREE.MeshStandardMaterial {
    const key = `${color}|${emissive ?? ''}|${ei}|${opts.opacity ?? 1}|${opts.rough ?? 0.65}|${opts.metal ?? 0}`;
    let m = this.cache.get(key);
    if (m) return m;
    m = new THREE.MeshStandardMaterial({ color, roughness: opts.rough ?? 0.65, metalness: opts.metal ?? 0, flatShading: true });
    if (emissive) { m.emissive.set(emissive); m.emissiveIntensity = ei; }
    if (opts.opacity !== undefined && opts.opacity < 1) { m.transparent = true; m.opacity = opts.opacity; m.depthWrite = false; }
    this.cache.set(key, m);
    this.rig.own.push(m);
    this.rig.mats.push({ m, baseE: m.emissive.clone(), baseI: m.emissiveIntensity });
    return m;
  }

  g(parent: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Group {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  }

  private put(geo: THREE.BufferGeometry, parent: THREE.Object3D, mat: THREE.Material, p: V3, s: V3): THREE.Mesh {
    const me = new THREE.Mesh(geo, mat);
    me.position.set(p[0], p[1], p[2]);
    me.scale.set(s[0], s[1], s[2]);
    parent.add(me);
    return me;
  }

  /** esfera de raio 1 escalada em (sx, sy, sz) */
  s(parent: THREE.Object3D, color: string | THREE.Material, p: V3, s: V3 | number = ONE): THREE.Mesh {
    return this.put(this.sph, parent, this.m(color), p, typeof s === 'number' ? [s, s, s] : s);
  }
  /** caixa de lado 1 escalada (largura, altura, profundidade) */
  b(parent: THREE.Object3D, color: string | THREE.Material, p: V3, s: V3): THREE.Mesh { return this.put(this.box, parent, this.m(color), p, s); }
  /** cone de raio 1 e altura 1 (ponta em +y) */
  c(parent: THREE.Object3D, color: string | THREE.Material, p: V3, s: V3): THREE.Mesh { return this.put(this.cone, parent, this.m(color), p, s); }
  /** cilindro de raio 1 e altura 1 */
  y(parent: THREE.Object3D, color: string | THREE.Material, p: V3, s: V3): THREE.Mesh { return this.put(this.cyl, parent, this.m(color), p, s); }

  private m(c: string | THREE.Material): THREE.Material { return typeof c === 'string' ? this.mat(c) : c; }

  /** Olhos de brinquedo (branco + pupila) olhando para +z. */
  eyes(parent: THREE.Object3D, y: number, z: number, spread: number, r: number, iris = '#2b2140', white = '#ffffff'): void {
    for (const sx of [-1, 1]) {
      this.s(parent, white, [sx * spread, y, z], r);
      this.s(parent, iris, [sx * spread * 1.02, y - r * 0.05, z + r * 0.62], r * 0.55);
      this.s(parent, '#ffffff', [sx * spread * 1.02 + r * 0.18, y + r * 0.2, z + r * 0.95], r * 0.16);
    }
  }

  /** Sorriso: meio toro (u) de espessura `w * 0.14`. */
  smile(parent: THREE.Object3D, y: number, z: number, w: number, color = '#3a2438'): void {
    const geo = this.kit.geo('boss_smile', () => new THREE.TorusGeometry(1, 0.16, 6, 14, Math.PI));
    const me = this.put(geo, parent, this.mat(color), [0, y + w * 0.25, z], [w, w * 0.7, w * 0.7]);
    me.rotation.z = Math.PI;
  }

  wig(o: THREE.Object3D, axis: 'x' | 'y' | 'z', amp: number, freq: number, ph = 0, spin = false): void {
    this.rig.wigs.push({ o, axis, amp, freq, ph, spin, base: o.rotation[axis] });
  }

  /** Bracos pendurados a partir dos ombros (pivos). `draw` desenha a mao/braco pendurado em y negativo. */
  arms(parent: THREE.Object3D, x: number, y: number, draw: (arm: THREE.Group, side: -1 | 1) => void): void {
    const { armL, armR } = this.rig;
    armL.position.set(-x, y, 0); armR.position.set(x, y, 0);
    parent.add(armL, armR);
    draw(armL, -1); draw(armR, 1);
  }
}

/** Libera os materiais proprios (as geometrias sao do cache do WorldKit e morrem com ele). */
export function disposeRig(rig: Rig): void {
  rig.root.removeFromParent();
  for (const m of rig.own) m.dispose();
  rig.own.length = 0; rig.mats.length = 0; rig.wigs.length = 0;
}
