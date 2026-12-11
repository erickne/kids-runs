/** Mundos jogaveis. Contrato compartilhado entre cena 3D, HUD e audio (so identificadores e rotulos). */
export const WORLD_IDS = ['day', 'forest', 'alien', 'dungeon'] as const;
export type WorldId = (typeof WORLD_IDS)[number];

export interface WorldLabel {
  readonly name: string;
  readonly emoji: string;
  /** frase curta para o lobby */
  readonly tagline: string;
}

export const WORLD_LABELS: Readonly<Record<WorldId, WorldLabel>> = {
  day: { name: 'Estrada Ensolarada', emoji: '☀️', tagline: 'Corra até o castelo!' },
  forest: { name: 'Floresta Noturna', emoji: '🌲', tagline: 'Cervos, corujas e encapuzados no escuro' },
  alien: { name: 'Planeta Alien', emoji: '👽', tagline: 'Fuja dos OVNIs e dos alienígenas' },
  dungeon: { name: 'Masmorra', emoji: '🏰', tagline: 'Tochas, esqueletos e um dragão no fim' },
};

export const DEFAULT_WORLD: WorldId = 'day';

export function isWorldId(v: unknown): v is WorldId {
  return typeof v === 'string' && (WORLD_IDS as readonly string[]).includes(v);
}

/** Proximo mundo na ordem de WORLD_IDS (volta ao primeiro no fim). */
export function nextWorld(id: WorldId): WorldId {
  return WORLD_IDS[(WORLD_IDS.indexOf(id) + 1) % WORLD_IDS.length] as WorldId;
}
