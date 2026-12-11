import { Box3, InstancedMesh, Mesh, Object3D, Vector3, type Material } from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { generateTrack, type Entity, type EntityKind } from '../src/core/track';
import { forestTheme } from '../src/game/worlds/forest';
import { WorldKit, footprint } from '../src/game/worlds/helpers';
import { getTheme } from '../src/game/worlds/index';
import { OBSTACLE_KINDS, PICKUP_KINDS, SCENERY_N, type ObstacleKind } from '../src/game/worlds/types';

const HEX = /^#[0-9a-fA-F]{6}$/;

// canvas falso (ambiente node): aceita qualquer chamada 2D e devolve a si mesmo
const noopCtx = (): CanvasRenderingContext2D => {
  const t: unknown = new Proxy(function noop() { return undefined; }, {
    get: (_o, k) => (k === 'canvas' ? {} : t),
    set: () => true,
    apply: () => t,
  });
  return t as CanvasRenderingContext2D;
};

beforeAll(() => {
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: noopCtx }) });
});
afterAll(() => { vi.unstubAllGlobals(); });

const ent = (kind: EntityKind, id = 7, x0 = 0.25, x1 = 0.75, yMin = 0, yMax = 1, depth = 1): Entity => ({ id, group: 1, kind, z: 50, x0, x1, yMin, yMax, depth });

/** Entidades reais da pista (pegadas de colisor verdadeiras) por tipo. */
const track = generateTrack({ length: 1000, seed: 1 });
const real = (kind: EntityKind, n: number): Entity[] => track.entities.filter((e) => e.kind === kind).slice(0, n);

const finiteBox = (o: Object3D): Box3 => {
  const b = new Box3().setFromObject(o);
  for (const v of [b.min, b.max]) for (const c of [v.x, v.y, v.z]) expect(Number.isFinite(c)).toBe(true);
  return b;
};

const countMeshes = (o: Object3D): number => { let n = 0; o.traverse((c) => { if ((c as Mesh).isMesh) n++; }); return n; };

describe('mundo forest: tema', () => {
  it('esta registrado, noturno e com noite fixa', () => {
    expect(getTheme('forest')).toBe(forestTheme);
    expect(forestTheme.id).toBe('forest');
    expect(forestTheme.night).toBe(true);
    expect(forestTheme.fixedDusk).toBe(1);
    expect(forestTheme.sky.starsMin).toBe(1);
    expect(forestTheme.sky.sunInSky).toBe(false);
    expect(typeof forestTheme.skyExtras).toBe('function');
    expect(typeof forestTheme.buildRoadside).toBe('function');
  });

  it('paleta, cores de item e fx sao #rrggbb', () => {
    for (const v of Object.values(forestTheme.palette)) expect(v).toMatch(HEX);
    for (const k of PICKUP_KINDS) { expect(forestTheme.itemColors[k].core).toMatch(HEX); expect(forestTheme.itemColors[k].glow).toMatch(HEX); }
    for (const c of [forestTheme.fx.dust, forestTheme.fx.splash, forestTheme.fx.splashRing, ...forestTheme.fx.fireworks]) expect(c).toMatch(HEX);
  });

  it('e escuro: ceu e chao com luminosidade baixa', () => {
    const lum = (h: string): number => (parseInt(h.slice(1, 3), 16) + parseInt(h.slice(3, 5), 16) + parseInt(h.slice(5, 7), 16)) / 3;
    expect(lum(forestTheme.palette.skyTopDusk)).toBeLessThan(60);
    expect(lum(forestTheme.palette.grassA)).toBeLessThan(130);
    expect(forestTheme.light.fogFar).toBeGreaterThan(forestTheme.light.fogNear);
  });
});

describe('mundo forest: obstaculos coincidem com o colisor', () => {
  const widthRatio: Record<string, [number, number]> = { rock: [0.8, 1.5], log: [0.9, 1.25], branch: [0.95, 1.3], fence: [0.9, 1.15], mud: [0.9, 1.25] };

  for (const kind of ['rock', 'log', 'branch', 'fence', 'mud'] as const) {
    it(`${kind}: largura proxima da pegada em entidades reais`, () => {
      const kit = new WorldKit('#39ff9c');
      const list = real(kind, 8);
      expect(list.length).toBeGreaterThan(0);
      for (const e of list) {
        const fp = footprint(e);
        const g = forestTheme.buildObstacle(kind, e, kit, fp);
        const b = finiteBox(g);
        const ratio = (b.max.x - b.min.x) / fp.w;
        expect(ratio, `${kind} id ${e.id}`).toBeGreaterThan((widthRatio[kind] as [number, number])[0]);
        expect(ratio, `${kind} id ${e.id}`).toBeLessThan((widthRatio[kind] as [number, number])[1]);
        expect(b.min.y).toBeGreaterThanOrEqual(-0.2);
        expect(b.max.y).toBeLessThan(e.yMax + 1.1);          // nada muito acima do que o colisor sugere
        expect(b.max.z - b.min.z).toBeLessThan(e.depth + 3.2);
        expect(countMeshes(g)).toBeGreaterThan(2);
        kit.release(g);
      }
      kit.dispose();
    });
  }

  it('obstaculo baixo largo repete os bichos lado a lado', () => {
    const kit = new WorldKit('#39ff9c');
    const e = ent('rock', 3);
    const g = forestTheme.buildObstacle('rock', e, kit, footprint(e));
    const b = finiteBox(g);
    expect(b.max.x - b.min.x).toBeGreaterThan(footprint(e).w * 0.8);
    expect(g.children.length).toBeGreaterThan(2);
    kit.dispose();
  });

  it('galho alto deixa o vao baixo livre para agachar (nada de malha solida entre 0.05 e 0.85 m no centro)', () => {
    const kit = new WorldKit('#39ff9c');
    const e = real('branch', 1)[0] as Entity;
    const fp = footprint(e);
    const g = forestTheme.buildObstacle('branch', e, kit, fp);
    g.updateMatrixWorld(true);
    const mid = Math.min(0.8, fp.w / 4);
    const tmp = new Box3();
    g.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh || !m.geometry) return;
      tmp.setFromObject(m);
      const crosses = tmp.min.x < mid && tmp.max.x > -mid && tmp.min.y < 0.85 && tmp.max.y > 0.05;
      expect(crosses, `malha ocupa o vao central (${tmp.min.y.toFixed(2)}..${tmp.max.y.toFixed(2)})`).toBe(false);
    });
    kit.dispose();
  });

  it('turbo continua com visual de leitura clara (reusa padMat e as setas do kit)', () => {
    const kit = new WorldKit('#39ff9c');
    const e = ent('turbo', 9, 0.4, 0.6, 0, 0.15, 2.2);
    const g = forestTheme.buildObstacle('turbo', e, kit, footprint(e));
    let usesPad = false;
    g.traverse((o) => { if ((o as Mesh).material === kit.padMat) usesPad = true; });
    expect(usesPad).toBe(true);
    kit.release(g); kit.dispose();
  });

  it('cobre todos os tipos de obstaculo (sem objetos vazios nem NaN)', () => {
    const kit = new WorldKit('#39ff9c');
    for (const kind of OBSTACLE_KINDS) {
      const e = ent(kind as ObstacleKind & EntityKind, 4, 0.3, 0.7);
      const g = forestTheme.buildObstacle(kind, e, kit, footprint(e));
      expect(countMeshes(g)).toBeGreaterThan(0);
      finiteBox(g);
    }
    kit.dispose();
  });
});

describe('mundo forest: itens', () => {
  it.each(PICKUP_KINDS)('item %s tem nucleo giratorio, compacto e sem NaN', (kind) => {
    const kit = new WorldKit('#39ff9c');
    const e = ent(kind, 5, 0.47, 0.53, 0.3, 1.1, 0.8);
    const b = forestTheme.buildPickup(kind, e, kit, footprint(e));
    expect(b.spin).toBeGreaterThan(0);
    expect(b.core.children.length).toBeGreaterThan(0);
    const box = finiteBox(b.core);
    const size = box.getSize(new Vector3());
    expect(Math.max(size.x, size.y, size.z)).toBeLessThan(2.0);
    expect(Math.max(size.x, size.y, size.z)).toBeGreaterThan(0.4);
    kit.release(b.core); kit.dispose();
  });
});

describe('mundo forest: cenario', () => {
  const instanced = (o: Object3D): InstancedMesh[] => { const r: InstancedMesh[] = []; o.traverse((c) => { if ((c as InstancedMesh).isInstancedMesh) r.push(c as InstancedMesh); }); return r; };

  it('posiciona instancias finitas dentro da capacidade e reposiciona ao andar', () => {
    const kit = new WorldKit('#39ff9c');
    const s = forestTheme.buildScenery(kit);
    expect(s.tintMats.length).toBeGreaterThan(3);
    const meshes = instanced(s.object);
    expect(meshes.length).toBeGreaterThan(8);
    for (const base of [0, 37, 120, 900]) {
      s.layout(base);
      for (const m of meshes) {
        expect(m.count).toBeLessThanOrEqual(m.instanceMatrix.count);
        const a = m.instanceMatrix.array;
        for (let i = 0; i < m.count * 16; i++) if (!Number.isFinite(a[i] as number)) throw new Error(`NaN em matriz (base ${base})`);
      }
      for (const t of [0, 0.7, 13.37]) s.update?.(t, base * 6);
    }
    // arvores cobrem as duas laterais, longe da pista
    s.layout(10);
    const trees = meshes.filter((m) => (m.material as { vertexColors?: boolean }).vertexColors === true && m.count > SCENERY_N);
    expect(trees.length).toBeGreaterThan(0);
    const xs = new Set<number>();
    const v = new Vector3();
    for (const m of trees) for (let i = 0; i < m.count; i++) { v.setFromMatrixPosition(new Object3D().matrix.fromArray(m.instanceMatrix.array, i * 16)); xs.add(Math.sign(v.x)); expect(Math.abs(v.x)).toBeGreaterThan(5); }
    expect(xs.has(1) && xs.has(-1)).toBe(true);
    kit.release(s.object); kit.dispose();
  });

  it('o cenario nao usa luzes dinamicas (so halos instanciados)', () => {
    const kit = new WorldKit('#39ff9c');
    const s = forestTheme.buildScenery(kit);
    let lights = 0;
    s.object.traverse((o) => { if ((o as { isLight?: boolean }).isLight) lights++; });
    expect(lights).toBe(0);
    kit.release(s.object); kit.dispose();
  });

  it('liberar o cenario e seguro mesmo repetido', () => {
    const kit = new WorldKit('#39ff9c');
    const s = forestTheme.buildScenery(kit);
    s.layout(0);
    kit.release(s.object);
    expect(() => kit.release(s.object)).not.toThrow();
    expect(() => kit.dispose()).not.toThrow();
  });
});

describe('mundo forest: ceu, ambiente, largada e chegada', () => {
  it('a lua acompanha a camera e fica acima do horizonte', () => {
    const kit = new WorldKit('#39ff9c');
    const sky = (forestTheme.skyExtras as NonNullable<typeof forestTheme.skyExtras>)(kit);
    const cam = new Vector3(2, 3, 500);
    sky.update?.(cam, 1, 0);
    expect(sky.object.position.y).toBeGreaterThan(cam.y + 40);
    expect(sky.object.position.z).toBeGreaterThan(cam.z + 100);
    for (const c of [sky.object.position.x, sky.object.position.y, sky.object.position.z]) expect(Number.isFinite(c)).toBe(true);
    kit.release(sky.object); kit.dispose();
  });

  it('ambient emite vagalumes (glow) e folhas, com posicoes finitas e proximas da camera', () => {
    const calls: { kind: string; x: number; y: number; z: number; shape?: string }[] = [];
    const rec = (kind: string) => (at: Vector3, _c: unknown, o: { shape?: string } = {}) => { calls.push({ kind, x: at.x, y: at.y, z: at.z, shape: o.shape }); };
    const fx = { particles: { emit: rec('leaf') } as never, glow: { emit: rec('fly') } as never, at: new Vector3() };
    const dist = 300;
    for (let i = 0; i < 400; i++) forestTheme.ambient.emit(fx, dist, 1);
    expect(calls.filter((c) => c.kind === 'fly').length).toBe(400);
    expect(calls.filter((c) => c.kind === 'leaf').length).toBeGreaterThan(40);
    for (const c of calls) {
      expect(Number.isFinite(c.x + c.y + c.z)).toBe(true);
      expect(c.z).toBeGreaterThan(dist);
      expect(c.z).toBeLessThan(dist + 60);
      expect(c.y).toBeGreaterThan(0);
    }
    expect(calls.filter((c) => c.kind === 'leaf').every((c) => c.shape === 'confetti' && c.y > 5)).toBe(true);
  });

  it('largada: peca com animacao estavel', () => {
    const kit = new WorldKit('#39ff9c');
    const p = forestTheme.buildStart(kit);
    expect(countMeshes(p.object)).toBeGreaterThan(10);
    finiteBox(p.object);
    for (const t of [0, 1.3, 77]) expect(() => p.update?.(t, 0, 1)).not.toThrow();
    kit.release(p.object); kit.dispose();
  });

  it('chegada: arco, cabana e fogueira; ancora dos fogos depois da linha', () => {
    const kit = new WorldKit('#39ff9c');
    const len = 1000;
    const p = forestTheme.buildGoal(kit, len);
    const b = finiteBox(p.object);
    expect(p.anchorZ).toBe(len + 42);
    expect(b.max.z).toBeGreaterThan(len + 40);
    expect(b.min.z).toBeLessThan(len + 1);
    expect(countMeshes(p.object)).toBeGreaterThan(60);
    for (const t of [0, 2.1, 99]) expect(() => p.update?.(t, len, 1)).not.toThrow();
    // a luz das janelas fica acesa a noite toda e treme em volta de um valor positivo
    let lit = 0;
    p.object.traverse((o) => { const m = (o as Mesh).material as Material & { emissiveIntensity?: number } | undefined; if (m && (m.emissiveIntensity ?? 0) > 0.5) lit++; });
    expect(lit).toBeGreaterThan(0);
    kit.release(p.object); kit.dispose();
  });

  it('marcadores de beira de pista: so visiveis perto da camera', () => {
    const kit = new WorldKit('#39ff9c');
    const len = 1000;
    const p = (forestTheme.buildRoadside as NonNullable<typeof forestTheme.buildRoadside>)(kit, len);
    expect(p.object.children.length).toBe(2 * 9);
    p.update?.(0, 0, 1);
    expect(p.object.children.filter((c) => c.visible).length).toBeGreaterThan(0);
    expect(p.object.children.filter((c) => c.visible).length).toBeLessThan(p.object.children.length);
    kit.release(p.object); kit.dispose();
  });

  it('os pintores de chao rodam sem erro num canvas 2D', () => {
    const g = noopCtx();
    expect(() => { forestTheme.terrain.ground(g, forestTheme.palette); forestTheme.terrain.road(g, forestTheme.palette); forestTheme.terrain.curb(g, forestTheme.palette); }).not.toThrow();
  });
});
