import { describe, expect, it } from 'vitest';
import { WORLD_IDS } from '../src/game/worlds/ids';
import { getTheme } from '../src/game/worlds/index';
import { OBSTACLE_KINDS, PICKUP_KINDS, type WorldPalette } from '../src/game/worlds/types';
import { dayTheme } from '../src/game/worlds/day';
import { WORLD } from '../src/game/palette';
import { Box3 } from 'three';
import type { Entity } from '../src/core/track';
import { WorldKit, footprint } from '../src/game/worlds/helpers';

const HEX = /^#[0-9a-fA-F]{6}$/;

describe('registro de mundos', () => {
  it.each(WORLD_IDS)('o mundo %s tem tema com o proprio id', (id) => {
    const t = getTheme(id);
    expect(t).toBeDefined();
    expect(t.id).toBe(id);
  });

  it.each(WORLD_IDS)('paleta de %s so tem cores #rrggbb', (id) => {
    const pal: WorldPalette = getTheme(id).palette;
    for (const [k, v] of Object.entries(pal)) expect(v, `${id}.${k}`).toMatch(HEX);
  });

  it.each(WORLD_IDS)('%s expoe todas as fabricas e configuracoes', (id) => {
    const t = getTheme(id);
    for (const f of [t.buildScenery, t.buildObstacle, t.buildPickup, t.buildStart, t.buildGoal, t.ambient.emit]) expect(typeof f).toBe('function');
    for (const f of [t.terrain.ground, t.terrain.road, t.terrain.curb]) expect(typeof f).toBe('function');
    for (const k of PICKUP_KINDS) {
      expect(t.itemColors[k].core).toMatch(HEX);
      expect(t.itemColors[k].glow).toMatch(HEX);
    }
    expect(t.fx.fireworks.length).toBeGreaterThan(0);
    for (const c of [t.fx.dust, t.fx.splash, t.fx.splashRing, ...t.fx.fireworks]) expect(c).toMatch(HEX);
    expect(t.light.fogFar).toBeGreaterThan(t.light.fogNear);
    expect(t.camera.baseFov).toBeGreaterThan(30);
    if (t.fixedDusk !== undefined) expect(t.fixedDusk).toBeGreaterThanOrEqual(0);
  });

  it('mundos noturnos fixam o entardecer', () => {
    for (const id of WORLD_IDS) {
      const t = getTheme(id);
      if (t.night) expect(t.fixedDusk).toBeDefined();
    }
  });
});

describe('mundo day', () => {
  it('mantem a paleta original e e diurno', () => {
    expect(dayTheme.palette).toBe(WORLD);
    expect(dayTheme.night).toBe(false);
    expect(dayTheme.fixedDusk).toBeUndefined();
  });

  it('cobre todos os tipos de obstaculo e item', () => {
    expect(OBSTACLE_KINDS).toEqual(['rock', 'log', 'branch', 'fence', 'mud', 'turbo']);
    expect(PICKUP_KINDS).toEqual(['coin', 'heart', 'star']);
    expect(typeof dayTheme.buildRoadside).toBe('function');
  });
});

describe('fabricas do day sem GPU', () => {
  const e = (kind: Entity['kind']): Entity => ({ id: 7, group: 1, kind, z: 50, x0: 0.25, x1: 0.75, yMin: 0, yMax: 1, depth: 1 });

  it.each(['rock', 'log', 'branch', 'fence', 'mud'] as const)('obstaculo %s cobre a largura do colisor', (kind) => {
    const kit = new WorldKit('#39ff9c');
    const ent = e(kind);
    const fp = footprint(ent);
    const box = new Box3().setFromObject(dayTheme.buildObstacle(kind, ent, kit, fp));
    const width = box.max.x - box.min.x;
    expect(width).toBeGreaterThan(fp.w * 0.85);
    expect(width).toBeLessThan(fp.w * 1.35);
    expect(box.min.y).toBeGreaterThanOrEqual(-0.2);
    kit.dispose();
  });

  it.each(PICKUP_KINDS)('item %s tem nucleo giratorio', (kind) => {
    const kit = new WorldKit('#39ff9c');
    const b = dayTheme.buildPickup(kind, e(kind), kit, footprint(e(kind)));
    expect(b.spin).toBeGreaterThan(0);
    expect(b.core.children.length).toBeGreaterThan(0);
    kit.dispose();
  });
});
