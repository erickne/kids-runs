import { describe, expect, it } from 'vitest';
import { Box3, Group, Mesh, Object3D, Vector3 } from 'three';
import type { Entity } from '../src/core/track';
import { getTheme } from '../src/game/worlds/index';
import { WorldKit, footprint } from '../src/game/worlds/helpers';
import { OBSTACLE_KINDS, PICKUP_KINDS } from '../src/game/worlds/types';

const theme = getTheme('alien');

function ent(kind: Entity['kind'], x0: number, x1: number, yMin: number, yMax: number, depth: number): Entity {
  return { id: 7, kind, z: 100, x0, x1, yMin, yMax, depth } as unknown as Entity;
}

const CASES: [(typeof OBSTACLE_KINDS)[number], Entity][] = [
  ['rock', ent('rock', -0.05, 0.05, 0, 0.7, 1.2)],
  ['log', ent('log', -0.5, 0.5, 0, 0.55, 1.0)],
  ['branch', ent('branch', -0.5, 0.5, 0.85, 2.4, 1.0)],
  ['fence', ent('fence', -0.4, 0.4, 0, 2.5, 0.8)],
  ['mud', ent('mud', -0.4, 0.4, 0, 0.1, 3.0)],
  ['turbo', ent('turbo', -0.11, 0.11, 0, 0.15, 2.2)],
];

function solidBox(o: Object3D): Box3 {
  const b = new Box3();
  o.updateMatrixWorld(true);
  o.traverse((c) => {
    if (!(c instanceof Mesh) || c.userData.fx) return;
    b.union(new Box3().setFromObject(c));
  });
  return b;
}

function noNaN(o: Object3D): void {
  o.traverse((c) => {
    expect(Number.isFinite(c.position.x + c.position.y + c.position.z)).toBe(true);
    expect(Number.isFinite(c.scale.x + c.scale.y + c.scale.z)).toBe(true);
    if (c instanceof Mesh) {
      const p = c.geometry.getAttribute('position');
      for (let i = 0; i < p.array.length; i++) if (!Number.isFinite(p.array[i] as number)) throw new Error('NaN em ' + c.name);
    }
  });
}

describe('mundo alien', () => {
  it('e noturno com entardecer fixo e tem extras de ceu', () => {
    expect(theme.night).toBe(true);
    expect(theme.fixedDusk).toBeDefined();
    expect(typeof theme.skyExtras).toBe('function');
    expect(typeof theme.buildRoadside).toBe('function');
  });

  it.each(CASES)('obstaculo %s tem tamanho proximo ao colisor e sem NaN', (kind, e) => {
    const kit = new WorldKit(theme.palette.turbo);
    const fp = footprint(e);
    const g = theme.buildObstacle(kind, e, kit, fp);
    expect(g).toBeInstanceOf(Object3D);
    noNaN(g);
    const b = solidBox(g);
    expect(b.isEmpty()).toBe(false);
    const size = b.getSize(new Vector3());
    expect(b.min.y).toBeGreaterThanOrEqual(-0.2);
    if (kind !== 'turbo' && kind !== 'mud') {
      expect(size.x).toBeGreaterThan(fp.w * 0.5);
      expect(size.x).toBeLessThan(fp.w * 1.6 + 0.8);
    }
    if (kind === 'rock') expect(b.max.y).toBeLessThanOrEqual(0.8);
    if (kind === 'log') expect(b.max.y).toBeLessThanOrEqual(0.65);
    if (kind === 'branch') expect(b.min.y).toBeGreaterThanOrEqual(0.8);
    if (kind === 'fence') expect(b.max.y).toBeLessThanOrEqual(2.6);
    kit.dispose();
  });

  it.each(PICKUP_KINDS)('item %s devolve core girando', (kind) => {
    const kit = new WorldKit(theme.palette.turbo);
    const p = theme.buildPickup(kind, ent('rock', 0, 0, 0.5, 1, 0.8), kit, footprint(ent('rock', -0.05, 0.05, 0.5, 1, 0.8)));
    expect(p.core).toBeInstanceOf(Group);
    expect(p.core.children.length).toBeGreaterThan(0);
    expect(p.spin).toBeGreaterThan(0);
    noNaN(p.core);
    kit.dispose();
  });

  it('descarte repetido do kit e seguro', () => {
    const kit = new WorldKit(theme.palette.turbo);
    for (const [kind, e] of CASES) theme.buildObstacle(kind, e, kit, footprint(e));
    expect(() => kit.dispose()).not.toThrow();
    expect(() => kit.dispose()).not.toThrow();
  });
});
