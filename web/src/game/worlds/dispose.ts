import * as THREE from 'three';

/** Marca um recurso (textura, geometria, material) como compartilhado: disposeTree nunca o libera. */
export function markShared<T extends object>(r: T): T {
  (r as { userData?: Record<string, unknown> }).userData ??= {};
  ((r as unknown as { userData: Record<string, unknown> }).userData).shared = true;
  return r;
}

const isShared = (r: { userData?: Record<string, unknown> }, skip?: (r: object) => boolean): boolean =>
  r.userData?.shared === true || (skip?.(r) ?? false);

const TEX_KEYS = ['map', 'emissiveMap', 'alphaMap', 'normalMap', 'roughnessMap', 'bumpMap'] as const;

function disposeMaterial(m: THREE.Material, skip?: (r: object) => boolean): void {
  for (const k of TEX_KEYS) {
    const t = (m as unknown as Record<string, THREE.Texture | null | undefined>)[k];
    if (t && !isShared(t, skip)) t.dispose();
  }
  if (!isShared(m, skip)) m.dispose();
}

/**
 * Libera geometrias, materiais e texturas de uma arvore de objetos (e a remove do pai).
 * `skip` protege recursos que continuam em uso (ex.: caches do WorldKit).
 */
export function disposeTree(root: THREE.Object3D, skip?: (r: object) => boolean): void {
  root.removeFromParent();
  root.traverse((o) => {
    const g = (o as { geometry?: THREE.BufferGeometry }).geometry;
    if (g && !isShared(g, skip)) g.dispose();
    const mat = (o as { material?: THREE.Material | THREE.Material[] }).material;
    if (Array.isArray(mat)) for (const m of mat) disposeMaterial(m, skip);
    else if (mat) disposeMaterial(mat, skip);
    if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
  });
}
