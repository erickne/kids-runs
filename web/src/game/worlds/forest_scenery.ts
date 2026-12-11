import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { glowTexture } from '../effects';
import { ROAD_WIDTH_M } from '../palette';
import { tinted } from './forest_kit';
import type { WorldKit } from './helpers';
import { SCENERY_N, SCENERY_SP, type Scenery } from './types';

const MAX_FIRES = 8;

/** Pinheiro alto (tronco + 4 cones), cores por vertice. Altura ~7 m na escala 1. */
function pineGeometry(): THREE.BufferGeometry {
  return mergeGeometries([
    tinted(new THREE.CylinderGeometry(0.2, 0.34, 1.7, 6).translate(0, 0.85, 0), '#5a3b2a'),
    tinted(new THREE.ConeGeometry(1.75, 2.7, 7).translate(0, 2.2, 0), '#2a6a66'),
    tinted(new THREE.ConeGeometry(1.4, 2.5, 7).translate(0, 3.75, 0), '#2f7771'),
    tinted(new THREE.ConeGeometry(1.0, 2.3, 7).translate(0, 5.0, 0), '#358379'),
    tinted(new THREE.ConeGeometry(0.6, 1.7, 7).translate(0, 6.1, 0), '#43948a'),
  ]) as THREE.BufferGeometry;
}

const Y = new THREE.Vector3(0, 1, 0);
function limbGeo(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, hex: string): THREE.BufferGeometry {
  const d = b.clone().sub(a);
  const g = new THREE.CylinderGeometry(r1, r0, d.length(), 6);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, d.clone().normalize()));
  const m = a.clone().add(b).multiplyScalar(0.5);
  g.translate(m.x, m.y, m.z);
  return tinted(g, hex);
}

/** Arvore retorcida simpatica: tronco em S, dois galhos e tres tufos de folhas. */
function twistedGeometry(): THREE.BufferGeometry {
  const p = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const wood = '#6a4a3e';
  const crown = (r: number, x: number, y: number, z: number, hex: string, sy = 0.85) => {
    const g = new THREE.IcosahedronGeometry(r, 1);
    g.scale(1.1, sy, 1);
    return tinted(g.translate(x, y, z), hex);
  };
  return mergeGeometries([
    limbGeo(p(0, 0, 0), p(0.35, 1.3, 0.1), 0.38, 0.3, wood),
    limbGeo(p(0.35, 1.3, 0.1), p(-0.25, 2.5, -0.1), 0.3, 0.22, wood),
    limbGeo(p(-0.25, 2.5, -0.1), p(0.3, 3.5, 0.15), 0.22, 0.14, wood),
    limbGeo(p(-0.25, 2.5, -0.1), p(-1.3, 3.3, 0.2), 0.13, 0.08, wood),
    limbGeo(p(0.35, 1.3, 0.1), p(1.4, 2.3, -0.2), 0.11, 0.07, wood),
    crown(1.3, 0.3, 4.2, 0.15, '#4a82a0'),
    crown(0.9, -1.35, 3.7, 0.2, '#5b6fb0'),
    crown(0.85, 1.5, 2.8, -0.2, '#468f93'),
  ]) as THREE.BufferGeometry;
}

/**
 * Cenario da floresta noturna: pinheiros altos, arvores retorcidas, arbustos, pedras e troncos com musgo,
 * cogumelos brilhantes, lanternas em postes, fogueiras e olhinhos amarelos piscando nos arbustos.
 * Tudo instanciado; luz falsa por halos aditivos (nenhuma PointLight). Nada e alocado por quadro.
 */
export function forestScenery(kit: WorldKit): Scenery {
  const { geo, inst, hash } = kit;
  const N = SCENERY_N;
  const SP = SCENERY_SP;
  const edge = ROAD_WIDTH_M / 2;
  const group = new THREE.Group();

  const vcolor = (m: THREE.InstancedMesh): THREE.InstancedMesh => { (m.material as THREE.MeshStandardMaterial).vertexColors = true; return m; };
  const unlit = (m: THREE.InstancedMesh, o: { additive?: boolean; map?: THREE.Texture; opacity?: number } = {}): THREE.InstancedMesh => {
    (m.material as THREE.Material).dispose();
    m.material = new THREE.MeshBasicMaterial({
      color: '#ffffff', map: o.map ?? null, transparent: o.additive ?? false, opacity: o.opacity ?? 1,
      depthWrite: !o.additive, blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    m.castShadow = false;
    if (o.additive) m.renderOrder = 3;
    return m;
  };

  const pines = vcolor(inst(geo('f_pine', pineGeometry), null, N * 6));
  const twisted = vcolor(inst(geo('f_twisted', twistedGeometry), null, N * 6));
  const bushes = inst(geo('f_bush', () => new THREE.IcosahedronGeometry(0.9, 1)), null, N * 4);
  const rocks = inst(geo('f_srock', () => new THREE.DodecahedronGeometry(0.4, 0)), '#8691b4', N * 2);
  const moss = inst(geo('f_smoss', () => new THREE.SphereGeometry(0.34, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2)), '#4fa760', N * 2, { cast: false });
  const tufts = inst(geo('f_tuft', () => new THREE.ConeGeometry(0.13, 0.6, 4)), null, N * 8, { cast: false });
  const logs = inst(geo('f_flog', () => new THREE.CylinderGeometry(1, 1, 1, 8)), '#7d5236', N * 2 + MAX_FIRES * 3);
  const stumps = inst(geo('f_stump', () => new THREE.CylinderGeometry(0.36, 0.46, 0.5, 8)), '#7d5236', N);
  const poles = inst(geo('f_pole', () => new THREE.CylinderGeometry(0.06, 0.09, 1, 6)), '#5a3e2a', N);
  const mushStems = inst(geo('f_mstem2', () => new THREE.CylinderGeometry(0.07, 0.09, 0.28, 6)), '#fff0d6', N * 4, { cast: false });
  const mushCaps = unlit(inst(geo('f_mcap2', () => new THREE.SphereGeometry(0.3, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2)), null, N * 4, { cast: false }));
  const lamps = unlit(inst(geo('f_lamp', () => new THREE.BoxGeometry(0.34, 0.46, 0.34)), null, N));
  const eyes = unlit(inst(geo('f_eye', () => new THREE.SphereGeometry(1, 8, 6)), null, N * 4));
  const flames = unlit(inst(geo('f_flame', () => new THREE.ConeGeometry(1, 1, 7).translate(0, 0.5, 0)), null, MAX_FIRES * 3));
  // luz falsa: halos virados para a camera e manchas de luz no chao
  const haloMat = glowTexture();
  const halos = unlit(inst(geo('f_halo', () => new THREE.PlaneGeometry(1, 1).rotateY(Math.PI)), null, N * 2 + MAX_FIRES * 2), { additive: true, map: haloMat, opacity: 0.9 });
  const pools = unlit(inst(geo('f_pool', () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), null, N * 5 + MAX_FIRES), { additive: true, map: haloMat, opacity: 0.8 });
  for (const m of [mushCaps, lamps, eyes, flames, halos, pools]) m.castShadow = false;

  const solid = [pines, twisted, bushes, rocks, moss, tufts, logs, stumps, poles, mushStems];
  group.add(...solid, mushCaps, lamps, eyes, flames, halos, pools);
  // so os elementos "de pedra/madeira/folha" tingem pela luz da lua; brilhos mantem a cor propria
  const tintMats = [pines, twisted, bushes, rocks, moss, tufts, logs, stumps, poles].map((m) => m.material as THREE.MeshStandardMaterial);

  const pineCols = ['#ffffff', '#e8f4ff', '#d6e8f2', '#f2fff6'];
  const twistCols = ['#ffffff', '#f0e6ff', '#e0f2ff'];
  const bushCols = ['#2f6f68', '#2a5e66', '#3a7a6c'];
  const tuftCols = ['#4aa08a', '#3c8f86', '#5ab59a'];
  const glowCols = ['#7fffe6', '#ff8de1', '#ffd36a', '#a6a0ff'];
  const c = new THREE.Color();
  const o = new THREE.Object3D();
  o.rotation.order = 'YXZ';
  const place = (m: THREE.InstancedMesh, i: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0, rx = 0): void => {
    o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.rotation.set(rx, ry, 0); o.updateMatrix();
    m.setMatrixAt(i, o.matrix);
  };
  const tint = (m: THREE.InstancedMesh, i: number, hex: string, k = 1): void => { m.setColorAt(i, c.set(hex).multiplyScalar(k)); };

  // estado dinamico (olhos piscando e fogueiras tremulando)
  const eyePos = new Float32Array(N * 2 * 4);   // x, y, z, fase
  let eyeCount = 0;
  const firePos = new Float32Array(MAX_FIRES * 3);
  let fireCount = 0;

  const layout = (base: number): void => {
    let np = 0, nw = 0, nb = 0, nr = 0, nu = 0, nl = 0, ns = 0, nq = 0, nm = 0, nlamp = 0, nh = 0, npool = 0, nfl = 0;
    eyeCount = 0; fireCount = 0;
    for (let i = 0; i < N; i++) {
      const k = base + i;
      const z = k * SP;
      for (const side of [-1, 1]) {
        const sd = side > 0 ? 1 : 0;
        // tres fileiras de arvores: perto (baixas), meio e silhuetas gigantes ao fundo
        for (let row = 0; row < 3; row++) {
          const r1 = hash(k * 4 + sd * 2 + row * 13), r2 = hash(k * 5 + sd + row * 7 + 3), r3 = hash(k * 11 + sd * 3 + row * 5);
          const lat = side * (row === 0 ? edge + 5.6 + r1 * 3.5 : row === 1 ? edge + 11 + r1 * 9 : edge + 21 + r1 * 30);
          const s = row === 0 ? 0.75 + r2 * 0.45 : row === 1 ? 1.0 + r2 * 0.7 : 1.4 + r2 * 0.9;
          const tz = z + (r2 - 0.5) * SP;
          if (r3 < 0.6) {
            place(pines, np, lat, 0, tz, s, s * (0.9 + r1 * 0.35), s, r1 * 6);
            tint(pines, np++, pineCols[Math.floor(r2 * 3.99)] as string);
          } else {
            place(twisted, nw, lat, 0, tz, s * 0.9, s * 0.9, s * 0.9, r1 * 6);
            tint(twisted, nw++, twistCols[Math.floor(r2 * 2.99)] as string);
          }
        }
        const b1 = hash(k * 17 + sd), b2 = hash(k * 19 + sd + 4);
        // arbusto, pedra com musgo, tufos de grama
        const bl = side * (edge + 2.6 + b1 * 3.2);
        place(bushes, nb, bl, 0.3, z + b2 * SP, 1 + b2 * 0.6, 0.75, 1 + b1 * 0.5, b1 * 6);
        tint(bushes, nb++, bushCols[Math.floor(b1 * 2.99)] as string);
        if (b1 > 0.5) {
          const rx = side * (edge + 2.2 + b2 * 3.5), rz = z + b1 * SP, rs = 1 + b2;
          place(rocks, nr, rx, 0.14, rz, rs, 0.7, rs, b2 * 5);
          place(moss, nr, rx, 0.24, rz, rs * 0.95, 0.6, rs * 0.95, b2 * 5);
          nr++;
        }
        for (let t = 0; t < 4; t++) {
          const tr = hash(k * 37 + sd * 9 + t);
          place(tufts, nu, side * (edge + 1 + hash(k * 41 + t + sd) * 8), 0.28, z + hash(k * 43 + t) * SP, 1, 0.8 + tr * 0.9, 1, tr * 6);
          tint(tufts, nu++, tuftCols[Math.floor(tr * 2.99)] as string);
        }
        // cogumelos brilhantes (cap sem sombreamento) com mancha de luz no chao
        if (b2 > 0.4) {
          for (let m = 0; m < 2; m++) {
            const mr = hash(k * 59 + sd * 3 + m);
            const mx = side * (edge + 1.6 + b1 * 4 + m * 0.5), mz = z + (b2 + m * 0.2) * SP * 0.8, ms = 0.55 + mr * 0.5;
            const col = glowCols[Math.floor(mr * 3.99)] as string;
            place(mushStems, nm, mx, 0.14 * ms, mz, ms, ms, ms);
            place(mushCaps, nm, mx, 0.27 * ms, mz, ms, ms, ms);
            tint(mushCaps, nm, col, 1.35);
            place(pools, npool, mx, 0.05, mz, 2.6 * ms, 1, 2.6 * ms);
            tint(pools, npool++, col, 0.5);
            nm++;
          }
        }
        // toras caidas e tocos
        const lr = hash(k * 53 + sd);
        if (lr > 0.82) place(logs, nq++, side * (edge + 2.4 + lr * 6), 0.2, z + b2 * SP, 0.32, 1.8 + lr * 1.4, 0.32, lr * 6, Math.PI / 2);
        if (lr < 0.1) { place(stumps, ns++, side * (edge + 3 + b1 * 5), 0.25, z + b2 * SP, 1, 1, 1); }
        // postes de lanterna a cada 4 celulas, alternando os lados
        if ((((k + sd * 2) % 4) + 4) % 4 === 0) {
          const lx = side * (edge + 2.3), lz = z + SP * 0.5;
          place(poles, nl, lx, 1.75, lz, 1, 3.5, 1);
          place(lamps, nlamp, lx - side * 0.42, 3.35, lz, 1, 1, 1);
          tint(lamps, nlamp++, '#ffd36a', 1.2);
          place(halos, nh, lx - side * 0.42, 3.35, lz, 4.2, 4.2, 1);
          tint(halos, nh++, '#ffa94d', 0.9);
          place(pools, npool, lx - side * 1.6, 0.05, lz, 8, 1, 8);
          tint(pools, npool++, '#ff9a40', 0.55);
          nl++;
        }
        // olhinhos fofos piscando num arbusto escuro, longe da pista
        const er = hash(k * 61 + sd * 7);
        if (er > 0.9 && eyeCount < N * 2) {
          const ex = side * (edge + 8 + hash(k * 67 + sd) * 14), ez = z + b1 * SP;
          const ey = 0.55 + hash(k * 71 + sd) * 0.5;
          place(bushes, nb, ex, 0.55, ez, 1.9, 1.2, 1.7, er * 9);
          tint(bushes, nb++, '#1f4a52');
          eyePos[eyeCount * 4] = ex; eyePos[eyeCount * 4 + 1] = ey; eyePos[eyeCount * 4 + 2] = ez - 1.1; eyePos[eyeCount * 4 + 3] = er * 40;
          eyeCount++;
        }
        // fogueirinha de acampamento ao lado da pista
        if ((((k % 13) + 13) % 13) === 4 && sd === (hash(k * 3.1) > 0.5 ? 1 : 0) && fireCount < MAX_FIRES) {
          const fx = side * (edge + 2.9), fz = z + SP * 0.5;
          for (let q = 0; q < 3; q++) place(logs, nq++, fx + Math.cos(q * 2.1) * 0.35, 0.13, fz + Math.sin(q * 2.1) * 0.35, 0.12, 1.1, 0.12, q * 2.1 + 1.57, Math.PI / 2 - 0.15);
          firePos[fireCount * 3] = fx; firePos[fireCount * 3 + 1] = 0; firePos[fireCount * 3 + 2] = fz;
          fireCount++;
          place(halos, nh, fx, 1.1, fz, 7.5, 7.5, 1); tint(halos, nh++, '#ff9a40', 1);
          place(pools, npool, fx, 0.06, fz, 11, 1, 11); tint(pools, npool++, '#ff8a30', 0.8);
        }
      }
    }
    nfl = fireCount * 2;
    const sets: [THREE.InstancedMesh, number][] = [[pines, np], [twisted, nw], [bushes, nb], [rocks, nr], [moss, nr], [tufts, nu], [logs, nq], [stumps, ns],
      [poles, nl], [mushStems, nm], [mushCaps, nm], [lamps, nlamp], [eyes, eyeCount * 2], [flames, nfl], [halos, nh], [pools, npool]];
    for (const [m, n] of sets) {
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    for (let q = 0; q < fireCount; q++) { tint(flames, q * 2, '#ff7a1c'); tint(flames, q * 2 + 1, '#ffd24a'); }
    for (let q = 0; q < eyeCount * 2; q++) tint(eyes, q, '#ffe650', 1.4);
    if (flames.instanceColor) flames.instanceColor.needsUpdate = true;
    if (eyes.instanceColor) eyes.instanceColor.needsUpdate = true;
    update(0, 0);
  };

  function update(time: number, _dist: number): void {
    const lampFlicker = 0.86 + 0.08 * Math.sin(time * 9) + 0.06 * Math.sin(time * 23.7);
    (halos.material as THREE.MeshBasicMaterial).opacity = lampFlicker;
    // olhinhos: piscam de tempos em tempos (fases diferentes)
    for (let i = 0; i < eyeCount; i++) {
      const x = eyePos[i * 4] as number, y = eyePos[i * 4 + 1] as number, z = eyePos[i * 4 + 2] as number, ph = eyePos[i * 4 + 3] as number;
      const cycle = (time * 0.55 + ph) % 4.3;
      const open = cycle > 4.1 ? 0.12 : 1;
      place(eyes, i * 2, x - 0.17, y, z, 0.08, 0.12 * open, 0.05);
      place(eyes, i * 2 + 1, x + 0.17, y, z, 0.08, 0.12 * open, 0.05);
    }
    // fogueiras: chamas tremulando
    for (let i = 0; i < fireCount; i++) {
      const x = firePos[i * 3] as number, z = firePos[i * 3 + 2] as number;
      const f = 1 + 0.22 * Math.sin(time * 11 + i * 2) + 0.12 * Math.sin(time * 17.3 + i);
      place(flames, i * 2, x, 0.18, z, 0.42 * (1.05 - (f - 1) * 0.4), 1.15 * f, 0.42 * (1.05 - (f - 1) * 0.4));
      place(flames, i * 2 + 1, x, 0.2, z, 0.26, 0.8 * (2 - f), 0.26);
    }
    if (eyeCount) eyes.instanceMatrix.needsUpdate = true;
    if (fireCount) flames.instanceMatrix.needsUpdate = true;
  }

  return { object: group, tintMats, layout, update };
}
