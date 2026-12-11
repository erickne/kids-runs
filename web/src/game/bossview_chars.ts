import type * as THREE from 'three';
import type { Parts } from './bossview_parts';

/** Fabricas dos chefes (estilo brinquedo, simpaticos). Frente = +z local; pes em y = 0. Cada uma preenche p.rig. */
export type CharBuilder = (p: Parts) => void;

const tilt = (m: THREE.Object3D, x: number, y: number, z: number): THREE.Object3D => { m.rotation.set(x, y, z); return m; };

// ---------------------------------------------------------------- DIA: golem de pedra
function golem(p: Parts, final: boolean): void {
  const r = p.rig, B = r.body;
  const k = final ? 1.4 : 1;
  r.root.scale.setScalar(k);
  r.height = 6.9 * k; r.headY = 5.6; r.spark = final ? '#ffd84d' : '#9bf06a';
  const stone = '#8fa6dc', dark = '#6f84c4', light = '#b9caf2', moss = '#4fcf5a', gold = '#ffcf3a';
  for (const sx of [-1, 1]) {
    p.b(B, dark, [sx * 1.05, 0.95, 0], [1.4, 1.9, 1.6]);
    p.b(B, stone, [sx * 1.05, 0.25, 0.4], [1.6, 0.5, 2.0]);
  }
  p.b(B, stone, [0, 3.2, 0], [3.5, 2.9, 2.3]);
  p.b(B, light, [0, 3.0, 1.17], [2.1, 1.8, 0.16]);
  p.b(B, moss, [-1.0, 4.68, 0.1], [1.3, 0.28, 1.5]);
  p.b(B, moss, [1.1, 4.66, -0.2], [1.0, 0.24, 1.1]);
  if (final) {
    p.y(B, gold, [0, 2.15, 0], [1.85, 0.2, 1.3]);
    const star = p.s(B, gold, [0, 3.35, 1.3], [0.55, 0.55, 0.18]); star.rotation.z = 0.5;
    p.s(B, '#ff5d73', [0, 3.35, 1.42], [0.22, 0.22, 0.1]);
  }
  B.add(r.head); r.head.position.set(0, 5.2, 0.1);
  const h = r.head;
  p.s(h, light, [0, 0.7, 0], [1.3, 1.1, 1.15]);
  p.eyes(h, 0.95, 0.84, 0.52, 0.42);
  for (const sx of [-1, 1]) p.s(h, '#ff9ab0', [sx * 0.9, 0.5, 0.78], [0.3, 0.2, 0.12]);
  p.s(h, '#ff9ab0', [0, 0.62, 1.1], 0.22);
  p.smile(h, 0.42, 0.98, 0.8);
  // coroa de grama (mini) / coroa de ouro com gemas (final)
  if (!final) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const c = p.c(h, i % 2 ? '#3fae4a' : '#66d85f', [Math.cos(a) * 0.75, 1.75, Math.sin(a) * 0.5], [0.24, 1.0, 0.24]);
      tilt(c, Math.sin(a) * 0.55, 0, -Math.cos(a) * 0.55);
    }
    p.s(h, '#ffd84d', [0.1, 2.25, 0.1], 0.2); p.s(h, '#ff8ac0', [-0.5, 2.1, 0.3], 0.16);
  } else {
    p.y(h, gold, [0, 1.62, 0], [1.0, 0.32, 0.85]);
    for (let i = 0; i < 5; i++) {
      const t = (i / 4) * 2 - 1;
      p.c(h, gold, [t * 0.85, 2.1 + (1 - Math.abs(t)) * 0.3, 0], [0.22, 0.75 + (1 - Math.abs(t)) * 0.3, 0.22]);
      p.s(h, i % 2 ? '#4db8ff' : '#ff5d73', [t * 0.85, 1.65, 0.78], 0.14);
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      p.c(h, '#59d65a', [Math.cos(a) * 1.0, 1.35, Math.sin(a) * 0.8 - 0.2], [0.18, 0.7, 0.18]);
    }
  }
  p.arms(B, 2.35, 4.25, (arm, side) => {
    p.b(arm, stone, [0, -1.15, 0], [1.05, 2.4, 1.05]);
    p.s(arm, light, [0, -2.6, 0], 0.85);
    p.s(arm, final ? '#7ee06a' : moss, [side * 0.1, 0.1, 0], final ? [1.15, 0.7, 1.15] : [0.9, 0.5, 0.9]);
  });
}
export const golemMid: CharBuilder = (p) => golem(p, false);
export const golemFinal: CharBuilder = (p) => golem(p, true);

// ---------------------------------------------------------------- FLORESTA: cervo de chifres brilhantes
export const deerMid: CharBuilder = (p) => {
  const r = p.rig, B = r.body;
  r.height = 7.6; r.headY = 5.4; r.spark = '#8ff6ff';
  const fur = '#a9703f', dark = '#7a4a28', cream = '#f6e6c4', glow = '#7ff0ff';
  for (const sx of [-1, 1]) for (const sz of [-0.9, 0.9]) {
    p.y(B, dark, [sx * 0.85, 1.1, sz * 0.8 - 0.2], [0.34, 2.2, 0.34]);
    p.s(B, '#4b2f1c', [sx * 0.85, 0.12, sz * 0.8 - 0.1], [0.42, 0.2, 0.5]);
  }
  p.s(B, fur, [0, 3.0, -0.2], [1.6, 1.7, 1.6]);
  p.s(B, cream, [0, 2.9, 0.75], [1.0, 1.1, 0.7]);
  for (let i = 0; i < 5; i++) p.s(B, cream, [(i - 2) * 0.5, 3.5 - Math.abs(i - 2) * 0.1, -0.4 - i * 0.02], [0.2, 0.2, 0.1]);
  p.y(B, fur, [0, 4.2, 0.35], [0.55, 1.6, 0.55]).rotation.x = 0.35;
  B.add(r.head); r.head.position.set(0, 5.25, 0.8);
  const h = r.head;
  p.s(h, fur, [0, 0, 0], [1.05, 0.95, 1.15]);
  p.s(h, cream, [0, -0.3, 0.85], [0.6, 0.5, 0.65]);
  p.s(h, '#2b2140', [0, -0.15, 1.4], [0.28, 0.2, 0.2]);
  p.eyes(h, 0.25, 0.7, 0.55, 0.3);
  for (const sx of [-1, 1]) {
    const ear = p.s(h, fur, [sx * 1.1, 0.55, -0.1], [0.32, 0.7, 0.18]);
    tilt(ear, 0, 0, -sx * 0.9); p.wig(ear, 'z', 0.25, 5, sx);
    // chifres brilhantes
    const horn = p.g(h, sx * 0.55, 0.75, -0.1);
    horn.rotation.z = -sx * 0.35;
    const gm = p.mat(glow, glow, 1.3);
    p.y(horn, gm, [0, 0.9, 0], [0.12, 1.8, 0.12]);
    for (const t of [0.6, 1.2, 1.7]) {
      const tine = p.y(horn, gm, [-sx * 0.0 + sx * 0.3, t + 0.3, 0], [0.09, 0.8, 0.09]);
      tine.rotation.z = -sx * 0.9;
      p.s(horn, '#e9ffff', [sx * 0.62, t + 0.7, 0], 0.13);
    }
    p.s(horn, '#e9ffff', [0, 1.85, 0], 0.17);
  }
  p.arms(B, 0.95, 3.7, (arm, side) => {
    p.y(arm, fur, [0, -0.9, 0.3], [0.3, 1.8, 0.3]);
    p.s(arm, '#4b2f1c', [0, -1.85, 0.35], [0.36, 0.2, 0.45]);
    p.s(arm, fur, [0, 0, 0.1], 0.4);
    void side;
  });
  r.armRest = 0.15; r.armRange = 0.9;
  const tail = p.s(B, cream, [0, 3.4, -1.7], [0.4, 0.4, 0.4]); p.wig(tail, 'x', 0.4, 6);
};

// ---------------------------------------------------------------- FLORESTA: coruja-rei de olhos amarelos
export const owlFinal: CharBuilder = (p) => {
  const r = p.rig, B = r.body;
  r.height = 9.8; r.headY = 7.6; r.spark = '#ffe14d';
  const feather = '#7b5bb8', dark = '#5a3f93', belly = '#eadfff', gold = '#ffcf3a', orange = '#ff9f2e';
  r.root.scale.setScalar(1.05);
  for (const sx of [-1, 1]) {
    for (const t of [-0.5, 0, 0.5]) {
      const toe = p.c(B, orange, [sx * 1.0 + t * 0.7, 0.2, 0.9], [0.22, 0.9, 0.22]); toe.rotation.x = Math.PI / 2;
    }
    p.s(B, orange, [sx * 1.0, 0.55, 0.3], [0.55, 0.5, 0.55]);
  }
  p.s(B, feather, [0, 3.7, 0], [2.9, 3.4, 2.5]);
  p.s(B, belly, [0, 3.4, 0.9], [2.0, 2.6, 1.7]);
  for (let row = 0; row < 3; row++) for (let i = -1; i <= 1; i++) {
    p.c(B, '#cdb8f5', [i * 0.7 + (row % 2) * 0.35, 4.0 - row * 0.9, 2.35 - row * 0.1], [0.28, 0.4, 0.15]).rotation.x = Math.PI;
  }
  for (const sx of [-1, 1]) p.c(B, dark, [sx * 0.7, 0.9, -1.3], [0.5, 1.8, 0.3]);
  B.add(r.head); r.head.position.set(0, 6.9, 0.2);
  const h = r.head;
  p.s(h, feather, [0, 0, 0], [2.3, 1.9, 2.0]);
  for (const sx of [-1, 1]) {
    p.s(h, '#fff4d6', [sx * 0.95, 0.1, 1.2], [1.05, 1.05, 0.35]);
    const eye = p.mat('#ffe14d', '#ffd000', 0.9);
    p.s(h, eye, [sx * 0.95, 0.1, 1.5], [0.8, 0.8, 0.3]);
    p.s(h, '#2b2140', [sx * 0.95, 0.1, 1.75], 0.38);
    p.s(h, '#ffffff', [sx * 0.95 + 0.14, 0.26, 1.98], 0.1);
    const tuft = p.c(h, dark, [sx * 1.25, 1.9, 0], [0.38, 1.4, 0.3]);
    tilt(tuft, 0, 0, -sx * 0.35); p.wig(tuft, 'z', 0.12, 3, sx);
  }
  p.c(h, orange, [0, -0.45, 2.0], [0.35, 0.8, 0.35]).rotation.x = Math.PI / 2 + 0.25;
  p.y(h, gold, [0, 1.85, 0.1], [1.15, 0.35, 0.95]);
  for (let i = 0; i < 5; i++) {
    const t = (i / 4) * 2 - 1;
    p.c(h, gold, [t * 1.0, 2.35 + (1 - Math.abs(t)) * 0.3, 0.1], [0.24, 0.8 + (1 - Math.abs(t)) * 0.3, 0.24]);
    p.s(h, i % 2 ? '#ff5d73' : '#4db8ff', [t * 1.0, 1.9, 0.98], 0.15);
  }
  p.arms(B, 2.65, 5.0, (arm, side) => {
    p.s(arm, dark, [side * 0.2, -1.6, 0], [0.65, 2.2, 1.3]);
    for (let i = 0; i < 3; i++) p.c(arm, feather, [side * (0.35 + i * 0.1), -3.5 + i * 0.1, (i - 1) * 0.45], [0.28, 0.9, 0.2]).rotation.z = Math.PI;
  });
  r.armRest = 0.3;
};

// ---------------------------------------------------------------- ALIEN: alienigena gigante
function alienHead(p: Parts, h: THREE.Group, big: number): void {
  const skin = '#7be36b';
  p.s(h, skin, [0, 0, 0], [1.9 * big, 1.5 * big, 1.7 * big]);
  for (const sx of [-1, 1]) {
    const eye = p.s(h, p.mat('#1d1233', '#5a3fd0', 0.35, { rough: 0.2 }), [sx * 0.75 * big, 0.1 * big, 1.1 * big], [0.6 * big, 0.38 * big, 0.3 * big]);
    eye.rotation.z = -sx * 0.4;
    p.s(h, '#ffffff', [sx * 0.65 * big, 0.22 * big, 1.35 * big], 0.11 * big);
  }
  p.smile(h, -0.55 * big, 1.5 * big, 0.5 * big);
  for (const sx of [-1, 1]) {
    const ant = p.g(h, sx * 0.6 * big, 1.2 * big, 0);
    ant.rotation.z = -sx * 0.25;
    p.y(ant, '#5fc64f', [0, 0.6 * big, 0], [0.07 * big, 1.2 * big, 0.07 * big]);
    p.s(ant, p.mat('#ff9ad8', '#ff5cc6', 1.2), [0, 1.3 * big, 0], 0.26 * big);
    p.wig(ant, 'z', 0.2, 4, sx);
  }
}
export const alienMid: CharBuilder = (p) => {
  const r = p.rig, B = r.body;
  r.root.scale.setScalar(0.85);
  r.height = 7.2 * 0.85; r.headY = 5.8; r.spark = '#ff9ad8';
  const suit = '#8a5cf0', skin = '#7be36b';
  for (const sx of [-1, 1]) {
    p.y(B, skin, [sx * 0.75, 1.0, 0], [0.38, 2.0, 0.38]);
    p.s(B, '#5a3fd0', [sx * 0.75, 0.2, 0.3], [0.65, 0.3, 0.85]);
  }
  p.s(B, suit, [0, 3.0, 0], [1.6, 1.7, 1.3]);
  p.s(B, '#ffd84d', [0, 3.0, 1.05], [0.45, 0.45, 0.15]);
  p.y(B, skin, [0, 4.4, 0], [0.4, 0.8, 0.4]);
  B.add(r.head); r.head.position.set(0, 5.5, 0.2);
  alienHead(p, r.head, 1);
  p.arms(B, 1.75, 3.9, (arm) => {
    p.y(arm, skin, [0, -1.2, 0], [0.26, 2.4, 0.26]);
    for (let i = -1; i <= 1; i++) p.s(arm, skin, [i * 0.28, -2.55, 0], 0.2);
  });
};

// ---------------------------------------------------------------- ALIEN: nave-mae com alienigena no topo
export const ufoFinal: CharBuilder = (p) => {
  const r = p.rig, B = r.body;
  r.root.scale.setScalar(1.15);
  r.height = 9.5 * 1.15; r.hover = 0.5; r.headY = 8.0; r.spark = '#b9ff6a'; r.armRest = 0.5;
  const metal = p.mat('#e4ebff', undefined, 1, { rough: 0.4 });
  const disc = p.g(B, 0, 4.0, 0);
  p.s(disc, metal, [0, 0, 0], [5.6, 1.05, 5.6]);
  p.s(disc, '#a9b8e0', [0, -0.55, 0], [3.2, 0.8, 3.2]);
  p.s(disc, '#ff5cc6', [0, 0.85, 0], [3.2, 0.2, 3.2]);
  const ring = p.g(disc, 0, 0.05, 0);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    p.s(ring, p.mat(i % 3 === 0 ? '#ffe14d' : i % 3 === 1 ? '#6df0ff' : '#ff7ad9', i % 3 === 0 ? '#ffd000' : i % 3 === 1 ? '#00d0ff' : '#ff3cc0', 1.4), [Math.cos(a) * 5.3, 0, Math.sin(a) * 5.3], 0.34);
  }
  p.wig(ring, 'y', 0, 0.9, 0, true);
  // cupula de vidro + alienigena
  p.s(disc, p.mat('#aef4ff', '#4fd0ff', 0.4, { opacity: 0.45, rough: 0.1 }), [0, 1.3, 0], [2.4, 2.0, 2.4]);
  B.add(r.head); r.head.position.set(0, 5.9, 0);
  alienHead(p, r.head, 0.62);
  p.arms(B, 1.1, 5.3, (arm) => {
    p.y(arm, '#7be36b', [0, -0.5, 0], [0.13, 1.0, 0.13]);
    p.s(arm, '#7be36b', [0, -1.05, 0], 0.17);
  });
  // feixe trator translucido
  const beam = p.c(B, p.mat('#9bf5ff', '#6de6ff', 0.8, { opacity: 0.22 }), [0, 2.0, 0], [3.2, 4.0, 3.2]);
  beam.rotation.x = Math.PI;
  for (const sx of [-1, 1]) {
    const pod = p.s(disc, '#ff5cc6', [sx * 5.9, 0.0, 0], [0.55, 0.45, 0.55]);
    p.wig(pod, 'y', 0, 4, 0, true);
  }
};
