import * as THREE from 'three';
import { glowTexture } from '../effects';
import type { WorldKit } from './helpers';
import { SCENERY_N, SCENERY_SP, type Scenery } from './types';
import {
  BANNER_COLORS, Bake, GOAL_Z, SPRING_Y, VAULT_K, WALL_X, basicInst, vaultTexture, vaultY, vertexColored, wallTexture, webTexture,
} from './dungeon_kit';

const COL_X = 8.5;     // centro das colunas
const TORCH_X = 7.25;  // posicao x da chama da tocha

/** Geometrias assadas de decoracao (cacheadas no kit). */
function decorGeos(kit: WorldKit) {
  const column = kit.geo('dgColumn', () => {
    const b = new Bake();
    b.box(1.5, 0.5, 1.5, '#5a4d7c', 0, 0.25, 0);
    b.cyl(0.5, 0.56, 5.4, '#7d6fa6', 0, 3.1, 0, 10);
    for (const y of [1.4, 4.4]) b.tor(0.55, 0.06, '#a99bd0', 0, y, 0, { rx: Math.PI / 2 }, Math.PI * 2, 10);
    b.box(1.5, 0.5, 1.5, '#5a4d7c', 0, 5.95, 0);
    // braco da tocha apontando para a pista (-x)
    b.box(0.7, 0.09, 0.09, '#4a4458', -0.85, 2.9, 0);
    b.cyl(0.16, 0.1, 0.22, '#ffc933', -1.25, 3.0, 0, 8);
    return b.build();
  });
  const cells = kit.geo('dgCells', () => {
    const b = new Bake();
    b.box(0.12, 3.0, 2.6, '#14101f', -0.06, 1.9, 0);
    b.box(0.3, 0.32, 3.1, '#4a3f6c', -0.15, 3.55, 0);
    for (const s of [-1, 1]) b.box(0.3, 3.4, 0.3, '#4a3f6c', -0.15, 1.7, s * 1.4);
    for (let i = 0; i < 7; i++) b.cyl(0.04, 0.04, 3.1, '#8088a8', -0.2, 1.9, -1.05 + i * 0.35, 6);
    for (const y of [1.0, 2.6]) b.box(0.07, 0.08, 2.7, '#8088a8', -0.2, y, 0);
    return b.build();
  });
  const armor = kit.geo('dgArmor', () => {
    const b = new Bake();
    const S = '#aab3cc', G = '#ffc933';
    b.box(0.6, 0.1, 0.6, '#4a4458', 0, 0.05, 0);
    for (const s of [-1, 1]) {
      b.cyl(0.09, 0.11, 0.55, S, s * 0.13, 0.38, 0, 7);
      b.cyl(0.07, 0.08, 0.5, S, s * 0.36, 0.95, 0, 7, { rz: s * 0.15 });
      b.sph(0.14, G, s * 0.3, 1.2, 0);
    }
    b.cyl(0.3, 0.22, 0.55, S, 0, 0.9, 0, 8);
    b.cyl(0.31, 0.31, 0.1, G, 0, 0.8, 0, 8);
    b.sph(0.23, S, 0, 1.45, 0, {}, 8);
    b.box(0.26, 0.05, 0.1, '#241838', 0, 1.46, -0.2);
    b.cone(0.07, 0.3, '#d8344f', 0, 1.8, 0.02, 5, { rx: 0.2 });
    b.box(0.05, 1.2, 0.02, '#cfd8e8', -0.5, 0.75, -0.1);
    b.box(0.18, 0.04, 0.05, G, -0.5, 0.3, -0.1);
    return b.build();
  });
  const cluster = kit.geo('dgCluster', () => {
    const b = new Bake();
    // barris e caixotes (cores proprias)
    b.cyl(0.32, 0.32, 0.6, '#a8643a', -0.4, 0.3, 0, 10).cyl(0.35, 0.35, 0.1, '#a8643a', -0.4, 0.3, 0, 10);
    b.tor(0.34, 0.03, '#4a4458', -0.4, 0.12, 0, { rx: Math.PI / 2 }).tor(0.34, 0.03, '#4a4458', -0.4, 0.48, 0, { rx: Math.PI / 2 });
    b.cyl(0.32, 0.32, 0.6, '#8a5a30', 0.35, 0.3, 0.1, 10).tor(0.34, 0.03, '#4a4458', 0.35, 0.14, 0.1, { rx: Math.PI / 2 });
    b.box(0.55, 0.55, 0.55, '#c88a4a', -0.05, 0.28, 0.65, { ry: 0.3 }).box(0.58, 0.07, 0.58, '#8a5a30', -0.05, 0.56, 0.65, { ry: 0.3 });
    b.box(0.4, 0.4, 0.4, '#c88a4a', -0.35, 0.8, 0.02, { ry: 0.5 }).box(0.43, 0.06, 0.43, '#8a5a30', -0.35, 1.0, 0.02, { ry: 0.5 });
    b.sph(0.2, '#d9b88a', 0.4, 0.8, 0.1, { sy: 1.2 }).cone(0.1, 0.12, '#d9b88a', 0.4, 1.06, 0.1, 5);
    return b.build();
  });
  const bones = kit.geo('dgBones', () => {
    const b = new Bake();
    const B = '#f5eed6';
    b.sph(0.22, B, 0, 0.2, 0, { sy: 0.9 }, 8);
    b.box(0.2, 0.07, 0.15, '#d9ccaa', 0, 0.04, -0.05);
    for (const s of [-1, 1]) { b.sph(0.07, '#2a1d3d', s * 0.08, 0.23, -0.18, { sz: 0.5 }); b.sph(0.025, '#ffffff', s * 0.07, 0.26, -0.21); }
    b.cyl(0.035, 0.035, 0.7, B, 0.2, 0.05, 0.5, 6, { rz: Math.PI / 2, ry: 0.6 });
    b.cyl(0.035, 0.035, 0.6, B, -0.1, 0.05, 0.7, 6, { rz: Math.PI / 2, ry: -0.9 });
    b.sph(0.06, B, 0.52, 0.05, 0.75); b.sph(0.06, B, -0.34, 0.05, 0.4);
    for (let i = 0; i < 3; i++) b.tor(0.14, 0.02, B, 0.55 + i * 0.1, 0.06, -0.4, { ry: Math.PI / 2, rz: 0.3 }, Math.PI, 8);
    return b.build();
  });
  const chain = kit.geo('dgChain', () => {
    const b = new Bake();
    b.cyl(0.03, 0.03, 3.2, '#4a4458', 0, -1.6, 0, 5);
    for (let i = 0; i < 6; i++) b.tor(0.08, 0.025, '#6a6580', 0, -0.25 - i * 0.5, 0, { ry: i % 2 ? 0 : Math.PI / 2 }, Math.PI * 2, 8);
    b.tor(0.2, 0.05, '#6a6580', 0, -3.35, 0, { rx: Math.PI / 2 }, Math.PI * 2, 8);
    return b.build();
  });
  const lustre = kit.geo('dgLustre', () => {
    const b = new Bake();
    b.cyl(0.04, 0.04, 1.8, '#4a4458', 0, 0.9, 0, 5);
    b.tor(0.75, 0.06, '#8a6d2a', 0, 0, 0, { rx: Math.PI / 2 }, Math.PI * 2, 14);
    b.sph(0.14, '#ffc933', 0, -0.18, 0);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      b.cyl(0.05, 0.05, 0.3, '#fff4d6', Math.cos(a) * 0.75, 0.2, Math.sin(a) * 0.75, 6);
    }
    return b.build();
  });
  const banner = kit.geo('dgBannerTrim', () => {
    const b = new Bake();
    b.box(0.1, 0.09, 1.6, '#ffc933', -0.05, 5.0, 0);
    for (const s of [-1, 1]) b.sph(0.1, '#ffc933', -0.05, 5.0, s * 0.82);
    for (let i = 0; i < 6; i++) b.cone(0.07, 0.2, '#ffc933', -0.06, 2.2, -0.55 + i * 0.22, 4, { rx: Math.PI });
    b.cyl(0.3, 0.3, 0.04, '#ffc933', -0.07, 3.7, 0, 14, { rz: Math.PI / 2 });
    b.cyl(0.18, 0.18, 0.05, '#fff1c0', -0.08, 3.7, 0, 14, { rz: Math.PI / 2 });
    return b.build();
  });
  return { column, cells, armor, cluster, bones, chain, lustre, banner };
}

/** Cenario da masmorra: corredor de blocos com abobada, colunas, tochas, celas, tapecarias, lava, morcegos... */
export function dungeonScenery(kit: WorldKit): Scenery {
  const { geo, inst, place, hash } = kit;
  const N = SCENERY_N;
  const SP = SCENERY_SP;
  const group = new THREE.Group();
  const D = decorGeos(kit);

  // --- estrutura ---
  const walls = inst(geo('dgWall', () => new THREE.BoxGeometry(3, SPRING_Y, SP + 0.02)), '#ffffff', N * 2, { cast: false });
  (walls.material as THREE.MeshStandardMaterial).map = wallTexture();
  const vaultG = geo('dgVault', () => { const v = new THREE.CylinderGeometry(WALL_X, WALL_X, SP + 0.02, 22, 1, true, Math.PI / 2, Math.PI); v.rotateX(Math.PI / 2); v.scale(1, VAULT_K, 1); return v; });
  const vault = inst(vaultG, '#ffffff', N, { cast: false });
  const vm = vault.material as THREE.MeshStandardMaterial;
  vm.map = vaultTexture(); vm.side = THREE.BackSide;
  const ribs = inst(geo('dgRib', () => { const t = new THREE.TorusGeometry(WALL_X - 0.15, 0.4, 6, 28, Math.PI); t.scale(1, VAULT_K, 1.6); return t; }), '#8a7aa6', N, { cast: false });
  const columns = vertexColored(inst(D.column, '#ffffff', N * 2, { cast: false }));
  const stal = inst(geo('dgStal', () => { const c = new THREE.ConeGeometry(0.35, 1, 6); c.rotateX(Math.PI); c.translate(0, -0.5, 0); return c; }), '#7d6fa6', N * 5, { cast: false });
  // --- decoracao de parede ---
  const cellBars = vertexColored(inst(D.cells, '#ffffff', N, { cast: false }));
  const eyes = basicInst(inst(geo('dgEye', () => new THREE.SphereGeometry(0.07, 6, 4)), '#fff6c8', N * 2), { color: '#fff6c8' });
  const clothG = geo('dgCloth', () => new THREE.BoxGeometry(0.05, 2.6, 1.4));
  const cloth = inst(clothG, '#ffffff', N, { cast: false });
  const trim = vertexColored(inst(D.banner, '#ffffff', N, { cast: false }));
  const armor = vertexColored(inst(D.armor, '#ffffff', N));
  const cluster = vertexColored(inst(D.cluster, '#ffffff', N));
  const bones = vertexColored(inst(D.bones, '#ffffff', N, { cast: false }));
  const chains = vertexColored(inst(D.chain, '#ffffff', N * 2, { cast: false }));
  const lustres = vertexColored(inst(D.lustre, '#ffffff', N, { cast: false }));
  const webG = geo('dgWeb', () => new THREE.PlaneGeometry(2.4, 2.4));
  const webs = basicInst(inst(webG, '#ffffff', N * 2), { map: webTexture(), transparent: true, alphaTest: 0.2, side: THREE.DoubleSide, depthWrite: false });
  // --- fogo e luz ---
  const flames = basicInst(inst(geo('dgFlame', () => new THREE.ConeGeometry(0.17, 0.52, 6)), '#ff8a1f', N * 5), { color: '#ff8a1f' });
  const flamesIn = basicInst(inst(geo('dgFlameIn', () => new THREE.ConeGeometry(0.09, 0.3, 6)), '#ffe36b', N * 5), { color: '#ffe36b' });
  const decalG = geo('dgDecal', () => new THREE.PlaneGeometry(1, 1));
  const decals = basicInst(inst(decalG, '#ffffff', N * 4), { map: glowTexture(), color: '#ff9a3c', transparent: true, opacity: 0.38, depthWrite: false, blending: THREE.AdditiveBlending });
  decals.renderOrder = 1;
  // brilho das chamas e da lava (Points aditivos, um unico desenho)
  const HCAP = N * 3;
  const hPos = new Float32Array(HCAP * 3), hCol = new Float32Array(HCAP * 3);
  const hGeo = new THREE.BufferGeometry();
  hGeo.setAttribute('position', new THREE.BufferAttribute(hPos, 3));
  hGeo.setAttribute('color', new THREE.BufferAttribute(hCol, 3));
  hGeo.setDrawRange(0, 0);
  const halos = new THREE.Points(hGeo, new THREE.PointsMaterial({ map: glowTexture(), size: 3.4, sizeAttenuation: true, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  halos.frustumCulled = false; halos.renderOrder = 4;
  // --- lava ---
  const lavaG = geo('dgLava', () => { const c = new THREE.CircleGeometry(1, 14); c.rotateX(-Math.PI / 2); return c; });
  const lavaRim = inst(lavaG, '#3a3050', N, { cast: false });
  const lava = basicInst(inst(lavaG, '#ff5a14', N), { color: '#ff5a14' });
  // --- morcegos ---
  const BATS = 9;
  const batBody = basicInst(inst(geo('dgBatBody', () => new THREE.SphereGeometry(0.13, 6, 4)), '#2b1f45', BATS), { color: '#2b1f45' });
  const wingG = geo('dgBatWing', () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.18, 0, 0, -0.18, 0.95, 0.06, 0, 0, 0, 0.18, 0.95, 0.06, 0, 0.62, 0, 0.34], 3));
    return g;
  });
  const wingMat = { color: '#3a2a5e', side: THREE.DoubleSide };
  const batR = basicInst(inst(wingG, '#3a2a5e', BATS), wingMat);
  const batL = basicInst(inst(wingG, '#3a2a5e', BATS), wingMat);
  batBody.count = batR.count = batL.count = BATS;

  const all: THREE.Object3D[] = [walls, vault, ribs, columns, stal, cellBars, eyes, cloth, trim, armor, cluster, bones, chains, lustres, webs,
    flames, flamesIn, decals, halos, lavaRim, lava, batBody, batR, batL];
  group.add(...all);

  // posicoes das chamas (animadas por update)
  const FCAP = N * 5;
  const fx = new Float32Array(FCAP * 3), fph = new Float32Array(FCAP), fsz = new Float32Array(FCAP), fhalo = new Int16Array(FCAP);
  let nFlame = 0, nHalo = 0, nLava = 0;
  const lavaIdx = new Int16Array(N);
  const c = new THREE.Color();
  let lastBase = 0, laidGoal = Number.NaN;

  const addFlame = (x: number, y: number, z: number, size: number, withHalo: boolean, phase: number): void => {
    const i = nFlame++;
    fx[i * 3] = x; fx[i * 3 + 1] = y; fx[i * 3 + 2] = z; fph[i] = phase; fsz[i] = size;
    if (withHalo && nHalo < HCAP) { fhalo[i] = nHalo; hPos[nHalo * 3] = x; hPos[nHalo * 3 + 1] = y + 0.25; hPos[nHalo * 3 + 2] = z; nHalo++; } else fhalo[i] = -1;
  };

  const layout = (base: number): void => {
    lastBase = base;
    const goalZ = GOAL_Z.get(kit) ?? Number.POSITIVE_INFINITY;
    laidGoal = goalZ;
    let nw = 0, nv = 0, nr = 0, nc = 0, ns = 0, ncb = 0, ne = 0, ncl = 0, nt = 0, na = 0, nk = 0, nb = 0, nch = 0, nl = 0, nwb = 0, nd = 0;
    nFlame = 0; nHalo = 0; nLava = 0;
    for (let i = 0; i < N; i++) {
      const k = base + i;
      const z = k * SP;
      if (z > goalZ + 1) continue; // camara de chegada: sem teto (fogos) e com paredes proprias
      place(vault, nv++, 0, SPRING_Y, z, 1, 1, 1);
      const even = k % 2 === 0;
      if (even) place(ribs, nr++, 0, SPRING_Y, z, 1, 1, 1);
      for (const s of [-1, 1]) {
        const sd = s > 0 ? 1 : 0;
        place(walls, nw++, s * (WALL_X + 1.5), SPRING_Y / 2, z, 1, 1, 1);
        const r = hash(k * 7 + sd * 13 + 2), r2 = hash(k * 11 + sd * 5 + 9), r3 = hash(k * 17 + sd * 3 + 4);
        if (even) {
          place(columns, nc++, s * COL_X, 0, z, 1, 1, 1, s > 0 ? 0 : Math.PI);
          const tx = s * TORCH_X;
          addFlame(tx, 3.42, z, 0.8, true, k * 1.7 + sd);
          const dc = nd++;
          kit.tmp.position.set(s * (WALL_X - 0.04), 3.6, z); kit.tmp.rotation.set(0, s > 0 ? -Math.PI / 2 : Math.PI / 2, 0); kit.tmp.scale.set(8, 6, 1); kit.tmp.updateMatrix();
          decals.setMatrixAt(dc, kit.tmp.matrix);
          const df = nd++;
          kit.tmp.position.set(s * 6.4, 0.04, z); kit.tmp.rotation.set(-Math.PI / 2, 0, 0); kit.tmp.scale.set(7, 7, 1); kit.tmp.updateMatrix();
          decals.setMatrixAt(df, kit.tmp.matrix);
          if (r2 > 0.45) {
            kit.tmp.position.set(s * (WALL_X - 0.4), 5.3, z + (s > 0 ? -0.4 : 0.4)); kit.tmp.rotation.set(0, s > 0 ? -Math.PI / 2 : Math.PI / 2, 0); kit.tmp.scale.set(1, 1, 1); kit.tmp.updateMatrix();
            webs.setMatrixAt(nwb++, kit.tmp.matrix);
          }
        } else {
          // celas / tapecarias / armaduras / barris / ossos
          const lat = s * WALL_X, ry = s > 0 ? 0 : Math.PI;
          if (r < 0.28) {
            place(cellBars, ncb++, lat, 0, z, 1, 1, 1, ry);
            const ez = 0.2 + r2 * 0.5;
            place(eyes, ne++, lat - s * 0.12, 1.55 + r3 * 0.5, z - ez, 1, 1.2, 1);
            place(eyes, ne++, lat - s * 0.12, 1.55 + r3 * 0.5, z - ez + 0.3, 1, 1.2, 1);
          } else if (r < 0.55) {
            place(cloth, ncl, lat - s * 0.03, 3.6, z, 1, 1, 1, ry);
            cloth.setColorAt(ncl, c.set(BANNER_COLORS[Math.floor(r2 * 4.99)] as string));
            ncl++;
            place(trim, nt++, lat, 0, z, 1, 1, 1, ry);
          } else if (r < 0.72) {
            place(armor, na++, s * 8.15, 0, z, 1, 1, 1, s > 0 ? Math.PI / 2 : -Math.PI / 2);
          } else if (r < 0.86) {
            place(cluster, nk++, s * (7.7 + r2 * 0.6), 0, z, 1, 1, 1, r3 * 6);
          } else {
            place(bones, nb++, s * (6.5 + r2 * 1.8), 0, z + (r3 - 0.5) * 3, 1, 1, 1, r3 * 6);
          }
        }
        // estalactites no teto
        for (let j = 0; j < 2; j++) {
          const sr = hash(k * 19 + sd * 7 + j * 3);
          const sx = s * (2.2 + hash(k * 23 + j * 5 + sd) * 6);
          const len = 0.8 + sr * 1.3, rad = 0.7 + sr * 0.8;
          place(stal, ns++, sx, vaultY(sx) + 0.2, z + (sr - 0.5) * 5, rad, len, rad);
        }
        // correntes e lustres pendurados longe da linha de obstaculos
        if (r3 > 0.62) {
          const cx = s * (3.4 + r2 * 3.5);
          place(chains, nch++, cx, vaultY(cx) + 0.1, z + 1.7, 1, 1, 1);
        }
        if (!even && r2 > 0.8) {
          const lx = s * 5.6, ly = vaultY(lx) - 1.9;
          place(lustres, nl++, lx, ly, z, 1, 1, 1);
          for (let f = 0; f < 6; f++) {
            const a = (f / 6) * Math.PI * 2;
            addFlame(lx + Math.cos(a) * 0.75, ly + 0.36, z + Math.sin(a) * 0.75, 0.42, false, f + k);
          }
        }
        // poca de lava junto ao muro
        if (hash(k * 29 + sd * 11 + 6) > 0.74) {
          const lx = s * (6.7 + hash(k + sd) * 1.4), lz = z + (hash(k * 3 + sd) - 0.5) * 3;
          const rad = 0.9 + hash(k * 5 + sd) * 0.7;
          place(lavaRim, nLava, lx, 0.03, lz, rad * 1.18, 1, rad * 1.18);
          place(lava, nLava, lx, 0.06, lz, rad, 1, rad);
          lavaIdx[nLava] = nHalo;
          if (nHalo < HCAP) { hPos[nHalo * 3] = lx; hPos[nHalo * 3 + 1] = 0.5; hPos[nHalo * 3 + 2] = lz; nHalo++; }
          nLava++;
        }
      }
    }
    const sets: [THREE.InstancedMesh, number][] = [[walls, nw], [vault, nv], [ribs, nr], [columns, nc], [stal, ns], [cellBars, ncb], [eyes, ne], [cloth, ncl], [trim, nt],
      [armor, na], [cluster, nk], [bones, nb], [chains, nch], [lustres, nl], [webs, nwb], [lavaRim, nLava], [lava, nLava], [decals, nd]];
    for (const [m, n] of sets) {
      m.count = n; m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    flames.count = nFlame; flamesIn.count = nFlame;
    hGeo.setDrawRange(0, nHalo);
    (hGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    animate(0);
  };

  const lavaMat = lava.material as THREE.MeshBasicMaterial;
  const animate = (t: number): void => {
    for (let i = 0; i < nFlame; i++) {
      const ph = fph[i] as number, sz = fsz[i] as number;
      const f = 1 + 0.22 * Math.sin(t * 13 + ph) + 0.12 * Math.sin(t * 29 + ph * 2.3);
      const x = fx[i * 3] as number, y = fx[i * 3 + 1] as number, zz = fx[i * 3 + 2] as number;
      place(flames, i, x, y + 0.26 * sz, zz, sz * (1 - (f - 1) * 0.5), sz * f, sz * (1 - (f - 1) * 0.5));
      place(flamesIn, i, x, y + 0.17 * sz, zz, sz, sz * (1 + (f - 1) * 1.4), sz);
      const h = fhalo[i] as number;
      if (h >= 0) { const b = 0.62 + 0.38 * (f - 0.7) / 0.6; hCol[h * 3] = b; hCol[h * 3 + 1] = b * 0.58; hCol[h * 3 + 2] = b * 0.2; }
    }
    for (let l = 0; l < nLava; l++) {
      const h = lavaIdx[l] as number;
      const b = 0.55 + 0.25 * Math.sin(t * 2.1 + l * 1.7);
      hCol[h * 3] = b; hCol[h * 3 + 1] = b * 0.36; hCol[h * 3 + 2] = b * 0.08;
    }
    lavaMat.color.setRGB(1, 0.32 + 0.12 * Math.sin(t * 2.4), 0.06);
    flames.instanceMatrix.needsUpdate = true; flamesIn.instanceMatrix.needsUpdate = true;
    (hGeo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  };

  const tmp = kit.tmp;
  const update = (time: number, dist: number): void => {
    if ((GOAL_Z.get(kit) ?? Number.POSITIVE_INFINITY) !== laidGoal) layout(lastBase);
    animate(time);
    for (let i = 0; i < BATS; i++) {
      const ph = i * 2.17;
      const x = 6 * Math.sin(time * 0.35 + ph) * (i % 2 ? 1 : -1);
      const y = 7.4 + Math.sin(time * 0.9 + ph) * 0.9;
      const z = dist + 22 + i * 7 + 9 * Math.sin(time * 0.3 + ph * 1.3);
      const yaw = Math.cos(time * 0.35 + ph) * (i % 2 ? 1 : -1) * 0.6 + Math.PI / 2;
      const fl = Math.sin(time * 11 + ph) * 0.75;
      tmp.position.set(x, y, z); tmp.rotation.set(0, yaw, 0); tmp.scale.set(1.3, 1, 1.3); tmp.updateMatrix();
      batBody.setMatrixAt(i, tmp.matrix);
      tmp.rotation.set(0, yaw, fl); tmp.scale.set(1.3, 1.3, 1.3); tmp.updateMatrix();
      batR.setMatrixAt(i, tmp.matrix);
      tmp.rotation.set(0, yaw, -fl); tmp.scale.set(-1.3, 1.3, 1.3); tmp.updateMatrix();
      batL.setMatrixAt(i, tmp.matrix);
    }
    batBody.instanceMatrix.needsUpdate = batR.instanceMatrix.needsUpdate = batL.instanceMatrix.needsUpdate = true;
  };

  return { object: group, tintMats: [], layout, update };
}
