import * as THREE from 'three';
import { glowTexture } from '../effects';
import type { WorldKit } from './helpers';
import type { DecorPiece } from './types';
import { Bake, GOAL_Z, makeFlame, vcMat, wallTexture } from './dungeon_kit';
import { buildDragon } from './dungeon_chars';

const STONE = '#7d6fa6', STONE_D = '#5a4d7c', GOLD = '#ffc933';

interface Torch { flicker(t: number): void }

function torch(parent: THREE.Object3D, x: number, y: number, z: number, scale: number, phase: number, torches: Torch[]): void {
  const f = makeFlame(scale, phase, 1.5 * scale);
  f.root.position.set(x, y, z);
  parent.add(f.root);
  torches.push({ flicker: f.flicker });
}

/** Portao de pedra da LARGADA: duas torres com tochas, arco, faixa pendurada e bandeiras. */
export function dungeonStart(kit: WorldKit): DecorPiece {
  const g = new THREE.Group();
  const torches: Torch[] = [];
  const b = new Bake();
  const R = 6.0;
  for (const s of [-1, 1]) {
    b.box(2.3, 1.0, 2.3, STONE_D, s * R, 0.5, 0);
    b.box(1.9, 4.0, 1.9, STONE, s * R, 3.0, 0);
    b.box(2.3, 0.5, 2.3, STONE_D, s * R, 5.25, 0);
    for (const dx of [-0.85, 0, 0.85]) for (const dz of [-0.85, 0.85]) b.box(0.5, 0.5, 0.5, STONE_D, s * R + dx, 5.75, dz);
    b.box(2.1, 6.2, 1.9, STONE, s * (R + 2.0), 3.1, 0);
    b.box(0.7, 0.09, 0.09, '#4a4458', s * (R - 1.25), 3.0, -0.4);
    b.cyl(0.16, 0.1, 0.22, GOLD, s * (R - 1.6), 3.1, -0.4, 8);
    b.sph(0.18, GOLD, s * R, 6.15, 0);
  }
  b.tor(R, 0.7, STONE_D, 0, 5.0, 0, { sy: 0.7 }, Math.PI, 24);
  b.sph(0.45, GOLD, 0, 5.0 + R * 0.7 + 0.1, -0.1);
  for (const s of [-1, 1]) {
    const cx = s * 3.6;
    b.cyl(0.04, 0.04, 1.6, '#4a4458', cx, 7.1, -0.1, 5);
  }
  g.add(new THREE.Mesh(b.build(), vcMat(kit)));
  for (const s of [-1, 1]) torch(g, s * (R - 1.6), 3.2, -0.4, 1.3, s, torches);
  const sign = kit.sign('LARGADA', 7.6, 1.9, '#3da5ff', '#1d6fd1');
  sign.position.set(0, 6.0, -0.15);
  g.add(sign);
  // bandeiras nas torres
  const cloth = kit.geo('dgFlag', () => new THREE.BoxGeometry(1.3, 3.0, 0.06));
  [['#d8344f', -1], ['#2f7be0', 1]].forEach(([col, s]) => {
    const f = new THREE.Mesh(cloth, kit.mat(col as string));
    f.position.set((s as number) * R, 3.3, -1.0);
    g.add(f);
  });
  g.add(kit.checker(0, 2));
  return { object: g, update: (time) => { for (const t of torches) t.flicker(time); } };
}

function brickBox(kit: WorldKit, w: number, h: number, d: number, rx: number, ry: number, x: number, y: number, z: number, seed: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ map: wallTexture(rx, ry, seed), roughness: 0.9, flatShading: true }));
  m.position.set(x, y, z);
  void kit;
  return m;
}

/** Bau do tesouro aberto, com brilho. */
function chestGeos(kit: WorldKit): { body: THREE.BufferGeometry; lid: THREE.BufferGeometry } {
  const body = kit.geo('dgChest', () => {
    const b = new Bake();
    b.box(1.9, 0.95, 1.15, '#8a5230', 0, 0.48, 0);
    for (const x of [-0.7, 0.7]) b.box(0.18, 1.0, 1.2, GOLD, x, 0.5, 0);
    b.box(1.95, 0.12, 1.2, GOLD, 0, 0.95, 0);
    b.sph(1, '#ffbf1f', 0, 0.9, 0, { sx: 0.85, sy: 0.35, sz: 0.5 }, 8);
    b.box(0.3, 0.3, 0.1, GOLD, 0, 0.7, -0.62);
    return b.build();
  });
  const lid = kit.geo('dgChestLid', () => {
    const b = new Bake();
    b.box(1.9, 0.5, 1.15, '#8a5230', 0, 0.25, -0.575);
    for (const x of [-0.7, 0.7]) b.box(0.18, 0.55, 1.2, GOLD, x, 0.26, -0.575);
    b.box(1.95, 0.1, 1.2, GOLD, 0, 0.5, -0.575);
    return b.build();
  });
  return { body, lid };
}

/** CHEGADA: portal com faixa e a camara do dragao sobre o tesouro (sem teto: os fogos aparecem sobre ele). */
export function dungeonGoal(kit: WorldKit, len: number): DecorPiece {
  GOAL_Z.set(kit, len);
  const g = new THREE.Group();
  const torches: Torch[] = [];
  const vc = vcMat(kit);

  // portal de entrada
  for (const s of [-1, 1]) g.add(brickBox(kit, 8.6, 16, 2, 1.7, 3, s * 8.9, 8, len + 3, 3 + s));
  g.add(brickBox(kit, 9.2, 8, 2, 1.8, 1.6, 0, 12, len + 3, 7));
  const sign = kit.sign('CHEGADA', 7.8, 1.9, '#ff5d73', '#c92a4b');
  sign.position.set(0, 6.4, len + 1.85);
  g.add(sign);
  for (const s of [-1, 1]) torch(g, s * 4.1, 3.6, len + 1.8, 1.3, s * 2, torches);

  // camara
  const CH = 13;
  for (const s of [-1, 1]) g.add(brickBox(kit, 2, 22, 50, 8, 3.7, s * (CH + 1), 11, len + 29, 11 + s));
  g.add(brickBox(kit, 30, 22, 2, 5, 3.7, 0, 11, len + 55, 19));
  g.add(kit.checker(len, 3));

  // tapete vermelho com frisos dourados
  const carpet = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 19), new THREE.MeshStandardMaterial({ color: '#d8435f', roughness: 0.9 }));
  carpet.rotation.x = -Math.PI / 2; carpet.position.set(0, 0.03, len + 11.5);
  g.add(carpet);
  for (const s of [-1, 1]) {
    const tr = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 19), new THREE.MeshBasicMaterial({ color: GOLD }));
    tr.rotation.x = -Math.PI / 2; tr.position.set(s * 2.85, 0.04, len + 11.5);
    g.add(tr);
  }

  // tochas e bandeiras nas paredes da camara
  const clothG = kit.geo('dgGoalCloth', () => new THREE.BoxGeometry(0.06, 5, 2.2));
  [8, 20, 32, 44].forEach((dz, i) => {
    for (const s of [-1, 1]) {
      torch(g, s * (CH - 0.5), 4.2, len + dz, 1.7, i * 1.3 + s, torches);
      const c = new THREE.Mesh(clothG, kit.mat(['#d8344f', '#2f7be0', '#2fb86a', '#8a48d8'][(i + (s > 0 ? 2 : 0)) % 4] as string));
      c.position.set(s * (CH - 0.04), 8.6, len + dz + 6); g.add(c);
      const rod = new THREE.Mesh(kit.geo('dgGoalRod', () => new THREE.BoxGeometry(0.12, 0.12, 2.6)), kit.mat(GOLD));
      rod.position.set(s * (CH - 0.1), 11.2, len + dz + 6); g.add(rod);
    }
  });
  // braseiros ao lado do tapete
  const bowl = kit.geo('dgBrazier', () => {
    const b = new Bake();
    b.cyl(0.7, 0.4, 0.5, '#4a4458', 0, 1.1, 0, 8);
    for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; b.cyl(0.07, 0.09, 1.2, '#4a4458', Math.cos(a) * 0.35, 0.55, Math.sin(a) * 0.35, 5, { rz: Math.cos(a) * 0.15, rx: -Math.sin(a) * 0.15 }); }
    b.tor(0.7, 0.06, GOLD, 0, 1.36, 0, { rx: Math.PI / 2 }, Math.PI * 2, 10);
    return b.build();
  });
  for (const [x, dz] of [[-4.6, 6], [4.6, 6], [-4.6, 16], [4.6, 16]] as const) {
    const m = new THREE.Mesh(bowl, vc); m.position.set(x, 0, len + dz); g.add(m);
    torch(g, x, 1.35, len + dz, 2.0, x + dz, torches);
  }

  // bau do tesouro
  const ch = chestGeos(kit);
  const chest = new THREE.Group();
  chest.add(new THREE.Mesh(ch.body, vc));
  const lid = new THREE.Mesh(ch.lid, vc);
  lid.position.set(0, 0.95, 0.575); lid.rotation.x = 1.05;   // dobradica atras
  chest.add(lid);
  chest.position.set(-5.6, 0, len + 13); chest.rotation.y = 0.35;
  g.add(chest);
  const beam = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: '#ffe08a', transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }));
  beam.scale.set(2.6, 2.6, 1); beam.position.set(-5.6, 1.5, len + 13);
  g.add(beam);
  // pilhas de moedas e gemas ao lado do bau
  const heap = new THREE.Mesh(kit.geo('dgHeap', () => new Bake().sph(1, '#ffbf1f', 0, 0, 0, { sx: 1.3, sy: 0.55, sz: 1.1 }, 8).sph(0.3, '#ff3d6e', 0.3, 0.55, 0.1).sph(0.25, '#3da5ff', -0.4, 0.5, 0.2).build()), vc);
  heap.position.set(-3.7, 0.1, len + 15); g.add(heap);
  const heap2 = new THREE.Mesh(heap.geometry, vc); heap2.position.set(5.2, 0.1, len + 12); heap2.scale.setScalar(1.3); g.add(heap2);

  // o dragao
  const dragonZ = len + 30;
  const dragon = buildDragon(kit);
  dragon.root.position.set(0, 0, dragonZ);
  g.add(dragon.root);
  const aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: '#ffc94d', transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending }));
  aura.scale.set(22, 12, 1); aura.position.set(0, 4, dragonZ - 3);
  g.add(aura);

  return {
    object: g,
    anchorZ: len + 36,
    update(time) {
      dragon.update(time);
      for (const t of torches) t.flicker(time);
      aura.material.opacity = 0.07 + 0.03 * Math.sin(time * 1.4);
      beam.material.opacity = 0.3 + 0.1 * Math.sin(time * 3.1);
      lid.rotation.x = 1.05 + 0.03 * Math.sin(time * 2);
    },
  };
}
