import * as THREE from 'three';
import { glowTexture } from '../effects';
import { forestGoal, forestRoadside, forestStart } from './forest_decor';
import { forestObstacle, forestPickup } from './forest_props';
import { forestScenery } from './forest_scenery';
import { hash } from './helpers';
import type { WorldKit } from './helpers';
import type { SkyExtras, TerrainPainters, WorldPalette, WorldTheme } from './types';

/** Floresta noturna ("Cervos, corujas e encapuzados no escuro"): lua cheia, neblina azul-arroxada, lanternas e fogueiras. */
const palette: WorldPalette = {
  skyTopDay: '#070b32', skyHorizonDay: '#2b2d78', skyTopDusk: '#070b32', skyHorizonDusk: '#2b2d78',
  hemiSkyDay: '#8196ff', hemiSkyDusk: '#8196ff', hemiGroundDay: '#2b5a4c', hemiGroundDusk: '#2b5a4c',
  sunDay: '#c4d4ff', sunDusk: '#c4d4ff',
  grassA: '#2a7a64', grassB: '#246e5a', roadAsphalt: '#76594c', shoulder: '#5a4535',
  curbRed: '#8a5a34', curbWhite: '#c89a5c', turbo: '#39ff9c',
};

const rnd = Math.random;

/** Chao da floresta: grama azul-esverdeada com folhas caidas e vaga-lumes pintados; trilha de terra batida com folhas. */
const forestTerrain: TerrainPainters = {
  ground(g, p) {
    g.fillStyle = p.grassA; g.fillRect(0, 0, 256, 256);
    g.fillStyle = p.grassB; g.fillRect(0, 256, 256, 256);
    for (let i = 0; i < 700; i++) {
      const x = hash(i * 3) * 256, y = hash(i * 3 + 1) * 512;
      g.fillStyle = hash(i * 3 + 2) > 0.55 ? 'rgba(150,230,200,0.10)' : 'rgba(6,24,40,0.20)';
      g.beginPath(); g.ellipse(x, y, 1.5 + hash(i) * 3, 5 + hash(i + 7) * 9, (hash(i + 3) - 0.5) * 0.8, 0, Math.PI * 2); g.fill();
    }
    const leaf = ['rgba(230,140,60,0.5)', 'rgba(210,170,70,0.45)', 'rgba(170,90,60,0.45)'];
    for (let i = 0; i < 90; i++) {
      g.fillStyle = leaf[i % 3] as string;
      g.beginPath(); g.ellipse(hash(i * 7 + 1) * 256, hash(i * 7 + 2) * 512, 3.2, 1.8, hash(i) * 3, 0, Math.PI * 2); g.fill();
    }
    const fl = ['#bff6ff', '#ffe9a8', '#f4c4ff'];
    for (let i = 0; i < 30; i++) { g.fillStyle = fl[i % 3] as string; g.beginPath(); g.arc(hash(i * 5 + 1) * 256, hash(i * 5 + 2) * 512, 1.8, 0, Math.PI * 2); g.fill(); }
  },
  road(g, p) {
    g.fillStyle = p.roadAsphalt; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 500; i++) {
      g.fillStyle = hash(i) > 0.5 ? 'rgba(255,230,200,0.07)' : 'rgba(30,14,20,0.14)';
      g.fillRect(hash(i + 1) * 256, hash(i + 2) * 256, 2 + hash(i + 3) * 4, 2 + hash(i + 4) * 4);
    }
    // marcas de roda: duas faixas mais escuras
    g.fillStyle = 'rgba(40,20,26,0.18)'; g.fillRect(64, 0, 30, 256); g.fillRect(162, 0, 30, 256);
    g.fillStyle = 'rgba(255,235,210,0.05)'; g.fillRect(100, 0, 56, 256);
    // pedrinhas
    for (let i = 0; i < 46; i++) {
      g.fillStyle = hash(i * 2) > 0.5 ? 'rgba(160,150,170,0.5)' : 'rgba(110,100,120,0.5)';
      g.beginPath(); g.ellipse(hash(i * 13 + 1) * 256, hash(i * 13 + 2) * 256, 2.5 + hash(i) * 2, 1.8, hash(i) * 3, 0, Math.PI * 2); g.fill();
    }
    // folhas na trilha
    const leaf = ['#d9782e', '#e0a43c', '#b0432e', '#8a6a2a', '#c85a36'];
    for (let i = 0; i < 64; i++) {
      g.fillStyle = leaf[i % 5] as string;
      g.save(); g.translate(hash(i * 11 + 1) * 256, hash(i * 11 + 2) * 256); g.rotate(hash(i * 11 + 3) * 6.28);
      g.beginPath(); g.ellipse(0, 0, 5 + hash(i) * 3, 2.6, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(60,30,10,0.35)'; g.fillRect(-5, -0.4, 10, 0.8);
      g.restore();
    }
    // borda: grama invadindo a trilha
    const edge = g.createLinearGradient(0, 0, 26, 0); edge.addColorStop(0, 'rgba(20,70,60,0.8)'); edge.addColorStop(1, 'rgba(20,70,60,0)');
    g.fillStyle = edge; g.fillRect(0, 0, 26, 256);
    const edge2 = g.createLinearGradient(256, 0, 230, 0); edge2.addColorStop(0, 'rgba(20,70,60,0.8)'); edge2.addColorStop(1, 'rgba(20,70,60,0)');
    g.fillStyle = edge2; g.fillRect(230, 0, 26, 256);
  },
  curb(g, p) {
    // troncos deitados: madeira escura e clara alternadas, com veios e aneis nas pontas
    g.fillStyle = p.curbRed; g.fillRect(0, 0, 32, 32);
    g.fillStyle = p.curbWhite; g.fillRect(0, 32, 32, 32);
    g.strokeStyle = 'rgba(40,20,10,0.35)'; g.lineWidth = 1.2;
    for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(4 + i * 8, 2); g.lineTo(5 + i * 8, 30); g.stroke(); g.beginPath(); g.moveTo(3 + i * 8, 34); g.lineTo(6 + i * 8, 62); g.stroke(); }
    g.fillStyle = 'rgba(255,220,140,0.9)'; g.fillRect(0, 31, 32, 2); g.fillRect(0, 0, 32, 1);
  },
  roughness: { ground: 1, shoulder: 1, road: 0.95, curb: 0.8 },
};

const MOON_OFFSET = new THREE.Vector3(-70, 90, 270);

/** Lua grande e cheia com halo azulado. Acompanha a camera (como o resto do ceu). */
function forestMoon(kit: WorldKit): SkyExtras {
  const root = new THREE.Group();
  const tex = kit.canvasTex(256, 256, (g) => {
    const r = g.createRadialGradient(110, 110, 10, 128, 128, 128);
    r.addColorStop(0, '#f6f2d6'); r.addColorStop(1, '#d8d6b6');
    g.fillStyle = r; g.fillRect(0, 0, 256, 256);
    const craters: [number, number, number][] = [[88, 92, 26], [160, 70, 18], [150, 150, 32], [70, 168, 16], [190, 120, 12], [112, 40, 10]];
    for (const [x, y, rad] of craters) {
      g.fillStyle = 'rgba(150,158,170,0.28)'; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(255,255,240,0.35)'; g.beginPath(); g.arc(x - rad * 0.2, y - rad * 0.2, rad * 0.75, 0, Math.PI * 2); g.fill();
    }
  }, false);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(21, 48), new THREE.MeshBasicMaterial({ map: tex, fog: false, depthWrite: false, transparent: true }));
  disc.renderOrder = -7;
  const glow = (color: string, size: number, opacity: number, order: number): THREE.Sprite => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, fog: false, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.scale.set(size, size, 1); s.renderOrder = order; s.position.z = -0.5;
    return s;
  };
  root.add(glow('#7f95ff', 200, 0.35, -8), glow('#cfdcff', 95, 0.5, -8), disc);
  return {
    object: root,
    update(cam) {
      root.position.copy(cam).add(MOON_OFFSET);
      root.lookAt(cam);
    },
  };
}

const LEAF_COLS = ['#e0873a', '#d9a441', '#b8523a', '#9a7a30'];

export const forestTheme: WorldTheme = {
  id: 'forest',
  palette,
  night: true,
  fixedDusk: 1,
  light: {
    hemiIntensityDay: 0.95, hemiIntensityDusk: 0.95,
    sunIntensityDay: 1.25, sunIntensityDusk: 1.25,
    foliageTintDusk: '#d2dcff',
    fogNear: 34, fogFar: 150,
    lightDirDay: [-10, 20, 6], lightDirDusk: [-10, 20, 6],
  },
  sky: {
    clouds: false, cloudDuskTint: '#8090c0',
    rainbow: false,
    hills: { colors: ['#1a2a58', '#223364', '#1c2c5e', '#25376a'], duskTint: '#aebcff' },
    mountains: null,
    starsMin: 1,
    sunInSky: false,
  },
  skyExtras: forestMoon,
  terrain: forestTerrain,
  buildScenery: forestScenery,
  buildObstacle: forestObstacle,
  buildPickup: forestPickup,
  itemColors: {
    coin: { core: '#ffc83a', glow: '#ffd45c' },
    heart: { core: '#ff3d6e', glow: '#ff6f9a' },
    star: { core: '#ffe14d', glow: '#fff08a' },
  },
  buildStart: forestStart,
  buildGoal: forestGoal,
  buildRoadside: forestRoadside,
  ambient: {
    interval: 0.07,
    // vagalumes sempre; folhas caindo de vez em quando
    emit({ particles, glow, at }, dist) {
      at.set((rnd() - 0.5) * 24, 0.5 + rnd() * 3, dist + 4 + rnd() * 42);
      glow.emit(at, rnd() < 0.72 ? '#d8ff7a' : '#9fffe6', { count: 1, speed: 0.3, up: 0.2, size: 0.18 + rnd() * 0.14, life: 3.2, gravity: -0.04 });
      if (rnd() < 0.3) {
        at.set((rnd() - 0.5) * 26, 6 + rnd() * 3, dist + 6 + rnd() * 36);
        particles.emit(at, LEAF_COLS[Math.floor(rnd() * 3.99)] as string, { count: 1, speed: 0.6, up: -0.4, size: 0.22, life: 4.5, gravity: 0.3, shape: 'confetti' });
      }
    },
  },
  fx: { dust: '#cdb894', splash: '#5b4452', splashRing: '#9a7a92', fireworks: ['#ff8a5c', '#ffd36a', '#7fffe6', '#c89bff', '#ff8de1', '#ffffff'] },
  camera: { baseFov: 62 },
};
