import * as THREE from 'three';
import { hash } from './helpers';
import type { WorldTheme } from './types';
import { dungeonGoal, dungeonStart } from './dungeon_decor';
import { DUNGEON_TURBO, dungeonObstacle, dungeonPickup } from './dungeon_props';
import { dungeonScenery } from './dungeon_scenery';
import { dungeonTerrain } from './dungeon_terrain';

/**
 * Mundo `dungeon` ("Tochas, esqueletos e um dragao no fim"): corredor de masmorra de fantasia em estilo brinquedo.
 * Interior fechado (abobada de pedra), luz quente das tochas contra um azul frio, ate a camara do dragao simpatico.
 * Design original e generico; a simulacao e os colisores sao os mesmos dos demais mundos.
 */
export const dungeonTheme: WorldTheme = {
  id: 'dungeon',
  night: true,
  fixedDusk: 1,
  palette: {
    skyTopDay: '#0b0a1a', skyHorizonDay: '#241b45', skyTopDusk: '#0b0a1a', skyHorizonDusk: '#241b45',
    hemiSkyDay: '#8296ff', hemiSkyDusk: '#8296ff', hemiGroundDay: '#ff9a45', hemiGroundDusk: '#ff9a45',
    sunDay: '#ffb870', sunDusk: '#ffb870',
    grassA: '#4f4670', grassB: '#463d63', roadAsphalt: '#8f89ab', shoulder: '#5c5278',
    curbRed: '#d9822b', curbWhite: '#a8531f', turbo: DUNGEON_TURBO,
  },
  light: {
    hemiIntensityDay: 1.0, hemiIntensityDusk: 1.0,
    sunIntensityDay: 1.2, sunIntensityDusk: 1.2,
    foliageTintDusk: '#ffffff',
    fogNear: 22, fogFar: 110,
    lightDirDay: [-5, 14, -8], lightDirDusk: [-5, 14, -8],
  },
  sky: {
    clouds: false, cloudDuskTint: '#ffffff', rainbow: false, hills: null, mountains: null,
    // estrelas so aparecem pela abertura da camara do dragao (o resto e coberto pela abobada)
    starsMin: 0, starsMax: 1, sunInSky: false,
  },
  // tampa do fim do corredor: sem ela o domo do ceu (sem neblina) apareceria como um clarao ao longe
  skyExtras: () => {
    const cap = new THREE.Mesh(new THREE.PlaneGeometry(140, 60), new THREE.MeshBasicMaterial({ color: '#241b45', side: THREE.DoubleSide, fog: true }));
    cap.frustumCulled = false;
    return { object: cap, update(cam) { cap.position.set(cam.x, 5, cam.z + 170); } };
  },
  terrain: dungeonTerrain,
  buildScenery: dungeonScenery,
  buildObstacle: dungeonObstacle,
  buildPickup: dungeonPickup,
  itemColors: {
    coin: { core: '#ffc400', glow: '#ffd84d' },
    heart: { core: '#ff2d5e', glow: '#ff6f9a' },
    star: { core: '#ffe14d', glow: '#9be8ff' },
  },
  buildStart: dungeonStart,
  buildGoal: dungeonGoal,
  ambient: {
    interval: 0.07,
    // faiscas subindo das tochas e poeira azulada flutuando no corredor
    emit({ particles, glow, at }, dist) {
      if (Math.random() < 0.5) {
        const k = 2 * Math.round((dist + 8 + Math.random() * 55) / 12);
        const side = hash(k * 0.37 + Math.random() * 0.0001) > 0.5 ? 1 : -1;
        at.set(Math.random() < 0.5 ? side * 7.25 : -side * 7.25, 3.5, k * 6);
        glow.emit(at, '#ffb04a', { count: 1, speed: 0.6, up: 2.2, size: 0.16, life: 1.1, gravity: -0.5, jitter: 0.3 });
      } else {
        at.set((Math.random() - 0.5) * 16, 0.6 + Math.random() * 4.5, dist + 5 + Math.random() * 42);
        particles.emit(at, '#b9c4ff', { count: 1, speed: 0.15, up: 0.1, size: 0.09, life: 3, gravity: -0.02, shape: 'dot' });
      }
    },
  },
  fx: { dust: '#cdb99a', splash: '#8be03c', splashRing: '#d4ff8a', fireworks: ['#ffc933', '#ff8a1f', '#fff1a8', '#ff5d73', '#ffffff', '#ffd84d'] },
  camera: { baseFov: 62 },
};
