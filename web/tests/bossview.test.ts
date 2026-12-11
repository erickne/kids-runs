import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { WORLD_IDS } from '../src/game/worlds/ids';
import { WorldKit } from '../src/game/worlds/helpers';
import { buildBossRig } from '../src/game/bossview';
import { disposeRig } from '../src/game/bossview_parts';

const KINDS = ['mid', 'final'] as const;
const CASES = WORLD_IDS.flatMap((w) => KINDS.map((k) => [w, k] as const));

describe('chefes 3D', () => {
  it.each(CASES)('%s/%s: monta sem NaN, tamanho plausivel e partes de animacao', (w, k) => {
    const kit = new WorldKit('#ffffff');
    const rig = buildBossRig(kit, w, k);
    rig.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(rig.root);
    const size = box.getSize(new THREE.Vector3());
    for (const v of [box.min, box.max, size]) { expect(Number.isFinite(v.x + v.y + v.z)).toBe(true); }
    expect(size.y).toBeGreaterThan(4);
    expect(size.y).toBeLessThan(16);
    expect(size.x).toBeGreaterThan(2);
    expect(size.x).toBeLessThan(16);
    expect(box.min.y).toBeGreaterThanOrEqual(-0.5);
    expect(rig.body.children.length).toBeGreaterThan(4);
    expect(rig.armL.parent).toBe(rig.body);
    expect(rig.armR.parent).toBe(rig.body);
    expect(rig.head.parent).toBe(rig.body);
    let meshes = 0;
    rig.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes++; });
    expect(meshes).toBeLessThan(160);
    expect(rig.mats.length).toBeGreaterThan(2);
    disposeRig(rig);
    expect(() => disposeRig(rig)).not.toThrow();
    kit.dispose();
  });

  it.each(WORLD_IDS)('%s: o chefe final e maior que o mini-chefe', (w) => {
    const kit = new WorldKit('#ffffff');
    const h = (k: 'mid' | 'final'): number => {
      const r = buildBossRig(kit, w, k);
      r.root.updateMatrixWorld(true);
      const y = new THREE.Box3().setFromObject(r.root).getSize(new THREE.Vector3()).y;
      disposeRig(r);
      return y;
    };
    expect(h('final')).toBeGreaterThan(h('mid') * 1.05);
    kit.dispose();
  });

  it('reconstruir varias vezes nao acumula geometrias no cache do kit', () => {
    const kit = new WorldKit('#ffffff');
    const geos = new Set<THREE.BufferGeometry>();
    for (let i = 0; i < 6; i++) for (const w of WORLD_IDS) for (const k of KINDS) {
      const r = buildBossRig(kit, w, k);
      r.root.traverse((o) => { const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined; if (g) geos.add(g); });
      disposeRig(r);
    }
    expect(geos.size).toBeLessThan(8);
    kit.dispose();
  });
});
