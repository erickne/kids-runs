import * as THREE from 'three';
import { glowTexture } from '../effects';
import type { MatOpts, WorldKit } from './helpers';

/** Cores neon do planeta alien. */
export const NEON = {
  cyan: '#25f4ff', magenta: '#ff2fd1', lime: '#9dff3a', yellow: '#ffe14d', violet: '#a66bff', pink: '#ff7ad9', orange: '#ff9a3c',
} as const;

/**
 * Materiais compartilhados do mundo. `kit.mat` devolve a MESMA instancia para os mesmos argumentos, entao o cenario
 * (que anima o brilho) e os obstaculos (que so usam) enxergam o mesmo objeto, sem alocar por quadro.
 */
export const SPEC = {
  slime: ['#86ff3a', { rough: 0.12, emissive: '#35e000', ei: 0.7 }],
  slimeRim: ['#4aa81f', { rough: 0.5 }],
  slimeBubble: ['#c8ff8a', { rough: 0.05, emissive: '#7dff3a', ei: 0.6 }],
  ledA: [NEON.cyan, { rough: 0.3, emissive: NEON.cyan, ei: 1 }],
  ledB: [NEON.magenta, { rough: 0.3, emissive: NEON.magenta, ei: 1 }],
  laser: ['#ff4fe0', { rough: 0.2, emissive: NEON.magenta, ei: 1.2 }],
  bulb: ['#fff0a0', { rough: 0.3, emissive: '#ffd21f', ei: 1 }],
  metal: ['#4a3a8c', { rough: 0.45, metal: 0.15 }],
  metalDark: ['#2a1f55', { rough: 0.5, metal: 0.1 }],
  metalLight: ['#8b79d6', { rough: 0.4, metal: 0.1 }],
  gold: ['#ffcf3d', { rough: 0.3, metal: 0.2 }],
} as const satisfies Record<string, readonly [string, MatOpts]>;
export type SpecKey = keyof typeof SPEC;

export const sm = (kit: WorldKit, k: SpecKey): THREE.MeshStandardMaterial => kit.mat(SPEC[k][0], SPEC[k][1]);

/** Material com cor por vertice (geometrias de `mergeParts`). A chave de cache do kit e por mundo, entao mutar e seguro. */
export function vcMat(kit: WorldKit, o: MatOpts = {}): THREE.MeshStandardMaterial {
  const m = kit.mat('#ffffff', o);
  if (!m.vertexColors) { m.vertexColors = true; m.needsUpdate = true; }
  return m;
}
export const VC_SOLID: MatOpts = { rough: 0.6 };
export const VC_SHINY: MatOpts = { rough: 0.25 };
export const VC_GLOW_A: MatOpts = { rough: 0.3, emissive: '#ffffff', ei: 0.9 };
export const VC_GLOW_B: MatOpts = { rough: 0.31, emissive: '#ffffff', ei: 0.9 };
export const VC_CRYSTAL: MatOpts = { rough: 0.2, emissive: '#ffffff', ei: 0.45 };

/** Devolve o animador do brilho dos materiais compartilhados (pisca/pulsa por tempo, sem alocar). */
export function makePulse(kit: WorldKit): (t: number) => void {
  const slime = sm(kit, 'slime'), ledA = sm(kit, 'ledA'), ledB = sm(kit, 'ledB'), laser = sm(kit, 'laser'), bulb = sm(kit, 'bulb');
  const gA = vcMat(kit, VC_GLOW_A), gB = vcMat(kit, VC_GLOW_B), crys = vcMat(kit, VC_CRYSTAL);
  return (t) => {
    const blink = 0.5 + 0.5 * Math.sin(t * 6);
    slime.emissiveIntensity = 0.55 + 0.35 * Math.sin(t * 2.2);
    ledA.emissiveIntensity = 0.5 + 0.9 * blink;
    ledB.emissiveIntensity = 0.5 + 0.9 * (1 - blink);
    laser.emissiveIntensity = 0.9 + 0.5 * Math.sin(t * 4);
    bulb.emissiveIntensity = 0.6 + 0.6 * Math.max(0, Math.sin(t * 3));
    gA.emissiveIntensity = 0.4 + 0.8 * blink;
    gB.emissiveIntensity = 0.4 + 0.8 * (1 - blink);
    crys.emissiveIntensity = 0.35 + 0.2 * Math.sin(t * 1.7);
  };
}

/** Halo aditivo (sprite). Sem textura em ambiente sem canvas (testes). Marcado como efeito (nao entra na pegada). */
export function glowSprite(color: string, size: number, opacity = 0.6): THREE.Sprite {
  const map = typeof document === 'undefined' ? null : glowTexture();
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
  s.scale.set(size, size, 1);
  s.userData.fx = true;
  return s;
}

/** Material aditivo translucido para facho/campo de energia. */
export function fxMat(color: string, opacity: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
}

/** Malha de efeito (nao e solida): ignorada na conferencia de pegada. */
export function fxMesh(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const me = new THREE.Mesh(g, m);
  me.position.set(x, y, z);
  me.userData.fx = true;
  return me;
}
