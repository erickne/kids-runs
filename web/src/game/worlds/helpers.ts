import * as THREE from 'three';
import { canvasTex, glowTexture } from '../effects';
import { ROAD_WIDTH_M } from '../palette';
import type { Entity } from '../../core/track';
import { disposeTree } from './dispose';
import type { Footprint } from './types';

export const hash = (n: number): number => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
export const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Pegada do colisor de uma entidade (o visual deve cobrir exatamente isto). */
export function footprint(e: Entity): Footprint {
  return { w: Math.max(0.2, (e.x1 - e.x0) * ROAD_WIDTH_M * 0.92), depth: e.depth, yMin: e.yMin, yMax: e.yMax };
}

export interface MatOpts { rough?: number; emissive?: string; ei?: number; metal?: number }
export interface InstOpts { cast?: boolean; flat?: boolean }

/**
 * Utilitarios compartilhados passados as fabricas dos temas (nao dependem de WorldView).
 * Um WorldKit vive enquanto o mundo estiver ativo; `dispose()` libera os caches.
 * Materiais/geometrias obtidos por `mat`/`geo` sao cacheados e compartilhados: NAO os libere manualmente.
 */
export class WorldKit {
  readonly THREE = THREE;
  readonly hash = hash;
  readonly smooth = smooth;
  readonly canvasTex = canvasTex;
  readonly glowTexture = glowTexture;
  /** material do turbo: animados pela cena (opacidade) */
  readonly padMat: THREE.MeshBasicMaterial;
  readonly chevMats: THREE.MeshBasicMaterial[] = [];
  /** objeto temporario para montar matrizes */
  readonly tmp = new THREE.Object3D();
  private readonly mats = new Map<string, THREE.MeshStandardMaterial>();
  private readonly geos = new Map<string, THREE.BufferGeometry>();
  private readonly owned = new Set<object>();

  constructor(turboColor: string) {
    this.padMat = new THREE.MeshBasicMaterial({ color: turboColor, transparent: true, opacity: 0.8 });
    // setas do turbo (materiais compartilhados, animados em sequencia)
    for (let i = 0; i < 3; i++) this.chevMats.push(new THREE.MeshBasicMaterial({ color: '#eafff4', transparent: true, opacity: 0.4 }));
    this.owned.add(this.padMat);
    for (const m of this.chevMats) this.owned.add(m);
  }

  /** true para recursos do cache do kit (disposeTree os preserva em trocas de pista). */
  isOwned = (r: object): boolean => this.owned.has(r);

  mat = (color: string, o: MatOpts = {}): THREE.MeshStandardMaterial => {
    const key = `${color}|${o.rough ?? 0.7}|${o.emissive ?? ''}|${o.ei ?? 0}|${o.metal ?? 0}`;
    let m = this.mats.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.7, metalness: o.metal ?? 0, flatShading: true });
      if (o.emissive) { m.emissive.set(o.emissive); m.emissiveIntensity = o.ei ?? 1; }
      this.mats.set(key, m);
      this.owned.add(m);
    }
    return m;
  };

  geo = <T extends THREE.BufferGeometry>(key: string, make: () => T): T => {
    let g = this.geos.get(key) as T | undefined;
    if (!g) { g = make(); this.geos.set(key, g); this.owned.add(g); }
    return g;
  };

  mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, cast = true): THREE.Mesh => {
    const me = new THREE.Mesh(g, m);
    me.position.set(x, y, z);
    me.castShadow = cast;
    return me;
  };

  /** InstancedMesh (ja com count = 0, sem culling). Cor por instancia via setColorAt. Nao e adicionado a cena. */
  inst = (g: THREE.BufferGeometry, color: string | null, n: number, o: InstOpts = {}): THREE.InstancedMesh => {
    const m = new THREE.MeshStandardMaterial({ color: color ?? '#ffffff', roughness: 0.85, flatShading: o.flat ?? true });
    const im = new THREE.InstancedMesh(g, m, n);
    im.frustumCulled = false;
    im.castShadow = o.cast ?? true;
    im.count = 0;
    return im;
  };

  /** Grava a matriz da instancia i. */
  place = (m: THREE.InstancedMesh, i: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0): void => {
    const t = this.tmp;
    t.position.set(x, y, z); t.scale.set(sx, sy, sz); t.rotation.set(0, ry, 0); t.updateMatrix();
    m.setMatrixAt(i, t.matrix);
  };

  /** Placa (faixa) com texto contornado, legivel dos dois lados. */
  sign = (text: string, w: number, h: number, c1: string, c2: string): THREE.Mesh => {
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
    // faces +z e -z recebem a textura
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.35), [edge, edge, edge, edge, face, face]);
    m.castShadow = true;
    return m;
  };

  /** Arco de largada/chegada: dois postes listrados, faixa com `text` e bandeirolas (userData.bunting). Posicionado em z. */
  arch = (z: number, text: string, c1: string, c2: string, flagColors: string[]): THREE.Group => {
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
  };

  /** Faixa quadriculada no asfalto em z. */
  checker = (z: number, rows: number): THREE.Mesh => {
    const tex = canvasTex(256, 32 * rows, (c) => {
      for (let r = 0; r < rows; r++) for (let i = 0; i < 16; i++) { c.fillStyle = (i + r) % 2 ? '#ffffff' : '#2b2140'; c.fillRect(i * 16, r * 32, 16, 32); }
    }, false);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH_M + 1.2, 0.6 * rows), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.92 }));
    m.rotation.x = -Math.PI / 2; m.position.set(0, 0.04, z);
    return m;
  };

  /** Remove da cena e libera uma peca (poupa os caches do kit e texturas compartilhadas). */
  release = (o: THREE.Object3D): void => { disposeTree(o, this.isOwned); };

  dispose(): void {
    for (const m of this.mats.values()) m.dispose();
    for (const g of this.geos.values()) g.dispose();
    this.padMat.dispose();
    for (const m of this.chevMats) m.dispose();
    this.mats.clear(); this.geos.clear(); this.owned.clear();
  }
}
