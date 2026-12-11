import * as THREE from 'three';
import type { GameSim, SimEvent } from '../core/sim';
import type { SlotFrame } from '../core/slots';
import type { Entity, EntityKind } from '../core/track';
import { Particles } from './effects';
import { ROAD_WIDTH_M, toWorldX } from './palette';
import { Puppet } from './puppet';

const VIEW_AHEAD = 170;
const VIEW_BEHIND = 14;
const TREE_SPACING = 7;
const TREE_COUNT = Math.ceil((VIEW_AHEAD + 40) / TREE_SPACING);
const STRIPE = 16;

const hash = (n: number): number => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat = true): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d') as CanvasRenderingContext2D);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 4;
  return t;
}

const SKY_DAY = new THREE.Color('#8fd8ff');
const SKY_DUSK = new THREE.Color('#ffc58a');

export class WorldView {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 400);
  readonly particles = new Particles();
  private readonly puppets: Puppet[];
  private readonly ground: THREE.Mesh;
  private readonly road: THREE.Mesh;
  private readonly groundTex: THREE.CanvasTexture;
  private readonly roadTex: THREE.CanvasTexture;
  private readonly trunks: THREE.InstancedMesh;
  private readonly crowns: THREE.InstancedMesh;
  private readonly flowers: THREE.InstancedMesh;
  private readonly castle: THREE.Group;
  private readonly hemi: THREE.HemisphereLight;
  private readonly sun: THREE.DirectionalLight;
  private objs: { e: Entity; obj: THREE.Object3D }[] = [];
  private builtFor: unknown = null;
  private shake = 0;
  private camX = 0;
  private fov = 62;
  private readonly tmp = new THREE.Object3D();
  private readonly mats = new Map<string, THREE.MeshStandardMaterial>();

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene.background = SKY_DAY.clone();
    this.scene.fog = new THREE.Fog(SKY_DAY.clone(), 60, 190);

    this.hemi = new THREE.HemisphereLight('#ffffff', '#6fae5a', 1.15);
    this.sun = new THREE.DirectionalLight('#fff3d6', 1.3);
    this.sun.position.set(-8, 14, -6);
    this.scene.add(this.hemi, this.sun);

    this.groundTex = canvasTex(64, 128, (g) => {
      g.fillStyle = '#6fcf62'; g.fillRect(0, 0, 64, 64);
      g.fillStyle = '#62c056'; g.fillRect(0, 64, 64, 64);
    });
    this.groundTex.repeat.set(1, 400 / STRIPE);
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ map: this.groundTex, roughness: 1 }));
    this.ground.rotation.x = -Math.PI / 2;
    this.scene.add(this.ground);
    this.groundTex.repeat.set(1, 400 / STRIPE);

    this.roadTex = canvasTex(128, 256, (g) => {
      g.fillStyle = '#4b4560'; g.fillRect(0, 0, 128, 256);
      for (let i = 0; i < 2; i++) { g.fillStyle = i ? '#ffffff' : '#ff5d73'; g.fillRect(0, i * 128, 10, 128); g.fillRect(118, i * 128, 10, 128); }
      g.fillStyle = '#ffd84d';
      g.fillRect(61, 20, 6, 90); g.fillRect(61, 148, 6, 90);
      g.fillStyle = 'rgba(255,255,255,0.05)';
      for (let i = 0; i < 40; i++) g.fillRect(14 + Math.random() * 100, Math.random() * 256, 3, 3);
    });
    this.roadTex.repeat.set(1, 400 / 16);
    this.road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH_M + 1.2, 400), new THREE.MeshStandardMaterial({ map: this.roadTex, roughness: 0.9 }));
    this.road.rotation.x = -Math.PI / 2;
    this.road.position.y = 0.01;
    this.scene.add(this.road);

    // arvores e flores instanciadas
    this.trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.28, 0.4, 2, 7), new THREE.MeshStandardMaterial({ color: '#8a5a3c' }), TREE_COUNT * 2);
    this.crowns = new THREE.InstancedMesh(new THREE.ConeGeometry(1.8, 4.6, 8), new THREE.MeshStandardMaterial({ color: '#2f9e57', roughness: 0.85 }), TREE_COUNT * 2);
    this.flowers = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 6, 5), new THREE.MeshStandardMaterial({ color: '#ffffff' }), TREE_COUNT * 3);
    for (const m of [this.trunks, this.crowns, this.flowers]) { m.frustumCulled = false; this.scene.add(m); }
    const palette = ['#ff8fab', '#ffd166', '#b388ff', '#ffffff'];
    for (let i = 0; i < TREE_COUNT * 3; i++) this.flowers.setColorAt(i, new THREE.Color(palette[i % 4] as string));
    for (let i = 0; i < TREE_COUNT * 2; i++) this.crowns.setColorAt(i, new THREE.Color().setHSL(0.34 + hash(i) * 0.06, 0.55, 0.32 + hash(i + 9) * 0.12));

    this.castle = this.buildCastle();
    this.scene.add(this.castle);
    this.scene.add(this.particles.points);

    this.puppets = [0, 1, 2, 3].map((s) => new Puppet(s));
    this.puppets.forEach((p) => this.scene.add(p.group));
  }

  // ---------------- construcao ----------------
  private mat(color: string): THREE.MeshStandardMaterial {
    let m = this.mats.get(color);
    if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: 0.75 }); this.mats.set(color, m); }
    return m;
  }

  private sign(text: string, w: number, h: number, bg: string): THREE.Mesh {
    const tex = canvasTex(512, 128, (g) => {
      g.fillStyle = bg; g.fillRect(0, 0, 512, 128);
      g.fillStyle = '#fff';
      for (let i = 0; i < 16; i++) { g.fillRect(i * 32, 0, 16, 12); g.fillRect(i * 32 + 16, 116, 16, 12); }
      g.fillStyle = '#fff'; g.font = '900 80px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(text, 256, 68);
    }, false);
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
  }

  private arch(z: number, text: string, color: string): THREE.Group {
    const g = new THREE.Group();
    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 6, 10), this.mat('#f4f0ff'));
      post.position.set(sx * (ROAD_WIDTH_M / 2 + 0.9), 3, 0);
      g.add(post);
    }
    const banner = this.sign(text, ROAD_WIDTH_M + 1.8, 1.8, color);
    banner.position.set(0, 6, 0);
    banner.rotation.y = Math.PI; // texto legivel para quem vem de tras
    g.add(banner);
    g.position.z = z;
    return g;
  }

  private buildCastle(): THREE.Group {
    const g = new THREE.Group();
    const stone = this.mat('#f1e7d3');
    const roof = this.mat('#d8435f');
    const wall = new THREE.Mesh(new THREE.BoxGeometry(34, 11, 4), stone);
    wall.position.set(0, 5.5, 0);
    const keep = new THREE.Mesh(new THREE.BoxGeometry(14, 22, 8), stone);
    keep.position.set(0, 11, 5);
    const keepRoof = new THREE.Mesh(new THREE.ConeGeometry(10.5, 9, 4), roof);
    keepRoof.position.set(0, 26.5, 5); keepRoof.rotation.y = Math.PI / 4;
    const gate = new THREE.Mesh(new THREE.BoxGeometry(6, 8, 4.2), this.mat('#5a3d6b'));
    gate.position.set(0, 4, -0.1);
    const arc = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 4.2, 16, 1, false, 0, Math.PI), this.mat('#5a3d6b'));
    arc.rotation.set(Math.PI / 2, 0, Math.PI / 2); arc.position.set(0, 8, -0.1);
    g.add(wall, keep, keepRoof, gate, arc);
    for (const sx of [-17, -9, 9, 17]) {
      const h = sx === -17 || sx === 17 ? 20 : 15;
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 3, h, 14), stone);
      tower.position.set(sx, h / 2, 0);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(3.6, 6, 14), roof);
      cap.position.set(sx, h + 3, 0);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.5), new THREE.MeshBasicMaterial({ color: '#ffc933', side: THREE.DoubleSide }));
      flag.position.set(sx + 1.3, h + 7.4, 0);
      g.add(tower, cap, flag);
    }
    g.userData.flags = g.children.filter((c) => (c as THREE.Mesh).geometry instanceof THREE.PlaneGeometry);
    return g;
  }

  private buildEntity(e: Entity): THREE.Object3D {
    const w = Math.max(0.2, (e.x1 - e.x0) * ROAD_WIDTH_M * 0.92);
    const g = new THREE.Group();
    const place = () => { g.position.set(toWorldX((e.x0 + e.x1) / 2), 0, e.z); };
    const k: EntityKind = e.kind;
    if (k === 'rock') {
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), this.mat('#8d8aa3'));
      m.position.y = 0.4; m.scale.set(Math.max(1, w / 1.0), 0.9, 1.1);
      g.add(m);
    } else if (k === 'log') {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, w, 12), this.mat('#9c6b43'));
      m.rotation.z = Math.PI / 2; m.position.y = 0.3;
      const ring = new THREE.Mesh(new THREE.CircleGeometry(0.28, 12), this.mat('#d9b184'));
      ring.position.set(w / 2 + 0.01, 0.3, 0); ring.rotation.y = Math.PI / 2;
      g.add(m, ring);
    } else if (k === 'branch') {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(w, 0.45, 0.5), this.mat('#8a5a3c'));
      beam.position.y = 1.35;
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 6), this.mat('#3cb56a'));
      leaf.scale.set(w / 1.1, 0.7, 0.9); leaf.position.y = 1.2;
      g.add(beam, leaf);
      for (const sx of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 1.6, 8), this.mat('#8a5a3c'));
        post.position.set(sx * (w / 2 - 0.15), 0.8, 0);
        g.add(post);
      }
    } else if (k === 'fence') {
      const planks = Math.max(2, Math.round(w / 0.6));
      for (let i = 0; i < planks; i++) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.5, 0.25), this.mat(i % 2 ? '#e9a84c' : '#f2bd68'));
        p.position.set(-w / 2 + (i + 0.5) * (w / planks), 0.75, 0);
        g.add(p);
      }
      const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.18, 0.3), this.mat('#b9772f'));
      rail.position.y = 1.0;
      g.add(rail);
    } else if (k === 'mud') {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.06, 24), this.mat('#7a5230'));
      m.scale.set(w / 1.0, 1, 3.2);
      m.position.y = 0.04;
      g.add(m);
    } else if (k === 'coin') {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 18), new THREE.MeshStandardMaterial({ color: '#ffc933', emissive: '#a87400', metalness: 0.4, roughness: 0.3 }));
      m.rotation.x = Math.PI / 2;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.03, 6, 16), this.mat('#fff2a8'));
      m.add(ring);
      g.add(m);
      g.userData.spin = true;
    } else if (k === 'heart') {
      const s = new THREE.Shape();
      s.moveTo(0, 0.25); s.bezierCurveTo(0, 0.4, -0.3, 0.5, -0.4, 0.3); s.bezierCurveTo(-0.5, 0.05, -0.2, -0.1, 0, -0.3);
      s.bezierCurveTo(0.2, -0.1, 0.5, 0.05, 0.4, 0.3); s.bezierCurveTo(0.3, 0.5, 0, 0.4, 0, 0.25);
      const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: '#ff4d7a', emissive: '#7a0f2d' }));
      m.scale.setScalar(1.3);
      g.add(m);
      g.userData.spin = true;
    } else if (k === 'star') {
      const s = new THREE.Shape();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 0.2 : 0.46; const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
        i === 0 ? s.moveTo(Math.cos(a) * r, Math.sin(a) * r) : s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: '#ffe14d', emissive: '#c79b00' }));
      m.scale.setScalar(1.4);
      g.add(m);
      g.userData.spin = true;
    } else if (k === 'turbo') {
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(w, 2.2), new THREE.MeshBasicMaterial({ color: '#39ff9c', transparent: true, opacity: 0.85 }));
      pad.rotation.x = -Math.PI / 2; pad.position.y = 0.05;
      for (let i = 0; i < 3; i++) {
        const a = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.5, 3), new THREE.MeshBasicMaterial({ color: '#0a6b3e' }));
        a.rotation.x = -Math.PI / 2; a.position.set(0, 0.08, -0.6 + i * 0.6);
        g.add(a);
      }
      g.add(pad);
    }
    if (e.kind === 'coin' || e.kind === 'heart' || e.kind === 'star') g.userData.baseY = (e.yMin + e.yMax) / 2;
    place();
    return g;
  }

  /** (Re)constroi os objetos da pista quando a pista muda (nova rodada). */
  private ensureTrack(sim: GameSim): void {
    if (this.builtFor === sim.track) return;
    for (const { obj } of this.objs) this.scene.remove(obj);
    this.objs = sim.track.entities.map((e) => ({ e, obj: this.buildEntity(e) }));
    for (const { obj } of this.objs) { obj.visible = false; this.scene.add(obj); }
    this.builtFor = sim.track;
    const len = sim.track.config.length;
    for (const o of this.scene.children.filter((c) => c.userData.arch)) this.scene.remove(o);
    const start = this.arch(0, 'LARGADA', '#3da5ff');
    const finish = this.arch(len, 'CHEGADA', '#ff5d73');
    start.userData.arch = finish.userData.arch = true;
    this.scene.add(start, finish);
    this.castle.position.z = len + 40;
  }

  // ---------------- eventos visuais ----------------
  onEvent(e: SimEvent, sim: GameSim): void {
    const p = 'slot' in e ? sim.players[e.slot] : undefined;
    const at = (y = 1): THREE.Vector3 => new THREE.Vector3(p ? toWorldX(p.x) : 0, (p?.y ?? 0) + y, sim.dist);
    switch (e.type) {
      case 'hit': this.shake = 0.6; this.particles.burst(at(0.8), '#ff5d73', 24, 4); break;
      case 'splash': this.particles.burst(at(0.2), '#7a5230', 18, 3); break;
      case 'coin': this.particles.burst(at(1), '#ffd84d', 10, 2.5); break;
      case 'heart': this.particles.burst(at(1), '#ff4d7a', 22, 3); break;
      case 'star': this.particles.burst(at(1), '#ffe14d', 30, 4); break;
      case 'land': this.particles.burst(at(0.05), '#d8d2c0', 6, 1.5, 0.8); break;
      case 'jump': this.particles.burst(at(0.05), '#ffffff', 6, 1.5, 0.8); break;
      case 'revive': this.particles.burst(at(1), '#9be564', 26, 3); break;
      case 'teamBonus': this.particles.confetti(new THREE.Vector3(0, 0, sim.dist + 12), 120); break;
      case 'finish': this.particles.confetti(new THREE.Vector3(0, 0, sim.dist + 8), 420); break;
      case 'turbo': this.shake = 0.25; break;
      default: break;
    }
  }

  resize(): void {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ---------------- quadro ----------------
  render(sim: GameSim, frames: readonly SlotFrame[], flipX: boolean, time: number, dt: number): void {
    this.ensureTrack(sim);
    const dist = sim.dist;
    const prog = sim.progress;

    // ceu: dia -> entardecer
    const sky = SKY_DAY.clone().lerp(SKY_DUSK, Math.pow(prog, 1.4));
    (this.scene.background as THREE.Color).copy(sky);
    (this.scene.fog as THREE.Fog).color.copy(sky);
    this.hemi.intensity = 1.15 - 0.2 * prog;
    this.sun.color.set('#fff3d6').lerp(new THREE.Color('#ffb06b'), prog);

    // chao e estrada acompanham a camera; a textura rola para simular o movimento
    const camZ = dist - 7.5;
    const planeZ = camZ + 150;
    this.ground.position.set(0, 0, planeZ);
    this.road.position.set(0, 0.01, planeZ);
    this.groundTex.offset.y = -((planeZ / STRIPE) % 1);
    this.roadTex.offset.y = -((planeZ / 16) % 1);

    this.updateScenery(dist);
    this.updateEntities(sim, time, dt);

    // jogadores
    const running = sim.phase === 'running';
    this.puppets.forEach((pp, i) => {
      const p = sim.players[i];
      if (!p) return;
      const frame = frames[i];
      pp.apply(p, frame?.person ?? null, flipX, time + i * 0.7, running, p.joined);
      pp.group.position.set(toWorldX(p.x), p.y, dist - i * 0.35);
    });

    // camera
    const joined = sim.activePlayers.filter((p) => !p.away);
    const targetX = joined.length ? joined.reduce((a, p) => a + toWorldX(p.x), 0) / joined.length : 0;
    this.camX += (targetX * 0.35 - this.camX) * Math.min(1, dt * 3);
    this.shake = Math.max(0, this.shake - dt * 2.5);
    const sh = this.shake * 0.25;
    this.camera.position.set(this.camX + (Math.random() - 0.5) * sh, 3.4 + (Math.random() - 0.5) * sh, camZ);
    this.camera.lookAt(this.camX * 0.4, 1.3, dist + 12);
    const targetFov = 62 + (sim.turboT > 0 ? 10 : 0);
    this.fov += (targetFov - this.fov) * Math.min(1, dt * 5);
    if (Math.abs(this.camera.fov - this.fov) > 0.01) { this.camera.fov = this.fov; this.camera.updateProjectionMatrix(); }

    // bandeiras do castelo
    for (const f of (this.castle.userData.flags ?? []) as THREE.Object3D[]) f.rotation.y = Math.sin(time * 4 + f.position.x) * 0.4;

    this.particles.update(dt);
    this.renderer.render(this.scene, this.camera);
  }

  private updateScenery(dist: number): void {
    const base = Math.floor((dist - 30) / TREE_SPACING);
    let ti = 0;
    let fi = 0;
    for (let i = 0; i < TREE_COUNT; i++) {
      const k = base + i;
      const z = k * TREE_SPACING;
      for (const side of [-1, 1]) {
        const r1 = hash(k * 2 + (side > 0 ? 1 : 0));
        const r2 = hash(k * 5 + side + 3);
        const lateral = side * (ROAD_WIDTH_M / 2 + 3 + r1 * 26);
        const s = 0.8 + r2 * 0.9;
        this.tmp.position.set(lateral, s, z + (r2 - 0.5) * 3);
        this.tmp.scale.set(s, s, s);
        this.tmp.rotation.set(0, 0, 0);
        this.tmp.updateMatrix();
        this.trunks.setMatrixAt(ti, this.tmp.matrix);
        this.tmp.position.y = s * 4.1;
        this.tmp.updateMatrix();
        this.crowns.setMatrixAt(ti, this.tmp.matrix);
        ti++;
      }
      for (let f = 0; f < 3; f++) {
        const r = hash(k * 11 + f);
        const side = r > 0.5 ? 1 : -1;
        this.tmp.position.set(side * (ROAD_WIDTH_M / 2 + 1.2 + hash(k * 13 + f) * 4), 0.2, z + hash(k * 17 + f) * TREE_SPACING);
        this.tmp.scale.setScalar(0.6 + hash(k + f) * 0.6);
        this.tmp.updateMatrix();
        this.flowers.setMatrixAt(fi++, this.tmp.matrix);
      }
    }
    for (const m of [this.trunks, this.crowns, this.flowers]) m.instanceMatrix.needsUpdate = true;
  }

  private updateEntities(sim: GameSim, time: number, dt: number): void {
    const lo = sim.dist - VIEW_BEHIND;
    const hi = sim.dist + VIEW_AHEAD;
    for (const { e, obj } of this.objs) {
      const visible = e.z > lo && e.z < hi && !((e.kind === 'coin' || e.kind === 'heart' || e.kind === 'star') && sim.isCollectedByAll(e.id));
      obj.visible = visible;
      if (!visible) continue;
      if (obj.userData.spin) {
        obj.rotation.y += dt * 3;
        obj.position.y = (obj.userData.baseY as number) + Math.sin(time * 3 + e.z) * 0.08;
      }
    }
  }

  dispose(): void { this.renderer.dispose(); }
}
