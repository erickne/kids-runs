import * as THREE from 'three';
import { KP, type Person } from '../core/types';
import { armsRaised } from '../core/skeleton';
import type { PlayerState } from '../core/sim';
import { slotColor } from './palette';
import { CROUCH_DROP, bodyPose, crouchAmount, legIK } from './pose';

const SKIN = '#ffd9b8';
const UPPER = 0.3;
const LOWER = 0.28;

interface Limb { readonly root: THREE.Group; readonly lower: THREE.Group }

function limb(len1: number, len2: number, color: string, r: number, tip?: THREE.Object3D): Limb {
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.7 });
  const root = new THREE.Group();
  const up = new THREE.Mesh(new THREE.CapsuleGeometry(r, len1 - 2 * r, 4, 8), mat);
  up.position.y = -len1 / 2;
  root.add(up);
  const lower = new THREE.Group();
  lower.position.y = -len1;
  const lo = new THREE.Mesh(new THREE.CapsuleGeometry(r * 0.9, len2 - 2 * r, 4, 8), mat);
  lo.position.y = -len2 / 2;
  lower.add(lo);
  if (tip) { tip.position.y = -len2; lower.add(tip); }
  root.add(lower);
  return { root, lower };
}

/** Angulo (rad) para um segmento que aponta para baixo por padrao, dado o vetor em tela. */
export const segmentAngle = (dx: number, dyDown: number): number => Math.atan2(dx, dyDown);

function label(n: number, color: string): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.fillStyle = '#2b2140';
  g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2); g.fill();
  g.fillStyle = color;
  g.beginPath(); g.arc(64, 64, 48, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#2b2140';
  g.font = '800 64px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(String(n), 64, 68);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false }));
  s.scale.set(0.55, 0.55, 1);
  s.renderOrder = 10;
  return s;
}

const SHORTS = '#35305a';
const WOOD = '#c98f55';
/** Constante de tempo do suavizador do agachamento (1/s). */
const CROUCH_RATE = 16;
const LAND_SQUASH_SEC = 0.18;
const HIP_Y = 0.52;
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Centro do corpo: o boneco caido gira em torno dele. */
const PIVOT_Y = 0.55;
const TUMBLE_RATE = 9;   // rad/s: ~1,4 volta por segundo
const DIZZY_STARS = 3;

/** Boneco que copia o esqueleto da crianca (ou corre sozinho no teclado/sem camera). */
export class Puppet {
  readonly group = new THREE.Group();
  private readonly rig = new THREE.Group();
  /** eixo do giro quando o boneco cai e sai rolando */
  private readonly pivot = new THREE.Group();
  private readonly dizzy = new THREE.Group();
  /** tudo acima do quadril: desce no agachamento enquanto as pernas dobram */
  private readonly upper = new THREE.Group();
  private readonly armL: Limb;
  private readonly armR: Limb;
  private readonly legL: Limb;
  private readonly legR: Limb;
  private readonly bodyMat: THREE.MeshStandardMaterial;
  private readonly tag: THREE.Sprite;
  private crouch = 0;
  private lastTime = Number.NaN;
  private wasAir = false;
  private landT = 0;
  private lean = 0;
  private tumble = 0;
  private dance = 0;
  private danceSway = 0;
  private danceBob = 0;
  private danceTwist = 0;

  constructor(readonly slot: number) {
    const color = slotColor(slot);
    this.bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.55 });
    const skin = new THREE.MeshStandardMaterial({ color: SKIN, roughness: 0.8 });
    const shortsMat = new THREE.MeshStandardMaterial({ color: SHORTS, roughness: 0.8 });
    const wood = new THREE.MeshStandardMaterial({ color: WOOD, roughness: 0.9 });
    const cream = new THREE.MeshStandardMaterial({ color: '#fff3d6', roughness: 0.7 });

    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.26, 4, 10), this.bodyMat);
    body.position.y = 0.78;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 12), skin);
    head.position.y = 1.15;
    // capacete de brinquedo na cor do jogador: calota + aba + faixa + pompom
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.215, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), this.bodyMat);
    helmet.position.y = 1.17;
    const brim = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.025, 6, 20), cream);
    brim.rotation.x = Math.PI / 2;
    brim.position.y = 1.17 + 0.215 * Math.cos(Math.PI * 0.55);
    brim.scale.set(1, 1, 1);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.04, 0.44), cream);
    stripe.position.y = 1.17 + 0.215 - 0.005;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), cream);
    knob.position.y = 1.17 + 0.215 + 0.03;
    // mochila de madeira nas costas (a camera ve o boneco de costas: -z) com tira na cor do jogador
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.3, 0.12), wood);
    pack.position.set(0, 0.8, -0.2);
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.1, 0.13), this.bodyMat);
    flap.position.set(0, 0.9, -0.2);
    const shorts = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.16, 12), shortsMat);
    shorts.position.y = 0.55;

    const hand = () => new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), cream);
    const shoe = () => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), this.bodyMat);
      m.scale.set(1, 0.6, 1.5);
      m.position.z = 0.04;
      const g = new THREE.Group();
      g.add(m);
      return g;
    };
    this.armL = limb(UPPER, LOWER, SKIN, 0.05, hand());
    this.armR = limb(UPPER, LOWER, SKIN, 0.05, hand());
    this.legL = limb(UPPER, LOWER, SHORTS, 0.065, shoe());
    this.legR = limb(UPPER, LOWER, SHORTS, 0.065, shoe());
    this.armL.root.position.set(-0.22, 0.95, 0);
    this.armR.root.position.set(0.22, 0.95, 0);
    this.legL.root.position.set(-0.1, HIP_Y, 0);
    this.legR.root.position.set(0.1, HIP_Y, 0);

    this.upper.add(body, head, helmet, brim, stripe, knob, pack, flap, shorts, this.armL.root, this.armR.root);
    this.rig.add(this.upper, this.legL.root, this.legR.root);
    this.rig.position.y = -PIVOT_Y;
    this.pivot.position.y = PIVOT_Y;
    this.pivot.add(this.rig);
    this.group.add(this.pivot);
    // estrelinhas de tontura girando sobre a cabeca enquanto o boneco esta caido
    const starMat = new THREE.MeshBasicMaterial({ color: '#ffe14d' });
    for (let i = 0; i < DIZZY_STARS; i++) {
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.075), starMat);
      const a = (i / DIZZY_STARS) * Math.PI * 2;
      star.position.set(Math.cos(a) * 0.42, 0, Math.sin(a) * 0.42);
      this.dizzy.add(star);
    }
    this.dizzy.position.y = 1.5;
    this.dizzy.visible = false;
    this.group.add(this.dizzy);
    this.tag = label(slot + 1, color);
    this.tag.position.y = 1.95;
    this.group.add(this.tag);

    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.34, 16), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.25 }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;
    this.group.add(shadow);
    (this.group as THREE.Group & { userData: { shadow: THREE.Mesh } }).userData.shadow = shadow;
  }

  /** Aplica a pose dos bracos/pernas a partir dos keypoints (espelhados conforme `flipX`). */
  private applySkeleton(person: Person, flipX: boolean): boolean {
    const pt = (i: number) => person.kp[i] as readonly [number, number, number];
    // mundo: a direita da tela e -x. Espelhado (flipX), a direita da imagem vira esquerda da tela (+x do mundo); sem espelho, e o contrario
    const sx = (x: number) => (flipX ? x : -x);
    const seg = (a: number, b: number) => {
      const A = pt(a); const B = pt(b);
      return segmentAngle(sx(B[0] - A[0]), B[1] - A[1]);
    };
    // o membro "L" do boneco fica em -x do mundo: recebe o lado do corpo de menor x de mundo
    const leftOnScreen = sx(pt(KP.leftShoulder)[0]) < sx(pt(KP.rightShoulder)[0]);
    const [aL, aR] = leftOnScreen ? [[KP.leftShoulder, KP.leftElbow, KP.leftWrist], [KP.rightShoulder, KP.rightElbow, KP.rightWrist]]
      : [[KP.rightShoulder, KP.rightElbow, KP.rightWrist], [KP.leftShoulder, KP.leftElbow, KP.leftWrist]];
    const set = (l: Limb, ids: number[]): boolean => {
      if (!ids.every((i) => pt(i)[2] > 0.25)) return false;
      const [s, e, w] = ids as [number, number, number];
      const up = seg(s, e);
      const lo = seg(e, w);
      l.root.rotation.z = up;
      l.lower.rotation.z = lo - up;
      return true;
    };
    // so os bracos copiam a crianca: o personagem corre sozinho, entao as pernas sempre usam o ciclo de corrida
    // (e o agachamento por IK), senao ficariam paradas quando a crianca esta parada diante da camera
    const armL = set(this.armL, aL as number[]);
    const armR = set(this.armR, aR as number[]);
    return armL && armR;
  }

  /** Animacao propria (corrida, ar, agachamento) para os membros que a camera nao guia. */
  private applyRun(t: number, speed01: number, airborne: boolean, crouch: number, parts: ReadonlySet<'arms' | 'legs'>): void {
    if (parts.has('legs')) {
      // pernas do lado "L" ficam em -x: para fora = rotation.z negativo
      if (airborne) {
        // pernas recolhidas: coxas abertas e joelhos dobrados
        this.legL.root.rotation.z = -0.45;
        this.legR.root.rotation.z = 0.45;
        this.legL.lower.rotation.z = 0.9;
        this.legR.lower.rotation.z = -0.9;
        this.legL.root.rotation.x = -0.8; this.legR.root.rotation.x = -0.5;
        this.legL.lower.rotation.x = 1.1; this.legR.lower.rotation.x = 1.3;
      } else if (crouch > 0.02) {
        const ik = legIK(crouch * CROUCH_DROP);
        this.legL.root.rotation.z = -ik.upper;
        this.legR.root.rotation.z = ik.upper;
        this.legL.lower.rotation.z = -ik.lower;
        this.legR.lower.rotation.z = ik.lower;
      } else {
        // corrida vista de tras: as coxas vao para frente/tras (eixo x) e o joelho dobra na recuperacao
        // (x negativo = para frente, +z do mundo). Perna L e R em oposicao de fase.
        const ph = t * 11;
        const a = 0.15 + 0.85 * speed01;
        const leg = (l: Limb, phase: number, side: number): void => {
          l.root.rotation.x = -Math.sin(phase) * 0.95 * a;
          l.lower.rotation.x = (0.15 + 1.05 * Math.max(0, Math.cos(phase))) * a;
          l.root.rotation.z = side * 0.05;
          l.lower.rotation.z = 0;
        };
        leg(this.legL, ph, -1);
        leg(this.legR, ph + Math.PI, 1);
      }
    }
    if (parts.has('arms')) {
      // bracos balancam para frente/tras em oposicao as pernas, cotovelo dobrado
      const ph = t * 11;
      const a = 0.15 + 0.85 * speed01;
      this.armL.root.rotation.x = airborne ? 0 : Math.sin(ph) * 0.8 * a;
      this.armR.root.rotation.x = airborne ? 0 : -Math.sin(ph) * 0.8 * a;
      this.armL.lower.rotation.x = airborne ? 0 : -0.9 * a;
      this.armR.lower.rotation.x = airborne ? 0 : -0.9 * a;
      this.armL.root.rotation.z = airborne ? 2.6 : -0.12;
      this.armR.root.rotation.z = airborne ? -2.6 : 0.12;
      this.armL.lower.rotation.z = airborne ? 0.2 : 0;
      this.armR.lower.rotation.z = airborne ? -0.2 : 0;
    }
  }

  /**
   * `relHip`: deslocamento do quadril em unidades de tronco (gesture.relHip; + = desceu).
   * scene.ts deve passar `frame?.gesture.relHip ?? 0`.
   */
  apply(p: PlayerState, person: Person | null, flipX: boolean, time: number, running: boolean, shown: boolean, relHip = 0): void {
    this.group.visible = shown;
    if (!shown) return;
    const dt = Number.isFinite(this.lastTime) && time >= this.lastTime ? Math.min(0.1, time - this.lastTime) : 0.016;
    this.lastTime = time;
    const airborne = p.y > 0.05;
    const blink = p.invulnT > 0 && p.starT <= 0 && Math.floor(time * 14) % 2 === 0;
    this.rig.visible = !blink;

    // agachamento continuo (camera) ou discreto (teclado), suavizado; no ar nao agacha
    if (this.wasAir && !airborne) this.landT = LAND_SQUASH_SEC;
    this.wasAir = airborne;
    this.landT = Math.max(0, this.landT - dt);
    const tracked = person !== null && !p.away;
    const target = airborne || p.downT > 0 ? 0 : Math.max(tracked ? crouchAmount(relHip) : 0, p.crouching ? 1 : 0);
    this.crouch += (target - this.crouch) * (1 - Math.exp(-dt * CROUCH_RATE));

    for (const l of [this.armL, this.armR, this.legL, this.legR]) { l.root.rotation.x = 0; l.lower.rotation.x = 0; }
    const speed = running ? 1 : 0.15;
    const armsGuided = tracked && person ? this.applySkeleton(person, flipX) : false;
    this.applyRun(time, speed, airborne, this.crouch, new Set(armsGuided ? ['legs'] : ['arms', 'legs']));

    // danca: criança sacudindo os bracos para cima (so no chao e em pe)
    const dancing = tracked && person !== null && armsRaised(person) && !airborne && p.downT <= 0;
    if (dancing && this.crouch > 0.02) this.crouch += (0 - this.crouch) * (1 - Math.exp(-dt * CROUCH_RATE));
    this.dance += ((dancing ? 1 : 0) - this.dance) * (1 - Math.exp(-dt * 10));
    const dz = this.dance;
    if (dz > 0.02) {
      const beat = time * 9;
      const s1 = Math.sin(beat);
      const c1 = Math.cos(beat);
      // bracos acenando no alto, em contratempo
      this.armL.root.rotation.z = lerp(this.armL.root.rotation.z, 2.7 + c1 * 0.35, dz);
      this.armR.root.rotation.z = lerp(this.armR.root.rotation.z, -2.7 + c1 * 0.35, dz);
      this.armL.lower.rotation.z = lerp(this.armL.lower.rotation.z, 0.4 + s1 * 0.5, dz);
      this.armR.lower.rotation.z = lerp(this.armR.lower.rotation.z, -0.4 + s1 * 0.5, dz);
      // pernas alternando o passo da dança
      this.legL.root.rotation.z = lerp(this.legL.root.rotation.z, -0.25 + Math.max(0, s1) * -0.5, dz);
      this.legR.root.rotation.z = lerp(this.legR.root.rotation.z, 0.25 + Math.max(0, -s1) * 0.5, dz);
      this.legL.lower.rotation.z = lerp(this.legL.lower.rotation.z, Math.max(0, s1) * 0.9, dz);
      this.legR.lower.rotation.z = lerp(this.legR.lower.rotation.z, -Math.max(0, -s1) * 0.9, dz);
      for (const l of [this.legL, this.legR, this.armL, this.armR]) { l.root.rotation.x *= 1 - dz; l.lower.rotation.x *= 1 - dz; }
      // quadril balancando e corpo quicando
      this.danceSway = s1 * 0.18 * dz;
      this.danceBob = Math.abs(c1) * 0.09 * dz;
      this.danceTwist = Math.sin(beat * 0.5) * 0.5 * dz;
    } else {
      this.danceSway = 0; this.danceBob = 0; this.danceTwist = 0;
    }

    // agachamento: tronco desce e as pernas dobram (IK acima)
    const drop = this.crouch * CROUCH_DROP;
    this.upper.position.y = -drop;
    this.legL.root.position.y = HIP_Y - drop;
    this.legR.root.position.y = HIP_Y - drop;
    // squash & stretch: estica subindo, achata ao pousar
    const stretch = airborne ? Math.max(-0.05, Math.min(0.08, p.vy * 0.01)) : 0;
    const squash = (this.landT / LAND_SQUASH_SEC) * 0.12;
    const sy = 1 + stretch - squash;
    this.rig.scale.set(1 - (sy - 1) * 0.5, sy, 1 - (sy - 1) * 0.5);

    // inclinacao lateral do corpo (so com camera) + tremor/tombo
    const leanTarget = tracked ? bodyPose(person, flipX).lean : 0;
    this.lean += (leanTarget - this.lean) * (1 - Math.exp(-dt * 12));
    const wobble = p.stumbleT > 0 ? Math.sin(time * 40) * 0.25 * (p.stumbleT / 0.5) : 0;
    const down = p.downT > 0;
    this.rig.rotation.z = down ? 0 : this.lean + wobble + this.danceSway;
    this.rig.rotation.y = down ? 0 : this.danceTwist;
    if (down) {
      // caido: encolhido, rola como uma bola quicando, com estrelinhas de tontura
      this.tumble = (this.tumble + dt * TUMBLE_RATE) % (Math.PI * 2);
      for (const l of [this.armL, this.armR, this.legL, this.legR]) { l.root.rotation.x = 0; l.lower.rotation.x = 0; }
      this.pivot.rotation.set(Math.sin(this.tumble * 0.5) * 0.35, 0, this.tumble);
      this.pivot.position.y = PIVOT_Y - 0.1 + Math.abs(Math.sin(this.tumble * 0.5)) * 0.14;
      this.rig.scale.setScalar(0.88);
      this.armL.root.rotation.z = 1.1; this.armR.root.rotation.z = -1.1;
      this.armL.lower.rotation.z = 1.0; this.armR.lower.rotation.z = -1.0;
      this.legL.root.rotation.z = 0.55; this.legR.root.rotation.z = -0.55;
      this.legL.lower.rotation.z = 1.7; this.legR.lower.rotation.z = -1.7;
    } else {
      this.tumble = 0;
      this.pivot.rotation.set(0, 0, 0);
      this.pivot.position.y = PIVOT_Y + this.danceBob;
    }
    this.dizzy.visible = down;
    if (down) this.dizzy.rotation.y = time * 4;
    this.tag.position.y = 1.95 - drop;

    // estrela: arco-iris
    if (p.starT > 0) this.bodyMat.color.setHSL((time * 1.5) % 1, 0.9, 0.6);
    else this.bodyMat.color.set(slotColor(this.slot));
    this.bodyMat.emissive.set(p.starT > 0 ? '#444' : '#000');

    // sombra no chao acompanha (nao sobe com o pulo)
    const shadow = (this.group.userData as { shadow: THREE.Mesh }).shadow;
    shadow.position.y = 0.02 - p.y;
    shadow.scale.setScalar(Math.max(0.5, 1 - p.y * 0.3));
  }
}
