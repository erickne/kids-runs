export const SLOT_COLORS = ['#ff5d73', '#3da5ff', '#ffc933', '#4cd97b'] as const;
export const SLOT_NAMES = ['Vermelho', 'Azul', 'Amarelo', 'Verde'] as const;
export const slotColor = (slot: number): string => SLOT_COLORS[slot % SLOT_COLORS.length] as string;
export const slotName = (slot: number): string => SLOT_NAMES[slot % SLOT_NAMES.length] as string;

export const ROAD_WIDTH_M = 8;
/** x da pista (0..1) -> metros no mundo (centro = 0). */
// a camera olha para +z: a direita da TELA e o eixo -x do mundo. x da pista: 0 = esquerda da TV, 1 = direita.
export const toWorldX = (x: number): number => (0.5 - x) * ROAD_WIDTH_M * 0.92;

/** Paleta do mundo 3D (estilo brinquedo, saturado). Dia -> entardecer sao interpolados em scene.ts. */
export const WORLD = {
  skyTopDay: '#3fa7ff',
  skyHorizonDay: '#c9efff',
  skyTopDusk: '#4a3a9c',
  skyHorizonDusk: '#ffa56e',
  hemiSkyDay: '#ffffff',
  hemiSkyDusk: '#ffc9a8',
  hemiGroundDay: '#6fae5a',
  hemiGroundDusk: '#7a5a8a',
  sunDay: '#fff3d6',
  sunDusk: '#ff9a52',
  grassA: '#74d466',
  grassB: '#63c258',
  roadAsphalt: '#4d4668',
  shoulder: '#f0cf8e',
  curbRed: '#ff4f6a',
  curbWhite: '#ffffff',
  turbo: '#39ff9c',
} as const;

/** Cores dos itens colecionaveis (nucleo, brilho/halo). */
export const ITEM_COLORS = {
  coin: { core: '#ffc400', glow: '#ffd84d' },
  heart: { core: '#ff3d6e', glow: '#ff6f9a' },
  star: { core: '#ffe14d', glow: '#fff08a' },
} as const;
