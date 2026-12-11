import { describe, expect, it } from 'vitest';
import { DEFAULT_WORLD, WORLD_IDS, type WorldId } from '../src/game/worlds/ids';
import {
  WORLD_STORAGE_KEY, canChangeWorld, cycleWorld, parseWorld, pickWorld, readStoredWorld, resolveInitialWorld, storeWorld, worldFromUrl,
  type WorldStorage,
} from '../src/game/worlds/selection';

const mem = (init: Record<string, string> = {}): WorldStorage & { data: Record<string, string> } => {
  const data = { ...init };
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; } };
};
const broken: WorldStorage = { getItem: () => { throw new Error('bloqueado'); }, setItem: () => { throw new Error('cota'); } };

describe('selecao de mundo', () => {
  it('parseWorld aceita todos os ids de WORLD_IDS (com caixa/espacos) e rejeita o resto', () => {
    for (const id of WORLD_IDS) { expect(parseWorld(id)).toBe(id); expect(parseWorld(` ${id.toUpperCase()} `)).toBe(id); }
    for (const bad of ['xyz', '', null, undefined, 3, {}]) expect(parseWorld(bad)).toBeNull();
  });

  it('?world= valido vale para todos os mundos; invalido e null', () => {
    for (const id of WORLD_IDS) expect(worldFromUrl(`?demo=1&world=${id}`)).toBe(id);
    expect(worldFromUrl('?world=xyz')).toBeNull();
    expect(worldFromUrl('')).toBeNull();
  });

  it('localStorage: le, grava e tolera falhas e dados corrompidos', () => {
    for (const id of WORLD_IDS) {
      const s = mem();
      expect(storeWorld(s, id)).toBe(true);
      expect(s.data[WORLD_STORAGE_KEY]).toBe(id);
      expect(readStoredWorld(s)).toBe(id);
    }
    expect(readStoredWorld(mem({ [WORLD_STORAGE_KEY]: '{lixo' }))).toBeNull();
    expect(readStoredWorld(mem())).toBeNull();
    expect(readStoredWorld(broken)).toBeNull();
    expect(readStoredWorld(null)).toBeNull();
    expect(storeWorld(broken, 'forest')).toBe(false);
    expect(storeWorld(undefined, 'forest')).toBe(false);
  });

  it('resolveInitialWorld: URL > storage > padrao, sem lancar', () => {
    const other = WORLD_IDS.find((w) => w !== DEFAULT_WORLD)!;
    const third = WORLD_IDS.find((w) => w !== DEFAULT_WORLD && w !== other)!;
    expect(resolveInitialWorld(`?world=${other}`, mem({ [WORLD_STORAGE_KEY]: third }))).toBe(other);
    expect(resolveInitialWorld('', mem({ [WORLD_STORAGE_KEY]: third }))).toBe(third);
    expect(resolveInitialWorld('?world=xyz', mem({ [WORLD_STORAGE_KEY]: 'lixo' }))).toBe(DEFAULT_WORLD);
    expect(resolveInitialWorld('', broken)).toBe(DEFAULT_WORLD);
    expect(resolveInitialWorld('', null)).toBe(DEFAULT_WORLD);
  });

  it('so troca no lobby', () => {
    expect(canChangeWorld('lobby')).toBe(true);
    for (const p of ['countdown', 'running', 'finished', '']) expect(canChangeWorld(p)).toBe(false);
  });

  it('cycleWorld percorre todos os mundos e volta ao inicio; ignora fora do lobby', () => {
    let id: WorldId = WORLD_IDS[0];
    const seen: WorldId[] = [id];
    for (let i = 0; i < WORLD_IDS.length; i++) { id = cycleWorld(id, 'lobby')!; seen.push(id); }
    expect(new Set(seen.slice(0, -1)).size).toBe(WORLD_IDS.length);
    expect(seen[seen.length - 1]).toBe(WORLD_IDS[0]);
    expect(cycleWorld('day', 'running')).toBeNull();
    expect(cycleWorld('day', 'countdown')).toBeNull();
  });

  it('pickWorld: valida id, fase e ignora o mundo atual', () => {
    const [a, b] = WORLD_IDS;
    expect(pickWorld(a!, b, 'lobby')).toBe(b);
    expect(pickWorld(a!, a, 'lobby')).toBeNull();
    expect(pickWorld(a!, 'xyz', 'lobby')).toBeNull();
    expect(pickWorld(a!, b, 'running')).toBeNull();
  });
});
