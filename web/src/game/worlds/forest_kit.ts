import * as THREE from 'three';
import { glowTexture } from '../effects';
import type { WorldKit } from './helpers';

/** Utilitarios de montagem do mundo `forest` (floresta noturna). Tudo e criado em tempo de montagem, nunca por quadro. */

type V3 = readonly [number, number, number];

/** Halo aditivo (luz falsa): sprite com a textura de brilho compartilhada. */
export function halo(color: string, size: number, opacity: number): THREE.Sprite {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
  s.scale.set(size, size, 1);
  s.renderOrder = 3;
  return s;
}

/** Adiciona uma malha a um grupo ja com escala e rotacao. */
export function put(g: THREE.Object3D, o: THREE.Mesh, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0): THREE.Mesh {
  o.scale.set(sx, sy, sz);
  o.rotation.set(rx, ry, rz);
  g.add(o);
  return o;
}

/** Esfera unitaria compartilhada (escale para formar elipsoides). */
export const sphereGeo = (kit: WorldKit, seg = 12): THREE.SphereGeometry => kit.geo(`f_sph${seg}`, () => new THREE.SphereGeometry(1, seg, Math.max(5, Math.round(seg * 0.66))));

const UP = new THREE.Vector3(0, 1, 0);
const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();

/** Cilindro entre dois pontos (membro, galho, haste). */
export function limb(kit: WorldKit, g: THREE.Object3D, m: THREE.Material, a: V3, b: V3, r: number, cast = false): THREE.Mesh {
  tmpA.set(a[0], a[1], a[2]);
  tmpB.set(b[0], b[1], b[2]).sub(tmpA);
  const len = tmpB.length();
  const o = kit.mesh(kit.geo('f_ucyl', () => new THREE.CylinderGeometry(1, 1, 1, 7)), m, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, cast);
  o.scale.set(r, len, r);
  o.quaternion.setFromUnitVectors(UP, tmpB.normalize());
  g.add(o);
  return o;
}

/** Lanterna de brilho quentinho. `userData.halo` e o sprite de luz falsa (para tremular). */
export function lantern(kit: WorldKit, x: number, y: number, z: number, size = 1): THREE.Group {
  const { mat, geo, mesh } = kit;
  const g = new THREE.Group();
  const iron = mat('#4a3426', { rough: 0.6 });
  const glass = mat('#ffd777', { rough: 0.3, emissive: '#ffb02e', ei: 1.8 });
  const body = mesh(geo('f_lglass', () => new THREE.BoxGeometry(0.26, 0.34, 0.26)), glass, 0, 0, 0, false);
  const cap = mesh(geo('f_lcap', () => new THREE.ConeGeometry(0.22, 0.16, 4)), iron, 0, 0.25, 0, false);
  cap.rotation.y = Math.PI / 4;
  const base = mesh(geo('f_lbase', () => new THREE.BoxGeometry(0.3, 0.06, 0.3)), iron, 0, -0.19, 0, false);
  const ring = mesh(geo('f_lring', () => new THREE.TorusGeometry(0.05, 0.015, 4, 8)), iron, 0, 0.36, 0, false);
  const h = halo('#ffb64d', 1.9, 0.55);
  g.add(body, cap, base, ring, h);
  g.scale.setScalar(size);
  g.position.set(x, y, z);
  g.userData.halo = h;
  return g;
}

/** Cor tingida por vertice (geometrias fundidas usam vertexColors; a cor da instancia multiplica). */
export function tinted(geom: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
  const ng = geom.index ? geom.toNonIndexed() : geom;
  const n = ng.getAttribute('position').count;
  const c = new THREE.Color(hex);
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  ng.setAttribute('color', new THREE.BufferAttribute(a, 3));
  if (ng !== geom) geom.dispose();
  return ng;
}
