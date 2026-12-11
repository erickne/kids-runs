import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type V3 = readonly [number, number, number];

/** Parte de um modelo: geometria + cor por vertice (null = mantem a cor ja presente) + transformacao. */
export interface Part { g: THREE.BufferGeometry; color: string | null; pos?: V3; rot?: V3; scale?: V3 }

const m4 = new THREE.Matrix4();
const q = new THREE.Quaternion();
const eu = new THREE.Euler();
const vp = new THREE.Vector3();
const vs = new THREE.Vector3();
const cc = new THREE.Color();

/** Funde partes numa unica geometria nao indexada com atributo `color` (usar com material vertexColors). */
export function mergeParts(parts: readonly Part[]): THREE.BufferGeometry {
  const list: THREE.BufferGeometry[] = [];
  for (const p of parts) {
    const g = p.g.index ? p.g.toNonIndexed() : p.g.clone();
    g.deleteAttribute('uv');
    const pos = p.pos ?? [0, 0, 0], rot = p.rot ?? [0, 0, 0], sc = p.scale ?? [1, 1, 1];
    q.setFromEuler(eu.set(rot[0], rot[1], rot[2]));
    m4.compose(vp.set(pos[0], pos[1], pos[2]), q, vs.set(sc[0], sc[1], sc[2]));
    g.applyMatrix4(m4);
    if (p.color !== null) {
      cc.set(p.color);
      const n = g.getAttribute('position').count;
      const arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { arr[i * 3] = cc.r; arr[i * 3 + 1] = cc.g; arr[i * 3 + 2] = cc.b; }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    }
    list.push(g);
  }
  const out = mergeGeometries(list, false);
  if (!out) throw new Error('mergeParts: atributos incompativeis');
  return out;
}

export const sphere = (r: number, w = 10, h = 7): THREE.SphereGeometry => new THREE.SphereGeometry(r, w, h);
const cl = (a: string, b: number): string => { cc.set(a); cc.multiplyScalar(b); return `#${cc.getHexString()}`; };
export const shade = cl;

/** Cristal hexagonal com ponta, base em y = 0, altura `h`, raio `r` (para instancias: material proprio). */
export function crystalGeo(h: number, r: number): THREE.BufferGeometry {
  const body = new THREE.CylinderGeometry(r, r * 1.05, h * 0.62, 6, 1);
  body.translate(0, h * 0.31, 0);
  const tip = new THREE.ConeGeometry(r, h * 0.38, 6, 1);
  tip.translate(0, h * 0.62 + h * 0.19, 0);
  const out = mergeGeometries([body, tip], false);
  if (!out) throw new Error('crystalGeo');
  return out;
}

/** Alienigena fofo (altura ~1.07 m, olhando para +z, antenas brilhantes em `glow`). */
export function alienParts(skin: string, belly: string, bulb: string): { body: Part[]; glow: Part[] } {
  const dark = cl(skin, 0.7);
  const body: Part[] = [
    { g: sphere(0.09), color: dark, pos: [-0.1, 0.04, 0.05], scale: [1.2, 0.6, 1.5] },
    { g: sphere(0.09), color: dark, pos: [0.1, 0.04, 0.05], scale: [1.2, 0.6, 1.5] },
    { g: sphere(0.22), color: skin, pos: [0, 0.26, 0], scale: [1, 1.15, 0.95] },
    { g: sphere(0.13), color: belly, pos: [0, 0.25, 0.14], scale: [1, 1.1, 0.5] },
    { g: sphere(0.07), color: skin, pos: [-0.24, 0.3, 0.02], scale: [0.8, 1.3, 0.8] },
    { g: sphere(0.07), color: skin, pos: [0.24, 0.3, 0.02], scale: [0.8, 1.3, 0.8] },
    { g: sphere(0.3, 12, 8), color: skin, pos: [0, 0.62, 0], scale: [1.18, 0.98, 1] },
    { g: sphere(0.105), color: '#ffffff', pos: [-0.13, 0.66, 0.22], scale: [1, 1.15, 0.55] },
    { g: sphere(0.105), color: '#ffffff', pos: [0.13, 0.66, 0.22], scale: [1, 1.15, 0.55] },
    { g: sphere(0.06), color: '#1b1033', pos: [-0.13, 0.665, 0.285], scale: [1, 1.15, 0.5] },
    { g: sphere(0.06), color: '#1b1033', pos: [0.13, 0.665, 0.285], scale: [1, 1.15, 0.5] },
    { g: sphere(0.022, 6, 4), color: '#ffffff', pos: [-0.105, 0.7, 0.31] },
    { g: sphere(0.022, 6, 4), color: '#ffffff', pos: [0.155, 0.7, 0.31] },
    { g: new THREE.TorusGeometry(0.06, 0.014, 4, 8, Math.PI), color: '#2a1550', pos: [0, 0.56, 0.29], rot: [0, 0, Math.PI] },
    { g: new THREE.CylinderGeometry(0.012, 0.016, 0.26, 4), color: dark, pos: [-0.12, 0.9, 0], rot: [0, 0, 0.35] },
    { g: new THREE.CylinderGeometry(0.012, 0.016, 0.26, 4), color: dark, pos: [0.12, 0.9, 0], rot: [0, 0, -0.35] },
  ];
  const glow: Part[] = [
    { g: sphere(0.055, 8, 6), color: bulb, pos: [-0.165, 1.02, 0] },
    { g: sphere(0.055, 8, 6), color: bulb, pos: [0.165, 1.02, 0] },
  ];
  return { body, glow };
}

/** Disco voador classico de diametro `d` (m): casco de dois tons, anel dourado, piloto alienigena. Base do casco em `y0`. */
export function saucerParts(d: number, y0: number): { hull: Part[]; lightsA: Part[]; lightsB: Part[]; dome: THREE.BufferGeometry } {
  const R = d / 2, zs = 0.78, cy = y0 + 0.38;
  const upper = new THREE.SphereGeometry(1, 14, 5, 0, Math.PI * 2, 0, Math.PI / 2);
  const lower = new THREE.SphereGeometry(1, 14, 5, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  const pilot = alienParts('#7cff5a', '#c9ffb0', '#ffe14d').body;
  const hull: Part[] = [
    { g: upper, color: '#e3d9ff', pos: [0, cy, 0], scale: [R, 0.38, R * zs] },
    { g: lower, color: '#8e7bd6', pos: [0, cy, 0], scale: [R, 0.38, R * zs] },
    { g: new THREE.TorusGeometry(1, 0.07, 5, 24), color: '#ffcf3d', pos: [0, cy, 0], rot: [Math.PI / 2, 0, 0], scale: [R * 0.99, R * zs * 0.99, 1] },
    { g: new THREE.CylinderGeometry(0.22, 0.26, 0.06, 10), color: '#fff6a8', pos: [0, y0 + 0.02, 0] },
  ];
  // piloto dentro da cupula (cabeca e olhos aparecem pelo vidro)
  for (const p of pilot.slice(6, 13)) {
    hull.push({ ...p, pos: [(p.pos?.[0] ?? 0) * 0.5, cy + 0.2 + ((p.pos?.[1] ?? 0) - 0.62) * 0.5, -(p.pos?.[2] ?? 0) * 0.5], scale: [(p.scale?.[0] ?? 1) * 0.5, (p.scale?.[1] ?? 1) * 0.5, (p.scale?.[2] ?? 1) * 0.5] });
  }
  const lightsA: Part[] = [], lightsB: Part[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const part: Part = { g: sphere(0.075, 6, 4), color: i % 2 ? '#25f4ff' : '#ff2fd1', pos: [Math.cos(a) * R * 0.9, cy - 0.04, Math.sin(a) * R * zs * 0.9] };
    (i % 2 ? lightsB : lightsA).push(part);
  }
  const dome = new THREE.SphereGeometry(R * 0.42, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  dome.scale(1, 1.1, zs);
  dome.translate(0, cy + 0.18, 0);
  return { hull, lightsA, lightsB, dome };
}
