import * as THREE from 'three';
import { glowTexture } from '../effects';
import { hash } from './helpers';
import type { WorldKit } from './helpers';
import { Bake, makeFlame, vcMat } from './dungeon_kit';

// ---------------------------------------------------------------------------
// Personagens do mundo `dungeon`: esqueleto bonachao e dragao simpatico (design original, estilo brinquedo).
// Todos "de frente" para -z (a camera vem de -z).
// ---------------------------------------------------------------------------

const BONE = '#f5eed6';
const BONE_D = '#d9ccaa';
const DARK = '#2a1d3d';

/** Esqueletinho de olhos grandes com escudo e espadinha (altura ~1,05 m, sem nada assustador). */
export function skeletonGeo(kit: WorldKit): THREE.BufferGeometry {
  return kit.geo('dgSkeleton', () => {
    const b = new Bake();
    for (const sx of [-1, 1]) {
      b.box(0.15, 0.07, 0.24, BONE_D, sx * 0.1, 0.035, -0.04);
      b.cyl(0.035, 0.035, 0.26, BONE, sx * 0.1, 0.2, 0);
    }
    b.box(0.3, 0.1, 0.17, BONE_D, 0, 0.38, 0);
    b.cyl(0.03, 0.03, 0.2, BONE, 0, 0.5, 0);
    for (const y of [0.45, 0.52, 0.59]) b.tor(0.14, 0.022, BONE, 0, y, 0, { rx: Math.PI / 2, sz: 0.75 }, Math.PI * 2, 10);
    // cabecao
    b.sph(0.25, BONE, 0, 0.86, 0, { sy: 0.95 }, 10);
    b.box(0.22, 0.07, 0.17, BONE_D, 0, 0.66, -0.04);
    for (const sx of [-1, 1]) {
      b.sph(0.08, DARK, sx * 0.095, 0.88, -0.2, { sz: 0.5 });
      b.sph(0.03, '#ffffff', sx * 0.075, 0.91, -0.235);
    }
    b.cone(0.03, 0.06, DARK, 0, 0.8, -0.235, 3, { rx: -Math.PI / 2 });
    b.tor(0.075, 0.013, DARK, 0, 0.745, -0.205, { rz: Math.PI, rx: -0.25 }, Math.PI, 8);
    // espada (direita da tela = x negativo no mundo; fica de lado do corpo)
    b.cyl(0.028, 0.028, 0.3, BONE, -0.2, 0.52, -0.02, 6, { rz: -0.5 });
    b.box(0.05, 0.5, 0.022, '#cfd8e8', -0.33, 0.72, -0.05);
    b.box(0.17, 0.045, 0.055, '#ffc933', -0.33, 0.46, -0.05);
    // escudo
    b.cyl(0.028, 0.028, 0.3, BONE, 0.17, 0.52, -0.02, 6, { rz: 0.5 });
    b.cyl(0.3, 0.3, 0.06, '#2f7be0', 0.2, 0.52, -0.17, 14, { rx: Math.PI / 2 });
    b.tor(0.3, 0.035, '#d8344f', 0.2, 0.52, -0.2, {}, Math.PI * 2, 14);
    b.sph(0.075, '#ffc933', 0.2, 0.52, -0.22);
    return b.build();
  });
}

/** Caixote de madeira / barril para empilhar. */
export function barrelGeo(kit: WorldKit): THREE.BufferGeometry {
  return kit.geo('dgBarrel', () => {
    const b = new Bake();
    b.cyl(0.3, 0.3, 0.56, '#a8643a', 0, 0.28, 0, 10);
    b.cyl(0.33, 0.33, 0.1, '#a8643a', 0, 0.28, 0, 10);
    for (const y of [0.1, 0.46]) b.tor(0.325, 0.03, '#4a4458', 0, y, 0, { rx: Math.PI / 2 }, Math.PI * 2, 10);
    b.cyl(0.27, 0.27, 0.02, '#d99a5e', 0, 0.565, 0, 10);
    return b.build();
  });
}
export function crateGeo(kit: WorldKit): THREE.BufferGeometry {
  return kit.geo('dgCrate', () => {
    const b = new Bake();
    b.box(0.5, 0.5, 0.5, '#c88a4a', 0, 0.25, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(0.07, 0.52, 0.07, '#8a5a30', sx * 0.22, 0.25, sz * 0.22);
    b.box(0.52, 0.07, 0.52, '#8a5a30', 0, 0.03, 0);
    b.box(0.52, 0.07, 0.52, '#8a5a30', 0, 0.47, 0);
    b.box(0.04, 0.5, 0.52, '#8a5a30', 0, 0.25, 0, { rz: 0.75 });
    return b.build();
  });
}

// ---------------------------------------------------------------------------
// dragao
// ---------------------------------------------------------------------------

const D_BODY = '#46c27a', D_BELLY = '#ffe39a', D_SPIKE = '#ffd04a', D_HORN = '#fff1c9', D_WING = '#ff7a59', D_BONE = '#d4503a';
const GOLDS = ['#ffbf1f', '#ffd23a', '#f5a90f', '#ffe066'];
const GEMS = ['#ff3d6e', '#3da5ff', '#4cd97b', '#c77dff', '#ffffff'];

const UP = new THREE.Vector3(0, 1, 0);
function bone(b: Bake, a: THREE.Vector3, c: THREE.Vector3, r: number, color: string): void {
  const d = new THREE.Vector3().subVectors(c, a);
  const len = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(UP, d.normalize());
  const e = new THREE.Euler().setFromQuaternion(q);
  b.cyl(r, r, len, color, (a.x + c.x) / 2, (a.y + c.y) / 2, (a.z + c.z) / 2, 6, { rx: e.x, ry: e.y, rz: e.z });
}

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const WS = V(0, 0, 0), WE = V(2.4, 2.6, -0.4), WW = V(5.0, 3.6, 0.4), WT1 = V(8.6, 5.2, 1.4), WT2 = V(8.2, 2.4, 2.8), WT3 = V(6.0, 0.2, 3.4), WB = V(0.4, -1.0, 3.0);

function wingGeo(kit: WorldKit): THREE.BufferGeometry {
  return kit.geo('dgWing', () => {
    const tris: [THREE.Vector3, THREE.Vector3, THREE.Vector3][] = [[WW, WT1, WT2], [WW, WT2, WT3], [WW, WT3, WB], [WW, WB, WS], [WW, WS, WE]];
    const pos: number[] = [], col: number[] = [];
    const c = new THREE.Color(), tip = new THREE.Color('#ffb36b');
    for (const t of tris) for (const v of t) {
      pos.push(v.x, v.y, v.z);
      c.set(D_WING).lerp(tip, Math.min(1, Math.max(0, (v.x - 4) / 5)));
      col.push(c.r, c.g, c.b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  });
}
function wingBones(kit: WorldKit): THREE.BufferGeometry {
  return kit.geo('dgWingBones', () => {
    const b = new Bake();
    bone(b, WS, WE, 0.32, D_BODY); bone(b, WE, WW, 0.26, D_BODY);
    for (const t of [WT1, WT2, WT3]) bone(b, WW, t, 0.13, D_BONE);
    b.sph(0.3, D_BODY, WE.x, WE.y, WE.z); b.sph(0.26, D_BODY, WW.x, WW.y, WW.z);
    return b.build();
  });
}

function headGeo(kit: WorldKit): THREE.BufferGeometry {
  return kit.geo('dgHead', () => {
    const b = new Bake();
    b.sph(1.15, D_BODY, 0, 0, 0, { sy: 0.9, sz: 1.1 }, 10);
    b.box(1.0, 0.62, 1.0, D_BODY, 0, -0.25, -0.95);
    b.box(0.9, 0.2, 0.9, D_BELLY, 0, -0.55, -0.95);
    for (const sx of [-1, 1]) {
      b.sph(0.09, DARK, sx * 0.28, -0.08, -1.47);
      b.sph(0.34, '#ffffff', sx * 0.58, 0.42, -0.78, {}, 9);
      b.sph(0.2, DARK, sx * 0.58, 0.42, -1.0, { sz: 0.6 });
      b.sph(0.07, '#ffffff', sx * 0.52, 0.5, -1.15);
      b.sph(0.22, '#ff8fb0', sx * 0.88, -0.12, -0.75, { sz: 0.5, sy: 0.7 });
      b.cone(0.28, 0.95, D_HORN, sx * 0.55, 0.98, 0.1, 6, { rx: -0.45 });
      b.cone(0.3, 0.8, D_SPIKE, sx * 1.15, 0.2, 0.3, 4, { rz: -sx * Math.PI / 2 });
    }
    b.tor(0.38, 0.045, DARK, 0, -0.32, -1.47, { rz: Math.PI }, Math.PI, 10);
    // chapeu de festa
    b.cone(0.55, 1.2, '#ff4fa3', 0, 1.65, -0.15, 8, { rx: -0.12 });
    b.tor(0.44, 0.07, '#ffe14a', 0, 1.3, -0.12, { rx: Math.PI / 2 - 0.12 }, Math.PI * 2, 10);
    b.tor(0.3, 0.06, '#ffe14a', 0, 1.78, -0.2, { rx: Math.PI / 2 - 0.12 }, Math.PI * 2, 10);
    b.sph(0.2, '#ffe14a', 0, 2.3, -0.28);
    return b.build();
  });
}

function bodyGeo(kit: WorldKit): THREE.BufferGeometry {
  return kit.geo('dgBody', () => {
    const b = new Bake();
    b.sph(1, D_BODY, 0, 3.9, 1.0, { sx: 2.3, sy: 1.7, sz: 3.6 }, 12);
    b.sph(1, D_BELLY, 0, 3.4, 0.4, { sx: 1.9, sy: 1.15, sz: 3.0 }, 10);
    for (const sx of [-1, 1]) {
      b.sph(1.2, D_BODY, sx * 2.0, 3.1, 2.4, {}, 8);
      b.sph(0.7, D_BODY, sx * 2.0, 2.65, 3.5, { sy: 0.6, sz: 1.3 });
      b.sph(0.8, D_BODY, sx * 1.4, 2.95, -2.8, { sy: 0.7, sz: 1.1 });
      for (const dx of [-0.35, 0, 0.35]) b.cone(0.17, 0.5, D_HORN, sx * 1.4 + dx, 2.7, -3.6, 5, { rx: -Math.PI / 2 });
    }
    // pescoco
    b.sph(1.05, D_BODY, 0, 4.7, -2.4); b.sph(0.98, D_BODY, 0, 5.0, -3.3); b.sph(0.92, D_BODY, 0, 5.2, -4.0);
    b.sph(0.9, D_BELLY, 0, 4.4, -3.0, { sx: 0.6, sz: 0.8 });
    // espinhos do dorso
    for (let i = 0; i < 7; i++) {
      const z = -1.6 + i * 1.15;
      const t = (z - 1.0) / 3.6;
      const y = 3.9 + 1.7 * Math.sqrt(Math.max(0, 1 - t * t));
      b.cone(0.4 - i * 0.02, 0.9 - i * 0.05, D_SPIKE, 0, y + 0.3, z, 4, { rx: 0.15 });
    }
    return b.build();
  });
}

function moundGeo(kit: WorldKit): THREE.BufferGeometry {
  return kit.geo('dgMound', () => {
    const b = new Bake();
    b.sph(1, GOLDS[0] as string, 0, 0, 0, { sx: 7.5, sy: 2.7, sz: 7.8 }, 14);
    for (let i = 0; i < 16; i++) {
      const a = hash(i * 3) * Math.PI * 2, r = 2 + hash(i * 3 + 1) * 5.2;
      const x = Math.cos(a) * r, z = Math.sin(a) * r * 1.05;
      const y = 2.6 * Math.sqrt(Math.max(0, 1 - (x / 7.5) ** 2 - (z / 7.8) ** 2)) - 0.2;
      b.sph(0.8 + hash(i + 40) * 0.9, GOLDS[i % GOLDS.length] as string, x, y, z, { sy: 0.65 }, 7);
    }
    for (let i = 0; i < 18; i++) {
      const a = hash(i * 7 + 2) * Math.PI * 2, r = 1.5 + hash(i * 7 + 3) * 5.6;
      const x = Math.cos(a) * r, z = Math.sin(a) * r * 1.05;
      const y = 2.6 * Math.sqrt(Math.max(0, 1 - (x / 7.5) ** 2 - (z / 7.8) ** 2)) + 0.35;
      b.add(new THREE.OctahedronGeometry(0.28 + hash(i + 9) * 0.2, 0), GEMS[i % GEMS.length] as string, x, y, z, { ry: i, sy: 1.3 });
    }
    return b.build();
  });
}

export interface Dragon {
  root: THREE.Group;
  /** anima respiracao, cabeca, asas, cauda, fumaca e a chama do chapeu */
  update(time: number): void;
}

/** Dragao simpatico deitado sobre o monte de tesouro (origem: centro do monte, no chao; olha para -z). */
export function buildDragon(kit: WorldKit): Dragon {
  const root = new THREE.Group();
  const vc = vcMat(kit);
  const body = new THREE.Mesh(bodyGeo(kit), vc);
  body.castShadow = true;
  const mound = new THREE.Mesh(moundGeo(kit), vc);
  mound.castShadow = true;
  // moedas soltas sobre o monte
  const coinG = kit.geo('dgCoin', () => new THREE.CylinderGeometry(0.34, 0.34, 0.07, 10));
  const coins = kit.inst(coinG, '#ffd23a', 150, { cast: false });
  const col = new THREE.Color();
  for (let i = 0; i < 150; i++) {
    const a = hash(i * 5 + 1) * Math.PI * 2, r = 1 + hash(i * 5 + 2) * 6.3;
    const x = Math.cos(a) * r, z = Math.sin(a) * r * 1.04;
    const y = 2.7 * Math.sqrt(Math.max(0, 1 - (x / 7.5) ** 2 - (z / 7.8) ** 2)) + 0.05;
    const t = kit.tmp;
    t.position.set(x, y, z); t.rotation.set((hash(i) - 0.5) * 1.2, hash(i + 3) * 6, (hash(i + 7) - 0.5) * 1.2); t.scale.setScalar(0.8 + hash(i + 11) * 0.5); t.updateMatrix();
    coins.setMatrixAt(i, t.matrix);
    coins.setColorAt(i, col.set(GOLDS[i % GOLDS.length] as string));
  }
  coins.count = 150;
  const cm = coins.material as THREE.MeshStandardMaterial;
  cm.emissive.set('#a85a00'); cm.emissiveIntensity = 0.5; cm.metalness = 0.4; cm.roughness = 0.35;
  root.add(mound, coins, body);

  // cabeca
  const head = new THREE.Group();
  const headMesh = new THREE.Mesh(headGeo(kit), vc);
  headMesh.castShadow = true;
  head.add(headMesh);
  head.position.set(0, 5.4, -5.1);
  const party = makeFlame(1.1, 1.3, 3.6);
  party.root.position.set(0, 2.45, -0.28);
  head.add(party.root);
  root.add(head);

  // asas
  const wings: THREE.Group[] = [];
  const wg = wingGeo(kit);
  const membraneMat = vcMat(kit, 0.6234, true);
  for (const s of [-1, 1]) {
    const w = new THREE.Group();
    w.add(new THREE.Mesh(wg, membraneMat), new THREE.Mesh(wingBones(kit), vc));
    w.position.set(s * 1.7, 5.0, 0.2);
    w.rotation.y = s * 0.12;
    w.scale.x = s;
    root.add(w);
    wings.push(w);
  }

  // cauda: cadeia de segmentos que balanca
  const tail: THREE.Group[] = [];
  let parent: THREE.Object3D = root;
  const tailSph = kit.geo('dgTail', () => new THREE.SphereGeometry(1, 8, 6));
  for (let i = 0; i < 6; i++) {
    const seg = new THREE.Group();
    const r = 1.05 - i * 0.15;
    const m = new THREE.Mesh(tailSph, kit.mat(i % 2 ? '#3fb36d' : D_BODY));
    m.scale.set(r, r * 0.85, r * 1.25); m.castShadow = true;
    seg.add(m);
    if (i < 5) { const sp = new THREE.Mesh(kit.geo('dgTailSpike', () => new THREE.ConeGeometry(0.28, 0.6, 4)), kit.mat(D_SPIKE)); sp.position.y = r * 0.9; seg.add(sp); }
    if (i === 5) { const tip = new THREE.Mesh(kit.geo('dgTailTip', () => new THREE.ConeGeometry(0.55, 1.1, 3)), kit.mat('#ff4fa3')); tip.rotation.x = Math.PI / 2; tip.position.z = 0.9; seg.add(tip); }
    if (i === 0) seg.position.set(0, 3.2, 4.2); else seg.position.set(0, -0.12, 1.25);
    parent.add(seg);
    tail.push(seg);
    parent = seg;
  }

  // fumaca nas ventas
  const smoke: THREE.Sprite[] = [];
  for (let i = 0; i < 6; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: '#cfd3e8', transparent: true, opacity: 0.3, depthWrite: false }));
    root.add(sp);
    smoke.push(sp);
  }

  return {
    root,
    update(t: number): void {
      body.scale.y = 1 + 0.012 * Math.sin(t * 1.7);
      head.position.y = 5.4 + 0.1 * Math.sin(t * 1.3);
      head.rotation.z = 0.04 * Math.sin(t * 0.8);
      head.rotation.x = 0.03 * Math.sin(t * 1.3 + 1);
      party.flicker(t);
      for (let i = 0; i < wings.length; i++) {
        const w = wings[i] as THREE.Group;
        w.rotation.z = 0.12 * Math.sin(t * 1.6 + i * 0.3);
      }
      for (let i = 0; i < tail.length; i++) (tail[i] as THREE.Group).rotation.y = 0.3 + 0.1 * Math.sin(t * 1.4 - i * 0.7);
      for (let i = 0; i < smoke.length; i++) {
        const sp = smoke[i] as THREE.Sprite;
        const side = i % 2 ? 1 : -1;
        const p = (t * 0.28 + i / smoke.length) % 1;
        sp.position.set(side * 0.28 + side * p * 0.5, 5.3 + p * 2.4, -6.6 - p * 0.8);
        sp.scale.setScalar(0.45 + p * 1.7);
        sp.material.opacity = 0.34 * (1 - p);
      }
    },
  };
}
