import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { HAZARDS, generateTrack, makeTrack, type Entity, type EntityKind } from '../src/core/track';

describe('Rng', () => {
  it('is deterministic per seed and differs across seeds', () => {
    const a = new Rng(5);
    const b = new Rng(5);
    const c = new Rng(6);
    const sa = Array.from({ length: 5 }, () => a.next());
    expect(Array.from({ length: 5 }, () => b.next())).toEqual(sa);
    expect(Array.from({ length: 5 }, () => c.next())).not.toEqual(sa);
  });

  it('range/int/pick/chance stay in bounds', () => {
    const r = new Rng(1);
    for (let i = 0; i < 500; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      expect(r.int(2, 4)).toBeGreaterThanOrEqual(2);
      expect(r.int(2, 4)).toBeLessThanOrEqual(4);
    }
    expect(['a', 'b']).toContain(r.pick(['a', 'b']));
    expect(new Rng(1).chance(1.01)).toBe(true);
    expect(new Rng(1).chance(0)).toBe(false);
  });
});

describe('generateTrack', () => {
  const t = generateTrack({ seed: 3 });

  it('is deterministic for the same seed', () => {
    expect(generateTrack({ seed: 3 }).entities).toEqual(t.entities);
    expect(generateTrack({ seed: 4 }).entities).not.toEqual(t.entities);
  });

  it('is sorted by z with unique ids', () => {
    for (let i = 1; i < t.entities.length; i++) expect((t.entities[i] as Entity).z).toBeGreaterThanOrEqual((t.entities[i - 1] as Entity).z);
    expect(new Set(t.entities.map((e) => e.id)).size).toBe(t.entities.length);
  });

  it('keeps everything inside the road and inside the track', () => {
    for (const e of t.entities) {
      expect(e.x0).toBeGreaterThanOrEqual(0);
      expect(e.x1).toBeLessThanOrEqual(1);
      expect(e.x1).toBeGreaterThan(e.x0);
      expect(e.z).toBeGreaterThanOrEqual(t.config.leadIn - 1);
      expect(e.z).toBeLessThan(t.config.length - t.config.leadOut + 20);
    }
  });

  it('has a free lead-in and lead-out', () => {
    const hazards = t.entities.filter((e) => HAZARDS.has(e.kind));
    expect(Math.min(...hazards.map((e) => e.z))).toBeGreaterThanOrEqual(t.config.leadIn);
    expect(Math.max(...t.entities.map((e) => e.z + e.depth))).toBeLessThan(t.config.length - 20);
  });

  it('uses every kind of entity across a few seeds', () => {
    const kinds = new Set<EntityKind>();
    for (let s = 1; s <= 12; s++) generateTrack({ seed: s }).entities.forEach((e) => kinds.add(e.kind));
    for (const k of ['rock', 'log', 'branch', 'fence', 'mud', 'coin', 'heart', 'star', 'turbo'] as EntityKind[]) expect(kinds.has(k)).toBe(true);
  });

  it('gets denser with progress', () => {
    const hazards = t.entities.filter((e) => HAZARDS.has(e.kind));
    const half = t.config.length / 2;
    const first = new Set(hazards.filter((e) => e.z < half).map((e) => e.group)).size;
    const second = new Set(hazards.filter((e) => e.z >= half).map((e) => e.group)).size;
    expect(second).toBeGreaterThan(first);
  });

  it('keeps hazard patterns far enough apart to land between them', () => {
    for (let s = 1; s <= 10; s++) {
      const tr = generateTrack({ seed: s });
      const groups = new Map<number, number>();
      tr.entities.filter((e) => HAZARDS.has(e.kind)).forEach((e) => groups.set(e.group, e.z));
      const zs = [...groups.values()].sort((a, b) => a - b);
      for (let i = 1; i < zs.length; i++) expect((zs[i] as number) - (zs[i - 1] as number)).toBeGreaterThanOrEqual(16.9);
    }
  });

  it('is always fair: every hazard row leaves a free corridor of >= 0.2 road widths', () => {
    for (let s = 1; s <= 25; s++) {
      const tr = generateTrack({ seed: s });
      const rows = new Map<number, Entity[]>();
      tr.entities.filter((e) => HAZARDS.has(e.kind)).forEach((e) => {
        const key = e.group;
        rows.set(key, [...(rows.get(key) ?? []), e]);
      });
      for (const row of rows.values()) {
        const spans = row.map((e) => [e.x0, e.x1] as const).sort((a, b) => a[0] - b[0]);
        let cursor = 0;
        let widest = 0;
        for (const [a, b] of spans) { widest = Math.max(widest, a - cursor); cursor = Math.max(cursor, b); }
        widest = Math.max(widest, 1 - cursor);
        expect(widest).toBeGreaterThanOrEqual(0.2);
      }
    }
  });

  it('groups pieces of one fence together and records when the group is behind us', () => {
    const fence = t.entities.filter((e) => e.kind === 'fence');
    expect(fence.length).toBeGreaterThan(0);
    for (const e of fence) expect(t.groupEnd.get(e.group)).toBeGreaterThanOrEqual(e.z + e.depth / 2 - 1e-9);
  });

  it('never puts a coin line through the next obstacle', () => {
    for (let s = 1; s <= 15; s++) {
      const tr = generateTrack({ seed: s });
      const hazards = tr.entities.filter((e) => HAZARDS.has(e.kind));
      for (const c of tr.entities.filter((e) => e.kind === 'coin')) {
        const clash = hazards.some((h) => Math.abs(h.z - c.z) < (h.depth + c.depth) / 2 + 2);
        expect(clash).toBe(false);
      }
    }
  });
});

describe('makeTrack', () => {
  it('sorts entities and computes the end of each group', () => {
    const e = (id: number, z: number, group: number, depth = 1): Entity => ({ id, group, kind: 'rock', z, x0: 0, x1: 0.1, yMin: 0, yMax: 1, depth });
    const tr = makeTrack([e(2, 30, 1), e(1, 10, 0), e(3, 30, 1, 3)], 100);
    expect(tr.entities.map((x) => x.id)).toEqual([1, 2, 3]);
    expect(tr.groupEnd.get(1)).toBeCloseTo(31.5);
    expect(tr.config.length).toBe(100);
  });
});
