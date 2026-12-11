export const SLOT_COLORS = ['#ff5d73', '#3da5ff', '#ffc933', '#4cd97b'] as const;
export const SLOT_NAMES = ['Vermelho', 'Azul', 'Amarelo', 'Verde'] as const;
export const slotColor = (slot: number): string => SLOT_COLORS[slot % SLOT_COLORS.length] as string;
export const slotName = (slot: number): string => SLOT_NAMES[slot % SLOT_NAMES.length] as string;

export const ROAD_WIDTH_M = 8;
/** x da pista (0..1) -> metros no mundo (centro = 0). */
export const toWorldX = (x: number): number => (x - 0.5) * ROAD_WIDTH_M * 0.92;
