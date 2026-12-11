import { alienGoal, alienRoadside, alienStart } from './alien_decor';
import { alienObstacle, alienPickup } from './alien_props';
import { alienScenery } from './alien_scenery';
import { alienSky } from './alien_sky';
import { alienTerrain } from './alien_terrain';
import type { WorldTheme } from './types';

const DUST = ['#8ff3ff', '#ff9ae8', '#c7a6ff', '#caff7a'] as const;

/**
 * Mundo PLANETA ALIEN ("Fuja dos OVNIs e dos alienigenas"): ceu magenta com planetas aneis e aurora, chao lilas de
 * cristais, pista metalica com LED neon, OVNIs e alienigenas fofos. Design original em estilo brinquedo low-poly.
 * Obstaculos: rock = cristais de cratera (pula), log = fileira de filhotes alien (pula), branch = OVNI baixo (agacha),
 * fence = cerca de energia (desvia), mud = gosma verde (lenta), turbo = placa de impulso.
 */
export const alienTheme: WorldTheme = {
  id: 'alien',
  night: true,
  fixedDusk: 1,
  palette: {
    skyTopDay: '#3a0d94', skyHorizonDay: '#ff7fd6', skyTopDusk: '#3a0d94', skyHorizonDusk: '#ff7fd6',
    hemiSkyDay: '#e6c9ff', hemiSkyDusk: '#e6c9ff', hemiGroundDay: '#7a4cc8', hemiGroundDusk: '#7a4cc8',
    sunDay: '#fff0ff', sunDusk: '#fff0ff',
    grassA: '#9566e8', grassB: '#8858dc', roadAsphalt: '#1f1745', shoulder: '#4a3396',
    curbRed: '#ff2fd1', curbWhite: '#27f1ff', turbo: '#3dffb0',
  },
  light: {
    hemiIntensityDay: 1.15, hemiIntensityDusk: 1.15,
    sunIntensityDay: 1.5, sunIntensityDusk: 1.5,
    foliageTintDusk: '#ffffff',
    fogNear: 70, fogFar: 240,
    lightDirDay: [-8, 14, -6], lightDirDusk: [-8, 14, -6],
  },
  sky: {
    clouds: false, cloudDuskTint: '#ff9ad8', rainbow: false, hills: null, mountains: null,
    starsMin: 1, starsMax: 1, sunInSky: false,
  },
  skyExtras: alienSky,
  terrain: alienTerrain,
  buildScenery: alienScenery,
  buildObstacle: alienObstacle,
  buildPickup: alienPickup,
  itemColors: {
    coin: { core: '#3be8ff', glow: '#6ff3ff' },
    heart: { core: '#ff3d9a', glow: '#ff7ad0' },
    star: { core: '#ffe14d', glow: '#fff08a' },
  },
  buildStart: alienStart,
  buildGoal: alienGoal,
  buildRoadside: alienRoadside,
  ambient: {
    interval: 0.07,
    // poeira alienigena brilhante e esporos flutuantes
    emit({ particles, glow, at }, dist) {
      at.set((Math.random() - 0.5) * 24, 0.3 + Math.random() * 3.2, dist + 4 + Math.random() * 42);
      const c = DUST[Math.floor(Math.random() * DUST.length)] as string;
      glow.emit(at, c, { count: 1, speed: 0.3, up: 0.2, size: 0.14 + Math.random() * 0.16, life: 3.2, gravity: -0.04 });
      if (Math.random() < 0.4) particles.emit(at, c, { count: 1, speed: 0.15, up: 0.3, size: 0.1, life: 4, gravity: -0.03, shape: 'dot' });
    },
  },
  fx: { dust: '#d8b4ff', splash: '#8dff3a', splashRing: '#c8ff7a', fireworks: ['#ff2fd1', '#25f4ff', '#9dff3a', '#ffe14d', '#b06bff', '#ffffff'] },
  camera: { baseFov: 62 },
};
