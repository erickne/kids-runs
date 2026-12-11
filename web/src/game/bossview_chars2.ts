import type * as THREE from 'three';
import type { CharBuilder } from './bossview_chars';

const tilt = (m: THREE.Object3D, x: number, y: number, z: number): THREE.Object3D => { m.rotation.set(x, y, z); return m; };

// ---------------------------------------------------------------- MASMORRA: esqueleto cavaleiro bonachao com escudo
export const skeletonMid: CharBuilder = (p) => {
  const r = p.rig, B = r.body;
  r.height = 7.4; r.headY = 5.6; r.spark = '#9bf0ff';
  const bone = '#f1ead2', shade = '#d3c9a5', steel = p.mat('#a9b8d4', undefined, 1, { rough: 0.45 });
  for (const sx of [-1, 1]) {
    p.y(B, bone, [sx * 0.7, 1.15, 0], [0.26, 2.3, 0.26]);
    p.s(B, bone, [sx * 0.7, 2.3, 0], 0.34);
    p.b(B, shade, [sx * 0.7, 0.2, 0.35], [0.7, 0.4, 1.2]);
  }
  p.s(B, shade, [0, 2.7, 0], [1.2, 0.5, 0.7]);
  p.y(B, bone, [0, 3.5, -0.1], [0.18, 1.6, 0.18]);
  for (let i = 0; i < 4; i++) {
    const w = 1.35 - i * 0.12;
    p.s(B, bone, [0, 3.0 + i * 0.5, 0.15], [w, 0.17, 0.75]);
  }
  p.s(B, '#6fd7ff', [0, 3.6, 0.1], [0.28, 0.28, 0.2]);
  B.add(r.head); r.head.position.set(0, 5.35, 0.1);
  const h = r.head;
  p.s(h, bone, [0, 0.1, 0], [1.25, 1.15, 1.15]);
  p.b(h, bone, [0, -0.85, 0.35], [1.0, 0.45, 0.8]);
  for (let i = -2; i <= 2; i++) p.b(h, '#ffffff', [i * 0.2, -0.8, 0.8], [0.14, 0.22, 0.1]);
  for (const sx of [-1, 1]) {
    p.s(h, '#2b2140', [sx * 0.46, 0.2, 0.92], [0.34, 0.38, 0.22]);
    p.s(h, p.mat('#8ff6ff', '#4fd0ff', 1.2), [sx * 0.46, 0.2, 1.08], 0.12);
  }
  p.c(h, '#2b2140', [0, -0.25, 1.1], [0.1, 0.25, 0.1]).rotation.x = Math.PI;
  p.smile(h, -0.52, 1.0, 0.5, '#6b5a3a');
  // elmo com pluma
  p.s(h, steel, [0, 0.75, 0], [1.3, 0.8, 1.2]);
  p.y(h, steel, [0, 0.5, 0], [1.33, 0.18, 1.22]);
  for (let i = 0; i < 5; i++) {
    const pl = p.c(h, i % 2 ? '#ff5d73' : '#ff8a5a', [0, 1.55 + i * 0.05, -0.1 - i * 0.25], [0.2, 0.9, 0.2]);
    tilt(pl, -0.5 - i * 0.2, 0, 0); p.wig(pl, 'x', 0.1, 4, i);
  }
  p.arms(B, 1.75, 4.5, (arm, side) => {
    p.y(arm, bone, [0, -0.8, 0], [0.17, 1.6, 0.17]);
    p.s(arm, shade, [0, 0, 0], 0.3);
    if (side < 0) {
      // escudo redondo
      const sh = p.g(arm, -0.25, -1.9, 0.35);
      p.y(sh, '#3d6fd8', [0, 0, 0], [1.25, 0.18, 1.25]).rotation.x = Math.PI / 2;
      const ring = p.y(sh, '#ffd84d', [0, 0, 0.02], [1.32, 0.12, 1.32]); ring.rotation.x = Math.PI / 2;
      p.s(sh, '#ffd84d', [0, 0, 0.2], [0.35, 0.35, 0.2]);
      p.s(sh, '#ff5d73', [0, 0.0, 0.3], 0.14);
    } else {
      // espada de brinquedo
      const sw = p.g(arm, 0.1, -1.7, 0.2);
      p.s(sw, bone, [0, 0, 0], 0.28);
      sw.rotation.x = -0.4;
      p.b(sw, '#8b5a2b', [0, 0.1, 0], [0.18, 0.55, 0.18]);
      p.b(sw, '#ffd84d', [0, 0.45, 0], [0.8, 0.12, 0.2]);
      p.b(sw, '#cfe6ff', [0, 1.5, 0], [0.26, 1.7, 0.1]);
      p.c(sw, '#cfe6ff', [0, 2.5, 0], [0.18, 0.4, 0.07]);
    }
  });
};

// ---------------------------------------------------------------- MASMORRA: dragao simpatico
export const dragonFinal: CharBuilder = (p) => {
  const r = p.rig, B = r.body;
  r.height = 10.4; r.headY = 8.2; r.spark = '#ffb347';
  const skin = '#ff7a4a', dark = '#e2553a', belly = '#ffe3a8', horn = '#fff1cf', gold = '#ffcf3a', wing = '#9d5cf0';
  for (const sx of [-1, 1]) {
    p.s(B, dark, [sx * 1.4, 0.9, 0.3], [1.0, 1.0, 1.35]);
    for (const t of [-0.4, 0, 0.4]) p.c(B, horn, [sx * 1.4 + t * 0.8, 0.3, 1.45], [0.14, 0.4, 0.14]).rotation.x = Math.PI / 2;
  }
  p.s(B, skin, [0, 3.8, -0.2], [2.7, 3.2, 2.4]);
  p.s(B, belly, [0, 3.6, 1.0], [1.9, 2.5, 1.5]);
  for (let i = 0; i < 4; i++) p.c(B, dark, [0, 5.3 - i * 1.2, -2.2 + (i % 2) * 0.05], [0.4, 0.7, 0.3]).rotation.x = -0.6;
  // cauda (bolinhas decrescentes)
  for (let i = 0; i < 5; i++) {
    const t = p.s(B, i % 2 ? skin : dark, [0, 1.4 - i * 0.05, -2.4 - i * 0.9], 0.8 - i * 0.12);
    p.wig(t, 'y', 0, 1, 0);
  }
  const tip = p.c(B, gold, [0, 1.2, -7.1], [0.5, 0.9, 0.2]); tip.rotation.x = -Math.PI / 2;
  p.wig(tip, 'z', 0.4, 4, 0);
  // asas
  for (const sx of [-1, 1]) {
    const w = p.g(B, sx * 1.6, 5.3, -1.6);
    w.rotation.y = sx * 0.5;
    p.y(w, dark, [sx * 1.6, 1.3, 0], [0.14, 3.2, 0.14]).rotation.z = -sx * 0.7;
    const mem = p.c(w, wing, [sx * 2.3, 0.8, 0], [2.2, 3.2, 0.1]);
    tilt(mem, 0, 0, -sx * (Math.PI / 2 + 0.3));
    p.wig(w, 'z', 0.35, 3.2, sx > 0 ? 0 : 0);
  }
  B.add(r.head); r.head.position.set(0, 7.2, 0.9);
  const h = r.head;
  p.s(h, skin, [0, 0, 0], [1.75, 1.5, 1.55]);
  p.s(h, belly, [0, -0.55, 1.15], [1.0, 0.65, 0.85]);
  for (const sx of [-1, 1]) {
    p.s(h, '#b8382a', [sx * 0.28, -0.35, 1.95], [0.14, 0.1, 0.1]);
    p.s(h, '#ffd0c0', [sx * 1.1, -0.35, 1.0], [0.3, 0.2, 0.1]);
    p.s(h, '#ffe14d', [sx * 0.85, 0.45, 1.05], [0.46, 0.5, 0.3]);
    p.s(h, '#2b2140', [sx * 0.88, 0.42, 1.28], 0.25);
    p.s(h, '#ffffff', [sx * 0.95, 0.55, 1.45], 0.07);
    const hn = p.c(h, horn, [sx * 1.0, 1.55, -0.2], [0.28, 1.2, 0.28]);
    tilt(hn, -0.3, 0, -sx * 0.45);
    const ear = p.c(h, dark, [sx * 1.5, 0.3, -0.4], [0.3, 0.9, 0.12]);
    tilt(ear, 0, 0, -sx * 1.2); p.wig(ear, 'z', 0.15, 4, sx);
  }
  p.smile(h, -0.6, 1.55, 0.6, '#9a2a22');
  p.y(h, gold, [0, 1.55, 0.2], [0.7, 0.28, 0.6]);
  for (let i = -1; i <= 1; i++) p.c(h, gold, [i * 0.5, 2.0 - Math.abs(i) * 0.1, 0.2], [0.17, 0.5, 0.17]);
  p.s(h, '#4db8ff', [0, 1.6, 0.8], 0.14);
  p.arms(B, 2.35, 4.6, (arm) => {
    p.y(arm, skin, [0, -0.9, 0.2], [0.55, 1.8, 0.55]);
    p.s(arm, dark, [0, -1.95, 0.3], 0.6);
    for (const t of [-1, 0, 1]) p.c(arm, horn, [t * 0.3, -2.4, 0.55], [0.1, 0.35, 0.1]).rotation.x = Math.PI * 0.8;
  });
  r.armRest = 0.3;
};
