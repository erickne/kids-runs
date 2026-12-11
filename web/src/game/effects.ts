import * as THREE from 'three';

/** Particulas baratas (um unico THREE.Points com anel de buffer). */
export class Particles {
  readonly points: THREE.Points;
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly vel: Float32Array;
  private readonly life: Float32Array;
  private readonly max: number;
  private head = 0;

  constructor(max = 600, size = 0.28) {
    this.max = max;
    this.pos = new Float32Array(max * 3).fill(9999);
    this.col = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const m = new THREE.PointsMaterial({ size, vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
  }

  burst(at: THREE.Vector3, color: THREE.ColorRepresentation, count: number, speed: number, up = 2): void {
    const c = new THREE.Color(color);
    for (let i = 0; i < count; i++) {
      const k = this.head;
      this.head = (this.head + 1) % this.max;
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.4 + Math.random() * 0.6);
      this.pos.set([at.x, at.y, at.z], k * 3);
      this.vel.set([Math.cos(a) * s, up * (0.5 + Math.random()), Math.sin(a) * s * 0.6], k * 3);
      this.col.set([c.r, c.g, c.b], k * 3);
      this.life[k] = 0.6 + Math.random() * 0.6;
    }
  }

  confetti(center: THREE.Vector3, count = 220): void {
    const colors = ['#ff5d73', '#3da5ff', '#ffc933', '#4cd97b', '#ffffff', '#c77dff'];
    for (let i = 0; i < count; i++) {
      this.burst(new THREE.Vector3(center.x + (Math.random() - 0.5) * 10, center.y + 5 + Math.random() * 3, center.z + (Math.random() - 0.5) * 4),
        colors[i % colors.length] as string, 1, 2.5, -1);
    }
  }

  update(dt: number): void {
    for (let k = 0; k < this.max; k++) {
      if (this.life[k] as number <= 0) continue;
      this.life[k] = (this.life[k] as number) - dt;
      if (this.life[k] as number <= 0) { this.pos.set([9999, 9999, 9999], k * 3); continue; }
      const i = k * 3;
      this.vel[i + 1] = (this.vel[i + 1] as number) - 7 * dt;
      this.pos[i] = (this.pos[i] as number) + (this.vel[i] as number) * dt;
      this.pos[i + 1] = Math.max(0.02, (this.pos[i + 1] as number) + (this.vel[i + 1] as number) * dt);
      this.pos[i + 2] = (this.pos[i + 2] as number) + (this.vel[i + 2] as number) * dt;
    }
    (this.points.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.points.geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }

  get alive(): number { return this.life.reduce((n, l) => n + (l > 0 ? 1 : 0), 0); }
}
