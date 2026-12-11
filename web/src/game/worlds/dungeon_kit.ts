import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTex, glowTexture } from '../effects';
import type { WorldKit } from './helpers';
import { hash } from './helpers';

// ---------------------------------------------------------------------------
// Utilidades do mundo `dungeon` (masmorra): geometria "assada" com cor por vertice, texturas de
// pedra pintadas em canvas, chamas e constantes de layout. Tudo original e generico.
// ---------------------------------------------------------------------------

/** Face interna das paredes (m, a partir do centro da pista). */
export const WALL_X = 9;
/** Altura onde a abobada comeca (topo das paredes). */
export const SPRING_Y = 6.2;
/** Achatamento vertical da abobada (apice = SPRING_Y + WALL_X * VAULT_K). */
export const VAULT_K = 0.5;

/** Opcoes de transformacao de uma peca. */
export interface PartOpts { rx?: number; ry?: number; rz?: number; sx?: number; sy?: number; sz?: number }

/**
 * Monta uma geometria unica a partir de primitivas coloridas (cor por vertice). Poucas chamadas de
 * desenho e visual "brinquedo" facetado. Uso: `new Bake().box(...).sph(...).build()`.
 */
export class Bake {
  private readonly list: THREE.BufferGeometry[] = [];
  private readonly c = new THREE.Color();
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  add(g: THREE.BufferGeometry, color: string, x = 0, y = 0, z = 0, o: PartOpts = {}): this {
    const t = g.index ? g.toNonIndexed() : g.clone();
    g.dispose();
    this.e.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
    this.q.setFromEuler(this.e);
    this.p.set(x, y, z);
    this.s.set(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1);
    this.m.compose(this.p, this.q, this.s);
    t.applyMatrix4(this.m);
    t.deleteAttribute('uv');
    const n = t.getAttribute('position').count;
    const col = new Float32Array(n * 3);
    this.c.set(color);
    for (let i = 0; i < n; i++) { col[i * 3] = this.c.r; col[i * 3 + 1] = this.c.g; col[i * 3 + 2] = this.c.b; }
    t.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.list.push(t);
    return this;
  }

  box(w: number, h: number, d: number, color: string, x = 0, y = 0, z = 0, o: PartOpts = {}): this {
    return this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, o);
  }
  cyl(rt: number, rb: number, h: number, color: string, x = 0, y = 0, z = 0, seg = 8, o: PartOpts = {}): this {
    return this.add(new THREE.CylinderGeometry(rt, rb, h, seg), color, x, y, z, o);
  }
  sph(r: number, color: string, x = 0, y = 0, z = 0, o: PartOpts = {}, seg = 8): this {
    return this.add(new THREE.SphereGeometry(r, seg, Math.max(4, seg - 2)), color, x, y, z, o);
  }
  cone(r: number, h: number, color: string, x = 0, y = 0, z = 0, seg = 6, o: PartOpts = {}): this {
    return this.add(new THREE.ConeGeometry(r, h, seg), color, x, y, z, o);
  }
  tor(r: number, tube: number, color: string, x = 0, y = 0, z = 0, o: PartOpts = {}, arc = Math.PI * 2, seg = 10): this {
    return this.add(new THREE.TorusGeometry(r, tube, 5, seg, arc), color, x, y, z, o);
  }

  build(): THREE.BufferGeometry {
    const out = mergeGeometries(this.list, false) as THREE.BufferGeometry;
    for (const g of this.list) g.dispose();
    this.list.length = 0;
    return out;
  }
}

/** Material "toon" com cor por vertice (cacheado e liberado junto com o kit). */
export function vcMat(kit: WorldKit, rough = 0.731, double = false): THREE.MeshStandardMaterial {
  const m = kit.mat('#ffffff', { rough });
  if (!m.vertexColors) {
    m.vertexColors = true;
    if (double) m.side = THREE.DoubleSide;
    m.needsUpdate = true;
  }
  return m;
}

/** Material brilhante (parece aceso: chama, vela, brasa, gema). */
export const glowMat = (kit: WorldKit, color: string, ei = 1.1): THREE.MeshStandardMaterial =>
  kit.mat(color, { rough: 1, emissive: color, ei });

/** Troca o material de uma InstancedMesh por um MeshBasicMaterial (sem luz). */
export function basicInst(im: THREE.InstancedMesh, opts: THREE.MeshBasicMaterialParameters): THREE.InstancedMesh {
  (im.material as THREE.Material).dispose();
  im.material = new THREE.MeshBasicMaterial(opts);
  im.castShadow = false;
  return im;
}

/** Ativa cor por vertice no material de uma InstancedMesh criada por `kit.inst`. */
export function vertexColored(im: THREE.InstancedMesh): THREE.InstancedMesh {
  (im.material as THREE.MeshStandardMaterial).vertexColors = true;
  return im;
}

// ---------------------------------------------------------------------------
// texturas pintadas
// ---------------------------------------------------------------------------

export interface BrickOpts {
  w: number; h: number; cols: number; rows: number;
  colors: readonly string[]; mortar: string; seed?: number;
  /** destaque (topo/esquerda) de cada tijolo: da o ar de brinquedo */
  light?: string; shade?: string;
}

/** Desenha um paredao de tijolos/blocos com fileiras deslocadas. */
export function paintBricks(g: CanvasRenderingContext2D, o: BrickOpts): void {
  const { w, h, cols, rows, colors, mortar } = o;
  const seed = o.seed ?? 0;
  g.fillStyle = mortar; g.fillRect(0, 0, w, h);
  const bw = w / cols, bh = h / rows, gap = Math.max(2, Math.round(bh * 0.09));
  for (let r = 0; r < rows; r++) {
    const off = r % 2 ? bw / 2 : 0;
    for (let c = -1; c <= cols; c++) {
      const x = c * bw + off, y = r * bh;
      g.fillStyle = colors[Math.floor(hash(seed + r * 31 + c * 7 + 3) * colors.length * 0.999)] as string;
      g.fillRect(x + gap / 2, y + gap / 2, bw - gap, bh - gap);
      g.fillStyle = o.light ?? 'rgba(255,255,255,0.13)';
      g.fillRect(x + gap / 2, y + gap / 2, bw - gap, Math.max(2, bh * 0.14));
      g.fillStyle = o.shade ?? 'rgba(0,0,0,0.16)';
      g.fillRect(x + gap / 2, y + bh - gap / 2 - Math.max(2, bh * 0.12), bw - gap, Math.max(2, bh * 0.12));
    }
  }
}

/** Textura de parede de tijolos arroxeados. `rx`/`ry` repetem a textura (paredoes grandes). */
export function wallTexture(rx = 1, ry = 1, seed = 0): THREE.CanvasTexture {
  const t = canvasTex(256, 256, (g) => paintBricks(g, {
    w: 256, h: 256, cols: 5, rows: 10, seed,
    colors: ['#7a6b9e', '#6d5f92', '#85769f', '#76688f', '#8a7aa6', '#665a88'], mortar: '#2c2440',
  }));
  t.repeat.set(rx, ry);
  return t;
}

/** Textura da abobada: blocos maiores e mais escuros. */
export function vaultTexture(): THREE.CanvasTexture {
  return canvasTex(512, 256, (g) => paintBricks(g, {
    w: 512, h: 256, cols: 18, rows: 5, seed: 99,
    colors: ['#4a3f6c', '#53477a', '#463b66', '#5b4f80', '#403660'], mortar: '#1e1830',
  }));
}

/** Teia de aranha (alfa) para os cantos. */
export function webTexture(): THREE.CanvasTexture {
  return canvasTex(128, 128, (g) => {
    g.strokeStyle = 'rgba(235,240,255,0.85)'; g.lineWidth = 2.2; g.lineCap = 'round';
    const cx = 0, cy = 0;
    for (let i = 0; i <= 4; i++) {
      const a = (i / 4) * (Math.PI / 2);
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(Math.cos(a) * 126, Math.sin(a) * 126); g.stroke();
    }
    for (let r = 26; r < 128; r += 26) {
      g.beginPath();
      for (let i = 0; i <= 4; i++) {
        const a = (i / 4) * (Math.PI / 2);
        const rr = r * (i % 2 ? 0.86 : 1);
        const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
    }
  }, false);
}

// ---------------------------------------------------------------------------
// chamas
// ---------------------------------------------------------------------------

export interface FlameSet {
  /** adicione `group` a cena (cones das chamas + brilho aditivo) */
  group: THREE.Group;
  /** anima a cintilacao (sem alocar) */
  flicker(time: number): void;
  /** tamanho do brilho de cada chama (0..1), usado pelo chamador para pulsar luzes extras */
  mats: THREE.Material[];
}

/** Cria uma chama de tocha/vela: cone laranja + cone amarelo + halo aditivo. */
export function makeFlame(scale = 1, phase = 0, halo = 3.2): { root: THREE.Group; flicker: (t: number) => void } {
  const root = new THREE.Group();
  const outer = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.52, 6), new THREE.MeshBasicMaterial({ color: '#ff8a1f' }));
  outer.position.y = 0.26;
  const inner = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.3, 6), new THREE.MeshBasicMaterial({ color: '#ffe36b' }));
  inner.position.y = 0.17;
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: '#ffa43a', transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.scale.setScalar(halo * scale); glow.position.y = 0.3;
  root.add(outer, inner, glow);
  root.scale.setScalar(scale);
  const flicker = (t: number): void => {
    const f = 1 + 0.22 * Math.sin(t * 13 + phase) + 0.12 * Math.sin(t * 29 + phase * 2.3);
    outer.scale.set(1 - (f - 1) * 0.5, f, 1 - (f - 1) * 0.5);
    inner.scale.set(1, 1 + (f - 1) * 1.4, 1);
    glow.material.opacity = 0.65 + 0.2 * (f - 1) * 3;
    root.rotation.z = Math.sin(t * 7 + phase) * 0.06;
  };
  return { root, flicker };
}

/** Posicao da tocha da coluna da celula k (deterministica; usada pelo ambiente para faiscar). */
export function torchSide(k: number): number { return hash(k * 3.7) > 0.5 ? 1 : -1; }

/** Faixa de cores de tapecaria/bandeira (brinquedo saturado). */
export const BANNER_COLORS = ['#d8344f', '#2f7be0', '#2fb86a', '#8a48d8', '#e8892b'] as const;

/** z da chegada de cada kit (preenchido por buildGoal; o cenario abre o teto ali para os fogos). */
export const GOAL_Z = new WeakMap<WorldKit, number>();

/** Altura da abobada na posicao lateral x. */
export const vaultY = (x: number): number => SPRING_Y + VAULT_K * Math.sqrt(Math.max(0, WALL_X * WALL_X - x * x));
