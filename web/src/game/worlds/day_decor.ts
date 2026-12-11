import * as THREE from 'three';
import { ROAD_WIDTH_M, SLOT_COLORS } from '../palette';
import type { WorldKit } from './helpers';
import { smooth } from './helpers';
import type { DecorPiece } from './types';

const bunting = (a: THREE.Object3D, time: number): void => {
  (a.userData.bunting as THREE.Object3D[] | undefined)?.forEach((b, i) => { b.rotation.z = Math.sin(time * 3 + i) * 0.15; });
};

/** Arco de LARGADA. */
export function dayStart(kit: WorldKit): DecorPiece {
  const g = new THREE.Group();
  const arch = kit.arch(0, 'LARGADA', '#3da5ff', '#1d6fd1', ['#ff5d73', '#ffc933', '#4cd97b', '#c77dff']);
  g.add(arch, kit.checker(0, 2));
  return { object: g, update: (time) => bunting(arch, time) };
}

/** Castelo (torres com telhados coloridos e bandeiras) com portao em arco. */
export function buildCastle(kit: WorldKit, windowMat: THREE.MeshStandardMaterial, flags: THREE.Object3D[]): THREE.Group {
  const { mat, geo, mesh, tmp } = kit;
  const g = new THREE.Group();
  const stone = mat('#fff1dc', { rough: 0.85 });
  const stone2 = mat('#ffe0ea', { rough: 0.85 });
  const trim = mat('#ffd84d', { rough: 0.3, metal: 0.4 });
  const door = mat('#7a4aa8');
  const roofCols = [...SLOT_COLORS];
  const add = (...o: THREE.Object3D[]) => o.forEach((x) => g.add(x));

  add(mesh(new THREE.BoxGeometry(36, 11, 4), stone, 0, 5.5, 0));
  add(mesh(new THREE.BoxGeometry(15, 22, 9), stone2, 0, 11, 5.5));
  const keepRoof = mesh(new THREE.ConeGeometry(11, 10, 4), mat('#ff5d73'), 0, 27, 5.5);
  keepRoof.rotation.y = Math.PI / 4; add(keepRoof);
  // ameias da muralha
  const cren = new THREE.InstancedMesh(geo('cren', () => new THREE.BoxGeometry(1.5, 1.4, 1.2)), stone, 15);
  for (let i = 0; i < 15; i++) { tmp.position.set(-17 + i * 2.43, 11.7, -1.6); tmp.rotation.set(0, 0, 0); tmp.scale.setScalar(1); tmp.updateMatrix(); cren.setMatrixAt(i, tmp.matrix); }
  cren.castShadow = true; add(cren);
  // portao em arco
  const shape = new THREE.Shape();
  shape.moveTo(-3, 0); shape.lineTo(-3, 5.5); shape.absarc(0, 5.5, 3, Math.PI, 0, true); shape.lineTo(3, 0); shape.lineTo(-3, 0);
  const gate = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.6, bevelEnabled: false }), door);
  gate.position.set(0, 0, -2.3); add(gate);
  const frame = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.3, bevelEnabled: false }), trim);
  frame.scale.set(1.14, 1.06, 1); frame.position.set(0, -0.05, -2.18); add(frame);
  for (const sx of [-1, 1]) add(mesh(geo('win', () => new THREE.BoxGeometry(1.2, 2.2, 0.3)), windowMat, sx * 9, 7, -2.1, false));
  for (const sy of [-1, 1]) add(mesh(geo('win2', () => new THREE.BoxGeometry(1.4, 2.6, 0.3)), windowMat, sy * 3, 15, 1.1, false));
  add(mesh(geo('keepwin', () => new THREE.BoxGeometry(2.2, 3.2, 0.3)), windowMat, 0, 19, 0.95, false));
  [-17, -9, 9, 17].forEach((sx, i) => {
    const h = i === 0 || i === 3 ? 21 : 16;
    const col = roofCols[i % 4] as string;
    const body = mesh(new THREE.CylinderGeometry(2.8, 3.1, h, 14), i % 2 ? stone2 : stone, sx, h / 2, 0);
    const collar = mesh(new THREE.CylinderGeometry(3.4, 3.4, 0.7, 14), trim, sx, h, 0);
    const cap = mesh(new THREE.ConeGeometry(3.7, 6.4, 14), mat(col), sx, h + 3.5, 0);
    const win = mesh(geo('twin', () => new THREE.BoxGeometry(1, 1.8, 0.3)), windowMat, sx, h * 0.62, -3, false);
    const pole = mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.4, 5), mat('#f4f0ff'), sx, h + 8.4, 0, false);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.4), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide }));
    flag.position.set(sx + 1.2, h + 9.4, 0);
    flags.push(flag);
    add(body, collar, cap, win, pole, flag);
  });
  return g;
}

/** CHEGADA: arco, tapete vermelho, faixa quadriculada e castelo (janelas acendem ao entardecer; fogos nascem dele). */
export function dayGoal(kit: WorldKit, len: number): DecorPiece {
  const g = new THREE.Group();
  const finish = kit.arch(len, 'CHEGADA', '#ff5d73', '#c92a4b', ['#ffc933', '#3da5ff', '#4cd97b', '#ffffff']);
  const carpet = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 36), new THREE.MeshStandardMaterial({ color: '#d8435f', roughness: 0.9 }));
  carpet.rotation.x = -Math.PI / 2; carpet.position.set(0, 0.03, len + 20);
  const trimL = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 36), new THREE.MeshBasicMaterial({ color: '#ffd84d' }));
  trimL.rotation.x = -Math.PI / 2;
  const trimR = trimL.clone(); trimL.position.set(2.85, 0.04, len + 20); trimR.position.set(-2.85, 0.04, len + 20);
  const windowMat = new THREE.MeshStandardMaterial({ color: '#ffe9a8', emissive: '#ffc94d', emissiveIntensity: 0.1, roughness: 0.4 });
  const flags: THREE.Object3D[] = [];
  const castle = buildCastle(kit, windowMat, flags);
  castle.position.set(0, 0, len + 42);
  g.add(finish, carpet, trimL, trimR, kit.checker(len, 3), castle);
  return {
    object: g,
    anchorZ: len + 42,
    update(time, _dist, dusk) {
      windowMat.emissiveIntensity = 0.1 + 1.6 * smooth(0.5, 1, dusk);
      for (const f of flags) f.rotation.y = Math.sin(time * 4 + f.position.x) * 0.45;
      bunting(finish, time);
    },
  };
}

/** Postes de balao a cada 100 m, nas bordas da pista. */
export function dayRoadside(kit: WorldKit, len: number): DecorPiece {
  const root = new THREE.Group();
  const markers: { g: THREE.Group; z: number; balloons: THREE.Object3D[] }[] = [];
  const balls = ['#ff5d73', '#3da5ff', '#ffc933', '#4cd97b', '#c77dff'];
  for (let z = 100; z < len - 30; z += 100) {
    for (const sx of [-1, 1]) {
      const g = new THREE.Group();
      g.add(kit.mesh(new THREE.CylinderGeometry(0.07, 0.09, 3.6, 6), kit.mat('#f4f0ff'), 0, 1.8, 0, false));
      const bl: THREE.Object3D[] = [];
      for (let i = 0; i < 3; i++) {
        const b = kit.mesh(kit.geo('balloon', () => new THREE.SphereGeometry(0.42, 10, 8)), kit.mat(balls[(z / 100 + i + (sx > 0 ? 2 : 0)) % balls.length] as string, { rough: 0.25 }), (i - 1) * 0.55, 4.0 + (i % 2) * 0.35, 0, false);
        b.scale.set(1, 1.2, 1); bl.push(b); g.add(b);
      }
      g.position.set(sx * (ROAD_WIDTH_M / 2 + 2.6), 0, z);
      root.add(g);
      markers.push({ g, z, balloons: bl });
    }
  }
  return {
    object: root,
    update(time, dist) {
      for (const m of markers) {
        const vis = m.z > dist - 20 && m.z < dist + 170;
        m.g.visible = vis;
        if (!vis) continue;
        m.balloons.forEach((b, i) => { b.position.y = 4.0 + (i % 2) * 0.35 + Math.sin(time * 1.8 + i + m.z) * 0.12; });
      }
    },
  };
}
