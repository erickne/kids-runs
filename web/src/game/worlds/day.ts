import { ITEM_COLORS, WORLD } from '../palette';
import { dayGoal, dayRoadside, dayStart } from './day_decor';
import { dayObstacle, dayPickup } from './day_props';
import { dayScenery } from './day_scenery';
import { hash } from './helpers';
import type { TerrainPainters, WorldTheme } from './types';

/** Chao do `day`: gramado em faixas com tufos pintados; estrada de asfalto com faixa amarela; zebras vermelho/branco. */
export const dayTerrain: TerrainPainters = {
  ground(g, p) {
    g.fillStyle = p.grassA; g.fillRect(0, 0, 256, 256);
    g.fillStyle = p.grassB; g.fillRect(0, 256, 256, 256);
    for (let i = 0; i < 520; i++) {
      const x = hash(i * 3) * 256, y = hash(i * 3 + 1) * 512;
      g.fillStyle = hash(i * 3 + 2) > 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(20,110,60,0.14)';
      g.beginPath(); g.ellipse(x, y, 2 + hash(i) * 4, 5 + hash(i + 7) * 8, 0, 0, Math.PI * 2); g.fill();
    }
    const fl = ['#fff6a8', '#ffffff', '#ffb3d1'];
    for (let i = 0; i < 26; i++) { g.fillStyle = fl[i % 3] as string; g.beginPath(); g.arc(hash(i * 5 + 1) * 256, hash(i * 5 + 2) * 512, 2.2, 0, Math.PI * 2); g.fill(); }
  },
  road(g, p) {
    g.fillStyle = p.roadAsphalt; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 420; i++) {
      g.fillStyle = hash(i) > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.10)';
      g.fillRect(20 + hash(i + 1) * 216, hash(i + 2) * 256, 2 + hash(i + 3) * 3, 2 + hash(i + 4) * 3);
    }
    g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(70, 0, 116, 256);
    g.fillStyle = '#ffffff'; g.fillRect(14, 0, 5, 256); g.fillRect(237, 0, 5, 256);
    g.fillStyle = '#ffd84d';
    g.fillRect(125, 22, 6, 86); g.fillRect(125, 150, 6, 86);
  },
  curb(g, p) {
    g.fillStyle = p.curbRed; g.fillRect(0, 0, 32, 32);
    g.fillStyle = p.curbWhite; g.fillRect(0, 32, 32, 32);
  },
};

/** Mundo `day`: estrada ensolarada que vira entardecer, ate o castelo. Ponto de partida para criar outros mundos. */
export const dayTheme: WorldTheme = {
  id: 'day',
  palette: WORLD,
  night: false,
  light: {
    hemiIntensityDay: 1.05, hemiIntensityDusk: 0.85,
    sunIntensityDay: 1.9, sunIntensityDusk: 1.45,
    foliageTintDusk: '#ffcfa0',
    fogNear: 70, fogFar: 250,
    lightDirDay: [-8, 15, -6], lightDirDusk: [-15, 7, -4],
  },
  sky: {
    clouds: true, cloudDuskTint: '#ffb08a',
    rainbow: true,
    hills: { colors: ['#58c566', '#49b85f', '#6ad36f', '#3fae6a'], duskTint: '#ffc59a' },
    mountains: { colors: ['#7d78c8', '#6a8fd6', '#8c7ad0', '#6d7fc4'], duskTint: '#ffb0a8', snow: true },
    starsMin: 0,
    sunInSky: true,
  },
  terrain: dayTerrain,
  buildScenery: dayScenery,
  buildObstacle: dayObstacle,
  buildPickup: dayPickup,
  itemColors: ITEM_COLORS,
  buildStart: dayStart,
  buildGoal: dayGoal,
  buildRoadside: dayRoadside,
  ambient: {
    interval: 0.09,
    // polen de dia, vagalumes ao entardecer
    emit({ glow, at }, dist, dusk) {
      at.set((Math.random() - 0.5) * 22, 0.4 + Math.random() * 2.6, dist + 4 + Math.random() * 40);
      glow.emit(at, dusk > 0.5 ? '#d8ff7a' : '#ffffff', { count: 1, speed: 0.25, up: 0.15, size: 0.1 + 0.18 * dusk, life: 3, gravity: -0.05 });
    },
  },
  fx: { dust: '#efe6cf', splash: '#7a5230', splashRing: '#c99a63', fireworks: ['#ff5d73', '#3da5ff', '#ffc933', '#4cd97b', '#c77dff', '#ffffff'] },
  camera: { baseFov: 62 },
};
