import * as THREE from 'three';
import { ROAD_WIDTH_M } from '../palette';
import { alienParts, mergeParts, saucerParts } from './alien_geom';
import { fxMat, fxMesh, glowSprite, sm, vcMat, VC_GLOW_A, VC_GLOW_B, VC_SHINY } from './alien_mats';
import type { WorldKit } from './helpers';
import type { DecorPiece } from './types';

const RX = ROAD_WIDTH_M / 2 + 1.7, RY = 3.4, CY = 3.2;

function ellipseTube(rx: number, ry: number, r: number): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 24; i++) { const a = (i / 24) * Math.PI; pts.push(new THREE.Vector3(-Math.cos(a) * rx, CY + Math.sin(a) * ry, 0)); }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 56, r, 8, false);
}

/** Portal espacial: pilares, arco neon, contas de luz percorrendo o arco e faixa de texto. `field` = campo de energia girando. */
function portal(kit: WorldKit, text: string, c1: string, c2: string, field: boolean): { group: THREE.Group; update: (t: number) => void } {
  const g = new THREE.Group();
  const { mesh, geo } = kit;
  for (const sx of [-1, 1]) {
    g.add(
      mesh(geo('a_pyl', () => new THREE.CylinderGeometry(0.55, 0.75, CY, 10)), sm(kit, 'metal'), sx * RX, CY / 2, 0),
      mesh(geo('a_pylband', () => new THREE.TorusGeometry(0.62, 0.09, 5, 14).rotateX(Math.PI / 2)), sm(kit, 'ledB'), sx * RX, 0.9, 0, false),
      mesh(geo('a_pylband', () => new THREE.TorusGeometry(0.62, 0.09, 5, 14).rotateX(Math.PI / 2)), sm(kit, 'ledA'), sx * RX, 1.9, 0, false),
      mesh(geo('a_pylorb', () => new THREE.SphereGeometry(0.7, 12, 8)), sm(kit, 'bulb'), sx * RX, CY + 0.15, 0, false),
    );
  }
  g.add(
    mesh(ellipseTube(RX, RY, 0.3), sm(kit, 'ledA'), 0, 0, 0, false),
    mesh(ellipseTube(RX - 0.55, RY - 0.5, 0.11), sm(kit, 'ledB'), 0, 0, 0, false),
  );
  const sign = kit.sign(text, 7.8, 1.5, c1, c2);
  sign.position.set(0, 4.25, 0);
  g.add(sign);
  // contas de luz percorrendo o arco
  const beads: THREE.Mesh[] = [];
  for (let i = 0; i < 12; i++) {
    const b = mesh(geo('a_bead', () => new THREE.SphereGeometry(0.2, 8, 6)), sm(kit, i % 2 ? 'ledA' : 'ledB'), 0, 0, 0.1, false);
    beads.push(b); g.add(b);
  }
  let swirl: THREE.CanvasTexture | null = null;
  if (field) {
    swirl = kit.canvasTex(256, 256, (c) => {
      c.clearRect(0, 0, 256, 256);
      for (let a = 0; a < 5; a++) {
        c.strokeStyle = a % 2 ? 'rgba(80,245,255,0.8)' : 'rgba(255,90,225,0.8)'; c.lineWidth = 14;
        c.beginPath();
        for (let t = 0; t < 1; t += 0.02) { const ang = a * 1.256 + t * 5, r = t * 120; c.lineTo(128 + Math.cos(ang) * r, 128 + Math.sin(ang) * r); }
        c.stroke();
      }
    }, false);
    swirl.center.set(0.5, 0.5);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 36), new THREE.MeshBasicMaterial({ map: swirl, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    disc.scale.set(RX - 0.4, RY - 0.3, 1); disc.position.set(0, CY, 0.15);
    g.add(disc);
  }
  return {
    group: g,
    update(t) {
      for (let i = 0; i < beads.length; i++) {
        const u = (t * 0.12 + i / beads.length) % 1, a = u * Math.PI;
        (beads[i] as THREE.Mesh).position.set(-Math.cos(a) * RX, CY + Math.sin(a) * RY, 0.1);
      }
      if (swirl) swirl.rotation = t * 0.5;
    },
  };
}

/** Largada: portal espacial com campo de energia e faixa quadriculada. */
export function alienStart(kit: WorldKit): DecorPiece {
  const g = new THREE.Group();
  const p = portal(kit, 'LARGADA', '#7a2cff', '#ff2fd1', true);
  g.add(p.group, kit.checker(0, 2));
  return { object: g, update: (t) => p.update(t) };
}

/** Chao do pouso: placa metalica com LED e setas apontando para a nave. */
function landingStrip(kit: WorldKit): THREE.Mesh {
  const tex = kit.canvasTex(128, 256, (c) => {
    c.fillStyle = '#241a4d'; c.fillRect(0, 0, 128, 256);
    c.fillStyle = '#25f4ff'; c.fillRect(0, 0, 6, 256); c.fillRect(122, 0, 6, 256);
    c.fillStyle = '#ff2fd1';
    for (let y = 0; y < 256; y += 64) {
      c.beginPath(); c.moveTo(64, y + 8); c.lineTo(100, y + 40); c.lineTo(86, y + 40); c.lineTo(64, y + 22); c.lineTo(42, y + 40); c.lineTo(28, y + 40); c.closePath(); c.fill();
    }
  });
  tex.repeat.set(1, 3);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 24), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 }));
  m.rotation.x = -Math.PI / 2;
  return m;
}

/** Nave-mae: grande disco com luzes giratorias, cupula com alienigenas comemorando, tunel de embarque e rampa. */
function mothership(kit: WorldKit, len: number): { group: THREE.Group; update: (t: number) => void; z: number } {
  const g = new THREE.Group();
  const { mesh, geo } = kit;
  const shipZ = len + 44, cy = 6.5, SC = 0.75;
  const ship = new THREE.Group();
  ship.position.set(0, cy, shipZ);
  ship.scale.setScalar(SC);
  g.add(ship);
  const prof = [[0, -2.6], [5, -2.5], [11, -2.0], [17, -1.0], [21, -0.15], [21.4, 0.25], [19, 0.9], [13, 1.9], [7, 2.5], [0, 2.7]].map(([x, y]) => new THREE.Vector2(x, y));
  const hull = mesh(geo('a_hull', () => new THREE.LatheGeometry(prof, 30)), kit.mat('#d8ccff', { rough: 0.4, metal: 0.1, emissive: '#7a5ae0', ei: 0.55 }), 0, 0, 0, false);
  ship.add(hull);
  // faixa de janelinhas e anel de luzes giratorio
  const winRing = new THREE.Group();
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const w = mesh(geo('a_win', () => new THREE.BoxGeometry(1.1, 0.55, 0.4)), sm(kit, 'bulb'), Math.cos(a) * 19.6, 0.8, Math.sin(a) * 19.6, false);
    w.rotation.y = -a + Math.PI / 2; winRing.add(w);
  }
  ship.add(winRing);
  const lights = new THREE.Group();
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    lights.add(mesh(geo('a_rimlight', () => new THREE.SphereGeometry(0.6, 8, 6)), sm(kit, i % 2 ? 'ledA' : 'ledB'), Math.cos(a) * 21.6, 0.05, Math.sin(a) * 21.6, false));
  }
  ship.add(lights);
  // cupula de vidro com alienigenas dancando
  const domeM = new THREE.MeshStandardMaterial({ color: '#8ef4ff', emissive: '#35e6ff', emissiveIntensity: 0.35, transparent: true, opacity: 0.45, roughness: 0.05, depthWrite: false });
  const dome = new THREE.Mesh(geo('a_shipdome', () => new THREE.SphereGeometry(8.2, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2)), domeM);
  dome.position.y = 2.4; dome.scale.y = 0.85;
  ship.add(dome);
  const dancers: THREE.Mesh[] = [];
  const dg = kit.geo('a_dancer', () => mergeParts([...alienParts('#74ff4f', '#d4ffb0', '#ff7ad9').body, ...alienParts('#74ff4f', '#d4ffb0', '#ff7ad9').glow]));
  [[-3.2, 0.6], [0, -1.5], [3.2, 0.6]].forEach(([x, z], i) => {
    const d = mesh(dg, vcMat(kit, VC_SHINY), x as number, 2.6, z as number, false);
    d.scale.setScalar(3.2); d.rotation.y = Math.PI + (i - 1) * 0.25;
    dancers.push(d); ship.add(d);
  });
  // farois girando no topo
  const beams = new THREE.Group();
  for (const s of [1, -1]) {
    const b = fxMesh(geo('a_beam', () => new THREE.ConeGeometry(2.6, 34, 10, 1, true).rotateZ(-Math.PI / 2).translate(17, 0, 0)), fxMat('#e8ffff', 0.1));
    b.rotation.y = s > 0 ? 0 : Math.PI; b.rotation.z = 0.28; beams.add(b);
  }
  beams.position.y = 8;
  ship.add(beams, glowSprite('#7ff0ff', 26, 0.4));
  // pernas de pouso
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    g.add(mesh(geo('a_leg', () => new THREE.CylinderGeometry(0.6, 0.9, cy - 1.95, 8)), sm(kit, 'metal'), Math.cos(a) * 8, (cy - 1.95) / 2, shipZ + Math.sin(a) * 8, false));
  }
  // tunel de embarque (porta de luz) e rampa
  const tz = len + 27;
  g.add(
    mesh(geo('a_tunnel', () => new THREE.BoxGeometry(9.4, 3.2, 10)), sm(kit, 'metalLight'), 0, 4.8, tz, false),
    mesh(geo('a_door', () => new THREE.PlaneGeometry(7.6, 2.6)), new THREE.MeshBasicMaterial({ color: '#e8ffff' }), 0, 4.55, tz - 5.05, false),
    mesh(geo('a_doortop', () => new THREE.BoxGeometry(9.8, 0.35, 0.5)), sm(kit, 'ledB'), 0, 6.5, tz - 5.1, false),
  );
  for (const sx of [-1, 1]) g.add(mesh(geo('a_doorside', () => new THREE.BoxGeometry(0.35, 3.2, 0.5)), sm(kit, 'ledA'), sx * 4.8, 4.8, tz - 5.1, false));
  const rampLen = Math.hypot(19, 3.1), ang = Math.atan2(3.1, 19);
  const ramp = mesh(geo('a_ramp', () => new THREE.BoxGeometry(7.4, 0.4, rampLen)), sm(kit, 'metalDark'), 0, 1.35, len + 12.5, false);
  ramp.rotation.x = -ang; g.add(ramp);
  for (const sx of [-1, 1]) {
    const rail = mesh(geo('a_rail', () => new THREE.BoxGeometry(0.2, 0.2, rampLen)), sm(kit, 'ledA'), sx * 3.8, 1.8, len + 12.5, false);
    rail.rotation.x = -ang; g.add(rail);
  }
  const strip = landingStrip(kit);
  strip.position.set(0, 0.04, len + 12);
  g.add(strip);
  return {
    group: g, z: shipZ,
    update(t) {
      lights.rotation.y = t * 0.7;
      winRing.rotation.y = -t * 0.05;
      beams.rotation.y = t * 1.1;
      dancers.forEach((d, i) => { d.position.y = 2.6 + Math.abs(Math.sin(t * 3 + i * 1.7)) * 0.9; });
    },
  };
}

/** Chegada: portal com faixa de CHEGADA, faixa quadriculada, pista de pouso e nave-mae com rampa. */
export function alienGoal(kit: WorldKit, len: number): DecorPiece {
  const g = new THREE.Group();
  const gate = portal(kit, 'CHEGADA', '#ff9a3c', '#ff2fd1', false);
  gate.group.position.z = len;
  const ship = mothership(kit, len);
  g.add(gate.group, kit.checker(len, 3), ship.group);
  return {
    object: g, anchorZ: ship.z,
    update(t) { gate.update(t); ship.update(t); },
  };
}

/** Marcadores a cada 100 m: poste com mini OVNI flutuante. */
export function alienRoadside(kit: WorldKit, len: number): DecorPiece {
  const root = new THREE.Group();
  const { mesh, geo } = kit;
  const ug = kit.geo('a_miniufo', () => {
    const s = saucerParts(1.3, 0);
    return mergeParts([...s.hull, ...s.lightsA, ...s.lightsB]);
  });
  const markers: { g: THREE.Group; z: number; ufo: THREE.Mesh }[] = [];
  for (let z = 100; z < len - 30; z += 100) {
    for (const sx of [-1, 1]) {
      const g = new THREE.Group();
      g.add(mesh(geo('a_mpole', () => new THREE.CylinderGeometry(0.08, 0.12, 3.2, 6)), sm(kit, 'metalLight'), 0, 1.6, 0, false));
      g.add(mesh(geo('a_mring', () => new THREE.TorusGeometry(0.35, 0.05, 5, 14).rotateX(Math.PI / 2)), sm(kit, 'ledA'), 0, 3.2, 0, false));
      const ufo = mesh(ug, vcMat(kit, sx > 0 ? VC_GLOW_A : VC_GLOW_B), 0, 4.0, 0, false);
      g.add(ufo);
      g.position.set(sx * (ROAD_WIDTH_M / 2 + 2.8), 0, z);
      root.add(g);
      markers.push({ g, z, ufo });
    }
  }
  return {
    object: root,
    update(time, dist) {
      for (const m of markers) {
        const vis = m.z > dist - 20 && m.z < dist + 170;
        m.g.visible = vis;
        if (!vis) continue;
        m.ufo.position.y = 4.0 + Math.sin(time * 1.8 + m.z) * 0.18;
        m.ufo.rotation.y = time * 0.9 + m.z;
      }
    },
  };
}
