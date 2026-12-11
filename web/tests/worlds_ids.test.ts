import { describe, expect, it } from 'vitest';
import { DEFAULT_WORLD, WORLD_IDS, WORLD_LABELS, isWorldId, nextWorld } from '../src/game/worlds/ids';

describe('worlds ids', () => {
  it('todo mundo tem rotulo e o padrao existe', () => {
    for (const id of WORLD_IDS) expect(WORLD_LABELS[id].name.length).toBeGreaterThan(2);
    expect(isWorldId(DEFAULT_WORLD)).toBe(true);
  });
  it('rejeita ids desconhecidos', () => {
    expect(isWorldId('lua')).toBe(false);
    expect(isWorldId(3)).toBe(false);
  });
  it('nextWorld percorre todos e fecha o ciclo', () => {
    let id = DEFAULT_WORLD;
    const seen = new Set([id]);
    for (let i = 0; i < WORLD_IDS.length; i++) { id = nextWorld(id); seen.add(id); }
    expect(seen.size).toBe(WORLD_IDS.length);
    expect(id).toBe(DEFAULT_WORLD);
  });
});
