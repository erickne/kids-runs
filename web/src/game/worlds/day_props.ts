import * as THREE from 'three';
import { glowTexture } from '../effects';
import { ITEM_COLORS, WORLD } from '../palette';
import type { Entity } from '../../core/track';
import type { WorldKit } from './helpers';
import type { Footprint, ObstacleKind, PickupBuild, PickupKind } from './types';

/** Obstaculos do mundo `day`. Origem: centro lateral da entidade, z da entidade, chao. */
export function dayObstacle(kind: ObstacleKind, e: Entity, kit: WorldKit, fp: Footprint): THREE.Object3D {
  const { mat, geo, mesh, hash } = kit;
  const w = fp.w;
  const g = new THREE.Group();
  const add = (...o: THREE.Object3D[]) => o.forEach((x) => g.add(x));
  switch (kind) {
    case 'rock': {
      const s = Math.max(1, w / 1.0);
      const body = mesh(geo('rock', () => new THREE.IcosahedronGeometry(0.62, 0)), mat('#9c98c0', { rough: 0.9 }), 0, 0.38, 0);
      body.scale.set(s, 0.9, 1.15);
      const side = mesh(geo('rock2', () => new THREE.DodecahedronGeometry(0.34, 0)), mat('#8a86ad', { rough: 0.9 }), s * 0.5, 0.2, 0.35);
      const moss = mesh(geo('moss', () => new THREE.SphereGeometry(0.4, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2)), mat('#5fcf6a'), -s * 0.12, 0.62, 0.05);
      moss.scale.set(Math.max(1, s * 0.7), 0.5, 0.9);
      add(body, side, moss);
      break;
    }
    case 'log': {
      const bark = mesh(geo('logcyl', () => new THREE.CylinderGeometry(0.3, 0.3, 1, 14)), mat('#a86d40'), 0, 0.3, 0);
      bark.rotation.z = Math.PI / 2; bark.scale.set(1, w, 1);
      add(bark);
      for (const sx of [-1, 1]) {
        const cap = mesh(geo('logcap', () => new THREE.CylinderGeometry(0.27, 0.27, 0.05, 14)), mat('#f0cf9a'), sx * (w / 2 + 0.01), 0.3, 0, false);
        cap.rotation.z = Math.PI / 2;
        const ring = mesh(geo('logring', () => new THREE.TorusGeometry(0.16, 0.02, 4, 12)), mat('#b98650'), sx * (w / 2 + 0.04), 0.3, 0, false);
        ring.rotation.y = Math.PI / 2;
        add(cap, ring);
        const band = mesh(geo('logband', () => new THREE.CylinderGeometry(0.325, 0.325, 0.12, 14)), mat('#7d4b2a'), sx * w * 0.28, 0.3, 0);
        band.rotation.z = Math.PI / 2; add(band);
      }
      add(mesh(geo('leaf', () => new THREE.SphereGeometry(0.16, 6, 4)), mat('#5fcf6a'), w * 0.12, 0.62, 0.05, false));
      break;
    }
    case 'branch': {
      // passagem baixa: tronco suspenso com folhagem; a crianca agacha por baixo
      for (const sx of [-1, 1]) add(mesh(geo('bpost', () => new THREE.CylinderGeometry(0.17, 0.22, 2.6, 8)), mat('#8a5a3c'), sx * (w / 2 - 0.1), 1.3, 0));
      const beam = mesh(geo('bbeam', () => new THREE.BoxGeometry(1, 0.42, 0.55)), mat('#a86d40'), 0, 0.98, 0);
      beam.scale.x = w;
      const warn = geo('bwarn', () => new THREE.BoxGeometry(0.5, 0.44, 0.58));
      const n = Math.max(2, Math.round(w / 1.0));
      for (let i = 0; i < n; i++) add(mesh(warn, mat(i % 2 ? '#ffd84d' : '#2b2140'), -w / 2 + (i + 0.5) * (w / n), 0.98, 0, false));
      const tops = Math.max(2, Math.round(w / 0.9));
      for (let i = 0; i < tops; i++) {
        const l = mesh(geo('bleaf', () => new THREE.IcosahedronGeometry(0.55, 0)), mat(i % 2 ? '#3cb56a' : '#58c566'), -w / 2 + (i + 0.5) * (w / tops), 1.85 + (i % 2) * 0.15, 0);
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
        const p = mesh(geo(`plank${pw.toFixed(2)}`, () => new THREE.BoxGeometry(pw, 2.0, 0.22)), mat(col), x, 1.0, 0);
        const tip = mesh(geo(`tip${pw.toFixed(2)}`, () => new THREE.ConeGeometry(pw * 0.72, 0.5, 4)), mat(col), x, 2.25, 0);
        tip.rotation.y = Math.PI / 4;
        add(p, tip);
      }
      for (const y of [0.55, 1.5]) {
        const r = mesh(geo('rail', () => new THREE.BoxGeometry(1, 0.2, 0.3)), mat('#e0453a'), 0, y, -0.02);
        r.scale.x = w + 0.2; add(r);
      }
      for (const sx of [-1, 1]) add(mesh(geo('fpost', () => new THREE.BoxGeometry(0.3, 2.4, 0.34)), mat('#b9772f'), sx * (w / 2 + 0.05), 1.2, 0));
      break;
    }
    case 'mud': {
      const mud = mat('#6b4423', { rough: 0.22 });
      const blobs: [number, number, number, number][] = [[0, 0, 1, 1], [-0.3, 0.25, 0.55, 0.7], [0.32, -0.2, 0.5, 0.65], [0.0, 0.35, 0.4, 0.5]];
      for (const [x, z, sx, sz] of blobs) {
        const m = mesh(geo('mud', () => new THREE.CylinderGeometry(0.5, 0.5, 0.07, 22)), mud, x * w * 0.5, 0.04, z * 1.4, false);
        m.scale.set(w * sx, 1, 3.0 * sz); add(m);
      }
      const rim = mesh(geo('mudrim', () => new THREE.TorusGeometry(0.5, 0.025, 4, 22)), mat('#8d5d33'), 0, 0.08, 0, false);
      rim.rotation.x = Math.PI / 2; rim.scale.set(w, 3.0, 1); add(rim);
      for (let i = 0; i < 6; i++) add(mesh(geo('bub', () => new THREE.SphereGeometry(0.1, 6, 4)), mat('#a5753f', { rough: 0.1 }), (hash(e.id + i) - 0.5) * w * 0.7, 0.1, (hash(e.id * 3 + i) - 0.5) * 2.2, false));
      break;
    }
    case 'turbo': {
      const pad = new THREE.Mesh(geo('pad', () => new THREE.PlaneGeometry(1, 1)), kit.padMat);
      pad.scale.set(w, 2.6, 1); pad.rotation.x = -Math.PI / 2; pad.position.y = 0.05;
      const edge = new THREE.Mesh(geo('padedge', () => new THREE.PlaneGeometry(1, 1)), new THREE.MeshBasicMaterial({ color: '#0a9b5a' }));
      edge.scale.set(w + 0.3, 2.9, 1); edge.rotation.x = -Math.PI / 2; edge.position.y = 0.045;
      add(edge, pad);
      const cg = geo('chev', () => {
        const sh = new THREE.Shape();
        sh.moveTo(-0.55, -0.3); sh.lineTo(0, 0.25); sh.lineTo(0.55, -0.3); sh.lineTo(0.55, -0.62); sh.lineTo(0, -0.07); sh.lineTo(-0.55, -0.62); sh.closePath();
        return new THREE.ShapeGeometry(sh);
      });
      const cols = Math.max(1, Math.round(w / 1.6));
      for (let c = 0; c < cols; c++) {
        for (let i = 0; i < 3; i++) {
          const a = new THREE.Mesh(cg, kit.chevMats[i] as THREE.MeshBasicMaterial);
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
  return g;
}

/** Itens coletaveis do mundo `day`: o `core` gira; o halo e comum (entities.ts). */
export function dayPickup(kind: PickupKind, _e: Entity, kit: WorldKit): PickupBuild {
  const { mat, geo, mesh } = kit;
  const core = new THREE.Group();
  switch (kind) {
    case 'coin': {
      const gold = mat('#ffc400', { rough: 0.25, metal: 0.55, emissive: '#ff9a00', ei: 0.55 });
      const face = mat('#ffe066', { rough: 0.2, metal: 0.4, emissive: '#ffb800', ei: 0.6 });
      const disc = mesh(geo('coin', () => new THREE.CylinderGeometry(0.42, 0.42, 0.1, 22)), gold, 0, 0, 0, false);
      const rim = mesh(geo('coinrim', () => new THREE.TorusGeometry(0.4, 0.06, 6, 22)), face, 0, 0, 0, false);
      const inner = mesh(geo('coininner', () => new THREE.CylinderGeometry(0.27, 0.27, 0.13, 16)), face, 0, 0, 0, false);
      const out = mesh(geo('coinout', () => new THREE.CylinderGeometry(0.5, 0.5, 0.06, 22)), mat('#b36a00'), 0, 0, 0, false);
      rim.rotation.x = Math.PI / 2;
      const holder = new THREE.Group(); holder.add(disc, rim, inner, out); holder.rotation.x = Math.PI / 2;
      core.add(holder);
      return { core, spin: 3.2 };
    }
    case 'heart': {
      const s = new THREE.Shape();
      s.moveTo(0, 0.25); s.bezierCurveTo(0, 0.4, -0.3, 0.5, -0.4, 0.3); s.bezierCurveTo(-0.5, 0.05, -0.2, -0.1, 0, -0.3);
      s.bezierCurveTo(0.2, -0.1, 0.5, 0.05, 0.4, 0.3); s.bezierCurveTo(0.3, 0.5, 0, 0.4, 0, 0.25);
      const hg = geo('heart', () => { const x = new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.06, bevelSegments: 3 }); x.center(); return x; });
      const m = mesh(hg, mat(ITEM_COLORS.heart.core, { rough: 0.3, emissive: '#b00033', ei: 0.6 }), 0, 0, 0, false);
      m.scale.setScalar(1.5);
      const shine = mesh(geo('shine', () => new THREE.SphereGeometry(0.06, 6, 4)), new THREE.MeshBasicMaterial({ color: '#ffffff' }), -0.2, 0.22, 0.3, false);
      shine.scale.set(1.2, 1.8, 0.6);
      core.add(m, shine);
      return { core, spin: 2.4 };
    }
    default: {
      const sg = geo('star', () => {
        const s = new THREE.Shape();
        for (let i = 0; i < 10; i++) {
          const r = i % 2 ? 0.22 : 0.5; const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
          if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r); else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        const x = new THREE.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 2 });
        x.center(); return x;
      });
      core.add(mesh(sg, mat('#ffe14d', { rough: 0.3, metal: 0.2, emissive: '#ffb300', ei: 0.8 }), 0, 0, 0, false));
      (core.children[0] as THREE.Object3D).scale.setScalar(1.6);
      return { core, spin: 2.8 };
    }
  }
}
