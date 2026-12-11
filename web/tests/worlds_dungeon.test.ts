import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { Entity } from '../src/core/track';
import { WorldKit, footprint } from '../src/game/worlds/helpers';
import { getTheme } from '../src/game/worlds/index';
import { OBSTACLE_KINDS, PICKUP_KINDS, SCENERY_N, type ObstacleKind } from '../src/game/worlds/types';

const theme = getTheme('dungeon');
const HEX = /^#[0-9a-fA-F]{6}$/;

// sem DOM: as texturas pintadas em canvas recebem um contexto 2D que ignora tudo
beforeAll(() => {
  const ctx = new Proxy({}, {
    get: (_t, k) => (k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {}),
    set: () => true,
  });
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) });
});
afterAll(() => { vi.unstubAllGlobals(); });

const ent = (kind: Entity['kind'], id = 7, x0 = 0.25, x1 = 0.75): Entity => ({ id, group: 1, kind, z: 50, x0, x1, yMin: 0, yMax: 1, depth: 1 });
// caixa dos solidos: halos (Sprite) sao so brilho aditivo e nao contam para a pegada
const solidBox = (o: THREE.Object3D): THREE.Box3 => {
  const b = new THREE.Box3();
  o.updateMatrixWorld(true);
  o.traverse((c) => { if ((c as THREE.Mesh).isMesh && !(c as THREE.Sprite).isSprite) b.expandByObject(c); });
  return b;
};
const finite = (b: THREE.Box3): boolean => [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z].every(Number.isFinite);

describe('mundo dungeon: tema', () => {
  it('e noturno, interior e usa cores validas', () => {
    expect(theme.id).toBe('dungeon');
    expect(theme.night).toBe(true);
    expect(theme.fixedDusk).toBe(1);
    expect(theme.sky.clouds).toBe(false);
    expect(theme.sky.sunInSky).toBe(false);
    expect(theme.light.fogFar).toBeLessThan(150);
    for (const v of Object.values(theme.palette)) expect(v).toMatch(HEX);
    for (const k of PICKUP_KINDS) { expect(theme.itemColors[k].core).toMatch(HEX); expect(theme.itemColors[k].glow).toMatch(HEX); }
    for (const c of [theme.fx.dust, theme.fx.splash, theme.fx.splashRing, ...theme.fx.fireworks]) expect(c).toMatch(HEX);
  });

  it('o turbo (ciano) e a gosma (verde) nao se confundem', () => {
    expect(theme.palette.turbo).not.toBe(theme.fx.splash);
  });
});

describe('obstaculos da masmorra respeitam a pegada do colisor', () => {
  const cases: [ObstacleKind, Entity][] = [
    ['rock', ent('rock', 1, 0.45, 0.55)], ['rock', ent('rock', 2, 0.45, 0.55)], ['rock', ent('rock', 3, 0.1, 0.2)],
    ['log', ent('log', 1, 0.2, 0.7)], ['log', ent('log', 2, 0.2, 0.7)], ['log', ent('log', 5, 0.3, 0.8)],
    ['branch', ent('branch', 1, 0.25, 0.8)], ['branch', ent('branch', 4, 0.2, 0.7)],
    ['fence', ent('fence', 1, 0, 0.4)], ['fence', ent('fence', 2, 0.65, 1)],
    ['mud', ent('mud', 1, 0.3, 0.7)],
    ['turbo', ent('turbo', 1, 0.39, 0.61)],
  ];

  it.each(cases)('%s (#%#) cobre a largura e a altura do colisor', (kind, e) => {
    const kit = new WorldKit(theme.palette.turbo);
    const fp = footprint(e);
    const obj = theme.buildObstacle(kind, e, kit, fp);
    const box = solidBox(obj);
    expect(finite(box)).toBe(true);
    const w = box.max.x - box.min.x;
    expect(w).toBeGreaterThan(fp.w * 0.8);
    expect(w).toBeLessThan(fp.w * 1.45 + 0.4);
    expect(box.min.y).toBeGreaterThanOrEqual(-0.2);
    if (kind === 'rock') expect(box.max.y).toBeLessThan(1.3);
    if (kind === 'log') expect(box.max.y).toBeLessThan(0.75);
    if (kind === 'mud' || kind === 'turbo') expect(box.max.y).toBeLessThan(0.7);
    if (kind === 'fence') expect(box.max.y).toBeGreaterThan(2.3);
    if (kind === 'branch') {
      // passagem baixa: a parte de baixo comeca onde o colisor comeca (yMin 0.85), com chaves ate o teto
      expect(box.min.y).toBeGreaterThan(0.75);
      expect(box.min.y).toBeLessThan(0.95);
      expect(box.max.y).toBeGreaterThan(2.4);
    }
    kit.release(obj);
    kit.dispose();
  });

  it('cobre todos os tipos de obstaculo', () => {
    const kit = new WorldKit(theme.palette.turbo);
    for (const kind of OBSTACLE_KINDS) {
      const obj = theme.buildObstacle(kind, ent(kind), kit, footprint(ent(kind)));
      expect(obj.children.length).toBeGreaterThan(0);
    }
    kit.dispose();
  });
});

describe('itens da masmorra', () => {
  it.each(PICKUP_KINDS)('%s devolve nucleo giratorio de tamanho razoavel', (kind) => {
    const kit = new WorldKit(theme.palette.turbo);
    const e = ent(kind, 3, 0.45, 0.52);
    const b = theme.buildPickup(kind, e, kit, footprint(e));
    expect(b.spin).toBeGreaterThan(0);
    expect(b.core.children.length).toBeGreaterThan(0);
    const box = solidBox(b.core);
    expect(finite(box)).toBe(true);
    expect(box.max.x - box.min.x).toBeGreaterThan(0.4);
    expect(box.max.x - box.min.x).toBeLessThan(2);
    kit.release(b.core);
    kit.dispose();
  });
});

describe('cenario, largada e chegada', () => {
  it('cenario: layout/update sem NaN e com limpeza segura', () => {
    const kit = new WorldKit(theme.palette.turbo);
    const sc = theme.buildScenery(kit);
    sc.layout(0);
    for (let t = 0; t < 5; t++) sc.update?.(t * 0.3, 20 + t);
    let inst = 0;
    sc.object.traverse((o) => {
      const m = o as THREE.InstancedMesh;
      if (!m.isInstancedMesh) return;
      inst++;
      const arr = m.instanceMatrix.array;
      for (let i = 0; i < m.count * 16; i++) if (!Number.isFinite(arr[i])) throw new Error(`NaN em instancia de ${m.geometry.type}`);
    });
    expect(inst).toBeGreaterThan(10);
    expect(sc.tintMats).toEqual([]);
    kit.release(sc.object);
    kit.dispose();
  });

  it('a chegada abre o teto (sem abobada alem da camara do dragao)', () => {
    const kit = new WorldKit(theme.palette.turbo);
    const sc = theme.buildScenery(kit);
    const vaultCount = (): number => {
      let n = -1;
      sc.object.traverse((o) => {
        const m = o as THREE.InstancedMesh;
        if (m.isInstancedMesh && (m.material as THREE.Material).side === THREE.BackSide) n = m.count;
      });
      return n;
    };
    sc.layout(0);
    expect(vaultCount()).toBe(SCENERY_N);
    const goal = theme.buildGoal(kit, 60);
    sc.update?.(0, 0);      // detecta a nova chegada e refaz o layout
    expect(vaultCount()).toBeLessThan(SCENERY_N);
    expect(vaultCount()).toBeGreaterThan(5);
    kit.release(goal.object);
    kit.release(sc.object);
    kit.dispose();
  });

  it('largada e chegada animam sem erro e tem tamanho finito', () => {
    const kit = new WorldKit(theme.palette.turbo);
    const start = theme.buildStart(kit);
    const goal = theme.buildGoal(kit, 400);
    for (const p of [start, goal]) {
      p.update?.(1.3, 50, 1);
      p.update?.(2.9, 50, 1);
      const box = new THREE.Box3().setFromObject(p.object);
      expect(finite(box)).toBe(true);
    }
    const gb = new THREE.Box3().setFromObject(goal.object);
    expect(gb.max.z).toBeGreaterThan(400 + 40);       // camara e dragao depois da linha
    expect(goal.anchorZ).toBeGreaterThan(400);
    expect(gb.max.y).toBeGreaterThan(8);              // dragao + asas
    kit.release(start.object);
    kit.release(goal.object);
    kit.dispose();
  });

  it('ambiente emite particulas sem lancar', () => {
    const calls: unknown[][] = [];
    const sink = { emit: (...a: unknown[]) => { calls.push(a); } };
    for (let i = 0; i < 40; i++) {
      theme.ambient.emit({ particles: sink as never, glow: sink as never, at: new THREE.Vector3() }, 100 + i, 1);
    }
    expect(calls.length).toBeGreaterThan(0);
    for (const c of calls) {
      const at = c[0] as THREE.Vector3;
      expect([at.x, at.y, at.z].every(Number.isFinite)).toBe(true);
    }
  });
});
