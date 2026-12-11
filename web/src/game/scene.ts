import * as THREE from 'three';
import type { GameSim, SimEvent } from '../core/sim';
import type { SlotFrame } from '../core/slots';
import type { Entity } from '../core/track';
import { Particles, Pulses, Sky, SpeedLines, canvasTex, glowTexture } from './effects';
import { ITEM_COLORS, ROAD_WIDTH_M, SLOT_COLORS, WORLD, toWorldX } from './palette';
import { Puppet } from './puppet';

const VIEW_AHEAD = 170;
const VIEW_BEHIND = 14;
const SCN_SP = 6;                       // espacamento das celulas de cenario (m)
const SCN_N = Math.ceil((VIEW_AHEAD + 50) / SCN_SP);
const GROUND_TILE_Z = 32;
const ROAD_TILE_Z = 16;
const CURB_TILE_Z = 4;
const MAX_BLOBS = 96;
const PICKUPS = new Set(['coin', 'heart', 'star']);

const hash = (n: number): number => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

interface Item {
  e: Entity;
  obj: THREE.Group;
  pickup: boolean;
  core?: THREE.Object3D;
  halo?: THREE.Sprite;
  airRing?: THREE.Mesh;
  baseY: number;
  spin: number;
}

export class WorldView {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 400);
  /** particulas opacas (poeira, confete) e brilhantes (faiscas, fogos) */
  readonly particles = new Particles(700, false);
  readonly glow = new Particles(700, true);
  private readonly pulses = new Pulses();
  private readonly speedLines = new SpeedLines();
  private readonly sky = new Sky();
  private readonly puppets: Puppet[];
  private readonly ground: THREE.Mesh;
  private readonly shoulder: THREE.Mesh;
  private readonly road: THREE.Mesh;
  private readonly curbs: THREE.Mesh[] = [];
  private readonly groundTex: THREE.CanvasTexture;
  private readonly roadTex: THREE.CanvasTexture;
  private readonly curbTex: THREE.CanvasTexture;
  private readonly hemi: THREE.HemisphereLight;
  private readonly sun: THREE.DirectionalLight;
  private readonly castle: THREE.Group;
  private readonly windowMat = new THREE.MeshStandardMaterial({ color: '#ffe9a8', emissive: '#ffc94d', emissiveIntensity: 0.1, roughness: 0.4 });
  private readonly flags: THREE.Object3D[] = [];
  // cenario instanciado
  private readonly trunks: THREE.InstancedMesh;
  private readonly roundCrowns: THREE.InstancedMesh;
  private readonly pineLow: THREE.InstancedMesh;
  private readonly pineTop: THREE.InstancedMesh;
  private readonly bushes: THREE.InstancedMesh;
  private readonly smallRocks: THREE.InstancedMesh;
  private readonly flowerHeads: THREE.InstancedMesh;
  private readonly flowerStems: THREE.InstancedMesh;
  private readonly mushCaps: THREE.InstancedMesh;
  private readonly mushStems: THREE.InstancedMesh;
  private readonly tufts: THREE.InstancedMesh;
  private readonly foliageMats: THREE.MeshStandardMaterial[] = [];
  private readonly blobs: THREE.InstancedMesh;
  private scnBase = Number.NaN;
  private items: Item[] = [];
  private markers: { g: THREE.Group; z: number; balloons: THREE.Object3D[] }[] = [];
  private builtFor: unknown = null;
  private trackDecor: THREE.Object3D[] = [];
  private readonly chevMats: THREE.MeshBasicMaterial[] = [];
  private readonly padMat = new THREE.MeshBasicMaterial({ color: WORLD.turbo, transparent: true, opacity: 0.8 });
  private shake = 0;
  private camX = 0;
  private fov = 62;
  private finishBlend = 0;
  private fwTimer = 0;
  private dustT = 0;
  private moteT = 0;
  private lastPhase = '';
  private readonly tmp = new THREE.Object3D();
  private readonly tmpV = new THREE.Vector3();
  private readonly tmpV2 = new THREE.Vector3();
  private readonly cA = new THREE.Color();
  private readonly cB = new THREE.Color();
  private readonly mats = new Map<string, THREE.MeshStandardMaterial>();
  private readonly geos = new Map<string, THREE.BufferGeometry>();
  private readonly lightRight = new THREE.Vector3();
  private readonly lightUp = new THREE.Vector3();
  private readonly lightDir = new THREE.Vector3();

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.fog = new THREE.Fog(WORLD.skyHorizonDay, 70, 250);
    this.scene.add(this.sky.group);

    this.hemi = new THREE.HemisphereLight(WORLD.hemiSkyDay, WORLD.hemiGroundDay, 1.05);
    this.sun = new THREE.DirectionalLight(WORLD.sunDay, 1.9);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -22; sc.right = 22; sc.top = 34; sc.bottom = -34; sc.near = 1; sc.far = 90;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.hemi, this.sun, this.sun.target);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    // ---- chao: gramado em faixas com tufos pintados (tile 10m x 32m)
    this.groundTex = canvasTex(256, 512, (g) => {
      g.fillStyle = WORLD.grassA; g.fillRect(0, 0, 256, 256);
      g.fillStyle = WORLD.grassB; g.fillRect(0, 256, 256, 256);
      for (let i = 0; i < 520; i++) {
        const x = hash(i * 3) * 256, y = hash(i * 3 + 1) * 512;
        g.fillStyle = hash(i * 3 + 2) > 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(20,110,60,0.14)';
        g.beginPath(); g.ellipse(x, y, 2 + hash(i) * 4, 5 + hash(i + 7) * 8, 0, 0, Math.PI * 2); g.fill();
      }
      const fl = ['#fff6a8', '#ffffff', '#ffb3d1'];
      for (let i = 0; i < 26; i++) { g.fillStyle = fl[i % 3] as string; g.beginPath(); g.arc(hash(i * 5 + 1) * 256, hash(i * 5 + 2) * 512, 2.2, 0, Math.PI * 2); g.fill(); }
    });
    this.groundTex.anisotropy = maxAniso;
    this.groundTex.repeat.set(40, 400 / GROUND_TILE_Z);
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ map: this.groundTex, roughness: 1 }));
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    this.scene.add(this.ground);

    // ---- acostamento de terra clara + estrada com zebras nas bordas
    this.shoulder = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH_M + 4.2, 400), new THREE.MeshStandardMaterial({ color: WORLD.shoulder, roughness: 1 }));
    this.shoulder.rotation.x = -Math.PI / 2;
    this.shoulder.receiveShadow = true;
    this.scene.add(this.shoulder);

    this.roadTex = canvasTex(256, 256, (g) => {
      g.fillStyle = WORLD.roadAsphalt; g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 420; i++) {
        g.fillStyle = hash(i) > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.10)';
        g.fillRect(20 + hash(i + 1) * 216, hash(i + 2) * 256, 2 + hash(i + 3) * 3, 2 + hash(i + 4) * 3);
      }
      g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(70, 0, 116, 256);
      g.fillStyle = '#ffffff'; g.fillRect(14, 0, 5, 256); g.fillRect(237, 0, 5, 256);
      g.fillStyle = '#ffd84d';
      g.fillRect(125, 22, 6, 86); g.fillRect(125, 150, 6, 86);
    });
    this.roadTex.anisotropy = maxAniso;
    this.roadTex.repeat.set(1, 400 / ROAD_TILE_Z);
    this.road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH_M + 1.2, 400), new THREE.MeshStandardMaterial({ map: this.roadTex, roughness: 0.92 }));
    this.road.rotation.x = -Math.PI / 2;
    this.road.receiveShadow = true;
    this.scene.add(this.road);

    this.curbTex = canvasTex(32, 64, (g) => {
      g.fillStyle = WORLD.curbRed; g.fillRect(0, 0, 32, 32);
      g.fillStyle = WORLD.curbWhite; g.fillRect(0, 32, 32, 32);
    });
    this.curbTex.repeat.set(1, 400 / CURB_TILE_Z);
    const curbMat = new THREE.MeshStandardMaterial({ map: this.curbTex, roughness: 0.7 });
    for (const sx of [-1, 1]) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.22, 400), curbMat);
      c.position.x = sx * (ROAD_WIDTH_M / 2 + 0.9);
      c.receiveShadow = true;
      this.curbs.push(c);
      this.scene.add(c);
    }

    // ---- cenario instanciado
    const inst = (g: THREE.BufferGeometry, color: string | null, n: number, cast = true, flat = true): THREE.InstancedMesh => {
      const m = new THREE.MeshStandardMaterial({ color: color ?? '#ffffff', roughness: 0.85, flatShading: flat });
      this.foliageMats.push(m);
      const im = new THREE.InstancedMesh(g, m, n);
      im.frustumCulled = false;
      im.castShadow = cast;
      im.count = 0;
      this.scene.add(im);
      return im;
    };
    const per = SCN_N * 4;
    this.trunks = inst(this.geo('trunk', () => new THREE.CylinderGeometry(0.28, 0.42, 2, 7)), '#8a5a3c', per);
    this.roundCrowns = inst(this.geo('crown', () => new THREE.IcosahedronGeometry(1.9, 1)), null, per);
    this.pineLow = inst(this.geo('pineLow', () => new THREE.ConeGeometry(2.1, 3.4, 7)), null, per);
    this.pineTop = inst(this.geo('pineTop', () => new THREE.ConeGeometry(1.5, 2.8, 7)), null, per);
    this.bushes = inst(this.geo('bush', () => new THREE.IcosahedronGeometry(0.8, 1)), null, SCN_N * 2);
    this.smallRocks = inst(this.geo('srock', () => new THREE.DodecahedronGeometry(0.4, 0)), '#aaa6c4', SCN_N * 2);
    this.flowerHeads = inst(this.geo('fhead', () => new THREE.IcosahedronGeometry(0.2, 0)), null, SCN_N * 4, false);
    this.flowerStems = inst(this.geo('fstem', () => new THREE.CylinderGeometry(0.025, 0.03, 0.5, 4)), '#3fa65a', SCN_N * 4, false);
    this.mushCaps = inst(this.geo('mcap', () => new THREE.SphereGeometry(0.36, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2)), null, SCN_N * 2);
    this.mushStems = inst(this.geo('mstem', () => new THREE.CylinderGeometry(0.1, 0.13, 0.3, 6)), '#fff0d6', SCN_N * 2);
    this.tufts = inst(this.geo('tuft', () => new THREE.ConeGeometry(0.13, 0.55, 4)), null, SCN_N * 8, false);
    // flores/cogumelos mantem a cor propria (nao tingem ao entardecer)
    for (const m of [this.flowerHeads, this.mushCaps, this.mushStems, this.flowerStems]) this.foliageMats.splice(this.foliageMats.indexOf(m.material as THREE.MeshStandardMaterial), 1);

    // sombras redondas sob itens flutuantes
    const blobTex = canvasTex(64, 64, (g) => {
      const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      r.addColorStop(0, 'rgba(20,10,40,0.55)'); r.addColorStop(0.6, 'rgba(20,10,40,0.25)'); r.addColorStop(1, 'rgba(20,10,40,0)');
      g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    }, false);
    const bg = new THREE.PlaneGeometry(1, 1); bg.rotateX(-Math.PI / 2);
    this.blobs = new THREE.InstancedMesh(bg, new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }), MAX_BLOBS);
    this.blobs.frustumCulled = false; this.blobs.count = 0; this.blobs.renderOrder = 2;
    this.scene.add(this.blobs);

    // setas do turbo (materiais compartilhados, animados em sequencia)
    for (let i = 0; i < 3; i++) this.chevMats.push(new THREE.MeshBasicMaterial({ color: '#eafff4', transparent: true, opacity: 0.4 }));

    this.castle = this.buildCastle();
    this.scene.add(this.castle);
    this.scene.add(this.particles.points, this.glow.points, this.pulses.group, this.speedLines.lines);

    this.puppets = [0, 1, 2, 3].map((s) => new Puppet(s));
    this.puppets.forEach((p) => this.scene.add(p.group));
  }

  // ---------------- utilidades ----------------
  private mat(color: string, o: { rough?: number; emissive?: string; ei?: number; metal?: number } = {}): THREE.MeshStandardMaterial {
    const key = `${color}|${o.rough ?? 0.7}|${o.emissive ?? ''}|${o.ei ?? 0}|${o.metal ?? 0}`;
    let m = this.mats.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.7, metalness: o.metal ?? 0, flatShading: true });
      if (o.emissive) { m.emissive.set(o.emissive); m.emissiveIntensity = o.ei ?? 1; }
      this.mats.set(key, m);
    }
    return m;
  }

  private geo<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
    let g = this.geos.get(key) as T | undefined;
    if (!g) { g = make(); this.geos.set(key, g); }
    return g;
  }

  private mesh(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, cast = true): THREE.Mesh {
    const me = new THREE.Mesh(g, m);
    me.position.set(x, y, z);
    me.castShadow = cast;
    return me;
  }

  // ---------------- faixa de LARGADA/CHEGADA ----------------
  private sign(text: string, w: number, h: number, c1: string, c2: string): THREE.Mesh {
    const tex = canvasTex(1024, 256, (g) => {
      const gr = g.createLinearGradient(0, 0, 0, 256);
      gr.addColorStop(0, c1); gr.addColorStop(1, c2);
      g.fillStyle = gr; g.fillRect(0, 0, 1024, 256);
      g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(0, 0, 1024, 90);
      for (let i = 0; i < 32; i++) { g.fillStyle = i % 2 ? '#fff' : '#2b2140'; g.fillRect(i * 32, 0, 32, 20); g.fillRect(i * 32, 236, 32, 20); }
      g.font = '900 150px "Arial Black", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineJoin = 'round'; g.lineWidth = 22; g.strokeStyle = '#2b2140';
      g.strokeText(text, 512, 132);
      g.fillStyle = '#ffffff'; g.fillText(text, 512, 132);
      g.fillStyle = '#ffd84d';
      for (const x of [70, 954]) { g.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 18 : 40; const a = (i / 10) * Math.PI * 2 - Math.PI / 2; g.lineTo(x + Math.cos(a) * r, 132 + Math.sin(a) * r); } g.closePath(); g.fill(); }
    }, false);
    const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 });
    const edge = this.mat('#2b2140');
    // faces +z e -z recebem a textura (legivel de ambos os lados)
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.35), [edge, edge, edge, edge, face, face]);
    m.castShadow = true;
    return m;
  }

  private arch(z: number, text: string, c1: string, c2: string, flagColors: string[]): THREE.Group {
    const g = new THREE.Group();
    const stripe = canvasTex(64, 128, (c) => {
      for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#ffffff' : c1; c.fillRect(0, i * 16, 64, 16); }
    });
    stripe.repeat.set(2, 1);
    const postMat = new THREE.MeshStandardMaterial({ map: stripe, roughness: 0.6 });
    const half = ROAD_WIDTH_M / 2 + 1.5;
    for (const sx of [-1, 1]) {
      const post = this.mesh(new THREE.CylinderGeometry(0.42, 0.5, 6.6, 14), postMat, sx * half, 3.3, 0);
      const ball = this.mesh(new THREE.SphereGeometry(0.62, 14, 10), this.mat('#ffd84d', { rough: 0.3, metal: 0.3 }), sx * half, 6.9, 0);
      const base = this.mesh(new THREE.CylinderGeometry(0.8, 0.9, 0.35, 14), this.mat('#f4f0ff'), sx * half, 0.17, 0);
      g.add(post, ball, base);
    }
    const banner = this.sign(text, half * 2 + 0.6, 2.4, c1, c2);
    banner.position.set(0, 6.0, 0);
    g.add(banner);
    // bandeirinhas pendentes sob a faixa
    const bunting: THREE.Object3D[] = [];
    const n = 16;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const x = -half + t * half * 2;
      const tri = this.mesh(this.geo('bunt', () => new THREE.ConeGeometry(0.28, 0.6, 3)), this.mat(flagColors[i % flagColors.length] as string), x, 4.55 - Math.sin(t * Math.PI) * 0.35, -0.2, false);
      tri.rotation.x = Math.PI; tri.rotation.y = 0.6;
      bunting.push(tri); g.add(tri);
    }
    g.userData.bunting = bunting;
    g.position.z = z;
    return g;
  }

  private checker(z: number, rows: number): THREE.Mesh {
    const tex = canvasTex(256, 32 * rows, (c) => {
      for (let r = 0; r < rows; r++) for (let i = 0; i < 16; i++) { c.fillStyle = (i + r) % 2 ? '#ffffff' : '#2b2140'; c.fillRect(i * 16, r * 32, 16, 32); }
    }, false);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH_M + 1.2, 0.6 * rows), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.92 }));
    m.rotation.x = -Math.PI / 2; m.position.set(0, 0.04, z);
    return m;
  }

  // ---------------- castelo ----------------
  private buildCastle(): THREE.Group {
    const g = new THREE.Group();
    const stone = this.mat('#fff1dc', { rough: 0.85 });
    const stone2 = this.mat('#ffe0ea', { rough: 0.85 });
    const trim = this.mat('#ffd84d', { rough: 0.3, metal: 0.4 });
    const door = this.mat('#7a4aa8');
    const roofCols = [...SLOT_COLORS];
    const add = (...o: THREE.Object3D[]) => o.forEach((x) => g.add(x));

    add(this.mesh(new THREE.BoxGeometry(36, 11, 4), stone, 0, 5.5, 0));
    add(this.mesh(new THREE.BoxGeometry(15, 22, 9), stone2, 0, 11, 5.5));
    const keepRoof = this.mesh(new THREE.ConeGeometry(11, 10, 4), this.mat('#ff5d73'), 0, 27, 5.5);
    keepRoof.rotation.y = Math.PI / 4; add(keepRoof);
    // ameias da muralha
    const cren = new THREE.InstancedMesh(this.geo('cren', () => new THREE.BoxGeometry(1.5, 1.4, 1.2)), stone, 15);
    for (let i = 0; i < 15; i++) { this.tmp.position.set(-17 + i * 2.43, 11.7, -1.6); this.tmp.rotation.set(0, 0, 0); this.tmp.scale.setScalar(1); this.tmp.updateMatrix(); cren.setMatrixAt(i, this.tmp.matrix); }
    cren.castShadow = true; add(cren);
    // portao em arco
    const shape = new THREE.Shape();
    shape.moveTo(-3, 0); shape.lineTo(-3, 5.5); shape.absarc(0, 5.5, 3, Math.PI, 0, true); shape.lineTo(3, 0); shape.lineTo(-3, 0);
    const gate = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.6, bevelEnabled: false }), door);
    gate.position.set(0, 0, -2.3); add(gate);
    const frame = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.3, bevelEnabled: false }), trim);
    frame.scale.set(1.14, 1.06, 1); frame.position.set(0, -0.05, -2.18); add(frame);
    for (const sx of [-1, 1]) { const w = this.mesh(this.geo('win', () => new THREE.BoxGeometry(1.2, 2.2, 0.3)), this.windowMat, sx * 9, 7, -2.1, false); add(w); }
    for (const sy of [-1, 1]) { const w = this.mesh(this.geo('win2', () => new THREE.BoxGeometry(1.4, 2.6, 0.3)), this.windowMat, sy * 3, 15, 1.1, false); add(w); }
    add(this.mesh(this.geo('keepwin', () => new THREE.BoxGeometry(2.2, 3.2, 0.3)), this.windowMat, 0, 19, 0.95, false));
    // torres com telhados coloridos e bandeiras
    [-17, -9, 9, 17].forEach((sx, i) => {
      const h = i === 0 || i === 3 ? 21 : 16;
      const col = roofCols[i % 4] as string;
      const body = this.mesh(new THREE.CylinderGeometry(2.8, 3.1, h, 14), i % 2 ? stone2 : stone, sx, h / 2, 0);
      const collar = this.mesh(new THREE.CylinderGeometry(3.4, 3.4, 0.7, 14), trim, sx, h, 0);
      const cap = this.mesh(new THREE.ConeGeometry(3.7, 6.4, 14), this.mat(col), sx, h + 3.5, 0);
      const win = this.mesh(this.geo('twin', () => new THREE.BoxGeometry(1, 1.8, 0.3)), this.windowMat, sx, h * 0.62, -3, false);
      const pole = this.mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.4, 5), this.mat('#f4f0ff'), sx, h + 8.4, 0, false);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.4), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide }));
      flag.position.set(sx + 1.2, h + 9.4, 0);
      this.flags.push(flag);
      add(body, collar, cap, win, pole, flag);
    });
    return g;
  }

  // ---------------- entidades da pista ----------------
  private buildEntity(e: Entity): Item {
    const w = Math.max(0.2, (e.x1 - e.x0) * ROAD_WIDTH_M * 0.92);
    const g = new THREE.Group();
    const item: Item = { e, obj: g, pickup: PICKUPS.has(e.kind), baseY: (e.yMin + e.yMax) / 2, spin: 0 };
    const add = (...o: THREE.Object3D[]) => o.forEach((x) => g.add(x));
    switch (e.kind) {
      case 'rock': {
        const s = Math.max(1, w / 1.0);
        const body = this.mesh(this.geo('rock', () => new THREE.IcosahedronGeometry(0.62, 0)), this.mat('#9c98c0', { rough: 0.9 }), 0, 0.38, 0);
        body.scale.set(s, 0.9, 1.15);
        const side = this.mesh(this.geo('rock2', () => new THREE.DodecahedronGeometry(0.34, 0)), this.mat('#8a86ad', { rough: 0.9 }), s * 0.5, 0.2, 0.35);
        const moss = this.mesh(this.geo('moss', () => new THREE.SphereGeometry(0.4, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2)), this.mat('#5fcf6a'), -s * 0.12, 0.62, 0.05);
        moss.scale.set(Math.max(1, s * 0.7), 0.5, 0.9);
        add(body, side, moss);
        break;
      }
      case 'log': {
        const bark = this.mesh(this.geo('logcyl', () => new THREE.CylinderGeometry(0.3, 0.3, 1, 14)), this.mat('#a86d40'), 0, 0.3, 0);
        bark.rotation.z = Math.PI / 2; bark.scale.set(1, w, 1);
        add(bark);
        for (const sx of [-1, 1]) {
          const cap = this.mesh(this.geo('logcap', () => new THREE.CylinderGeometry(0.27, 0.27, 0.05, 14)), this.mat('#f0cf9a'), sx * (w / 2 + 0.01), 0.3, 0, false);
          cap.rotation.z = Math.PI / 2;
          const ring = this.mesh(this.geo('logring', () => new THREE.TorusGeometry(0.16, 0.02, 4, 12)), this.mat('#b98650'), sx * (w / 2 + 0.04), 0.3, 0, false);
          ring.rotation.y = Math.PI / 2;
          add(cap, ring);
          const band = this.mesh(this.geo('logband', () => new THREE.CylinderGeometry(0.325, 0.325, 0.12, 14)), this.mat('#7d4b2a'), sx * w * 0.28, 0.3, 0);
          band.rotation.z = Math.PI / 2; add(band);
        }
        add(this.mesh(this.geo('leaf', () => new THREE.SphereGeometry(0.16, 6, 4)), this.mat('#5fcf6a'), w * 0.12, 0.62, 0.05, false));
        break;
      }
      case 'branch': {
        // passagem baixa: tronco suspenso com folhagem; a crianca agacha por baixo
        for (const sx of [-1, 1]) add(this.mesh(this.geo('bpost', () => new THREE.CylinderGeometry(0.17, 0.22, 2.6, 8)), this.mat('#8a5a3c'), sx * (w / 2 - 0.1), 1.3, 0));
        const beam = this.mesh(this.geo('bbeam', () => new THREE.BoxGeometry(1, 0.42, 0.55)), this.mat('#a86d40'), 0, 0.98, 0);
        beam.scale.x = w;
        const warn = this.geo('bwarn', () => new THREE.BoxGeometry(0.5, 0.44, 0.58));
        const n = Math.max(2, Math.round(w / 1.0));
        for (let i = 0; i < n; i++) add(this.mesh(warn, this.mat(i % 2 ? '#ffd84d' : '#2b2140'), -w / 2 + (i + 0.5) * (w / n), 0.98, 0, false));
        const tops = Math.max(2, Math.round(w / 0.9));
        for (let i = 0; i < tops; i++) {
          const l = this.mesh(this.geo('bleaf', () => new THREE.IcosahedronGeometry(0.55, 0)), this.mat(i % 2 ? '#3cb56a' : '#58c566'), -w / 2 + (i + 0.5) * (w / tops), 1.85 + (i % 2) * 0.15, 0);
          l.scale.set(1.1, 0.85, 1);
          add(l);
        }
        break;
      }
      case 'fence': {
        const planks = Math.max(2, Math.round(w / 0.55));
        const pw = (w / planks) * 0.82;
        for (let i = 0; i < planks; i++) {
          const x = -w / 2 + (i + 0.5) * (w / planks);
          const col = i % 2 ? '#ff9f43' : '#ffc857';
          const p = this.mesh(this.geo(`plank${pw.toFixed(2)}`, () => new THREE.BoxGeometry(pw, 2.0, 0.22)), this.mat(col), x, 1.0, 0);
          const tip = this.mesh(this.geo(`tip${pw.toFixed(2)}`, () => new THREE.ConeGeometry(pw * 0.72, 0.5, 4)), this.mat(col), x, 2.25, 0);
          tip.rotation.y = Math.PI / 4;
          add(p, tip);
        }
        for (const y of [0.55, 1.5]) {
          const r = this.mesh(this.geo('rail', () => new THREE.BoxGeometry(1, 0.2, 0.3)), this.mat('#e0453a'), 0, y, -0.02);
          r.scale.x = w + 0.2; add(r);
        }
        for (const sx of [-1, 1]) add(this.mesh(this.geo('fpost', () => new THREE.BoxGeometry(0.3, 2.4, 0.34)), this.mat('#b9772f'), sx * (w / 2 + 0.05), 1.2, 0));
        break;
      }
      case 'mud': {
        const mud = this.mat('#6b4423', { rough: 0.22 });
        const blobs: [number, number, number, number][] = [[0, 0, 1, 1], [-0.3, 0.25, 0.55, 0.7], [0.32, -0.2, 0.5, 0.65], [0.0, 0.35, 0.4, 0.5]];
        for (const [x, z, sx, sz] of blobs) {
          const m = this.mesh(this.geo('mud', () => new THREE.CylinderGeometry(0.5, 0.5, 0.07, 22)), mud, x * w * 0.5, 0.04, z * 1.4, false);
          m.scale.set(w * sx, 1, 3.0 * sz); add(m);
        }
        const rim = this.mesh(this.geo('mudrim', () => new THREE.TorusGeometry(0.5, 0.025, 4, 22)), this.mat('#8d5d33'), 0, 0.08, 0, false);
        rim.rotation.x = Math.PI / 2; rim.scale.set(w, 3.0, 1); add(rim);
        for (let i = 0; i < 6; i++) add(this.mesh(this.geo('bub', () => new THREE.SphereGeometry(0.1, 6, 4)), this.mat('#a5753f', { rough: 0.1 }), (hash(e.id + i) - 0.5) * w * 0.7, 0.1, (hash(e.id * 3 + i) - 0.5) * 2.2, false));
        break;
      }
      case 'coin': {
        const core = new THREE.Group();
        const gold = this.mat('#ffc400', { rough: 0.25, metal: 0.55, emissive: '#ff9a00', ei: 0.55 });
        const face = this.mat('#ffe066', { rough: 0.2, metal: 0.4, emissive: '#ffb800', ei: 0.6 });
        const disc = this.mesh(this.geo('coin', () => new THREE.CylinderGeometry(0.42, 0.42, 0.1, 22)), gold, 0, 0, 0, false);
        const rim = this.mesh(this.geo('coinrim', () => new THREE.TorusGeometry(0.4, 0.06, 6, 22)), face, 0, 0, 0, false);
        const inner = this.mesh(this.geo('coininner', () => new THREE.CylinderGeometry(0.27, 0.27, 0.13, 16)), face, 0, 0, 0, false);
        const out = this.mesh(this.geo('coinout', () => new THREE.CylinderGeometry(0.5, 0.5, 0.06, 22)), this.mat('#b36a00'), 0, 0, 0, false);
        rim.rotation.x = Math.PI / 2;
        for (const m of [disc, inner, out]) m.rotation.x = 0;
        const holder = new THREE.Group(); holder.add(disc, rim, inner, out); holder.rotation.x = Math.PI / 2;
        core.add(holder);
        add(core);
        item.core = core; item.spin = 3.2;
        break;
      }
      case 'heart': {
        const s = new THREE.Shape();
        s.moveTo(0, 0.25); s.bezierCurveTo(0, 0.4, -0.3, 0.5, -0.4, 0.3); s.bezierCurveTo(-0.5, 0.05, -0.2, -0.1, 0, -0.3);
        s.bezierCurveTo(0.2, -0.1, 0.5, 0.05, 0.4, 0.3); s.bezierCurveTo(0.3, 0.5, 0, 0.4, 0, 0.25);
        const hg = this.geo('heart', () => { const x = new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.06, bevelSegments: 3 }); x.center(); return x; });
        const core = new THREE.Group();
        const m = this.mesh(hg, this.mat(ITEM_COLORS.heart.core, { rough: 0.3, emissive: '#b00033', ei: 0.6 }), 0, 0, 0, false);
        m.scale.setScalar(1.5);
        const shine = this.mesh(this.geo('shine', () => new THREE.SphereGeometry(0.06, 6, 4)), new THREE.MeshBasicMaterial({ color: '#ffffff' }), -0.2, 0.22, 0.3, false);
        shine.scale.set(1.2, 1.8, 0.6);
        core.add(m, shine); add(core);
        item.core = core; item.spin = 2.4;
        break;
      }
      case 'star': {
        const sg = this.geo('star', () => {
          const s = new THREE.Shape();
          for (let i = 0; i < 10; i++) {
            const r = i % 2 ? 0.22 : 0.5; const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
            if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r); else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
          }
          const x = new THREE.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 2 });
          x.center(); return x;
        });
        const core = new THREE.Group();
        core.add(this.mesh(sg, this.mat('#ffe14d', { rough: 0.3, metal: 0.2, emissive: '#ffb300', ei: 0.8 }), 0, 0, 0, false));
        (core.children[0] as THREE.Object3D).scale.setScalar(1.6);
        add(core);
        item.core = core; item.spin = 2.8;
        break;
      }
      case 'turbo': {
        const pad = new THREE.Mesh(this.geo('pad', () => new THREE.PlaneGeometry(1, 1)), this.padMat);
        pad.scale.set(w, 2.6, 1); pad.rotation.x = -Math.PI / 2; pad.position.y = 0.05;
        const edge = new THREE.Mesh(this.geo('padedge', () => new THREE.PlaneGeometry(1, 1)), new THREE.MeshBasicMaterial({ color: '#0a9b5a' }));
        edge.scale.set(w + 0.3, 2.9, 1); edge.rotation.x = -Math.PI / 2; edge.position.y = 0.045;
        add(edge, pad);
        const cg = this.geo('chev', () => {
          const sh = new THREE.Shape();
          sh.moveTo(-0.55, -0.3); sh.lineTo(0, 0.25); sh.lineTo(0.55, -0.3); sh.lineTo(0.55, -0.62); sh.lineTo(0, -0.07); sh.lineTo(-0.55, -0.62); sh.closePath();
          return new THREE.ShapeGeometry(sh);
        });
        const cols = Math.max(1, Math.round(w / 1.6));
        for (let c = 0; c < cols; c++) {
          for (let i = 0; i < 3; i++) {
            const a = new THREE.Mesh(cg, this.chevMats[i] as THREE.MeshBasicMaterial);
            a.rotation.x = -Math.PI / 2; a.position.set(-w / 2 + (c + 0.5) * (w / cols), 0.07, -0.9 + i * 0.85);
            add(a);
          }
        }
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: WORLD.turbo, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
        glow.scale.set(w * 1.4, 2.2, 1); glow.position.y = 0.5; add(glow);
        break;
      }
      default: break;
    }
    if (item.pickup) {
      const c = ITEM_COLORS[e.kind as 'coin' | 'heart' | 'star'];
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: c.glow, transparent: true, opacity: e.kind === 'coin' ? 0.55 : 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
      halo.renderOrder = 3;
      item.halo = halo;
      g.add(halo);
      // item no alto: feixe de luz ate o chao + anel pulsante marcam a altura, que de longe nao se percebe
      if (item.baseY > 0.7) {
        const beamMat = new THREE.MeshBasicMaterial({ color: c.glow, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending });
        const beam = new THREE.Mesh(this.geo('beam', () => new THREE.CylinderGeometry(0.07, 0.07, 1, 8, 1, true)), beamMat);
        beam.scale.y = item.baseY; beam.position.y = -item.baseY / 2; beam.renderOrder = 2;
        const ringMat = new THREE.MeshBasicMaterial({ color: c.glow, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
        const ring = new THREE.Mesh(this.geo('airring', () => new THREE.RingGeometry(0.34, 0.5, 28)), ringMat);
        ring.rotation.x = -Math.PI / 2; ring.position.y = -item.baseY + 0.05; ring.renderOrder = 2;
        item.airRing = ring;
        g.add(beam, ring);
      }
    }
    g.position.set(toWorldX((e.x0 + e.x1) / 2), item.pickup ? item.baseY : 0, e.z);
    g.visible = false;
    return item;
  }

  /** (Re)constroi os objetos da pista quando a pista muda (nova rodada). */
  private ensureTrack(sim: GameSim): void {
    if (this.builtFor === sim.track) return;
    for (const { obj } of this.items) this.scene.remove(obj);
    for (const o of this.trackDecor) this.scene.remove(o);
    this.trackDecor = [];
    this.markers = [];
    this.items = sim.track.entities.map((e) => this.buildEntity(e));
    for (const { obj } of this.items) this.scene.add(obj);
    this.builtFor = sim.track;
    const len = sim.track.config.length;
    const start = this.arch(0, 'LARGADA', '#3da5ff', '#1d6fd1', ['#ff5d73', '#ffc933', '#4cd97b', '#c77dff']);
    const finish = this.arch(len, 'CHEGADA', '#ff5d73', '#c92a4b', ['#ffc933', '#3da5ff', '#4cd97b', '#ffffff']);
    const carpet = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 36), new THREE.MeshStandardMaterial({ color: '#d8435f', roughness: 0.9 }));
    carpet.rotation.x = -Math.PI / 2; carpet.position.set(0, 0.03, len + 20);
    const trimL = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 36), new THREE.MeshBasicMaterial({ color: '#ffd84d' }));
    trimL.rotation.x = -Math.PI / 2;
    const trimR = trimL.clone(); trimL.position.set(2.85, 0.04, len + 20); trimR.position.set(-2.85, 0.04, len + 20);
    const lines = [this.checker(0, 2), this.checker(len, 3)];
    // postes de balao a cada 100 m
    const balls = ['#ff5d73', '#3da5ff', '#ffc933', '#4cd97b', '#c77dff'];
    for (let z = 100; z < len - 30; z += 100) {
      for (const sx of [-1, 1]) {
        const g = new THREE.Group();
        g.add(this.mesh(new THREE.CylinderGeometry(0.07, 0.09, 3.6, 6), this.mat('#f4f0ff'), 0, 1.8, 0, false));
        const bl: THREE.Object3D[] = [];
        for (let i = 0; i < 3; i++) {
          const b = this.mesh(this.geo('balloon', () => new THREE.SphereGeometry(0.42, 10, 8)), this.mat(balls[(z / 100 + i + (sx > 0 ? 2 : 0)) % balls.length] as string, { rough: 0.25 }), (i - 1) * 0.55, 4.0 + (i % 2) * 0.35, 0, false);
          b.scale.set(1, 1.2, 1); bl.push(b); g.add(b);
        }
        g.position.set(sx * (ROAD_WIDTH_M / 2 + 2.6), 0, z);
        this.scene.add(g);
        this.trackDecor.push(g);
        this.markers.push({ g, z, balloons: bl });
      }
    }
    for (const o of [start, finish, carpet, trimL, trimR, ...lines]) { this.scene.add(o); this.trackDecor.push(o); }
    this.finishArch = finish;
    this.startArch = start;
    this.castle.position.set(0, 0, len + 42);
  }
  private finishArch: THREE.Group | null = null;
  private startArch: THREE.Group | null = null;

  // ---------------- eventos visuais ----------------
  onEvent(e: SimEvent, sim: GameSim): void {
    const p = 'slot' in e ? sim.players[e.slot] : undefined;
    const at = (y = 1): THREE.Vector3 => this.tmpV.set(p ? toWorldX(p.x) : 0, (p?.y ?? 0) + y, sim.dist);
    const pc = this.particles, gl = this.glow, pu = this.pulses;
    switch (e.type) {
      case 'hit':
        this.shake = 0.7;
        gl.emit(at(0.9), '#ff7a59', { count: 22, speed: 5, up: 3, size: 0.4, life: 0.7 });
        gl.emit(at(1.5), '#ffe14d', { count: 7, speed: 2.5, up: 4, size: 0.5, life: 1.0, shape: 'star' });
        pu.ring(at(0.9), '#ff5d73', 3.2, 0.45); pu.flash(at(0.9), '#ff8a70', 2.6, 0.25);
        break;
      case 'splash':
        pc.emit(at(0.15), '#7a5230', { count: 22, speed: 3.2, up: 5, size: 0.3, life: 0.8, shape: 'dot' });
        pu.groundRing(at(0.05), '#c99a63', 3.4, 0.55);
        break;
      case 'coin':
        gl.emit(at(1), '#ffd84d', { count: 8, speed: 2.8, up: 2.5, size: 0.42, life: 0.7, shape: 'star' });
        gl.emit(at(1), '#fff2a8', { count: 6, speed: 1.6, up: 1.5, size: 0.3, life: 0.5 });
        pu.ring(at(1), '#ffd84d', 2.2, 0.4); pu.flash(at(1), '#fff2a8', 1.6, 0.22);
        break;
      case 'heart':
        gl.emit(at(1), '#ff6f9a', { count: 14, speed: 3, up: 3, size: 0.5, life: 0.9, shape: 'star' });
        pu.ring(at(1), '#ff4d7a', 3, 0.55); pu.flash(at(1), '#ff9ab8', 2.4, 0.3);
        break;
      case 'star':
        gl.emit(at(1), '#ffe14d', { count: 24, speed: 4.5, up: 4, size: 0.55, life: 1.0, shape: 'star' });
        gl.emit(at(1), '#ffffff', { count: 10, speed: 2.5, up: 2, size: 0.4, life: 0.6 });
        pu.ring(at(1), '#ffe14d', 4, 0.6); pu.ring(at(1), '#ffffff', 2.4, 0.4); pu.flash(at(1), '#fff08a', 3.2, 0.35);
        break;
      case 'land':
        pc.emit(at(0.08), '#e8e0c8', { count: 8, speed: 1.8, up: 0.8, size: 0.28, life: 0.5, gravity: 2, shape: 'dot' });
        pu.groundRing(at(0.05), '#ffffff', 1.9, 0.4);
        break;
      case 'jump':
        pc.emit(at(0.08), '#ffffff', { count: 6, speed: 1.5, up: 0.6, size: 0.24, life: 0.45, gravity: 2, shape: 'dot' });
        break;
      case 'down':
        gl.emit(at(1), '#b8b0d6', { count: 8, speed: 1.6, up: 2, size: 0.45, life: 1.0, shape: 'star' });
        break;
      case 'revive':
        gl.emit(at(1), '#9be564', { count: 26, speed: 3.2, up: 3, size: 0.45, life: 0.9, shape: 'star' });
        pu.ring(at(1), '#9be564', 3.4, 0.6); pu.flash(at(1), '#d4ffa8', 2.6, 0.3);
        break;
      case 'turbo':
        this.shake = 0.25;
        pu.flash(this.tmpV.set(0, 1.4, sim.dist + 1), WORLD.turbo, 6, 0.4);
        break;
      case 'start':
        pc.confetti(this.tmpV.set(0, 0, sim.dist + 4), 70);
        break;
      case 'teamBonus':
        pc.confetti(this.tmpV.set(0, 0, sim.dist + 12), 120);
        pu.flash(this.tmpV.set(0, 2, sim.dist + 8), '#ffd84d', 7, 0.4);
        break;
      case 'finish':
        pc.confetti(this.tmpV.set(0, 0, sim.dist + 8), 420);
        this.fwTimer = 0;
        break;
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
    const dusk = smooth(0.12, 0.95, prog);
    const camZ = dist - 7.5;

    // ceu, neblina e luz: dia -> entardecer
    this.sky.update(this.camera.position, dusk, time);
    (this.scene.fog as THREE.Fog).color.copy(this.sky.horizon);
    this.hemi.color.set(WORLD.hemiSkyDay).lerp(this.cA.set(WORLD.hemiSkyDusk), dusk);
    this.hemi.groundColor.set(WORLD.hemiGroundDay).lerp(this.cB.set(WORLD.hemiGroundDusk), dusk);
    this.hemi.intensity = 1.05 - 0.2 * dusk;
    this.sun.color.set(WORLD.sunDay).lerp(this.cA.set(WORLD.sunDusk), dusk);
    this.sun.intensity = 1.9 - 0.45 * dusk;
    this.updateShadowLight(dist, dusk);
    this.cA.set('#ffffff').lerp(this.cB.set('#ffcfa0'), dusk * 0.7);
    for (const m of this.foliageMats) m.color.copy(this.cA);
    this.windowMat.emissiveIntensity = 0.1 + 1.6 * smooth(0.5, 1, dusk);

    // chao e estrada acompanham a camera; texturas rolam para simular o movimento
    const planeZ = camZ + 150;
    this.ground.position.set(0, 0, planeZ);
    this.shoulder.position.set(0, 0.006, planeZ);
    this.road.position.set(0, 0.012, planeZ);
    for (const c of this.curbs) c.position.z = planeZ;
    this.curbs[0]?.position.setY(0.1); this.curbs[1]?.position.setY(0.1);
    this.groundTex.offset.y = -((planeZ / GROUND_TILE_Z) % 1);
    this.roadTex.offset.y = -((planeZ / ROAD_TILE_Z) % 1);
    this.curbTex.offset.y = -((planeZ / CURB_TILE_Z) % 1);

    this.updateScenery(dist, dusk);
    this.updateItems(sim, time, dt);
    this.updateDecor(time, dist, dusk);

    // jogadores
    const running = sim.phase === 'running';
    this.puppets.forEach((pp, i) => {
      const p = sim.players[i];
      if (!p) return;
      const frame = frames[i];
      pp.apply(p, frame?.person ?? null, flipX, time + i * 0.7, running, p.joined, frame?.gesture.relHip ?? 0);
      pp.group.position.set(toWorldX(p.x), p.y, dist - i * 0.35);
    });
    this.dustT -= dt;
    if (running && this.dustT <= 0) {
      this.dustT = 0.09;
      for (let i = 0; i < 4; i++) {
        const p = sim.players[i];
        if (!p || !p.joined || p.away || p.y > 0.05) continue;
        this.tmpV2.set(toWorldX(p.x) + (Math.random() - 0.5) * 0.3, 0.08, dist - i * 0.35 - 0.2);
        this.particles.emit(this.tmpV2, '#efe6cf', { count: 1, speed: 0.5, up: 0.5, size: 0.22, life: 0.45, gravity: 0.5, shape: 'dot' });
      }
    }

    // vagalumes/polen ambiente (vagalumes ao entardecer)
    this.moteT -= dt;
    if (this.moteT <= 0) {
      this.moteT = 0.09;
      this.tmpV2.set((Math.random() - 0.5) * 22, 0.4 + Math.random() * 2.6, dist + 4 + Math.random() * 40);
      this.glow.emit(this.tmpV2, dusk > 0.5 ? '#d8ff7a' : '#ffffff', { count: 1, speed: 0.25, up: 0.15, size: 0.1 + 0.18 * dusk, life: 3, gravity: -0.05 });
    }

    // fogos de artificio apos a chegada
    if (sim.phase === 'finished') {
      this.fwTimer -= dt;
      if (this.fwTimer <= 0 && sim.phaseTime < 7) {
        this.fwTimer = 0.28 + Math.random() * 0.25;
        const cz = this.castle.position.z;
        this.tmpV2.set((Math.random() - 0.5) * 36, 16 + Math.random() * 16, cz - 6 - Math.random() * 6);
        const cols = ['#ff5d73', '#3da5ff', '#ffc933', '#4cd97b', '#c77dff', '#ffffff'];
        const col = cols[Math.floor(Math.random() * cols.length)] as string;
        this.glow.emit(this.tmpV2, col, { count: 34, speed: 7, size: 0.6, life: 1.4, gravity: 3, sphere: true, shape: 'glow' });
        this.pulses.flash(this.tmpV2, col, 7, 0.35);
      }
    }
    this.finishBlend += ((sim.phase === 'finished' ? 1 : 0) - this.finishBlend) * Math.min(1, dt * 1.6);
    if (sim.phase !== this.lastPhase) this.lastPhase = sim.phase;

    // camera
    const fb = this.finishBlend;
    const joined = sim.activePlayers.filter((p) => !p.away);
    const targetX = joined.length ? joined.reduce((a, p) => a + toWorldX(p.x), 0) / joined.length : 0;
    const prevCam = this.camX;
    this.camX += (targetX * 0.35 - this.camX) * Math.min(1, dt * 3);
    this.shake = Math.max(0, this.shake - dt * 2.5);
    const sh = this.shake * this.shake * 0.5;
    const bob = running ? Math.sin(time * 9) * 0.035 : 0;
    this.camera.position.set(this.camX * (1 - fb) + (Math.random() - 0.5) * sh, 3.4 + 2.2 * fb + bob + (Math.random() - 0.5) * sh, camZ - 2 * fb);
    this.camera.lookAt(this.camX * 0.4 * (1 - fb), 1.3 + 4.5 * fb, dist + 12 + 24 * fb);
    const lean = Math.max(-0.05, Math.min(0.05, -(this.camX - prevCam) * 2.2));
    this.camera.rotateZ(lean * (1 - fb));
    const targetFov = 62 + (sim.turboT > 0 ? 12 : 0) - 4 * fb;
    this.fov += (targetFov - this.fov) * Math.min(1, dt * 5);
    if (Math.abs(this.camera.fov - this.fov) > 0.01) { this.camera.fov = this.fov; this.camera.updateProjectionMatrix(); }

    this.speedLines.update(dt, sim.turboT > 0 && running ? 1 : 0, this.camera.position, sim.speed);

    const hpx = this.renderer.domElement.height;
    this.particles.setView(hpx, this.fov);
    this.glow.setView(hpx, this.fov);
    this.particles.update(dt);
    this.glow.update(dt);
    this.pulses.update(dt);
    this.renderer.render(this.scene, this.camera);
  }

  /** Luz do sol: baixa e quente ao entardecer; frustum de sombra acompanha o jogador sem tremer (snap ao texel). */
  private updateShadowLight(dist: number, dusk: number): void {
    this.lightDir.set(-8 - 7 * dusk, 15 - 8 * dusk, -6 + 2 * dusk).normalize();
    this.lightRight.set(0, 1, 0).cross(this.lightDir).normalize();
    this.lightUp.copy(this.lightDir).cross(this.lightRight).normalize();
    const texel = 44 / 2048;
    const c = this.tmpV.set(0, 0, dist + 10);
    const a = Math.round(c.dot(this.lightRight) / texel) * texel;
    const b = Math.round(c.dot(this.lightUp) / texel) * texel;
    const d = c.dot(this.lightDir);
    c.copy(this.lightRight).multiplyScalar(a).addScaledVector(this.lightUp, b).addScaledVector(this.lightDir, d);
    this.sun.target.position.copy(c);
    this.sun.position.copy(c).addScaledVector(this.lightDir, 45);
    this.sun.target.updateMatrixWorld();
  }

  private place(m: THREE.InstancedMesh, i: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0): void {
    const t = this.tmp;
    t.position.set(x, y, z); t.scale.set(sx, sy, sz); t.rotation.set(0, ry, 0); t.updateMatrix();
    m.setMatrixAt(i, t.matrix);
  }

  private updateScenery(dist: number, dusk: number): void {
    // tons quentes extras nas colunas do cenario sao feitos via foliageMats; aqui so reposicionamos ao mudar de celula
    void dusk;
    const base = Math.floor((dist - 30) / SCN_SP);
    if (base === this.scnBase) return;
    this.scnBase = base;
    let nt = 0, nr = 0, np = 0, nb = 0, nk = 0, nf = 0, nm = 0, nu = 0;
    const crownCols = ['#3fbf6a', '#2fa85a', '#5ed36e', '#34b36b', '#ff9ebd', '#ffb347'];
    const pineCols = ['#2a9d6f', '#23885f', '#35ad7a'];
    const bushCols = ['#4cc46b', '#3aae5c', '#6ad37a'];
    const flowerCols = ['#ff8fab', '#ffd166', '#b388ff', '#ffffff', '#ff6b6b'];
    const mushCols = ['#ff4f5e', '#ff9a3c', '#c77dff'];
    const tuftCols = ['#8be87a', '#5fcf6a', '#a6f28f'];
    const c = new THREE.Color();
    const edge = ROAD_WIDTH_M / 2;
    for (let i = 0; i < SCN_N; i++) {
      const k = base + i;
      const z = k * SCN_SP;
      for (const side of [-1, 1]) {
        const sd = side > 0 ? 1 : 0;
        for (let row = 0; row < 2; row++) {
          const r1 = hash(k * 4 + sd * 2 + row), r2 = hash(k * 5 + sd + row * 7 + 3), r3 = hash(k * 11 + sd * 3 + row);
          const lateral = side * (row === 0 ? edge + 4.6 + r1 * 5 : edge + 11 + r1 * 28);
          const s = (row === 0 ? 0.55 : 0.8) + r2 * (row === 0 ? 0.5 : 0.9);
          const tz = z + (r2 - 0.5) * SCN_SP;
          this.place(this.trunks, nt++, lateral, s, tz, s, s, s);
          if (r3 < 0.62) {
            this.place(this.roundCrowns, nr, lateral, s * 3.9, tz, s, s * 0.95, s, r1 * 6);
            this.roundCrowns.setColorAt(nr, c.set(crownCols[Math.floor(r2 * crownCols.length * 0.999)] as string));
            nr++;
          } else {
            this.place(this.pineLow, np, lateral, s * 3.5, tz, s, s, s);
            this.place(this.pineTop, np, lateral, s * 5.9, tz, s, s, s);
            const pc = pineCols[Math.floor(r2 * 2.99)] as string;
            this.pineLow.setColorAt(np, c.set(pc)); this.pineTop.setColorAt(np, c.set(pc));
            np++;
          }
        }
        // arbusto, pedrinha, cogumelo, flores, tufos junto a estrada
        const b1 = hash(k * 17 + sd), b2 = hash(k * 19 + sd + 4);
        this.place(this.bushes, nb, side * (edge + 1.9 + b1 * 3), 0.35, z + b2 * SCN_SP, 1 + b2 * 0.6, 0.8, 1 + b1 * 0.5, b1 * 6);
        this.bushes.setColorAt(nb++, c.set(bushCols[Math.floor(b1 * 2.99)] as string));
        if (b1 > 0.45) this.place(this.smallRocks, nk++, side * (edge + 1.5 + b2 * 4), 0.15, z + b1 * SCN_SP, 1 + b2, 0.7, 1 + b1, b2 * 5);
        if (b2 > 0.4) {
          const mx = side * (edge + 1.3 + b1 * 3.5), mz = z + b2 * SCN_SP * 0.9, ms = 0.9 + b1 * 0.8;
          this.place(this.mushStems, nm, mx, 0.15 * ms, mz, ms, ms, ms);
          this.place(this.mushCaps, nm, mx, 0.28 * ms, mz, ms, ms, ms);
          this.mushCaps.setColorAt(nm++, c.set(mushCols[Math.floor(b1 * 2.99)] as string));
        }
        for (let f = 0; f < 2; f++) {
          const fr = hash(k * 23 + sd * 5 + f);
          const fx = side * (edge + 1.0 + hash(k * 29 + f + sd) * 4.5), fz = z + hash(k * 31 + f) * SCN_SP;
          const fs = 0.8 + fr * 0.8;
          this.place(this.flowerStems, nf, fx, 0.25 * fs, fz, fs, fs, fs);
          this.place(this.flowerHeads, nf, fx, 0.55 * fs, fz, fs, fs, fs, fr * 6);
          this.flowerHeads.setColorAt(nf++, c.set(flowerCols[Math.floor(fr * 4.99)] as string));
        }
        for (let t = 0; t < 4; t++) {
          const tr = hash(k * 37 + sd * 9 + t);
          this.place(this.tufts, nu, side * (edge + 0.8 + hash(k * 41 + t + sd) * 7), 0.25, z + hash(k * 43 + t) * SCN_SP, 1, 0.8 + tr * 0.8, 1, tr * 6);
          this.tufts.setColorAt(nu++, c.set(tuftCols[Math.floor(tr * 2.99)] as string));
        }
      }
    }
    const sets: [THREE.InstancedMesh, number][] = [[this.trunks, nt], [this.roundCrowns, nr], [this.pineLow, np], [this.pineTop, np], [this.bushes, nb], [this.smallRocks, nk],
      [this.flowerHeads, nf], [this.flowerStems, nf], [this.mushCaps, nm], [this.mushStems, nm], [this.tufts, nu]];
    for (const [m, n] of sets) {
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }

  private updateItems(sim: GameSim, time: number, dt: number): void {
    const lo = sim.dist - VIEW_BEHIND;
    const hi = sim.dist + VIEW_AHEAD;
    let nb = 0;
    for (const it of this.items) {
      const { e, obj } = it;
      const visible = e.z > lo && e.z < hi && !(it.pickup && sim.isCollectedByAny(e.id));
      obj.visible = visible;
      if (!visible) continue;
      if (!it.pickup) continue;
      const ph = time * 3 + e.z;
      const bob = Math.sin(ph) * 0.1;
      obj.position.y = it.baseY + bob;
      const core = it.core as THREE.Object3D;
      core.rotation.y += dt * it.spin;
      let pulse = 1;
      if (e.kind === 'heart') pulse = 1 + 0.16 * Math.max(0, Math.sin(time * 6 + e.z)) ** 2;
      else if (e.kind === 'star') { pulse = 1 + 0.1 * Math.sin(time * 5 + e.z); core.rotation.z = Math.sin(time * 2 + e.z) * 0.25; } else pulse = 1 + 0.06 * Math.sin(time * 6 + e.z);
      core.scale.setScalar(pulse * (it.baseY > 0.7 ? 1.3 : 1));
      if (it.airRing) it.airRing.scale.setScalar(1 + 0.25 * Math.sin(time * 5 + e.z));
      const halo = it.halo as THREE.Sprite;
      const hs = (e.kind === 'coin' ? 1.5 : e.kind === 'heart' ? 1.9 : 2.3) * (1 + 0.14 * Math.sin(time * 4 + e.z * 1.3));
      halo.scale.set(hs, hs, 1);
      if (nb < MAX_BLOBS) {
        const h = obj.position.y;
        const s = (e.kind === 'coin' ? 0.8 : 1.1) * (1 - Math.min(0.5, h * 0.12));
        this.place(this.blobs, nb++, obj.position.x, 0.03, e.z, s, 1, s * 0.8);
      }
    }
    this.blobs.count = nb;
    this.blobs.instanceMatrix.needsUpdate = true;
  }

  /** animacoes de decoracao: setas do turbo, bandeiras, baloes, bandeirolas, intensidade do tom */
  private updateDecor(time: number, dist: number, dusk: number): void {
    void dusk;
    for (let i = 0; i < 3; i++) (this.chevMats[i] as THREE.MeshBasicMaterial).opacity = 0.25 + 0.75 * Math.max(0, Math.sin(time * 9 - i * 1.1));
    this.padMat.opacity = 0.7 + 0.15 * Math.sin(time * 6);
    for (const f of this.flags) f.rotation.y = Math.sin(time * 4 + f.position.x) * 0.45;
    for (const m of this.markers) {
      const vis = m.z > dist - 20 && m.z < dist + VIEW_AHEAD;
      m.g.visible = vis;
      if (!vis) continue;
      m.balloons.forEach((b, i) => { b.position.y = 4.0 + (i % 2) * 0.35 + Math.sin(time * 1.8 + i + m.z) * 0.12; });
    }
    for (const a of [this.startArch, this.finishArch]) {
      if (!a) continue;
      (a.userData.bunting as THREE.Object3D[] | undefined)?.forEach((b, i) => { b.rotation.z = Math.sin(time * 3 + i) * 0.15; });
    }
  }

  dispose(): void { this.renderer.dispose(); }
}
