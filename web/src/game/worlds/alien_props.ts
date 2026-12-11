import * as THREE from 'three';
import type { Entity } from '../../core/track';
import { alienParts, crystalGeo, mergeParts, saucerParts, sphere, type Part } from './alien_geom';
import { fxMat, fxMesh, glowSprite, sm, vcMat, VC_CRYSTAL, VC_GLOW_A, VC_GLOW_B, VC_SOLID, VC_SHINY } from './alien_mats';
import type { WorldKit } from './helpers';
import type { Footprint, ObstacleKind, PickupBuild, PickupKind } from './types';

const SKINS: readonly [string, string, string][] = [['#74ff4f', '#d4ffb0', '#ff7ad9'], ['#4de8d6', '#c4fff6', '#ffe14d'], ['#b784ff', '#e6d4ff', '#9dff3a']];

/** Grupo de pedras de cratera com cristais (pula; ~0.74 m de largura por pedra, altura <= 0.7 m). */
function rockObstacle(kit: WorldKit, fp: Footprint, e: Entity): THREE.Group {
  const g = new THREE.Group();
  const CL_W = 0.8;
  const n = Math.max(1, Math.round(fp.w / 0.9)), sp = fp.w / n, k = sp / CL_W, sy = Math.min(1, k);
  const baseG = kit.geo('a_rock', () => mergeParts([
    { g: new THREE.DodecahedronGeometry(0.3, 0), color: '#6a4bb0', pos: [0, 0.13, 0], scale: [1.25, 0.5, 1.3] },
    { g: new THREE.DodecahedronGeometry(0.17, 0), color: '#8a6ad0', pos: [0.3, 0.07, 0.2], scale: [1, 0.55, 1] },
    { g: new THREE.DodecahedronGeometry(0.14, 0), color: '#5a3d9e', pos: [-0.32, 0.06, -0.2], scale: [1, 0.55, 1] },
    { g: new THREE.CircleGeometry(0.4, 12), color: '#3be8ff', pos: [0, 0.012, 0], rot: [-Math.PI / 2, 0, 0], scale: [1, 0.85, 1] },
  ]));
  const crysG = kit.geo('a_crys', () => mergeParts([
    { g: crystalGeo(0.66, 0.15), color: '#34e6ff', pos: [0, 0.03, 0], rot: [0.1, 0, 0.08] },
    { g: crystalGeo(0.48, 0.12), color: '#ff4fd8', pos: [-0.27, 0.02, 0.1], rot: [0, 0, 0.28] },
    { g: crystalGeo(0.4, 0.11), color: '#b8ff4a', pos: [0.28, 0.02, -0.05], rot: [0, 0, -0.32] },
    { g: crystalGeo(0.28, 0.09), color: '#34e6ff', pos: [0.08, 0.02, 0.3], rot: [0.3, 0, 0] },
  ]));
  const bm = vcMat(kit, VC_SOLID), cm = vcMat(kit, VC_CRYSTAL);
  for (let i = 0; i < n; i++) {
    const c = new THREE.Group();
    c.position.x = -fp.w / 2 + (i + 0.5) * sp;
    c.rotation.y = kit.hash(e.id * 7 + i) * 6.28;
    c.scale.set(k, sy, k);
    c.add(kit.mesh(baseG, bm, 0, 0, 0, true), kit.mesh(crysG, cm, 0, 0, 0, false));
    g.add(c);
  }
  return g;
}

/** Fileira de alienigenas filhotes parados de maos dadas com um cordao de luz (pula; altura <= 0.55 m). */
function logObstacle(kit: WorldKit, fp: Footprint): THREE.Group {
  const g = new THREE.Group();
  const w = fp.w, n = Math.max(2, Math.round(w / 1.0)), sp = w / n;
  const key = `a_row${n}_${w.toFixed(1)}`;
  const body = kit.geo(`${key}b`, () => mergeParts(Array.from({ length: n }, (_, i): Part => {
    const s = SKINS[i % SKINS.length] as [string, string, string];
    return { g: mergeParts(alienParts(s[0], s[1], s[2]).body), color: null, pos: [-w / 2 + (i + 0.5) * sp, 0.02, 0], rot: [0, Math.PI, 0], scale: [0.5, 0.5, 0.5] };
  })));
  const glow = kit.geo(`${key}g`, () => mergeParts(Array.from({ length: n }, (_, i): Part => {
    const s = SKINS[i % SKINS.length] as [string, string, string];
    return { g: mergeParts(alienParts(s[0], s[1], s[2]).glow), color: null, pos: [-w / 2 + (i + 0.5) * sp, 0.02, 0], rot: [0, Math.PI, 0], scale: [0.5, 0.5, 0.5] };
  })));
  g.add(kit.mesh(body, vcMat(kit, VC_SHINY), 0, 0, 0, true), kit.mesh(glow, vcMat(kit, VC_GLOW_A), 0, 0, 0, false));
  // cordao de luz entre as maos + placa de chao com borda neon (largura total = colisor)
  const cord = kit.mesh(kit.geo('a_cord', () => new THREE.CylinderGeometry(0.03, 0.03, 1, 6).rotateZ(Math.PI / 2)), sm(kit, 'laser'), 0, 0.17, 0, false);
  cord.scale.x = w;
  const plate = kit.mesh(kit.geo('a_plate', () => new THREE.BoxGeometry(1, 0.05, 0.8)), sm(kit, 'metalDark'), 0, 0.025, 0, false);
  plate.scale.x = w;
  g.add(cord, plate);
  for (const sz of [-1, 1]) {
    const edge = kit.mesh(kit.geo('a_pedge', () => new THREE.BoxGeometry(1, 0.04, 0.05)), sm(kit, 'ledA'), 0, 0.06, sz * 0.4, false);
    edge.scale.x = w; g.add(edge);
  }
  return g;
}

/** OVNIs pairando baixos com facho de luz (agachar: casco a 0.9 m do chao, topo a ~2.3 m). */
function branchObstacle(kit: WorldKit, fp: Footprint): THREE.Group {
  const g = new THREE.Group();
  const n = Math.max(1, Math.round(fp.w / 2.0)), sp = fp.w / n, d = sp * 0.95;
  const key = `a_ufo${d.toFixed(2)}`;
  const parts = saucerParts(d, 0.92);
  const hullG = kit.geo(`${key}h`, () => mergeParts(parts.hull));
  const aG = kit.geo(`${key}a`, () => mergeParts(parts.lightsA));
  const bG = kit.geo(`${key}b`, () => mergeParts(parts.lightsB));
  const domeG = kit.geo(`${key}d`, () => parts.dome);
  const beamG = kit.geo(`${key}beam`, () => new THREE.CylinderGeometry(0.28, d * 0.4, 0.92, 16, 1, true).translate(0, 0.46, 0));
  const floorG = kit.geo(`${key}floor`, () => new THREE.CircleGeometry(d * 0.4, 18).rotateX(-Math.PI / 2));
  const domeM = kit.mat('#8ef4ff', { rough: 0.05, emissive: '#35e6ff', ei: 0.4 });
  if (!domeM.transparent) { domeM.transparent = true; domeM.opacity = 0.45; domeM.depthWrite = false; domeM.needsUpdate = true; }
  const hullM = vcMat(kit, VC_SHINY), aM = vcMat(kit, VC_GLOW_A), bM = vcMat(kit, VC_GLOW_B);
  for (let i = 0; i < n; i++) {
    const x = -fp.w / 2 + (i + 0.5) * sp;
    const s = new THREE.Group();
    s.position.set(x, 0, 0);
    s.add(kit.mesh(hullG, hullM, 0, 0, 0, true), kit.mesh(aG, aM, 0, 0, 0, false), kit.mesh(bG, bM, 0, 0, 0, false));
    s.add(kit.mesh(domeG, domeM, 0, 0, 0, false));
    s.add(fxMesh(beamG, fxMat('#d7ff7a', 0.2)), fxMesh(floorG, fxMat('#d7ff7a', 0.35), 0, 0.03, 0));
    g.add(s);
  }
  return g;
}

/** Cerca de energia: pilares com orbes, tres cordas de laser e campo translucido (2.5 m de altura). */
function fenceObstacle(kit: WorldKit, fp: Footprint): THREE.Group {
  const g = new THREE.Group();
  const w = fp.w, n = Math.max(2, Math.round(w / 2.2) + 1);
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (i / (n - 1)) * w;
    g.add(
      kit.mesh(kit.geo('a_post', () => new THREE.CylinderGeometry(0.16, 0.2, 2.0, 8)), sm(kit, 'metal'), x, 1.0, 0),
      kit.mesh(kit.geo('a_pbase', () => new THREE.CylinderGeometry(0.34, 0.4, 0.25, 8)), sm(kit, 'metalDark'), x, 0.125, 0),
      kit.mesh(kit.geo('a_pring', () => new THREE.TorusGeometry(0.2, 0.05, 5, 12).rotateX(Math.PI / 2)), sm(kit, 'ledA'), x, 1.55, 0, false),
      kit.mesh(kit.geo('a_orb', () => sphere(0.24, 10, 8)), sm(kit, 'laser'), x, 2.26, 0, false),
    );
  }
  for (const y of [0.55, 1.2, 1.85]) {
    const bar = kit.mesh(kit.geo('a_bar', () => new THREE.CylinderGeometry(0.06, 0.06, 1, 6).rotateZ(Math.PI / 2)), sm(kit, 'laser'), 0, y, 0, false);
    bar.scale.x = w; g.add(bar);
  }
  const field = fxMesh(kit.geo('a_field', () => new THREE.PlaneGeometry(1, 2.0)), fxMat('#ff2fd1', 0.13), 0, 1.15, 0);
  field.scale.x = w; g.add(field);
  return g;
}

/** Poca de gosma verde borbulhante (lenta; 3 m de profundidade). */
function mudObstacle(kit: WorldKit, e: Entity, fp: Footprint): THREE.Group {
  const g = new THREE.Group();
  const w = fp.w;
  const blobs: [number, number, number, number][] = [[0, 0, 1, 1], [-0.3, 0.25, 0.55, 0.7], [0.32, -0.2, 0.5, 0.65], [0, 0.35, 0.4, 0.5]];
  for (const [x, z, sx, sz] of blobs) {
    const m = kit.mesh(kit.geo('a_slime', () => new THREE.CylinderGeometry(0.5, 0.5, 0.07, 22)), sm(kit, 'slime'), x * w * 0.5, 0.04, z * 1.4, false);
    m.scale.set(w * sx, 1, 3.0 * sz); g.add(m);
  }
  const rim = kit.mesh(kit.geo('a_slimerim', () => new THREE.TorusGeometry(0.5, 0.03, 4, 22).rotateX(Math.PI / 2)), sm(kit, 'slimeRim'), 0, 0.08, 0, false);
  rim.scale.set(w, 1, 3.0); g.add(rim);
  for (let i = 0; i < 7; i++) {
    const r = 0.07 + kit.hash(e.id * 5 + i) * 0.14;
    const b = kit.mesh(kit.geo('a_bubble', () => new THREE.SphereGeometry(1, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2)), sm(kit, 'slimeBubble'), (kit.hash(e.id + i) - 0.5) * w * 0.7, 0.07, (kit.hash(e.id * 3 + i) - 0.5) * 2.4, false);
    b.scale.setScalar(r); g.add(b);
  }
  return g;
}

/** Placa de turbo com setas animadas (materiais do kit). */
function turboObstacle(kit: WorldKit, fp: Footprint): THREE.Group {
  const g = new THREE.Group();
  const w = fp.w;
  const pad = new THREE.Mesh(kit.geo('a_pad', () => new THREE.PlaneGeometry(1, 1)), kit.padMat);
  pad.scale.set(w, 2.6, 1); pad.rotation.x = -Math.PI / 2; pad.position.y = 0.05;
  const edge = new THREE.Mesh(kit.geo('a_padedge', () => new THREE.PlaneGeometry(1, 1)), new THREE.MeshBasicMaterial({ color: '#0b2a4a' }));
  edge.scale.set(w + 0.3, 2.9, 1); edge.rotation.x = -Math.PI / 2; edge.position.y = 0.045;
  g.add(edge, pad);
  const cg = kit.geo('a_chev', () => {
    const sh = new THREE.Shape();
    sh.moveTo(-0.55, -0.3); sh.lineTo(0, 0.25); sh.lineTo(0.55, -0.3); sh.lineTo(0.55, -0.62); sh.lineTo(0, -0.07); sh.lineTo(-0.55, -0.62); sh.closePath();
    return new THREE.ShapeGeometry(sh);
  });
  const cols = Math.max(1, Math.round(w / 1.6));
  for (let c = 0; c < cols; c++) {
    for (let i = 0; i < 3; i++) {
      const a = new THREE.Mesh(cg, kit.chevMats[i] as THREE.MeshBasicMaterial);
      a.rotation.x = -Math.PI / 2; a.position.set(-w / 2 + (c + 0.5) * (w / cols), 0.07, -0.9 + i * 0.85);
      g.add(a);
    }
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    g.add(kit.mesh(kit.geo('a_corner', () => sphere(0.1, 6, 4)), sm(kit, 'ledA'), sx * (w / 2 + 0.1), 0.1, sz * 1.3, false));
  }
  const gl = glowSprite('#3dffb0', 1, 0.5);
  gl.scale.set(w * 1.4, 1.2, 1); gl.position.y = 0.6;
  g.add(gl);
  return g;
}

/** Obstaculos do planeta alien. Origem: centro lateral da entidade, z da entidade, chao. */
export function alienObstacle(kind: ObstacleKind, e: Entity, kit: WorldKit, fp: Footprint): THREE.Object3D {
  switch (kind) {
    case 'rock': return rockObstacle(kit, fp, e);
    case 'log': return logObstacle(kit, fp);
    case 'branch': return branchObstacle(kit, fp);
    case 'fence': return fenceObstacle(kit, fp);
    case 'mud': return mudObstacle(kit, e, fp);
    default: return turboObstacle(kit, fp);
  }
}

/** Itens do planeta alien: cristal de energia (moeda), coracao e estrela neon. O `core` gira; o halo e da cena. */
export function alienPickup(kind: PickupKind, _e: Entity, kit: WorldKit): PickupBuild {
  const { mat, geo, mesh } = kit;
  const core = new THREE.Group();
  switch (kind) {
    case 'coin': {
      const gem = mat('#3be8ff', { rough: 0.15, emissive: '#17c8ff', ei: 0.85 });
      const inner = mat('#e4ffff', { rough: 0.2, emissive: '#bffcff', ei: 1 });
      const body = mesh(geo('a_gem', () => new THREE.OctahedronGeometry(0.34, 0).scale(1, 1.5, 1)), gem, 0, 0, 0, false);
      const eye = mesh(geo('a_gemin', () => new THREE.OctahedronGeometry(0.17, 0).scale(1, 1.5, 1)), inner, 0, 0, 0, false);
      const ring = mesh(geo('a_gemring', () => new THREE.TorusGeometry(0.46, 0.035, 5, 24)), mat('#ff7ad9', { rough: 0.2, emissive: '#ff2fd1', ei: 1 }), 0, 0, 0, false);
      ring.rotation.x = Math.PI / 2 + 0.45;
      core.add(body, eye, ring);
      return { core, spin: 3 };
    }
    case 'heart': {
      const s = new THREE.Shape();
      s.moveTo(0, 0.25); s.bezierCurveTo(0, 0.4, -0.3, 0.5, -0.4, 0.3); s.bezierCurveTo(-0.5, 0.05, -0.2, -0.1, 0, -0.3);
      s.bezierCurveTo(0.2, -0.1, 0.5, 0.05, 0.4, 0.3); s.bezierCurveTo(0.3, 0.5, 0, 0.4, 0, 0.25);
      const hg = geo('a_heart', () => { const x = new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.06, bevelSegments: 3 }); x.center(); return x; });
      const m = mesh(hg, mat('#ff3d9a', { rough: 0.25, emissive: '#d4005f', ei: 0.7 }), 0, 0, 0, false);
      m.scale.setScalar(1.5);
      const shine = mesh(geo('a_shine', () => sphere(0.06, 6, 4)), new THREE.MeshBasicMaterial({ color: '#ffffff' }), -0.2, 0.22, 0.3, false);
      shine.scale.set(1.2, 1.8, 0.6);
      core.add(m, shine);
      return { core, spin: 2.4 };
    }
    default: {
      const sg = geo('a_star', () => {
        const s = new THREE.Shape();
        for (let i = 0; i < 10; i++) {
          const r = i % 2 ? 0.22 : 0.5, a = (i / 10) * Math.PI * 2 + Math.PI / 2;
          if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r); else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        const x = new THREE.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 2 });
        x.center(); return x;
      });
      const st = mesh(sg, mat('#ffe14d', { rough: 0.3, metal: 0.2, emissive: '#ffb300', ei: 0.9 }), 0, 0, 0, false);
      st.scale.setScalar(1.6);
      core.add(st);
      return { core, spin: 2.8 };
    }
  }
}
