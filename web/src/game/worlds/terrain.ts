import * as THREE from 'three';
import { canvasTex } from '../effects';
import { ROAD_WIDTH_M } from '../palette';
import { disposeTree } from './dispose';
import type { WorldTheme } from './types';

export const GROUND_TILE_Z = 32;
export const ROAD_TILE_Z = 16;
export const CURB_TILE_Z = 4;

/** Chao, acostamento, estrada e zebras. Acompanha a camera; as texturas rolam para simular o movimento. */
export class Terrain {
  readonly group = new THREE.Group();
  private readonly ground: THREE.Mesh;
  private readonly shoulder: THREE.Mesh;
  private readonly road: THREE.Mesh;
  private readonly curbs: THREE.Mesh[] = [];
  private readonly groundTex: THREE.CanvasTexture;
  private readonly roadTex: THREE.CanvasTexture;
  private readonly curbTex: THREE.CanvasTexture;

  constructor(theme: WorldTheme, maxAniso: number) {
    const p = theme.palette;
    const t = theme.terrain;
    const rough = t.roughness ?? {};
    this.groundTex = canvasTex(256, 512, (g) => t.ground(g, p));
    this.groundTex.anisotropy = maxAniso;
    this.groundTex.repeat.set(40, 400 / GROUND_TILE_Z);
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ map: this.groundTex, roughness: rough.ground ?? 1 }));
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;

    // acostamento + estrada com zebras nas bordas
    this.shoulder = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH_M + 4.2, 400), new THREE.MeshStandardMaterial({ color: p.shoulder, roughness: rough.shoulder ?? 1 }));
    this.shoulder.rotation.x = -Math.PI / 2;
    this.shoulder.receiveShadow = true;

    this.roadTex = canvasTex(256, 256, (g) => t.road(g, p));
    this.roadTex.anisotropy = maxAniso;
    this.roadTex.repeat.set(1, 400 / ROAD_TILE_Z);
    this.road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH_M + 1.2, 400), new THREE.MeshStandardMaterial({ map: this.roadTex, roughness: rough.road ?? 0.92 }));
    this.road.rotation.x = -Math.PI / 2;
    this.road.receiveShadow = true;

    this.curbTex = canvasTex(32, 64, (g) => t.curb(g, p));
    this.curbTex.repeat.set(1, 400 / CURB_TILE_Z);
    const curbMat = new THREE.MeshStandardMaterial({ map: this.curbTex, roughness: rough.curb ?? 0.7 });
    for (const sx of [-1, 1]) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.22, 400), curbMat);
      c.position.x = sx * (ROAD_WIDTH_M / 2 + 0.9);
      c.receiveShadow = true;
      this.curbs.push(c);
    }
    this.group.add(this.ground, this.shoulder, this.road, ...this.curbs);
  }

  update(planeZ: number): void {
    this.ground.position.set(0, 0, planeZ);
    this.shoulder.position.set(0, 0.006, planeZ);
    this.road.position.set(0, 0.012, planeZ);
    for (const c of this.curbs) c.position.set(c.position.x, 0.1, planeZ);
    this.groundTex.offset.y = -((planeZ / GROUND_TILE_Z) % 1);
    this.roadTex.offset.y = -((planeZ / ROAD_TILE_Z) % 1);
    this.curbTex.offset.y = -((planeZ / CURB_TILE_Z) % 1);
  }

  dispose(): void { disposeTree(this.group); }
}
