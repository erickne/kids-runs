import * as THREE from 'three';
import { glowTexture } from '../effects';
import type { Entity } from '../../core/track';
import type { WorldKit } from './helpers';
import type { Footprint, ObstacleKind, PickupBuild, PickupKind } from './types';
import { Bake, glowMat, vcMat } from './dungeon_kit';
import { barrelGeo, crateGeo, skeletonGeo } from './dungeon_chars';

/** Cor do turbo (pad magico ciano; a gosma e verde, entao nao se confundem). */
export const DUNGEON_TURBO = '#38e8ff';

const q = (w: number): number => Math.round(w * 10) / 10;

function halo(color: string, scale: number, opacity: number, x: number, y: number, z: number): THREE.Sprite {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
  s.scale.setScalar(scale); s.position.set(x, y, z);
  return s;
}

/** Pilar de pedra caido (pular). */
function pillarGeo(kit: WorldKit, w: number): THREE.BufferGeometry {
  return kit.geo(`dgPillar${w}`, () => {
    const b = new Bake();
    b.cyl(0.3, 0.3, w - 0.5, '#d2c5ab', 0, 0.3, 0, 12, { rz: Math.PI / 2 });
    for (const x of [-0.3, 0, 0.3]) b.tor(0.315, 0.03, '#b3a589', x * w, 0.3, 0, { ry: Math.PI / 2 }, Math.PI * 2, 12);
    b.box(0.38, 0.6, 0.66, '#b3a589', w / 2 - 0.2, 0.3, 0);
    b.box(0.2, 0.6, 0.76, '#9d8f74', w / 2 - 0.05, 0.3, 0);
    for (let i = 0; i < 3; i++) b.cone(0.13, 0.32, '#d2c5ab', -w / 2 + 0.32, 0.18 + i * 0.16, (i - 1) * 0.15, 4, { rz: Math.PI / 2 });
    b.add(new THREE.DodecahedronGeometry(0.14, 0), '#b3a589', -w / 2 - 0.1, 0.1, 0.3);
    b.add(new THREE.DodecahedronGeometry(0.1, 0), '#9d8f74', -w / 2 - 0.25, 0.08, -0.25);
    return b.build();
  });
}

/** Viga de madeira com cintas de ferro (pular). */
function beamGeo(kit: WorldKit, w: number): THREE.BufferGeometry {
  return kit.geo(`dgBeam${w}`, () => {
    const b = new Bake();
    b.cyl(0.28, 0.28, w, '#a86d40', 0, 0.28, 0, 10, { rz: Math.PI / 2 });
    for (const s of [-1, 1]) {
      b.cyl(0.25, 0.25, 0.03, '#f0cf9a', s * (w / 2 + 0.01), 0.28, 0, 10, { rz: Math.PI / 2 });
      b.tor(0.29, 0.035, '#4a4458', s * w * 0.36, 0.28, 0, { ry: Math.PI / 2 }, Math.PI * 2, 10);
    }
    b.tor(0.29, 0.035, '#4a4458', 0, 0.28, 0, { ry: Math.PI / 2 }, Math.PI * 2, 10);
    for (const x of [-0.18, 0.2]) b.sph(0.05, '#ffc933', x * w, 0.54, 0);
    return b.build();
  });
}

/** Lustre/candelabro pendurado (agachar): viga com bandeira, velas e correntes ate o teto. */
function chandelierGeo(kit: WorldKit, w: number): { body: THREE.BufferGeometry; flames: THREE.BufferGeometry; candles: number[] } {
  const xs: number[] = [];
  for (const s of [-1, 1]) for (const d of [0.3, 0.65]) xs.push(s * (w / 2 - d));
  const body = kit.geo(`dgChandBody${w}`, () => {
    const b = new Bake();
    b.box(w, 0.5, 0.5, '#6b4a2e', 0, 1.12, 0);
    b.box(w + 0.05, 0.07, 0.54, '#ffc933', 0, 1.39, 0);
    b.box(w + 0.05, 0.07, 0.54, '#ffc933', 0, 0.87, 0);
    for (const s of [-1, 1]) {
      const cx = s * (w / 2 - 0.2);
      b.box(0.16, 0.56, 0.56, '#4a4458', cx, 1.12, 0);
      b.cyl(0.04, 0.04, 8.2, '#4a4458', cx, 5.5, 0, 6);
      for (let y = 1.8; y < 9.3; y += 0.65) b.tor(0.085, 0.022, '#6a6580', cx, y, 0, { ry: ((y * 10) | 0) % 2 ? 0 : Math.PI / 2 }, Math.PI * 2, 8);
    }
    const bw = w * 0.5;
    b.box(bw, 0.92, 0.06, '#d8344f', 0, 1.9, 0);
    b.box(bw + 0.14, 0.07, 0.1, '#ffc933', 0, 2.4, 0);
    b.box(bw, 0.05, 0.08, '#ffc933', 0, 1.46, 0);
    const n = Math.max(3, Math.round(bw / 0.22));
    for (let i = 0; i < n; i++) b.cone(0.06, 0.14, '#ffc933', -bw / 2 + (i + 0.5) * (bw / n), 1.39, 0, 4, { rx: Math.PI });
    b.cyl(0.26, 0.26, 0.04, '#ffc933', 0, 1.92, -0.04, 14, { rx: Math.PI / 2 });
    b.cyl(0.16, 0.16, 0.05, '#d8344f', 0, 1.92, -0.05, 14, { rx: Math.PI / 2 });
    for (const x of xs) {
      b.cyl(0.1, 0.07, 0.1, '#ffc933', x, 1.48, 0, 8);
      b.cyl(0.06, 0.06, 0.34, '#fff4d6', x, 1.7, 0, 8);
    }
    return b.build();
  });
  const flames = kit.geo(`dgChandFlame${w}`, () => {
    const b = new Bake();
    for (const x of xs) b.cone(0.075, 0.26, '#ffae2e', x, 1.99, 0, 6);
    return b.build();
  });
  return { body, flames, candles: xs };
}

/** Grade de ferro (portcullis) entre dois pilares de pedra (desviar pelo vao). */
function portcullisGeo(kit: WorldKit, w: number): THREE.BufferGeometry {
  return kit.geo(`dgGate${w}`, () => {
    const b = new Bake();
    const inner = Math.max(0.2, w - 1.1);
    for (const s of [-1, 1]) {
      b.box(0.55, 2.7, 0.7, '#8a7aa6', s * (w / 2 - 0.27), 1.35, 0);
      b.box(0.72, 0.25, 0.86, '#6d5f92', s * (w / 2 - 0.27), 2.83, 0);
      b.box(0.72, 0.3, 0.86, '#6d5f92', s * (w / 2 - 0.27), 0.15, 0);
      for (let i = 0; i < 3; i++) b.box(0.57, 0.14, 0.72, i % 2 ? '#ffd84d' : '#2b2140', s * (w / 2 - 0.27), 0.7 + i * 0.28, 0);
      b.sph(0.17, '#ffe08a', s * (w / 2 - 0.27), 3.12, 0);
    }
    const n = Math.max(1, Math.floor(inner / 0.38));
    for (let i = 0; i < n; i++) {
      const x = -inner / 2 + (i + 0.5) * (inner / n);
      b.cyl(0.05, 0.05, 2.25, '#4f5873', x, 1.37, 0, 6);
      b.cone(0.07, 0.3, '#a9b2cc', x, 0.15, 0, 6, { rx: Math.PI });
    }
    for (const y of [0.7, 1.45]) b.box(inner, 0.1, 0.12, '#3a4057', 0, y, 0.06);
    const seg = Math.max(2, Math.round(inner / 0.45));
    for (let i = 0; i < seg; i++) b.box(inner / seg, 0.3, 0.2, i % 2 ? '#ffd84d' : '#2b2140', -inner / 2 + (i + 0.5) * (inner / seg), 2.45, 0);
    return b.build();
  });
}

/** Obstaculos do mundo `dungeon`. Origem: centro lateral, z da entidade, chao. */
export function dungeonObstacle(kind: ObstacleKind, e: Entity, kit: WorldKit, fp: Footprint): THREE.Object3D {
  const { mat, geo, mesh, hash } = kit;
  const g = new THREE.Group();
  const vc = vcMat(kit);
  const w = q(fp.w);
  switch (kind) {
    case 'rock': {
      if (hash(e.id * 1.7 + 3) > 0.5) {
        g.add(mesh(skeletonGeo(kit), vc));
      } else {
        g.add(mesh(barrelGeo(kit), vc, -0.17, 0, 0));
        const c = mesh(crateGeo(kit), vc, 0.22, 0, 0.04); c.rotation.y = 0.35; c.scale.setScalar(0.9);
        const top = mesh(crateGeo(kit), vc, -0.17, 0.57, 0); top.scale.setScalar(0.55); top.rotation.y = -0.3;
        g.add(c, top);
      }
      break;
    }
    case 'log': {
      g.add(mesh(hash(e.id * 2.3 + 1) > 0.5 ? pillarGeo(kit, w) : beamGeo(kit, w), vc));
      break;
    }
    case 'branch': {
      const c = chandelierGeo(kit, w);
      g.add(mesh(c.body, vc));
      g.add(mesh(c.flames, glowMat(kit, '#ffae2e', 1.2), 0, 0, 0, false));
      for (const x of c.candles) g.add(halo('#ffa43a', 1.3, 0.7, x, 2.0, 0));
      g.add(halo('#ffa43a', 3.2, 0.25, 0, 1.9, -0.2));
      break;
    }
    case 'fence': {
      g.add(mesh(portcullisGeo(kit, w), vc));
      for (const s of [-1, 1]) g.add(halo('#ffb347', 1.6, 0.6, s * (w / 2 - 0.27), 3.12, 0));
      break;
    }
    case 'mud': {
      const slime = mat('#6fcf23', { rough: 0.15, emissive: '#2f8a00', ei: 0.45 });
      const rimM = mat('#3f8a12', { rough: 0.5 });
      const blobs: [number, number, number, number][] = [[0, 0, 1, 1], [-0.3, 0.25, 0.55, 0.7], [0.32, -0.2, 0.5, 0.65], [0.0, 0.35, 0.4, 0.5]];
      const disc = geo('dgSlime', () => new THREE.CylinderGeometry(0.5, 0.5, 0.07, 22));
      for (const [x, z, sx, sz] of blobs) {
        const m = mesh(disc, slime, x * w * 0.5, 0.04, z * 1.4, false);
        m.scale.set(w * sx, 1, 3.0 * sz); g.add(m);
      }
      const rim = mesh(geo('dgSlimeRim', () => new THREE.TorusGeometry(0.5, 0.04, 4, 22)), rimM, 0, 0.08, 0, false);
      rim.rotation.x = Math.PI / 2; rim.scale.set(w, 3.0, 1); g.add(rim);
      const bub = geo('dgBub', () => new THREE.SphereGeometry(0.12, 7, 5));
      const bm = mat('#c4f76a', { rough: 0.1, emissive: '#7ad02a', ei: 0.5 });
      for (let i = 0; i < 7; i++) {
        const b = mesh(bub, bm, (hash(e.id + i) - 0.5) * w * 0.7, 0.1, (hash(e.id * 3 + i) - 0.5) * 2.2, false);
        b.scale.setScalar(0.6 + hash(e.id + i * 5) * 0.9); g.add(b);
      }
      g.add(halo('#8be03c', Math.max(w, 2.6) * 1.2, 0.35, 0, 0.3, 0));
      break;
    }
    case 'turbo': {
      const pad = new THREE.Mesh(geo('pad', () => new THREE.PlaneGeometry(1, 1)), kit.padMat);
      pad.scale.set(fp.w, 2.6, 1); pad.rotation.x = -Math.PI / 2; pad.position.y = 0.05;
      const edge = new THREE.Mesh(geo('dgPadEdge', () => new THREE.PlaneGeometry(1, 1)), new THREE.MeshBasicMaterial({ color: '#0b6f8a' }));
      edge.scale.set(fp.w + 0.3, 2.9, 1); edge.rotation.x = -Math.PI / 2; edge.position.y = 0.045;
      g.add(edge, pad);
      const cg = geo('dgChev', () => {
        const sh = new THREE.Shape();
        sh.moveTo(-0.55, -0.3); sh.lineTo(0, 0.25); sh.lineTo(0.55, -0.3); sh.lineTo(0.55, -0.62); sh.lineTo(0, -0.07); sh.lineTo(-0.55, -0.62); sh.closePath();
        return new THREE.ShapeGeometry(sh);
      });
      const cols = Math.max(1, Math.round(fp.w / 1.6));
      for (let c = 0; c < cols; c++) for (let i = 0; i < 3; i++) {
        const a = new THREE.Mesh(cg, kit.chevMats[i] as THREE.MeshBasicMaterial);
        a.rotation.x = -Math.PI / 2; a.position.set(-fp.w / 2 + (c + 0.5) * (fp.w / cols), 0.07, -0.9 + i * 0.85);
        g.add(a);
      }
      g.add(halo(DUNGEON_TURBO, fp.w * 1.4, 0.55, 0, 0.5, 0));
      break;
    }
    default: break;
  }
  return g;
}

/** Itens: moeda de ouro com estrela em relevo, coracao rubi e estrela dourada. */
export function dungeonPickup(kind: PickupKind, _e: Entity, kit: WorldKit): PickupBuild {
  const { mat, geo, mesh } = kit;
  const core = new THREE.Group();
  const starShape = (ro: number, ri: number): THREE.Shape => {
    const s = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? ri : ro; const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r); else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    return s;
  };
  switch (kind) {
    case 'coin': {
      const gold = mat('#ffc400', { rough: 0.25, metal: 0.55, emissive: '#ff9a00', ei: 0.55 });
      const face = mat('#ffe066', { rough: 0.2, metal: 0.4, emissive: '#ffb800', ei: 0.6 });
      core.add(mesh(geo('dgCoinDisc', () => new THREE.CylinderGeometry(0.42, 0.42, 0.1, 22).rotateX(Math.PI / 2)), gold, 0, 0, 0, false));
      core.add(mesh(geo('dgCoinRim', () => new THREE.TorusGeometry(0.4, 0.06, 6, 22)), face, 0, 0, 0, false));
      const st = geo('dgCoinStar', () => new THREE.ExtrudeGeometry(starShape(0.24, 0.1), { depth: 0.03, bevelEnabled: false }));
      core.add(mesh(st, face, 0, 0, 0.05, false));
      const back = mesh(st, face, 0, 0, -0.05, false); back.rotation.y = Math.PI; core.add(back);
      return { core, spin: 3.2 };
    }
    case 'heart': {
      const s = new THREE.Shape();
      s.moveTo(0, 0.25); s.bezierCurveTo(0, 0.4, -0.3, 0.5, -0.4, 0.3); s.bezierCurveTo(-0.5, 0.05, -0.2, -0.1, 0, -0.3);
      s.bezierCurveTo(0.2, -0.1, 0.5, 0.05, 0.4, 0.3); s.bezierCurveTo(0.3, 0.5, 0, 0.4, 0, 0.25);
      const hg = geo('dgHeart', () => { const x = new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.06, bevelSegments: 2 }); x.center(); return x; });
      const m = mesh(hg, mat('#ff2d5e', { rough: 0.2, emissive: '#b00033', ei: 0.7 }), 0, 0, 0, false);
      m.scale.setScalar(1.5);
      const shine = mesh(geo('dgShine', () => new THREE.SphereGeometry(0.06, 6, 4)), new THREE.MeshBasicMaterial({ color: '#ffffff' }), -0.2, 0.22, 0.3, false);
      shine.scale.set(1.2, 1.8, 0.6);
      core.add(m, shine);
      return { core, spin: 2.4 };
    }
    default: {
      const sg = geo('dgStar', () => { const x = new THREE.ExtrudeGeometry(starShape(0.5, 0.22), { depth: 0.14, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 2 }); x.center(); return x; });
      const m = mesh(sg, mat('#ffe14d', { rough: 0.3, metal: 0.2, emissive: '#ffb300', ei: 0.8 }), 0, 0, 0, false);
      m.scale.setScalar(1.6);
      core.add(m);
      return { core, spin: 2.8 };
    }
  }
}
