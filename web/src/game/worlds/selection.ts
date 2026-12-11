import { DEFAULT_WORLD, isWorldId, nextWorld, type WorldId } from './ids';

/** Chave do localStorage com o ultimo mundo escolhido. */
export const WORLD_STORAGE_KEY = 'kidsrun.world';

/** Subconjunto de Storage usado aqui (facilita testar sem DOM). */
export interface WorldStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Converte um valor qualquer em WorldId (ignora caixa e espacos); null se invalido. */
export function parseWorld(v: unknown): WorldId | null {
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase();
  return isWorldId(s) ? s : null;
}

/** Le `?world=` da query string; null se ausente ou invalido. */
export function worldFromUrl(search: string): WorldId | null {
  try { return parseWorld(new URLSearchParams(search).get('world')); } catch { return null; }
}

/** Le o mundo salvo; qualquer falha (sem storage, bloqueado, valor corrompido) vira null. */
export function readStoredWorld(storage: WorldStorage | null | undefined): WorldId | null {
  if (!storage) return null;
  try { return parseWorld(storage.getItem(WORLD_STORAGE_KEY)); } catch { return null; }
}

/** Salva o mundo; devolve false se o storage falhar (modo privado, cota...). */
export function storeWorld(storage: WorldStorage | null | undefined, id: WorldId): boolean {
  if (!storage) return false;
  try { storage.setItem(WORLD_STORAGE_KEY, id); return true; } catch { return false; }
}

/** Mundo inicial: URL > localStorage > padrao. Nunca lanca. */
export function resolveInitialWorld(search: string, storage: WorldStorage | null | undefined): WorldId {
  return worldFromUrl(search) ?? readStoredWorld(storage) ?? DEFAULT_WORLD;
}

/** So da para trocar de mundo no lobby (nunca durante contagem, corrida ou fim de rodada). */
export function canChangeWorld(phase: string): boolean {
  return phase === 'lobby';
}

/** Proximo mundo se a fase permitir; null se a troca deve ser ignorada. */
export function cycleWorld(current: WorldId, phase: string): WorldId | null {
  return canChangeWorld(phase) ? nextWorld(current) : null;
}

/** Mundo escolhido explicitamente (clique); null se a fase nao permite ou o id e invalido/igual. */
export function pickWorld(current: WorldId, requested: unknown, phase: string): WorldId | null {
  if (!canChangeWorld(phase)) return null;
  const id = parseWorld(requested);
  return id && id !== current ? id : null;
}
