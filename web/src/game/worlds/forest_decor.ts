import * as THREE from 'three';
import { ROAD_WIDTH_M } from '../palette';
import { halo, lantern, limb, put, sphereGeo } from './forest_kit';
import type { WorldKit } from './helpers';
import type { DecorPiece } from './types';

const BUNTING = ['#ff8a5c', '#ffd36a', '#7fffe6', '#c89bff', '#ff8de1'];

interface Arch { group: THREE.Group; halos: THREE.Sprite[]; bunting: THREE.Object3D[] }

/** Arco de madeira com lanternas, placa com `text` e bandeirinhas. Posicionado em z. */
function woodArch(kit: WorldKit, z: number, text: string, c1: string, c2: string): Arch {
  const { mat, geo, mesh } = kit;
  const g = new THREE.Group();
  const halos: THREE.Sprite[] = [];
  const wood = mat('#8a5a36');
  const band = mat('#e7b94f', { rough: 0.5 });
  const half = ROAD_WIDTH_M / 2 + 1.5;
  for (const sx of [-1, 1]) {
    put(g, mesh(geo('f_apost', () => new THREE.CylinderGeometry(0.42, 0.52, 6.6, 10)), wood, sx * half, 3.3, 0));
    for (const y of [0.9, 2.6, 4.4]) put(g, mesh(geo('f_aband', () => new THREE.TorusGeometry(0.47, 0.06, 5, 12)), band, sx * half, y, 0, false), 1, 1, 1, Math.PI / 2);
    put(g, mesh(geo('f_afoot', () => new THREE.CylinderGeometry(0.85, 0.95, 0.35, 10)), mat('#6f6a8c'), sx * half, 0.17, 0));
    // lanterna grande no topo do poste
    const l = lantern(kit, sx * half, 7.25, 0, 2.2);
    g.add(l); halos.push(l.userData.halo as THREE.Sprite);
    // folhagem na ponta
    put(g, mesh(geo('f_aleaf', () => new THREE.IcosahedronGeometry(0.7, 0)), mat('#3f8a7a', { rough: 0.9 }), sx * half, 6.5, 0), 1.1, 0.8, 1.1);
  }
  const banner = kit.sign(text, half * 2 + 0.6, 2.4, c1, c2);
  // placa acesa por lanternas: a face tem brilho proprio para continuar legivel de noite
  for (const m of banner.material as THREE.MeshStandardMaterial[]) if (m.map) { m.emissive.set('#ffffff'); m.emissiveMap = m.map; m.emissiveIntensity = 0.75; }
  banner.position.set(0, 6.0, 0);
  g.add(banner);
  // lanternas penduradas sob a placa e bandeirinhas em curva
  for (const x of [-half * 0.5, 0, half * 0.5]) {
    const l = lantern(kit, x, 4.1, -0.25, 1.3);
    limb(kit, g, mat('#3a2a20'), [x, 4.45, -0.25], [x, 4.8, -0.2], 0.015);
    g.add(l); halos.push(l.userData.halo as THREE.Sprite);
  }
  const bunting: THREE.Object3D[] = [];
  const n = 18;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const tri = mesh(geo('f_bunt', () => new THREE.ConeGeometry(0.28, 0.6, 3)), mat(BUNTING[i % BUNTING.length] as string), -half + t * half * 2, 4.9 - Math.sin(t * Math.PI) * 0.4, -0.3, false);
    tri.rotation.x = Math.PI; tri.rotation.y = 0.6;
    bunting.push(tri); g.add(tri);
  }
  g.position.z = z;
  return { group: g, halos, bunting };
}

const sway = (a: Arch, time: number): void => {
  a.bunting.forEach((b, i) => { b.rotation.z = Math.sin(time * 3 + i) * 0.15; });
  a.halos.forEach((h, i) => { h.material.opacity = 0.5 + 0.08 * Math.sin(time * 8 + i * 2) + 0.04 * Math.sin(time * 21 + i); });
};

/** LARGADA: arco de madeira com lanternas e faixa quadriculada. */
export function forestStart(kit: WorldKit): DecorPiece {
  const g = new THREE.Group();
  const arch = woodArch(kit, 0, 'LARGADA', '#8a5a34', '#5a3a20');
  g.add(arch.group, kit.checker(0, 2));
  return { object: g, update: (time) => sway(arch, time) };
}

/** Fogueira grande: toras em cabana, chamas em camadas, brilho aditivo e mancha de luz no chao. */
function bonfire(kit: WorldKit, x: number, z: number, scale: number): { group: THREE.Group; flames: THREE.Mesh[]; glow: THREE.Sprite[] } {
  const { mat, geo, mesh } = kit;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(scale);
  const wood = mat('#a8754a');
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    limb(kit, g, wood, [Math.cos(a) * 1.0, 0.15, Math.sin(a) * 1.0], [Math.cos(a) * 0.2, 1.5, Math.sin(a) * 0.2], 0.15, true);
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.3;
    put(g, mesh(geo('f_fstone', () => new THREE.DodecahedronGeometry(0.28, 0)), mat('#8590b2', { rough: 0.9 }), Math.cos(a) * 1.55, 0.14, Math.sin(a) * 1.55), 1, 0.7, 1, 0, a);
  }
  const flames: THREE.Mesh[] = [];
  const specs: [string, number, number, number][] = [['#ff6a1a', 0.85, 2.4, 0], ['#ff9a2a', 0.6, 2.0, 0.25], ['#ffd24a', 0.4, 1.5, -0.2]];
  specs.forEach(([col, r, h, off], i) => {
    const f = new THREE.Mesh(geo(`f_flame${i}`, () => new THREE.ConeGeometry(r, h, 8).translate(0, h / 2, 0)), new THREE.MeshBasicMaterial({ color: col }));
    f.position.set(off, 0.3, off * 0.6);
    flames.push(f); g.add(f);
  });
  const glow = [halo('#ff9a40', 9, 0.8), halo('#ffd36a', 4, 0.8)];
  glow[0]?.position.set(0, 1.3, -0.5); glow[1]?.position.set(0, 1.0, -0.4);
  g.add(...glow);
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshBasicMaterial({ map: kit.glowTexture(), color: '#ff8a30', transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending }));
  pool.rotation.x = -Math.PI / 2; pool.position.y = 0.06; pool.renderOrder = 2;
  g.add(pool);
  return { group: g, flames, glow };
}

/** Cabana de toras com telhado, janelas acesas, porta e chamine. Fachada para -z. */
function cabin(kit: WorldKit, windowMat: THREE.MeshStandardMaterial): THREE.Group {
  const { mat, geo, mesh } = kit;
  const g = new THREE.Group();
  const logA = mat('#9a6a40'), logB = mat('#835735');
  const W = 12, D = 8;
  const rows = 9;
  for (let i = 0; i < rows; i++) {
    const y = 0.32 + i * 0.58;
    const m = i % 2 ? logA : logB;
    put(g, mesh(geo('f_clog', () => new THREE.CylinderGeometry(0.34, 0.34, 1, 9)), m, 0, y, -D / 2), 1, W, 1, 0, 0, Math.PI / 2);
    put(g, mesh(geo('f_clog', () => new THREE.CylinderGeometry(0.34, 0.34, 1, 9)), m, 0, y, D / 2), 1, W, 1, 0, 0, Math.PI / 2);
    for (const sx of [-1, 1]) put(g, mesh(geo('f_clog', () => new THREE.CylinderGeometry(0.34, 0.34, 1, 9)), m, sx * W / 2, y, 0), 1, D, 1, Math.PI / 2, 0, 0);
  }
  // telhado de duas aguas (cor ameixa) + cumeeira
  const roofM = mat('#7a3f5e', { rough: 0.8 });
  for (const sz of [-1, 1]) put(g, mesh(geo('f_roof', () => new THREE.BoxGeometry(W + 2, 0.4, D / 2 + 1.3)), roofM, 0, 6.6, sz * 2.0), 1, 1, 1, sz * 0.62);
  put(g, mesh(geo('f_ridge', () => new THREE.CylinderGeometry(0.28, 0.28, 1, 8)), mat('#e7b94f'), 0, 7.65, 0), 1, W + 2.2, 1, 0, 0, Math.PI / 2);
  // empenas triangulares de tras e da frente (preenchem o espaco do telhado)
  const gable = geo('f_gable', () => { const s = new THREE.Shape(); s.moveTo(-W / 2, 0); s.lineTo(W / 2, 0); s.lineTo(0, 2.6); s.closePath(); return new THREE.ExtrudeGeometry(s, { depth: 0.4, bevelEnabled: false }); });
  g.add(mesh(gable, logB, 0, 5.4, -D / 2 - 0.2));
  // chamine de pedra
  put(g, mesh(geo('f_chim', () => new THREE.BoxGeometry(1.2, 4, 1.2)), mat('#8590b2', { rough: 0.9 }), 3.6, 7.6, 1.5));
  // porta e janelas quentes
  put(g, mesh(geo('f_door', () => new THREE.BoxGeometry(2.2, 3.4, 0.3)), mat('#4a2f22'), 0, 1.7, -D / 2 - 0.3));
  put(g, mesh(geo('f_doorglow', () => new THREE.BoxGeometry(1.5, 2.6, 0.3)), windowMat, 0, 1.6, -D / 2 - 0.5, false));
  for (const sx of [-1, 1]) {
    put(g, mesh(geo('f_win', () => new THREE.BoxGeometry(1.7, 1.5, 0.3)), windowMat, sx * 4, 2.6, -D / 2 - 0.3, false));
    put(g, mesh(geo('f_winframe', () => new THREE.BoxGeometry(2.1, 1.9, 0.2)), mat('#5a3a20'), sx * 4, 2.6, -D / 2 - 0.2, false));
    const lam = lantern(kit, sx * 2.1, 3.6, -D / 2 - 0.9, 1.4);
    g.add(lam);
  }
  return g;
}

/** Barraca triangular de acampamento. */
function tent(kit: WorldKit, color: string): THREE.Group {
  const g = new THREE.Group();
  const m = kit.mat(color, { rough: 0.9 });
  put(g, kit.mesh(kit.geo('f_tent', () => new THREE.ConeGeometry(2.4, 3.2, 4)), m, 0, 1.6, 0), 1, 1, 1, 0, Math.PI / 4);
  put(g, kit.mesh(kit.geo('f_tentdoor', () => new THREE.ConeGeometry(0.9, 1.7, 3)), kit.mat('#2a1c3a'), 0, 0.85, -1.62, false), 1, 1, 0.3);
  return g;
}

/** CHEGADA: arco, faixa quadriculada, fogueira grande, barracas, bandeirinhas e a cabana (fogos nascem dela). */
export function forestGoal(kit: WorldKit, len: number): DecorPiece {
  const g = new THREE.Group();
  const arch = woodArch(kit, len, 'CHEGADA', '#d9584a', '#962f3a');
  const windowMat = new THREE.MeshStandardMaterial({ color: '#ffe3a0', emissive: '#ffb94a', emissiveIntensity: 1.2, roughness: 0.4 });
  const house = cabin(kit, windowMat);
  house.position.set(0, 0, len + 42);
  const fire = bonfire(kit, 0, len + 24, 1.5);
  g.add(arch.group, kit.checker(len, 3), house, fire.group);
  // barracas e toras-banco ao redor da fogueira
  const tents: [number, number, string][] = [[-12, len + 30, '#e0675a'], [12.5, len + 32, '#4aa8c4']];
  for (const [x, z, col] of tents) { const t = tent(kit, col); t.position.set(x, 0, z); t.rotation.y = x > 0 ? 0.5 : -0.5; g.add(t); }
  for (let i = 0; i < 5; i++) {
    const a = Math.PI * (0.15 + i * 0.175) + Math.PI;
    put(g, kit.mesh(kit.geo('f_seat', () => new THREE.CylinderGeometry(0.3, 0.3, 1.8, 8)), kit.mat('#a8754a'), Math.cos(a) * 5.5, 0.3, len + 24 + Math.sin(a) * 5.5), 1, 1, 1, 0, a, Math.PI / 2);
  }
  // bandeirinhas ligando o arco as barracas e a cabana
  const flags: THREE.Mesh[] = [];
  const strings: [number, number, number, number][] = [[-5.5, len, -12, len + 30], [5.5, len, 12.5, len + 32], [-12, len + 30, -6, len + 40], [12.5, len + 32, 6, len + 40]];
  for (const [x0, z0, x1, z1] of strings) {
    const n = 12;
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const f = kit.mesh(kit.geo('f_flag', () => new THREE.ConeGeometry(0.26, 0.55, 3)), kit.mat(BUNTING[i % BUNTING.length] as string), x0 + (x1 - x0) * t, 5.4 - Math.sin(t * Math.PI) * 1.6, z0 + (z1 - z0) * t, false);
      f.rotation.x = Math.PI;
      flags.push(f); g.add(f);
    }
  }
  return {
    object: g,
    anchorZ: len + 42,
    update(time) {
      sway(arch, time);
      windowMat.emissiveIntensity = 1.2 + 0.25 * Math.sin(time * 7) + 0.1 * Math.sin(time * 19);
      fire.flames.forEach((f, i) => {
        const k = 1 + 0.2 * Math.sin(time * (9 + i * 3) + i) + 0.1 * Math.sin(time * 17 + i * 2);
        f.scale.set(1 - (k - 1) * 0.4, k, 1 - (k - 1) * 0.4);
      });
      fire.glow.forEach((s, i) => { s.material.opacity = 0.75 + 0.12 * Math.sin(time * 10 + i); });
      flags.forEach((f, i) => { f.rotation.z = Math.sin(time * 3 + i * 0.7) * 0.18; });
    },
  };
}

/** Postes com lanterna a cada 100 m (marcadores de distancia), so visiveis perto da camera. */
export function forestRoadside(kit: WorldKit, len: number): DecorPiece {
  const { mat, geo, mesh } = kit;
  const root = new THREE.Group();
  const posts: { g: THREE.Group; z: number; halo: THREE.Sprite }[] = [];
  const wood = mat('#8a5a36');
  for (let z = 100; z < len - 30; z += 100) {
    for (const sx of [-1, 1]) {
      const g = new THREE.Group();
      g.add(mesh(geo('f_rpost', () => new THREE.CylinderGeometry(0.1, 0.14, 3.4, 7)), wood, 0, 1.7, 0));
      limb(kit, g, wood, [0, 3.2, 0], [-sx * 0.7, 3.4, 0], 0.07);
      const l = lantern(kit, -sx * 0.75, 3.1, 0, 1.7);
      g.add(l);
      // placa de madeira com a "dezena" de metros em pontinhos (1 pontinho por 100 m)
      const dots = Math.min(7, z / 100);
      for (let d = 0; d < dots; d++) put(g, mesh(sphereGeo(kit, 6), mat('#ffd36a', { emissive: '#ffb02e', ei: 1 }), (d - (dots - 1) / 2) * 0.22, 2.1, -0.16, false), 0.07);
      g.position.set(sx * (ROAD_WIDTH_M / 2 + 2.6), 0, z);
      root.add(g);
      posts.push({ g, z, halo: l.userData.halo as THREE.Sprite });
    }
  }
  return {
    object: root,
    update(time, dist) {
      for (const p of posts) {
        const vis = p.z > dist - 20 && p.z < dist + 170;
        p.g.visible = vis;
        if (vis) p.halo.material.opacity = 0.5 + 0.08 * Math.sin(time * 8 + p.z);
      }
    },
  };
}
