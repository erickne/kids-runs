import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROAD_WIDTH_M } from '../palette';
import { crystalGeo } from './alien_geom';
import { glowSprite, makePulse, sm } from './alien_mats';
import type { WorldKit } from './helpers';
import { SCENERY_N, SCENERY_SP, type Scenery } from './types';

const col = (h: string): THREE.Color => new THREE.Color(h);
const TREE = [col('#46e0c8'), col('#ff7ad9'), col('#9dff6a'), col('#8fa0ff')];
const TIPS = [col('#ffe14d'), col('#ff4fd8'), col('#35e6ff')];
const CAPS = [col('#ff4fd8'), col('#35e6ff'), col('#ffb347'), col('#a66bff')];
const PEBBLE = [col('#9a7ae0'), col('#6fd9d0'), col('#c59cff')];

const glass = (c: string, op: number, ei: number): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: ei, transparent: true, opacity: op, roughness: 0.15, flatShading: true });

/** Tentaculo afunilado ao longo de uma curva. Raio `r0` na base -> `r1` na ponta. */
function tentacle(pts: [number, number, number][], r0: number, r1: number): { body: THREE.BufferGeometry; tip: THREE.Vector3 } {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const T = 10, Rd = 6;
  const g = new THREE.TubeGeometry(curve, T, 1, Rd, false);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= T; i++) {
    curve.getPointAt(i / T, c);
    const r = r0 + (r1 - r0) * (i / T);
    for (let j = 0; j <= Rd; j++) { v.fromBufferAttribute(pos, i * (Rd + 1) + j).sub(c).multiplyScalar(r).add(c); pos.setXYZ(i * (Rd + 1) + j, v.x, v.y, v.z); }
  }
  g.deleteAttribute('uv');
  return { body: g, tip: curve.getPointAt(1) };
}

function treeGeometries(): { trunk: THREE.BufferGeometry; tips: THREE.BufferGeometry } {
  const defs: [number, number, number][][] = [
    [[0, 0, 0], [0.2, 1.3, 0], [0.9, 2.5, 0.1], [1.6, 3.4, 0], [1.7, 4.3, -0.1], [1.2, 4.9, -0.2]],
    [[0, 0, 0], [-0.3, 1.0, 0.1], [-1.0, 1.9, 0], [-1.7, 2.5, -0.1], [-2.1, 3.3, 0], [-1.9, 3.9, 0.1]],
    [[0, 0, 0], [0.1, 1.6, -0.1], [-0.2, 3.1, 0], [0.2, 4.4, 0.1], [0.1, 5.6, 0], [-0.5, 6.2, 0]],
  ];
  const bodies: THREE.BufferGeometry[] = [], tips: THREE.BufferGeometry[] = [];
  for (const d of defs) {
    const t = tentacle(d, 0.34, 0.12);
    bodies.push(t.body);
    const s = new THREE.SphereGeometry(0.34, 8, 6); s.translate(t.tip.x, t.tip.y + 0.15, t.tip.z); s.deleteAttribute('uv');
    tips.push(s);
  }
  const base = new THREE.SphereGeometry(0.55, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2); base.deleteAttribute('uv');
  bodies.push(base);
  const a = mergeGeometries(bodies, false), b = mergeGeometries(tips, false);
  if (!a || !b) throw new Error('treeGeometries');
  return { trunk: a, tips: b };
}

/**
 * Cenario instanciado do planeta alien: cristais gigantes, cogumelos-antena, arvores-tentaculo, crateras,
 * rochas flutuantes, cupulas/antenas de bases ao fundo e OVNIs passando ao longe. Sem alocar por quadro.
 */
export function alienScenery(kit: WorldKit): Scenery {
  const { geo, hash } = kit;
  const N = SCENERY_N, SP = SCENERY_SP, edge = ROAD_WIDTH_M / 2;
  const group = new THREE.Group();
  const pulse = makePulse(kit);
  const tmp = kit.tmp;
  const solid = (c: string, rough = 0.8): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color: c, roughness: rough, flatShading: true });
  const mk = (g: THREE.BufferGeometry, m: THREE.Material, n: number): THREE.InstancedMesh => {
    const im = new THREE.InstancedMesh(g, m, n);
    im.frustumCulled = false; im.count = 0; im.castShadow = false;
    group.add(im);
    return im;
  };
  const slot = (m: THREE.InstancedMesh): number => (m.count < m.instanceMatrix.count ? m.count++ : -1);
  const put = (m: THREE.InstancedMesh, i: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0, ry = 0, rz = 0): void => {
    if (i < 0) return;
    tmp.position.set(x, y, z); tmp.scale.set(sx, sy, sz); tmp.rotation.set(rx, ry, rz); tmp.updateMatrix();
    m.setMatrixAt(i, tmp.matrix);
  };
  const pick = (a: readonly THREE.Color[], r: number): THREE.Color => a[Math.floor(r * (a.length - 0.001))] as THREE.Color;

  const cg = geo('s_crystal', () => crystalGeo(1.45, 0.45));
  const crystals = [mk(cg, glass('#35e6ff', 0.84, 0.55), N * 12), mk(cg, glass('#ff4fd8', 0.84, 0.55), N * 12), mk(cg, glass('#a66bff', 0.84, 0.6), N * 12)];
  const tr = treeGeometries();
  const treeBody = mk(geo('s_tree', () => tr.trunk), solid('#ffffff', 0.6), N * 2);
  const treeTips = mk(geo('s_treetips', () => tr.tips), new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#666666', roughness: 0.3, flatShading: true }), N * 2);
  const stems = mk(geo('s_mstem', () => new THREE.CylinderGeometry(0.2, 0.3, 1, 7)), solid('#f0e6ff', 0.7), N * 2);
  const caps = mk(geo('s_mcap', () => new THREE.SphereGeometry(0.9, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2)), solid('#ffffff', 0.5), N * 2);
  const masts = mk(geo('s_mast', () => new THREE.CylinderGeometry(0.03, 0.05, 1, 5)), sm(kit, 'metalLight'), N * 2);
  const bulbs = mk(geo('s_mbulb', () => new THREE.SphereGeometry(0.13, 7, 5)), sm(kit, 'ledB'), N * 2);
  const rims = mk(geo('s_rim', () => new THREE.TorusGeometry(0.5, 0.12, 5, 14).rotateX(Math.PI / 2)), solid('#b48cff', 0.7), N * 2);
  const pits = mk(geo('s_pit', () => new THREE.CircleGeometry(0.5, 14).rotateX(-Math.PI / 2)), solid('#4a2a96', 0.9), N * 2);
  const pebbles = mk(geo('s_peb', () => new THREE.DodecahedronGeometry(0.4, 0)), solid('#ffffff', 0.8), N * 2);
  const FL = 48;
  const floats = mk(geo('s_float', () => new THREE.DodecahedronGeometry(1, 0)), solid('#7c5cc4', 0.85), FL);
  const floatGem = mk(geo('s_fgem', () => new THREE.ConeGeometry(0.4, 1, 6).rotateX(Math.PI)), glass('#35e6ff', 0.85, 0.7), FL);
  const fdata = new Float32Array(FL * 6);
  const domes = mk(geo('s_dome', () => new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2)), glass('#7ff0ff', 0.55, 0.35), N);
  const dbase = mk(geo('s_dbase', () => new THREE.CylinderGeometry(1.08, 1.2, 0.45, 12)), sm(kit, 'metal'), N);
  const spires = mk(geo('s_spire', () => new THREE.ConeGeometry(0.5, 1, 6).translate(0, 0.5, 0)), sm(kit, 'metalLight'), N);
  const beacons = mk(geo('s_beacon', () => new THREE.SphereGeometry(0.5, 8, 6)), sm(kit, 'ledA'), N);

  // OVNIs ao longe (animados por tempo)
  const UF = 8;
  const ufoBody = mk(geo('s_ufo', () => new THREE.SphereGeometry(1, 10, 6)), solid('#d9ccff', 0.4), UF);
  const ufoDome = mk(geo('s_ufod', () => new THREE.SphereGeometry(0.5, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2)), glass('#7ff0ff', 0.8, 0.8), UF);
  const ufoGlow: THREE.Sprite[] = [];
  for (let i = 0; i < UF; i++) {
    const s = glowSprite(i % 2 ? '#ff7ad9' : '#7ff0ff', 14, 0.7);
    ufoGlow.push(s); group.add(s);
    ufoBody.setColorAt(i, pick([col('#d9ccff'), col('#c0f6ff'), col('#ffd0f4')], hash(i * 3.7)));
  }
  ufoBody.count = UF; ufoDome.count = UF;
  if (ufoBody.instanceColor) ufoBody.instanceColor.needsUpdate = true;

  const all = [...crystals, treeBody, treeTips, stems, caps, masts, bulbs, rims, pits, pebbles, floats, floatGem, domes, dbase, spires, beacons];
  const rnd = (k: number, sd: number, n: number): number => hash(k * 97 + sd * 31 + n * 7.31);
  const cc = (i: number, n: number): number => (((i + n) % 3) + 3) % 3;

  const layout = (base: number): void => {
    for (const m of all) m.count = 0;
    for (let i = 0; i < N; i++) {
      const k = base + i, z = k * SP;
      for (const side of [-1, 1]) {
        const sd = side > 0 ? 1 : 0;
        // cristais gigantes (fileira de tras)
        if (rnd(k, sd, 1) < 0.6) {
          const lat = side * (edge + 12 + rnd(k, sd, 2) * 26), n = 2 + Math.floor(rnd(k, sd, 3) * 2);
          for (let j = 0; j < n; j++) {
            const h = 4 + rnd(k, sd, 4 + j) * 9, w = 0.9 + rnd(k, sd, 8 + j) * 1.5;
            const m = crystals[cc(k, j + sd)] as THREE.InstancedMesh;
            put(m, slot(m), lat + (j - 1) * 2.2, 0, z + (rnd(k, sd, 12 + j) - 0.5) * SP, w, h / 1.45, w, (rnd(k, sd, 16 + j) - 0.5) * 0.3, rnd(k, sd, 20 + j) * 6, (rnd(k, sd, 24 + j) - 0.5) * 0.3);
          }
        }
        // cristais pequenos junto a pista
        if (rnd(k, sd, 30) < 0.7) {
          const lat = side * (edge + 2.6 + rnd(k, sd, 31) * 5);
          for (let j = 0; j < 2; j++) {
            const h = 0.6 + rnd(k, sd, 32 + j) * 1.5, w = 0.5 + rnd(k, sd, 34 + j) * 0.5;
            const m = crystals[cc(k, j * 2 + sd + 1)] as THREE.InstancedMesh;
            put(m, slot(m), lat + j * 0.7, 0, z + rnd(k, sd, 36 + j) * SP, w, h / 1.45, w, 0, rnd(k, sd, 38 + j) * 6, (rnd(k, sd, 40 + j) - 0.5) * 0.4);
          }
        }
        // cogumelo-antena
        if (rnd(k, sd, 50) < 0.42) {
          const x = side * (edge + 4 + rnd(k, sd, 51) * 10), zz = z + rnd(k, sd, 52) * SP, s = 0.8 + rnd(k, sd, 53) * 1.2, hh = (1.4 + rnd(k, sd, 54) * 1.6) * s;
          const i1 = slot(stems);
          put(stems, i1, x, hh / 2, zz, s, hh, s);
          put(caps, i1, x, hh, zz, s * 1.3, s * 0.9, s * 1.3);
          caps.setColorAt(Math.max(0, i1), pick(CAPS, rnd(k, sd, 55)));
          const mh = 1.6 * s;
          put(masts, i1, x, hh + 0.5 * s + mh / 2, zz, s, mh, s);
          put(bulbs, i1, x, hh + 0.5 * s + mh, zz, s, s, s);
          caps.count = stems.count; masts.count = stems.count; bulbs.count = stems.count;
        }
        // arvore-tentaculo
        if (rnd(k, sd, 60) < 0.46) {
          const x = side * (edge + 9 + rnd(k, sd, 61) * 24), zz = z + rnd(k, sd, 62) * SP, s = 0.7 + rnd(k, sd, 63) * 1.1, ry = rnd(k, sd, 64) * 6;
          const i1 = slot(treeBody);
          put(treeBody, i1, x, 0, zz, s, s, s, 0, ry, 0);
          put(treeTips, i1, x, 0, zz, s, s, s, 0, ry, 0);
          if (i1 >= 0) { treeBody.setColorAt(i1, pick(TREE, rnd(k, sd, 65))); treeTips.setColorAt(i1, pick(TIPS, rnd(k, sd, 66))); }
          treeTips.count = treeBody.count;
        }
        // cratera
        if (rnd(k, sd, 70) < 0.36) {
          const x = side * (edge + 5 + rnd(k, sd, 71) * 16), zz = z + rnd(k, sd, 72) * SP, s = 2 + rnd(k, sd, 73) * 3.4;
          const i1 = slot(rims);
          put(rims, i1, x, 0.05, zz, s, s * 0.7, s * 0.9, 0, rnd(k, sd, 74) * 3, 0);
          put(pits, i1, x, 0.03, zz, s * 1.8, 1, s * 1.62, 0, rnd(k, sd, 74) * 3, 0);
          pits.count = rims.count;
        }
        // pedrinhas
        if (rnd(k, sd, 80) < 0.62) {
          const i1 = slot(pebbles), s = 0.5 + rnd(k, sd, 81) * 1.2;
          put(pebbles, i1, side * (edge + 1.8 + rnd(k, sd, 82) * 6), 0.15 * s, z + rnd(k, sd, 83) * SP, s, s * 0.7, s, 0, rnd(k, sd, 84) * 6, 0);
          if (i1 >= 0) pebbles.setColorAt(i1, pick(PEBBLE, rnd(k, sd, 85)));
        }
        // rocha flutuante
        if (rnd(k, sd, 90) < 0.2 && floats.count < FL) {
          const i1 = slot(floats), o = i1 * 6;
          if (i1 >= 0) {
            fdata[o] = side * (edge + 9 + rnd(k, sd, 91) * 40); fdata[o + 1] = 6 + rnd(k, sd, 92) * 10; fdata[o + 2] = z + rnd(k, sd, 93) * SP;
            fdata[o + 3] = 1.2 + rnd(k, sd, 94) * 2.4; fdata[o + 4] = rnd(k, sd, 95) * 6; fdata[o + 5] = rnd(k, sd, 96) < 0.5 ? -1 : 1;
          }
          floatGem.count = floats.count;
        }
        // base: cupula + antena alta
        if (rnd(k, sd, 100) < 0.12) {
          const x = side * (edge + 55 + rnd(k, sd, 101) * 40), zz = z + rnd(k, sd, 102) * SP, s = 6 + rnd(k, sd, 103) * 6;
          put(domes, slot(domes), x, 0.4, zz, s, s * 0.8, s);
          put(dbase, slot(dbase), x, 0.2, zz, s, 1, s);
        }
        if (rnd(k, sd, 110) < 0.14) {
          const x = side * (edge + 28 + rnd(k, sd, 111) * 50), zz = z + rnd(k, sd, 112) * SP, h = 14 + rnd(k, sd, 113) * 18;
          const i1 = slot(spires);
          put(spires, i1, x, 0, zz, 1.6, h, 1.6);
          put(beacons, i1, x, h + 0.3, zz, 1.1, 1.1, 1.1);
          beacons.count = spires.count;
        }
      }
    }
    for (const m of all) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  };

  const update = (time: number, dist: number): void => {
    pulse(time);
    // rochas flutuantes: sobem e descem devagar
    for (let i = 0; i < floats.count; i++) {
      const o = i * 6, s = fdata[o + 3] as number, ph = fdata[o + 4] as number, dir = fdata[o + 5] as number;
      const y = (fdata[o + 1] as number) + Math.sin(time * 0.7 + ph) * 0.7;
      put(floats, i, fdata[o] as number, y, fdata[o + 2] as number, s * 1.2, s * 0.8, s * 1.2, 0, time * 0.15 * dir + ph, 0.15);
      put(floatGem, i, fdata[o] as number, y - s * 0.9, fdata[o + 2] as number, s * 0.9, s * 1.1, s * 0.9, 0, time * 0.15 * dir, 0);
    }
    floats.instanceMatrix.needsUpdate = true; floatGem.instanceMatrix.needsUpdate = true;
    // OVNIs pequenos cruzando o ceu ao longe
    for (let u = 0; u < UF; u++) {
      const sd = hash(u * 3.1), sd2 = hash(u * 5.7 + 1), period = 18 + sd * 20;
      const t = (((time / period + sd2) % 1) + 1) % 1, dir = u % 2 ? 1 : -1;
      const x = dir * (-150 + t * 300), y = 18 + sd * 24 + Math.sin(time * 1.3 + u) * 1.2, z = dist + 70 + sd2 * 130;
      const wob = Math.sin(time * 2 + u) * 0.12;
      put(ufoBody, u, x, y, z, 4.2, 1.1, 4.2, wob, time * 0.8, wob);
      put(ufoDome, u, x, y + 0.5, z, 4.2, 4.2, 4.2, wob, 0, wob);
      (ufoGlow[u] as THREE.Sprite).position.set(x, y - 0.6, z);
    }
    ufoBody.instanceMatrix.needsUpdate = true; ufoDome.instanceMatrix.needsUpdate = true;
  };

  return { object: group, tintMats: [], layout, update };
}
