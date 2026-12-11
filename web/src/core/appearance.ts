/** Assinatura de aparencia (cor do torso, Lab 0..255) enviada pelo servidor para reidentificar criancas. */
export type Signature = readonly [number, number, number];

/** Distancia entre cores de roupa. A luminosidade pesa menos (a luz muda ao longo da sala). */
export function sigDistance(a: Signature, b: Signature): number {
  const dl = (a[0] - b[0]) * 0.5;
  const da = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dl * dl + da * da + db * db);
}

/** Distancia maxima para considerar duas assinaturas "a mesma roupa". */
export const SIG_SAME = 35;
/** Quanto o par trocado precisa ser melhor que o atual (soma de distancias) para corrigir IDs. */
export const SWAP_MARGIN = 40;
/** Peso do novo quadro na media movel da assinatura do jogador. */
export const SIG_EMA = 0.08;

/** Media movel exponencial entre duas assinaturas. */
export function blendSig(old: Signature, next: Signature, w = SIG_EMA): Signature {
  return [old[0] + (next[0] - old[0]) * w, old[1] + (next[1] - old[1]) * w, old[2] + (next[2] - old[2]) * w];
}
