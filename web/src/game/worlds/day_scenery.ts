import * as THREE from 'three';
import { ROAD_WIDTH_M } from '../palette';
import type { WorldKit } from './helpers';
import { SCENERY_N, SCENERY_SP, type Scenery } from './types';

/** Cenario do mundo `day`: arvores (copas redondas/pinheiros), arbustos, pedrinhas, cogumelos, flores e tufos. */
export function dayScenery(kit: WorldKit): Scenery {
  const { geo, inst, place, hash } = kit;
  const N = SCENERY_N;
  const per = N * 4;
  const group = new THREE.Group();
  const trunks = inst(geo('trunk', () => new THREE.CylinderGeometry(0.28, 0.42, 2, 7)), '#8a5a3c', per);
  const roundCrowns = inst(geo('crown', () => new THREE.IcosahedronGeometry(1.9, 1)), null, per);
  const pineLow = inst(geo('pineLow', () => new THREE.ConeGeometry(2.1, 3.4, 7)), null, per);
  const pineTop = inst(geo('pineTop', () => new THREE.ConeGeometry(1.5, 2.8, 7)), null, per);
  const bushes = inst(geo('bush', () => new THREE.IcosahedronGeometry(0.8, 1)), null, N * 2);
  const smallRocks = inst(geo('srock', () => new THREE.DodecahedronGeometry(0.4, 0)), '#aaa6c4', N * 2);
  const flowerHeads = inst(geo('fhead', () => new THREE.IcosahedronGeometry(0.2, 0)), null, N * 4, { cast: false });
  const flowerStems = inst(geo('fstem', () => new THREE.CylinderGeometry(0.025, 0.03, 0.5, 4)), '#3fa65a', N * 4, { cast: false });
  const mushCaps = inst(geo('mcap', () => new THREE.SphereGeometry(0.36, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2)), null, N * 2);
  const mushStems = inst(geo('mstem', () => new THREE.CylinderGeometry(0.1, 0.13, 0.3, 6)), '#fff0d6', N * 2);
  const tufts = inst(geo('tuft', () => new THREE.ConeGeometry(0.13, 0.55, 4)), null, N * 8, { cast: false });
  const all = [trunks, roundCrowns, pineLow, pineTop, bushes, smallRocks, flowerHeads, flowerStems, mushCaps, mushStems, tufts];
  group.add(...all);
  // flores/cogumelos mantem a cor propria (nao tingem ao entardecer)
  const own = new Set<THREE.InstancedMesh>([flowerHeads, mushCaps, mushStems, flowerStems]);
  const tintMats = all.filter((m) => !own.has(m)).map((m) => m.material as THREE.MeshStandardMaterial);

  const crownCols = ['#3fbf6a', '#2fa85a', '#5ed36e', '#34b36b', '#ff9ebd', '#ffb347'];
  const pineCols = ['#2a9d6f', '#23885f', '#35ad7a'];
  const bushCols = ['#4cc46b', '#3aae5c', '#6ad37a'];
  const flowerCols = ['#ff8fab', '#ffd166', '#b388ff', '#ffffff', '#ff6b6b'];
  const mushCols = ['#ff4f5e', '#ff9a3c', '#c77dff'];
  const tuftCols = ['#8be87a', '#5fcf6a', '#a6f28f'];
  const c = new THREE.Color();
  const edge = ROAD_WIDTH_M / 2;
  const SP = SCENERY_SP;

  const layout = (base: number): void => {
    let nt = 0, nr = 0, np = 0, nb = 0, nk = 0, nf = 0, nm = 0, nu = 0;
    for (let i = 0; i < N; i++) {
      const k = base + i;
      const z = k * SP;
      for (const side of [-1, 1]) {
        const sd = side > 0 ? 1 : 0;
        for (let row = 0; row < 2; row++) {
          const r1 = hash(k * 4 + sd * 2 + row), r2 = hash(k * 5 + sd + row * 7 + 3), r3 = hash(k * 11 + sd * 3 + row);
          const lateral = side * (row === 0 ? edge + 4.6 + r1 * 5 : edge + 11 + r1 * 28);
          const s = (row === 0 ? 0.55 : 0.8) + r2 * (row === 0 ? 0.5 : 0.9);
          const tz = z + (r2 - 0.5) * SP;
          place(trunks, nt++, lateral, s, tz, s, s, s);
          if (r3 < 0.62) {
            place(roundCrowns, nr, lateral, s * 3.9, tz, s, s * 0.95, s, r1 * 6);
            roundCrowns.setColorAt(nr, c.set(crownCols[Math.floor(r2 * crownCols.length * 0.999)] as string));
            nr++;
          } else {
            place(pineLow, np, lateral, s * 3.5, tz, s, s, s);
            place(pineTop, np, lateral, s * 5.9, tz, s, s, s);
            const pc = pineCols[Math.floor(r2 * 2.99)] as string;
            pineLow.setColorAt(np, c.set(pc)); pineTop.setColorAt(np, c.set(pc));
            np++;
          }
        }
        // arbusto, pedrinha, cogumelo, flores, tufos junto a estrada
        const b1 = hash(k * 17 + sd), b2 = hash(k * 19 + sd + 4);
        place(bushes, nb, side * (edge + 1.9 + b1 * 3), 0.35, z + b2 * SP, 1 + b2 * 0.6, 0.8, 1 + b1 * 0.5, b1 * 6);
        bushes.setColorAt(nb++, c.set(bushCols[Math.floor(b1 * 2.99)] as string));
        if (b1 > 0.45) place(smallRocks, nk++, side * (edge + 1.5 + b2 * 4), 0.15, z + b1 * SP, 1 + b2, 0.7, 1 + b1, b2 * 5);
        if (b2 > 0.4) {
          const mx = side * (edge + 1.3 + b1 * 3.5), mz = z + b2 * SP * 0.9, ms = 0.9 + b1 * 0.8;
          place(mushStems, nm, mx, 0.15 * ms, mz, ms, ms, ms);
          place(mushCaps, nm, mx, 0.28 * ms, mz, ms, ms, ms);
          mushCaps.setColorAt(nm++, c.set(mushCols[Math.floor(b1 * 2.99)] as string));
        }
        for (let f = 0; f < 2; f++) {
          const fr = hash(k * 23 + sd * 5 + f);
          const fx = side * (edge + 1.0 + hash(k * 29 + f + sd) * 4.5), fz = z + hash(k * 31 + f) * SP;
          const fs = 0.8 + fr * 0.8;
          place(flowerStems, nf, fx, 0.25 * fs, fz, fs, fs, fs);
          place(flowerHeads, nf, fx, 0.55 * fs, fz, fs, fs, fs, fr * 6);
          flowerHeads.setColorAt(nf++, c.set(flowerCols[Math.floor(fr * 4.99)] as string));
        }
        for (let t = 0; t < 4; t++) {
          const tr = hash(k * 37 + sd * 9 + t);
          place(tufts, nu, side * (edge + 0.8 + hash(k * 41 + t + sd) * 7), 0.25, z + hash(k * 43 + t) * SP, 1, 0.8 + tr * 0.8, 1, tr * 6);
          tufts.setColorAt(nu++, c.set(tuftCols[Math.floor(tr * 2.99)] as string));
        }
      }
    }
    const sets: [THREE.InstancedMesh, number][] = [[trunks, nt], [roundCrowns, nr], [pineLow, np], [pineTop, np], [bushes, nb], [smallRocks, nk],
      [flowerHeads, nf], [flowerStems, nf], [mushCaps, nm], [mushStems, nm], [tufts, nu]];
    for (const [m, n] of sets) {
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  };
  return { object: group, tintMats, layout };
}
