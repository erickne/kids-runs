import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { SkyConfig, WorldPalette } from './worlds/types';
import { disposeTree } from './worlds/dispose';

// ---------------------------------------------------------------------------
// utilidades de textura
// ---------------------------------------------------------------------------
export function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat = true): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d') as CanvasRenderingContext2D);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

let glowTex: THREE.CanvasTexture | null = null;
let ringTex: THREE.CanvasTexture | null = null;

/** Gradiente radial branco -> transparente (halos, flashes). */
export function glowTexture(): THREE.CanvasTexture {
  glowTex ??= canvasTex(128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    r.addColorStop(0.6, 'rgba(255,255,255,0.14)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  }, false);
  glowTex.userData.shared = true;   // nunca liberada ao trocar de mundo
  return glowTex;
}

/** Anel fino com brilho suave (ondas de coleta). */
export function ringTexture(): THREE.CanvasTexture {
  ringTex ??= canvasTex(128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 34, 64, 64, 62);
    r.addColorStop(0, 'rgba(255,255,255,0)');
    r.addColorStop(0.55, 'rgba(255,255,255,1)');
    r.addColorStop(0.7, 'rgba(255,255,255,0.7)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  }, false);
  ringTex.userData.shared = true;
  return ringTex;
}

const tmpC = new THREE.Color();

// ---------------------------------------------------------------------------
// particulas (shader: pontos redondos, estrelas, confete que gira; tamanho/alfa por particula)
// ---------------------------------------------------------------------------
export type ParticleShape = 'glow' | 'dot' | 'confetti' | 'star';
const SHAPE_ID: Record<ParticleShape, number> = { glow: 0, dot: 1, confetti: 2, star: 3 };

export interface EmitOptions {
  count?: number;
  speed?: number;
  up?: number;
  size?: number;
  life?: number;
  gravity?: number;
  shape?: ParticleShape;
  /** velocidade em esfera (fogos) em vez de leque achatado */
  sphere?: boolean;
  /** raio de dispersao da posicao inicial */
  jitter?: number;
}

const VERT = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute float aShape;
  attribute float aAngle;
  uniform float uScale;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vShape;
  varying float vAngle;
  void main() {
    vColor = color;
    vAlpha = aAlpha;
    vShape = aShape;
    vAngle = aAngle;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize * uScale / max(0.1, -mv.z);
  }
`;

const FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vShape;
  varying float vAngle;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float a = 0.0;
    float col = 1.0;
    if (vShape < 0.5) {            // brilho suave
      float d = clamp(length(p) * 2.0, 0.0, 1.0);
      a = pow(1.0 - d, 1.6);
      col = 1.0 + 0.8 * (1.0 - d) * (1.0 - d);   // nucleo mais claro
    } else if (vShape < 1.5) {     // disco macio (poeira, gotas)
      float d = length(p) * 2.0;
      a = 1.0 - smoothstep(0.7, 1.0, d);
    } else if (vShape < 2.5) {     // confete retangular girando
      float c = cos(vAngle), s = sin(vAngle);
      vec2 q = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
      q.y *= 1.0 / max(0.25, abs(cos(vAngle * 1.7)));   // "vira" no ar
      a = (1.0 - step(0.2, abs(q.x))) * (1.0 - step(0.36, abs(q.y)));
    } else {                       // estrela de 5 pontas
      float c = cos(vAngle), s = sin(vAngle);
      vec2 q = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
      float ang = atan(q.y, q.x);
      float r = length(q);
      float lim = 0.16 + 0.34 * pow(abs(cos(2.5 * ang)), 3.0);
      a = 1.0 - smoothstep(lim - 0.04, lim, r);
      col = 1.0 + 0.5 * (1.0 - r * 2.0);
    }
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor * col, a * vAlpha);
    #include <colorspace_fragment>
  }
`;

/** Particulas baratas: um unico THREE.Points com anel de buffer e shader proprio. */
export class Particles {
  readonly points: THREE.Points;
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly vel: Float32Array;
  private readonly size: Float32Array;
  private readonly alpha: Float32Array;
  private readonly shape: Float32Array;
  private readonly angle: Float32Array;
  private readonly spin: Float32Array;
  private readonly grav: Float32Array;
  private readonly life: Float32Array;
  private readonly life0: Float32Array;
  private readonly max: number;
  private readonly uScale: { value: number };
  private head = 0;
  private liveCount = 0;

  constructor(max = 700, additive = false) {
    this.max = max;
    this.pos = new Float32Array(max * 3).fill(9999);
    this.col = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.shape = new Float32Array(max);
    this.angle = new Float32Array(max);
    this.spin = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.life = new Float32Array(max);
    this.life0 = new Float32Array(max).fill(1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
    g.setAttribute('aShape', new THREE.BufferAttribute(this.shape, 1));
    g.setAttribute('aAngle', new THREE.BufferAttribute(this.angle, 1));
    this.uScale = { value: 600 };
    const m = new THREE.ShaderMaterial({
      uniforms: { uScale: this.uScale },
      vertexShader: VERT,
      fragmentShader: FRAG,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 6 : 5;
  }

  /** Converte tamanho em metros para pixels (altura do viewport em px e FOV vertical em graus). */
  setView(heightPx: number, fovDeg: number): void {
    this.uScale.value = heightPx / (2 * Math.tan((fovDeg * Math.PI) / 360));
  }

  emit(at: THREE.Vector3, color: THREE.ColorRepresentation, o: EmitOptions = {}): void {
    const { count = 10, speed = 2, up = 2, size = 0.3, life = 0.9, gravity = 7, shape = 'glow', sphere = false, jitter = 0 } = o;
    tmpC.set(color);
    const sid = SHAPE_ID[shape];
    for (let n = 0; n < count; n++) {
      const k = this.head;
      this.head = (this.head + 1) % this.max;
      const i = k * 3;
      const s = speed * (0.4 + Math.random() * 0.6);
      this.pos[i] = at.x + (jitter ? (Math.random() - 0.5) * jitter : 0);
      this.pos[i + 1] = at.y + (jitter ? (Math.random() - 0.5) * jitter * 0.6 : 0);
      this.pos[i + 2] = at.z + (jitter ? (Math.random() - 0.5) * jitter : 0);
      if (sphere) {
        const u = Math.random() * 2 - 1;
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(1 - u * u);
        this.vel[i] = Math.cos(a) * r * s;
        this.vel[i + 1] = u * s;
        this.vel[i + 2] = Math.sin(a) * r * s;
      } else {
        const a = Math.random() * Math.PI * 2;
        this.vel[i] = Math.cos(a) * s;
        this.vel[i + 1] = up * (0.5 + Math.random());
        this.vel[i + 2] = Math.sin(a) * s * 0.6;
      }
      this.col[i] = tmpC.r; this.col[i + 1] = tmpC.g; this.col[i + 2] = tmpC.b;
      this.size[k] = size * (0.7 + Math.random() * 0.6);
      this.shape[k] = sid;
      this.angle[k] = Math.random() * Math.PI * 2;
      this.spin[k] = (Math.random() - 0.5) * 12;
      this.grav[k] = gravity;
      this.life0[k] = this.life[k] = life * (0.7 + Math.random() * 0.6);
      this.alpha[k] = 1;
    }
  }

  burst(at: THREE.Vector3, color: THREE.ColorRepresentation, count: number, speed: number, up = 2): void {
    this.emit(at, color, { count, speed, up, size: 0.34, shape: 'glow' });
  }

  confetti(center: THREE.Vector3, count = 220): void {
    const colors = ['#ff5d73', '#3da5ff', '#ffc933', '#4cd97b', '#ffffff', '#c77dff'];
    const p = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      p.set(center.x + (Math.random() - 0.5) * 10, center.y + 5 + Math.random() * 3, center.z + (Math.random() - 0.5) * 4);
      this.emit(p, colors[i % colors.length] as string, { count: 1, speed: 2.6, up: -1, size: 0.3, life: 2.6, gravity: 2.2, shape: 'confetti' });
    }
  }

  update(dt: number): void {
    let live = 0;
    for (let k = 0; k < this.max; k++) {
      const l = this.life[k] as number;
      if (l <= 0) continue;
      const nl = l - dt;
      this.life[k] = nl;
      const i = k * 3;
      if (nl <= 0) { this.pos[i + 1] = -999; this.size[k] = 0; this.alpha[k] = 0; continue; }
      live++;
      const drag = Math.max(0, 1 - dt * 0.8);
      this.vel[i] = (this.vel[i] as number) * drag;
      this.vel[i + 1] = (this.vel[i + 1] as number) * drag - (this.grav[k] as number) * dt;
      this.vel[i + 2] = (this.vel[i + 2] as number) * drag;
      this.pos[i] = (this.pos[i] as number) + (this.vel[i] as number) * dt;
      const ny = (this.pos[i + 1] as number) + (this.vel[i + 1] as number) * dt;
      if (ny < 0.03) { this.pos[i + 1] = 0.03; this.vel[i + 1] = 0; this.vel[i] = (this.vel[i] as number) * 0.7; this.vel[i + 2] = (this.vel[i + 2] as number) * 0.7; } else this.pos[i + 1] = ny;
      this.pos[i + 2] = (this.pos[i + 2] as number) + (this.vel[i + 2] as number) * dt;
      this.angle[k] = (this.angle[k] as number) + (this.spin[k] as number) * dt;
      const f = nl / (this.life0[k] as number);
      this.alpha[k] = Math.min(1, f * 3.5);
    }
    this.liveCount = live;
    for (const n of ['position', 'color', 'aSize', 'aAlpha', 'aAngle', 'aShape']) {
      (this.points.geometry.getAttribute(n) as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  get alive(): number { return this.liveCount; }
}

// ---------------------------------------------------------------------------
// pulsos: aneis/flashes virados para a camera e aneis achatados no chao (ondas de coleta, poeira de pouso)
// ---------------------------------------------------------------------------
interface Pulse { mesh: THREE.Object3D; mat: THREE.Material & { opacity: number }; t: number; dur: number; size0: number; size1: number; on: boolean }

export class Pulses {
  readonly group = new THREE.Group();
  private readonly pools: { ring: Pulse[]; flash: Pulse[]; ground: Pulse[] };
  private readonly next = { ring: 0, flash: 0, ground: 0 };

  constructor() {
    const mkSprite = (tex: THREE.Texture): Pulse => {
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
      const s = new THREE.Sprite(mat);
      s.visible = false; s.renderOrder = 7;
      this.group.add(s);
      return { mesh: s, mat, t: 0, dur: 1, size0: 1, size1: 1, on: false };
    };
    const mkGround = (): Pulse => {
      const mat = new THREE.MeshBasicMaterial({ map: ringTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      m.rotation.x = -Math.PI / 2; m.visible = false; m.renderOrder = 4;
      this.group.add(m);
      return { mesh: m, mat, t: 0, dur: 1, size0: 1, size1: 1, on: false };
    };
    this.pools = {
      ring: Array.from({ length: 14 }, () => mkSprite(ringTexture())),
      flash: Array.from({ length: 14 }, () => mkSprite(glowTexture())),
      ground: Array.from({ length: 8 }, mkGround),
    };
  }

  private spawn(kind: 'ring' | 'flash' | 'ground', at: THREE.Vector3, color: THREE.ColorRepresentation, size0: number, size1: number, dur: number): void {
    const pool = this.pools[kind];
    const p = pool[this.next[kind] % pool.length] as Pulse;
    this.next[kind]++;
    p.mesh.position.copy(at);
    if (kind === 'ground') p.mesh.position.y = 0.05;
    (p.mat as THREE.SpriteMaterial).color.set(color);
    p.t = 0; p.dur = dur; p.size0 = size0; p.size1 = size1; p.on = true;
    p.mesh.visible = true;
    p.mesh.scale.set(size0, size0, 1);
  }

  ring(at: THREE.Vector3, color: THREE.ColorRepresentation, size = 2.4, dur = 0.5): void { this.spawn('ring', at, color, size * 0.2, size, dur); }
  flash(at: THREE.Vector3, color: THREE.ColorRepresentation, size = 2, dur = 0.3): void { this.spawn('flash', at, color, size * 0.5, size, dur); }
  groundRing(at: THREE.Vector3, color: THREE.ColorRepresentation, size = 2, dur = 0.5): void { this.spawn('ground', at, color, size * 0.25, size, dur); }

  update(dt: number): void {
    for (const pool of [this.pools.ring, this.pools.flash, this.pools.ground]) {
      for (const p of pool) {
        if (!p.on) continue;
        p.t += dt;
        const f = p.t / p.dur;
        if (f >= 1) { p.on = false; p.mesh.visible = false; continue; }
        const e = 1 - (1 - f) * (1 - f) * (1 - f);   // ease-out
        const s = p.size0 + (p.size1 - p.size0) * e;
        p.mesh.scale.set(s, s, 1);
        p.mat.opacity = (1 - f) * (1 - f) * 0.95;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// linhas de velocidade (turbo)
// ---------------------------------------------------------------------------
export class SpeedLines {
  readonly lines: THREE.LineSegments;
  private readonly pos: Float32Array;
  private readonly off: Float32Array;
  private readonly mat: THREE.LineBasicMaterial;
  private static readonly N = 56;

  constructor() {
    const n = SpeedLines.N;
    this.pos = new Float32Array(n * 6);
    this.off = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) this.reset(i, true);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.mat = new THREE.LineBasicMaterial({ color: '#b9ffd9', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    this.lines = new THREE.LineSegments(g, this.mat);
    this.lines.frustumCulled = false;
    this.lines.visible = false;
    this.lines.renderOrder = 8;
  }

  private reset(i: number, anywhere: boolean): void {
    const a = Math.random() * Math.PI * 2;
    const r = 2.2 + Math.random() * 5.5;
    this.off[i * 3] = Math.cos(a) * r;
    this.off[i * 3 + 1] = Math.sin(a) * r * 0.55;
    this.off[i * 3 + 2] = anywhere ? 2 + Math.random() * 40 : 38 + Math.random() * 6;
  }

  /** intensity 0..1; cam = posicao da camera */
  update(dt: number, intensity: number, cam: THREE.Vector3, speed: number): void {
    this.mat.opacity += (intensity * 0.55 - this.mat.opacity) * Math.min(1, dt * 8);
    this.lines.visible = this.mat.opacity > 0.01;
    if (!this.lines.visible) return;
    const len = 2.5 + speed * 0.15;
    for (let i = 0; i < SpeedLines.N; i++) {
      let z = (this.off[i * 3 + 2] as number) - speed * 1.8 * dt;
      if (z < 1) { this.reset(i, false); z = this.off[i * 3 + 2] as number; } else this.off[i * 3 + 2] = z;
      const x = cam.x + (this.off[i * 3] as number);
      const y = cam.y + (this.off[i * 3 + 1] as number);
      const j = i * 6;
      this.pos[j] = x; this.pos[j + 1] = y; this.pos[j + 2] = cam.z + z;
      this.pos[j + 3] = x; this.pos[j + 4] = y; this.pos[j + 5] = cam.z + z + len;
    }
    (this.lines.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }
}

// ---------------------------------------------------------------------------
// ceu: domo em degrade com sol, estrelas, nuvens fofas, montanhas e arco-iris
// ---------------------------------------------------------------------------
const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 p = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * p;
  }
`;
const SKY_FRAG = /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uHorizon;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uDusk;
  uniform float uStarMin;
  uniform float uStarMax;
  uniform float uSunVis;
  varying vec3 vDir;
  float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main() {
    vec3 d = normalize(vDir);
    float h = clamp(d.y, 0.0, 1.0);
    vec3 col = mix(uHorizon, uTop, pow(h, 0.55));
    // faixa quente do horizonte ao entardecer
    float band = exp(-pow(max(d.y, 0.0) * 5.0, 1.4));
    col = mix(col, uSunColor * 1.05, band * 0.35 * uDusk);
    float sd = max(dot(d, uSunDir), 0.0);
    col += uSunColor * pow(sd, 6.0) * (0.22 + 0.25 * uDusk) * uSunVis;     // brilho amplo
    col += uSunColor * pow(sd, 90.0) * 0.55 * uSunVis;                     // halo
    col = mix(col, vec3(1.0, 0.97, 0.85), smoothstep(0.9982, 0.9992, sd) * uSunVis);  // disco
    // estrelas ao anoitecer
    vec2 sp = d.xz / max(0.2, d.y + 0.35) * 38.0;
    vec2 cell = floor(sp);
    float r = h21(cell);
    float tw = step(0.965, r) * smoothstep(0.35, 0.0, length(fract(sp) - 0.5)) * (0.6 + 0.4 * sin(r * 80.0));
    col += vec3(1.0, 0.95, 0.85) * tw * max(smoothstep(0.55, 1.0, uDusk), uStarMin) * uStarMax * smoothstep(0.12, 0.4, d.y);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

const CLOUD_COUNT = 22;
const HILL_SP = 42;
const HILL_N = Math.ceil(300 / HILL_SP) + 1;
const MTN_SP = 70;
const MTN_N = Math.ceil(330 / MTN_SP) + 1;

function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export class Sky {
  readonly group = new THREE.Group();
  /** cor do horizonte (usada tambem na neblina) */
  readonly horizon = new THREE.Color();
  /** direcao do sol (para o disco no ceu) */
  readonly sunDir = new THREE.Vector3(-0.38, 0.42, 1).normalize();
  private readonly dome: THREE.Mesh;
  private readonly uniforms: Record<string, THREE.IUniform>;
  private readonly clouds: THREE.InstancedMesh;
  private readonly cloudMat: THREE.MeshBasicMaterial;
  private readonly hills: THREE.InstancedMesh;
  private readonly mountains: THREE.InstancedMesh;
  private readonly snow: THREE.InstancedMesh;
  private readonly hillMat: THREE.MeshStandardMaterial;
  private readonly mtnMat: THREE.MeshStandardMaterial;
  private readonly rainbow: THREE.Group;
  private readonly rainbowMats: THREE.MeshBasicMaterial[] = [];
  private readonly tmp = new THREE.Object3D();
  private readonly top = new THREE.Color();
  private readonly cDay = new THREE.Color();
  private readonly cDusk = new THREE.Color();
  private hillBase = Number.NaN;
  private mtnBase = Number.NaN;
  private readonly cloudSeed: { x: number; y: number; z: number; s: number; drift: number }[] = [];

  constructor(private readonly pal: WorldPalette, private readonly cfg: SkyConfig) {
    this.uniforms = {
      uTop: { value: new THREE.Color(pal.skyTopDay) },
      uHorizon: { value: new THREE.Color(pal.skyHorizonDay) },
      uSunDir: { value: this.sunDir },
      uSunColor: { value: new THREE.Color(pal.sunDay) },
      uDusk: { value: 0 },
      uStarMin: { value: cfg.starsMin },
      uStarMax: { value: cfg.starsMax ?? 1 },
      uSunVis: { value: cfg.sunInSky ? 1 : 0 },
    };
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(320, 24, 16),
      new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, fog: false }),
    );
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    this.group.add(this.dome);

    // nuvens: 5 bolhas fundidas, base achatada
    const blobs: THREE.BufferGeometry[] = [];
    const parts: [number, number, number, number][] = [[0, 0, 0, 5], [5.2, -0.6, 0.6, 3.8], [-5, -0.8, -0.4, 3.6], [2.4, 1.8, 0.2, 3.6], [-2.2, 1.4, 0.4, 3.2]];
    for (const [x, y, z, r] of parts) {
      const g = new THREE.IcosahedronGeometry(r, 1);
      g.scale(1, 0.72, 0.85);
      g.translate(x, y, z);
      blobs.push(g.toNonIndexed());
    }
    const cg = mergeGeometries(blobs) as THREE.BufferGeometry;
    // sombreamento falso por altura: topo branco, barriga azulada
    const cp = cg.getAttribute('position') as THREE.BufferAttribute;
    const cc = new Float32Array(cp.count * 3);
    for (let i = 0; i < cp.count; i++) {
      const t = Math.min(1, Math.max(0, (cp.getY(i) + 4) / 8));
      tmpC.setRGB(0.78 + 0.22 * t, 0.84 + 0.16 * t, 0.97 + 0.03 * t);
      cc[i * 3] = tmpC.r; cc[i * 3 + 1] = tmpC.g; cc[i * 3 + 2] = tmpC.b;
    }
    cg.setAttribute('color', new THREE.BufferAttribute(cc, 3));
    this.cloudMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true });
    this.clouds = new THREE.InstancedMesh(cg, this.cloudMat, CLOUD_COUNT);
    this.clouds.frustumCulled = false;
    for (let i = 0; i < CLOUD_COUNT; i++) {
      this.cloudSeed.push({ x: (hash(i * 3 + 1) - 0.5) * 360, y: 34 + hash(i * 3 + 2) * 30, z: hash(i * 3 + 3) * 300, s: 0.7 + hash(i + 40) * 1.0, drift: 0.4 + hash(i + 70) * 1.2 });
    }

    // colinas arredondadas (perto) e montanhas com neve (longe)
    this.hillMat = new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true });
    const hg = new THREE.SphereGeometry(1, 12, 8);
    this.hills = new THREE.InstancedMesh(hg, this.hillMat, HILL_N * 2);
    this.mtnMat = new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true });
    const mg = new THREE.ConeGeometry(1, 1, 6);
    mg.translate(0, 0.5, 0);
    this.mountains = new THREE.InstancedMesh(mg, this.mtnMat, MTN_N * 2);
    const sg = new THREE.ConeGeometry(0.32, 0.3, 6);
    sg.translate(0, 0.85, 0);
    this.snow = new THREE.InstancedMesh(sg, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, flatShading: true }), MTN_N * 2);
    for (const m of [this.hills, this.mountains, this.snow]) { m.frustumCulled = false; }
    const greens = cfg.hills?.colors ?? ['#58c566'];
    for (let i = 0; i < HILL_N * 2; i++) this.hills.setColorAt(i, new THREE.Color(greens[i % greens.length] as string));
    const blues = cfg.mountains?.colors ?? ['#7d78c8'];
    for (let i = 0; i < MTN_N * 2; i++) this.mountains.setColorAt(i, new THREE.Color(blues[i % blues.length] as string));

    // arco-iris
    this.rainbow = new THREE.Group();
    const bands = ['#ff4f6a', '#ff9a3c', '#ffd84d', '#4cd97b', '#3da5ff', '#8e6bff'];
    bands.forEach((c, i) => {
      const mat = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.5, depthWrite: false, fog: false });
      const t = new THREE.Mesh(new THREE.TorusGeometry(92 - i * 3.4, 1.8, 6, 64, Math.PI), mat);
      this.rainbowMats.push(mat);
      this.rainbow.add(t);
    });
    this.rainbow.renderOrder = -5;
    this.rainbow.visible = cfg.rainbow;

    this.clouds.visible = cfg.clouds;
    this.hills.visible = cfg.hills !== null;
    this.mountains.visible = cfg.mountains !== null;
    this.snow.visible = cfg.mountains?.snow === true;
    this.group.add(this.clouds, this.hills, this.mountains, this.snow, this.rainbow);
  }

  /** Libera geometrias/materiais do ceu (ao trocar de mundo). */
  dispose(): void { disposeTree(this.group); }

  /** `dusk` 0 (dia) .. 1 (entardecer). */
  update(cam: THREE.Vector3, dusk: number, time: number): void {
    const u = this.uniforms;
    this.cDay.set(this.pal.skyTopDay); this.cDusk.set(this.pal.skyTopDusk);
    this.top.copy(this.cDay).lerp(this.cDusk, dusk);
    (u.uTop as { value: THREE.Color }).value.copy(this.top);
    this.cDay.set(this.pal.skyHorizonDay); this.cDusk.set(this.pal.skyHorizonDusk);
    this.horizon.copy(this.cDay).lerp(this.cDusk, dusk);
    (u.uHorizon as { value: THREE.Color }).value.copy(this.horizon);
    this.cDay.set(this.pal.sunDay); this.cDusk.set(this.pal.sunDusk);
    (u.uSunColor as { value: THREE.Color }).value.copy(this.cDay).lerp(this.cDusk, dusk);
    (u.uDusk as { value: number }).value = dusk;
    // o sol desce com o entardecer
    this.sunDir.set(-0.38 - 0.1 * dusk, 0.44 - 0.33 * dusk, 1).normalize();

    this.dome.position.copy(cam);

    // nuvens: derivam devagar; tingidas de rosa/laranja ao entardecer
    this.cloudMat.color.setRGB(1, 1, 1).lerp(tmpC.set(this.cfg.cloudDuskTint), dusk * 0.75);
    for (let i = 0; i < CLOUD_COUNT; i++) {
      const c = this.cloudSeed[i] as { x: number; y: number; z: number; s: number; drift: number };
      const rel = ((((c.z - cam.z * 0.12 - time * 0.4) % 320) + 320) % 320) - 30;
      this.tmp.position.set(cam.x * 0.2 + c.x + Math.sin(time * 0.05 * c.drift + i) * 6, c.y, cam.z + rel + 20);
      this.tmp.scale.setScalar(c.s * 1.4);
      this.tmp.rotation.set(0, 0, 0);
      this.tmp.updateMatrix();
      this.clouds.setMatrixAt(i, this.tmp.matrix);
    }
    this.clouds.instanceMatrix.needsUpdate = true;

    // colinas e montanhas: ancoradas no mundo (reconstruidas ao mudar de "celula")
    const hb = Math.floor((cam.z - 50) / HILL_SP);
    if (hb !== this.hillBase) {
      this.hillBase = hb;
      for (let i = 0; i < HILL_N; i++) {
        const k = hb + i;
        for (const side of [-1, 1]) {
          const r = hash(k * 4 + (side > 0 ? 1 : 2));
          const r2 = hash(k * 7 + side);
          const rad = 13 + r * 14;
          const idx = i * 2 + (side > 0 ? 1 : 0);
          this.tmp.position.set(side * (46 + r2 * 26 + rad * 0.3), -rad * 0.34, k * HILL_SP + r * 10);
          this.tmp.scale.set(rad * 1.5, rad * 0.62, rad * 1.2);
          this.tmp.rotation.set(0, 0, 0);
          this.tmp.updateMatrix();
          this.hills.setMatrixAt(idx, this.tmp.matrix);
        }
      }
      this.hills.instanceMatrix.needsUpdate = true;
    }
    const mb = Math.floor((cam.z - 60) / MTN_SP);
    if (mb !== this.mtnBase) {
      this.mtnBase = mb;
      for (let i = 0; i < MTN_N; i++) {
        const k = mb + i;
        for (const side of [-1, 1]) {
          const r = hash(k * 9 + (side > 0 ? 3 : 4));
          const r2 = hash(k * 13 + side + 5);
          const w = 40 + r * 38;
          const h = 38 + r2 * 48;
          const idx = i * 2 + (side > 0 ? 1 : 0);
          this.tmp.position.set(side * (118 + r2 * 60), -2, k * MTN_SP + r * 30);
          this.tmp.scale.set(w, h, w);
          this.tmp.rotation.set(0, r * 3, 0);
          this.tmp.updateMatrix();
          this.mountains.setMatrixAt(idx, this.tmp.matrix);
          this.snow.setMatrixAt(idx, this.tmp.matrix);
        }
      }
      this.mountains.instanceMatrix.needsUpdate = true;
      this.snow.instanceMatrix.needsUpdate = true;
    }
    // tom quente nas colinas ao entardecer (multiplicador de cor)
    this.hillMat.color.setRGB(1, 1, 1).lerp(tmpC.set(this.cfg.hills?.duskTint ?? '#ffffff'), dusk * 0.8);
    this.mtnMat.color.setRGB(1, 1, 1).lerp(tmpC.set(this.cfg.mountains?.duskTint ?? '#ffffff'), dusk * 0.8);

    // arco-iris: so de dia, fixo no horizonte a frente
    this.rainbow.position.set(cam.x - 70, -4, cam.z + 270);
    const ra = Math.max(0, 1 - dusk * 1.6) * 0.5;
    for (const m of this.rainbowMats) m.opacity = ra;
    this.rainbow.visible = this.cfg.rainbow && ra > 0.01;
  }
}
