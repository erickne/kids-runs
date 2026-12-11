import * as THREE from 'three';
import type { WorldKit } from './helpers';
import { halo, lantern, limb, put, sphereGeo } from './forest_kit';

/** Personagens fofos do folclore da floresta (original, estilo brinquedo). Origem: centro, chao; olham para -z (para a crianca). */

/** Cervo deitado de chifres e pintinhas. Largura ~0.85 m, profundidade ~1.3 m. */
export function buildDeer(kit: WorldKit, variant: number): THREE.Group {
  const { mat, mesh } = kit;
  const g = new THREE.Group();
  const fur = mat(variant ? '#b87a46' : '#a96b3b');
  const furLight = mat('#cf9560');
  const furDark = mat('#80502c');
  const cream = mat('#f6e2bd');
  const dark = mat('#2a1c18', { rough: 0.5 });
  const antler = mat('#ecdca8');
  const sph = sphereGeo(kit);

  put(g, mesh(sph, fur, 0, 0.36, 0.05), 0.34, 0.3, 0.58);
  // pintinhas nas costas
  const spots: [number, number][] = [[-0.1, 0.12], [0.12, -0.04], [0, 0.34], [-0.13, -0.22], [0.1, 0.27]];
  for (const [x, z] of spots) {
    const y = 0.36 + 0.3 * Math.sqrt(Math.max(0, 1 - (x / 0.34) ** 2 - ((z - 0.05) / 0.58) ** 2));
    put(g, mesh(sph, cream, x, y - 0.005, z + 0.05, false), 0.05, 0.025, 0.05);
  }
  // pescoco e cabeca (olhando para a crianca)
  put(g, mesh(kit.geo('f_dneck', () => new THREE.CylinderGeometry(0.1, 0.15, 0.5, 8)), furLight, 0, 0.62, -0.42), 1, 1, 1, -0.6);
  put(g, mesh(sph, fur, 0, 0.84, -0.62), 0.17, 0.16, 0.2);
  put(g, mesh(sph, cream, 0, 0.78, -0.77, false), 0.1, 0.085, 0.12);
  put(g, mesh(sph, dark, 0, 0.8, -0.88, false), 0.04);
  for (const sx of [-1, 1]) {
    put(g, mesh(sph, mat('#ffffff', { rough: 0.3 }), sx * 0.09, 0.9, -0.7, false), 0.05);
    put(g, mesh(sph, dark, sx * 0.095, 0.9, -0.745, false), 0.03);
    put(g, mesh(kit.geo('f_dear', () => new THREE.ConeGeometry(0.06, 0.2, 6)), furLight, sx * 0.16, 0.97, -0.58, false), 1, 1, 1, 0, 0, -sx * 0.95);
    put(g, mesh(sph, mat('#ff9fb5', { rough: 0.8 }), sx * 0.16, 0.96, -0.6, false), 0.03, 0.05, 0.02);
    // chifres: haste + duas pontas
    limb(kit, g, antler, [sx * 0.07, 0.97, -0.6], [sx * 0.2, 1.3, -0.62], 0.02);
    limb(kit, g, antler, [sx * 0.13, 1.1, -0.61], [sx * 0.07, 1.3, -0.63], 0.016);
    limb(kit, g, antler, [sx * 0.17, 1.2, -0.62], [sx * 0.31, 1.3, -0.64], 0.016);
    // patas dobradas
    limb(kit, g, furDark, [sx * 0.14, 0.09, -0.12], [sx * 0.15, 0.09, -0.52], 0.06, true);
    put(g, mesh(sph, dark, sx * 0.15, 0.09, -0.56, false), 0.06, 0.05, 0.05);
    put(g, mesh(sph, furLight, sx * 0.25, 0.2, 0.32), 0.17, 0.18, 0.22);
  }
  put(g, mesh(sph, cream, 0, 0.5, 0.64, false), 0.07);
  return g;
}

/** Encapuzado de capa violeta e lanterna, agachado e desengoncado. Olhos grandes e simpaticos. */
export function buildHooded(kit: WorldKit, variant: number): THREE.Group {
  const { mat, mesh, geo } = kit;
  const g = new THREE.Group();
  const cloak = mat(variant ? '#7b5fcc' : '#6a4fbb');
  const cloakDark = mat('#3d2d78');
  const void_ = mat('#171230', { rough: 0.9 });
  const sph = sphereGeo(kit);
  const body = new THREE.Group();
  body.rotation.z = variant ? 0.07 : -0.07;
  g.add(body);
  put(body, mesh(geo('f_hcloak', () => new THREE.ConeGeometry(0.36, 0.78, 9)), cloak, 0, 0.39, 0.02), 1, 1, 1);
  put(body, mesh(geo('f_hhem', () => new THREE.TorusGeometry(0.34, 0.035, 5, 14)), mat('#e7b94f', { rough: 0.5 }), 0, 0.05, 0.02, false), 1, 1, 1, Math.PI / 2);
  // capuz
  const head = new THREE.Group();
  head.position.set(variant ? 0.04 : -0.04, 0.82, -0.02);
  head.rotation.z = variant ? -0.12 : 0.12;
  body.add(head);
  put(head, mesh(sph, cloakDark, 0, 0, 0), 0.25, 0.25, 0.26);
  put(head, mesh(geo('f_hpoint', () => new THREE.ConeGeometry(0.15, 0.3, 7)), cloakDark, 0, 0.22, 0.1), 1, 1, 1, 0.5);
  put(head, mesh(sph, void_, 0, -0.01, -0.12, false), 0.17, 0.16, 0.13);
  for (const sx of [-1, 1]) {
    put(head, mesh(sph, mat('#fff3b0', { emissive: '#ffe066', ei: 1.4 }), sx * 0.07, 0.02, -0.21, false), 0.052);
    put(head, mesh(sph, mat('#2a1c18'), sx * 0.07, 0.015, -0.255, false), 0.026);
    put(head, mesh(sph, mat('#ff9fb5', { rough: 0.8 }), sx * 0.12, -0.07, -0.2, false), 0.035, 0.022, 0.015);
  }
  // bracinho com lanterna
  const lx = variant ? -0.28 : 0.28;
  limb(kit, body, cloak, [lx * 0.55, 0.6, -0.08], [lx, 0.4, -0.24], 0.06);
  const lan = lantern(kit, lx, 0.27, -0.28, 0.9);
  (lan.userData.halo as THREE.Sprite).scale.setScalar(0.9);
  body.add(lan);
  // pezinhos
  for (const sx of [-1, 1]) put(g, mesh(sph, mat('#2a2038'), sx * 0.13, 0.04, -0.2, false), 0.08, 0.05, 0.1);
  return g;
}

/** Pedra de musgo com cogumelos brilhantes (obstaculo baixo). */
export function buildMossRock(kit: WorldKit, variant: number): THREE.Group {
  const { mat, mesh, geo } = kit;
  const g = new THREE.Group();
  const stone = mat(variant ? '#8c97b8' : '#7a86a8', { rough: 0.9 });
  const moss = mat('#4fa760', { rough: 1 });
  const rock = mesh(geo('f_mrock', () => new THREE.IcosahedronGeometry(0.4, 0)), stone, 0, 0.26, 0);
  put(g, rock, 1.0, 0.8, 1.35, 0, variant * 1.7);
  put(g, mesh(geo('f_mmoss', () => new THREE.SphereGeometry(0.34, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2)), moss, -0.04, 0.4, 0.03), 1.05, 0.55, 1.4);
  put(g, mesh(geo('f_mrock2', () => new THREE.DodecahedronGeometry(0.22, 0)), stone, 0.3, 0.14, -0.3), 1, 0.8, 1);
  const glowCols = ['#7fffe6', '#ff8de1'];
  for (let i = 0; i < 2; i++) {
    const x = -0.22 + i * 0.5, z = -0.5 + i * 0.25, c = glowCols[(i + variant) % 2] as string;
    put(g, mesh(geo('f_mstem', () => new THREE.CylinderGeometry(0.03, 0.04, 0.16, 6)), mat('#fff0d6'), x, 0.08, z, false));
    put(g, mesh(geo('f_mcap', () => new THREE.SphereGeometry(0.1, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2)), mat(c, { emissive: c, ei: 1.1 }), x, 0.16, z, false));
    const h = halo(c, 0.55, 0.5); h.position.set(x, 0.2, z); g.add(h);
  }
  return g;
}

/** Coruja grande e simpatica pousada na viga de um galho alto. Origem: ponto da viga (y = 0 -> escala em y fica por conta de quem chama). */
export function buildOwl(kit: WorldKit): THREE.Group {
  const { mat, mesh, geo } = kit;
  const g = new THREE.Group();
  const feather = mat('#94694a');
  const wing = mat('#6f4a34');
  const belly = mat('#f0dcb4');
  const face = mat('#e2c595');
  const dark = mat('#1d1410');
  const orange = mat('#ff9a2e', { rough: 0.5 });
  const sph = sphereGeo(kit);
  put(g, mesh(sph, feather, 0, 0.4, 0), 0.4, 0.44, 0.34);
  put(g, mesh(sph, belly, 0, 0.36, -0.2, false), 0.28, 0.34, 0.16);
  // penas do peito
  for (let i = 0; i < 3; i++) put(g, mesh(geo('f_ofeat', () => new THREE.ConeGeometry(0.04, 0.09, 4)), feather, (i - 1) * 0.1, 0.3 - (i % 2) * 0.06, -0.33, false), 1, 1, 1, Math.PI);
  // cabeca larga
  put(g, mesh(sph, feather, 0, 0.78, -0.02), 0.34, 0.27, 0.28);
  for (const sx of [-1, 1]) {
    put(g, mesh(geo('f_otuft', () => new THREE.ConeGeometry(0.075, 0.22, 5)), wing, sx * 0.2, 1.04, 0), 1, 1, 1, 0, 0, -sx * 0.3);
    put(g, mesh(sph, face, sx * 0.15, 0.78, -0.2, false), 0.17, 0.17, 0.07);
    put(g, mesh(sph, mat('#ffe14a', { emissive: '#ffc400', ei: 1.8 }), sx * 0.15, 0.79, -0.25, false), 0.12);
    put(g, mesh(sph, dark, sx * 0.15, 0.79, -0.355, false), 0.06);
    put(g, mesh(sph, mat('#ffffff'), sx * 0.125, 0.83, -0.37, false), 0.02);
    const h = halo('#ffd84d', 0.7, 0.55); h.position.set(sx * 0.15, 0.79, -0.3); g.add(h);
    put(g, mesh(sph, wing, sx * 0.4, 0.38, 0.02), 0.09, 0.34, 0.24, 0, 0, sx * 0.12);
    put(g, mesh(geo('f_ofoot', () => new THREE.BoxGeometry(0.1, 0.05, 0.14)), orange, sx * 0.12, 0.02, -0.12, false));
  }
  put(g, mesh(geo('f_obeak', () => new THREE.ConeGeometry(0.06, 0.14, 4)), orange, 0, 0.71, -0.3, false), 1, 1, 1, -Math.PI / 2);
  put(g, mesh(sph, wing, 0, 0.18, 0.28), 0.18, 0.1, 0.34, 0.5);
  return g;
}
