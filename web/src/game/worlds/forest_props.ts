import * as THREE from 'three';
import type { Entity } from '../../core/track';
import { dayObstacle, dayPickup } from './day_props';
import { buildDeer, buildHooded, buildMossRock, buildOwl } from './forest_creatures';
import { halo, lantern, limb, put, sphereGeo } from './forest_kit';
import type { WorldKit } from './helpers';
import type { Footprint, ObstacleKind, PickupBuild, PickupKind } from './types';

/** Largura de cada "bicho" do obstaculo baixo (rock); larguras maiores repetem o bicho lado a lado. */
const SLOT_W = 0.9;

/** Obstaculos da floresta. Origem: centro lateral da entidade, z da entidade, chao. */
export function forestObstacle(kind: ObstacleKind, e: Entity, kit: WorldKit, fp: Footprint): THREE.Object3D {
  switch (kind) {
    case 'rock': return lowCritters(e, kit, fp);
    case 'log': return mossyLog(kit, fp);
    case 'branch': return owlBranch(kit, fp);
    case 'fence': return stakeFence(e, kit, fp);
    case 'mud': return mudPuddle(e, kit, fp);
    // o turbo continua com o visual de leitura clara (verde luminoso) do mundo base
    default: return dayObstacle(kind, e, kit, fp);
  }
}

/** Obstaculo baixo (<= 0.7 m): cervo deitado, encapuzado agachado ou pedra de musgo. Desvie ou pule. */
function lowCritters(e: Entity, kit: WorldKit, fp: Footprint): THREE.Group {
  const g = new THREE.Group();
  const n = Math.max(1, Math.round(fp.w / SLOT_W));
  const slot = fp.w / n;
  for (let i = 0; i < n; i++) {
    const r = kit.hash(e.id * 1.7 + i * 5.3 + 3);
    const v = (e.id + i) % 2;
    const c = r < 0.42 ? buildDeer(kit, v) : r < 0.74 ? buildHooded(kit, v) : buildMossRock(kit, v);
    c.position.x = -fp.w / 2 + (i + 0.5) * slot;
    c.scale.setScalar(Math.min(1.25, Math.max(0.9, slot / SLOT_W)));
    g.add(c);
  }
  return g;
}

/** Tora caida coberta de musgo, com cogumelos brilhantes. Pule. */
function mossyLog(kit: WorldKit, fp: Footprint): THREE.Group {
  const { mat, geo, mesh } = kit;
  const w = fp.w;
  const g = new THREE.Group();
  const bark = mesh(geo('f_logcyl', () => new THREE.CylinderGeometry(0.29, 0.31, 1, 12)), mat('#8a5a38'), 0, 0.3, 0);
  put(g, bark, 1, w, 1, 0, 0, Math.PI / 2);
  for (const sx of [-1, 1]) {
    const cap = mesh(geo('f_logcap', () => new THREE.CylinderGeometry(0.265, 0.265, 0.05, 12)), mat('#ecc88e'), sx * (w / 2 + 0.005), 0.3, 0, false);
    put(g, cap, 1, 1, 1, 0, 0, Math.PI / 2);
    const ring = mesh(geo('f_logring', () => new THREE.TorusGeometry(0.15, 0.018, 4, 12)), mat('#b88a52'), sx * (w / 2 + 0.035), 0.3, 0, false);
    put(g, ring, 1, 1, 1, 0, Math.PI / 2);
    put(g, mesh(geo('f_logband', () => new THREE.CylinderGeometry(0.325, 0.325, 0.1, 12)), mat('#5f3d24'), sx * w * 0.3, 0.3, 0), 1, 1, 1, 0, 0, Math.PI / 2);
  }
  // manto de musgo e cogumelos
  const moss = mat('#4fa760', { rough: 1 });
  const n = Math.max(2, Math.round(w / 0.9));
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (i + 0.5) * (w / n);
    put(g, mesh(geo('f_logmoss', () => new THREE.SphereGeometry(0.3, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2)), moss, x, 0.45 + (i % 2) * 0.02, 0.02, false), 1.3, 0.45, 0.9);
  }
  const glow = ['#7fffe6', '#ff8de1', '#ffd36a'];
  for (let i = 0; i < 3; i++) {
    const x = (-0.3 + i * 0.3) * w * 0.9, c = glow[i] as string, z = i === 1 ? 0.17 : -0.17;
    put(g, mesh(geo('f_lstem', () => new THREE.CylinderGeometry(0.025, 0.035, 0.13, 6)), mat('#fff0d6'), x, 0.64, z, false));
    put(g, mesh(geo('f_lcap', () => new THREE.SphereGeometry(0.08, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2)), mat(c, { emissive: c, ei: 1.1 }), x, 0.7, z, false));
    const h = halo(c, 0.5, 0.45); h.position.set(x, 0.72, z); g.add(h);
  }
  return g;
}

/** Galho alto com uma coruja: passagem baixa (0.85 a 2.4 m). Agache. */
function owlBranch(kit: WorldKit, fp: Footprint): THREE.Group {
  const { mat, geo, mesh } = kit;
  const w = fp.w;
  const g = new THREE.Group();
  const wood = mat('#7a5436');
  const leaves = mat('#3f7f8e', { rough: 0.9 });
  const leaves2 = mat('#4d6aa8', { rough: 0.9 });
  for (const sx of [-1, 1]) {
    const x = sx * (w / 2 - 0.2);
    limb(kit, g, wood, [x + sx * 0.05, 0, 0], [x - sx * 0.12, 2.1, 0], 0.2, true);
    limb(kit, g, wood, [x - sx * 0.1, 1.9, 0], [x - sx * 0.55, 2.35, 0.05], 0.09, true);
    const crown = mesh(geo('f_ocrown', () => new THREE.IcosahedronGeometry(0.5, 0)), sx > 0 ? leaves : leaves2, x - sx * 0.3, 2.2, 0);
    put(g, crown, 1.1, 0.8, 1);
    const l = lantern(kit, x - sx * 0.7, 1.02, -0.12, 0.8);
    g.add(l);
    limb(kit, g, mat('#3a2a20'), [x - sx * 0.7, 1.15, -0.12], [x - sx * 0.7, 1.36, -0.12], 0.012);
  }
  // viga: base a 0.9 m do chao
  put(g, mesh(geo('f_obeam', () => new THREE.CylinderGeometry(0.23, 0.25, 1, 10)), wood, 0, 1.14, 0), 1, w, 1, 0, 0, Math.PI / 2);
  // folhagem pendurada na viga (acima de 0.9 m)
  const nl = Math.max(2, Math.round(w / 0.9));
  for (let i = 0; i < nl; i++) {
    const x = -w / 2 + (i + 0.5) * (w / nl);
    if (Math.abs(x) < 0.55) continue;
    put(g, mesh(geo('f_obush', () => new THREE.IcosahedronGeometry(0.34, 0)), i % 2 ? leaves : leaves2, x, 1.38, 0), 1.1, 0.7, 1);
  }
  const owl = buildOwl(kit);
  owl.position.set(0, 1.36, 0);
  g.add(owl);
  return g;
}

/** Cerca de troncos arredondados, amarrados com corda e uma lanterna. Desvie pela abertura. */
function stakeFence(e: Entity, kit: WorldKit, fp: Footprint): THREE.Group {
  const { mat, geo, mesh, hash } = kit;
  const w = fp.w;
  const g = new THREE.Group();
  const n = Math.max(1, Math.round(w / 0.5));
  const slot = w / n;
  const cols = ['#8f5e37', '#a56f40', '#7d5030'];
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (i + 0.5) * slot;
    const h = 1.85 + hash(e.id * 3 + i) * 0.5;
    const m = mat(cols[i % 3] as string);
    put(g, mesh(geo('f_stake', () => new THREE.CylinderGeometry(0.2, 0.22, 1, 8)), m, x, h / 2, 0), (slot / 0.5) * 0.95, h, (slot / 0.5) * 0.95);
    put(g, mesh(sphereGeo(kit, 8), m, x, h, 0), 0.2 * (slot / 0.5) * 0.95, 0.22, 0.2 * (slot / 0.5) * 0.95);
  }
  for (const y of [0.6, 1.4]) put(g, mesh(geo('f_rope', () => new THREE.CylinderGeometry(0.045, 0.045, 1, 6)), mat('#e6c36b'), 0, y, -0.2, false), 1, w, 1, 0, 0, Math.PI / 2);
  // lanterna pendurada na ponta
  const lx = w < 1.6 ? 0 : (hash(e.id + 9) > 0.5 ? 1 : -1) * (w / 2 - 0.8);
  if (w >= 1.0) {
    g.add(lantern(kit, lx, 2.0, -0.28, 0.85));
    limb(kit, g, mat('#3a2a20'), [lx, 2.15, -0.28], [lx, 2.3, -0.12], 0.012);
  }
  return g;
}

/** Poca de lama escura e brilhante, borbulhando. Atravesse e perca velocidade. */
function mudPuddle(e: Entity, kit: WorldKit, fp: Footprint): THREE.Group {
  const { mat, geo, mesh, hash } = kit;
  const w = fp.w;
  const g = new THREE.Group();
  const mud = mat('#4a3340', { rough: 0.18 });
  const blobs: [number, number, number, number][] = [[0, 0, 1, 1], [-0.3, 0.25, 0.55, 0.7], [0.32, -0.2, 0.5, 0.65], [0, 0.35, 0.4, 0.5]];
  for (const [x, z, sx, sz] of blobs) {
    const m = mesh(geo('f_mud', () => new THREE.CylinderGeometry(0.5, 0.5, 0.07, 22)), mud, x * w * 0.5, 0.04, z * 1.4, false);
    put(g, m, w * sx, 1, 3.0 * sz);
  }
  const rim = mesh(geo('f_mudrim', () => new THREE.TorusGeometry(0.5, 0.03, 4, 22)), mat('#6f5060'), 0, 0.08, 0, false);
  put(g, rim, w, 3.0, 1, Math.PI / 2);
  const bub = mat('#8a6a82', { rough: 0.1, emissive: '#3b1f3a', ei: 0.5 });
  for (let i = 0; i < 8; i++) {
    const s = 0.07 + hash(e.id * 7 + i) * 0.1;
    put(g, mesh(sphereGeo(kit, 8), bub, (hash(e.id + i) - 0.5) * w * 0.7, 0.09, (hash(e.id * 3 + i) - 0.5) * 2.2, false), s, s * 0.8, s);
  }
  // brilho esverdeado de "lodo magico", discreto
  const sheen = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.9, 2.4), new THREE.MeshBasicMaterial({ map: kit.glowTexture(), color: '#9d7bff', transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending }));
  sheen.rotation.x = -Math.PI / 2; sheen.position.y = 0.1; sheen.renderOrder = 2;
  g.add(sheen);
  return g;
}

/** Itens da floresta: bolota dourada brilhante; coracao e estrela mantem a leitura do mundo base. */
export function forestPickup(kind: PickupKind, e: Entity, kit: WorldKit, _fp?: Footprint): PickupBuild {
  if (kind !== 'coin') return dayPickup(kind, e, kit);
  const { mat, geo, mesh } = kit;
  const core = new THREE.Group();
  const gold = mat('#ffc83a', { rough: 0.25, metal: 0.4, emissive: '#ff9a00', ei: 0.9 });
  const cap = mat('#c77a1c', { rough: 0.5, emissive: '#7a3d00', ei: 0.5 });
  const body = mesh(sphereGeo(kit), gold, 0, -0.04, 0, false);
  body.scale.set(0.3, 0.36, 0.3);
  const hat = mesh(geo('f_acap', () => new THREE.SphereGeometry(0.34, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2)), cap, 0, 0.1, 0, false);
  hat.scale.set(1, 0.85, 1);
  const stem = mesh(geo('f_astem', () => new THREE.CylinderGeometry(0.025, 0.04, 0.14, 6)), cap, 0, 0.4, 0, false);
  const shine = mesh(sphereGeo(kit, 8), new THREE.MeshBasicMaterial({ color: '#fff6c9' }), -0.1, 0.02, -0.22, false);
  shine.scale.set(0.045, 0.1, 0.03);
  core.add(body, hat, stem, shine);
  core.scale.setScalar(1.35);
  return { core, spin: 3.0 };
}
