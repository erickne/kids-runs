import * as THREE from 'three';
import { glowTexture } from '../effects';
import { toWorldX } from '../palette';
import type { Entity } from '../../core/track';
import { footprint, type WorldKit } from './helpers';
import { isPickupKind, type ObstacleKind, type WorldTheme } from './types';

/** Entidade da pista ja com visual. Itens coletaveis giram `core`; halo/feixe/anel sao comuns a todos os mundos. */
export interface Item {
  e: Entity;
  obj: THREE.Object3D;
  pickup: boolean;
  core?: THREE.Object3D;
  halo?: THREE.Sprite;
  airRing?: THREE.Mesh;
  baseY: number;
  spin: number;
}

/** Monta o visual de uma entidade com a fabrica do tema e posiciona no mundo (invisivel ate entrar em vista). */
export function buildEntity(theme: WorldTheme, kit: WorldKit, e: Entity): Item {
  const fp = footprint(e);
  const g = new THREE.Group();
  const pickup = isPickupKind(e.kind);
  const item: Item = { e, obj: g, pickup, baseY: (e.yMin + e.yMax) / 2, spin: 0 };
  if (isPickupKind(e.kind)) {
    const b = theme.buildPickup(e.kind, e, kit, fp);
    g.add(b.core);
    if (b.extras) g.add(...b.extras);
    item.core = b.core; item.spin = b.spin;
    const c = theme.itemColors[e.kind];
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: c.glow, transparent: true, opacity: e.kind === 'coin' ? 0.55 : 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
    halo.renderOrder = 3;
    item.halo = halo;
    g.add(halo);
    // item no alto: feixe de luz ate o chao + anel pulsante marcam a altura, que de longe nao se percebe
    if (item.baseY > 0.7) {
      const beamMat = new THREE.MeshBasicMaterial({ color: c.glow, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending });
      const beam = new THREE.Mesh(kit.geo('beam', () => new THREE.CylinderGeometry(0.07, 0.07, 1, 8, 1, true)), beamMat);
      beam.scale.y = item.baseY; beam.position.y = -item.baseY / 2; beam.renderOrder = 2;
      const ringMat = new THREE.MeshBasicMaterial({ color: c.glow, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      const ring = new THREE.Mesh(kit.geo('airring', () => new THREE.RingGeometry(0.34, 0.5, 28)), ringMat);
      ring.rotation.x = -Math.PI / 2; ring.position.y = -item.baseY + 0.05; ring.renderOrder = 2;
      item.airRing = ring;
      g.add(beam, ring);
    }
  } else {
    g.add(theme.buildObstacle(e.kind as ObstacleKind, e, kit, fp));
  }
  g.position.set(toWorldX((e.x0 + e.x1) / 2), pickup ? item.baseY : 0, e.z);
  g.visible = false;
  return item;
}
