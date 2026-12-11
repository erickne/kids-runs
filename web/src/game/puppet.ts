import * as THREE from 'three';
import { KP, type Person } from '../core/types';
import type { PlayerState } from '../core/sim';
import { slotColor } from './palette';

const SKIN = '#ffd9b8';
const UPPER = 0.3;
const LOWER = 0.28;

interface Limb { readonly root: THREE.Group; readonly lower: THREE.Group }

function limb(len1: number, len2: number, color: string, r: number): Limb {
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

/** Boneco que copia o esqueleto da crianca (ou corre sozinho no teclado/sem camera). */
export class Puppet {
  readonly group = new THREE.Group();
  private readonly rig = new THREE.Group();
  private readonly body: THREE.Mesh;
  private readonly armL: Limb;
  private readonly armR: Limb;
  private readonly legL: Limb;
  private readonly legR: Limb;
  private readonly bodyMat: THREE.MeshStandardMaterial;
  private readonly tag: THREE.Sprite;

  constructor(readonly slot: number) {
    const color = slotColor(slot);
    this.bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.6 });
    const skin = new THREE.MeshStandardMaterial({ color: SKIN, roughness: 0.8 });

    this.body = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.26, 4, 10), this.bodyMat);
    this.body.position.y = 0.78;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 12), skin);
    head.position.y = 1.15;
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.26, 12), this.bodyMat);
    hat.position.y = 1.4;
    const eyeMat = new THREE.MeshBasicMaterial({ color: '#2b2140' });
    for (const sx of [-0.07, 0.07]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), eyeMat);
      eye.position.set(sx, 1.18, -0.17); // olhos para tras? a camera ve as costas: ficam do lado oposto
      eye.visible = false;
      head.add(eye);
    }
    const shorts = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.16, 12), new THREE.MeshStandardMaterial({ color: '#35305a' }));
    shorts.position.y = 0.55;

    this.armL = limb(UPPER, LOWER, SKIN, 0.05);
    this.armR = limb(UPPER, LOWER, SKIN, 0.05);
    this.legL = limb(UPPER, LOWER, '#35305a', 0.065);
    this.legR = limb(UPPER, LOWER, '#35305a', 0.065);
    this.armL.root.position.set(-0.22, 0.95, 0);
    this.armR.root.position.set(0.22, 0.95, 0);
    this.legL.root.position.set(-0.1, 0.52, 0);
    this.legR.root.position.set(0.1, 0.52, 0);

    this.rig.add(this.body, head, hat, shorts, this.armL.root, this.armR.root, this.legL.root, this.legR.root);
    this.group.add(this.rig);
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
  private applySkeleton(person: Person, flipX: boolean): void {
    const pt = (i: number) => person.kp[i] as readonly [number, number, number];
    const sx = (x: number) => (flipX ? -x : x);
    const seg = (a: number, b: number) => {
      const A = pt(a); const B = pt(b);
      return segmentAngle(sx(B[0] - A[0]), B[1] - A[1]);
    };
    // o membro que fica na esquerda da tela e o de menor x (depois do espelhamento)
    const leftOnScreen = sx(pt(KP.leftShoulder)[0]) < sx(pt(KP.rightShoulder)[0]);
    const [aL, aR] = leftOnScreen ? [[KP.leftShoulder, KP.leftElbow, KP.leftWrist], [KP.rightShoulder, KP.rightElbow, KP.rightWrist]]
      : [[KP.rightShoulder, KP.rightElbow, KP.rightWrist], [KP.leftShoulder, KP.leftElbow, KP.leftWrist]];
    const [lL, lR] = leftOnScreen ? [[KP.leftHip, KP.leftKnee, KP.leftAnkle], [KP.rightHip, KP.rightKnee, KP.rightAnkle]]
      : [[KP.rightHip, KP.rightKnee, KP.rightAnkle], [KP.leftHip, KP.leftKnee, KP.leftAnkle]];
    const set = (l: Limb, ids: number[], visibleOk: boolean) => {
      if (!visibleOk) return;
      const [s, e, w] = ids as [number, number, number];
      const up = seg(s, e);
      const lo = seg(e, w);
      l.root.rotation.z = up;
      l.lower.rotation.z = lo - up;
    };
    const ok = (ids: number[]) => ids.every((i) => pt(i)[2] > 0.25);
    set(this.armL, aL as number[], ok(aL as number[]));
    set(this.armR, aR as number[], ok(aR as number[]));
    set(this.legL, lL as number[], ok(lL as number[]));
    set(this.legR, lR as number[], ok(lR as number[]));
  }

  private applyRun(t: number, speed01: number, airborne: boolean): void {
    const swing = Math.sin(t * 11) * 0.9 * speed01;
    this.legL.root.rotation.z = airborne ? 0.5 : swing;
    this.legR.root.rotation.z = airborne ? -0.5 : -swing;
    this.legL.lower.rotation.z = airborne ? -0.9 : Math.max(0, -swing) * 0.9;
    this.legR.lower.rotation.z = airborne ? -0.9 : Math.max(0, swing) * 0.9;
    this.armL.root.rotation.z = airborne ? 2.6 : -swing * 0.8;
    this.armR.root.rotation.z = airborne ? -2.6 : swing * 0.8;
    this.armL.lower.rotation.z = airborne ? 0.2 : 0.6;
    this.armR.lower.rotation.z = airborne ? -0.2 : -0.6;
  }

  apply(p: PlayerState, person: Person | null, flipX: boolean, time: number, running: boolean, shown: boolean): void {
    this.group.visible = shown;
    if (!shown) return;
    const airborne = p.y > 0.05;
    const blink = p.invulnT > 0 && p.starT <= 0 && Math.floor(time * 14) % 2 === 0;
    this.rig.visible = !blink;

    if (person && !p.away) this.applySkeleton(person, flipX);
    else this.applyRun(time, running ? 1 : 0.15, airborne);

    // postura
    this.rig.scale.y = p.crouching ? 0.62 : 1;
    this.rig.scale.x = p.crouching ? 1.15 : 1;
    const wobble = p.stumbleT > 0 ? Math.sin(time * 40) * 0.25 * (p.stumbleT / 0.5) : 0;
    this.rig.rotation.z = p.downT > 0 ? -1.35 : wobble;
    this.rig.position.y = p.downT > 0 ? 0.12 : 0;
    this.tag.position.y = p.crouching ? 1.45 : p.downT > 0 ? 0.9 : 1.95;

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
